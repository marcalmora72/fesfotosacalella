#!/usr/bin/env python3
"""
Alternativa a Overpass: baixa les dades de Calella d'Overture Maps (S3 públic, derivat d'OSM)
i les converteix a GeoJSON amb etiquetes tipus OSM, per a build_calella.py --input.

Ús:
  python3 fetch_overture.py --out raw_dir [--release 2026-11-18.0]
Genera raw_dir/calella_overture.geojson i raw_dir/coast_overture.geojson

Llicències: edificis i transport ODbL (OSM + altres fonts); base (terra, usos, aigua) ODbL (OSM).
"""
import argparse, json, os, sys
import pyarrow.fs as pafs
import pyarrow.dataset as ds
import pyarrow.compute as pc
import pyarrow.parquet as pq
from shapely import wkb
from shapely.geometry import mapping, box
from concurrent.futures import ThreadPoolExecutor

BBOX = (2.615, 41.595, 2.690, 41.650)   # W S E N, cobreix tot el terme de Calella amb marge
FS = pafs.S3FileSystem(anonymous=True, region="us-west-2")

def read_type(release, theme, typ, cols):
    base = f"overturemaps-us-west-2/release/{release}/theme={theme}/type={typ}/"
    files = [f.path for f in FS.get_file_info(pafs.FileSelector(base)) if f.path.endswith(".parquet")]
    W, S, E, N = BBOX

    def one(path):
        pf = pq.ParquetFile(path, filesystem=FS)
        md = pf.metadata
        names = pf.schema_arrow.names
        # índexs de columnes bbox.xmin etc. a les estadístiques
        idx = {}
        for i in range(md.num_columns):
            p = md.schema.column(i).path
            if p in ("bbox.xmin", "bbox.xmax", "bbox.ymin", "bbox.ymax"): idx[p] = i
        rgs = []
        for r in range(md.num_row_groups):
            rg = md.row_group(r)
            try:
                xmin = rg.column(idx["bbox.xmin"]).statistics.min
                xmax = rg.column(idx["bbox.xmax"]).statistics.max
                ymin = rg.column(idx["bbox.ymin"]).statistics.min
                ymax = rg.column(idx["bbox.ymax"]).statistics.max
            except Exception:
                rgs.append(r); continue
            if xmin <= E and xmax >= W and ymin <= N and ymax >= S: rgs.append(r)
        if not rgs: return None
        use = [c for c in cols if c in names] + ["geometry", "bbox"]
        t = pf.read_row_groups(rgs, columns=use)
        b = t.column("bbox")
        m = pc.and_(pc.and_(pc.less_equal(pc.struct_field(b, "xmin"), E), pc.greater_equal(pc.struct_field(b, "xmax"), W)),
                    pc.and_(pc.less_equal(pc.struct_field(b, "ymin"), N), pc.greater_equal(pc.struct_field(b, "ymax"), S)))
        t = t.filter(m)
        return t if t.num_rows else None

    with ThreadPoolExecutor(16) as ex:
        tabs = [t for t in ex.map(one, files) if t is not None]
    rows = []
    for t in tabs: rows += t.to_pylist()
    print(f"  {theme}/{typ}: {len(rows)} elements ({len(files)} fitxers)", file=sys.stderr)
    return rows

# ------------------------------------------------------------ conversions a etiquetes OSM
def g(r): return wkb.loads(r["geometry"])

def feat(tags, geom): return {"type": "Feature", "properties": tags, "geometry": mapping(geom)}

