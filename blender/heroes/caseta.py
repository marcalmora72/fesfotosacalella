#!/usr/bin/env python3
"""
Caseta de treure barques (1918), a la Platja Gran: parets d'obra crema, capçalera de fusta negra, coberta de planxa blavosa a dos
vessants, la bardissa del costat del passeig, la pèrgola de mar i, al jardí del costat, el torn i l'àncora.

Fonts (vegeu README.md):
  * situació i planta: ortofoto vigent de l'ICGC (coberta de 8,1 x 5,9 m, ±0,3 m);
  * descripció, any i maquinària: fitxa 08035-57 dels Mapes de Patrimoni Cultural (node 96521);
  * façanes i jardí: foto de l'usuari, les tres fotos de la fitxa i vistes públiques de Google Maps, només com a referència visual
    (±0,3 m); cap textura conté píxels de fotografies.
PROVISIONAL: alçades, paret de llevant, llargada de la pèrgola i posició exacta del torn, els bancs i les palmeres.

Ús (es pot tornar a executar):  python blender/heroes/caseta.py
"""
import json, os, re
import numpy as np, trimesh
from PIL import Image, ImageDraw
from shapely.geometry import Polygon
import llobet_guri as K
import placa_ferrer as PF
from llobet_guri import R, V, Wall, beam, prism, quad
from cementiri import fronds
from orfeo import tube

NAME = "Heroi_Caseta"
C, S = V(471976.5, 4606888.9), V(.42, -.907); S = S / np.linalg.norm(S); T = V(-S[1], S[0])     # testera del passeig, sentit cap a mar i cap a llevant
LEN, HALF, G = 7.8, 2.65, 2.84                       # llargada i mitja amplada de les parets, terra
CREAM, EAVE, RIDGE = G + 1.5, G + 1.72, G + 2.85
gz = lambda p: float(K.ground((float(p[0]), float(p[1]))))
at = lambda a, b=0.0: C + S * a + T * b             # metres cap a mar i cap a llevant


def tex_boards():       # posts verticals pintades de negre brillant
    im = K.noise_img(256, 256, (40, 40, 44), 5, 4); d = ImageDraw.Draw(im); rnd = np.random.default_rng(2)
    for x in range(0, 256, 32):
        d.line([x, 0, x, 256], fill=(18, 18, 20), width=3); d.line([x + 4, 0, x + 4, 256], fill=(62, 62, 68), width=2)
        for _ in range(5): y = int(rnd.integers(0, 230)); d.line([x + 14, y, x + 14 + int(rnd.integers(-3, 4)), y + 22], fill=(28, 28, 30), width=2)
    return im


def tex_sheet():        # planxa grecada: un nervi cada 25 cm
    im = K.noise_img(256, 256, (74, 96, 134), 4, 6); d = ImageDraw.Draw(im)
    for x in range(0, 256, 64): d.rectangle([x, 0, x + 16, 256], fill=(226, 232, 240)); d.rectangle([x + 17, 0, x + 24, 256], fill=(48, 64, 98)); d.line([x + 40, 0, x + 40, 256], fill=(92, 114, 152), width=2)
    return im


def tex_pebbles():
    im = Image.new("RGB", (256, 256), (150, 140, 126)); d = ImageDraw.Draw(im); rnd = np.random.default_rng(5); tones = [(196, 182, 160), (170, 150, 130), (206, 196, 184), (158, 128, 108), (136, 132, 128), (184, 158, 134)]
    for _ in range(900):
        x, y, r = rnd.integers(-6, 256), rnd.integers(-6, 256), int(rnd.integers(5, 11)); d.ellipse([x, y, x + r + 3, y + r], fill=tones[int(rnd.integers(6))], outline=(112, 102, 90))
    return im


