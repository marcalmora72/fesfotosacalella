#!/usr/bin/env python3
"""
Pavelló Municipal d'Esports (c. Sant Jaume, entrada del Parc Dalmau), amb la forma real: nau de volta de 48 x 34 m i cos
d'entrada amb escalinata. Al joc era un bloc de pisos de cinc plantes.

Fonts (vegeu README.md):
  * planta: OpenStreetMap (way 298587440) i Catastro INSPIRE 1575501DG7017N part 11, corregides amb el LiDAR;
  * alçades: LiDAR 1 m de l'ICGC 2021-2023 (ràfec 9 m sobre l'aparcament, volta 3,8 m més amunt, cos d'entrada 8,5 m);
  * coberta i plaques solars: ortofoto vigent de l'ICGC;
  * façanes: vistes públiques de Google Maps (abril de 2025 i octubre de 2022), només com a referència visual (±0,4 m);
    cap textura conté píxels de fotografies.
PROVISIONAL: paret del costat de l'escola i la de muntanya, i el nombre exacte d'obertures del cos d'entrada.

Ús (es pot tornar a executar):  python blender/heroes/pavello.py
"""
import json, os, re
import numpy as np, trimesh
from PIL import Image, ImageDraw
from shapely.geometry import Polygon
from shapely.ops import unary_union
import llobet_guri as K
from llobet_guri import R, V, Wall, beam, prism, quad
from minerva import tex_brick

NAME = "Heroi_Pavello"
P_ = lambda *r: [V(471000 + a, 4607000 + b) for a, b in r]
S, E = P_((538.0, 180.5), (577.3, 208.5)); T = (E - S) / np.linalg.norm(E - S); N = V(-T[1], T[0]); WID = 33.9
W, NN = S + N * WID, E + N * WID
A0, A1 = P_((581.8, 218.3), (568.1, 239.5)); X = (A1 - A0) / np.linalg.norm(A1 - A0); B0, B1 = P_((574.2, 213.4), (560.5, 234.6))    # cos d'entrada
OSM = P_((565.4, 241.1), (585.0, 213.3), (538.3, 180.6), (518.7, 208.4))         # planta del bloc corrent que s'amaga
BASE, EAVE, TOP = 8.8, 19.3, 23.1; FLOOR, HALL = 13.6, 19.0            # alçades absolutes
BAY, FIRST = 4.6, 6.3; PIL = [FIRST + BAY * i for i in range(10)]


def tex_glass():        # plafons translúcids
    im = Image.new("RGB", (384, 128), (168, 190, 190)); d = ImageDraw.Draw(im); rnd = np.random.default_rng(4)
    for i in range(5): x = i * 77; c = int(rnd.integers(-12, 14)); d.rectangle([x, 0, x + 77, 128], fill=(168 + c, 192 + c, 194 + c)); d.rectangle([x, 0, x + 4, 128], fill=(222, 226, 224))
    d.rectangle([0, 0, 384, 6], fill=(222, 226, 224)); d.rectangle([0, 120, 384, 128], fill=(222, 226, 224)); return im


def tex_window():
    im = Image.new("RGB", (256, 128), (58, 72, 80)); d = ImageDraw.Draw(im); d.polygon([(0, 100), (256, 10), (256, 60), (0, 128)], fill=(80, 98, 108))
    for x in (0, 84, 168, 248): d.rectangle([x, 0, x + 7, 128], fill=(188, 192, 192))
    d.rectangle([0, 0, 256, 7], fill=(188, 192, 192)); d.rectangle([0, 120, 256, 128], fill=(188, 192, 192)); return im


def tex_roof():
    im = Image.new("RGB", (256, 256), (206, 208, 206)); d = ImageDraw.Draw(im)
    for x in range(0, 256, 16): d.rectangle([x, 0, x + 5, 256], fill=(190, 193, 192)); d.line([x + 6, 0, x + 6, 256], fill=(220, 222, 220))
    return im


def tex_panel():
    im = Image.new("RGB", (128, 128), (34, 44, 72)); d = ImageDraw.Draw(im)
    for k in range(0, 129, 32): d.line([k, 0, k, 128], fill=(92, 104, 130), width=2); d.line([0, k, 128, k], fill=(92, 104, 130), width=2)
    d.rectangle([0, 0, 127, 127], outline=(178, 182, 188), width=4); return im


MATS = {
    "maons": (tex_brick((164, 122, 114), (146, 110, 104)), 1.5), "blanc": (K.noise_img(256, 256, (226, 218, 204), 5, 6), 4.0), "formigo": (K.noise_img(256, 256, (206, 202, 192), 6, 5), 2.5), "vidre": (tex_glass(), None), "finestra": (tex_window(), None),
    "coberta": (tex_roof(), 2.4), "cantell": ((168, 170, 168), 0), "placa_solar": (tex_panel(), 1.0), "suport": ((150, 154, 158), 0), "fosc": ((48, 54, 58), 0), "porta": ((92, 98, 102), 0), "graons": (K.noise_img(256, 256, (168, 112, 90), 6, 5), 2.0),
    "barana": ((36, 84, 62), 0), "senyal": ((38, 80, 160), 0),
}