def _unused_osm_tags(r):
    """Les dades base d'Overture porten les etiquetes OSM originals a source_tags."""
    st = r.get("source_tags")
    if isinstance(st, list): st = dict(st)
    return dict(st or {})

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--release", default="2026-11-18.0")
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    R = a.release
    feats = []

    # terme municipal
    for r in read_type(R, "divisions", "division_area", ["names", "subtype", "class", "country"]):
        nm = (r.get("names") or {}).get("primary")
        if nm == "Calella" and r.get("country") == "ES":
            print(f"  terme: subtype={r.get('subtype')} class={r.get('class')}", file=sys.stderr)
            if r.get("subtype") in ("locality", "county", "localadmin") and r.get("class") in (None, "land"):
                feats.append(feat({"boundary": "administrative", "admin_level": "8", "name": "Calella"}, g(r)))
                break

    # edificis
    for r in read_type(R, "buildings", "building", ["height", "num_floors", "min_height", "min_floor", "class", "subtype"]):
        t = {"building": r.get("class") or "yes"}
        if r.get("height"): t["height"] = str(r["height"])
        if r.get("num_floors"): t["building:levels"] = str(r["num_floors"])
        if r.get("min_height"): t["min_height"] = str(r["min_height"])
        if r.get("min_floor"): t["building:min_level"] = str(r["min_floor"])
        feats.append(feat(t, g(r)))

    # vials i tren
    RAIL = {"standard_gauge": "rail", "narrow_gauge": "narrow_gauge", "tram": "tram", "subway": "subway"}
    for r in read_type(R, "transportation", "segment", ["subtype", "class", "subclass", "road_flags", "width_rules"]):
        sub, cl = r.get("subtype"), r.get("class")
        if sub == "road":
            if cl in (None, "unknown"): cl = "unclassified"
            hw = {"sidewalk": "footway", "crosswalk": "footway", "alley": "service", "parking_aisle": "service",
                  "driveway": "service", "bridleway": "path"}.get(cl, cl)
            t = {"highway": hw}
            sc = r.get("subclass")
            if sc in ("sidewalk", "crosswalk"): t["highway"] = "footway"
            feats.append(feat(t, g(r)))
        elif sub == "rail" and cl in RAIL:
            feats.append(feat({"railway": "rail"}, g(r)))

    # base: usos, terra, infraestructura i aigua (derivats d'etiquetes OSM) -> etiquetes OSM
    LAND = {"forest": {"natural": "wood"}, "wood": {"natural": "wood"}, "scrub": {"natural": "scrub"},
            "heath": {"natural": "scrub"}, "beach": {"natural": "beach"}, "sand": {"natural": "sand"},
            "grassland": {"natural": "grassland"}, "meadow": {"landuse": "meadow"}}
    LANDUSE = {"park": {"leisure": "park"}, "dog_park": {"leisure": "park"}, "pitch": {"leisure": "pitch"},
               "playground": {"leisure": "playground"}, "track": {"leisure": "track"},
               "stadium": {"leisure": "stadium"}, "recreation_ground": {"landuse": "recreation_ground"},
               "grass": {"landuse": "grass"}, "village_green": {"landuse": "village_green"},
               "cemetery": {"landuse": "cemetery"}, "garden": {"leisure": "garden"},
               "forest": {"landuse": "forest"}, "meadow": {"landuse": "meadow"},
               "pedestrian": {"highway": "pedestrian", "area": "yes"}, "plaza": {"highway": "pedestrian", "area": "yes"}}
    INFRA = {"parking": {"amenity": "parking"}, "pier": {"man_made": "pier"},
             "breakwater": {"man_made": "breakwater"}, "groyne": {"man_made": "groyne"}}
    AREA = ("Polygon", "MultiPolygon")
    for typ, table in (("land", LAND), ("land_use", LANDUSE), ("infrastructure", INFRA)):
        for r in read_type(R, "base", typ, ["subtype", "class"]):
            t = table.get(r.get("class"))
            if not t: continue
            geom = g(r)
            if geom.geom_type in ("Point", "MultiPoint"): continue
            if geom.geom_type not in AREA and t.get("man_made") not in ("pier", "breakwater", "groyne"): continue
            feats.append(feat(dict(t), geom))
    for r in read_type(R, "base", "water", ["subtype", "class"]):
        if r.get("subtype") in ("ocean", "physical") or r.get("class") in ("sea", "ocean"): continue
        geom = g(r)
        if geom.geom_type in AREA: feats.append(feat({"natural": "water"}, geom))
        elif geom.geom_type in ("LineString", "MultiLineString") and r.get("subtype") in ("stream", "river", "canal"):
            feats.append(feat({"waterway": r.get("class") or "stream"}, geom))

    with open(os.path.join(a.out, "calella_overture.geojson"), "w") as f:
        json.dump({"type": "FeatureCollection", "features": feats}, f)

    # costa: contorn dels polígons de terra (subtype land) -> línies
    coast = []
    for r in read_type(R, "base", "land", ["subtype", "class"]):
        if r.get("subtype") == "land" and r.get("class") in ("land", None):
            geom = g(r)
            if geom.geom_type in ("Polygon", "MultiPolygon"):
                coast.append(feat({"natural": "coastline"}, geom.boundary))
    with open(os.path.join(a.out, "coast_overture.geojson"), "w") as f:
        json.dump({"type": "FeatureCollection", "features": coast}, f)
    print(f"Total: {len(feats)} elements, {len(coast)} trams de costa", file=sys.stderr)

if __name__ == "__main__":
    main()