MATS = {
    "crema": (K.noise_img(256, 256, (232, 224, 200), 5, 5), 3.0), "fusta_negra": (tex_boards(), 1.6), "negre": ((34, 34, 38), 0), "planxa": (tex_sheet(), 1.0), "planxa_cantell": ((226, 230, 234), 0),
    "bardissa": (PF.tex_leaves(), 1.6), "fulles": (PF.tex_leaves(), 2.2), "parra": (PF.tex_leaves(), 1.2), "escorca": PF.MATS["escorca"], "tronc": (K.noise_img(64, 64, (104, 80, 58), 14, 3), .6), "palma": ((78, 112, 54), 0),
    "lloses": (PF.tex_slab(), 3.0), "codols": (tex_pebbles(), 1.6), "banc": ((78, 54, 48), 0), "banc_peu": ((168, 168, 164), 0), "ferro": ((44, 46, 54), 0), "corda": ((206, 190, 156), 0), "estaca": ((150, 116, 78), 0),
}


def house():
    ring = [at(0, -HALF), at(LEN, -HALF), at(LEN, HALF), at(0, HALF)]; k = (RIDGE - EAVE) / HALF
    west, sea, east, road = (Wall(ring[i], ring[(i + 1) % 4]) for i in range(4))
    door, win = R(5.35, 6.2, G, G + 1.62), R(6.6, 7.35, G + .95, G + 1.5)                                      # accés i finestra, fosques
    west.wall(R(0, LEN, G - 1, EAVE), "crema", [(door, .12, "fusta_negra"), (win, .1, "negre")]); east.face(R(0, LEN, G - 1, EAVE), "crema")
    gable = lambda z0: Polygon([(0, z0), (2 * HALF, z0), (2 * HALF, EAVE), (HALF, RIDGE), (0, EAVE)])
    road.face(gable(G - 1), "crema"); sea.face(R(0, 2 * HALF, G - 1, CREAM), "crema"); sea.face(gable(CREAM), "fusta_negra", d=.03)
    sea.bar(0, 2 * HALF, CREAM - .06, CREAM + .1, .09, "negre"); sea.bar(HALF - .07, HALF + .07, CREAM, RIDGE - .06, .08, "negre"); sea.bar(HALF - .06, HALF + .06, G - .2, CREAM, .05, "crema"); sea.bar(0, 2 * HALF, G - .2, G + .5, .03, "crema")
    for w in (west, east): w.bar(-.02, .1, G, EAVE, .03, "crema"); w.bar(LEN - .14, LEN + .04, G, EAVE, .05, "negre")
    O, E = .22, .3                                                                                              # volada dels testers i dels ràfecs
    for s in (-1, 1):
        a, b, c, d = ((*at(x, s * y), z + .07) for x, y, z in ((-O, HALF + E, EAVE - E * k), (LEN + O, HALF + E, EAVE - E * k), (LEN + O, 0, RIDGE), (-O, 0, RIDGE)))
        q = (a, b, c, d) if s < 0 else (b, a, d, c); quad("planxa", *q); quad("negre", *[(p[0], p[1], p[2] - .05) for p in q[::-1]])
        for p, r in ((a, d), (b, c)): beam((*p[:2], p[2] - .05), (*r[:2], r[2] - .05), .05, .13, "negre")          # taules dels testers
        beam((*a[:2], a[2] - .01), (*b[:2], b[2] - .01), .03, .05, "planxa_cantell")
    beam((*at(-O), RIDGE + .08), (*at(LEN + O), RIDGE + .08), .55, .035, "planxa_cantell")
    PF.solid(NAME, ring, 0)