def arc(k, off=0.0): return EAVE + (TOP - EAVE) * (1 - (2 * k - 1) ** 2) + off


def hall():
    w = Wall(S, E); L = w.L; wins = [(a + .28, b - .28) for a, b in zip(PIL[1:], PIL[2:])]
    door = R(PIL[6] + 1.2, PIL[6] + 2.6, 9.8, 12.4)
    w.wall(R(0, L, BASE, EAVE), "maons", [(R(PIL[0] + .28, PIL[1] - .28, 11.0, 18.0), .2, "vidre")] + [(R(a, b, 16.5, 18.0), .2, "vidre") for a, b in wins] + [(door, .2, "porta")])
    for z in (13.2, 15.6): w.bar(PIL[0] + .28, PIL[1] - .28, z - .06, z + .06, .02, "blanc", d0=-.2)
    for u in PIL: w.bar(u - .24, u + .24, BASE, EAVE, .38, "blanc")
    w.bar(PIL[0], PIL[-1], 18.0, 18.28, .16, "blanc")
    for u in (PIL[7] + .8, PIL[7] + 1.9): w.bar(u, u + .7, 12.6, 13.4, .05, "senyal")
    ks = np.linspace(0, 1, 15)
    for p, q, m in ((W, S, "blanc"), (E, NN, "maons")):                                    # testers amb la corba de la volta
        g = Wall(p, q); g.face(Polygon([(0, BASE), (g.L, BASE)] + [(g.L * k, arc(k)) for k in ks[::-1]]), m)
        g.bar(0, .5, BASE, EAVE, .12, "blanc"); g.bar(g.L - (.5 if m == "maons" else 4.2), g.L, BASE, EAVE - .05, .06, "blanc" if m == "maons" else "maons")
    b = Wall(NN, W); b.wall(R(0, b.L, BASE, EAVE), "maons", [(R(a, a + 3.9, 17.0, 18.3), .2, "vidre") for a in np.arange(2.5, b.L - 5, BAY)])
    for a in np.arange(2.15, b.L, BAY): b.bar(a - .24, a + .24, BASE, EAVE, .38, "blanc")
    o = .55; ks = np.concatenate([[-o / WID], ks, [1 + o / WID]]); P = lambda s, k, dz=0: (*(S + T * s + N * WID * k), arc(k, .12 + dz)); s0, s1 = -.25, L + .25
    for a, c in zip(ks, ks[1:]):
        r = WID / 2.4; quad("coberta", P(s0, a), P(s1, a), P(s1, c), P(s0, c), uv=[(s0 / 2.4, a * r), (s1 / 2.4, a * r), (s1 / 2.4, c * r), (s0 / 2.4, c * r)])
        for s, f in ((s0, 1), (s1, -1)): q = [P(s, a, -.22), P(s, a), P(s, c), P(s, c, -.22)]; quad("cantell", *q[::f])
    for k, f in ((ks[0], 1), (ks[-1], -1)): q = [P(s0, k, -.22), P(s1, k, -.22), P(s1, k), P(s0, k)]; quad("cantell", *q[::f]); q = [P(s0, k, -.22), P(s0, k + f * o / WID * 1.02, -.22), P(s1, k + f * o / WID * 1.02, -.22), P(s1, k, -.22)]; quad("cantell", *q[::f])


def solar():
    for i in range(18):                                                                    # filera de plaques, cara a mar
        s = 9.5 + i * 1.62; k0, k1 = 14.6 / WID, 16.4 / WID; z0, z1 = arc(k0) + .35, arc(k1) + 1.25; f = lambda s_, k, z: (*(S + T * s_ + N * WID * k), z)
        a, b, c, d = f(s, k0, z0), f(s + 1.54, k0, z0), f(s + 1.54, k1, z1), f(s, k1, z1); quad("placa_solar", a, b, c, d, uv=[(0, 0), (1, 0), (1, 1), (0, 1)]); quad("suport", d, c, b, a); beam(f(s + .1, k1, arc(k1)), f(s + .1, k1, z1), .06, .06, "suport")


