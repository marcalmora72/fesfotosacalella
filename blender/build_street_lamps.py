"""
Extreu de l'extracte d'OpenStreetMap (blender/data/calella_osm.osm) les dades per als fanals
del joc i genera public/data/street_lamps.json:

  * `lamps`: fanals reals cartografiats (`highway=street_lamp`), amb la posició exacta (WGS84)
    i el tipus de suport (`support`, `lamp_mount`).
  * `streets`: traçats de tots els carrers urbans del nivell (amb nom o sense), en WGS84.
    On OSM no té fanals cartografiats, el joc en reparteix al llarg d'aquests traçats
    (src/world/StreetLamps.ts), sempre arran de façana o a la vorera, mai dins d'un edifici.

Només fa servir la biblioteca estàndard de Python:  python blender/build_street_lamps.py
Dades: © OpenStreetMap contributors (ODbL v1.0).
"""
from __future__ import annotations

import json
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OSM = ROOT / "blender" / "data" / "calella_osm.osm"
OUT = ROOT / "public" / "data" / "street_lamps.json"

# Vies urbanes que normalment tenen enllumenat (sense autopistes, pistes ni camins de bosc)
LIT_HIGHWAYS = {
    "primary", "primary_link", "secondary", "tertiary", "unclassified", "residential",
    "living_street", "pedestrian", "service", "footway", "cycleway", "steps",
}

root = ET.parse(OSM).getroot()
nodes: dict[str, tuple[float, float]] = {}
lamps = []
for n in root.iter("node"):
    lat, lon = float(n.get("lat")), float(n.get("lon"))
    nodes[n.get("id")] = (lat, lon)
    tags = {t.get("k"): t.get("v") for t in n.findall("tag")}
    if tags.get("highway") == "street_lamp":
        lamps.append({
            "id": int(n.get("id")),
            "lat": round(lat, 7),
            "lon": round(lon, 7),
            "support": tags.get("support", "pole"),
            "mount": tags.get("lamp_mount", ""),
        })

streets = []
for w in root.iter("way"):
    tags = {t.get("k"): t.get("v") for t in w.findall("tag")}
    hw = tags.get("highway")
    if hw not in LIT_HIGHWAYS or tags.get("area") == "yes":
        continue
    # Accessos privats i aparcaments: sense fanals propis
    if hw == "service" and tags.get("service") in {"parking_aisle", "driveway", "private"}:
        continue
    if tags.get("tunnel") == "yes" or tags.get("indoor") == "yes":
        continue
    pts = [nodes[nd.get("ref")] for nd in w.findall("nd") if nd.get("ref") in nodes]
    if len(pts) < 2:
        continue
    streets.append({
        "highway": hw,
        "name": tags.get("name", ""),
        "line": [[round(a, 6), round(b, 6)] for a, b in pts],
    })

OUT.parent.mkdir(parents=True, exist_ok=True)
# Conserva els fanals ja col·locats per build_calella_level.py (street_furniture.py)
prev = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
extra = {k: prev[k] for k in ("spots", "spotsNote") if k in prev}
OUT.write_text(
    json.dumps(
        {
            **extra,
            "version": 1,
            "generatedBy": "blender/build_street_lamps.py",
            "source": "blender/data/calella_osm.osm",
            "attribution": ["© OpenStreetMap contributors (ODbL v1.0)"],
            "lamps": lamps,
            "streets": streets,
        },
        ensure_ascii=False,
        separators=(",", ":"),
    ),
    encoding="utf-8",
)
print(f"{len(lamps)} fanals reals i {len(streets)} trams de carrer → {OUT.relative_to(ROOT)}")
