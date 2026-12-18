"""
lidar_roofs.py — Alçària real, forma de la coberta i color del terrat/teulada dels edificis corrents.

Es treballa per blocs (illes o sectors) definits a blender/data/icgc/blocs.json. Per a cada bloc:

  1. `python blender/icgc/export_footprints.py <bloc>` exporta les plantes del Catastro (UTM 31N).
  2. `blender/icgc/extract_roofs_browser.js` (s'executa en una pestanya de https://geoserveis.icgc.cat/
     perquè l'entorn de build no hi arriba) mesura, per a cada volum, els percentils del model
     d'alçàries LiDAR 1 m 2021-2023, l'eix de pendent de la coberta i el color de l'ortofoto 25 cm 2025.
     El resultat es desa a blender/data/icgc/<bloc>_teulades.csv.
  3. Aquest mòdul llegeix el CSV, classifica cada coberta (pla, dues aigües, quatre aigües) i en dona
     l'alçària del ràfec, el pendent i el color, que build_calella_level.py fa servir en lloc de les
     plantes × 3,1 m i la teulada a l'atzar.

No s'inventa res: si un volum no té prou píxels LiDAR (< 25 m² nets) o les dades no són coherents
(volum a terra, alçàries barrejades), es queda amb les plantes del Catastro com fins ara.
Font: Institut Cartogràfic i Geològic de Catalunya (ICGC), CC BY 4.0.
"""

from __future__ import annotations

import colorsys
import csv
import json
import math
from dataclasses import dataclass
from pathlib import Path

from catastro_inspire import utm31_to_latlon

# Colors de coberta (sRGB 0..1). Són els centres dels grups de color mesurats a l'ortofoto del bloc
# pilot (k-means, 6 grups), una mica més saturats i foscos perquè l'ortofoto surt rentada pel sol.
ROOF_COLORS = {
    "Rajola": (220, 176, 150),     # terrat de rajola de terra cuita, el més habitual
    "Argila": (192, 153, 132),     # teula i rajola envellides
    "Sorra": (206, 184, 165),      # morter i rajola clara
    "Clar": (232, 209, 189),       # terrats pintats o grava clara
    "Terros": (143, 115, 103),     # teula fosca, molsa, ombres
    "Fosc": (110, 100, 98),        # tela asfàltica, plaques fosques
}
MIN_PX = 25            # m² nets de coberta per fer-se'n càrrec (la resta queda amb el Catastro)
GABLE_CONC = 55        # concentració de l'eix de pendent per dir «dues aigües»
HIP_CONC = 25          # … i per a «quatre aigües» (amb prou pendents perpendiculars)
HIP_PERP = 15
MIN_SLOPED = 0.25      # fracció mínima de píxels inclinats per considerar-la inclinada


def _stylize(rgb: tuple[int, int, int]) -> tuple[float, float, float]:
    h, l, s = colorsys.rgb_to_hls(*(c / 255 for c in rgb))
    r, g, b = colorsys.hls_to_rgb(h, l * 0.93, min(1.0, s * 1.25))
    return (round(r, 3), round(g, 3), round(b, 3))


PALETTE_ROOFS = {name: _stylize(rgb) for name, rgb in ROOF_COLORS.items()}


def nearest_color(rgb: tuple[float, float, float]) -> str:
    return min(ROOF_COLORS, key=lambda k: sum((a - b) ** 2 for a, b in zip(ROOF_COLORS[k], rgb)))


@dataclass
class RoofInfo:
    kind: str            # "pla" | "dues_aigues" | "quatre_aigues"
    eave_h: float        # alçària del ràfec (o del terrat) sobre el terra, m
    rise: float          # alçada de la carena sobre el ràfec, m (0 als terrats)
    slope_deg: float     # direcció de la línia de màxim pendent (eix), graus des de l'est, antihorari
    color: str           # clau de ROOF_COLORS
    n_px: int
    source: str          # bloc d'on surt


