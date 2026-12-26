"""
build_calella_level.py — Genera el nivell 3D de Calella (low-poly càlid) amb Blender.

Execució (Blender headless o Blender com a mòdul Python):

    blender --background --python blender/build_calella_level.py
    # o bé, amb `pip install bpy shapely pillow numpy scipy pyproj rasterio`:
    python blender/build_calella_level.py

Després cal comprimir amb Draco (el mòdul `bpy` de PyPI no porta Draco):

    node blender/split_level_zones.mjs   (parteix en zones + Draco → public/models/zones/)

o simplement `npm run build:level` (fa els dos passos).

Fonts de dades (blender/data/):
  * calella_osm.osm            — extracció d'OpenStreetMap (© OpenStreetMap contributors, ODbL)
  * buildings_mapa1..4.geojson — edificis amb plantes de la zona de Garbí / Far (OSM)
  * catastro/ (opcional)       — ZIP INSPIRE Buildings del Catastro (A.ES.SDGC.BU.*.zip). Si hi és,
                                 substitueix les plantes i alçades d'OSM per les reals i desactiva el
                                 farciment procedural dins el municipi. Vegeu blender/catastro_inspire.py.
  * relleu/                    — corbes MDT02 (CNIG, CC BY 4.0) + DSM ALOS AW3D30 (JAXA): relleu real.
                                 Vegeu blender/terrain_real.py. Sense la carpeta, terreny procedural.
  * public/data/locations.json — catàleg de localitzacions (alçades de referència on no hi ha relleu real)

Sortides:
  * blender/export/calella_base_raw.glb  (sense comprimir; split_level_zones.mjs el parteix a public/models/zones/)
  * public/models/calella_level.json     (metadades: graella del terreny, col·lisions, via R1, costa)
  * public/models/calella_terrain.bin    (alçades Int16 en cm)
  * public/models/calella_collision.bin  (màscara de bits d'edificis i mar)

Convencions: Blender X = Est, Y = Nord, Z = amunt. A Three.js (glTF Y-up): x = X, y = Z, z = -Y,
que coincideix amb CalellaLoader.latLonToLocal (+X Est, -Z Nord). Origen: Plaça de l'Església.
"""

from __future__ import annotations

import json
import math
import random
import struct
import sys
import xml.etree.ElementTree as ET
from functools import partial
from pathlib import Path

import numpy as np
import shapely
from shapely.geometry import LineString, MultiPolygon, Point, Polygon
from shapely.ops import linemerge, polygonize, unary_union
from shapely.strtree import STRtree

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
from catastro_inspire import load_catastro_parts  # noqa: E402
from terrain_real import build_real_heights  # noqa: E402
from street_furniture import (  # noqa: E402
    StreetFurniture, build_parking_geometry, ParkingLot, osm_lot_polygons, osm_square_polygons,
    lot_lamps_to_furniture, build_wall_geometry, school_wall_lines, LOT_WALL_H, LOT_WALL_T, SCHOOL_WALL_H, SCHOOL_WALL_T,
)
import facade_atlas  # noqa: E402
import lidar_roofs  # noqa: E402
import passeig_arbrat  # noqa: E402
import estacio  # noqa: E402
import passeig_puigvert  # noqa: E402
import tree_species  # noqa: E402
from street_rules import StreetRules  # noqa: E402
from osm_landscape import OsmLandscape, PALETTE_EXTRA  # noqa: E402

# ---------------------------------------------------------------------------
# Rutes i configuració
# ---------------------------------------------------------------------------
ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "blender" / "data"
EXPORT_DIR = ROOT / "blender" / "export"
PUBLIC_MODELS = ROOT / "public" / "models"
EXPORT_DIR.mkdir(parents=True, exist_ok=True)
PUBLIC_MODELS.mkdir(parents=True, exist_ok=True)

ORIGIN_LAT, ORIGIN_LON = 41.61375, 2.65833
EARTH_R = 6_378_137.0
COS0 = math.cos(math.radians(ORIGIN_LAT))

# Àrea del terreny (metres Blender: X est, Y nord)
T_MINX, T_MAXX = -2000.0, 1650.0
T_MINY, T_MAXY = -1200.0, 1800.0
T_CELL = 10.0  # 10 m: prou detall per al relleu real sense disparar la mida del GLB

COLL_CELL = 1.0           # resolució de la màscara de col·lisions (m)
COLL_SS = 4               # sobremostreig: una cel·la és sòlida si el polígon en cobreix ≥ la meitat
BUILDING_SINK_Z = -1.5    # enfonsar base d'edificis (pendents)
FLOOR_H = 3.1
TILE = 1250.0             # mida de les zones: cada bloc es desa en un fitxer GLB propi (càrrega per zones)
LOD_SPLIT = 4             # cada zona es parteix en 4×4 cel·les d'edificis (312,5 m) per al LOD
LOD_CELL = TILE / LOD_SPLIT

rng = random.Random(1918)  # any de la Caseta de treure barques :)


def ll2xy(lat: float, lon: float) -> tuple[float, float]:
    return (math.radians(lon - ORIGIN_LON) * EARTH_R * COS0, math.radians(lat - ORIGIN_LAT) * EARTH_R)


