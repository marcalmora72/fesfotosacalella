"""
Tanques de la via fora del passeig: del portal del túnel del Capaspre fins on comença el tram del
Passeig Manuel Puigvert, i del final d'aquell tram fins al terme de Pineda de Mar.

No toca el nivell: escriu public/data/rail_fences.json, amb les línies de les dues tanques i les
franges que no es poden trepitjar, i src/world/PasseigRailings.ts en fa el dibuix i la col·lisió.

    python blender/tanques_via.py

Fonts: recinte ferroviari, vies i passos d'OpenStreetMap (ODbL). Al cantó dels carrers, la barana
de ferro damunt d'un muret és la mateixa que al passeig (vist a peu de carrer al Passeig de les
Roques, febrer de 2025). PROVISIONAL: la malla del cantó de mar.
"""

from __future__ import annotations

import json
import math
import xml.etree.ElementTree as ET
from pathlib import Path

from shapely.geometry import LineString, Polygon, box
from shapely.ops import linemerge

from passeig_puigvert import X_MAX, X_MIN, RailFences

ROOT = Path(__file__).resolve().parent.parent
ORIGIN_LAT, ORIGIN_LON, EARTH_R = 41.61375, 2.65833, 6_378_137.0  # com a build_calella_level.py

PORTAL_X = -929.0  # boca del túnel del Capaspre
TERME_X = 1045.0  # fins al pont del rierany dels Frares, al límit amb Pineda de Mar
SOLID_STEP_M = 40.0

# Passos SOTERRATS reals que encara es creuen a nivell: (x del centre de la via, amplada en m, què és).
# Quan el joc tingui el túnel de cadascun, se n'ha de treure la línia i tornar a executar el script.
OPENINGS = [
    (-815.0, 4.0, "pas soterrat de Garbí"),
    (-503.0, 4.0, "pas soterrat del carrer de Montserrat"),
]
NOT_WALKABLE = ("private", "no")
ON_FOOT = ("footway", "path", "steps", "cycleway", "pedestrian")


def load_osm():
    root = ET.parse(ROOT / "blender" / "data" / "calella_osm.osm").getroot()
    cos0 = math.cos(math.radians(ORIGIN_LAT))
    nodes = {
        n.get("id"): (math.radians(float(n.get("lon")) - ORIGIN_LON) * EARTH_R * cos0, math.radians(float(n.get("lat")) - ORIGIN_LAT) * EARTH_R)
        for n in root.iter("node") if n.get("lat")
    }
    tags = lambda e: {t.get("k"): t.get("v") for t in e.findall("tag")}
    ways = {w.get("id"): (tags(w), [nodes[n.get("ref")] for n in w.findall("nd") if n.get("ref") in nodes]) for w in root.iter("way")}
    railway = next(r for r in root.iter("relation") if tags(r).get("landuse") == "railway")
    outline = [LineString(ways[m.get("ref")][1]) for m in railway.findall("member") if m.get("type") == "way" and m.get("ref") in ways]
    return ways, outline


def corridor_of(outline: list[LineString]) -> Polygon:
    merged = linemerge(outline)
    edges = sorted(getattr(merged, "geoms", [merged]), key=lambda l: -l.length)[:2]
    a, b = [list(e.coords) if e.coords[0][0] < e.coords[-1][0] else list(e.coords)[::-1] for e in edges]
    return Polygon(a + b[::-1]).buffer(0)


def crossings_of(ways: dict, centre: LineString, corridor: Polygon) -> list[Polygon]:
    out = []
    for tags, pts in ways.values():
        if len(pts) < 2 or "highway" not in tags or tags.get("bridge") or tags.get("access") in NOT_WALKABLE:
            continue
        line = LineString(pts)
        if not line.intersects(centre):
            continue
        half = 1.5 if tags["highway"] in ON_FOOT else 2.5
        strip = line.intersection(corridor.buffer(4.0)).buffer(half, cap_style="flat").intersection(corridor.buffer(3.0))
        if not strip.is_empty:
            out.append(strip)
    for x, width, _ in OPENINGS:
        d = next(d for d in range(int(centre.length)) if centre.interpolate(d).x >= x)
        a, b = centre.interpolate(d - 2), centre.interpolate(d + 2)
        ux, uy = (b.x - a.x) / 4, (b.y - a.y) / 4
        p = centre.interpolate(d)
        across = LineString([(p.x - uy * 12, p.y + ux * 12), (p.x + uy * 12, p.y - ux * 12)])
        out.append(across.buffer(width / 2, cap_style="flat"))
    return out


def main() -> None:
    level = json.loads((ROOT / "public" / "models" / "calella_level.json").read_text(encoding="utf-8"))
    centre = LineString([(x, -z) for x, _, z in level["railPath"]])
    ways, outline = load_osm()
    corridor = corridor_of(outline)
    gates = crossings_of(ways, centre, corridor)
    street, passeig, solids = [], [], []
    for x_min, x_max in ((PORTAL_X, X_MIN), (X_MAX, TERME_X)):
        # Tres metres de més perquè enllaci amb el tram del passeig
        fences = RailFences(centre, corridor, gates, x_min - 3.0 * (x_min == X_MAX), x_max + 3.0 * (x_max == X_MIN))
        street += fences.runs(fences.street)
        passeig += fences.runs(fences.passeig)
        # Trossos curts i convexos: la comprovació de col·lisions descarta per caixa
        x = x_min - 3.0
        while x < x_max + 3.0:
            piece = fences.solid.intersection(box(x, -2000, x + SOLID_STEP_M, 2000))
            solids += [[[round(px, 2), round(-py, 2)] for px, py in g.exterior.coords[:-1]]
                       for g in getattr(piece, "geoms", [piece]) if g.geom_type == "Polygon" and g.area > 1.0]
            x += SOLID_STEP_M
    target = ROOT / "public" / "data" / "rail_fences.json"
    target.write_text(json.dumps({
        "note": "Generat per blender/tanques_via.py, en metres del joc (x, z)",
        "attribution": "Via, recinte i passos: © OpenStreetMap contributors (ODbL)",
        "street": street, "passeig": passeig, "solids": solids,
    }, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    length = lambda lines: sum(LineString(l).length for l in lines)
    print(f"{target.name}: {length(street):.0f} m de barana, {length(passeig):.0f} m de malla, {len(solids)} franges")
    for name, lines in (("carrers", street), ("mar", passeig)):
        print(name, [(l[0], l[-1]) for l in lines])


if __name__ == "__main__":
    main()