def hedge():            # bardissa que tapa la testera del passeig i en segueix la forma
    n, rnd = 13, np.random.default_rng(7); us = np.linspace(-3.2, 3.0, n); top = lambda u: G + 2.0 + .45 * max(0, 1 - ((u + .1) / 2.6) ** 2) - .5 * max(0, abs(u + .1) - 2.5)
    prof = [(-.12, .0), (-.15, .8), (-.4, .96), (-.85, 1.02), (-1.3, .96), (-1.65, .78), (-1.8, .4), (-1.55, .0)]
    pts = np.array([[(*at(a + rnd.uniform(-.09, .09), u), G - .1 + h * (top(u) - G + .1) + (rnd.uniform(-.09, .09) if h else 0)) for a, h in prof] for u in us])
    for i in range(n - 1):
        for j in range(len(prof) - 1):
            f = (pts[i, j], pts[i, j + 1], pts[i + 1, j + 1], pts[i + 1, j]); quad("bardissa", *(f if np.dot(np.cross(f[1] - f[0], f[3] - f[0]), f[0] - np.array((*at(-.85, us[i]), G + .8))) > 0 else f[::-1]))
    for e, o in ((0, 1), (n - 1, -1)):
        r = [tuple(p) for p in pts[e]]; c = tuple(pts[e].mean(0))
        for p, q in zip(r, r[1:] + r[:1]): t = (c, p, q); K.emit("bardissa", t if np.dot(np.cross(np.subtract(p, c), np.subtract(q, c))[:2], T) * -o > 0 else t[::-1], ((0, 1, 2),), [(0, 0), (.4, 0), (.4, .4)])
    PF.solid(NAME + "_bardissa", [at(-1.6, -3.1), at(-.1, -3.1), at(-.1, 2.9), at(-1.6, 2.9)], 0)


def bench(a, b, turn=0):       # banc de llistons fosc, d'esquena a la paret
    f = lambda x, y: at(a + x, b - y)
    for i in range(4): beam((*f(-.85, .2 + i * .13), G + .46), (*f(.85, .2 + i * .13), G + .46), .1, .04, "banc")
    for i in range(3): beam((*f(-.85, .12 - i * .035), G + .58 + i * .13), (*f(.85, .12 - i * .035), G + .58 + i * .13), .04, .1, "banc")
    for x in (-.65, .65): beam((*f(x, .6), G - .05), (*f(x, .55), G + .45), .05, .05, "banc_peu"); beam((*f(x, .05), G - .05), (*f(x, .2), G + .45), .05, .05, "banc_peu"); beam((*f(x, .2), G + .43), (*f(x, .02), G + .9), .04, .04, "banc_peu")


def pergola():
    x0, x1, y0, y1, h = LEN + .35, LEN + 4.6, -2.7, 2.7, G + 2.55
    for a in (x0 + .5, x1):
        for b in (y0, y1): beam((*at(a, b), G - .7), (*at(a, b), h), .09, .09, "negre"); PF.solid(f"{NAME}_pal{a:.0f}{b:.0f}", [at(a + i, b + j) for i, j in ((-.08, -.08), (.08, -.08), (.08, .08), (-.08, .08))], 0)
        beam((*at(a, y0 - .2), h), (*at(a, y1 + .2), h), .07, .1, "banc_peu")
    for b in np.linspace(y0, y1, 5): beam((*at(x0, b), h + .08), (*at(x1 + .3, b), h + .08), .05, .06, "banc_peu")
    n, rnd = 7, np.random.default_rng(4); g = np.array([[(*at(a, b), h + .2 + rnd.uniform(-.07, .12)) for b in np.linspace(y0 - .3, y1 + .3, n)] for a in np.linspace(x0, x1 + .4, n)]); low = g - (0, 0, .2)
    for i in range(n - 1):
        for j in range(n - 1): quad("parra", g[i, j], g[i, j + 1], g[i + 1, j + 1], g[i + 1, j]) if np.cross(g[i, j + 1] - g[i, j], g[i + 1, j] - g[i, j])[2] > 0 else quad("parra", g[i, j], g[i + 1, j], g[i + 1, j + 1], g[i, j + 1]); quad("parra", low[i, j], low[i, j + 1], low[i + 1, j + 1], low[i + 1, j]) if np.cross(g[i, j + 1] - g[i, j], g[i + 1, j] - g[i, j])[2] < 0 else quad("parra", low[i, j], low[i + 1, j], low[i + 1, j + 1], low[i, j + 1])
    edge = [(i, 0) for i in range(n)] + [(n - 1, j) for j in range(1, n)] + [(i, n - 1) for i in range(n - 2, -1, -1)] + [(0, j) for j in range(n - 2, -1, -1)]
    for p, q in zip(edge, edge[1:]): quad("parra", low[p], low[q], g[q], g[p]); quad("parra", low[q], low[p], g[p], g[q])
    p = [at(LEN + .3, 2.2), at(LEN + .38, 2.3), at(LEN + .3, 2.15), at(LEN + .75, 2.0)]; z = [G - .4, G + .9, G + 1.7, h + .1]                 # soca recargolada de la parra
    for i in range(3): beam((*p[i], z[i]), (*p[i + 1], z[i + 1]), .16 - i * .02, .16 - i * .02, "tronc")
    PF.solid(NAME + "_parra", [at(LEN + .2, 2.1), at(LEN + .5, 2.1), at(LEN + .5, 2.4), at(LEN + .2, 2.4)], 0)