def srgb2lin(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------------------
# Paleta (sRGB) — estil low-poly càlid de les imatges de referència
# ---------------------------------------------------------------------------
PALETTE = {  # colors i rugositat de docs/guia_estil_blender_claude.md (secció 2.2)
    "Facana_Crema": ((0.937, 0.898, 0.82), 0.82, True, 0),  # #EFE5D1
    "Facana_Ocre": ((0.91, 0.824, 0.675), 0.82, True, 0),  # #E8D2AC
    "Facana_Rosa": ((0.925, 0.839, 0.776), 0.82, True, 0),  # #ECD6C6
    "Facana_Blanc": ((0.957, 0.945, 0.918), 0.75, True, 0),  # #F4F1EA
    "Pedra_Esglesia": ((0.788, 0.643, 0.447), 0.85, False, 0),  # #C9A472
    "Teula": ((0.722, 0.353, 0.227), 0.78, False, 0),  # #B85A3A
    "Terrat": ((0.851, 0.804, 0.722), 0.9, False, 0),  # #D9CDB8
    "Asfalt": ((0.416, 0.424, 0.439), 0.7, False, 0),  # #6A6C70 gris asfalt (abans #3B4252, massa blavós)
    "Paviment": ((0.784, 0.722, 0.635), 0.8, False, 0),  # #C8B8A2
    "Cami_Terra": ((0.761, 0.635, 0.478), 1.0, False, 0),  # #C2A27A
    "Sorra": ((0.949, 0.851, 0.651), 1.0, False, 0),  # #F2D9A6
    "Terra_Urbana": ((0.761, 0.741, 0.702), 0.95, False, 0),  # #C2BDB3 voreres i terra urbà gris clar
    "Vorera": ((0.69, 0.68, 0.655), 0.9, False, 0),  # #B0ADA7 panot gris de les voreres (street_rules.py)
    "Vorada": ((0.851, 0.831, 0.788), 0.85, False, 0),  # #D9D4C9 pedra de la vorada
    "Gespa": ((0.431, 0.561, 0.306), 1.0, False, 0),  # #6E8F4E
    "Herba_Seca": ((0.659, 0.643, 0.396), 1.0, False, 0),  # #A8A465
    "Roca": ((0.604, 0.455, 0.345), 0.95, False, 0),  # #9A7458
    "Balast": ((0.431, 0.388, 0.349), 1.0, False, 0),  # #6E6359
    "Rail": ((0.361, 0.353, 0.345), 0.45, False, 0.6),  # #5C5A58
    "Mar": ((0.055, 0.455, 0.565), 0.15, False, 0.18),  # #0E7490
    "Escuma": ((0.957, 0.945, 0.918), 0.6, False, 0),  # #F4F1EA
    "Tronc": ((0.42, 0.31, 0.227), 0.95, False, 0),  # #6B4F3A
    "Fulla_Platan": ((0.29, 0.486, 0.267), 0.9, False, 0),  # #4A7C44
    "Fulla_Pi": ((0.176, 0.353, 0.212), 0.9, False, 0),  # #2D5A36
    "Far_Blanc": ((0.957, 0.945, 0.918), 0.75, False, 0),  # #F4F1EA
    "Metall_Fosc": ((0.184, 0.204, 0.251), 0.5, False, 0.3),  # #2F3440
    "Maó": ((0.659, 0.345, 0.243), 0.9, False, 0),  # #A8583E
    "Llum_Calida": ((0.992, 0.729, 0.455), 0.2, False, 0),  # #FDBA74
    # Zona blava i cotxes aparcats (street_furniture.py)
    "Pintura_Blava": ((0.122, 0.392, 0.761), 0.6, False, 0),  # #1F64C2
    "Pintura_Verda": ((0.118, 0.518, 0.286), 0.6, False, 0),  # #1E8449
    "Vidre_Fosc": ((0.169, 0.204, 0.251), 0.25, False, 0.2),  # #2B3440
    "Cotxe_Blanc": ((0.91, 0.91, 0.89), 0.4, False, 0.3),
    "Cotxe_Gris": ((0.58, 0.6, 0.62), 0.4, False, 0.4),
    "Cotxe_Vermell": ((0.69, 0.2, 0.17), 0.4, False, 0.3),
    "Cotxe_Blau": ((0.2, 0.33, 0.55), 0.4, False, 0.3),
    "Cotxe_Negre": ((0.12, 0.12, 0.13), 0.4, False, 0.3),
    "Cotxe_Groc": ((0.93, 0.74, 0.25), 0.4, False, 0.3),
}
PALETTE.update(PALETTE_EXTRA)  # paisatge i equipaments d'OSM (osm_landscape.py, tree_species.py)
# Cobertes amb el color mesurat a l'ortofoto de l'ICGC (lidar_roofs.py) i pinyons de les teulades a
# dues aigües (paret llisa del color de la façana, sense finestres)
for _c, _rgb in lidar_roofs.PALETTE_ROOFS.items():
    PALETTE[f"Teula_{_c}"] = (_rgb, 0.8, False, 0)
    PALETTE[f"Terrat_{_c}"] = (_rgb, 0.92, False, 0)
for _c, _rgb in facade_atlas.WALLS.items():
    PALETTE[f"Facana_Pinyo_{_c}"] = (tuple(round(float(v) * 0.94, 3) for v in _rgb), 0.85, False, 0)
EMISSIVE = {"Llum_Calida": 2.0}  # guia: Emission Strength 1.5 - 2.5
FACADE_MATS = ["Facana_Crema", "Facana_Ocre", "Facana_Rosa", "Facana_Blanc"]


# ---------------------------------------------------------------------------
# Constructor de malles agregades (per material i per bloc)
# ---------------------------------------------------------------------------
class MeshBucket:
    def __init__(self):
        self.verts: list[tuple[float, float, float]] = []
        self.faces: list[tuple[int, ...]] = []
        self.uvs: list[list[tuple[float, float]] | None] = []

    def add_face(self, pts, uv=None):
        base = len(self.verts)
        self.verts.extend(pts)
        self.faces.append(tuple(range(base, base + len(pts))))
        self.uvs.append(uv)


BUCKETS: dict[tuple[str, int, int, str], MeshBucket] = {}

# Mentre es construeix un edifici genèric, totes les seves cares van a la cel·la LOD del seu
# centre (així un edifici sencer es mostra o s'amaga alhora i no queda partit entre zones).
BUILDING_ANCHOR: tuple[float, float] | None = None


def lod_cell(x: float, y: float) -> tuple[int, int]:
    return int(math.floor((x - T_MINX) / LOD_CELL)), int(math.floor((y - T_MINY) / LOD_CELL))


def bucket(mat: str, x: float, y: float) -> MeshBucket:
    if BUILDING_ANCHOR is not None:
        ci, cj = lod_cell(*BUILDING_ANCHOR)
        key = (mat, ci // LOD_SPLIT, cj // LOD_SPLIT, f"{ci}_{cj}")
    else:
        key = (mat, int(math.floor((x - T_MINX) / TILE)), int(math.floor((y - T_MINY) / TILE)), "")
    b = BUCKETS.get(key)
    if b is None:
        b = BUCKETS[key] = MeshBucket()
    return b


class LodBucket:
    """Caixes simples (una per edifici) amb color per cara: es veuen de lluny en lloc del detall."""

    def __init__(self):
        self.verts: list[tuple[float, float, float]] = []
        self.faces: list[tuple[int, ...]] = []
        self.colors: list[tuple[float, float, float]] = []

    def add_face(self, pts, rgb):
        base = len(self.verts)
        self.verts.extend(pts)
        self.faces.append(tuple(range(base, base + len(pts))))
        self.colors.append(rgb)


LOD_BUCKETS: dict[tuple[int, int], LodBucket] = {}
# Edificis pendents de convertir en LOD: (cel·la) → {(color paret, color coberta, alçada arrodonida): [(polígon, z0, z1)]}
LOD_PENDING: dict[tuple[int, int], dict[tuple, list]] = {}
LOD_STEP_Z = 2.5  # els veïns amb cobertes a ±1,25 m es fonen en un sol bloc


def add_lod_box(poly, z0, z1, wall_rgb, top_rgb, cx, cy):
    """Apunta un edifici per al LOD. Les cases veïnes del mateix color i alçada s'uneixen a
    `build_lod_meshes` (les mitgeres desapareixen), així el LOD pesa i dibuixa molt menys."""
    key = (top_rgb, round(z1 / LOD_STEP_Z))
    LOD_PENDING.setdefault(lod_cell(cx, cy), {}).setdefault(key, []).append((poly, z0, z1, wall_rgb))


def build_lod_meshes():
    for cell, groups in LOD_PENDING.items():
        lb = LOD_BUCKETS.setdefault(cell, LodBucket())
        for (top_rgb, _), items in groups.items():
            merged = unary_union([p.buffer(0.15, join_style="mitre") for p, _, _, _ in items])
            z0 = min(it[1] for it in items)
            z1 = max(it[2] for it in items)
            # Cada tram de paret pren el color de l'edifici original més proper (varietat de façanes)
            tree = STRtree([it[0] for it in items])
            for g in (merged.geoms if hasattr(merged, "geoms") else [merged]):
                if g.geom_type != "Polygon" or g.area < 6:
                    continue
                g = Polygon(g.exterior).simplify(1.0)  # sense patis: de lluny no es veuen
                if g.geom_type != "Polygon" or g.is_empty:
                    continue
                ring = list(g.exterior.coords)[:-1]
                if len(ring) < 3:
                    continue
                if not g.exterior.is_ccw:
                    ring = ring[::-1]
                n = len(ring)
                for k in range(n):
                    a, b = ring[k], ring[(k + 1) % n]
                    if math.hypot(b[0] - a[0], b[1] - a[1]) < 0.05:
                        continue
                    wall_rgb = items[int(tree.nearest(Point((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)))][3]
                    lb.add_face([(a[0], a[1], z0), (b[0], b[1], z0), (b[0], b[1], z1), (a[0], a[1], z1)], wall_rgb)
                # Coberta triangulada (els polígons fosos poden ser còncaus)
                for t in shapely.constrained_delaunay_triangles(g).geoms:
                    c = list(t.exterior.coords)[:3]
                    if (c[1][0] - c[0][0]) * (c[2][1] - c[0][1]) - (c[1][1] - c[0][1]) * (c[2][0] - c[0][0]) < 0:
                        c = [c[0], c[2], c[1]]
                    lb.add_face([(x, y, z1) for x, y in c], top_rgb)


def add_face(mat, pts, uv=None):
    cx = sum(p[0] for p in pts) / len(pts)
    cy = sum(p[1] for p in pts) / len(pts)
    bucket(mat, cx, cy).add_face(pts, uv)


# ---------------------------------------------------------------------------
# Lectura OSM
# ---------------------------------------------------------------------------
print("[1/9] Llegint OpenStreetMap…")
osm = ET.parse(DATA / "calella_osm.osm").getroot()
NODES = {n.get("id"): ll2xy(float(n.get("lat")), float(n.get("lon"))) for n in osm.findall("node")}
WAYS = {}
for w in osm.findall("way"):
    tags = {t.get("k"): t.get("v") for t in w.findall("tag")}
    pts = [NODES[nd.get("ref")] for nd in w.findall("nd") if nd.get("ref") in NODES]
    WAYS[w.get("id")] = (tags, pts)
RELS = []
for r in osm.findall("relation"):
    tags = {t.get("k"): t.get("v") for t in r.findall("tag")}
    members = [(m.get("type"), m.get("ref"), m.get("role")) for m in r.findall("member")]
    RELS.append((tags, members))


def rel_lines(tags_match, role="outer"):
    out = []
    for tags, members in RELS:
        if tags_match(tags):
            lines = [LineString(WAYS[ref][1]) for t, ref, rl in members
                     if t == "way" and ref in WAYS and rl == role and len(WAYS[ref][1]) > 1]
            out.append((tags, lines))
    return out


def rel_polys(tags_match):
    """Polígons de relacions multipolygon (outer menys inner: patis interiors)."""
    polys = []
    inners_by_tags = {id(t): ls for t, ls in rel_lines(tags_match, role="inner")}
    for tags, lines in rel_lines(tags_match):
        merged = linemerge(lines) if lines else None
        if merged is None:
            continue
        holes = list(polygonize(linemerge(inners_by_tags.get(id(tags), [])))) if inners_by_tags.get(id(tags)) else []
        for p in polygonize(merged):
            for h in holes:
                if p.contains(h.representative_point()):
                    p = p.difference(h)
            if p.is_valid and p.area > 20 and p.geom_type == "Polygon":
                polys.append((tags, p))
    return polys


def way_polys(tags_match):
    out = []
    for wid, (tags, pts) in WAYS.items():
        if tags_match(tags) and len(pts) >= 4 and pts[0] == pts[-1]:
            p = Polygon(pts)
            if not p.is_valid:
                p = p.buffer(0)
            if p.area > 4:
                out.append((tags, p))
    return out


# ---------------------------------------------------------------------------
# Costa, via del tren i platja
# ---------------------------------------------------------------------------
print("[2/9] Costa, via R1 i platja…")
rail_rel = rel_lines(lambda t: t.get("landuse") == "railway")
corr_lines = sorted([l for _, ls in rail_rel for l in ls], key=lambda l: -l.length)[:2]
corr_a, corr_b = corr_lines
if corr_a.coords[0][0] > corr_a.coords[-1][0]:
    corr_a = LineString(list(corr_a.coords)[::-1])
if corr_b.coords[0][0] > corr_b.coords[-1][0]:
    corr_b = LineString(list(corr_b.coords)[::-1])

# Centre de la via: punts mitjos entre les dues vores del corredor ferroviari
rail_center = []
for d in np.arange(0, corr_a.length, 6.0):
    pa = corr_a.interpolate(d)
    pb = corr_b.interpolate(corr_b.project(pa))
    rail_center.append(((pa.x + pb.x) / 2, (pa.y + pb.y) / 2))
rail_center = LineString(rail_center).simplify(0.8)
rail_center = LineString([c for c in rail_center.coords if T_MINX + 50 < c[0] < T_MAXX - 30])
rail_main = estacio.main_track(rail_center)  # per on passa el tren: a l'estació, la via 1 real

# Platja Gran: línia de mar (la més allunyada de la via); Garbí: vora de terra desplaçada cap al mar
beach_rels = rel_lines(lambda t: t.get("natural") == "beach")
pg_lines = [l for t, ls in beach_rels if "Gran" in t.get("name", "") for l in ls if len(l.coords) > 5]
pg_sea = max(pg_lines, key=lambda l: l.centroid.distance(rail_center))
garbi = [l for t, ls in beach_rels if "Garb" in t.get("name", "") for l in ls if len(l.coords) > 5][0]


def oriented(line: LineString) -> LineString:
    return line if line.coords[0][0] < line.coords[-1][0] else LineString(list(line.coords)[::-1])


pg_sea = oriented(pg_sea)
garbi = oriented(garbi)
garbi_sea = garbi.offset_curve(-30.0)  # dreta de la línia (SW→NE) = mar
if garbi_sea.centroid.distance(rail_center) < garbi.centroid.distance(rail_center):
    garbi_sea = garbi.offset_curve(30.0)
garbi_sea = oriented(garbi_sea)

coast_pts = [
    (-2400, -1330), (-1900, -1130), (-1600, -1010), (-1380, -925), (-1200, -860), (-1090, -820),
    (-1035, -790), (-1005, -765), (-992, -728), (-985, -690), (-962, -655), (-930, -628),
]
coast_pts += [c for c in garbi_sea.coords if c[0] > -925 and c[0] < -260]
coast_pts += [c for c in pg_sea.coords if c[0] > -230]
lx, ly = coast_pts[-1]
px, py = coast_pts[-6]
dx, dy = lx - px, ly - py
n = math.hypot(dx, dy)
for k in range(1, 6):
    coast_pts.append((lx + dx / n * 220 * k, ly + dy / n * 220 * k))
COAST = LineString(coast_pts).simplify(0.5)
LAND = Polygon(list(COAST.coords) + [(3000, 3500), (-3000, 3500)]).buffer(0)

# Zona de platja: entre la costa i la vora del corredor ferroviari que mira al mar
corr_sea_edge = corr_a if corr_a.centroid.distance(COAST) < corr_b.centroid.distance(COAST) else corr_b
corr_land_edge = corr_b if corr_sea_edge is corr_a else corr_a
CORRIDOR = Polygon(list(corr_a.coords) + list(corr_b.coords)[::-1]).buffer(0)
beach_poly = Polygon(
    [c for c in COAST.coords if -935 < c[0] < 1500]
    + [c for c in corr_sea_edge.coords if -935 < c[0] < 1500][::-1]
).buffer(0)
BEACH = beach_poly.difference(CORRIDOR.buffer(1.0)).intersection(LAND)
# Passos per creuar la via (dades OSM, no inventats): carrers i camins que tallen una via
# railway=rail. Inclou el pas a nivell (railway=level_crossing), els passos de vianants
# (railway=crossing): s'obre la col·lisió del corredor, s'interrompen les tanques i es pavimenta la
# franja sobre el balast. Els passos soterrats (tunnel=yes) no hi són: la via hi queda tancada i es
# creuen per sota (src/world/Underpasses.ts, que es construeix en carregar el joc).
_RAIL_LINES = unary_union([LineString(pts) for t, pts in WAYS.values() if t.get("railway") == "rail" and len(pts) > 1])
# La riera de Capaspre passa per sota del pont de la via, encara que a OSM aquestes vies no diguin tunnel=yes
UNDER_RAIL_BRIDGE = ("1550410267", "679916970")
RAIL_CROSSINGS = []  # (franja Polygon, descripció)
for _wid, (_t, _pts) in WAYS.items():
    if _wid in UNDER_RAIL_BRIDGE or len(_pts) < 2 or not _t.get("highway") or _t.get("bridge") or _t.get("tunnel") or _t.get("access") in ("private", "no"):
        continue
    _ln = LineString(_pts)
    if not _ln.intersects(_RAIL_LINES):
        continue
    _x = _ln.intersection(_RAIL_LINES)
    _x = _x if _x.geom_type == "Point" else _x.centroid
    if not CORRIDOR.buffer(2.0).contains(_x):
        continue
    _half = 2.5 if _t["highway"] not in ("footway", "path", "steps", "cycleway", "pedestrian") else 1.5
    _strip = _ln.intersection(CORRIDOR.buffer(4.0)).buffer(_half, cap_style="flat").intersection(CORRIDOR.buffer(3.0))
    if not _strip.is_empty:
        _kind = "soterrat" if _t.get("tunnel") else "a nivell"
        RAIL_CROSSINGS.append((_strip, f"{_t.get('highway')} {_wid} ({_kind}) x={_x.x:.0f} y={_x.y:.0f}"))
RAIL_CROSS_UNION = unary_union([c for c, _ in RAIL_CROSSINGS]) if RAIL_CROSSINGS else Polygon()
FENCES = passeig_puigvert.RailFences(rail_center, CORRIDOR, [c for c, _ in RAIL_CROSSINGS])
FENCES.write(ROOT / "public" / "data" / "passeig_railings.json")
print(f"   Passos per creuar la via (OSM): {len(RAIL_CROSSINGS)}")
for _, _d in RAIL_CROSSINGS:
    print(f"      {_d}")
# Cala de Platja de les Roques (sota el Far)
cove = Point(ll2xy(41.60695, 2.6461)).buffer(38).intersection(LAND.difference(LAND.buffer(-26)))
BEACH = unary_union([BEACH, cove])
# Límit real de la sorra (OSM natural=beach): entre la via i la sorra hi ha el Passeig Manuel
# Puigvert amb els plàtans, no platja (blender/osm_landscape.py)
PRIMS: dict = {}  # primitives de geometria per a osm_landscape (s'omplen més avall)
LANDSCAPE = OsmLandscape(osm, WAYS, ll2xy, PRIMS, random.Random(1952))
BEACH, PASSEIG_STRIP, BEACH_LAND_EDGE = LANDSCAPE.split_beach(BEACH, CORRIDOR)
print(f"   platja (OSM): {LANDSCAPE.stats.get('platja_m2', 0):,} m², franja del passeig: {LANDSCAPE.stats.get('passeig_franja_m2', 0):,} m²")

# ---------------------------------------------------------------------------
# Localitzacions (alçades de referència)
# ---------------------------------------------------------------------------
LOCS = json.loads((ROOT / "public" / "data" / "locations.json").read_text(encoding="utf-8"))["locations"]
LOC_XY = {l["id"]: ll2xy(l["lat"], l["lon"]) for l in LOCS}
FAR_XY = ll2xy(41.60807, 2.64642)
TORR_XY = ll2xy(41.60783, 2.64181)

# ---------------------------------------------------------------------------
# Terreny procedural (graella)
# ---------------------------------------------------------------------------
print("[3/9] Terreny…")
gx = np.arange(T_MINX, T_MAXX + 0.1, T_CELL)
gy = np.arange(T_MINY, T_MAXY + 0.1, T_CELL)
GX, GY = np.meshgrid(gx, gy)  # GY rows south→north
flatx, flaty = GX.ravel(), GY.ravel()
dist = shapely.distance(COAST, shapely.points(flatx, flaty))
inside = shapely.contains_xy(LAND, flatx, flaty)
D = np.where(inside, dist, -dist).reshape(GX.shape)


def base_height(d, x, y):
    h = np.where(d < 100, 0.25 + 0.034 * d, 3.65 + 0.026 * (np.minimum(d, 950) - 100))
    h = h + 0.03 * np.maximum(d - 950, 0)
    # Turons (soroll suau) terra endins
    ph = [(0.0061, 0.0043, 1.3), (0.0037, -0.0071, 4.1), (0.011, 0.009, 2.2), (-0.0083, 0.0121, 5.7)]
    noise = sum(math.cos(0) * np.sin(x * a + y * b + c) for a, b, c in ph) / len(ph)
    h = h + noise * 9.0 * smoothstep(650, 1100, d)
    # Capaspre: Les Torretes i el Far, amb penya-segat cap al mar
    tor = 74 * np.exp(-((x - TORR_XY[0]) ** 2 + (y - TORR_XY[1]) ** 2) / (2 * 240 ** 2))
    ridge = 55 * np.exp(-((x + 1300) ** 2) / (2 * 260 ** 2)) * smoothstep(-700, -250, y)
    far = 51 * np.exp(-((x - FAR_XY[0]) ** 2 + (y - FAR_XY[1]) ** 2) / (2 * 75 ** 2))
    cap = np.maximum(np.maximum(tor, far), ridge) * smoothstep(2, 32, d)
    h = np.maximum(h, cap + 0.6 * smoothstep(0, 10, d))
    # Fons marí
    h = np.where(d < 0, np.maximum(-8.0, d * 0.09) - 0.2, h)
    return h


H_PROC = base_height(D, GX, GY)

# Relleu real: corbes MDT02 (CNIG) + DSM ALOS (JAXA), amb el procedural com a farciment.
# Vegeu blender/terrain_real.py. Sense les dades, el nivell continua sent 100 % procedural.
H, W_REAL, TERRAIN_INFO = build_real_heights(DATA / "relleu", ll2xy, GX, GY, D, H_PROC, COAST)
print(f"   relleu: {TERRAIN_INFO}")

# Ajust suau perquè el terreny coincideixi amb les alçades de locations.json, NOMÉS on no hi ha
# dades reals (allà manen les corbes; les alçades del catàleg són aproximades).
loc_err = []
for _ in range(3):
    for l in LOCS:
        x, y = LOC_XY[l["id"]]
        if not (T_MINX < x < T_MAXX and T_MINY < y < T_MAXY):
            continue
        i = int((x - T_MINX) / T_CELL)
        j = int((y - T_MINY) / T_CELL)
        if W_REAL[j, i] > 0.5:
            continue
        r = float(np.clip(l["elevationM"] - H[j, i], -15, 15))
        if abs(r) < 0.3:
            continue
        sig = 55.0
        w = np.exp(-((GX - x) ** 2 + (GY - y) ** 2) / (2 * sig ** 2)) * (D > 4) * (1 - W_REAL)
        H += r * w * 0.8
for l in LOCS:
    x, y = LOC_XY[l["id"]]
    if T_MINX < x < T_MAXX and T_MINY < y < T_MAXY:
        i = int((x - T_MINX) / T_CELL); j = int((y - T_MINY) / T_CELL)
        loc_err.append((l["id"], l["elevationM"], round(float(H[j, i]), 1), W_REAL[j, i] > 0.5))
print("   alçades (catàleg → terreny, real?):", [(a, b, c, "R" if d else "P") for a, b, c, d in loc_err])

H = estacio.anivella(H, GX, GY, D, rail_main)
NY, NX = H.shape


def ground(x: float, y: float) -> float:
    """Interpolació exacta sobre els triangles de la graella (diagonal (i,j)→(i+1,j+1))."""
    fx = (x - T_MINX) / T_CELL
    fy = (y - T_MINY) / T_CELL
    i = int(min(max(math.floor(fx), 0), NX - 2))
    j = int(min(max(math.floor(fy), 0), NY - 2))
    u, v = fx - i, fy - j
    h00, h10, h01, h11 = H[j, i], H[j, i + 1], H[j + 1, i], H[j + 1, i + 1]
    if u >= v:
        return float(h00 + u * (h10 - h00) + v * (h11 - h10))
    return float(h00 + v * (h01 - h00) + u * (h11 - h01))


# ---------------------------------------------------------------------------
# Usos del sòl
# ---------------------------------------------------------------------------
green_polys = [p for _, p in rel_polys(lambda t: t.get("leisure") == "park" or t.get("landuse") in ("forest",) or t.get("natural") in ("scrub", "wood"))]
green_polys += [p for _, p in way_polys(lambda t: t.get("leisure") in ("park", "garden", "pitch", "playground", "dog_park") or t.get("landuse") in ("grass", "forest", "cemetery") or t.get("natural") in ("scrub", "wood"))]
GREEN = unary_union([g for g in green_polys if g.area > 1500]) if green_polys else Polygon()
PARC_DALMAU = unary_union([p for t, p in rel_polys(lambda t: "Dalmau" in t.get("name", ""))])
FOREST = unary_union([p for _, p in rel_polys(lambda t: t.get("landuse") == "forest" or t.get("natural") == "scrub")])

# ---------------------------------------------------------------------------
# Carrers
# ---------------------------------------------------------------------------
print("[4/9] Carrers i places…")
ROAD_W = {
    "motorway": 14, "trunk": 12, "primary": 11, "primary_link": 7, "secondary": 9, "tertiary": 8,
    "unclassified": 6.5, "residential": 6.5, "service": 4.5, "living_street": 6, "pedestrian": 7,
    "footway": 2.6, "cycleway": 2.4, "path": 1.8, "track": 3.0, "steps": 2.4,
}
ASPHALT = {"motorway", "trunk", "primary", "primary_link", "secondary", "tertiary", "unclassified", "residential", "service"}
PAVED = {"living_street", "pedestrian", "footway", "cycleway", "steps"}
road_geoms = {"Asfalt": [], "Paviment": [], "Cami_Terra": []}
lot_block_geoms = []
road_lines_for_lots = []
# Vies d'OSM que al joc semblaven un carrer que no existeix (2026-12-17): la vorera del carrer de
# Sant Joan entre Sant Jaume i l'avinguda del Parc, cartografiada a part, es dibuixava com un segon
# carrer paral·lel que puja al costat del mercat.
SKIP_ROAD_WAYS = {"679916951", "1268343798"}
SKIP_ROAD_WAYS |= {"1160049676"}  # camí de dins l'estació: l'andana la fa src/world/TrainStation.ts
# Normes de l'usuari per carrer: cotxes, arbres, fanals i voreres (blender/data/normes_carrers.json)
RULES = StreetRules({k: v for k, v in WAYS.items() if k not in SKIP_ROAD_WAYS}, ll2xy)
SIDEWALK_WAYS = RULES.ways_with("voreres")  # la calçada i les voreres es dibuixen quan ja hi ha els edificis
SIDEWALK_ROADS = []  # l'amplada d'OSM d'aquests carrers: reserva l'espai, però no es dibuixa
for wid, (tags, pts) in WAYS.items():
    hw = tags.get("highway")
    if hw not in ROAD_W or len(pts) < 2 or wid in SKIP_ROAD_WAYS:
        continue
    closed = pts[0] == pts[-1] and tags.get("area") == "yes"
    if closed and len(pts) >= 4:
        geom = Polygon(pts).buffer(0)
    else:
        line = LineString(pts)
        geom = line.buffer(RULES.road_width(wid, ROAD_W[hw]) / 2, cap_style="flat", join_style="round", quad_segs=2)
        if hw in ("residential", "living_street", "pedestrian", "tertiary", "secondary", "unclassified", "primary"):
            road_lines_for_lots.append((hw, line))
    in_town = GREEN.distance(geom.centroid) > 5 and D[int((geom.centroid.y - T_MINY) / T_CELL), int((geom.centroid.x - T_MINX) / T_CELL)] < 900
    if hw in ASPHALT or hw in ("living_street", "pedestrian"):
        lot_block_geoms.append(geom)
    if wid in SIDEWALK_WAYS:
        SIDEWALK_ROADS.append(geom)
    elif hw in ASPHALT:
        road_geoms["Asfalt"].append(geom)
    elif hw in PAVED or (hw == "path" and in_town):
        road_geoms["Paviment"].append(geom)
    else:
        road_geoms["Cami_Terra"].append(geom)
# Aparcaments tancats del mercat (zona blava): tot el terra és asfalt, sense gespa que hi traspuï
LOT_POLYS = osm_lot_polygons(WAYS)
for _wid, _nm, _lp in LOT_POLYS:
    road_geoms["Asfalt"].append(_lp)
# Places i zones de vianants (areas)
for _, p in way_polys(lambda t: t.get("place") == "square" or t.get("highway") == "pedestrian" and t.get("area") == "yes"):
    road_geoms["Paviment"].append(p)

# Passeig Manuel Puigvert: el terra és de sauló, no pavimentat (blender/passeig_arbrat.py)
GARDEN = passeig_arbrat.PasseigGarden(FENCES.passeig, FENCES.gates, LANDSCAPE.equipment_union())
GARDEN.write(ROOT / "public" / "data" / "passeig_garden.json")
_garden_ground = GARDEN.zone.difference(unary_union(road_geoms["Asfalt"]))
for _k in ("Paviment", "Cami_Terra"):
    road_geoms[_k] = [g for g in (g.difference(GARDEN.zone) for g in road_geoms[_k]) if not g.is_empty]

ROADS_UNION = unary_union(road_geoms["Asfalt"] + road_geoms["Paviment"] + SIDEWALK_ROADS)
OFFSET = {"Asfalt": 0.10, "Paviment": 0.14, "Cami_Terra": 0.07}


def drape_polygon(mat, geom, offset, max_seg=7.0, min_area=0.5):
    geom = geom.intersection(LAND.buffer(-0.5)) if mat != "Escuma" else geom
    polys = list(geom.geoms) if hasattr(geom, "geoms") else [geom]
    for p in polys:
        if not isinstance(p, Polygon) or p.area < min_area:
            continue
        p = shapely.segmentize(p, max_seg)
        tris = shapely.constrained_delaunay_triangles(p)
        for t in tris.geoms:
            c = list(t.exterior.coords)[:3]
            # assegurar orientació CCW (normal cap amunt)
            if (c[1][0] - c[0][0]) * (c[2][1] - c[0][1]) - (c[1][1] - c[0][1]) * (c[2][0] - c[0][0]) < 0:
                c = [c[0], c[2], c[1]]
            add_face(mat, [(x, y, ground(x, y) + offset) for x, y in c])


def drape_polygon_grid(mat, geom, offset, cell=4.0, min_area=0.5):
    """Com drape_polygon, però trossejat en una graella: les superfícies amples (aparcaments) segueixen
    el relleu i el terreny (gespa) no hi traspua pel mig dels triangles grans."""
    minx, miny, maxx, maxy = geom.bounds
    x = math.floor(minx / cell) * cell
    while x < maxx:
        y = math.floor(miny / cell) * cell
        while y < maxy:
            piece = geom.intersection(Polygon([(x, y), (x + cell, y), (x + cell, y + cell), (x, y + cell)]))
            if not piece.is_empty:
                drape_polygon(mat, piece, offset, max_seg=cell, min_area=min_area)
            y += cell
        x += cell


LOTS_UNION = unary_union([lp for _, _, lp in LOT_POLYS]) if LOT_POLYS else Polygon()
for mat, geoms in road_geoms.items():
    if not geoms:
        continue
    u = unary_union(geoms)
    if mat == "Cami_Terra":
        u = u.difference(ROADS_UNION)
    elif mat == "Asfalt":
        u = u.difference(unary_union(road_geoms["Paviment"]).buffer(0.05)) if road_geoms["Paviment"] else u
        if not LOTS_UNION.is_empty:
            _lots_u = u.intersection(LOTS_UNION)
            u = u.difference(LOTS_UNION)
            drape_polygon_grid(mat, _lots_u.simplify(0.1), OFFSET[mat])
    drape_polygon(mat, u.simplify(0.3), OFFSET[mat])

# Vorada: franja clara i lleugerament elevada a la vora de l'asfalt (separa calçada i vorera)
_asph_all = unary_union(road_geoms["Asfalt"])
if road_geoms["Paviment"]:
    _asph_all = _asph_all.difference(unary_union(road_geoms["Paviment"]).buffer(0.05))
_asph_all = _asph_all.simplify(0.3)
_kerb_all = _asph_all.buffer(0.35, join_style=2).difference(_asph_all).simplify(0.1)  # es dibuixa amb les voreres

# ---------------------------------------------------------------------------
# Via del tren R1: balast, rails i portal de túnel
# ---------------------------------------------------------------------------
print("[5/9] Via del tren R1…")
drape_polygon("Balast", CORRIDOR.intersection(LAND).buffer(-0.6).union(FENCES.ballast.buffer(-0.15)), 0.22)
drape_polygon("Gespa", FENCES.bed.buffer(-0.15), 0.24)  # parterre entre la via i la malla del passeig
if not RAIL_CROSS_UNION.is_empty:
    drape_polygon("Paviment", RAIL_CROSS_UNION.intersection(LAND), 0.3)  # franja dels passos sobre la via


def ribbon(mat, line: LineString, half_w: float, z_off: float, height: float = 0.0, step=6.0):
    L = line.length
    ds = list(np.arange(0, L, step)) + [L]
    prev = None
    for d in ds:
        p = line.interpolate(d)
        q = line.interpolate(min(d + 0.5, L)) if d < L else p
        r = line.interpolate(max(d - 0.5, 0))
        tx, ty = q.x - r.x, q.y - r.y
        tn = math.hypot(tx, ty) or 1
        nx_, ny_ = -ty / tn, tx / tn
        g = ground(p.x, p.y) + z_off
        cur = ((p.x + nx_ * half_w, p.y + ny_ * half_w, g), (p.x - nx_ * half_w, p.y - ny_ * half_w, g))
        if prev:
            a, b = prev
            c, e = cur
            if height <= 0:
                add_face(mat, [b, e, c, a])
            else:
                up = lambda v: (v[0], v[1], v[2] + height)
                add_face(mat, [up(b), up(e), up(c), up(a)])
                add_face(mat, [a, c, up(c), up(a)])
                add_face(mat, [e, b, up(b), up(e)])
        prev = cur


# Una sola via, per on passa el tren (la línia real ho és a tot el passeig), i tres a l'estació
TRACKS = [rail_main, *estacio.side_tracks()]
for track in TRACKS:
    for rail_off in (-0.72, 0.72):
        rl = track.offset_curve(rail_off)
        rl = rl if rl.geom_type == "LineString" else max(rl.geoms, key=lambda g: g.length)
        rl = LineString([c for c in rl.coords if LAND.contains(Point(c))]) if len(rl.coords) > 2 else rl
        if len(rl.coords) > 1:
            ribbon("Rail", oriented(rl), 0.07, 0.32, height=0.14)

for track in TRACKS:
    for d in np.arange(0, track.length, 1.6):
        p = track.interpolate(d)
        if not LAND.contains(p):
            continue
        q = track.interpolate(min(d + 0.5, track.length))
        r = track.interpolate(max(d - 0.5, 0))
        ang = math.atan2(q.y - r.y, q.x - r.x)
        g = ground(p.x, p.y) + 0.22
        c, s_ = math.cos(ang), math.sin(ang)
        hw, hl, hh = 0.13, 1.3, 0.12
        cs_ = [(p.x + dx * c - dy * s_, p.y + dx * s_ + dy * c) for dx, dy in ((-hw, -hl), (hw, -hl), (hw, hl), (-hw, hl))]
        add_face("Tronc", [(x, y, g + hh) for x, y in cs_])
        add_face("Tronc", [(cs_[0][0], cs_[0][1], g), (cs_[1][0], cs_[1][1], g), (cs_[1][0], cs_[1][1], g + hh), (cs_[0][0], cs_[0][1], g + hh)])
        add_face("Tronc", [(cs_[2][0], cs_[2][1], g), (cs_[3][0], cs_[3][1], g), (cs_[3][0], cs_[3][1], g + hh), (cs_[2][0], cs_[2][1], g + hh)])

# Portal del túnel cap al Capaspre (extrem sud-oest de la via)
sw = Point(rail_center.coords[0])
tdir = np.array(rail_center.coords[1]) - np.array(rail_center.coords[0])
tdir /= np.linalg.norm(tdir)


def box(mat, cx, cy, z0, sx, sy, sz, rot=0.0, uv_walls=False, top_mat=None):
    c, s = math.cos(rot), math.sin(rot)
    pts = []
    for dx, dy in ((-sx / 2, -sy / 2), (sx / 2, -sy / 2), (sx / 2, sy / 2), (-sx / 2, sy / 2)):
        pts.append((cx + dx * c - dy * s, cy + dx * s + dy * c))
    prism(mat, pts, z0, z0 + sz, top_mat=top_mat, uv_walls=uv_walls)


def prism(mat, ring, z0, z1, top_mat=None, uv_walls=False, ground_ref=None, bottom=False):
    ring = list(ring)
    if Polygon(ring).exterior.is_ccw is False:
        ring = ring[::-1]
    n = len(ring)
    s_acc = 0.0
    gref = z0 if ground_ref is None else ground_ref
    for k in range(n):
        a, b = ring[k], ring[(k + 1) % n]
        seg = math.hypot(b[0] - a[0], b[1] - a[1])
        if seg < 0.05:
            continue
        uv = None
        if uv_walls:
            uv = [(s_acc / 8.0, (z0 - gref) / FLOOR_H), (s_acc / 8.0 + seg / 8.0, (z0 - gref) / FLOOR_H),
                  (s_acc / 8.0 + seg / 8.0, (z1 - gref) / FLOOR_H), (s_acc / 8.0, (z1 - gref) / FLOOR_H)]
        add_face(mat, [(a[0], a[1], z0), (b[0], b[1], z0), (b[0], b[1], z1), (a[0], a[1], z1)], uv)
        s_acc += seg
    if top_mat is not False:
        add_face(top_mat or mat, [(x, y, z1) for x, y in ring])
    if bottom:
        add_face(top_mat or mat, [(x, y, z0) for x, y in ring[::-1]])


def cylinder(mat, cx, cy, z0, z1, r0, r1=None, sides=8, top_mat=None, rot=0.0):
    r1 = r0 if r1 is None else r1
    for k in range(sides):
        a0 = rot + 2 * math.pi * k / sides
        a1 = rot + 2 * math.pi * (k + 1) / sides
        add_face(mat, [
            (cx + r0 * math.cos(a0), cy + r0 * math.sin(a0), z0), (cx + r0 * math.cos(a1), cy + r0 * math.sin(a1), z0),
            (cx + r1 * math.cos(a1), cy + r1 * math.sin(a1), z1), (cx + r1 * math.cos(a0), cy + r1 * math.sin(a0), z1)])
    if top_mat is not False:
        add_face(top_mat or mat, [(cx + r1 * math.cos(rot + 2 * math.pi * k / sides), cy + r1 * math.sin(rot + 2 * math.pi * k / sides), z1) for k in range(sides)])


def cone(mat, cx, cy, z0, h, r, sides=8, rot=0.0):
    for k in range(sides):
        a0 = rot + 2 * math.pi * k / sides
        a1 = rot + 2 * math.pi * (k + 1) / sides
        add_face(mat, [(cx + r * math.cos(a0), cy + r * math.sin(a0), z0), (cx + r * math.cos(a1), cy + r * math.sin(a1), z0), (cx, cy, z0 + h)])


rot_t = math.atan2(tdir[1], tdir[0])
gz = ground(sw.x, sw.y)
for side in (-1, 1):
    ox, oy = -tdir[1] * side * 5.2, tdir[0] * side * 5.2
    box("Roca", sw.x + ox, sw.y + oy, gz - 1, 3.0, 2.0, 9.5, rot=rot_t)
box("Roca", sw.x - tdir[0] * 1.0, sw.y - tdir[1] * 1.0, gz + 6.5, 2.0, 13.4, 3.0, rot=rot_t)
box("Metall_Fosc", sw.x - tdir[0] * 3.0, sw.y - tdir[1] * 3.0, gz, 0.4, 8.4, 6.6, rot=rot_t)

# ---------------------------------------------------------------------------
# Edificis (OSM + geojson + farciment procedural d'illes)
# ---------------------------------------------------------------------------
print("[6/9] Edificis…")
buildings = []  # (Polygon, levels, kind)


def parse_levels(tags):
    for k in ("building:levels",):
        if k in tags:
            try:
                return max(1, int(float(str(tags[k]).split(";")[0])))
            except ValueError:
                pass
    if "height" in tags:
        try:
            return max(1, round(float(str(tags["height"]).replace("m", "")) / FLOOR_H))
        except ValueError:
            pass
    return None


for tags, p in way_polys(lambda t: "building" in t) + rel_polys(lambda t: "building" in t):
    buildings.append((p, parse_levels(tags), tags))
osm_union = unary_union([b[0] for b in buildings])
for f in sorted(DATA.glob("buildings_mapa*.geojson")):
    for ft in json.loads(f.read_text())["features"]:
        g = ft["geometry"]
        rings = [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]
        for poly in rings:
            p = Polygon([ll2xy(lat, lon) for lon, lat in poly[0]]).buffer(0)
            if p.area < 6 or osm_union.contains(p.representative_point()):
                continue
            buildings.append((p, parse_levels(ft.get("properties", {})), ft.get("properties", {})))

# Catastro INSPIRE (opcional): planta i nombre de plantes reals de cada volum.
CATASTRO_COVER = None
cat_parts = load_catastro_parts(DATA / "catastro")
if cat_parts:
    osm_tree = STRtree([b[0] for b in buildings])
    # Llocs on hi ha un hero asset modelat a mà: el volum genèric del Catastro hi sobraria.
    HERO_ZONES = unary_union([
        Point(FAR_XY).buffer(16),
        Point(TORR_XY).buffer(30),
        Point(LOC_XY["escorxador_municipal"][0] + 10, LOC_XY["escorxador_municipal"][1] + 8).buffer(4),
    ])
    cat_buildings = []
    # Alçària, coberta i color reals (LiDAR i ortofoto ICGC) dels blocs ja processats
    LIDAR_BY_REF: dict[str, list] = {}
    for _ref, _x, _y, _info in lidar_roofs.load_roofs(DATA / "icgc", ll2xy):
        LIDAR_BY_REF.setdefault(_ref, []).append((_x, _y, _info))
    lidar_hits = 0
    for cp in cat_parts:
        try:
            p = Polygon([ll2xy(la, lo) for la, lo in cp.exterior], [[ll2xy(la, lo) for la, lo in h] for h in cp.holes]).buffer(0)
        except ValueError:
            continue
        if p.is_empty or p.area < 6 or p.intersects(HERO_ZONES):
            continue
        if p.geom_type == "MultiPolygon":
            p = max(p.geoms, key=lambda g: g.area)
        tags = {"catastro": cp.ref, "building:levels": str(cp.floors)}
        if cp.year:
            tags["catastro:year"] = str(cp.year)
        if cp.use:
            tags["catastro:use"] = cp.use
        if cp.ref in LIDAR_BY_REF:
            _c = p.centroid
            _best = min(LIDAR_BY_REF[cp.ref], key=lambda t: math.hypot(t[0] - _c.x, t[1] - _c.y))
            if math.hypot(_best[0] - _c.x, _best[1] - _c.y) < 1.5:
                tags["lidar"] = _best[2]
                lidar_hits += 1
        # Hereta el nom/ús d'OSM (p. ex. l'església) si el volum cau dins d'un edifici amb nom.
        rp = p.representative_point()
        for i in osm_tree.query(rp, predicate="within"):
            for k, v in buildings[int(i)][2].items():
                if k in ("name", "tourism", "building", "amenity"):
                    tags.setdefault(k, v)
        cat_buildings.append((p, cp.floors, tags))
    CATASTRO_COVER = unary_union([b[0] for b in cat_buildings]).convex_hull
    cat_union = unary_union([b[0] for b in cat_buildings]).buffer(0.5)
    kept = [b for b in buildings if not cat_union.contains(b[0].representative_point())]
    print(f"   Catastro: {len(cat_buildings)} volums; OSM/geojson substituïts: {len(buildings) - len(kept)}")
    print(f"   LiDAR ICGC: {lidar_hits} volums amb alçària i coberta reals")
    buildings = cat_buildings + kept

# L'edifici de l'estació el fa src/world/TrainStation.ts; el Catastro hi té volums solts a sobre de les andanes
_station = estacio.clear_zone()
for _b in buildings:
    if _b[0].intersection(_station).area > 0.3 * _b[0].area:
        print(f"   estació: fora el volum {_b[2].get('catastro', _b[2].get('name', '?'))} x={_b[0].centroid.x:.0f} y={_b[0].centroid.y:.0f} {_b[0].area:.0f} m²")
buildings = [b for b in buildings if b[0].intersection(_station).area <= 0.3 * b[0].area]

# Zones on no es poden posar edificis procedurals
keep_clear = [Point(LOC_XY[l["id"]]).buffer(26 if l.get("isHQ") else 12) for l in LOCS]
hq = next(l for l in LOCS if l.get("isHQ"))
hqx, hqy = LOC_XY[hq["id"]]
keep_clear.append(Point(hqx, hqy - 18).buffer(14))  # punt d'aparició del jugador (z+18 a Three)
keep_clear.append(Point(hqx, hqy - 6).buffer(10))
BLOCKED_FOR_LOTS = unary_union(
    [unary_union(lot_block_geoms).buffer(0.3), GREEN.buffer(2), CORRIDOR.buffer(6), CORRIDOR.buffer(24).intersection(Polygon([(-260, -600), (1000, -600), (1000, 600), (-260, 600)])), BEACH.buffer(8), PASSEIG_STRIP.buffer(4), LAND.exterior.buffer(25)]
    + [b[0].buffer(1.2) for b in buildings] + keep_clear
)
lot_tree_geoms: list[Polygon] = []
lots = []
dense_zone = Polygon([(-330, -140), (-330, 260), (-200, 330), (150, 520), (520, 760), (1350, 700), (1350, 150), (900, 120), (-100, -260)])
for hw, line in road_lines_for_lots:
    half = ROAD_W[hw] / 2
    L = line.length
    for side in (-1, 1):
        d = rng.uniform(0, 5)
        while d < L - 4:
            p = line.interpolate(d)
            if not (T_MINX + 60 < p.x < T_MAXX - 60 and T_MINY + 60 < p.y < T_MAXY - 60):
                d += 20
                continue
            dz = D[int((p.y - T_MINY) / T_CELL), int((p.x - T_MINX) / T_CELL)]
            if CATASTRO_COVER is not None and CATASTRO_COVER.contains(p):
                d += 20  # dins el municipi el Catastro ja dona tots els edificis reals
                continue
            dense = dense_zone.contains(p)
            if dz > 1250 or (not dense and dz > 1050):
                d += 25
                continue
            front = rng.uniform(6.5, 11.5) if dense else rng.uniform(10, 15)
            depth = rng.uniform(13, 21) if dense else rng.uniform(9, 13)
            setback = 0.9 if dense else rng.uniform(3, 6)
            q = line.interpolate(min(d + 0.5, L))
            r = line.interpolate(max(d - 0.5, 0))
            tx, ty = q.x - r.x, q.y - r.y
            tn = math.hypot(tx, ty) or 1
            tx, ty = tx / tn, ty / tn
            nx_, ny_ = -ty * side, tx * side
            o = half + setback
            c0 = (p.x + nx_ * o, p.y + ny_ * o)
            ring = [c0, (c0[0] + tx * front, c0[1] + ty * front),
                    (c0[0] + tx * front + nx_ * depth, c0[1] + ty * front + ny_ * depth),
                    (c0[0] + nx_ * depth, c0[1] + ny_ * depth)]
            lot = Polygon(ring)
            ok = not BLOCKED_FOR_LOTS.intersects(lot)
            if ok and lot_tree_geoms:
                for other in lot_tree_geoms[-400:]:
                    if other.intersects(lot):
                        ok = False
                        break
            if ok:
                lot_tree_geoms.append(lot.buffer(0.15 if dense else 2.5))
                lev = rng.choice([2, 3, 3, 4, 4, 5]) if dense else rng.choice([1, 2, 2, 3])
                lots.append((lot, lev, {"procedural": "1"}))
                d += front + (rng.uniform(0, 0.6) if dense else rng.uniform(6, 14))
            else:
                d += 2.5 if dense else 5
print(f"   edificis OSM/geojson: {len(buildings)}, procedurals: {len(lots)}")
buildings += lots

# Equipaments: els volums dins d'un recinte d'hospital o d'escola d'OSM porten la textura d'equipament
# (facade_atlas: «hospital», «escola») i no la d'habitatge que els tocaria per l'any del Catastro.
EQUIP_AREAS = [("hospital", p) for _, p in way_polys(lambda t: t.get("amenity") == "hospital")] + \
              [("escola", p) for _, p in way_polys(lambda t: t.get("amenity") == "school")]
_equip_n = {"hospital": 0, "escola": 0}
for _p, _lv, _tags in buildings:
    _rp = _p.representative_point()
    for _kind, _area in EQUIP_AREAS:
        if _area.buffer(1.0).contains(_rp):
            _tags["ffc:equipament"] = _kind
            _equip_n[_kind] += 1
            break
print(f"   equipaments: {_equip_n['hospital']} volums d'hospital, {_equip_n['escola']} d'escola")

# Edificis singulars (calella_heroes.json): el volum genèric que queda sota un hero asset es treu i
# els veïns que el toquen es retallen per la planta del hero. Així cada casa veïna conserva totes
# les parets (abans el joc n'amagava els triangles que entraven a la planta i quedaven cares buides).
_hero_json_clip = PUBLIC_MODELS / "calella_heroes.json"
if _hero_json_clip.exists():
    _hero_solids = []
    for _f in json.loads(_hero_json_clip.read_text(encoding="utf-8")).get("footprints", []):
        _ring = _f.get("solid") or _f.get("polygon")
        if _ring and len(_ring) >= 3 and not _f.get("slot"):
            _hero_solids.append(Polygon([(x, -z) for x, z in _ring]).buffer(0))
    # Plantes amb "slot": el volum genèric de sota no es dibuixa però es queda a la llista (vegeu undrawn)
    _slots = [_f for _f in json.loads(_hero_json_clip.read_text(encoding="utf-8")).get("footprints", []) if _f.get("slot")]
    _slot_u = unary_union([Polygon([(x, -z) for x, z in _f["solid"]]).buffer(0) for _f in _slots])
    _hero_u = unary_union(_hero_solids)
    _hero_clip = _hero_u.buffer(0.25, join_style=2)
    _clipped, _dropped, _kept = 0, 0, []
    for _p, _lv, _tags in buildings:
        if not _p.intersects(_hero_clip):
            _kept.append((_p, _lv, _tags))
            continue
        if _p.intersection(_slot_u).area > 0.4 * _p.area:
            _kept.append((_p, _lv, {**_tags, "no_dibuixar": "1"}))
            continue
        _ov = _p.intersection(_hero_u).area
        if _ov > 0.4 * _p.area:
            _dropped += 1
            continue
        _rest = _p.difference(_hero_clip)
        if _rest.geom_type == "MultiPolygon":
            _rest = max(_rest.geoms, key=lambda g: g.area)
        if _rest.is_empty or _rest.geom_type != "Polygon" or _rest.area < 6:
            _dropped += 1
            continue
        _kept.append((_rest, _lv, _tags))
        _clipped += 1
    buildings = _kept
    print(f"   edificis singulars: {_dropped} volums genèrics trets, {_clipped} veïns retallats")

church = next((b for b in buildings if "Santa Maria" in b[2].get("name", "")), None)
roof_count = 0


def roof_hip(ring, z_top, rise, mat="Teula"):
    p = Polygon(ring)
    if not p.exterior.is_ccw:
        ring = ring[::-1]
        p = Polygon(ring)
    minw = 2 * p.area / p.length
    t = min(minw * 0.42, 4.5)
    inner = p.buffer(-t, join_style="mitre", mitre_limit=3.0)
    if inner.is_empty or inner.geom_type != "Polygon":
        return False
    icoords = list(inner.exterior.coords)[:-1]
    if len(icoords) != len(ring):
        return False
    if not inner.exterior.is_ccw:
        icoords = icoords[::-1]
    # alinear índexs (rotació amb distància mínima)
    best, bk = 1e18, 0
    n = len(ring)
    for k in range(n):
        s = sum(math.dist(ring[m], icoords[(m + k) % n]) for m in range(n))
        if s < best:
            best, bk = s, k
    icoords = [icoords[(m + bk) % n] for m in range(n)]
    for m in range(n):
        a, b = ring[m], ring[(m + 1) % n]
        ia, ib = icoords[m], icoords[(m + 1) % n]
        add_face(mat, [(a[0], a[1], z_top), (b[0], b[1], z_top), (ib[0], ib[1], z_top + rise), (ia[0], ia[1], z_top + rise)])
    add_face(mat, [(x, y, z_top + rise) for x, y in icoords])
    return True


def roof_gable(ring, z_eave, rise, slope_deg, roof_mat, gable_mat):
    """Teulada a dues aigües amb la carena perpendicular a l'eix de pendent mesurat amb LiDAR.

    Cada vessant és pla (z lineal amb la distància a la carena); les parets que queden per sota de la
    teulada es tanquen amb pinyons de paret llisa (gable_mat)."""
    p = Polygon(ring)
    if not p.exterior.is_ccw:
        ring = ring[::-1]
        p = Polygon(ring)
    zf, (ux, uy), s_r = lidar_roofs.ridge_heights(ring, z_eave, rise, slope_deg)
    cx, cy = ux * s_r, uy * s_r
    big = 4 * math.sqrt(p.area) + 50
    ridge = LineString([(cx - uy * big, cy + ux * big), (cx + uy * big, cy - ux * big)])
    halves = shapely.ops.split(p, ridge) if p.intersects(ridge) else [p]
    halves = list(halves.geoms) if hasattr(halves, "geoms") else list(halves)
    for half in halves:
        if half.geom_type != "Polygon" or half.area < 0.2:
            continue
        for t in shapely.constrained_delaunay_triangles(half).geoms:
            c = list(t.exterior.coords)[:3]
            if (c[1][0] - c[0][0]) * (c[2][1] - c[0][1]) - (c[1][1] - c[0][1]) * (c[2][0] - c[0][0]) < 0:
                c = [c[0], c[2], c[1]]
            add_face(roof_mat, [(x, y, zf(x, y)) for x, y in c])
    # pinyons: tram de paret entre el ràfec i la teulada (es parteix l'aresta on creua la carena)
    n = len(ring)
    for k in range(n):
        a, b = ring[k], ring[(k + 1) % n]
        da = (a[0] * ux + a[1] * uy) - s_r
        db = (b[0] * ux + b[1] * uy) - s_r
        pts = [a]
        if da * db < 0:
            t = da / (da - db)
            pts.append((a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])))
        pts.append(b)
        for q0, q1 in zip(pts, pts[1:]):
            z0_, z1_ = zf(*q0), zf(*q1)
            if max(z0_, z1_) < z_eave + 0.05 or math.dist(q0, q1) < 0.05:
                continue
            face = [(q0[0], q0[1], z_eave), (q1[0], q1[1], z_eave)]
            if z1_ > z_eave + 0.01:
                face.append((q1[0], q1[1], z1_))
            if z0_ > z_eave + 0.01:
                face.append((q0[0], q0[1], z0_))
            add_face(gable_mat, face)
    return True


# Façanes per tipologia (blender/facade_atlas.py): planta baixa amb portes i botigues només a les
# parets que donen a un carrer o plaça; la resta de parets (mitgeres, patis) només porta finestres.
STREET_TREE = STRtree([g for g in (ROADS_UNION.geoms if hasattr(ROADS_UNION, "geoms") else [ROADS_UNION])])
facade_rng = random.Random(1888)  # llavor fixa: el nivell surt sempre igual
FACADE_COUNT: dict[str, int] = {}


def facade_walls(ring, z0, z1, g_min, typ, color, levels):
    """Parets d'un volum amb UV en metres reals: u = crugies, v = plantes (textures repetides)."""
    t = facade_atlas.TYPOLOGIES[typ]
    up_mat = facade_atlas.material_name(typ, color, False)
    pb_mat = facade_atlas.material_name(typ, color, True)
    tile_w = 4 * t.bay_w
    u_off = facade_rng.randrange(4) * 0.25            # cada casa comença per una crugia diferent
    v_off = facade_rng.randrange(2) * 0.5             # … i les finestres enceses de nit canvien
    ring = list(ring)
    if Polygon(ring).exterior.is_ccw is False:
        ring = ring[::-1]
    n = len(ring)
    s_acc = 0.0
    for k in range(n):
        a, b = ring[k], ring[(k + 1) % n]
        seg = math.hypot(b[0] - a[0], b[1] - a[1])
        if seg < 0.05:
            continue
        u0, u1 = u_off + s_acc / tile_w, u_off + (s_acc + seg) / tile_w
        s_acc += seg
        # terra de referència de la paret: el punt més baix dels seus dos extrems
        gref = max(g_min, min(ground(a[0], a[1]), ground(b[0], b[1])))
        # normal exterior (anell antihorari): (dy, -dx)
        nx_, ny_ = (b[1] - a[1]) / seg, -(b[0] - a[0]) / seg
        mid = Point((a[0] + b[0]) / 2 + nx_ * 1.0, (a[1] + b[1]) / 2 + ny_ * 1.0)
        street = seg > 2.5 and len(STREET_TREE.query(mid, predicate="dwithin", distance=3.5)) > 0
        zf = gref + FLOOR_H  # sostre de la planta baixa
        if street and zf < z1 - 0.3:
            vb = lambda z: (z - gref) / FLOOR_H
            add_face(pb_mat, [(a[0], a[1], z0), (b[0], b[1], z0), (b[0], b[1], zf), (a[0], a[1], zf)],
                     [(u0, vb(z0)), (u1, vb(z0)), (u1, 1.0), (u0, 1.0)])
            zs, vbase = zf, zf
        else:
            zs, vbase = z0, gref
        vu = lambda z: v_off + (z - vbase) / (2 * FLOOR_H)
        add_face(up_mat, [(a[0], a[1], zs), (b[0], b[1], zs), (b[0], b[1], z1), (a[0], a[1], z1)],
                 [(u0, vu(zs)), (u1, vu(zs)), (u1, vu(z1)), (u0, vu(z1))])
    return up_mat


# Colors LOD (sRGB → lineal): la paret es fosqueja una mica per les finestres que no es veuen
LOD_WALL_RGB = {c: tuple(srgb2lin(float(v) * 0.86) for v in rgb) for c, rgb in facade_atlas.WALLS.items()}
LOD_TEULA = tuple(srgb2lin(c) for c in PALETTE["Teula"][0])
LOD_TERRAT = tuple(srgb2lin(c) for c in PALETTE["Terrat"][0])
LOD_PEDRA = tuple(srgb2lin(c) for c in PALETTE["Pedra_Esglesia"][0])

BUILDINGS_DRAWN = []  # (planta dibuixada, cota del ràfec més baix) per al mobiliari
LIDAR_COUNT: dict[str, int] = {}


def undrawn(poly, tags):
    """Volums que no es dibuixen: els de sota una planta amb "slot" (ala de llevant de l'Escola Pia) i el
    cos annex de la Policia Local (Catastro, part 8: 29 m², una planta). El tapava la planta antiga de la
    fàbrica; és a tocar de l'inici de partida i no en tenim cap foto: no es dibuixa ni fa col·lisió. Es queda
    a la llista perquè, si se'n tragués, la seqüència aleatòria canviaria façanes i arbres de tota la ciutat."""
    return "no_dibuixar" in tags or tags.get("catastro") == "1876603DG7017N" and poly.area < 35 and poly.distance(Point(197.5, 428.0)) < 4


LIDAR_BLOCKS = lidar_roofs.block_areas(DATA / "icgc", ll2xy)
for idx, (poly, levels, tags) in enumerate(buildings):
    poly = poly.simplify(0.35)
    if poly.geom_type != "Polygon" or poly.area < 6:
        continue
    ring = list(poly.exterior.coords)[:-1]
    if len(ring) < 3:
        continue
    BUILDING_ANCHOR = (poly.centroid.x, poly.centroid.y)
    gs = [ground(x, y) for x, y in ring]
    g_min, g_max = min(gs), max(gs)
    lid = tags.get("lidar")  # alçària i coberta mesurades (lidar_roofs.py)
    if lid is not None:
        levels = max(1, round((lid.eave_h - 0.5) / FLOOR_H))
    if levels is None:
        name = (tags.get("name", "") + tags.get("tourism", "") + tags.get("building", "")).lower()
        if "hotel" in name:
            levels = rng.choice([6, 7, 8])
        elif tags.get("building") in ("school", "hospital", "commercial", "retail", "industrial"):
            levels = rng.choice([2, 3])
        else:
            levels = rng.choice([2, 3, 3, 4, 5])
    is_church = church is not None and tags is church[2]
    if "catastro" not in tags and poly.area > 2500 and "hotel" not in (tags.get("name", "") + tags.get("tourism", "")).lower():
        levels = min(levels, 3)
    height = 19.0 if is_church else levels * FLOOR_H + 0.5
    z0 = g_min + BUILDING_SINK_Z
    z1 = g_max + height
    if lid is not None and not is_church:
        # ràfec a l'alçària LiDAR sobre el terra del centre de la planta (mai per sota del carrer més alt)
        z1 = max(ground(*BUILDING_ANCHOR) + lid.eave_h, g_max + 2.6)
        height = z1 - g_max
    BUILDINGS_DRAWN.append((poly, g_min + height))  # fanals de façana: cal paret prou alta
    wall = "Pedra_Esglesia" if is_church else FACADE_MATS[(idx * 7 + int(poly.centroid.x)) % len(FACADE_MATS)]
    year = int(tags.get("catastro:year", 0) or 0)
    if not is_church and year:
        # Color de façana segons l'època real de construcció (Catastro)
        if year < 1890:
            wall = ("Facana_Ocre", "Facana_Crema")[idx % 2]   # cases de cós del nucli antic
        elif year < 1940:
            wall = ("Facana_Rosa", "Facana_Crema")[idx % 2]   # modernisme i noucentisme
        elif year >= 1960:
            wall = "Facana_Blanc"                             # blocs i hotels del boom turístic
    hip = (poly.area < 650 and levels <= 5 and rng.random() < 0.75) or is_church
    gable = False
    roof_mat, flat_mat, parapet_mat = "Teula", "Terrat", "Teula"
    if lid is not None and not is_church:
        hip, gable = lid.kind == "quatre_aigues", lid.kind == "dues_aigues"
        roof_mat, flat_mat = f"Teula_{lid.color}", f"Terrat_{lid.color}"
        parapet_mat = "PINYO"  # l'ampit continua la paret (color de façana), no és de teula
        LIDAR_COUNT[lid.kind] = LIDAR_COUNT.get(lid.kind, 0) + 1
    elif not is_church and any(blk.contains(Point(BUILDING_ANCHOR)) for blk in LIDAR_BLOCKS):
        hip, flat_mat, parapet_mat = False, "Terrat_Rajola", "PINYO"  # volum petit dins un bloc mesurat
        LIDAR_COUNT["petit_terrat"] = LIDAR_COUNT.get("petit_terrat", 0) + 1
    if is_church:
        prism(wall, ring, z0, z1, top_mat=False, uv_walls=False, ground_ref=g_min)
    else:
        typ = facade_atlas.classify(tags, levels, facade_rng)
        colors = facade_atlas.TYPOLOGIES[typ].colors
        color = colors[(idx * 7 + int(poly.centroid.x)) % len(colors)]
        FACADE_COUNT[typ] = FACADE_COUNT.get(typ, 0) + 1
        if undrawn(poly, tags):
            facade_rng.randrange(4), facade_rng.randrange(2)  # els mateixos sorteigs que facade_walls
            BUILDINGS_DRAWN.pop()
            continue
        wall = facade_walls(ring, z0, z1, g_min, typ, color, levels)
    # Versió LOD: caixa amb l'alçada mitjana de la coberta i el color de la façana
    lod_top = z1 + (1.3 if hip else 0.6)
    lod_wall = LOD_PEDRA if is_church else LOD_WALL_RGB.get(color, LOD_WALL_RGB["Crema"])
    lod_roof = LOD_TEULA if (hip or poly.interiors) else LOD_TERRAT
    if lid is not None and not is_church:
        lod_top = z1 + (lid.rise * 0.5 if (hip or gable) else 0.6)
        lod_roof = tuple(srgb2lin(c) for c in PALETTE[flat_mat][0])
    add_lod_box(Polygon(ring), z0, lod_top, lod_wall, lod_roof, *BUILDING_ANCHOR)
    if poly.interiors:
        # Pati interior: parets mirant cap a dins i terrat triangulat amb forats
        for hole in poly.interiors:
            hr = list(hole.coords)[:-1]
            if Polygon(hr).exterior.is_ccw:
                hr = hr[::-1]
            for m in range(len(hr)):
                a, b = hr[m], hr[(m + 1) % len(hr)]
                seg = math.dist(a, b)
                add_face(wall, [(a[0], a[1], z0), (b[0], b[1], z0), (b[0], b[1], z1), (a[0], a[1], z1)],
                         [(0, (z0 - g_min) / (2 * FLOOR_H)), (seg / 16.0, (z0 - g_min) / (2 * FLOOR_H)), (seg / 16.0, (z1 - g_min) / (2 * FLOOR_H)), (0, (z1 - g_min) / (2 * FLOOR_H))])
        for t in shapely.constrained_delaunay_triangles(poly).geoms:
            c = list(t.exterior.coords)[:3]
            if (c[1][0] - c[0][0]) * (c[2][1] - c[0][1]) - (c[1][1] - c[0][1]) * (c[2][0] - c[0][0]) < 0:
                c = [c[0], c[2], c[1]]
            add_face(roof_mat if lid is not None else "Teula", [(x, y, z1) for x, y in c])
        continue
    rise = lid.rise if (lid is not None and not is_church) else (2.4 if poly.area < 300 else 3.2)
    if gable and roof_gable(ring, z1, rise, lid.slope_deg, roof_mat, f"Facana_Pinyo_{color}"):
        roof_count += 1
    elif hip and roof_hip(ring, z1, rise, mat=roof_mat):
        roof_count += 1
    else:
        # terrat amb ampit (parapet) de teula
        add_face(flat_mat, [(x, y, z1) for x, y in (ring if Polygon(ring).exterior.is_ccw else ring[::-1])])
        rr = ring if Polygon(ring).exterior.is_ccw else ring[::-1]
        for m in range(len(rr)):
            a, b = rr[m], rr[(m + 1) % len(rr)]
            add_face(f"Facana_Pinyo_{color}" if parapet_mat == "PINYO" else parapet_mat, [(a[0], a[1], z1), (b[0], b[1], z1), (b[0], b[1], z1 + 0.6), (a[0], a[1], z1 + 0.6)])

BUILDING_ANCHOR = None
build_lod_meshes()
print("   cel·les LOD amb edificis:", len(LOD_BUCKETS))
print("   cobertes LiDAR:", LIDAR_COUNT)
print("   façanes per tipologia:", ", ".join(f"{k} {v}" for k, v in sorted(FACADE_COUNT.items(), key=lambda kv: -kv[1])))

# ---------------------------------------------------------------------------
# Edificis singulars (hero assets)
# ---------------------------------------------------------------------------
print("[7/9] Edificis singulars…")
HERO_FOOTPRINTS = []
# Quan un edifici ja té model propi a calella_heroes.glb, la versió procedural d'aquí no es dibuixa
# (només se'n desa la planta): abans el joc n'amagava les parets però en quedaven peces surant
# (la llanterna del far, l'anella de la xemeneia, el barret de la torre de l'Escorxador...).
HERO_NAMES = set()
HERO_SOLID = {}
if _hero_json_clip.exists():
    for _f in json.loads(_hero_json_clip.read_text(encoding="utf-8")).get("footprints", []):
        HERO_NAMES.add(_f["name"])
        _ring = _f.get("solid") or _f.get("polygon")
        if _ring and len(_ring) >= 3:
            HERO_SOLID[_f["name"]] = Polygon([(x, -z) for x, z in _ring]).buffer(0)

# Far de Calella
fx, fy = FAR_XY
fg = ground(fx, fy)
face_sea = math.atan2(-0.6, 0.35)
if "Far" not in HERO_NAMES:
  box("Far_Blanc", fx - 4, fy + 3, fg - 1, 15, 9, 6.0, rot=face_sea, top_mat="Terrat")
  box("Far_Blanc", fx - 4, fy + 3, fg + 5.0, 15.6, 9.6, 0.5, rot=face_sea)
  cylinder("Far_Blanc", fx, fy, fg - 1, fg + 19, 2.5, 1.9, sides=10)
  cylinder("Metall_Fosc", fx, fy, fg + 19, fg + 19.35, 3.0, 3.0, sides=10)
  cylinder("Llum_Calida", fx, fy, fg + 19.35, fg + 21.6, 1.5, 1.5, sides=10, top_mat=False)
  cylinder("Metall_Fosc", fx, fy, fg + 21.6, fg + 21.8, 1.75, 1.75, sides=10, top_mat=False)
  cone("Metall_Fosc", fx, fy, fg + 21.8, 1.5, 1.75, sides=10)
HERO_FOOTPRINTS.append(Point(fx - 4, fy + 3).buffer(9))

# Les Torretes (dues torres de telegrafia òptica)
UNSOLID_FOOTPRINTS = []  # reserven espai (cap arbre a sobre) però no bloquegen el pas
for k, (ox, oy, hh) in enumerate(((-18, 6, 13.0), (22, -4, 10.0))):
    tx_, ty_ = TORR_XY[0] + ox, TORR_XY[1] + oy
    tg = ground(tx_, ty_)
    if f"Torreta{k}" not in HERO_NAMES:
        box("Pedra_Esglesia", tx_, ty_, tg - 1.5, 6.5, 6.5, hh + 1.5, rot=0.2 * k)
        box("Pedra_Esglesia", tx_ + 1.4, ty_, tg + hh, 3.6, 6.5, 1.2, rot=0.2 * k)  # merlet trencat
    HERO_FOOTPRINTS.append(Point(tx_, ty_).buffer(4.6))
    if f"Torreta{k}" in HERO_NAMES:  # la torre de debò és uns metres més enllà i ja porta la seva planta
        UNSOLID_FOOTPRINTS.append(HERO_FOOTPRINTS[-1])

# Campanar de l'Església de Santa Maria
if church is not None:
    cpoly = church[0]
    cring = list(cpoly.exterior.coords)[:-1]
    plaza = Point(LOC_XY["esglesia_santa_maria"])
    vx, vy = min(cring, key=lambda c: c[1])
    cx_, cy_ = cpoly.centroid.x, cpoly.centroid.y
    bx, by = vx + (cx_ - vx) * 0.12, vy + (cy_ - vy) * 0.12
    bg = ground(bx, by)
    box("Pedra_Esglesia", bx, by, bg - 1, 7, 7, 31)
    cylinder("Pedra_Esglesia", bx, by, bg + 30, bg + 36, 3.6, 3.2, sides=8, rot=math.pi / 8)
    cone("Teula", bx, by, bg + 36, 3.5, 3.4, sides=8, rot=math.pi / 8)
    HERO_FOOTPRINTS.append(Point(bx, by).buffer(5))

# Xemeneia de la Fàbrica Llobet-Guri: si hi ha el hero (blender/heroes/llobet_guri.py) ja la porta, al lloc real
if "Fabrica" not in HERO_SOLID:
    lx_, ly_ = LOC_XY["fabrica_llobet_guri"]
    llobet = min(buildings, key=lambda b: b[0].distance(Point(lx_, ly_)))
    chx, chy = llobet[0].centroid.x + 6, llobet[0].centroid.y + 14
    chg = ground(chx, chy)
    cylinder("Maó", chx, chy, chg - 1, chg + 3, 2.6, 2.6, sides=8)
    cylinder("Maó", chx, chy, chg + 3, chg + 38, 1.9, 1.15, sides=10)
    cylinder("Metall_Fosc", chx, chy, chg + 38, chg + 39, 1.35, 1.35, sides=10)
    HERO_FOOTPRINTS.append(Point(chx, chy).buffer(2.8))

# Torre d'aigua de l'Escorxador. (La del Mercat es va treure: quedava al mig del carrer de Sant Jaume.)
for lid, dx_, dy_ in (("escorxador_municipal", 10, 8),):
    wx, wy = LOC_XY[lid]
    wx, wy = wx + dx_, wy + dy_
    wg = ground(wx, wy)
    if "Heroi_Escorxador" not in HERO_NAMES:   # el hero ja porta la seva torre
        cylinder("Facana_Crema", wx, wy, wg - 1, wg + 17, 1.6, 1.4, sides=8)
        cylinder("Facana_Ocre", wx, wy, wg + 17, wg + 21, 3.2, 3.2, sides=8)
        cone("Teula", wx, wy, wg + 21, 1.8, 3.4, sides=8)
    HERO_FOOTPRINTS.append(Point(wx, wy).buffer(3.4))

# Caseta de treure barques (1918) a la Platja Gran: es col·loca sobre la sorra
cbx, cby = LOC_XY["platja_gran_caseta_barques"]
pt = Point(cbx, cby)
_sand_edge = BEACH_LAND_EDGE if BEACH_LAND_EDGE is not None else corr_sea_edge  # sobre la sorra real (OSM)
cs = _sand_edge.interpolate(_sand_edge.project(pt))
cc = COAST.interpolate(COAST.project(cs))
cbx, cby = cs.x + (cc.x - cs.x) * 0.45, cs.y + (cc.y - cs.y) * 0.45
crot = math.atan2(cc.y - cs.y, cc.x - cs.x) + math.pi / 2
cg = ground(cbx, cby)
c_, s_ = math.cos(crot), math.sin(crot)
P = lambda ax, ay, z: (cbx + ax * c_ - ay * s_, cby + ax * s_ + ay * c_, cg + z)
if "Heroi_Caseta" not in HERO_NAMES:   # el hero ja és la caseta
    box("Facana_Blanc", cbx, cby, cg - 0.8, 11, 6.5, 4.6, rot=crot, uv_walls=False, top_mat=False)
    add_face("Teula", [P(-5.9, -3.7, 3.8), P(5.9, -3.7, 3.8), P(5.9, 0, 6.0), P(-5.9, 0, 6.0)])
    add_face("Teula", [P(5.9, 3.7, 3.8), P(-5.9, 3.7, 3.8), P(-5.9, 0, 6.0), P(5.9, 0, 6.0)])
    add_face("Facana_Blanc", [P(-5.5, -3.25, 3.8), P(-5.5, 0, 5.8), P(-5.5, 3.25, 3.8)])
    add_face("Facana_Blanc", [P(5.5, 3.25, 3.8), P(5.5, 0, 5.8), P(5.5, -3.25, 3.8)])
    add_face("Maó", [P(-5.52, -1.2, 0), P(-5.52, 1.2, 0), P(-5.52, 1.2, 2.8), P(-5.52, -1.2, 2.8)])
HERO_FOOTPRINTS.append(Polygon([P(-5.5, -3.25, 0)[:2], P(5.5, -3.25, 0)[:2], P(5.5, 3.25, 0)[:2], P(-5.5, 3.25, 0)[:2]]))

# ---------------------------------------------------------------------------
# Passeig Manuel Puigvert: paviment, fanals i plàtans (balustrada i tanques: passeig_puigvert.py)
# ---------------------------------------------------------------------------
print("[8/9] Passeig, arbres, roques i mar…")
bal = corr_land_edge.offset_curve(-1.2 if corr_land_edge.offset_curve(-1.2).distance(COAST) > corr_land_edge.distance(COAST) else 1.2)
bal = oriented(bal if bal.geom_type == "LineString" else max(bal.geoms, key=lambda g: g.length))
bal = LineString([c for c in bal.coords if -260 < c[0] < 1000])
_bal_paving = bal.buffer(16.0, cap_style="flat").difference(CORRIDOR.buffer(0.3)).difference(FENCES.solid)
drape_polygon("Paviment", _bal_paving.difference(GARDEN.zone), 0.16)

# Franja del passeig entre la via i la sorra (sauló sota els plàtans; els camins d'OSM hi van a sobre)
drape_polygon("Sauló", PASSEIG_STRIP.difference(LANDSCAPE.equipment_union()).difference(ROADS_UNION).difference(GARDEN.zone), 0.05)
_garden_sand = PASSEIG_STRIP.union(_bal_paving).intersection(_garden_ground).difference(LANDSCAPE.equipment_union())
drape_polygon_grid("Sauló_Passeig", _garden_sand.difference(GARDEN.bed), 0.10, cell=8.0)
drape_polygon_grid("Gespa", GARDEN.bed, 0.14, cell=8.0)

# Primitives per a osm_landscape.py
PRIMS.update(drape_polygon=drape_polygon, ribbon=ribbon, box=box, cylinder=cylinder, cone=cone,
             add_face=add_face, ground=ground)

# Arbres reals d'OSM (nodes natural=tree i fileres natural=tree_row) amb espècie (tree_species.py).
# Abans hi havia una filera procedural de plàtans al costat de terra de la via: a OSM els plàtans
# són al passeig, entre la via i la sorra (4 fileres).
TREES = LANDSCAPE.osm_trees(PASSEIG_STRIP.buffer(3))  # (x, y, kind, scale)
# Al tram traçat del passeig, les quatre fileres substitueixen els arbres d'OSM
TREES = [t for t in TREES if not GARDEN.zone.contains(Point(t[0], t[1]))] + GARDEN.trees(rng)
# Arbres singulars del Catàleg d'Arbres d'Interès Local de Calella (2018), a l'alçada real.
# Inclou les 3 oliveres de la plaça de l'Església (AIL09): a OSM la plaça no té arbres.
_singular_block = unary_union([b[0].buffer(1.5) for b in buildings] + [h.buffer(2.0) for h in HERO_FOOTPRINTS] + [CORRIDOR])
_first_singular = len(TREES)  # del catàleg: les normes dels carrers no els treuen
_n_sing = 0
for _code, _name, _kind, _lat, _lon, _h, _count in tree_species.SINGULARS:
    _x0, _y0 = ll2xy(_lat, _lon)
    if not (T_MINX < _x0 < T_MAXX and T_MINY < _y0 < T_MAXY) or not LAND.buffer(-2).contains(Point(_x0, _y0)):
        print(f"   {_code} {_name}: fora del nivell o al mar, descartat")
        continue
    _sc = tree_species.singular_scale(_kind, _h)
    _spacing = max(4.0, 2.2 * _sc + 2.0)
    _placed = []
    for _k in range(_count):
        _ang = 2 * math.pi * _k / max(_count, 1) + 0.4
        _r = 0.0 if _count == 1 else _spacing * 0.6
        _cand = Point(_x0 + math.cos(_ang) * _r, _y0 + math.sin(_ang) * _r)
        # si cau dins d'un edifici (jardí mal georeferenciat), es busca el punt lliure més proper
        if _singular_block.contains(_cand):
            for _rr in np.arange(1.0, 14.0, 1.0):
                _ok = [Point(_cand.x + math.cos(t) * _rr, _cand.y + math.sin(t) * _rr) for t in np.linspace(0, 2 * math.pi, 16, endpoint=False)]
                _ok = [q for q in _ok if not _singular_block.contains(q) and all(q.distance(o) > _spacing * 0.7 for o in _placed)]
                if _ok:
                    _cand = min(_ok, key=lambda q: q.distance(Point(_x0, _y0)))
                    break
        _placed.append(_cand)
        TREES.append((_cand.x, _cand.y, _kind, _sc * rng.uniform(0.92, 1.0)))
        _n_sing += 1
print(f"   arbres singulars del catàleg AIL: {_n_sing}")
# Al tram traçat no hi ha fanals a tocar de la malla: són a les fileres (posicions d'OSM)
FENCE_LAMPS = [p for p in FENCES.lamps if not GARDEN.zone.buffer(1.0).contains(Point(p))]
for lx2, ly2 in FENCE_LAMPS:
    g = ground(lx2, ly2)
    cylinder("Metall_Fosc", lx2, ly2, g, g + 3.8, 0.09, 0.07, sides=6, top_mat=False)
    box("Llum_Calida", lx2, ly2, g + 3.8, 0.42, 0.42, 0.55)
    cone("Metall_Fosc", lx2, ly2, g + 4.35, 0.35, 0.34, sides=4, rot=math.pi / 4)


# Fanals al voral i zona blava (blender/street_furniture.py)
print("   fanals i zona blava…")
_hero_json = PUBLIC_MODELS / "calella_heroes.json"
HERO_JSON_POLYS = []
if _hero_json.exists():
    for f in json.loads(_hero_json.read_text(encoding="utf-8")).get("footprints", []):
        ring = f.get("solid") or f.get("polygon")
        if ring and len(ring) >= 3:
            HERO_JSON_POLYS.append(Polygon([(x, -z) for x, z in ring]).buffer(0))
_asph = unary_union(road_geoms["Asfalt"])
if road_geoms["Paviment"]:
    _asph = _asph.difference(unary_union(road_geoms["Paviment"]).buffer(0.05))
# Carrers amb vorera a banda i banda: calçada entre voreres aixecades, mesurades de façana a façana
LANE_Z, SIDEWALK_Z = 0.08, 0.17
_walls = [b[0] for b in buildings] + HERO_JSON_POLYS
_other_roads = unary_union([_asph] + road_geoms["Paviment"])
_lanes, _walks = RULES.sidewalks(_walls)
_lane_u = unary_union(list(_lanes.values())).buffer(0.05).buffer(-0.05) if _lanes else Polygon()
for _w, _lane in _lanes.items():
    _mat = "Asfalt" if WAYS[_w][0]["highway"] in ASPHALT else "Paviment"
    drape_polygon(_mat, _lane.difference(_other_roads).simplify(0.05), LANE_Z, max_seg=3.0)
_walks = _walks.difference(unary_union([_lane_u, _other_roads.buffer(0.35, join_style=2)])).buffer(-0.05).buffer(0.05)
_kerb = _walks.intersection(unary_union([_lane_u, _other_roads]).buffer(0.5)).difference(unary_union(_walls))
drape_polygon("Vorera", _walks.difference(_kerb).simplify(0.03), SIDEWALK_Z, max_seg=3.0, min_area=0.1)
drape_polygon("Vorada", _kerb.simplify(0.03), SIDEWALK_Z, max_seg=3.0, min_area=0.02)
for _p in getattr(_kerb, "geoms", [_kerb]):  # cara vertical de la vorada
    for _ring in [_p.exterior, *_p.interiors] if not _p.is_empty else []:
        _c = list(shapely.segmentize(_ring.simplify(0.03), 3.0).coords)
        for _a, _b in zip(_c[:-1], _c[1:]):
            _za, _zb = ground(*_a), ground(*_b)
            add_face("Vorada", [(*_a, _za), (*_b, _zb), (*_b, _zb + SIDEWALK_Z), (*_a, _za + SIDEWALK_Z)])
drape_polygon("Vorada", _kerb_all.difference(unary_union([_lane_u, _walks])), 0.16)
_asph = unary_union([_asph] + [l for w, l in _lanes.items() if WAYS[w][0]["highway"] in ASPHALT])
print(f"   voreres a banda i banda: {len(_lanes)} trams, {_walks.area:.0f} m2")
# Façanes on es pot penjar un fanal: només els edificis dibuixats que el joc no amaga sota un hero asset
HERO_HIDE_POLYS = []
if _hero_json.exists():
    for f in json.loads(_hero_json.read_text(encoding="utf-8")).get("footprints", []):
        if f.get("polygon") and len(f["polygon"]) >= 3:
            HERO_HIDE_POLYS.append(Polygon([(x, -z) for x, z in f["polygon"]]).buffer(0))
_hide_u = unary_union(HERO_HIDE_POLYS) if HERO_HIDE_POLYS else Polygon()
MOUNT_WALLS = [(p, top) for p, top in BUILDINGS_DRAWN if _hide_u.is_empty or p.intersection(_hide_u).area < 1.0]
FURN = StreetFurniture(
    {k: v for k, v in WAYS.items() if k not in SKIP_ROAD_WAYS}, osm, ll2xy, ROAD_W, [_asph], road_geoms["Paviment"],
    [b[0] for b in buildings] + HERO_FOOTPRINTS + HERO_JSON_POLYS, CORRIDOR, LAND, ground, RULES,
    mount_walls=MOUNT_WALLS, bounds=(T_MINX, T_MINY, T_MAXX, T_MAXY),
)
# Aparcaments tancats del mercat: places en bateria, murets amb accessos i fanals a la mitjana
_bld_u = unary_union([b[0] for b in buildings])
LOTS = [ParkingLot(FURN, lp, nm, _bld_u).plan(random.Random(int(wid) % 9973)) for wid, nm, lp in LOT_POLYS]
FURN.no_lamp_zones = unary_union([l.poly.buffer(0.5) for l in LOTS]) if LOTS else Polygon()
FURN.no_pole_zones = RULES.street_space(RULES.with_key("fanals", "façana"), _bld_u).difference(FURN.no_lamp_zones)
FURN.place_parking()
PARKED_SOLIDS = build_parking_geometry(FURN.bays + [b for l in LOTS for b in l.bays], add_face, box, ground)
PARKED_SOLIDS += build_wall_geometry([w for l in LOTS for w in l.walls], ribbon, LOT_WALL_H, LOT_WALL_T, mat="Vorada", cap_mat="Facana_Blanc")
for l in LOTS:
    print(f"   aparcament «{l.name}»: {len(l.bays)} places, {sum(1 for b in l.bays if b['car'])} cotxes, "
          f"{len(l.walls)} trams de muret ({sum(w.length for w in l.walls):.0f} m), {len(l.entries)} accessos, {len(l.lamps)} fanals")
# Murs de l'escola (Sant Pere / les Ànimes)
# El recinte de l'Escola Pia (way 297841669) el fa el hero (patrimoni_heroes.py) amb els murs de cada carrer.
_school_ways = {k: v for k, v in WAYS.items() if not (str(k) == "297841669" and any(h.startswith("Heroi_EscolaPia_mur") for h in HERO_NAMES))}
_school_lines = school_wall_lines(_school_ways, ROADS_UNION, _bld_u)
PARKED_SOLIDS += build_wall_geometry(_school_lines, ribbon, SCHOOL_WALL_H, SCHOOL_WALL_T, mat="Facana_Crema", cap_mat="Vorada")
print(f"   murs d'escola: {len(_school_lines)} trams, {sum(l.length for l in _school_lines):.0f} m")
# Fanals que ja hi ha al Passeig: els de la vora de la via i els de la balustrada
_lamp_existing = FENCE_LAMPS + [p[:2] for run in passeig_puigvert.BALUSTRADE for p in run if p[2] == "L"]
_taken: list = []
FURN.osm_lamps = [(_i, GARDEN.snap(_x, _y, _taken)) for _i, (_x, _y) in FURN.osm_lamps]
_moved = FURN.place_lamps(_lamp_existing)
_lot_lamps = lot_lamps_to_furniture(FURN, LOTS)
_sq_lamps = FURN.place_square_lamps(osm_square_polygons(WAYS))
print(f"   fanals afegits: {_lot_lamps} als aparcaments del mercat, {_sq_lamps} a les places")
_sl_path = ROOT / "public" / "data" / "street_lamps.json"
_sl = json.loads(_sl_path.read_text(encoding="utf-8")) if _sl_path.exists() else {"lamps": [], "streets": []}
_sl["spots"] = FURN.lamps
_sl["spotsNote"] = "Generat per build_calella_level.py (street_furniture.py): fanals al voral, fora de la calçada."
_sl_path.write_text(json.dumps(_sl, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(f"   fanals: {len(FURN.lamps)} ({sum(1 for l in FURN.lamps if l['k'] == 'w')} de façana, OSM apartats de la calçada: {_moved}); "
      f"zona blava: {len(FURN.bays)} places, {sum(1 for b in FURN.bays if b['car'])} cotxes")
(EXPORT_DIR / "zona_blava_places.json").write_text(json.dumps(
    [[round(b["x"], 1), round(-b["y"], 1), round(b["ang"], 2), b["car"], [round(v, 2) for v in b["n"]], b["zone"]] for b in FURN.bays]),
    encoding="utf-8")  # per a check_street_rules.py: x, z (Three), angle, cotxe i cap on és la vorera (est, nord) i color de la zona

# Arbres segons les normes dels carrers: es treuen dels que no en volen i es planten les fileres que falten
TREELESS = RULES.street_space(RULES.with_key("arbres", "cap"), _bld_u)
_n_before = len(TREES)
TREES = [t for k, t in enumerate(TREES) if k >= _first_singular or not shapely.contains_xy(TREELESS, t[0], t[1])]
_rows = RULES.tree_rows(
    ROAD_W, WAYS, unary_union([_asph, _bld_u, CORRIDOR] + road_geoms["Paviment"]),
    lambda x, y: FURN.in_map(x, y) and not FURN.too_close(x, y, 2.0) and all((t[0] - x) ** 2 + (t[1] - y) ** 2 > 20 for t in TREES))
print(f"   normes dels carrers: {_n_before - len(TREES)} arbres trets, {len(_rows)} plantats")
TREES += [(x, y, sp, random.Random(f"arbre {x:.0f} {y:.0f}").uniform(0.88, 1.05)) for x, y, sp in _rows]

# Pins i arbres als parcs, boscos i turons
OCCUPIED = unary_union([b[0] for b in buildings] + HERO_FOOTPRINTS + PARKED_SOLIDS + [ROADS_UNION, CORRIDOR, Point(FAR_XY).buffer(45), Point(TORR_XY).buffer(70), LANDSCAPE.no_tree_zone(), PASSEIG_STRIP, TREELESS] + [Point(t[0], t[1]).buffer(4.0) for t in TREES])


def scatter(poly, n, kind):
    if poly.is_empty:
        return
    minx, miny, maxx, maxy = poly.bounds
    tries = 0
    placed = 0
    while placed < n and tries < n * 25:
        tries += 1
        x, y = rng.uniform(minx, maxx), rng.uniform(miny, maxy)
        pt = Point(x, y)
        if poly.contains(pt) and not OCCUPIED.contains(pt) and LAND.contains(pt):
            TREES.append((x, y, kind, rng.uniform(0.8, 1.3)))
            placed += 1


scatter(PARC_DALMAU, 260, "pi")
scatter(GREEN.difference(PARC_DALMAU), int(GREEN.area / 900), "mix")
hill_zone = Polygon([(T_MINX + 40, -500), (-950, -400), (-700, 400), (-300, 900), (300, 1150), (900, 1300), (T_MAXX - 40, 1500), (T_MAXX - 40, T_MAXY - 40), (T_MINX + 40, T_MAXY - 40)])
scatter(hill_zone.intersection(LAND.buffer(-30)), 900, "pi")
headland = Point(-1150, -700).buffer(380).intersection(LAND.buffer(-20))
scatter(headland, 260, "pi")


def icosphere_template():
    t = (1 + 5 ** 0.5) / 2
    v = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
    f = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8),
         (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    v = [np.array(p) / np.linalg.norm(p) for p in v]
    return v, f


ICO_V, ICO_F = icosphere_template()


def blob(mat, cx, cy, cz, sx, sy, sz, jitter=0.18, r=rng):
    vs = [(cx + p[0] * sx * (1 + r.uniform(-jitter, jitter)), cy + p[1] * sy * (1 + r.uniform(-jitter, jitter)), cz + p[2] * sz * (1 + r.uniform(-jitter, jitter))) for p in ICO_V]
    for a, b, c in ICO_F:
        add_face(mat, [vs[a], vs[b], vs[c]])


PRIMS["blob"] = blob
TREE_COUNT = {}
(EXPORT_DIR / "arbres.json").write_text(json.dumps([[round(t[0], 1), round(-t[1], 1), t[2]] for t in TREES]), encoding="utf-8")  # per a check_street_rules.py
for x, y, kind, s in TREES:
    g = ground(x, y)
    if kind == "mix":
        kind = "pi" if rng.random() < 0.6 else "platan"
    TREE_COUNT[kind] = TREE_COUNT.get(kind, 0) + 1
    # Cada arbre té la seva llavor: treure'n un no canvia la forma dels altres ni de les roques
    _tree_rng = random.Random(f"arbre {x:.1f} {y:.1f}")
    tree_species.draw_tree(kind, x, y, g, s, {**PRIMS, "blob": partial(blob, r=_tree_rng)}, _tree_rng)
print(f"   arbres per espècie: {dict(sorted(TREE_COUNT.items(), key=lambda kv: -kv[1]))}")

# Equipaments d'OSM: aparcaments, patis, pistes, parcs infantils, murs i tanques, escales,
# entrades del Parc Dalmau i boques dels passos soterrats (blender/osm_landscape.py)
_bunion = unary_union([b[0] for b in buildings] + HERO_FOOTPRINTS)
LANDSCAPE.surfaces(_bunion)
LANDSCAPE.pitches()
LANDSCAPE.playgrounds()
_dalmau_open = LANDSCAPE.parc_dalmau_entrances(PARC_DALMAU)
LANDSCAPE.barriers(keep_open=_dalmau_open)
drape_polygon_grid("Paviment", LANDSCAPE.park_wall_pavement(ROADS_UNION.buffer(-0.15)), OFFSET["Paviment"] + 0.01, cell=3.0, min_area=0.01)
LANDSCAPE.steps(ROAD_W)
LANDSCAPE.underpass_portals(RAIL_CROSSINGS)
print(f"   equipaments OSM: {LANDSCAPE.stats}")

# Roques facetades al llarg del penya-segat del Capaspre
rock_line = LineString([c for c in COAST.coords if -1700 < c[0] < -900])
for d in np.arange(0, rock_line.length, 7.0):
    p = rock_line.interpolate(d)
    for _ in range(2):
        rx, ry = p.x + rng.uniform(-9, 9), p.y + rng.uniform(-9, 9)
        s = rng.uniform(1.5, 5.5)
        blob("Roca", rx, ry, max(ground(rx, ry), -1.0) + s * 0.3, s * rng.uniform(0.9, 1.5), s, s * rng.uniform(0.7, 1.1), jitter=0.3)
# Roca Grossa i esculls
for (lat, lon, s) in ((41.6060, 2.6449, 9.0), (41.6066, 2.6440, 5.5), (41.6071, 2.6468, 4.0), (41.6077, 2.6481, 3.5)):
    rx, ry = ll2xy(lat, lon)
    blob("Roca", rx, ry, -1.0, s * 1.3, s, s * 1.1, jitter=0.3)
    HERO_FOOTPRINTS.append(Point(rx, ry).buffer(s))

# Mar (pla facetat) i escuma a la vora
sea_cell = 45.0
sxs = np.arange(T_MINX - 400, T_MAXX + 401, sea_cell)
sys_ = np.arange(T_MINY - 900, 400 + 1, sea_cell)
SH = np.array([[rng.uniform(-0.12, 0.12) for _ in sxs] for _ in sys_])
for j in range(len(sys_) - 1):
    for i in range(len(sxs) - 1):
        cxm, cym = sxs[i] + sea_cell / 2, sys_[j] + sea_cell / 2
        if LAND.buffer(-60).contains(Point(cxm, cym)):
            continue
        a = (sxs[i], sys_[j], SH[j, i]); b = (sxs[i + 1], sys_[j], SH[j, i + 1])
        c = (sxs[i + 1], sys_[j + 1], SH[j + 1, i + 1]); d_ = (sxs[i], sys_[j + 1], SH[j + 1, i])
        add_face("Mar", [a, b, c]); add_face("Mar", [a, c, d_])
foam = COAST.offset_curve(-2.5)
foam = foam if foam.geom_type == "LineString" else max(foam.geoms, key=lambda g: g.length)
if foam.distance(Point(0, 500)) < COAST.distance(Point(0, 500)):
    foam = COAST.offset_curve(2.5)
    foam = foam if foam.geom_type == "LineString" else max(foam.geoms, key=lambda g: g.length)
foam = oriented(foam)
L = foam.length
prev = None
for d in list(np.arange(0, L, 8.0)) + [L]:
    p = foam.interpolate(d)
    q = foam.interpolate(min(d + 0.5, L)); r = foam.interpolate(max(d - 0.5, 0))
    tx, ty = q.x - r.x, q.y - r.y
    tn = math.hypot(tx, ty) or 1
    w = 1.6 + 0.8 * math.sin(d * 0.07)
    cur = ((p.x - ty / tn * w, p.y + tx / tn * w, 0.18), (p.x + ty / tn * w, p.y - tx / tn * w, 0.18))
    if prev:
        add_face("Escuma", [prev[1], cur[1], cur[0], prev[0]])
    prev = cur

# ---------------------------------------------------------------------------
# Malla del terreny amb materials per zona
# ---------------------------------------------------------------------------
print("[9/9] Malla del terreny, exportació i dades de joc…")
URBAN = unary_union([b[0].buffer(18) for b in buildings]).buffer(-6)
if not LOTS_UNION.is_empty:  # els aparcaments oberts també són terra urbà (sense gespa a les vores)
    URBAN = URBAN.union(LOTS_UNION.buffer(12))
for j in range(NY - 1):
    for i in range(NX - 1):
        v00 = (gx[i], gy[j], H[j, i]); v10 = (gx[i + 1], gy[j], H[j, i + 1])
        v01 = (gx[i], gy[j + 1], H[j + 1, i]); v11 = (gx[i + 1], gy[j + 1], H[j + 1, i + 1])
        for tri in ((v00, v10, v11), (v00, v11, v01)):
            zs = [t[2] for t in tri]
            if max(zs) < -1.2:
                continue
            cx_ = sum(t[0] for t in tri) / 3; cy_ = sum(t[1] for t in tri) / 3
            dz = D[j, i]
            e1 = np.subtract(tri[1], tri[0]); e2 = np.subtract(tri[2], tri[0])
            nrm = np.cross(e1, e2); slope = 1 - abs(nrm[2]) / (np.linalg.norm(nrm) + 1e-9)
            pt = Point(cx_, cy_)
            if min(zs) < 0.4 or BEACH.contains(pt):
                mat = "Sorra" if slope < 0.2 else "Roca"
            elif slope > 0.22:
                mat = "Roca"
            elif GREEN.contains(pt):
                mat = "Gespa"
            elif URBAN.contains(pt) or CORRIDOR.contains(pt):
                mat = "Terra_Urbana"
            else:
                patch = math.sin(cx_ * 0.011 + 0.7) + math.sin(cy_ * 0.014 + cx_ * 0.004) + 0.6 * math.sin(cx_ * 0.031 - cy_ * 0.027)
                mat = "Gespa" if patch > 0.35 else "Herba_Seca"
            add_face(mat, list(tri))

# ---------------------------------------------------------------------------
# Textura de façana (finestres amb persianes) — es multiplica pel color del material
# ---------------------------------------------------------------------------
TW, TH = 256, 128
tex = np.ones((TH, TW, 4), dtype=np.float32)
for bay in range(2):
    x0 = bay * 128 + 46
    # persianes
    tex[24:96, x0 - 16:x0, :3] = (0.55, 0.66, 0.55)
    tex[24:96, x0 + 36:x0 + 52, :3] = (0.55, 0.66, 0.55)
    tex[24:96:6, x0 - 16:x0, :3] = (0.45, 0.55, 0.45)
    tex[24:96:6, x0 + 36:x0 + 52, :3] = (0.45, 0.55, 0.45)
    # finestra
    tex[24:96, x0:x0 + 36, :3] = (0.26, 0.29, 0.33)
    tex[58:61, x0:x0 + 36, :3] = (0.85, 0.85, 0.85)
    tex[24:96, x0 + 16:x0 + 19, :3] = (0.85, 0.85, 0.85)
    # ampit / balcó
    tex[94:100, x0 - 20:x0 + 56, :3] = (0.78, 0.74, 0.70)
# cornisa entre plantes
tex[124:128, :, :3] = 0.86
# Màscara emissiva de nit: una finestra encesa (#FDBA74) i l'altra més tènue
glow = np.zeros((TH, TW, 4), dtype=np.float32)
glow[..., 3] = 1.0
for bay, k in ((0, 1.0), (1, 0.35)):
    x0 = bay * 128 + 46
    glow[24:96, x0:x0 + 36, :3] = np.array((0.992, 0.729, 0.455)) * k
    glow[58:61, x0:x0 + 36, :3] = 0
    glow[24:96, x0 + 16:x0 + 19, :3] = 0
gimg = bpy.data.images.new("facana_finestres_nit", TW, TH, alpha=False)
gimg.pixels = glow[::-1].ravel()
gimg.filepath_raw = str(EXPORT_DIR / "facana_finestres_nit.png")
gimg.file_format = "PNG"
gimg.save()
img = bpy.data.images.new("facana_finestres", TW, TH, alpha=False)
img.pixels = tex[::-1].ravel()  # Blender: fila 0 = baix
img.filepath_raw = str(EXPORT_DIR / "facana_finestres.png")
img.file_format = "PNG"
img.save()

# ---------------------------------------------------------------------------
# Escena Blender
# ---------------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
img = bpy.data.images.load(str(EXPORT_DIR / "facana_finestres.png"))
gimg = bpy.data.images.load(str(EXPORT_DIR / "facana_finestres_nit.png"))
MATS = {}
for name, (rgb, rough, textured, metal) in PALETTE.items():
    m = bpy.data.materials.new("Calella_" + name)
    m.use_nodes = True
    m.use_backface_culling = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*[srgb2lin(c) for c in rgb], 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if name in EMISSIVE:
        bsdf.inputs["Emission Color"].default_value = (*[srgb2lin(c) for c in rgb], 1.0)
        bsdf.inputs["Emission Strength"].default_value = EMISSIVE[name]
    if textured:
        tnode = m.node_tree.nodes.new("ShaderNodeTexImage")
        tnode.image = img
        mix = m.node_tree.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs["Factor"].default_value = 1.0
        mix.inputs[6].default_value = (*[srgb2lin(c) for c in rgb], 1.0)
        m.node_tree.links.new(tnode.outputs["Color"], mix.inputs[7])
        m.node_tree.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
        # Finestres que s'encenen de nit (el joc en controla la intensitat per franja horària)
        gnode = m.node_tree.nodes.new("ShaderNodeTexImage")
        gnode.image = gimg
        m.node_tree.links.new(gnode.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = 1.0
    MATS[name] = m

# Materials de façana per tipologia: la textura ja porta el color de la paret (factor = blanc) i
# una màscara emissiva amb les finestres que s'encenen de nit.
_img_cache: dict[Path, "bpy.types.Image"] = {}


def _load_img(path: Path):
    if path not in _img_cache:
        _img_cache[path] = bpy.data.images.load(str(path))
    return _img_cache[path]


for name, (tex_path, glow_path) in facade_atlas.build_textures(EXPORT_DIR / "facanes").items():
    m = bpy.data.materials.new("Calella_" + name)
    m.use_nodes = True
    m.use_backface_culling = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = 0.82
    bsdf.inputs["Metallic"].default_value = 0.0
    tnode = m.node_tree.nodes.new("ShaderNodeTexImage")
    tnode.image = _load_img(tex_path)
    m.node_tree.links.new(tnode.outputs["Color"], bsdf.inputs["Base Color"])
    gnode = m.node_tree.nodes.new("ShaderNodeTexImage")
    gnode.image = _load_img(glow_path)
    m.node_tree.links.new(gnode.outputs["Color"], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = 1.0
    MATS[name] = m

col = bpy.context.scene.collection
tri_total = 0
for (mat, ti, tj, cell), b in sorted(BUCKETS.items()):
    if not b.faces:
        continue
    suffix = f"{ti}_{tj}" + (f"_c{cell}" if cell else "")
    me = bpy.data.meshes.new(f"{mat}_{suffix}")
    me.from_pydata(b.verts, [], b.faces)
    me.materials.append(MATS[mat])
    if any(uv is not None for uv in b.uvs):
        uvl = me.uv_layers.new(name="UVMap")
        k = 0
        for poly, uv in zip(me.polygons, b.uvs):
            for li, loop_index in enumerate(poly.loop_indices):
                uvl.data[loop_index].uv = uv[li] if uv is not None else (0.02, 0.02)
    me.validate(clean_customdata=False)
    for p in me.polygons:
        p.use_smooth = False
    ob = bpy.data.objects.new(f"Calella_{mat}_{suffix}", me)
    # Metadades per al joc (glTF extras → userData de Three.js): zona del fitxer i cel·la LOD
    # Els fanals del GLB van a un fitxer comú que es carrega d'entrada: el joc els fa servir per
    # col·locar els llums de nit i per no duplicar-los amb els fanals dels carrers d'OSM
    ob["ffc_zone"] = "comu" if mat == "Llum_Calida" else f"{ti}_{tj}"
    if cell:
        ob["ffc_cell"] = cell
        ob["ffc_lod"] = "detail"
    col.objects.link(ob)
    tri_total += sum(len(p.vertices) - 2 for p in me.polygons)
print(f"   objectes: {len(BUCKETS)}, triangles ≈ {tri_total:,}")

# LOD: caixes amb color per vèrtex, un sol material per a tota la ciutat
lod_mat = bpy.data.materials.new("Calella_LOD_Edificis")
lod_mat.use_nodes = True
lod_mat.use_backface_culling = True
_bsdf = lod_mat.node_tree.nodes.get("Principled BSDF")
_bsdf.inputs["Roughness"].default_value = 0.85
_attr = lod_mat.node_tree.nodes.new("ShaderNodeVertexColor")
_attr.layer_name = "Col"
lod_mat.node_tree.links.new(_attr.outputs["Color"], _bsdf.inputs["Base Color"])
lod_tris = 0
for (ci, cj), lb in sorted(LOD_BUCKETS.items()):
    ti, tj = ci // LOD_SPLIT, cj // LOD_SPLIT
    me = bpy.data.meshes.new(f"LOD_{ci}_{cj}")
    me.from_pydata(lb.verts, [], lb.faces)
    me.materials.append(lod_mat)
    ca = me.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="CORNER")
    for poly, rgb in zip(me.polygons, lb.colors):
        for loop_index in poly.loop_indices:
            ca.data[loop_index].color = (*rgb, 1.0)
    me.validate(clean_customdata=False)
    ob = bpy.data.objects.new(f"Calella_LOD_Edificis_{ti}_{tj}_c{ci}_{cj}", me)
    ob["ffc_zone"] = f"{ti}_{tj}"
    ob["ffc_cell"] = f"{ci}_{cj}"
    ob["ffc_lod"] = "far"
    col.objects.link(ob)
    lod_tris += sum(len(p.vertices) - 2 for p in me.polygons)
print(f"   LOD: {len(LOD_BUCKETS)} cel·les, triangles ≈ {lod_tris:,}")

raw_glb = EXPORT_DIR / "calella_base_raw.glb"
bpy.ops.export_scene.gltf(
    filepath=str(raw_glb), export_format="GLB", export_yup=True, export_apply=True,
    export_lights=False, export_cameras=False, export_materials="EXPORT", export_normals=True,
    export_texcoords=True, export_image_format="AUTO", export_extras=True,
    export_vertex_color="MATERIAL",
)
print(f"   GLB sense comprimir: {raw_glb} ({raw_glb.stat().st_size / 1e6:.1f} MB)")

# ---------------------------------------------------------------------------
# Dades de joc: alçades, col·lisions, via i costa (coordenades Three.js)
# ---------------------------------------------------------------------------
# Graella d'alçades en coordenades Three: x0 = T_MINX, z0 = -T_MAXY, fila r ↔ z = z0 + r*cell
H3 = H[::-1, :]  # fila 0 = nord (z mínim)
(PUBLIC_MODELS / "calella_terrain.bin").write_bytes(np.round(H3 * 100).astype("<i2").tobytes())

from PIL import Image, ImageDraw  # noqa: E402

cw = int((T_MAXX - T_MINX) / COLL_CELL)
ch = int((T_MAXY - T_MINY) / COLL_CELL)
# Es dibuixa a COLL_SS× la resolució i cada cel·la queda sòlida només si el polígon en cobreix
# la meitat o més. Abans (cel·la de 2 m i farciment de PIL, que hi inclou totes les cel·les que
# toca la vora) els edificis s'engreixaven fins a 2 m i tancaven els carrers estrets del nucli
# antic amb parets invisibles.
mask = Image.new("1", (cw * COLL_SS, ch * COLL_SS), 0)
dr = ImageDraw.Draw(mask)


def to_px(x, y):
    return ((x - T_MINX) / COLL_CELL * COLL_SS, (T_MAXY - y) / COLL_CELL * COLL_SS)


def draw_poly(p, fill=1):
    if p.is_empty:
        return
    for g in (p.geoms if hasattr(p, "geoms") else [p]):
        if g.geom_type == "Polygon" and g.area > 1:
            dr.polygon([to_px(x, y) for x, y in g.exterior.coords], fill=fill)
            for hole in g.interiors:
                dr.polygon([to_px(x, y) for x, y in hole.coords], fill=0)


draw_poly(Polygon([(T_MINX - 10, T_MINY - 10), (T_MAXX + 10, T_MINY - 10), (T_MAXX + 10, T_MAXY + 10), (T_MINX - 10, T_MAXY + 10)]).difference(LAND.buffer(-1.5).union(BEACH)))
for poly, _, _tags in buildings:
    if undrawn(poly, _tags):
        continue
    draw_poly(poly.buffer(-0.1))
for p in HERO_FOOTPRINTS:
    if not any(p is q for q in UNSOLID_FOOTPRINTS):
        draw_poly(p)
for p in PARKED_SOLIDS:  # cotxes aparcats
    draw_poly(p)
for p in LANDSCAPE.solids:  # murs i tanques d'OSM (amb obertures a portes i camins)
    draw_poly(p)
draw_poly(FENCES.solid)  # la via, entre les dues tanques i llevat dels passos
for p in passeig_puigvert.balustrade_solids():
    draw_poly(p)
# Reducció per franges (evita tenir tota la imatge sobremostrejada desempaquetada a memòria)
ss_bits = np.frombuffer(mask.tobytes(), dtype=np.uint8).reshape(ch * COLL_SS, -1)
solid = np.zeros((ch, cw), dtype=bool)
for r0 in range(0, ch, 256):
    r1 = min(ch, r0 + 256)
    strip = np.unpackbits(ss_bits[r0 * COLL_SS:r1 * COLL_SS], axis=1, bitorder="big")[:, : cw * COLL_SS]
    cover = strip.reshape(r1 - r0, COLL_SS, cw, COLL_SS).sum(axis=(1, 3))
    solid[r0:r1] = cover * 2 >= COLL_SS * COLL_SS
bits = np.packbits(solid.ravel(), bitorder="little")
(PUBLIC_MODELS / "calella_collision.bin").write_bytes(bits.tobytes())

meta = {
    "version": 1,
    "generatedBy": "blender/build_calella_level.py",
    "attribution": ["© OpenStreetMap contributors (ODbL v1.0)"]
    + (["Relleu: MDT02 © CNIG / IGN i CCAA (CC BY 4.0)", "Relleu nord: ALOS AW3D30 © JAXA"] if TERRAIN_INFO.get("source") != "procedural" else []),
    "origin": {"lat": ORIGIN_LAT, "lon": ORIGIN_LON},
    "seaLevel": 0.0,
    "terrain": {"url": "calella_terrain.bin", "format": "int16le_cm", "x0": T_MINX, "z0": -T_MAXY, "cell": T_CELL, "nx": int(NX), "nz": int(NY),
                "triangulation": "diagonal from (i,r) to (i+1,r+1) in Blender south-up rows; see CalellaLoader.getGroundHeight"},
    "collision": {"url": "calella_collision.bin", "format": "bits_lsb_first", "x0": T_MINX, "z0": -T_MAXY, "cell": COLL_CELL, "nx": cw, "nz": ch},
    "railPath": [[round(x, 2), round(ground(x, y) + 0.45, 2), round(-y, 2)] for x, y in shapely.segmentize(rail_main, 25.0).coords],
    "coastline": [[round(x, 1), round(-y, 1)] for x, y in COAST.coords if T_MINX <= x <= T_MAXX],
    "stats": {"buildings": len(buildings), "trees": len(TREES), "triangles": tri_total, "lodTriangles": lod_tris},
    # Zones (fitxers GLB) i cel·les LOD: blender/split_level_zones.mjs escriu zones/zones.json
    "grid": {"x0": T_MINX, "y0": T_MINY, "tile": TILE, "lodSplit": LOD_SPLIT},
    "terrainSource": TERRAIN_INFO,
}
(PUBLIC_MODELS / "calella_level.json").write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
print("Fet. Ara parteix en zones i comprimeix amb Draco: node blender/split_level_zones.mjs (o npm run build:level)")