def entrance():
    w = Wall(A0, A1); L = w.L; n = 5; b = L / n; low, up = [], []
    low.append((R(1.4, 3.9, 10.0, 12.6), .3, "finestra")); up.append((R(1.2, 3.7, 15.2, 16.8), .25, "finestra")); up.append((R(b + .5, 2 * b - .5, FLOOR, 17.0), 1.3, "finestra"))
    for i in (2, 3, 4): up.append((R(i * b + .8, (i + 1) * b - .8, 15.3, 16.6), .25, "finestra")); low.append((R(i * b + .8, (i + 1) * b - .8, 12.7, 13.25), .2, "fosc"))
    w.wall(R(0, L, BASE, FLOOR), "blanc", low); w.wall(R(0, L, FLOOR, HALL), "maons", up); w.bar(0, L, HALL - .2, HALL + .1, .12, "blanc", d0=-.3)
    for i in range(n + 1): u = min(max(i * b, .25), L - .25); w.bar(u - .25, u + .25, BASE, HALL + .55, .45, "blanc", d0=-.1)
    s = Wall(B0, A0); s.face(Polygon([(0, BASE), (s.L, BASE), (s.L, HALL + .55), (0, HALL + 1.0)]), "blanc"); s.bar(0, .9, BASE, 16.0, .7, "blanc"); e = Wall(A1, B1); e.face(Polygon([(0, BASE), (e.L, BASE), (e.L, HALL + .6), (0, HALL)]), "blanc")
    c = [(*A0, HALL), (*A1, HALL), (*B1, HALL + .5), (*B0, HALL + .5)]; quad("coberta", *c)
    x0, x1, run, land = b + .45, 2 * b - .45, .32, 1.9; steps = 15; h = .19               # replà i escalinata
    pr = lambda a, c_, d0, d1: [V(*w.p(u, 0, d)[:2]) for u, d in ((a, d1), (c_, d1), (c_, d0), (a, d0))]
    fix = lambda q: q if K.cross2(q[1] - q[0], q[2] - q[1]) > 0 else q[::-1]
    prism(fix(pr(x0 - 1.6, x1, 0, land)), FLOOR - .3, FLOOR, "formigo", bottom=True)
    for i in range(1, steps + 1): prism(fix(pr(x0, x1, land + (i - 1) * run, land + i * run)), BASE, FLOOR - i * h, "graons")
    for u in (x0 - .15, x1): prism(fix(pr(u, u + .15, land, land + steps * run)), BASE, FLOOR - steps * h + .1, "blanc")
    for u in (x0 - 1.45, x0 - .1): beam(w.p(u, BASE, land - .15), w.p(u, FLOOR - .3, land - .15), .3, .3, "blanc")
    end = land + steps * run; zf = lambda d: FLOOR - max(0, d - land) / run * h
    for u in (x0 - .05, x1 + .05):                                                         # baranes verdes
        for dz in (.5, 1.0): beam(w.p(u, FLOOR + dz, .1), w.p(u, FLOOR + dz, land), .05, .05, "barana") if u > x0 else None; beam(w.p(u, FLOOR + dz, land), w.p(u, zf(end) + dz, end), .05, .05, "barana")
        for d in np.linspace(land, end, 5): beam(w.p(u, zf(d), d), w.p(u, zf(d) + 1.0, d), .05, .05, "barana")
    for dz in (.5, 1.0): beam(w.p(x0 - 1.55, FLOOR + dz, land - .05), w.p(x0, FLOOR + dz, land - .05), .05, .05, "barana"); beam(w.p(x0 - 1.55, FLOOR + dz, .1), w.p(x0 - 1.55, FLOOR + dz, land - .05), .05, .05, "barana")
    return pr(x0 - 1.6, x1 + .15, 0, end)


def main():
    sc = trimesh.load(K.GLB); foot = json.load(open(K.JSON)); own = re.compile(r"^Hero_%s_" % NAME)
    for node in [n for n in sc.graph.nodes_geometry if own.match(n)]: sc.graph.transforms.remove_node(node)
    for g in [g for g in sc.geometry if own.match(g)]: sc.geometry.pop(g)
    K.MATS.clear(); K.MATS.update(MATS); K.buf.clear(); K.buf.update({k: ([], [], []) for k in MATS})
    hall(); solar(); stairs = entrance(); n = K.add_meshes(sc, NAME, srgb=True)
    r2 = lambda g: [[round(x, 2), round(y, 2)] for x, y in g.exterior.coords[:-1]]; P = lambda r: Polygon([K.game(*p) for p in r]).buffer(0)
    solid = Polygon(unary_union([P(r).buffer(.05, join_style=2) for r in ([S, E, NN, W], [A0, A1, B1, B0], stairs)]).buffer(.4, join_style=2).buffer(-.4, join_style=2).exterior)
    others = unary_union([Polygon(f.get("solid") or f["polygon"]) for f in foot["footprints"] if f["name"] != NAME]); cover = solid.union(P(OSM)).buffer(1.2, join_style=2).difference(others.buffer(.02)); cover = max(getattr(cover, "geoms", [cover]), key=lambda g: g.area)
    foot["footprints"] = [f for f in foot["footprints"] if f["name"] != NAME] + [{"name": NAME, "polygon": r2(cover), "solid": r2(solid)}]
    sc.export(K.GLB); json.dump(foot, open(K.JSON, "w"), indent=1)
    print(f"Pavelló d'esports: {n} triangles, nau de {np.linalg.norm(E - S):.1f} x {WID} m. GLB {os.path.getsize(K.GLB) // 1024} KB")


if __name__ == "__main__":
    main()
