"""
Llista de llocs amb nom sobreimprès al joc (src/data/landmarks.json): quan el jugador s'hi
acosta, el HUD en mostra el nom 3 segons (src/ui/hud/LandmarkTitle.ts).

Fonts:
  * Arbres singulars: Catàleg d'Arbres d'Interès Local de Calella (2018) → tree_species.SINGULARS.
  * Edificis singulars: noms dels hero assets de public/models/calella_heroes.json (HEROES, a mà).
  * Aparcaments, instal·lacions esportives, estació i passos soterrats: blender/data/calella_osm.osm
    (© OpenStreetMap contributors, ODbL).
  * Parades del Carrilet: el joc les llegeix directament de src/data/carriletStops.generated.ts.

Ús:  python blender/build_landmarks.py
"""

from __future__ import annotations

import json
import math
import os
import sys
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "blender"))
import tree_species  # noqa: E402

OSM = os.path.join(ROOT, "blender", "data", "calella_osm.osm")
OUT = os.path.join(ROOT, "src", "data", "landmarks.json")
ORIGIN_LAT = 41.61375
COS0 = math.cos(math.radians(ORIGIN_LAT))
M_PER_DEG = 6_378_137.0 * math.pi / 180

HEROES = {
    "Far": "Far de Calella", "Torreta0": "Les Torretes", "Torreta1": "Les Torretes",
    "Heroi_MasSalvador": "Mas Salvador de Capaspre", "Heroi_Escorxador": "Escorxador Municipal i Torre de l'Aigua",
    "Esglesia": "Església de Santa Maria i Sant Nicolau", "Ajuntament": "Ajuntament de Calella",
    "Ajuntament_Vell": "Ajuntament Vell", "Heroi_CanSalvador": "Can Salvador de la Plaça", "Mercat": "Mercat Municipal",
    "Fabrica": "Fàbrica Llobet-Guri", "Heroi_Biblioteca": "Antiga Biblioteca Costa i Fornaguera",
    "Heroi_Policia": "Policia Local", "Heroi_Caseta": "Caseta de treure barques", "Heroi_Macaya": "Torre Macaya",
    "Heroi_Filipinos": "Els Filipinos", "Heroi_CasaTurisme": "Casa del Turisme (oficina de turisme)", "Heroi_SantAgusti": "Convent de Sant Agustí",
    "Heroi_Orfeo": "Teatre de l'Orfeó Calellenc", "Heroi_CanSaleta": "Hostal Vell (Can Saleta)",
    "Heroi_SantElm": "Capella de Sant Elm", "Heroi_CanBartrina": "Can Bartrina",
    "Heroi_CanLiro": "Museu-Arxiu Municipal (Can Liro)", "Heroi_Cementiri": "Cementiri Vell",
}
SPORT_NAMES = {
    "soccer": "Camp de futbol", "basketball": "Pista de bàsquet", "multi": "Pista poliesportiva",
    "soccer;basketball": "Pista poliesportiva", "boules": "Pista de petanca", "athletics": "Pista d'atletisme",
    "table_tennis": "Taula de ping-pong", "beachvolleyball": "Pista de vòlei platja",
}
MIN_PARKING_M2 = 300
MIN_PITCH_M2 = 150

root = ET.parse(OSM).getroot()
nodes = {n.get("id"): (float(n.get("lat")), float(n.get("lon"))) for n in root.iter("node")}


def tags(e) -> dict[str, str]:
    return {t.get("k"): t.get("v") for t in e.findall("tag")}


def xy(lat: float, lon: float) -> tuple[float, float]:
    return ((lon - 2.65833) * M_PER_DEG * COS0, (lat - ORIGIN_LAT) * M_PER_DEG)


def ring(way) -> list[tuple[float, float]]:
    return [nodes[nd.get("ref")] for nd in way.findall("nd") if nd.get("ref") in nodes]


def area_and_center(pts: list[tuple[float, float]]) -> tuple[float, float, float, float]:
    """Àrea (m²), centre (lat, lon) i radi (m) del polígon."""
    p = [xy(*q) for q in pts]
    a = sum(p[i][0] * p[i - 1][1] - p[i - 1][0] * p[i][1] for i in range(len(p))) / 2
    lat = sum(q[0] for q in pts) / len(pts)
    lon = sum(q[1] for q in pts) / len(pts)
    cx, cy = xy(lat, lon)
    # Radi equivalent (formes allargades o en L no inflen el radi d'avís)
    r = min(math.sqrt(abs(a) / math.pi), max(math.hypot(x - cx, y - cy) for x, y in p))
    return abs(a), lat, lon, r


