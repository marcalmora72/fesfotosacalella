"""
terrain_real.py — Relleu real de Calella per al generador del nivell (build_calella_level.py).

Fonts (blender/data/relleu/):
  * mdt02_corbes_finestra1/2.geojson — corbes de nivell cada 5 m derivades del
    Modelo Digital del Terreno MDT02 (pas de malla 2 m) del CNIG/IGN i les CCAA (CC BY 4.0),
    exportades amb topoexport.com en EPSG:25831 (ETRS89 / UTM 31N). Dues finestres d'1,2 × 0,8 km:
    la 1 cobreix el Capaspre (Far) i el nucli antic sud-oest; la 2, el centre i el front marítim.
  * marc_finestra1/2.geojson — rectangle exacte de cada finestra.
  * alos_aw3d30_calella.tif — model digital de superfície ALOS World 3D 30 m v4.1 (© JAXA),
    reprojectat a EPSG:32631, per cobrir el nord (Parc Dalmau, Mas Salvador) on no hi ha corbes.
    És un model de superfície (inclou copes d'arbres i terrats), així que es corregeix el biaix
    amb les corbes on se superposen i se suavitza.

  * lidar_llobet_guri.json — mostres cada 10 m del model del terreny LiDAR 1 m de l'ICGC (2021-2023,
    CC BY 4.0) a l'illa de la fàbrica Llobet-Guri. Les corbes de 5 m no veuen l'esplanada on seu la fàbrica
    i hi deixaven un pendent 4 m massa alt a l'entrada de la seu.

Fora de les dues fonts es manté el terreny procedural del generador, amb fosa suau a les vores.

Dependències: numpy, shapely, scipy, pyproj, rasterio (`pip install scipy pyproj rasterio`).
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Callable

import numpy as np
import shapely
from shapely.geometry import LineString, Polygon, shape

CONTOUR_FILES = ("mdt02_corbes_finestra1.geojson", "mdt02_corbes_finestra2.geojson")
FRAME_FILES = ("marc_finestra1.geojson", "marc_finestra2.geojson")
DSM_FILE = "alos_aw3d30_calella.tif"

LIDAR_FILES = ("lidar_llobet_guri.json",)

CONTOUR_FADE_M = 60.0   # amplada de la fosa a la vora de les finestres de corbes
DSM_FADE_M = 180.0      # fosa a la vora del DSM ALOS


def _smoothstep(e0: float, e1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def _gauss_blur(a: np.ndarray, sigma_cells: float) -> np.ndarray:
    from scipy.ndimage import gaussian_filter

    return gaussian_filter(a, sigma_cells, mode="nearest")


def _harmonic_from_constraints(P: np.ndarray, GX: np.ndarray, GY: np.ndarray, region) -> tuple[np.ndarray, np.ndarray]:
    """Interpolació harmònica (equació de Laplace) amb les corbes com a valors fixos.

    Un TIN directe sobre corbes de nivell deixa terrasses planes entre dues corbes iguals;
    resoldre Laplace sobre la graella dona rampes suaus i contínues entre corbes consecutives.
    """
    from scipy.sparse import coo_matrix
    from scipy.sparse.linalg import spsolve

    ny, nx = GX.shape
    x0, y0 = float(GX[0, 0]), float(GY[0, 0])
    cell = float(GX[0, 1] - GX[0, 0])
    inreg = shapely.contains_xy(region, GX.ravel(), GY.ravel()).reshape(GX.shape)
    # Valors fixos: mitjana dels punts de corba que cauen a cada cel·la
    ii = np.rint((P[:, 0] - x0) / cell).astype(int)
    jj = np.rint((P[:, 1] - y0) / cell).astype(int)
    ok = (ii >= 0) & (ii < nx) & (jj >= 0) & (jj < ny)
    ii, jj, zz = ii[ok], jj[ok], P[ok, 2]
    s = np.zeros(GX.shape); n = np.zeros(GX.shape)
    np.add.at(s, (jj, ii), zz); np.add.at(n, (jj, ii), 1)
    fixed = (n > 0) & inreg
    fval = np.where(fixed, s / np.maximum(n, 1), 0.0)

    idx = -np.ones(GX.shape, dtype=int)
    free = inreg & ~fixed
    idx[free] = np.arange(free.sum())
    rows, cols, vals = [], [], []
    b = np.zeros(free.sum())
    fj, fi = np.nonzero(free)
    k = idx[fj, fi]
    deg = np.zeros(len(k))
    for dj, di in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        nj, ni = fj + dj, fi + di
        ins = (nj >= 0) & (nj < ny) & (ni >= 0) & (ni < nx)
        nj_c, ni_c = np.clip(nj, 0, ny - 1), np.clip(ni, 0, nx - 1)
        nb_free = ins & free[nj_c, ni_c]
        nb_fix = ins & fixed[nj_c, ni_c]
        deg += nb_free | nb_fix
        rows.append(k[nb_free]); cols.append(idx[nj_c, ni_c][nb_free]); vals.append(-np.ones(nb_free.sum()))
        b += np.where(nb_fix, fval[nj_c, ni_c], 0.0)
    deg = np.maximum(deg, 1)
    rows.append(k); cols.append(k); vals.append(deg)
    A = coo_matrix((np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols))), shape=(len(k), len(k))).tocsr()
    sol = spsolve(A, b)
    H = fval.copy()
    H[free] = sol
    # Suavitzat lleu perquè les corbes no marquin arestes a la malla
    Hb = _gauss_blur(np.where(inreg, H, 0.0), 0.6)
    Vb = _gauss_blur(inreg.astype(float), 0.6)
    H = np.where(inreg, Hb / np.maximum(Vb, 1e-6), 0.0)
    return H, inreg


class RealTerrain:
    """Mostreja el relleu real sobre una graella local (X est, Y nord, metres)."""

    def __init__(self, data_dir: Path, ll2xy: Callable[[float, float], tuple[float, float]]):
        from pyproj import Transformer

        self.dir = data_dir
        self.ll2xy = ll2xy
        self.available = all((data_dir / f).exists() for f in CONTOUR_FILES + FRAME_FILES)
        self.has_dsm = (data_dir / DSM_FILE).exists()
        self._etrs_to_wgs = Transformer.from_crs(25831, 4326, always_xy=True)
        self._wgs_to_utm = Transformer.from_crs(4326, 32631, always_xy=True)
        # Inversa local → WGS84 (projecció equirectangular de build_calella_level.ll2xy)
        x1, y1 = ll2xy(41.62, 2.66)
        x0, y0 = ll2xy(41.60, 2.64)
        self._lon_per_m = 0.02 / (x1 - x0)
        self._lat_per_m = 0.02 / (y1 - y0)
        self._lon0 = 2.64 - x0 * self._lon_per_m
        self._lat0 = 41.60 - y0 * self._lat_per_m

    # -- conversions -------------------------------------------------------
    def _etrs_to_local(self, xs: np.ndarray, ys: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        lon, lat = self._etrs_to_wgs.transform(xs, ys)
        pts = np.array([self.ll2xy(la, lo) for la, lo in zip(lat, lon)])
        return pts[:, 0], pts[:, 1]

    def _local_to_lonlat(self, x: np.ndarray, y: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        return self._lon0 + x * self._lon_per_m, self._lat0 + y * self._lat_per_m

    # -- corbes MDT02 ----------------------------------------------------------
    def frames(self) -> list[Polygon]:
        out = []
        for f in FRAME_FILES:
            g = json.loads((self.dir / f).read_text(encoding="utf-8"))
            ring = np.array(g["features"][0]["geometry"]["coordinates"])
            x, y = self._etrs_to_local(ring[:, 0], ring[:, 1])
            out.append(Polygon(np.column_stack([x, y])))
        return out

    def contour_points(self, step: float = 3.0) -> np.ndarray:
        """Punts (x, y, z) al llarg de totes les corbes, densificats cada `step` metres."""
        pts = []
        for f in CONTOUR_FILES:
            g = json.loads((self.dir / f).read_text(encoding="utf-8"))
            for feat in g["features"]:
                z = float(feat["properties"]["elevation"])
                geom = shape(feat["geometry"])
                lines = list(geom.geoms) if hasattr(geom, "geoms") else [geom]
                for ln in lines:
                    c = np.asarray(ln.coords)
                    x, y = self._etrs_to_local(c[:, 0], c[:, 1])
                    dense = shapely.segmentize(LineString(np.column_stack([x, y])), step)
                    d = np.asarray(dense.coords)
                    pts.append(np.column_stack([d, np.full(len(d), z)]))
        return np.vstack(pts)

    def contour_heights(self, GX: np.ndarray, GY: np.ndarray, coast_pts: np.ndarray | None) -> tuple[np.ndarray, np.ndarray]:
        """Alçada interpolada (TIN) de les corbes i pes de confiança [0..1] per cel·la."""
        P = self.contour_points()
        if coast_pts is not None and len(coast_pts):
            P = np.vstack([P, np.column_stack([coast_pts, np.zeros(len(coast_pts))])])
        frames = self.frames()
        union = shapely.union_all(frames)
        H, valid = _harmonic_from_constraints(P, GX, GY, union.buffer(30))
        # Pes: distància dins el marc de les finestres
        flat = shapely.points(GX.ravel(), GY.ravel())
        inside = shapely.contains_xy(union, GX.ravel(), GY.ravel())
        dist = shapely.distance(union.boundary, flat)
        W = np.where(inside, _smoothstep(0, CONTOUR_FADE_M, dist), 0.0).reshape(GX.shape)
        W = W * valid
        return H, W

    # -- DSM ALOS ----------------------------------------------------------------
    def dsm_heights(self, GX: np.ndarray, GY: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        import rasterio

        if not self.has_dsm:
            return np.zeros_like(GX), np.zeros_like(GX)
        with rasterio.open(self.dir / DSM_FILE) as ds:
            A = ds.read(1).astype(float)
            nod = ds.nodata
            inv = ~ds.transform
            lon, lat = self._local_to_lonlat(GX.ravel(), GY.ravel())
            ux, uy = self._wgs_to_utm.transform(lon, lat)
            col, row = inv * (ux, uy)
        col = np.asarray(col) - 0.5
        row = np.asarray(row) - 0.5
        nr, nc = A.shape
        valid = (col >= 0) & (col <= nc - 1) & (row >= 0) & (row <= nr - 1)
        c0 = np.clip(np.floor(col).astype(int), 0, nc - 2)
        r0 = np.clip(np.floor(row).astype(int), 0, nr - 2)
        fc, fr = np.clip(col - c0, 0, 1), np.clip(row - r0, 0, 1)
        if nod is not None:
            A = np.where(A == nod, 0.0, A)
        H = (A[r0, c0] * (1 - fc) * (1 - fr) + A[r0, c0 + 1] * fc * (1 - fr)
             + A[r0 + 1, c0] * (1 - fc) * fr + A[r0 + 1, c0 + 1] * fc * fr)
        H = np.where(valid, H, 0.0).reshape(GX.shape)
        cell = float(GX[0, 1] - GX[0, 0])
        H = _gauss_blur(H, 25.0 / cell)  # 30 m nominals: fora soroll d'edificis i arbres
        # Pes amb fosa cap a les vores del ràster
        dc = np.minimum(col, nc - 1 - col) * 8.67
        dr = np.minimum(row, nr - 1 - row) * 8.67
        W = np.where(valid, _smoothstep(0, DSM_FADE_M, np.minimum(dc, dr)), 0.0).reshape(GX.shape)
        return H, W


    # -- LiDAR ICGC (esplanades que les corbes de 5 m no veuen) ------------------------
    def apply_lidar(self, GX: np.ndarray, GY: np.ndarray, H: np.ndarray) -> np.ndarray:
        from scipy.ndimage import map_coordinates

        for f in LIDAR_FILES:
            if not (self.dir / f).exists():
                continue
            d = json.loads((self.dir / f).read_text(encoding="utf-8"))
            Z = _gauss_blur(np.array(d["z"], float), 0.45)
            lon, lat = self._local_to_lonlat(GX.ravel(), GY.ravel())
            from pyproj import Transformer
            e, n = Transformer.from_crs(4326, 25831, always_xy=True).transform(lon, lat)
            c, r = (e - d["x0"]) / d["step"], (n - d["y0"]) / d["step"]
            edge = np.minimum(np.minimum(c, Z.shape[1] - 1 - c), np.minimum(r, Z.shape[0] - 1 - r)) * d["step"]
            w = _smoothstep(0, d["fade"], edge).reshape(H.shape)
            z = map_coordinates(Z, [r, c], order=1, mode="nearest").reshape(H.shape)
            H = w * z + (1 - w) * H
        return H


def build_real_heights(data_dir: Path, ll2xy, GX, GY, D, H_proc, coast_line) -> tuple[np.ndarray, np.ndarray, dict]:
    """Combina corbes MDT02 + DSM ALOS + terreny procedural.

    Retorna (H, W_real, info): H combinat, pes del relleu real (0 = procedural) i estadístiques.
    El mar (D < 0) i la franja de platja es deixen al procedural perquè la costa encaixi.
    """
    rt = RealTerrain(data_dir, ll2xy)
    if not rt.available:
        print("   (sense dades de relleu a blender/data/relleu: terreny procedural)")
        return H_proc, np.zeros_like(H_proc), {"source": "procedural"}

    coast = shapely.segmentize(coast_line, 6.0)
    coast_pts = np.asarray(coast.coords)
    Hc, Wc = rt.contour_heights(GX, GY, coast_pts)
    Hd, Wd = rt.dsm_heights(GX, GY)

    # Biaix del DSM (superfície) respecte del terreny: mediana on totes dues fonts són fiables
    both = (Wc > 0.95) & (Wd > 0.95) & (D > 30)
    bias = float(np.median(Hd[both] - Hc[both])) if both.sum() > 50 else 0.0
    Hd = np.maximum(Hd - bias, 0.0)

    H_far = Wd * Hd + (1 - Wd) * H_proc            # DSM on n'hi ha, si no procedural
    H_real = Wc * Hc + (1 - Wc) * H_far            # les corbes MDT02 manen
    H_real = rt.apply_lidar(GX, GY, H_real)        # on hi ha LiDAR, mana el LiDAR
    W_real = np.maximum(Wc, Wd)

    # Terra: no per sota del nivell del mar i fosa cap al perfil de platja a la vora de l'aigua
    land = D > 0
    shore = _smoothstep(4.0, 30.0, D)
    H_land = shore * np.maximum(H_real, 0.25) + (1 - shore) * H_proc
    H = np.where(land, H_land, H_proc)
    W_real = np.where(land, W_real * shore, 0.0)
    info = {
        "source": "LiDAR 1 m (ICGC CC BY 4.0) + MDT02 2 m (corbes 5 m, CNIG CC BY 4.0) + ALOS AW3D30 (JAXA) + procedural",
        "dsmBiasM": round(bias, 2),
        "contourCoverage": round(float((Wc > 0.5).mean()), 3),
        "dsmCoverage": round(float((Wd > 0.5).mean()), 3),
    }
    return H, W_real, info
