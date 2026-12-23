#!/usr/bin/env python3
"""
Torna a assentar els edificis singulars (calella_heroes.glb) sobre el terreny actual del nivell.

export_heroes.py posa la base de cada edifici a l'alçada mínima de calella_terrain.bin sota la seva
planta. Quan el terreny canvia (p. ex. el relleu real MDT02 de terrain_real.py) els edificis quedarien
flotant o enterrats. Aquest script no toca la geometria: per a cada grup (Far, Esglesia, Heroi_Mercat...)
calcula la nova alçada de base amb la mateixa regla i escriu una translació vertical als nodes del glTF.
És idempotent: si el terreny no ha canviat, la translació no varia.

Ús: python3 blender/heroes/reseat_heroes.py [public/models]
"""
import json
import os
import re
import struct
import sys

import numpy as np

GROUP = re.compile(r"^Hero_(Heroi_[A-Za-z]+|Mercat|Esglesia|Ajuntament_Vell|Ajuntament|Fabrica|Far|Torreta\d)")
SINK = 0.4  # el mateix enfonsament que export_heroes.py
ABSOLUTE = {"Fabrica", "Heroi_EscolaPia", "Heroi_CanLiro"}  # llobet_guri.py, escola_pia.py i museu_arxiu.py ja posen les alçades absolutes (LiDAR)


def main() -> None:
    only = {a[7:] for a in sys.argv[1:] if a.startswith("--only=")}   # p. ex. --only=Heroi_Policia
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    models = args[0] if args else os.path.join(os.path.dirname(__file__), "../../public/models")
    glb_path = os.path.join(models, "calella_heroes.glb")
    lvl = json.load(open(os.path.join(models, "calella_level.json"), encoding="utf-8"))
    t = lvl["terrain"]
    H = np.fromfile(os.path.join(models, t["url"]), dtype="<i2").reshape(t["nz"], t["nx"]) / 100.0
    sea = lvl.get("seaLevel", 0.0)

    def ground(x, z):
        c = np.clip(((x - t["x0"]) / t["cell"]).astype(int), 0, t["nx"] - 1)
        r = np.clip(((z - t["z0"]) / t["cell"]).astype(int), 0, t["nz"] - 1)
        return np.maximum(H[r, c], sea)

    data = open(glb_path, "rb").read()
    jlen = struct.unpack("<I", data[12:16])[0]
    gltf = json.loads(data[20:20 + jlen])
    rest = data[20 + jlen:]

    groups: dict[str, list[dict]] = {}
    for node in gltf["nodes"]:
        m = GROUP.match(node.get("name", ""))
        if m and "mesh" in node:
            if "matrix" in node:   # trimesh desa la translació com a matriu
                node["translation"] = node.pop("matrix")[12:15]
            groups.setdefault(m.group(1), []).append(node)

    for grp, nodes in groups.items():
        if grp in ABSOLUTE or (only and grp not in only):
            continue
        lo = np.array([np.inf, np.inf, np.inf]); hi = -lo
        for node in nodes:
            ty = node.get("translation", [0, 0, 0])[1]
            for prim in gltf["meshes"][node["mesh"]]["primitives"]:
                acc = gltf["accessors"][prim["attributes"]["POSITION"]]
                lo = np.minimum(lo, np.array(acc["min"]) + [0, ty, 0])
                hi = np.maximum(hi, np.array(acc["max"]) + [0, ty, 0])
        xs, zs = np.meshgrid(np.linspace(lo[0], hi[0], 12), np.linspace(lo[2], hi[2], 12))
        new_base = float(ground(xs.ravel(), zs.ravel()).min()) - SINK
        shift = new_base - lo[1]
        for node in nodes:
            tr = node.get("translation", [0.0, 0.0, 0.0])
            tr[1] = round(tr[1] + shift, 3)
            node["translation"] = tr
        print(f"{grp:22s} base {lo[1]:7.2f} → {new_base:7.2f} m ({shift:+.2f})")

    js = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    js += b" " * ((4 - len(js) % 4) % 4)
    body = struct.pack("<I", len(js)) + b"JSON" + js + rest
    out = data[:8] + struct.pack("<I", 12 + len(body)) + body
    open(glb_path, "wb").write(out)


if __name__ == "__main__":
    main()