places: list[dict] = []
rail_segs: list[tuple[tuple[float, float], tuple[float, float]]] = []
ways = {w.get("id"): w for w in root.iter("way")}
for w in ways.values():
    if tags(w).get("railway") == "rail":
        rp = [xy(*q) for q in ring(w)]
        rail_segs += list(zip(rp, rp[1:]))


def seg_dist(p, a, b) -> float:
    dx, dy = b[0] - a[0], b[1] - a[1]
    L = dx * dx + dy * dy or 1e-9
    t = max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L))
    return math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)

underpasses: list[tuple[float, float, str]] = []
for w in ways.values():
    t = tags(w)
    pts = ring(w)
    if len(pts) < 2:
        continue
    if t.get("amenity") == "parking" and t.get("access") not in ("private", "no"):
        a, lat, lon, r = area_and_center(pts)
        if a < MIN_PARKING_M2 and not t.get("name"):
            continue
        name = t.get("name", "Aparcament")
        name = name[0].upper() + name[1:]
        places.append({"id": f"osm:{w.get('id')}", "name": name, "kind": "aparcament", "lat": round(lat, 7), "lon": round(lon, 7), "radius": round(r + 8, 1)})
    elif t.get("leisure") in ("sports_centre", "stadium", "pitch", "track") and t.get("access") != "private":
        a, lat, lon, r = area_and_center(pts)
        if t.get("leisure") == "pitch" and a < MIN_PITCH_M2 and not t.get("name"):
            continue
        name = t.get("name") or SPORT_NAMES.get(t.get("sport", ""), "Instal·lació esportiva")
        places.append({"id": f"osm:{w.get('id')}", "name": name, "kind": "esport", "lat": round(lat, 7), "lon": round(lon, 7), "radius": round(r + 8, 1)})
    elif t.get("tunnel") == "yes" and t.get("highway") and t.get("layer", "0").startswith("-"):
        p = [xy(*q) for q in pts]
        # Només els que passen per sota de la via del tren
        near = min((seg_dist(q, a, b) for q in p for a, b in rail_segs), default=1e9)
        if near > 12:
            continue
        lat = sum(q[0] for q in pts) / len(pts)
        lon = sum(q[1] for q in pts) / len(pts)
        underpasses.append((lat, lon, t.get("name", "")))

# Peces del mateix pas soterrat (rampa, escala, túnel) → un sol lloc
merged: list[list[tuple[float, float, str]]] = []
for u in underpasses:
    ux, uy = xy(u[0], u[1])
    for g in merged:
        gx, gy = xy(g[0][0], g[0][1])
        if math.hypot(ux - gx, uy - gy) < 40:
            g.append(u)
            break
    else:
        merged.append([u])
for i, g in enumerate(merged):
    lat = sum(u[0] for u in g) / len(g)
    lon = sum(u[1] for u in g) / len(g)
    named = next((u[2] for u in g if u[2]), "")
    places.append({"id": f"soterrat{i}", "name": f"Pas soterrat · {named}" if named else "Pas soterrat sota la via", "kind": "soterrat", "lat": round(lat, 7), "lon": round(lon, 7), "radius": 14})

for n in root.iter("node"):
    t = tags(n)
    if t.get("railway") == "station":
        places.append({"id": f"osm:{n.get('id')}", "name": "Estació de Calella · Rodalies R1", "kind": "estacio", "lat": float(n.get("lat")), "lon": float(n.get("lon")), "radius": 40})

# Mateix punt que SARDANA_MONUMENT a src/world/SardanaMonument.ts
places.append({"id": "monument_sardana", "name": "Monument a la Sardana", "kind": "monument", "lat": 41.6130749, "lon": 2.6626196, "radius": 14})

trees = [
    {"id": c, "name": n, "lat": la, "lon": lo}
    for c, n, _k, la, lo, _h, _cnt in tree_species.SINGULARS
    if c != "AIL24"  # cau al mar (errada del catàleg); el generador també el descarta
]

data = {
    "_font": "Generat per blender/build_landmarks.py (Catàleg AIL 2018, calella_heroes.json i OpenStreetMap ODbL). No editar a mà.",
    "trees": trees,
    "heroes": HEROES,
    "places": places,
}
with open(OUT, "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=1)
    f.write("\n")
by_kind: dict[str, int] = {}
for p in places:
    by_kind[p["kind"]] = by_kind.get(p["kind"], 0) + 1
print(f"{OUT}: {len(trees)} arbres, {len(HEROES)} herois, llocs {by_kind}")
for p in places:
    print(f"  {p['kind']:10s} {p['name']}  r={p['radius']}")
