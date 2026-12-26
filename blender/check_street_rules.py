"""
Comprova que el nivell generat compleix les normes dels carrers (blender/data/normes_carrers.json).

Compta, carrer per carrer, els cotxes aparcats de cada vorera, els arbres i els fanals de peu, i surt
amb codi 1 si algun carrer no compleix la seva norma.

Ús (després de `npm run build:level`):
    python blender/check_street_rules.py            # només els carrers amb norma
    python blender/check_street_rules.py --tots     # tots els carrers amb cotxes, per repassar-los
"""

from __future__ import annotations

import json
import math
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

import shapely
from shapely.geometry import LineString, Point

from street_rules import SIDES, StreetRules, street_key

ROOT = Path(__file__).resolve().parent.parent
EXPORT = ROOT / "blender" / "export"
M = 6_378_137.0 * math.pi / 180
COS0 = math.cos(math.radians(41.61375))


def ll2xy(lat, lon):
    return (lon - 2.65833) * M * COS0, (lat - 41.61375) * M


root = ET.parse(ROOT / "blender" / "data" / "calella_osm.osm").getroot()
nodes = {n.get("id"): ll2xy(float(n.get("lat")), float(n.get("lon"))) for n in root.findall("node")}
ways = {}
for w in root.findall("way"):
    tags = {t.get("k"): t.get("v") for t in w.findall("tag")}
    ways[w.get("id")] = (tags, [nodes[nd.get("ref")] for nd in w.findall("nd") if nd.get("ref") in nodes])
rules = StreetRules(ways, ll2xy)

cars = [(x, -z, kerb, zone) for x, z, _, car, kerb, zone in json.loads((EXPORT / "zona_blava_places.json").read_text(encoding="utf-8")) if car]
trees = [(x, -z, kind) for x, z, kind in json.loads((EXPORT / "arbres.json").read_text(encoding="utf-8"))]
spots = json.loads((ROOT / "public" / "data" / "street_lamps.json").read_text(encoding="utf-8"))["spots"]
poles = [(s["x"], -s["z"]) for s in spots if s["k"] == "p"]

drivable = {"primary", "secondary", "tertiary", "unclassified", "residential", "living_street", "pedestrian"}
axes = [(wid, LineString(p)) for wid, (t, p) in ways.items() if t.get("highway") in drivable and len(p) > 1 and t.get("area") != "yes"]
tree_of_axes = shapely.STRtree([a[1] for a in axes])


def side_of(kerb):
    """Vorera on s'arrima un cotxe: mar o muntanya; si el carrer baixa cap al mar, llevant o garbí."""
    return max(SIDES, key=lambda s: kerb[0] * SIDES[s][0] + kerb[1] * SIDES[s][1])


by_street: dict[str, dict] = {}
for x, y, kerb, zone in cars:
    wid, line = axes[tree_of_axes.nearest(Point(x, y))]
    name = ways[wid][0].get("name") or "(carrer sense nom)"
    s = by_street.setdefault(street_key(name), {"nom": name, "voreres": {}, "cotxes": []})
    side = side_of(kerb)
    s["voreres"][side] = s["voreres"].get(side, 0) + 1
    s["cotxes"].append((wid, x, y, side, zone))

bad = 0
print("Carrers amb norma:")
for rule in rules.rules:
    lines = shapely.union_all([rules.lines[w] for w in rule["ways"]])
    inside = lambda x, y, r: Point(x, y).distance(lines) < r and (rule["zone"] is None or shapely.contains_xy(rule["zone"], x, y))
    here = [c for c in by_street.get(street_key(rule["carrer"]), {"cotxes": []})["cotxes"] if c[0] in rule["ways"] and inside(c[1], c[2], 6)]
    n_trees = sum(1 for t in trees if inside(t[0], t[1], 6) and t[2] != "olivera")
    n_poles = sum(1 for p in poles if inside(*p, 5.0))
    errors = []
    if rule.get("cotxes") == "cap" and here:
        errors.append(f"{len(here)} cotxes on no n'hi ha d'haver")
    elif rule.get("cotxes") in {"totes dues", *SIDES}:
        wrong = [c for c in here if c[3] != rule["cotxes"]] if rule["cotxes"] in SIDES else []
        if rule["cotxes"] == "totes dues" and len({c[3] for c in here}) == 1:
            errors.append("només hi ha cotxes en una vorera")
        if wrong:
            errors.append(f"{len(wrong)} cotxes a la vorera que no toca")
        if not here:
            errors.append("no hi ha cap cotxe")
        paint = rule.get("zona", "blava")
        if any(c[4] != paint for c in here):
            errors.append(f"places que no són de zona {paint}")
    if rule.get("arbres") == "cap" and n_trees:
        errors.append(f"{n_trees} arbres")
    if rule.get("arbres") == "totes dues" and not n_trees:
        errors.append("no hi ha cap arbre")
    if rule.get("fanals") == "façana" and n_poles:
        errors.append(f"{n_poles} fanals de peu")
    bad += bool(errors)
    stretch = f" ({rule['entre'][0]} – {rule['entre'][1]})" if "entre" in rule else ""
    print(f"  {'ERROR' if errors else 'bé   '} {rule['carrer']}{stretch}: {len(here)} cotxes, {n_trees} arbres, {n_poles} fanals de peu"
          + (" — " + "; ".join(errors) if errors else ""))
for name, zone in rules.districts:
    here = [(wid, x, y) for s in by_street.values() for wid, x, y, *_ in s["cotxes"] if shapely.contains_xy(zone, x, y)]
    stray = {ways[w][0].get("name", w) for w, x, y in here if rules.value("cotxes", w, x, y) == "cap"}
    bad += bool(stray)
    print(f"  {'ERROR' if stray else 'bé   '} {name}: {len(here)} cotxes" + (f" — fora de la llista: {', '.join(sorted(stray))}" if stray else ", tots en carrers de la llista"))
if "--tots" in sys.argv:
    print("\nCotxes aparcats per carrer i vorera:")
    for s in sorted(by_street.values(), key=lambda s: s["nom"]):
        print(f"  {s['nom']}: " + ", ".join(f"{v} a {k}" for k, v in sorted(s["voreres"].items())))
sys.exit(1 if bad else 0)
