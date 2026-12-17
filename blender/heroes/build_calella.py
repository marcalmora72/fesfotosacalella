#!/usr/bin/env python3
"""
Calella 3D — genera sectors .glb a partir de dades d'OpenStreetMap.

Ús:
  python3 build_calella.py --fetch  --out OUT_DIR          # baixa d'Overpass i genera
  python3 build_calella.py --input dades.json --out OUT_DIR  # Overpass JSON (out geom) o GeoJSON d'overpass-turbo

Sortida:
  OUT_DIR/tiles/calella_<col>_<row>.glb
  OUT_DIR/manifest.json   (origen, eixos, límits de cada sector)
  OUT_DIR/ATTRIBUTION.txt

Coordenades: metres locals. Origen = punt fix (lat/lon al manifest), projecció ETRS89 / UTM 31N (EPSG:25831).
Eixos glTF: +X = est, +Y = amunt, -Z = nord. Tots els sectors comparteixen el mateix origen, per tant encaixen sols.

Dades © col·laboradors d'OpenStreetMap, llicència ODbL 1.0.
"""
import argparse, json, math, os, re, sys, urllib.request, urllib.parse
from collections import defaultdict

import numpy as np
import trimesh
from pyproj import Transformer
from shapely.geometry import (Polygon, MultiPolygon, LineString, MultiLineString, Point, box, shape)
from shapely.ops import unary_union, linemerge, polygonize, split
from shapely.validation import make_valid

OVERPASS_URL = "https://overpass-api.de/api/interpreter"
TILE_SIZE = 500.0          # metres per sector
ORIGIN_LATLON = None       # s'omple amb el centre del terme municipal, arrodonit

# ---------------------------------------------------------------- consultes
Q_FEATURES = """
[out:json][timeout:180];
area["name"="Calella"]["admin_level"="8"]["boundary"="administrative"]->.a;
rel["name"="Calella"]["admin_level"="8"]["boundary"="administrative"];
out geom;
(
  way["building"](area.a);
  relation["building"](area.a);
  way["highway"](area.a);
  way["railway"~"rail|platform"](area.a);
  way["natural"~"beach|sand|water|wood|scrub|grassland"](area.a);
  relation["natural"~"beach|water|wood"](area.a);
  way["waterway"](area.a);
  way["leisure"~"park|pitch|garden|playground|track|stadium"](area.a);
  way["landuse"~"grass|forest|meadow|recreation_ground|village_green|cemetery"](area.a);
  way["amenity"="parking"](area.a);
  way["man_made"~"pier|breakwater|groyne"](area.a);
);
out geom;
"""
Q_COAST = """
[out:json][timeout:120];
way["natural"="coastline"]({s},{w},{n},{e});
out geom;
"""

def overpass(q):
    data = urllib.parse.urlencode({"data": q}).encode()
    req = urllib.request.Request(OVERPASS_URL, data=data,
                                 headers={"User-Agent": "calella3d-builder/1.0"})
    with urllib.request.urlopen(req, timeout=300) as r:
        return json.loads(r.read().decode("utf-8"))

# ---------------------------------------------------------------- parseig
def parse_height(v):
    if v is None: return None
    m = re.match(r"\s*([0-9]+(?:[.,][0-9]+)?)", str(v))
    return float(m.group(1).replace(",", ".")) if m else None

def ring_from_geom(geom):
    return [(p["lon"], p["lat"]) for p in geom]

def element_to_shape(el):
    """Overpass element (out geom) -> shapely geometry in lon/lat."""
    if el["type"] == "way" and "geometry" in el:
        pts = ring_from_geom(el["geometry"])
        if len(pts) >= 4 and pts[0] == pts[-1]:
            return Polygon(pts)
        if len(pts) >= 2:
            return LineString(pts)
    if el["type"] == "relation" and "members" in el:
        outers, inners = [], []
        for m in el["members"]:
            if m.get("type") != "way" or "geometry" not in m: continue
            ls = LineString(ring_from_geom(m["geometry"]))
            (inners if m.get("role") == "inner" else outers).append(ls)
        if not outers: return None
        out_polys = list(polygonize(linemerge(outers)))
        in_polys = list(polygonize(linemerge(inners))) if inners else []
        if not out_polys: return None
        g = unary_union(out_polys)
        if in_polys: g = g.difference(unary_union(in_polys))
        return g
    return None

