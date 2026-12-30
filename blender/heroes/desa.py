"""Pas final comú dels herois nous: treu la versió anterior, construeix les peces i desa el GLB i les petjades."""
import json, os, re
import trimesh
from shapely.geometry import Polygon
import llobet_guri as K
import placa_ferrer as PF


def desa(name, mats, solids, parts, recinte=None, around=.6):
    """`solids`: [(sufix, anell UTM)]; `parts`: funcions; `recinte`: polígon (o llista) del joc que amaga blocs genèrics."""
    sc = trimesh.load(K.GLB); foot = json.load(open(K.JSON)); own = re.compile(r"^(Hero_)?%s(_|$)" % name)
    for node in [n for n in sc.graph.nodes_geometry if own.match(n)]: sc.graph.transforms.remove_node(node)
    for g in [g for g in sc.geometry if own.match(g)]: sc.geometry.pop(g)
    K.MATS.clear(); K.MATS.update(mats); PF.MATS.update(mats); PF.SOLID.clear(); K.buf.clear(); K.buf.update({k: ([], [], []) for k in mats})
    for s, ring in solids: PF.solid(name + s, ring, 0)
    for f in parts: f()
    for m, (_, _, uv) in K.buf.items():                          # les cobertes de prism porten coordenades UTM
        k = mats[m][1] or 1
        for i, (a, b) in enumerate(uv):
            if abs(b) > 1e4: uv[i] = (a - 471000 // k, b - 4607000 // k)
    n = K.add_meshes(sc, name, srgb=True); r2 = lambda g: [[round(x, 2), round(y, 2)] for x, y in g.exterior.coords[:-1]]; wide = {name + s for s, _ in solids}
    foot["footprints"] = [f for f in foot["footprints"] if f["name"] != name and not f["name"].startswith(name + "_")] + [{"name": k, "polygon": r2(p.buffer(around if k in wide else .05, join_style=2)), "solid": r2(p)} for k, p in PF.SOLID]
    for i, g in enumerate(recinte if isinstance(recinte, list) else [recinte] if recinte is not None else []): foot["footprints"].append({"name": f"{name}_recinte{i or ''}", "polygon": r2(g), "solid": r2(g.representative_point().buffer(.01, quad_segs=1)), "slot": True})
    sc.export(K.GLB); json.dump(foot, open(K.JSON, "w"), indent=1); print(f"{name}: {n} triangles. GLB {os.path.getsize(K.GLB) // 1024} KB")
