"""
Estació de Calella (R1): vies, andanes i terreny.

Traçats d'OpenStreetMap (© col·laboradors, ODbL): les tres vies, les dues andanes i la planta de l'edifici.
El dibuix el fa src/world/TrainStation.ts amb public/data/station.json. Per refer només aquest fitxer:
`python blender/estacio.py`.

Terreny: entre l'estació i el rierany dels Frares no hi ha corbes de nivell reals i el model de superfície
deixava un clot de gairebé 5 m sota la via, impossible per a un tren. `anivella` hi posa la via plana entre
els dos punts on el relleu ja és bo, i el pla de mar amb el mateix perfil que té just abans de l'estació.
INFERIT (no mesurat): cal contrastar-ho amb el LiDAR de l'ICGC si mai es torna a baixar.
"""

from __future__ import annotations

import json
import math
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
import shapely
from shapely.geometry import LineString, Polygon
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[1]
BUILDING_WAY, SIDE_WAY, ISLAND_WAY = "218663430", "218663452", "218663449"
# Tram on el joc fa servir les vies reals en comptes de l'eix del corredor
JOIN_X = (459.5, 1000.7)
VIA_1 = [(459.5, 14.3), (525.0, 43.9), (641.4, 96.5), (732.5, 137.7), (766.3, 152.6), (847.1, 188.2), (893.7, 206.1), (945.2, 223.1), (1000.7, 242.6)]
VIA_2 = [(459.5, 14.3), (506.1, 32.5), (539.9, 46.5), (578.5, 63.6), (585.4, 66.7), (643.0, 92.7), (722.1, 128.5), (767.9, 149.1), (849.3, 184.8), (895.6, 203.3), (924.8, 213.7), (1000.7, 242.6)]
VIA_4 = [(506.1, 32.5), (541.0, 43.6), (560.8, 50.1), (566.1, 51.8), (581.0, 56.6), (594.5, 60.9), (621.0, 71.4), (647.0, 83.3), (726.9, 118.3), (750.1, 129.2), (773.0, 139.8), (821.6, 167.3), (883.7, 195.0), (924.8, 213.7)]
#: De l'eix de la via a la vora de l'andana (mig cotxe, 1,47 m, i un espai de seguretat)
PLATFORM_EDGE_M = 1.68
# Tram on es corregeix el terreny i tram bo d'on es copia el perfil cap a mar
DIP_X = (600.0, 1010.0)
PROFILE_X = (480.0, 590.0)


def main_track(rail_center: LineString) -> LineString:
    """Via per on passa el tren: l'eix del corredor i, a l'estació, la via 1 real."""
    c = list(rail_center.coords)
    return LineString([p for p in c if p[0] < JOIN_X[0] - 8] + VIA_1 + [p for p in c if p[0] > JOIN_X[1] + 8])


def side_tracks() -> list[LineString]:
    return [LineString(VIA_2), LineString(VIA_4)]


def anivella(H: np.ndarray, GX: np.ndarray, GY: np.ndarray, D: np.ndarray, track: LineString) -> np.ndarray:
    """Treu el clot de sota la via. Només apuja terreny, mai no n'abaixa."""
    cell = GX[0, 1] - GX[0, 0]
    x0, y0 = GX[0, 0], GY[0, 0]
    pts = shapely.points(GX.ravel(), GY.ravel())
    s = shapely.line_locate_point(track, pts)
    near = shapely.line_interpolate_point(track, s)
    nx = shapely.get_x(near).reshape(H.shape)
    dist = shapely.distance(track, pts).reshape(H.shape)
    seaward = (GY - shapely.get_y(near).reshape(H.shape)) < 0

    def rail_h(x: float) -> float:
        p = min((track.interpolate(k) for k in np.arange(0, track.length, 2.0)), key=lambda q: abs(q.x - x))
        return float(H[int(round((p.y - y0) / cell)), int(round((p.x - x0) / cell))])

    ha, hb = rail_h(DIP_X[0]), rail_h(DIP_X[1])
    t = np.clip((nx - DIP_X[0]) / (DIP_X[1] - DIP_X[0]), 0, 1)
    level = ha + (hb - ha) * t
    # Perfil de platja: alçada segons la distància a la línia de costa, copiat del tram anterior
    ref = (GX > PROFILE_X[0]) & (GX < PROFILE_X[1]) & seaward & (D > 0)
    bins = np.arange(0, 160, 10.0)
    prof = np.array([np.median(H[ref & (D >= b) & (D < b + 10)]) if (ref & (D >= b) & (D < b + 10)).any() else np.nan for b in bins])
    good = ~np.isnan(prof)
    shore = np.interp(D, bins[good] + 5, np.maximum.accumulate(prof[good]), left=0.0)
    target = np.where(seaward, np.minimum(level, shore), level)
    # Cap a la ciutat s'esvaeix entre 45 i 120 m de la via; als dos extrems, en 60 m
    fade = np.where(seaward, 1.0, np.clip((120 - dist) / 75, 0, 1))
    fade = fade * np.clip((nx - DIP_X[0] + 40) / 40, 0, 1) * np.clip((DIP_X[1] + 60 - nx) / 60, 0, 1)
    fade = np.where((D > 0) & (dist < 400), fade * fade * (3 - 2 * fade), 0.0)
    out = H + np.maximum(target - H, 0) * fade
    print(f"   estació: via anivellada a {ha:.1f}-{hb:.1f} m; fins a +{(out - H).max():.1f} m de terreny")
    return out