def classify(row: dict) -> RoofInfo | None:
    n = int(row["n_px"])
    p10, p25, p50, p75, p90 = (float(row[k]) for k in ("h_p10", "h_p25", "h_p50", "h_p75", "h_p90"))
    if n < MIN_PX or p50 < 2.0 or int(row["r"]) < 0:
        return None  # massa petit, a terra (pati, solar) o sense ortofoto
    color = nearest_color((int(row["r"]), int(row["g"]), int(row["b"])))
    sloped = int(row["n_px_pendent"]) / n
    conc, perp = float(row["concentracio_eix"]), float(row["pct_perpendicular"])
    spread = p90 - p10
    if p75 - p25 > 4.0:
        # alçàries barrejades dins el volum (cos alt + annex): terrat a la mediana
        return RoofInfo("pla", p50, 0.0, 0.0, color, n, "")
    if sloped >= MIN_SLOPED and 0.9 <= spread <= 5.0 and conc >= GABLE_CONC:
        return RoofInfo("dues_aigues", p10, min(max(spread, 0.8), 4.5), float(row["eix_pendent_graus"]), color, n, "")
    if sloped >= MIN_SLOPED and 0.9 <= spread <= 5.0 and conc >= HIP_CONC and perp >= HIP_PERP:
        return RoofInfo("quatre_aigues", p10, min(max(spread, 0.8), 4.5), float(row["eix_pendent_graus"]), color, n, "")
    return RoofInfo("pla", p50, 0.0, 0.0, color, n, "")


def load_roofs(data_dir: Path, ll2xy) -> list[tuple[str, float, float, RoofInfo]]:
    """Retorna (ref cadastral, x, y local del centroide, RoofInfo) de tots els blocs amb dades."""
    out = []
    blocks_file = data_dir / "blocs.json"
    if not blocks_file.exists():
        return out
    for block in json.loads(blocks_file.read_text(encoding="utf-8")):
        plantes, teulades = data_dir / f"{block}_plantes.json", data_dir / f"{block}_teulades.csv"
        if not (plantes.exists() and teulades.exists()):
            continue
        parts = json.loads(plantes.read_text(encoding="utf-8"))["parts"]
        with teulades.open(encoding="utf-8") as fh:
            rows = csv.DictReader(line for line in fh if not line.startswith("#"))
            for row in rows:
                info = classify(row)
                if info is None:
                    continue
                info.source = block
                pt = parts[int(row["idx"])]
                lat, lon = utm31_to_latlon(*pt["c"])
                x, y = ll2xy(lat, lon)
                out.append((pt["ref"], x, y, info))
    return out


def ridge_heights(ring, z_eave: float, rise: float, slope_deg: float):
    """Coberta a dues aigües: retorna (funció z(x, y), punt i vector de la carena).

    La carena és perpendicular a l'eix de pendent mesurat i passa pel mig de la planta en aquest eix,
    de manera que els vèrtexs més allunyats queden al ràfec i la resta pugen (els pinyons es tanquen
    amb paret)."""
    a = math.radians(slope_deg)
    ux, uy = math.cos(a), math.sin(a)
    s = [x * ux + y * uy for x, y in ring]
    smin, smax = min(s), max(s)
    s_r = (smin + smax) / 2
    w_neg, w_pos = max(s_r - smin, 0.5), max(smax - s_r, 0.5)

    def z(x: float, y: float) -> float:
        d = x * ux + y * uy - s_r
        return z_eave + rise * max(0.0, 1.0 - (abs(d) / (w_pos if d > 0 else w_neg)))

    return z, (ux, uy), s_r


def block_areas(data_dir: Path, ll2xy):
    """Rectangles (coordenades locals) dels blocs que ja tenen dades LiDAR.

    Dins d'aquests blocs, els volums petits sense mesura (casetes d'escala, coberts, cossos de < 25 m²)
    van amb terrat i no amb una teulada a quatre aigües a l'atzar: a Calella gairebé tots són terrats."""
    from shapely.geometry import Polygon

    out = []
    blocks_file = data_dir / "blocs.json"
    if not blocks_file.exists():
        return out
    for block, meta in json.loads(blocks_file.read_text(encoding="utf-8")).items():
        if not (data_dir / f"{block}_teulades.csv").exists():
            continue
        xmin, ymin, xmax, ymax = meta["bbox"]
        out.append(Polygon([ll2xy(*utm31_to_latlon(x, y)) for x, y in ((xmin, ymin), (xmax, ymin), (xmax, ymax), (xmin, ymax))]))
    return out
