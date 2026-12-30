#!/usr/bin/env python3
"""
Rotondes de la carretera N-II al carrer de Sant Jaume i el tram de carretera que hi porta.

L'extracció d'OSM del nivell (calella_osm.osm) s'acaba a la longitud 2.65346: per això la rotonda de la
riera de Capaspre quedava a mig anell i la del càmping El Far no hi era. Aquest script en fa una capa a
part (public/data/roundabouts.json, la llegeix src/world/Roundabouts.ts) sense regenerar la ciutat.

Fonts:
  * traçat dels carrers: © OpenStreetMap contributors (ODbL) → blender/data/rotondes/vies_osm.json
  * centre, radis i dibuix dels illots, passos de vianants: mesurats a l'ortofoto de 25 cm de 2025,
    ICGC (CC BY 4.0), consultada pel WMS orto-territorial. Error aproximat: ±0,5 m.

Ús: python blender/build_roundabouts.py   (cal shapely ≥ 2.1; `npm run build:level` ja el crida al final)
Cada superfície es talla pels triangles del relleu: s'hi assenta exactament i la gespa no hi traspua.
"""
import json
import math
import random
import xml.etree.ElementTree as ET
from pathlib import Path

import shapely
import shapely.affinity
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "blender" / "data"
OUT = ROOT / "public" / "data" / "roundabouts.json"

ORIGIN_LAT, ORIGIN_LON, EARTH_R = 41.61375, 2.65833, 6_378_137.0
COS0 = math.cos(math.radians(ORIGIN_LAT))
CELL, T_MINX, T_MINY = 10.0, -2000.0, -1200.0  # graella del relleu (build_calella_level.py)

# Mateixes amplades que build_calella_level.py, per saber on ja hi ha asfalt
ROAD_W = {"primary": 11, "primary_link": 7, "secondary": 9, "tertiary": 8, "unclassified": 6.5, "residential": 6.5,
          "service": 4.5}

# Alçades sobre el terra (m). L'asfalt antic és a 0,10 i la seva vorada a 0,16: el nou els tapa.
Z_ASPHALT, Z_KERB, Z_PAINT = 0.18, 0.22, 0.195

ROUNDABOUTS = [
    {"id": "camping_el_far", "nom": "Rotonda del càmping El Far (Rierany de Valldenguli)",
     "lat": 41.610610, "lon": 2.647065, "r_calcada": 23.2, "r_illot": 15.0, "r_gespa": 12.8,
     "corona": "Rotonda_Vermell", "jardi": "petals"},
    {"id": "riera_capaspre", "nom": "Rotonda de la riera de Capaspre",
     "lat": 41.613437, "lon": 2.653582, "r_calcada": 18.5, "r_illot": 9.1, "r_gespa": 6.9,
     "corona": "Rotonda_Blanc", "jardi": "creu"},
]
# Carretera de Sant Pol: més avall el relleu de 10 m fa inclinar massa la calçada
SOUTH_LIMIT_LAT = 41.61005
# Camí del càmping: s'acaba on comença la tanca
CAMPING_WAY, CAMPING_MIN_LON = "218624243", 2.64672
# Parelles de carrils d'entrada i sortida amb un illot triangular al mig (vies d'OSM, amplada de carril)
SPLITTERS = [
    ("camping_el_far", "1087082448", "1492309303"),
    ("camping_el_far", "1092960694", "210265864"),
    ("camping_el_far", "218624239", "1298805756"),
    ("riera_capaspre", "55191560", "295148659"),
]
# Carrils que surten de l'anell (a OSM hi comencen): no porten línia de cedir el pas
EXITS = {"1087082448", "210265864", "218624239", "55191560"}
# Boques de doble sentit: (rotonda, angle en graus). Només cedeix el pas la meitat que entra (circulem per la dreta)
TWO_WAY_MOUTHS = [("riera_capaspre", 29)]
# Passos de vianants de la N-II: (lat, lon) del mig, mesurats a l'ortofoto
CROSSINGS = [(41.611046, 2.647562), (41.613304, 2.653111)]


