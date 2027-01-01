"""
Escriu src/data/sentit_cotxes.json: cap on miren els cotxes aparcats als carrers que tenen `sentit`
a la llista de normes (blender/data/normes_carrers.json).

El joc gira els cotxes en carregar (src/world/ParkedCars.ts): per canviar un sentit no cal regenerar
el nivell, només executar això i `npm run build`.

Ús: python blender/build_car_directions.py
"""

from __future__ import annotations

import json
import math
import xml.etree.ElementTree as ET
from pathlib import Path

from street_rules import SIDES, StreetRules

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "src" / "data" / "sentit_cotxes.json"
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

streets = []
for rule in StreetRules(ways, ll2xy).rules:
    if "sentit" not in rule:
        continue
    vx, vy = SIDES[rule["sentit"]]
    segments = []
    for wid in rule["ways"]:
        line = ways[wid][1]
        for a, b in zip(line[:-1], line[1:]):
            dot = (b[0] - a[0]) * vx + (b[1] - a[1]) * vy
            if abs(dot) < 0.25 * math.dist(a, b):
                raise SystemExit(f"«{rule['carrer']}»: un tram va de punta a «{rule['sentit']}»; no se sap cap on girar")
            p, q = (a, b) if dot > 0 else (b, a)
            segments.append([round(c, 1) for c in (*p, *q)])
    streets.append({"carrer": rule["carrer"], "trams": segments})

OUT.write_text(json.dumps({
    "_nota": "Generat per blender/build_car_directions.py a partir de normes_carrers.json. Trams [est, nord, est, nord] en metres locals: els cotxes miren del primer punt al segon. Eixos: © OpenStreetMap contributors (ODbL).",
    "carrers": streets,
}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print(f"{OUT.relative_to(ROOT)}: " + ", ".join(f"{s['carrer']} ({len(s['trams'])} trams)" for s in streets))
