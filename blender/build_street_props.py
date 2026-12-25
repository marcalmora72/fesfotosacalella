"""
Mobiliari urbà petit (fase 3, pas 4): bancs, papereres, jardineres, aparcaments de bicis (amb
bicis) i pilones. Escriu public/data/street_props.json, que llegeix src/world/StreetProps.ts.

Fonts (© OpenStreetMap contributors, ODbL; blender/data/calella_osm.osm):
  * Nodes amenity=bench, amenity=waste_basket, barrier=planter, barrier=bollard,
    amenity=bicycle_parking / bicycle_rental a la seva coordenada exacta.
  * Pilones a la boca dels carrers de vianants (highway=pedestrian / living_street) que
    toquen un carrer de cotxes: és com es tanquen els carrers del nucli antic de Calella.
    A OSM gairebé no hi són cartografiades (8), per això es dedueixen del traçat.

Orientació: cada element mira cap al carrer més proper (bancs d'esquena a la façana).
Ús:  python blender/build_street_props.py  (després de build_calella_level.py)
"""

from __future__ import annotations

import json
import math
import os
import xml.etree.ElementTree as ET

from shapely.geometry import LineString, Point, Polygon

from passeig_arbrat import snap_to_rows

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OSM = os.path.join(ROOT, "blender", "data", "calella_osm.osm")
OUT = os.path.join(ROOT, "public", "data", "street_props.json")
ORIGIN_LAT, ORIGIN_LON = 41.61375, 2.65833
COS0 = math.cos(math.radians(ORIGIN_LAT))
M = 6_378_137.0 * math.pi / 180

DRIVABLE = {"primary", "secondary", "tertiary", "unclassified", "residential", "service", "primary_link"}
PEDESTRIAN = {"pedestrian", "living_street"}
BOLLARD_STEP_M = 1.6
MOUTH_INSET_M = 2.5


def xy(lat: float, lon: float) -> tuple[float, float]:
    """Metres locals (x a l'est, y al nord) com build_calella_level.py; el joc fa z = -y."""
    return ((lon - ORIGIN_LON) * M * COS0, (lat - ORIGIN_LAT) * M)


def to_ll(x: float, y: float) -> tuple[float, float]:
    return (ORIGIN_LAT + y / M, ORIGIN_LON + x / (M * COS0))


root = ET.parse(OSM).getroot()
nodes: dict[str, tuple[float, float]] = {}
node_tags: dict[str, dict[str, str]] = {}
for n in root.iter("node"):
    nodes[n.get("id")] = (float(n.get("lat")), float(n.get("lon")))
    t = {x.get("k"): x.get("v") for x in n.findall("tag")}
    if t:
        node_tags[n.get("id")] = t

ways = []
for w in root.iter("way"):
    t = {x.get("k"): x.get("v") for x in w.findall("tag")}
    hw = t.get("highway")
    if not hw:
        continue
    refs = [nd.get("ref") for nd in w.findall("nd") if nd.get("ref") in nodes]
    if len(refs) >= 2:
        ways.append((hw, refs, t))

segs = []  # (ax, ay, bx, by)
for hw, refs, _ in ways:
    if hw in DRIVABLE or hw in PEDESTRIAN or hw == "footway":
        pts = [xy(*nodes[r]) for r in refs]
        segs += [(a[0], a[1], b[0], b[1]) for a, b in zip(pts, pts[1:])]


def face_street(x: float, y: float) -> float:
    """Gir (rotation.y del joc) perquè el +Z local del model miri cap al tram de carrer més proper.
    El joc fa z = -y, i girar +Z un angle θ dona (sin θ, cos θ) en (x, z)."""
    best = None
    for ax, ay, bx, by in segs:
        dx, dy = bx - ax, by - ay
        L2 = dx * dx + dy * dy or 1e-9
        t = max(0.0, min(1.0, ((x - ax) * dx + (y - ay) * dy) / L2))
        px, py = ax + t * dx, ay + t * dy
        d = (px - x) ** 2 + (py - y) ** 2
        if best is None or d < best[0]:
            best = (d, px - x, py - y, dx, dy)
    if best is None:
        return 0.0
    # Damunt mateix del carrer: perpendicular al tram
    fx, fy = (best[1], best[2]) if best[0] > 0.04 else (-best[4], best[3])
    return math.atan2(fx, -fy)