# Passa per sota de la N-II: la calçada és al pas soterrat (src/data/underpasses.json), no al relleu
UNDERPASS_WAY, UNDERPASS_SITE = "130877647", "puig_de_popa"
UNDERPASS_ENDS = ("1087081741", "573276328")  # carrers que hi arriben: s'acaben on neix cada rampa


def ll2xy(lat, lon):
    return (math.radians(lon - ORIGIN_LON) * EARTH_R * COS0, math.radians(lat - ORIGIN_LAT) * EARTH_R)


def polys(geom):
    if geom.is_empty:
        return []
    if geom.geom_type == "Polygon":
        return [geom]
    return [p for g in getattr(geom, "geoms", []) for p in polys(g)]


layers: dict[str, list[int]] = {}


def add_tri(mat, a, b, c):
    """Triangle amb punts (x, y, alçada sobre el terra); la normal ha de quedar cap amunt."""
    layers.setdefault(mat, []).extend(round(v * 100) for p in (a, b, c) for v in (p[0], -p[1], p[2]))


def drape(mat, geom, z):
    """Talla `geom` pels triangles del relleu (diagonal SO→NE) i el triangula a l'alçada constant `z`."""
    for poly in polys(geom):
        x0, y0, x1, y1 = poly.bounds
        for i in range(math.floor((x0 - T_MINX) / CELL), math.floor((x1 - T_MINX) / CELL) + 1):
            for j in range(math.floor((y0 - T_MINY) / CELL), math.floor((y1 - T_MINY) / CELL) + 1):
                sw = (T_MINX + i * CELL, T_MINY + j * CELL)
                se, ne, nw = (sw[0] + CELL, sw[1]), (sw[0] + CELL, sw[1] + CELL), (sw[0], sw[1] + CELL)
                if not poly.intersects(box(*sw, *ne)):
                    continue
                for tri in (Polygon([sw, se, ne]), Polygon([sw, ne, nw])):
                    for piece in polys(poly.intersection(tri)):
                        if piece.area < 0.002:
                            continue
                        for t in shapely.constrained_delaunay_triangles(piece).geoms:
                            c = list(shapely.geometry.polygon.orient(t).exterior.coords)[:3]
                            add_tri(mat, *[(x, y, z) for x, y in c])


def skirt(mat, geom, z0, z1, seg=2.0):
    """Paret vertical de la vora d'un illot: de l'asfalt (z0) fins a la cara de dalt (z1)."""
    for poly in polys(geom):
        ring = list(shapely.segmentize(shapely.geometry.polygon.orient(poly), seg).exterior.coords)
        for a, b in zip(ring, ring[1:]):
            add_tri(mat, (*a, z0), (*b, z0), (*b, z1))
            add_tri(mat, (*a, z0), (*b, z1), (*a, z1))


def blob(mat, cx, cy, z, r, h, sides=7):
    """Mata o copa de baix poligonatge: tres anells i la punta."""
    rings = [(0.72, 0.0), (1.0, 0.38), (0.66, 0.78)]
    pts = [[(cx + r * k * math.cos(2 * math.pi * (s + 0.5 * n) / sides), cy + r * k * math.sin(2 * math.pi * (s + 0.5 * n) / sides), z + h * f)
            for s in range(sides)] for n, (k, f) in enumerate(rings)]
    for lo, hi in zip(pts, pts[1:]):
        for s in range(sides):
            t = (s + 1) % sides
            add_tri(mat, lo[s], lo[t], hi[s])
            add_tri(mat, lo[t], hi[t], hi[s])
    for s in range(sides):
        add_tri(mat, pts[-1][s], pts[-1][(s + 1) % sides], (cx, cy, z + h))


def trunk(mat, cx, cy, z0, z1, r):
    skirt(mat, Point(cx, cy).buffer(r, quad_segs=2), z0, z1, seg=9)