def load_input(path):
    """Accepta Overpass JSON o GeoJSON (export d'overpass-turbo). Retorna llista (tags, geom_lonlat)."""
    with open(path, encoding="utf-8") as f:
        d = json.load(f)
    feats = []
    if "elements" in d:
        for el in d["elements"]:
            g = element_to_shape(el)
            if g is not None and not g.is_empty:
                feats.append((el.get("tags", {}), g))
    elif d.get("type") == "FeatureCollection":
        for ft in d["features"]:
            if not ft.get("geometry"): continue
            g = shape(ft["geometry"])
            if g.geom_type == "Point": continue
            props = ft.get("properties", {})
            tags = props.get("tags", props)
            feats.append((tags, g))
    else:
        sys.exit("Format d'entrada desconegut")
    return feats

# ---------------------------------------------------------------- classificació
ROAD_WIDTH = {
    "motorway": 14, "trunk": 12, "primary": 10, "secondary": 9, "tertiary": 8,
    "residential": 7, "unclassified": 6, "living_street": 6, "service": 4.5,
    "pedestrian": 6, "track": 3.5, "footway": 2.5, "path": 2, "cycleway": 2.5,
    "steps": 2.5, "motorway_link": 7, "trunk_link": 7, "primary_link": 7,
    "secondary_link": 6, "tertiary_link": 6,
}
ROAD_CLASS = {  # material/node per tipus
    "motorway": "Road_Major", "trunk": "Road_Major", "primary": "Road_Major",
    "secondary": "Road_Major", "tertiary": "Road_Major",
    "motorway_link": "Road_Major", "trunk_link": "Road_Major", "primary_link": "Road_Major",
    "secondary_link": "Road_Major", "tertiary_link": "Road_Major",
    "residential": "Road_Minor", "unclassified": "Road_Minor", "living_street": "Road_Minor",
    "service": "Road_Minor", "track": "Road_Minor",
    "pedestrian": "Footway", "footway": "Footway", "path": "Footway", "cycleway": "Footway", "steps": "Footway",
}
DEFAULT_HEIGHT = {
    "house": 7, "detached": 7, "semidetached_house": 7, "terrace": 9, "residential": 12,
    "apartments": 15, "hotel": 18, "commercial": 10, "retail": 6, "industrial": 8,
    "warehouse": 8, "church": 16, "chapel": 8, "school": 10, "garage": 3, "garages": 3,
    "shed": 3, "roof": 4, "hut": 3, "kiosk": 3, "public": 10, "train_station": 8,
}
LEVEL_H = 3.0

# color base (RGBA 0-1) per material — low poly, fàcil de substituir al motor
MATERIALS = {
    "Ground":     (0.80, 0.78, 0.72, 1),
    "Building":   (0.92, 0.88, 0.80, 1),
    "Roof":       (0.72, 0.42, 0.32, 1),
    "Road_Major": (0.30, 0.30, 0.32, 1),
    "Road_Minor": (0.40, 0.40, 0.42, 1),
    "Footway":    (0.70, 0.66, 0.60, 1),
    "Railway":    (0.35, 0.28, 0.24, 1),
    "Beach":      (0.93, 0.85, 0.62, 1),
    "Green":      (0.45, 0.62, 0.35, 1),
    "Water":      (0.20, 0.45, 0.70, 1),
    "Sea":        (0.12, 0.35, 0.60, 1),
    "Parking":    (0.50, 0.50, 0.52, 1),
    "Pier":       (0.60, 0.58, 0.55, 1),
}
# alçada (Y) de cada capa plana, per evitar z-fighting
LAYER_Y = {"Sea": -0.30, "Ground": 0.0, "Beach": 0.02, "Green": 0.04, "Parking": 0.05,
           "Water": 0.06, "Railway": 0.08, "Road_Minor": 0.10, "Road_Major": 0.12,
           "Footway": 0.11, "Pier": 0.6}

