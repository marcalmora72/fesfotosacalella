#!/usr/bin/env python3
"""
Exporta els edificis singulars (hero assets) dels sectors .glb generats pel pipeline OSM/Overture
(vegeu README d'aquesta carpeta) a un sol fitxer per al joc: public/models/calella_heroes.glb.

- Agafa dels sectors els nodes amb prefix Mercat_, Esglesia_, Ajuntament, Fabrica_, Far_, Torreta i Heroi_ (segona tanda, herois2.py).
- Reprojecta cada vèrtex de UTM 31N (origen dels sectors) a les coordenades locals del joc
  (equirectangular centrada a l'origen de calella_level.json, +X est, -Z nord).
- Assenta cada edifici sobre el terreny del joc (calella_terrain.bin): la base queda a l'alçada
  mínima del terreny sota la planta, menys un petit enfonsament per als pendents.

Ús: python3 blender/heroes/export_heroes.py --tiles RUTA/out --out public/models/calella_heroes.glb
(també escriu calella_heroes.json: 'polygon' amaga els edificis genèrics de sota i 'solid' és la planta per a les col·lisions)
"""
import argparse, glob, json, math, os, re
import numpy as np, trimesh
from shapely.geometry import MultiPoint, Polygon
from shapely.ops import unary_union
from pyproj import Transformer

PREFIX = re.compile(r"^(Mercat_|Esglesia_|Ajuntament|Fabrica_|Far_|Torreta|Heroi_)")
GROUP = lambda n: re.match(r"^(Heroi_[A-Za-z]+|Mercat|Esglesia|Ajuntament_Vell|Ajuntament|Fabrica|Far|Torreta\d)", n).group(1)
EARTH_R = 6371000.0
SINK = 0.4    # m que s'enfonsa la base per no deixar buits als pendents
# marge (m) de la planta que amaga edificis genèrics; el mercat en necessita més perquè el bloc del
# cadastre davant del frontó de llevant no coincideix amb la planta d'OSM
HIDE_BUFFER = {"Mercat": 4.0}
NO_FOOTPRINT = {"Heroi_FabricaEntrada"}

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tiles", required=True); ap.add_argument("--out", required=True)
    ap.add_argument("--level", default=os.path.join(os.path.dirname(__file__), "../../public/models"))
    a = ap.parse_args()
    man = json.load(open(os.path.join(a.tiles, "manifest.json")))
    ue, un = man["origin"]["utm_east"], man["origin"]["utm_north"]
    lvl = json.load(open(os.path.join(a.level, "calella_level.json")))
    olat, olon = lvl["origin"]["lat"], lvl["origin"]["lon"]
    t = lvl["terrain"]
    H = np.fromfile(os.path.join(a.level, t["url"]), dtype="<i2").reshape(t["nz"], t["nx"]) / 100.0
    inv = Transformer.from_crs(25831, 4326, always_xy=True)

    def to_game(v):
        lon, lat = inv.transform(v[:, 0] + ue, -v[:, 2] + un)
        x = np.radians(lon - olon) * EARTH_R * math.cos(math.radians(olat))
        z = -np.radians(lat - olat) * EARTH_R
        return np.column_stack([x, v[:, 1], z])

    def ground(x, z):
        c = np.clip(((x - t["x0"]) / t["cell"]).astype(int), 0, t["nx"] - 1)
        r = np.clip(((z - t["z0"]) / t["cell"]).astype(int), 0, t["nz"] - 1)
        return np.maximum(H[r, c], lvl.get("seaLevel", 0.0))

    groups = {}
    for f in sorted(glob.glob(os.path.join(a.tiles, "tiles", "*.glb"))):
        sc = trimesh.load(f)
        for name, g in sc.geometry.items():
            if PREFIX.match(name): groups.setdefault(GROUP(name), []).append((name, g.copy()))

    out = trimesh.Scene()
    footprints = []
    for grp, items in groups.items():
        meshes = []
        for name, m in items:
            m.vertices = to_game(np.asarray(m.vertices)); meshes.append((name, m))
        allv = np.vstack([m.vertices for _, m in meshes])
        base = allv[allv[:, 1] < 0.5]
        gy = float(ground(base[:, 0], base[:, 2]).min()) - SINK if len(base) else 0.0
        for name, m in meshes:
            m.vertices[:, 1] += gy
            mat = getattr(m.visual, "material", None)
            if mat is not None: mat.name = f"Calella_Hero_{name}"
            out.add_geometry(m, node_name=f"Hero_{name}", geom_name=f"Hero_{name}")
        hull = MultiPoint(allv[:, [0, 2]].tolist()).convex_hull.buffer(HIDE_BUFFER.get(grp, 1.0), join_style=2).simplify(0.3)
        if grp in NO_FOOTPRINT:   # annexos petits (porxo, escales): no amaguen res ni bloquegen
            print(f"{grp:16s} {len(meshes):2d} peces (sense planta)"); continue
        # planta sòlida (per a les col·lisions): unió de les projeccions dels triangles no verticals
        tris = [Polygon(t) for _, m in meshes for t in m.triangles[:, :, [0, 2]] if Polygon(t).area > 0.01]
        solid = unary_union([t.buffer(0.05) for t in tris]).buffer(0.3, join_style=2).buffer(-0.25, join_style=2)
        if solid.geom_type == "MultiPolygon": solid = max(solid.geoms, key=lambda g: g.area)
        solid = solid.simplify(0.3)
        footprints.append({"name": grp, "polygon": [[round(x, 2), round(z, 2)] for x, z in hull.exterior.coords[:-1]],
                           "solid": [[round(x, 2), round(z, 2)] for x, z in solid.exterior.coords[:-1]]})
        c = allv.mean(axis=0)
        print(f"{grp:16s} {len(meshes):2d} peces  centre ({c[0]:7.1f}, {c[2]:7.1f})  terra {gy + SINK:5.1f} m")
    out.export(a.out)
    # plantes (x, z) per amagar els edificis genèrics de calella_base.glb que queden a sota
    json.dump({"version": 1, "footprints": footprints}, open(os.path.splitext(a.out)[0] + ".json", "w"), indent=1)
    print("Desat:", a.out, os.path.getsize(a.out) // 1024, "KB")

if __name__ == "__main__":
    main()