def _osm_ways(ids: set[str]) -> dict[str, list[tuple[float, float]]]:
    lat0, lon0, r = 41.61375, 2.65833, 6378137.0
    root = ET.parse(ROOT / "blender" / "data" / "calella_osm.osm").getroot()
    nodes = {n.get("id"): (math.radians(float(n.get("lon")) - lon0) * r * math.cos(math.radians(lat0)), math.radians(float(n.get("lat")) - lat0) * r)
             for n in root.iter("node") if n.get("lat")}
    return {w.get("id"): [nodes[n.get("ref")] for n in w.findall("nd") if n.get("ref") in nodes] for w in root.iter("way") if w.get("id") in ids}


def building_polygon() -> Polygon:
    return Polygon(_osm_ways({BUILDING_WAY})[BUILDING_WAY]).buffer(0)


def platforms() -> tuple[Polygon, Polygon]:
    """Andana de la via 1 i andana central, arrodonides fins a la vora de cada via."""
    ways = _osm_ways({SIDE_WAY, ISLAND_WAY})
    tracks = unary_union([LineString(VIA_1), LineString(VIA_2), LineString(VIA_4)])
    keep = tracks.buffer(PLATFORM_EDGE_M, quad_segs=2)

    def fit(raw: Polygon, grow: float) -> Polygon:
        # Creix cap a la via i s'hi retalla: la vora queda paral·lela al tren
        p = raw.buffer(grow, join_style=2).difference(keep)
        p = max(getattr(p, "geoms", [p]), key=lambda g: g.area)
        return p.simplify(0.06)

    side = Polygon(ways[SIDE_WAY]).buffer(0)
    side = max(getattr(side, "geoms", [side]), key=lambda g: g.area)
    side = unary_union([side, LineString([(531, 48.6), (606, 82.4), (700, 125.0), (764, 153.4)]).buffer(1.2, cap_style="flat")])
    island = Polygon(ways[ISLAND_WAY]).buffer(0)
    return fit(side, 0.6), fit(island, 0.6)


def _frame_rect(u0: float, u1: float, v0: float, v1: float) -> Polygon:
    """Rectangle en els eixos de l'edifici, com a TrainStation.ts: u al llarg de la via, v cap al carrer."""
    (ox, oy), (nx, ny) = (618.4, 88.7), (653.5, 104.3)
    n = math.hypot(nx - ox, ny - oy)
    ux, uy = (nx - ox) / n, (ny - oy) / n
    return Polygon([(ox + ux * u - uy * v, oy + uy * u + ux * v) for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))])


def access_opening() -> Polygon:
    """Tros de la tanca del carrer que s'obre davant de l'edifici i de l'accés."""
    return _frame_rect(-26, 38.7, 2, 16)


def clear_zone() -> Polygon:
    """On el nivell no ha de posar-hi cap edifici: andanes, edifici de viatgers i accés."""
    return unary_union([*platforms(), building_polygon(), _frame_rect(-26, 38.5, 2, 11.5)])


def write_json() -> None:
    to_game = lambda coords: [[round(x, 2), round(-y, 2)] for x, y in coords]
    side, island = platforms()
    b = building_polygon()
    (ROOT / "public" / "data" / "station.json").write_text(json.dumps({
        "note": "Generat per blender/estacio.py, en metres del joc (x, z)",
        "attribution": "Vies, andanes i edifici: © OpenStreetMap contributors (ODbL)",
        "tracks": {"1": to_game(VIA_1), "2": to_game(VIA_2), "4": to_game(VIA_4)},
        "side": to_game(unary_union([side, b]).exterior.coords),
        "island": to_game(island.exterior.coords),
    }, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"station.json: andana 1 {side.area:.0f} m², andana central {island.area:.0f} m²")


if __name__ == "__main__":
    write_json()