def island(rb, c):
    top = 0.36
    kerb_in, grass_r = rb["r_illot"] - 0.45, rb["r_gespa"]
    outer = c.buffer(rb["r_illot"], quad_segs=16)
    skirt("Vorada", outer, Z_ASPHALT, top)
    # Vora a peces blanques i fosques (al càmping) o llisa i clara (a Capaspre)
    ring = outer.difference(c.buffer(kerb_in, quad_segs=16))
    if rb["corona"] == "Rotonda_Vermell":
        n = 64
        far = rb["r_illot"] * 2
        wedge = lambda k: Polygon([(c.x, c.y)] + [(c.x + far * math.cos(a), c.y + far * math.sin(a))
                                                  for a in (2 * math.pi * k / n, 2 * math.pi * (k + 1) / n)])
        white = unary_union([wedge(k) for k in range(0, n, 2)])
        drape("Pintura_Blanca", ring.intersection(white), top)
        drape("Rotonda_Vermell", ring.difference(white), top)
    else:
        drape("Vorada", ring, top)
    drape(rb["corona"], c.buffer(kerb_in, quad_segs=16).difference(c.buffer(grass_r, quad_segs=16)), top)
    grass = c.buffer(grass_r, quad_segs=16)
    beds = []
    if rb["jardi"] == "petals":
        # Quatre pètals de pedra clara en diagonal al voltant d'un cercle central
        for dx, dy in ((-35, 23), (28, 39), (40, -29), (-25, -39)):
            a = math.atan2(dy, dx)
            e = shapely.affinity.scale(Point(0, 0).buffer(1, quad_segs=6), 4.3, 1.95)
            beds.append(shapely.affinity.translate(shapely.affinity.rotate(e, a, origin=(0, 0), use_radians=True),
                                                   c.x + 7.0 * math.cos(a), c.y + 7.0 * math.sin(a)))
        for b in beds:
            drape("Rotonda_Grava", b, top + 0.10)
            skirt("Rotonda_Grava", b, top, top + 0.10)
        core = c.buffer(2.5, quad_segs=5)
        skirt("Vorada", core, top, top + 0.45)
        drape("Vorada", core.difference(c.buffer(2.1, quad_segs=5)), top + 0.45)
        drape("Rotonda_Grava", c.buffer(2.1, quad_segs=5), top + 0.40)
        blob("Rotonda_Mata", c.x, c.y, top + 0.40, 1.1, 0.9)
        for dx, dy, r, h in ((-9.9, -1.3, 1.7, 2.4), (6.6, 1.6, 1.4, 2.0)):  # dos arbres petits
            trunk("Tronc", c.x + dx, c.y + dy, top, top + 1.7, 0.14)
            blob("Rotonda_Mata", c.x + dx, c.y + dy, top + 1.4, r, h)
        blob("Rotonda_Mata", c.x - 1.5, c.y + 8.4, top, 1.1, 1.0)
    else:
        # Creu de mates baixes, un pèl girada respecte del nord
        for k in range(4):
            a = math.radians(94 + 90 * k)
            for d in (1.6, 3.0, 4.4, 5.6):
                blob("Rotonda_Mata", c.x + d * math.cos(a), c.y + d * math.sin(a), top, 0.85 - d * 0.045, 0.8 - d * 0.05)
        blob("Rotonda_Mata", c.x, c.y, top, 1.0, 1.15)
    drape("Gespa", grass, top + 0.02)


