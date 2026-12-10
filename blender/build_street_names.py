"""
Extreu els noms i traçats reals dels carrers de Calella des de l'extracte d'OpenStreetMap
(blender/data/calella_osm.osm) i genera public/data/street_names.json.

Cada carrer amb nom (`highway=*` + `name=*`) es desa com una o més polilínies en WGS84
(lat, lon), unint els trams consecutius que comparteixen node. El joc les projecta a metres
locals amb CalellaLoader.latLonToLocal i hi pinta el nom sobre el paviment (tecla N).

Només fa servir la biblioteca estàndard de Python:  python blender/build_street_names.py
Dades: © OpenStreetMap contributors (ODbL v1.0).
"""
from __future__ import annotations

import json
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OSM = ROOT / "blender" / "data" / "calella_osm.osm"
OUT = ROOT / "public" / "data" / "street_names.json"

# Mateixos tipus de via que build_calella_level.py converteix en malla de carrer
HIGHWAYS = {
    "motorway", "trunk", "primary", "primary_link", "secondary", "tertiary", "unclassified",
    "residential", "service", "living_street", "pedestrian", "footway", "cycleway", "path",
    "track", "steps",
}

root = ET.parse(OSM).getroot()
nodes = {n.get("id"): (float(n.get("lat")), float(n.get("lon"))) for n in root.iter("node")}

by_name: dict[str, list[list[str]]] = defaultdict(list)
kind: dict[str, str] = {}
for w in root.iter("way"):
    tags = {t.get("k"): t.get("v") for t in w.findall("tag")}
    hw, name = tags.get("highway"), tags.get("name")
    if hw not in HIGHWAYS or not name:
        continue
    if tags.get("area") == "yes":
        continue
    refs = [nd.get("ref") for nd in w.findall("nd") if nd.get("ref") in nodes]
    if len(refs) >= 2:
        by_name[name.strip()].append(refs)
        kind.setdefault(name.strip(), hw)


def merge_chains(chains: list[list[str]]) -> list[list[str]]:
    """Uneix trams que comparteixen extrem (en qualsevol sentit) en polilínies contínues."""
    chains = [list(c) for c in chains]
    merged = True
    while merged:
        merged = False
        for i in range(len(chains)):
            for j in range(i + 1, len(chains)):
                a, b = chains[i], chains[j]
                if a[-1] == b[0]:
                    joined = a + b[1:]
                elif a[-1] == b[-1]:
                    joined = a + b[-2::-1]
                elif a[0] == b[-1]:
                    joined = b + a[1:]
                elif a[0] == b[0]:
                    joined = b[::-1] + a[1:]
                else:
                    continue
                chains[i] = joined
                del chains[j]
                merged = True
                break
            if merged:
                break
    return chains


streets = []
for name in sorted(by_name):
    lines = []
    for chain in merge_chains(by_name[name]):
        lines.append([[round(nodes[r][0], 6), round(nodes[r][1], 6)] for r in chain])
    streets.append({"name": name, "highway": kind[name], "lines": lines})

OUT.write_text(
    json.dumps(
        {
            "version": 1,
            "generatedBy": "blender/build_street_names.py",
            "source": "blender/data/calella_osm.osm",
            "attribution": ["© OpenStreetMap contributors (ODbL v1.0)"],
            "streets": streets,
        },
        ensure_ascii=False,
        separators=(",", ":"),
    ),
    encoding="utf-8",
)
print(f"{len(streets)} carrers amb nom → {OUT.relative_to(ROOT)} ({OUT.stat().st_size / 1024:.1f} KB)")