# Passeig Manuel Puigvert: els bancs ja surten de passeig_garden.json i les papereres van a les fileres
_garden = json.load(open(os.path.join(ROOT, "public", "data", "passeig_garden.json"), encoding="utf-8"))
_spots_file = json.load(open(os.path.join(ROOT, "public", "data", "street_lamps.json"), encoding="utf-8"))
GARDEN_ZONE = Polygon([(x, -z) for x, z in _garden["zone"]])
_strips = [(LineString([(x, -z) for x, z in line]), [(p[0], -p[1]) for p in r["trees"] + r["benches"]])
           for r in _garden["rows"] for line in r["strips"]]
_taken = [(s["x"], -s["z"]) for s in _spots_file["spots"]]

props: list[dict] = []
KIND = {("amenity", "bench"): "bench", ("amenity", "waste_basket"): "bin", ("barrier", "planter"): "planter",
        ("barrier", "bollard"): "bollard", ("amenity", "bicycle_parking"): "bikes", ("amenity", "bicycle_rental"): "bikes"}
for nid, t in node_tags.items():
    kind = next((v for (k, val), v in KIND.items() if t.get(k) == val), None)
    if not kind:
        continue
    lat, lon = nodes[nid]
    x, y = xy(lat, lon)
    if GARDEN_ZONE.contains(Point(x, y)):
        if kind == "bench":
            continue
        if kind == "bin":
            x, y = snap_to_rows([s[0] for s in _strips], [s[1] for s in _strips], None, x, y, _taken)
            lat, lon = to_ll(x, y)
    props.append({"k": kind, "lat": round(lat, 7), "lon": round(lon, 7), "yaw": round(face_street(x, y), 3), "src": "osm"})

# Pilones a la boca dels carrers de vianants
node_hw: dict[str, set[str]] = {}
for hw, refs, _ in ways:
    for r in refs:
        node_hw.setdefault(r, set()).add(hw)
mouths = 0
seen_mouth: set[str] = set()
for hw, refs, t in ways:
    if hw not in PEDESTRIAN or t.get("area") == "yes":
        continue
    for end, nxt in ((refs[0], refs[1]), (refs[-1], refs[-2])):
        if end in seen_mouth or not (node_hw.get(end, set()) & DRIVABLE):
            continue
        seen_mouth.add(end)
        ex, ey = xy(*nodes[end])
        nx, ny = xy(*nodes[nxt])
        L = math.hypot(nx - ex, ny - ey)
        if L < MOUTH_INSET_M + 1:
            continue
        ux, uy = (nx - ex) / L, (ny - ey) / L
        cx, cy = ex + ux * MOUTH_INSET_M, ey + uy * MOUTH_INSET_M
        width = 4.8 if hw == "pedestrian" else 4.2
        n = max(2, int(width / BOLLARD_STEP_M) + 1)
        for i in range(n):
            o = -width / 2 + width * i / (n - 1)
            bx, by = cx - uy * o, cy + ux * o
            lat, lon = to_ll(bx, by)
            props.append({"k": "bollard", "lat": round(lat, 7), "lon": round(lon, 7), "yaw": 0, "src": "boca"})
        mouths += 1

os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, "w", encoding="utf-8") as f:
    json.dump({"_font": "Generat per blender/build_street_props.py (© OpenStreetMap contributors, ODbL).", "props": props}, f, ensure_ascii=False, separators=(",", ":"))
counts: dict[str, int] = {}
for p in props:
    counts[p["k"]] = counts.get(p["k"], 0) + 1
print(f"{OUT}: {counts} · {mouths} boques de carrer de vianants amb pilones")