def building_heights(tags):
    h = parse_height(tags.get("height"))
    lv = parse_height(tags.get("building:levels"))
    if h is None and lv is not None: h = lv * LEVEL_H + 1.0
    if h is None: h = DEFAULT_HEIGHT.get(tags.get("building", "yes"), 9.0)
    mh = parse_height(tags.get("min_height"))
    ml = parse_height(tags.get("building:min_level"))
    if mh is None and ml is not None: mh = ml * LEVEL_H
    mh = mh or 0.0
    if h <= mh: h = mh + 3.0
    return float(min(h, 120.0)), float(mh)

def classify_area(tags):
    if "building" in tags and tags.get("building") not in ("no",): return "Building"
    n = tags.get("natural"); l = tags.get("leisure"); lu = tags.get("landuse")
    if n in ("beach", "sand"): return "Beach"
    if n == "water" or tags.get("waterway") in ("riverbank",): return "Water"
    if n in ("wood", "scrub", "grassland") or l in ("park", "garden", "pitch", "playground", "stadium", "track") \
       or lu in ("grass", "forest", "meadow", "recreation_ground", "village_green", "cemetery"):
        return "Green"
    if tags.get("amenity") == "parking": return "Parking"
    if tags.get("man_made") in ("pier", "breakwater", "groyne"): return "Pier"
    if tags.get("highway") == "pedestrian" and tags.get("area") == "yes": return "Footway"
    return None

# ---------------------------------------------------------------- geometria
def iter_polys(g):
    if g is None or g.is_empty: return
    if g.geom_type == "Polygon": yield g
    elif g.geom_type in ("MultiPolygon", "GeometryCollection"):
        for p in g.geoms: yield from iter_polys(p)

def flat_mesh(geom, y):
    """Polígon(s) en XY local (x=est, y=nord) -> malla plana horitzontal a alçada y (Y-up)."""
    meshes = []
    for p in iter_polys(geom):
        if p.area < 0.5: continue
        try:
            v2, f = trimesh.creation.triangulate_polygon(p, engine="earcut")
        except Exception:
            continue
        if len(f) == 0: continue
        v3 = np.column_stack([v2[:, 0], np.full(len(v2), y), -v2[:, 1]])
        # triangulate dona CCW en XY; amb z=-y l'ordre segueix CCW vist des de dalt (+Y) -> normal amunt
        meshes.append(trimesh.Trimesh(v3, f[:, ::-1] if _needs_flip() else f, process=False))
    return meshes

_FLIP = None
def _needs_flip():
    global _FLIP
    if _FLIP is None:
        sq = Polygon([(0, 0), (1, 0), (1, 1), (0, 1)])
        v2, f = trimesh.creation.triangulate_polygon(sq, engine="earcut")
        v3 = np.column_stack([v2[:, 0], np.zeros(len(v2)), -v2[:, 1]])
        n = trimesh.Trimesh(v3, f, process=False).face_normals[0]
        _FLIP = n[1] < 0
    return _FLIP

def extrude_building(poly, h, mh):
    """Retorna (parets, teulada) com a trimesh, amb base a mh i sostre pla a h."""
    walls, roofs = [], []
    for p in iter_polys(poly):
        if p.area < 2.0: continue
        p = p.simplify(0.15, preserve_topology=True)
        if p.is_empty or not p.is_valid: continue
        try:
            m = trimesh.creation.extrude_polygon(p, height=h - mh, engine="earcut")
        except Exception:
            continue
        # extrude_polygon: Z amunt. Convertim a Y-up: (x, y, z) -> (x, z+mh, -y)
        v = m.vertices
        m.vertices = np.column_stack([v[:, 0], v[:, 2] + mh, -v[:, 1]])
        # x,y,z -> x,z,-y és una rotació pròpia (det=+1): l'orientació de cares es manté
        n = m.face_normals
        top = n[:, 1] > 0.9
        bottom = n[:, 1] < -0.9
        side = ~(top | bottom)
        if mh > 0.0: side = side | bottom  # deixem el sostre inferior si flota (porxos)
        if side.any(): walls.append(trimesh.Trimesh(m.vertices, m.faces[side], process=False))
        if top.any(): roofs.append(trimesh.Trimesh(m.vertices, m.faces[top], process=False))
    return walls, roofs