def winch(a, b):        # torn amb dues bancades, tambor, rodes dentades i maneta
    G = gz(at(a, b)); f = lambda x, y, z: (*at(a + y, b + x), G + z)
    prism([at(a - .6, b - 1.0), at(a + .6, b - 1.0), at(a + .6, b + 1.0), at(a - .6, b + 1.0)], G - .2, G + .2, "codols"); prism([at(a - .5, b - .9), at(a + .5, b - .9), at(a + .5, b + .9), at(a - .5, b + .9)], G + .2, G + .23, "ferro")
    for x in (-.62, .62):
        for y, z in ((-.38, .23), (.38, .23)): beam(f(x, y, z), f(x, y * .35, 1.5), .07, .12, "ferro")
        beam(f(x, -.14, 1.5), f(x, .14, 1.5), .08, .1, "ferro"); beam(f(x, -.3, .85), f(x, .3, .85), .06, .1, "ferro")
    def wheel(x0, x1, y, z, r, n=12):
        p = [[f(x, y + r * np.cos(t), z + r * np.sin(t)) for t in np.linspace(0, 2 * np.pi, n, endpoint=False)] for x in (x0, x1)]
        for i in range(n): j = (i + 1) % n; quad("ferro", p[0][i], p[0][j], p[1][j], p[1][i]); quad("ferro", p[0][j], p[0][i], p[1][i], p[1][j])
        for q in p: K.emit("ferro", q, [(0, i, i + 1) for i in range(1, n - 1)] + [(0, i + 1, i) for i in range(1, n - 1)])
    wheel(-.55, .55, 0, .82, .15); wheel(.42, .52, 0, .82, .44, 18); wheel(.4, .54, 0, 1.32, .13); wheel(.72, .86, 0, 1.2, .3, 16); wheel(-.8, -.72, 0, .82, .2)
    beam(f(-1.1, 0, 1.32), f(.8, 0, 1.32), .05, .05, "ferro"); beam(f(-.7, .1, 1.5), f(.7, .1, 1.5), .04, .04, "ferro")
    prism([at(a - 2.3, b + .1), at(a - .6, b + .1), at(a - .6, b + 1.2), at(a - 2.3, b + 1.2)], G - .2, G + .22, "codols")                       # basament de l'àncora
    t, e = f(.5, -.55, 1.02), f(.75, -2.0, .3); beam(t, e, .08, .08, "ferro"); beam(f(.2, -.62, .98), f(.8, -.52, .98), .05, .05, "ferro")
    for s in (-1, 1): m = f(.75 + s * .42, -1.92, .36); beam(e, m, .07, .07, "ferro"); beam(m, f(.75 + s * .6, -1.62, .6), .06, .06, "ferro"); beam(f(.75 + s * .52, -1.72, .5), f(.75 + s * .72, -1.6, .56), .16, .04, "ferro")
    PF.solid(NAME + "_torn", [at(a - .6, b - 1.0), at(a + .6, b - 1.0), at(a + .6, b + 1.0), at(a - .6, b + 1.0)], 0); PF.solid(NAME + "_ancora", [at(a - 2.3, b + .1), at(a - .6, b + .1), at(a - .6, b + 1.2), at(a - 2.3, b + 1.2)], 0)