def camping(road):
    """El recinte de la piscina del càmping El Far surt a buildings_mapa1.geojson com a `swimming_pool` de 1,7 ha
    i el nivell el dibuixa com un bloc de pisos. Torna'n la planta per amagar-lo i planta-hi una pineda.
    PROVISIONAL: a l'ortofoto hi ha pins i bungalous, però la posició de cada pi és aproximada."""
    feats = json.loads((DATA / "buildings_mapa1.geojson").read_text(encoding="utf-8"))["features"]
    area = max((Polygon([ll2xy(la, lo) for lo, la in f["geometry"]["coordinates"][0]]) for f in feats
                if f["properties"].get("leisure") == "swimming_pool" and f["geometry"]["type"] == "Polygon"),
               key=lambda p: p.area)
    rng = random.Random(1918)
    x0, y0, x1, y1 = area.bounds
    free, pines = area.buffer(-3).difference(road.buffer(4)), []
    while len(pines) < 48:
        p = Point(rng.uniform(x0, x1), rng.uniform(y0, y1))
        if free.contains(p) and all(p.distance(q) > 9 for q in pines):
            pines.append(p)
    # Els edificis de l'entrada (src/world/CampingElFar.ts) no poden tenir un pi a dins
    entry = json.loads((ROOT / "src" / "data" / "camping_el_far.json").read_text(encoding="utf-8"))
    built = unary_union([Polygon([(x, -z) for x, z in entry[k]]).buffer(3) for k in ("restaurant", "recepcio")]
                        + [LineString([(x, -z) for x, z in entry["murLletres"]]).buffer(2)])
    for p in pines:
        if built.contains(p):
            continue
        h, r = rng.uniform(4.2, 6.5), rng.uniform(2.4, 3.6)
        trunk("Tronc", p.x, p.y, -0.6, h + 0.8, 0.2)
        blob("Rotonda_Pi", p.x, p.y, h, r, r * 0.95)
    drape("Rotonda_Sotabosc", area.simplify(0.5).difference(road.buffer(0.4)), 0.08)
    return area.simplify(0.5).buffer(0.8, join_style=2)