def land_polygon(coast_lines, frame):
    """Terra = part del rectangle 'frame' a l'esquerra de la línia de costa (convenció OSM: terra a l'esquerra)."""
    if not coast_lines: return None
    u = unary_union(coast_lines)
    merged = linemerge(u) if u.geom_type == "MultiLineString" else u
    lines = list(merged.geoms) if merged.geom_type == "MultiLineString" else [merged]
    # allarguem els extrems perquè talli el rectangle
    ext = []
    for ln in lines:
        c = list(ln.coords)
        if len(c) < 2: continue
        def push(a, b):
            dx, dy = a[0] - b[0], a[1] - b[1]; L = math.hypot(dx, dy) or 1
            return (a[0] + dx / L * 5000, a[1] + dy / L * 5000)
        if c[0] != c[-1]:
            c = [push(c[0], c[1])] + c + [push(c[-1], c[-2])]
        ext.append(LineString(c))
    pieces = split(frame, unary_union(ext))
    land = []
    for piece in pieces.geoms:
        rp = piece.representative_point()
        # costat: mira el segment de costa més proper
        best, side = 1e18, 0
        for ln in lines:
            d = ln.project(rp)
            if ln.distance(rp) < best:
                best = ln.distance(rp)
                a = ln.interpolate(max(d - 1, 0)); b = ln.interpolate(min(d + 1, ln.length))
                cross = (b.x - a.x) * (rp.y - a.y) - (b.y - a.y) * (rp.x - a.x)
                side = cross
        if side > 0: land.append(piece)
    return unary_union(land) if land else None