def garden():
    ring = lambda *r: Polygon([at(a, b) for a, b in r])
    PF.carpet(ring((-1.2, -5.0), (13.2, -5.0), (13.2, 3.4), (LEN, 3.4), (LEN, -HALF), (-.2, -HALF)), "lloses", .05); PF.carpet(ring((.2, -11.6), (13.2, -11.6), (13.2, -5.0), (.2, -5.0)), "codols", .06)
    for a, b in ((1.7, -HALF - .05), (3.75, -HALF - .05)): bench(a, b)
    PF.solid(NAME + "_bancs", [at(.8, -HALF - .75), at(4.7, -HALF - .75), at(4.7, -HALF), at(.8, -HALF)], 0); winch(9.6, -7.6)
    for i, (a, b, h, l) in enumerate(((12.2, -7.4, 2.6, 1.15), (11.6, -10.6, 1.9, 1.1), (2.6, -6.6, .45, .85), (3.4, -8.6, 1.5, 1.1), (1.3, -7.6, .55, .85), (1.5, -10.2, .9, .95))):   # palmeres i margallons
        p = at(a, b); G = gz(p); tube(p, [(.24 if h > 1 else .16, G - .3), (.2 if h > 1 else .15, G + h)], "tronc", 7); fronds(p, G + h, l, 22); PF.solid(f"{NAME}_palma{i}", [p + V(x, y) * .16 for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))], 0)
    path = [(.2, -5.15), (.2, -11.6), (13.2, -11.6), (13.2, -5.15)]                                                                                       # estaques amb corda
    posts = [at(*(np.array(p) + (np.array(q) - p) * t)) for p, q in zip(path, path[1:]) for t in np.linspace(0, 1, max(2, round(np.hypot(*(np.array(q) - p)) / 2.2)) + 1)[:-1]] + [at(*path[-1])]
    for p in posts: beam((*p, gz(p) - .2), (*p, gz(p) + .85), .1, .1, "estaca")
    for p, q in zip(posts, posts[1:]):
        m = (p + q) / 2; beam((*p, gz(p) + .75), (*m, gz(m) + .52), .03, .03, "corda"); beam((*m, gz(m) + .52), (*q, gz(q) + .75), .03, .03, "corda")


def main():
    sc = trimesh.load(K.GLB); foot = json.load(open(K.JSON)); own = re.compile(r"^Hero_%s_" % NAME)
    for node in [n for n in sc.graph.nodes_geometry if own.match(n)]: sc.graph.transforms.remove_node(node)
    for g in [g for g in sc.geometry if own.match(g)]: sc.geometry.pop(g)
    K.MATS.clear(); K.MATS.update(MATS); PF.MATS.update(MATS); PF.SOLID.clear(); K.buf.clear(); K.buf.update({k: ([], [], []) for k in MATS})
    for f in (house, hedge, pergola, garden): f()
    n = K.add_meshes(sc, NAME, srgb=True); r2 = lambda g: [[round(x, 2), round(y, 2)] for x, y in g.exterior.coords[:-1]]
    foot["footprints"] = [f for f in foot["footprints"] if f["name"] != NAME and not f["name"].startswith(NAME + "_")] + [{"name": k, "polygon": r2(p.buffer(1.0 if k == NAME else .05, join_style=2)), "solid": r2(p)} for k, p in PF.SOLID]
    sc.export(K.GLB); json.dump(foot, open(K.JSON, "w"), indent=1); print(f"Caseta de treure barques: {n} triangles. GLB {os.path.getsize(K.GLB) // 1024} KB")


if __name__ == "__main__":
    main()