def drop_lamps(zone):
    """El generador posava fanals on ara hi ha calçada nova o l'illot d'una rotonda."""
    path = ROOT / "public" / "data" / "street_lamps.json"
    lamps = json.loads(path.read_text(encoding="utf-8"))
    keep = [s for s in lamps["spots"] if not zone.contains(Point(s["x"], -s["z"]))]
    if len(keep) < len(lamps["spots"]):
        print(f"fanals trets de la calçada: {len(lamps['spots']) - len(keep)}")
        lamps["spots"] = keep
        path.write_text(json.dumps(lamps, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def underpass_wells(margin=0.25):
    """Planta dels pous oberts del pas, eixamplada `margin` metres per cada costat (el gruix dels murs)."""
    sites = json.loads((ROOT / "src" / "data" / "underpasses.json").read_text(encoding="utf-8"))["sites"]
    site = next(s for s in sites if s["id"] == UNDERPASS_SITE)
    axis = lambda p: LineString([(p["a"][0], -p["a"][1]), (p["b"][0], -p["b"][1])])
    return unary_union([axis(p).buffer(p["w"] / 2 + margin, cap_style="flat") for p in site["pieces"] if p["kind"] != "tunnel"])


def main():
    ways = {}
    for w in json.loads((DATA / "rotondes" / "vies_osm.json").read_text(encoding="utf-8"))["vies"]:
        pts = w["punts"]
        if w["id"] == UNDERPASS_WAY:
            continue
        if w["id"] in ("210265864", "1092960694", "1092960695"):
            pts = [p for p in pts if p[0] >= SOUTH_LIMIT_LAT]
        if w["id"] == CAMPING_WAY:
            pts = [p for p in pts if p[1] >= CAMPING_MIN_LON - 1e-4]
        if len(pts) >= 2:
            ways[w["id"]] = (LineString([ll2xy(*p) for p in pts]), w["amplada"])

    # Asfalt i paviment que el nivell ja té a prop
    osm = ET.parse(DATA / "calella_osm.osm").getroot()
    nodes = {n.get("id"): ll2xy(float(n.get("lat")), float(n.get("lon"))) for n in osm.iter("node")}
    old, old_legs = [], []
    for w in osm.iter("way"):
        tags = {t.get("k"): t.get("v") for t in w.iter("tag")}
        pts = [nodes[d.get("ref")] for d in w.iter("nd") if d.get("ref") in nodes]
        if tags.get("highway") in ROAD_W and len(pts) > 1:
            old.append(LineString(pts).buffer(ROAD_W[tags["highway"]] / 2, cap_style="flat", join_style="round", quad_segs=2))
            if tags.get("junction") != "roundabout":
                old_legs.append(old[-1])
    old = unary_union(old)

    centers = {rb["id"]: Point(*ll2xy(rb["lat"], rb["lon"])) for rb in ROUNDABOUTS}
    discs = {rb["id"]: centers[rb["id"]].buffer(rb["r_calcada"], quad_segs=16) for rb in ROUNDABOUTS}
    all_discs = unary_union(list(discs.values()))
    islands = unary_union([centers[rb["id"]].buffer(rb["r_illot"], quad_segs=16) for rb in ROUNDABOUTS])

    raw = unary_union(old_legs + [ln.buffer(w / 2, cap_style="flat") for i, (ln, w) in ways.items() if i not in EXITS])
    road = unary_union([ln.buffer(w / 2, cap_style="flat", join_style="round", quad_segs=4) for ln, w in ways.values()]
                       + [Point(ln.coords[k]).buffer(w / 2, quad_segs=4) for ln, w in ways.values() for k in (0, -1) if w >= 11 or w == 7])
    # Els carrils nous que toquen l'anell hi entren amb un radi suau, sense escletxes de gespa
    road = unary_union([road, all_discs]).buffer(3, quad_segs=4).buffer(-3, quad_segs=4)

    # Als carrers del pas soterrat la calçada s'acaba on el terra s'obre, també als marges del pou
    wells = underpass_wells()
    ends = unary_union([ways[i][0].buffer(ways[i][1] / 2 + 0.1, cap_style="flat") for i in UNDERPASS_ENDS])
    road = road.difference(underpass_wells(3).intersection(ends)).difference(wells)

    # Illots triangulars entre el carril d'entrada i el de sortida
    splitters = []
    for rid, a, b in SPLITTERS:
        la, lb = ways[a][0], ways[b][0]
        pa, pb = list(la.coords), list(lb.coords)
        if Point(pa[-1]).distance(Point(pb[0])) > Point(pa[-1]).distance(Point(pb[-1])):
            pb = pb[::-1]
        gap = Polygon(pa + pb).buffer(0)
        gap = gap.difference(unary_union([la.buffer(2.5), lb.buffer(2.5), discs[rid].buffer(0.4)]))
        gap = gap.buffer(-0.3).buffer(0.3)
        splitters += [p for p in polys(gap) if p.area > 5]
    split_u = unary_union(splitters) if splitters else Polygon()

    seam = old.buffer(-1.0).difference(all_discs.buffer(1.0))  # un metre de solapament amb l'asfalt antic
    asphalt = road.difference(seam).difference(islands.buffer(-0.05)).difference(split_u)
    asphalt = unary_union([p for p in polys(asphalt) if p.area > 3])
    drape("Asfalt", asphalt, Z_ASPHALT)

    whole = unary_union([asphalt, islands, split_u, old])
    kerb = whole.buffer(0.35, join_style=2).difference(whole).intersection(asphalt.buffer(0.5)).difference(wells)
    drape("Vorada", kerb, Z_KERB)

    for s in splitters:
        skirt("Vorada", s, Z_ASPHALT, 0.32)
        inner = s.buffer(-0.35)
        drape("Pintura_Blanca", s.difference(inner), 0.32)
        drape("Rotonda_Grava", inner, 0.32)

    # Pintura: eix i vores de la N-II, cedir el pas i passos de vianants
    trunk_ids = ("28483084", "380395864", "380395870", "380395866", "380395863", "380395861", "380395869", "380395867", "1087082449")
    axis = shapely.line_merge(unary_union([ways[i][0] for i in trunk_ids]))
    zebra_zone, zebra = [], []
    for lat, lon in CROSSINGS:
        # Al costat d'una rotonda la via pot ser ja de carrils separats: es mira la N-II sencera
        lines = [ln for ln, w in ways.values() if w >= 6]
        p = Point(*ll2xy(lat, lon))
        ln = min(lines, key=p.distance)
        d = ln.project(p)
        q, r = ln.interpolate(max(d - 1, 0)), ln.interpolate(min(d + 1, ln.length))
        ux, uy = (r.x - q.x) / q.distance(r), (r.y - q.y) / q.distance(r)
        for k in range(-9, 10):
            m = (p.x - uy * k * 1.0, p.y + ux * k * 1.0)
            zebra.append(LineString([(m[0] - ux * 2, m[1] - uy * 2), (m[0] + ux * 2, m[1] + uy * 2)]).buffer(0.25, cap_style="flat"))
        zebra_zone.append(LineString([(p.x + uy * 12, p.y - ux * 12), (p.x - uy * 12, p.y + ux * 12)]).buffer(3.2, cap_style="flat"))
    zebra_zone = unary_union(zebra_zone)
    inside = asphalt.buffer(-0.45)
    drape("Pintura_Blanca", unary_union(zebra).intersection(inside), Z_PAINT)
    clear = unary_union([all_discs.buffer(2), zebra_zone])
    paint = [axis.offset_curve(o).buffer(0.06, cap_style="flat") for o in (0.14, -0.14, 5.05, -5.05)]
    # Les vores s'obren on un altre carrer hi desemboca
    side = unary_union([old] + [ln.buffer(w / 2) for i, (ln, w) in ways.items() if i not in trunk_ids])
    lines = unary_union(paint[:2]).union(unary_union(paint[2:]).difference(side))
    drape("Pintura_Blanca", lines.difference(clear).intersection(inside), Z_PAINT)
    # Cedir el pas: línia discontínua a la boca de cada entrada (la part d'anell que toca una altra calçada)
    for rb in ROUNDABOUTS:
        c, R = centers[rb["id"]], rb["r_calcada"]
        entry = unary_union([road, old]).intersection(c.buffer(R + 0.25, quad_segs=16).difference(c.buffer(R - 0.1, quad_segs=16)))
        n = int(2 * math.pi * R / 1.2)
        dash = unary_union([Polygon([(c.x, c.y)] + [(c.x + 40 * math.cos(a), c.y + 40 * math.sin(a)) for a in (2 * math.pi * k / n, 2 * math.pi * (k + 0.55) / n)]) for k in range(n)])
        mouth = raw.intersection(c.buffer(R + 1.6, quad_segs=16).difference(c.buffer(R + 1.2, quad_segs=16)))
        mouth = unary_union([p.buffer(1.6) for p in polys(mouth) if p.area > 0.8])
        for rid, deg in TWO_WAY_MOUTHS:
            if rid == rb["id"]:
                out = [(c.x + 40 * math.cos(math.radians(deg + k)), c.y + 40 * math.sin(math.radians(deg + k))) for k in (0, -30)]
                mouth = mouth.difference(Polygon([(c.x, c.y), *out]))
        drape("Pintura_Blanca", entry.intersection(dash).intersection(mouth).difference(split_u), Z_PAINT)

    for rb in ROUNDABOUTS:
        island(rb, centers[rb["id"]])
    clear_area = camping(unary_union([road, islands]))
    drop_lamps(unary_union([asphalt, islands]).buffer(-0.6))

    OUT.write_text(json.dumps({
        "generatedBy": "blender/build_roundabouts.py",
        "attribution": ["© OpenStreetMap contributors (ODbL v1.0)", "Ortofoto 2025 © ICGC (CC BY 4.0)"],
        "format": "triangles [x, z, alçada sobre el terra] en cm, eixos de Three.js",
        "rotondes": [{"id": rb["id"], "nom": rb["nom"], "x": round(centers[rb["id"]].x, 2), "z": round(-centers[rb["id"]].y, 2),
                      "radi": rb["r_calcada"], "radiIllot": rb["r_illot"]} for rb in ROUNDABOUTS],
        # Zona on s'amaga un volum fals de la ciutat (x, z en metres)
        "neteja": [[[round(x, 1), round(-y, 1)] for x, y in clear_area.exterior.coords[:-1]]],
        "capes": layers,
    }, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{OUT.name}: {OUT.stat().st_size / 1024:.0f} KB,", {k: len(v) // 9 for k, v in layers.items()})


if __name__ == "__main__":
    main()