# ---------------------------------------------------------------- principal
def build(feats, boundary_ll, coast_ll, out_dir, tile_size=TILE_SIZE):
    to_utm = Transformer.from_crs("EPSG:4326", "EPSG:25831", always_xy=True)
    to_ll = Transformer.from_crs("EPSG:25831", "EPSG:4326", always_xy=True)

    def proj(g):
        import shapely
        return shapely.transform(g, lambda c: np.column_stack(to_utm.transform(c[:, 0], c[:, 1])))

    # origen
    if boundary_ll is not None:
        c = boundary_ll.centroid
    else:
        c = unary_union([g for _, g in feats]).centroid
    ox, oy = to_utm.transform(c.x, c.y)
    ox, oy = round(ox / 10) * 10, round(oy / 10) * 10
    olon, olat = to_ll.transform(ox, oy)

    from shapely.affinity import translate
    def loc(g): return translate(proj(g), -ox, -oy)

    boundary = make_valid(loc(boundary_ll)) if boundary_ll is not None else None
    allg = unary_union([loc(g).envelope for _, g in feats])
    frame_bounds = (boundary.bounds if boundary is not None else allg.bounds)
    minx, miny, maxx, maxy = frame_bounds
    pad = 50
    minx, miny, maxx, maxy = minx - pad, miny - pad, maxx + pad, maxy + pad
    # graella alineada a múltiples de tile_size respecte de l'origen
    c0, c1 = math.floor(minx / tile_size), math.ceil(maxx / tile_size)
    r0, r1 = math.floor(miny / tile_size), math.ceil(maxy / tile_size)
    frame = box(c0 * tile_size, r0 * tile_size, c1 * tile_size, r1 * tile_size)

    land = None
    if coast_ll:
        try:
            land = land_polygon([loc(g) for g in coast_ll], frame.buffer(200))
        except Exception as e:
            print("Avís: no s'ha pogut calcular la línia de costa:", e)
    sea = frame.difference(land) if land is not None else None
    land_area = land if land is not None else frame
    # el terra cobreix tot el rectangle de terra (no només el terme), així no queden forats als marges

    # acumula per sector
    tiles = defaultdict(lambda: defaultdict(list))  # (col,row) -> material -> [trimesh]
    stats = defaultdict(lambda: defaultdict(int))

    def tile_of(pt):
        return (math.floor(pt.x / tile_size), math.floor(pt.y / tile_size))

    def tile_box(col, row):
        return box(col * tile_size, row * tile_size, (col + 1) * tile_size, (row + 1) * tile_size)

    def add_flat(geom, mat):
        gb = geom.bounds
        for col in range(math.floor(gb[0] / tile_size), math.floor(gb[2] / tile_size) + 1):
            for row in range(math.floor(gb[1] / tile_size), math.floor(gb[3] / tile_size) + 1):
                if not (c0 <= col < c1 and r0 <= row < r1): continue
                part = geom.intersection(tile_box(col, row))
                if part.is_empty: continue
                ms = flat_mesh(part, LAYER_Y[mat])
                if ms: tiles[(col, row)][mat].extend(ms)

    # terra i mar
    for col in range(c0, c1):
        for row in range(r0, r1):
            tb = tile_box(col, row)
            g = land_area.intersection(tb)
            if not g.is_empty: tiles[(col, row)]["Ground"].extend(flat_mesh(g, LAYER_Y["Ground"]))
            if sea is not None:
                s = sea.intersection(tb)
                if not s.is_empty: tiles[(col, row)]["Sea"].extend(flat_mesh(s, LAYER_Y["Sea"]))

    for tags, g_ll in feats:
        g = loc(g_ll)
        if not g.is_valid: g = make_valid(g)
        if g.is_empty: continue
        kind = classify_area(tags) if g.geom_type in ("Polygon", "MultiPolygon", "GeometryCollection") else None

        if kind == "Building":
            h, mh = building_heights(tags)
            key = tile_of(g.representative_point())  # cada edifici sencer en un sol sector
            if not (c0 <= key[0] < c1 and r0 <= key[1] < r1): continue
            w, r = extrude_building(g, h, mh)
            if w or r:
                tiles[key]["Building"].extend(w); tiles[key]["Roof"].extend(r)
                stats[key]["buildings"] += 1
            continue
        if kind in ("Beach", "Green", "Water", "Parking", "Pier", "Footway"):
            add_flat(g, kind); continue

        hw = tags.get("highway")
        if hw and g.geom_type in ("LineString", "MultiLineString") and hw in ROAD_CLASS:
            width = parse_height(tags.get("width")) or ROAD_WIDTH.get(hw, 5)
            if tags.get("tunnel") in ("yes", "building_passage"): continue
            add_flat(g.buffer(width / 2, cap_style=2, join_style=2), ROAD_CLASS[hw])
            continue
        rw = tags.get("railway")
        if rw == "rail" and g.geom_type in ("LineString", "MultiLineString"):
            if tags.get("tunnel") == "yes": continue
            add_flat(g.buffer(1.8, cap_style=2), "Railway"); continue
        if rw == "platform" and g.geom_type == "Polygon":
            add_flat(g, "Footway"); continue
        ww = tags.get("waterway")
        if ww in ("river", "stream", "canal", "ditch", "drain") and g.geom_type in ("LineString", "MultiLineString"):
            if tags.get("tunnel") == "culvert" or tags.get("tunnel") == "yes": continue
            add_flat(g.buffer(4 if ww in ("river", "canal") else 1.5), "Water"); continue

    # escriu
    os.makedirs(os.path.join(out_dir, "tiles"), exist_ok=True)
    manifest_tiles = []
    for (col, row), mats in sorted(tiles.items()):
        scene = trimesh.Scene()
        for mat, ms in mats.items():
            if not ms: continue
            m = trimesh.util.concatenate(ms)
            m.merge_vertices(digits_vertex=3)
            pbr = trimesh.visual.material.PBRMaterial(
                name="Mat_" + mat, baseColorFactor=[int(c * 255) for c in MATERIALS[mat]],
                metallicFactor=0.0, roughnessFactor=0.9, doubleSided=False)
            m.visual = trimesh.visual.TextureVisuals(material=pbr)
            scene.add_geometry(m, node_name=mat, geom_name=mat)
        name = f"calella_{col}_{row}.glb"
        path = os.path.join(out_dir, "tiles", name)
        scene.export(path)
        bx0, by0 = col * tile_size, row * tile_size
        ll0 = to_ll.transform(ox + bx0, oy + by0); ll1 = to_ll.transform(ox + bx0 + tile_size, oy + by0 + tile_size)
        manifest_tiles.append({
            "file": "tiles/" + name, "col": col, "row": row,
            "bounds_local_m": {"min_east": bx0, "min_north": by0, "max_east": bx0 + tile_size, "max_north": by0 + tile_size},
            "bounds_gltf": {"x": [bx0, bx0 + tile_size], "z": [-(by0 + tile_size), -by0]},
            "bounds_latlon": {"south": ll0[1], "west": ll0[0], "north": ll1[1], "east": ll1[0]},
            "buildings": stats[(col, row)]["buildings"],
            "triangles": int(sum(len(g.faces) for g in scene.geometry.values())),
            "bytes": os.path.getsize(path),
        })
    manifest = {
        "name": "Calella 3D",
        "attribution": "© OpenStreetMap contributors, ODbL 1.0 — https://www.openstreetmap.org/copyright",
        "crs_source": "EPSG:25831 (ETRS89 / UTM 31N)",
        "origin": {"utm_east": ox, "utm_north": oy, "lat": olat, "lon": olon},
        "axes": "glTF Y-up, metres: +X = est, +Y = amunt, -Z = nord. Posició local = (utm_east - origin, alçada, -(utm_north - origin)).",
        "tile_size_m": tile_size,
        "grid": {"cols": [c0, c1 - 1], "rows": [r0, r1 - 1]},
        "materials": {k: v for k, v in MATERIALS.items()},
        "layer_heights_m": LAYER_Y,
        "tiles": manifest_tiles,
    }
    with open(os.path.join(out_dir, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    with open(os.path.join(out_dir, "ATTRIBUTION.txt"), "w", encoding="utf-8") as f:
        f.write("Dades del mapa © col·laboradors d'OpenStreetMap.\n"
                "Disponibles sota la Open Database License (ODbL) 1.0: https://www.openstreetmap.org/copyright\n"
                "Si publiques el joc, cal mostrar aquesta atribució (per exemple als crèdits).\n")
    return manifest

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--fetch", action="store_true")
    ap.add_argument("--input")
    ap.add_argument("--coast", help="Overpass JSON amb natural=coastline (opcional)")
    ap.add_argument("--out", required=True)
    ap.add_argument("--tile", type=float, default=TILE_SIZE)
    a = ap.parse_args()

    raw_dir = os.path.join(a.out, "raw"); os.makedirs(raw_dir, exist_ok=True)
    if a.fetch:
        d = overpass(Q_FEATURES)
        json.dump(d, open(os.path.join(raw_dir, "calella_osm.json"), "w"))
        a.input = os.path.join(raw_dir, "calella_osm.json")
    feats = load_input(a.input)

    boundary_ll, rest = None, []
    for tags, g in feats:
        if tags.get("boundary") == "administrative" and tags.get("admin_level") == "8" and tags.get("name") == "Calella":
            boundary_ll = g if boundary_ll is None else boundary_ll
        else:
            rest.append((tags, g))
    coast = [g for t, g in rest if t.get("natural") == "coastline"]
    rest = [(t, g) for t, g in rest if t.get("natural") != "coastline"]

    if a.fetch:
        ref = boundary_ll if boundary_ll is not None else unary_union([g.envelope for _, g in rest])
        w, s, e, n = ref.buffer(0.01).bounds
        cd = overpass(Q_COAST.format(s=s, w=w, n=n, e=e))
        json.dump(cd, open(os.path.join(raw_dir, "coast_osm.json"), "w"))
        coast += [g for _, g in load_input(os.path.join(raw_dir, "coast_osm.json"))]
    elif a.coast:
        coast += [g for _, g in load_input(a.coast)]
    coast = [g.exterior if g.geom_type == "Polygon" else g for g in coast]

    print(f"Elements: {len(rest)}  costa: {len(coast)} trams  terme: {'sí' if boundary_ll is not None else 'no'}")
    m = build(rest, boundary_ll, coast, a.out, a.tile)
    tot = sum(t["bytes"] for t in m["tiles"])
    print(f"Sectors: {len(m['tiles'])}  edificis: {sum(t['buildings'] for t in m['tiles'])}  "
          f"triangles: {sum(t['triangles'] for t in m['tiles'])}  mida: {tot/1e6:.1f} MB")

if __name__ == "__main__":
    main()
