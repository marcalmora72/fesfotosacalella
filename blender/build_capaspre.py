#!/usr/bin/env python3
"""
Avinguda de la Riera de Capaspre, al nord de la segona rotonda: les dues calçades que voregen el canal obert
i els carrers que hi arriben. L'extracció d'OSM del nivell s'acaba a la longitud 2.65346 i el lloc quedava buit.

Fonts: blender/data/rotondes/capaspre_osm.json (© OpenStreetMap contributors, ODbL) i src/data/riera_capaspre.json
(canal). Escriu public/data/riera_capaspre.json, amb el mateix format que roundabouts.json: el llegeix Roundabouts.ts.

Ús: python blender/build_capaspre.py   (després de build_roundabouts.py; `npm run build:level` ja el crida)
"""
import json
import xml.etree.ElementTree as ET

from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union

import build_roundabouts as rb

OUT = rb.ROOT / "public" / "data" / "riera_capaspre.json"
CENTRE = (41.614450, 2.653037)  # segona rotonda
R_CALCADA, R_ILLOT = 15.0, 8.0


def old_asphalt():
    """Calçades que ja dibuixen el nivell i la capa de les rotondes."""
    osm = ET.parse(rb.DATA / "calella_osm.osm").getroot()
    nodes = {n.get("id"): rb.ll2xy(float(n.get("lat")), float(n.get("lon"))) for n in osm.iter("node")}
    out = []
    for w in osm.iter("way"):
        tags = {t.get("k"): t.get("v") for t in w.iter("tag")}
        pts = [nodes[d.get("ref")] for d in w.iter("nd") if d.get("ref") in nodes]
        if tags.get("highway") in rb.ROAD_W and len(pts) > 1:
            out.append(LineString(pts).buffer(rb.ROAD_W[tags["highway"]] / 2, cap_style="flat", quad_segs=2))
    for v in json.loads((rb.DATA / "rotondes" / "vies_osm.json").read_text(encoding="utf-8"))["vies"]:
        out.append(LineString([rb.ll2xy(*p) for p in v["punts"]]).buffer(v["amplada"] / 2, cap_style="flat", quad_segs=2))
    return unary_union(out)


def main():
    data = json.loads((rb.DATA / "rotondes" / "capaspre_osm.json").read_text(encoding="utf-8"))
    canal = json.loads((rb.ROOT / "src" / "data" / "riera_capaspre.json").read_text(encoding="utf-8"))
    # La vorera del canal: la calçada no hi arriba mai
    keep_off = unary_union([LineString([(x, -z) for x, z in t]).buffer(canal["widthM"] / 2 + 0.7, cap_style="flat", join_style="mitre")
                            for t in canal["trams"]])
    lines = {v["id"]: (LineString([rb.ll2xy(*p) for p in v["punts"]]), v["amplada"]) for v in data["vies"]}
    c = Point(*rb.ll2xy(*CENTRE))
    disc, island = c.buffer(R_CALCADA, quad_segs=16), c.buffer(R_ILLOT, quad_segs=16)

    road = unary_union([ln.buffer(w / 2, quad_segs=4) for ln, w in lines.values()] + [disc])
    road = road.buffer(3, quad_segs=4).buffer(-3, quad_segs=4).difference(keep_off)
    old = old_asphalt()
    asphalt = road.difference(old.buffer(-1.0)).difference(island.buffer(-0.05))
    asphalt = unary_union([p for p in rb.polys(asphalt) if p.area > 3])
    rb.drape("Asfalt", asphalt, rb.Z_ASPHALT)
    whole = unary_union([asphalt, island, old])
    rb.drape("Vorada", whole.buffer(0.35, join_style="mitre").difference(whole).intersection(asphalt.buffer(0.5)).difference(keep_off.buffer(-0.3)), rb.Z_KERB)

    top = 0.36
    rb.skirt("Vorada", island, rb.Z_ASPHALT, top)
    rb.drape("Vorada", island.difference(c.buffer(R_ILLOT - 0.45, quad_segs=16)), top)
    rb.drape("Gespa", c.buffer(R_ILLOT - 0.45, quad_segs=16), top)
    rb.drop_lamps(unary_union([asphalt, island]).buffer(-0.6))

    OUT.write_text(json.dumps({
        "generatedBy": "blender/build_capaspre.py",
        "attribution": ["© OpenStreetMap contributors (ODbL v1.0)", "Ortofoto © ICGC (CC BY 4.0)"],
        "format": "triangles [x, z, alçada sobre el terra] en cm, eixos de Three.js",
        "neteja": [],
        "capes": rb.layers,
    }, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{OUT.name}: {OUT.stat().st_size / 1024:.0f} KB,", {k: len(v) // 9 for k, v in rb.layers.items()})
    return road


if __name__ == "__main__":
    main()
