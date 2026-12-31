#!/usr/bin/env python3
"""
Caserna de la Guàrdia Civil (c. de Sant Jaume): bloc de maó fosc amb franges verticals de finestres i sòcol clar, cos d'entrada baix amb
porxo i remat esglaonat, i tanca de maó amb reixa verda.

Fonts (vegeu README.md): planta del Catastro INSPIRE 2378002DG7027N; coberta i patis de l'ortofoto; façanes mesurades amb vistes públiques de
Google Maps (febrer de 2025) i la planta (±0,3 m), només com a referència visual. L'emblema és un dibuix propi simplificat.
PROVISIONAL: façana de garbí, nombre de finestres de la façana de mar, pati i tanca del darrere.

Ús (es pot tornar a executar):  python blender/heroes/guardia_civil.py
"""
import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import Polygon
import llobet_guri as K
import placa_ferrer as PF
from desa import desa
from llobet_guri import R, V, Wall, beam, prism
from orfeo import tube

NAME = "Heroi_GuardiaCivil"
P = lambda *q: [V(472000 + x, 4607000 + y) for x, y in q]
W, S, E, N = P((245.1, 696.4), (254.4, 681.7), (277.0, 696.1), (267.6, 710.8)); a, b, c, d = P((246.9, 706.3), (237.3, 700.1), (241.3, 693.9), (250.9, 700.1))
FRONT, GARBI, MAR, LLEVANT = Wall(N, W), Wall(W, S), Wall(S, E), Wall(E, N); PORXO, PO, PL = Wall(a, b), Wall(b, c), Wall(d, a)
G0 = 13.95; z = lambda h: G0 + h; BASE, TOP, LOW = 11.6, 12.3, 3.75
gz = lambda p: float(K.ground((float(p[0]), float(p[1]))))
FLOORS = (9.72, 6.9, 4.05, 1.1)


def tex_brick(c, j):
    im = K.noise_img(256, 256, j, 5, 4).convert("RGB"); g = ImageDraw.Draw(im); rnd = np.random.default_rng(7)
    for r in range(16):
        for k in range(-1, 9): v = int(rnd.integers(-12, 13)); x = k * 32 + (r % 2) * 16; g.rectangle([x + 1, r * 16 + 2, x + 30, r * 16 + 14], fill=tuple(t + v for t in c))
    return im


def tex_window(n, shut):
    im = Image.new("RGB", (64 * n, 72), (52, 46, 44)); g = ImageDraw.Draw(im)
    for i in range(n):
        x = i * 64; g.rectangle([x + 4, 4, x + 60, 68], fill=(74, 86, 96)); h = int(72 * shut[i])
        if h > 4:
            g.rectangle([x + 4, 4, x + 60, h], fill=(206, 200, 188))
            for y in range(8, h, 6): g.line([x + 4, y, x + 60, y], fill=(178, 172, 160))
        if h < 60: g.line([x + 32, max(4, h), x + 32, 68], fill=(52, 46, 44), width=3)
    return im


def tex_mesh():                       # reixa electrosoldada: es veu el jardí de darrere, en verd fosc
    im = Image.new("RGB", (64, 64), (104, 128, 92)); g = ImageDraw.Draw(im)
    for i in range(0, 64, 8): g.line([i, 0, i, 64], fill=(36, 84, 58)); g.line([0, i, 64, i], fill=(56, 98, 72))
    return im


MATS = {
    "mao": (tex_brick((112, 76, 66), (142, 124, 112)), 1.0), "mao_tanca": (tex_brick((128, 82, 68), (150, 130, 116)), 1.0), "franja": (K.noise_img(128, 128, (196, 180, 160), 6, 4), 3.0), "marbre": (K.noise_img(256, 256, (222, 218, 208), 5, 5), 3.0),
    "f1": (tex_window(1, (.45,)), None), "f1b": (tex_window(1, (.95,)), None), "f1c": (tex_window(1, (0,)), None), "f2": (tex_window(2, (.45, .95)), None), "f2b": (tex_window(2, (.95, .2)), None),
    "terrat": (K.noise_img(256, 256, (178, 104, 84), 8, 5), 4.0), "remat": ((206, 194, 178), 0), "teula": ((172, 84, 62), 0), "verd": ((34, 92, 62), 0), "ferro": ((40, 40, 42), 0), "blanc": ((232, 232, 228), 0), "fosc": ((44, 40, 38), 0), "emblema": ((62, 56, 48), 0),
    "gespa": (K.noise_img(128, 128, (112, 138, 70), 12, 3), 2.0), "asfalt": (K.noise_img(256, 256, (150, 142, 128), 7, 5), 4.0), "lloses": (K.noise_img(128, 128, (190, 178, 160), 6, 4), 3.0), "escorca": PF.MATS["escorca"], "fulles": PF.MATS["fulles"], "iuca": ((104, 132, 72), 0),
}


def facade(w, strips, rows, plinth=None):
    holes, k = [], 0
    for u0, u1, wide in strips:
        for h in rows:
            m = 0 if wide else .1; o = R(u0 + m, u1 - m, z(h), z(h + 1.28)); holes.append(o); names = ("f2", "f2b") if wide else ("f1", "f1c", "f1b"); w.face(o, names[(k * 7 + int(h)) % len(names)], d=-.16, uv01=True); w.bar(u0, u1, z(h) - .08, z(h), .06, "remat"); k += 1
    lo = BASE if plinth is None else z(plinth); st = [R(u0, u1, lo, z(TOP - .25)) for u0, u1, _ in strips]; full = R(0, w.L, lo, z(TOP))
    w.wall(full, "mao", [(o, .06, None) for o in st])
    for s in st: w.wall(s, "franja", [(o, .1, None) for o in holes if s.intersects(o)], d=-.06)
    if plinth is not None: w.face(R(0, w.L, BASE, lo), "marbre", d=.04); w.bar(0, w.L, lo - .06, lo, .05, "remat")


def block():
    L = FRONT.L; st = [(1.75, 3.1, 0), (4.55, 5.85, 0), (7.1, 10.2, 1), (11.35, 12.65, 0), (14.2, 15.5, 0), (16.45, 19.55, 1), (20.95, 22.3, 0), (23.75, 25.0, 0)]
    facade(FRONT, st, FLOORS); facade(MAR, [(1.7, 3.0, 0), (4.6, 5.9, 0), (7.2, 10.2, 1), (11.5, 12.8, 0), (14.0, 15.3, 0), (16.6, 19.6, 1), (20.9, 22.2, 0), (23.7, 25.0, 0)], FLOORS[:3], 2.75)
    ends = [(4.5, 5.75, 0), (11.7, 12.95, 0)]; facade(LLEVANT, ends, FLOORS[:3], 2.75); facade(GARBI, ends, FLOORS[:3], 2.75)
    for u in (4.35, 11.55):                        # gelosies del sòcol
        for i in range(8):
            for j in range(4): LLEVANT.face(R(u + i * .19, u + i * .19 + .12, z(.6 + j * .22), z(.73 + j * .22)), "fosc", d=.05)
    ring = [W, S, E, N]; prism(ring, z(TOP - .5), z(TOP - .45), "terrat"); t = (E - S) / np.linalg.norm(E - S); n = (N - E) / np.linalg.norm(N - E)
    for w in (FRONT, GARBI, MAR, LLEVANT): w.bar(-.06, w.L + .06, z(TOP), z(TOP + .1), .08, "remat", d0=-.3)
    for u in (9.4, 17.6): o = S + t * u + n * 7.2; prism([o, o + t * 2.9, o + t * 2.9 + n * 2.9, o + n * 2.9], z(TOP - .5), z(TOP + .35), "terrat", top="fosc")           # celoberts
    m = S + t * 15 + n * 12; beam((*m, z(TOP - .5)), (*m, z(TOP + 2.6)), .06, .06, "ferro"); [beam((*(m - t * .5), z(TOP + h)), (*(m + t * .5), z(TOP + h)), .03, .03, "ferro") for h in (2.0, 2.3, 2.6)]


def entrance():                                    # cos d'entrada: porxo entre u 2,65 i 9,2, remat esglaonat amb l'emblema
    L = PORXO.L; u0, u1, dp = 2.65, 9.2, 1.9; win = [R(.35, 1.05, z(1.1), z(2.35)), R(1.45, 2.2, z(1.1), z(2.35)), R(9.55, 10.3, z(1.1), z(2.35))]; door = R(u0, u1, z(.42), z(2.7))
    top = Polygon([(0, BASE), (L, BASE), (L, z(LOW)), (6.1, z(LOW)), (6.1, z(LOW + .2)), (5.75, z(LOW + .2)), (5.75, z(LOW + .42)), (4.65, z(LOW + .42)), (4.65, z(LOW + .2)), (4.3, z(LOW + .2)), (4.3, z(LOW)), (0, z(LOW))])
    PORXO.wall(top, "marbre", [(o, .12, None) for o in win] + [(door, .3, None)]); [PORXO.face(o, "f1c", d=-.12, uv01=True) for o in win]; PORXO.bar(0, L, z(2.95), z(3.02), .04, "remat"); PORXO.bar(0, 4.3, z(LOW), z(LOW + .08), .05, "remat", d0=-.3); PORXO.bar(6.1, L, z(LOW), z(LOW + .08), .05, "remat", d0=-.3)
    PORXO.face(R(u0, u1, z(.42), z(2.7)), "franja", d=-dp); PORXO.face(R(4.15, 5.75, z(.42), z(2.55)), "fosc", d=-dp + .02); [PORXO.bar(u, u + .04, z(.45), z(2.5), -dp + .08, "ferro", d0=-dp + .02) for u in np.arange(4.2, 5.75, .19)]
    p = PORXO.p; K.quad("lloses", p(u0, z(.42), -dp), p(u0, z(.42), -.3), p(u1, z(.42), -.3), p(u1, z(.42), -dp)); K.quad("lloses", p(u0, z(.42), -.3), p(u1, z(.42), -.3), p(u1, z(.42), -dp), p(u0, z(.42), -dp))
    for q0, q1 in ((-dp, -.3), (-.3, -dp)): K.quad("marbre", p(u0, z(2.7), q0), p(u1, z(2.7), q0), p(u1, z(2.7), q1), p(u0, z(2.7), q1))
    for u in (u0, u1): [K.quad("marbre", p(u, z(.42), i), p(u, z(.42), j), p(u, z(2.7), j), p(u, z(2.7), i)) for i, j in ((-dp, -.3), (-.3, -dp))]
    tube(V(*p(6.45, 0, -.25)[:2]), [(.2, z(.2)), (.2, z(2.7))], "marbre", 14)
    for i, h in enumerate((.14, .28, .42)): PORXO.bar(4.0, 7.6, z(-.2), z(h), .9 - i * .3, "lloses", d0=-.3)
    for s in (-1, 1): beam(PORXO.p(5.2 - s * .42, z(3.05), .08), PORXO.p(5.2 + s * .42, z(4.15), .08), .09, .05, "emblema")     # emblema simplificat
    PORXO.bar(5.02, 5.38, z(4.12), z(4.32), .1, "emblema"); PO.wall(R(0, PO.L, BASE, z(LOW)), "marbre", [(R(2.6, 3.6, z(1.1), z(2.3)), .12, None)]); PO.face(R(2.6, 3.6, z(1.1), z(2.3)), "f1", d=-.12, uv01=True); PL.wall(R(0, PL.L, BASE, z(LOW)), "marbre", [(R(2.4, 3.4, z(1.1), z(2.3)), .12, None)]); PL.face(R(2.4, 3.4, z(1.1), z(2.3)), "f1b", d=-.12, uv01=True)
    prism([a, b, c, d], z(LOW - .25), z(LOW - .2), "terrat"); [w.bar(0, w.L, z(LOW), z(LOW + .08), .05, "remat", d0=-.3) for w in (PO, PL)]
    # pal de la bandera, iuques i arbust
    m = V(*p(2.9, 0, 4.6)[:2]); g = gz(m); prism([m + V(x, y) * .45 for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))], g - .2, g + .55, "mao_tanca", top="gespa"); beam((*m, g), (*m, g + 6.6), .08, .08, "blanc")
    for u, q, s in ((.6, 2.2, 1.5), (8.2, 2.6, .9), (9.4, 3.4, 1.1)):
        o = V(*p(u, 0, q)[:2]); g = gz(o); beam((*o, g - .1), (*o, g + s * .6), .14, .14, "escorca"); rnd = np.random.default_rng(int(u * 10))
        for i in range(26): t, e = i * 2.4, rnd.uniform(-.1, 1.2); x = V(np.cos(t) * np.cos(e), np.sin(t) * np.cos(e)); r = s * .62; o1 = np.array([*(o + x * r), g + s * .6 + r * np.sin(e)]); n = np.array([-np.sin(t), np.cos(t), 0]) * .05; o0 = np.array([*o, g + s * .6]); K.emit("iuca", [o0 - n, o0 + n, o1], [(0, 1, 2), (0, 2, 1)], [(0, 0), (1, 0), (.5, 1)])
    o = V(*p(7.9, 0, 1.6)[:2]); PF.ball((*o, gz(o) + 1.9), 1.15, "fulles", 1.1, seed=5); beam((*o, gz(o)), (*o, gz(o) + 1.2), .12, .12, "escorca")


def fence(pts, tag, gate=None):
    for i, (p, q) in enumerate(zip(pts, pts[1:])):
        l = np.linalg.norm(q - p); t = (q - p) / l; n = V(-t[1], t[0]); m = max(1, round(l / 3.1)); y = lambda x: gz(p + t * x)
        if gate == i:
            for k in range(2):
                x0, x1 = l * k / 2 + .1, l * (k + 1) / 2 - .06; f = lambda x, h: (*(p + t * x), y(x) + h)
                for h in (.12, .8, 1.25): beam(f(x0, h), f(x1, h), .05, .05, "ferro")
                for x in np.arange(x0, x1 + .01, (x1 - x0) / 5): beam(f(x, .12), f(x, 1.25), .04, .04, "ferro")
                beam(f(x0, 1.25), f(x1, .12), .03, .03, "ferro")
            PF.solid(NAME + f"_{tag}{i}", [p, q, q + n * .1, p + n * .1], 0); continue
        for k in range(m):
            x0, x1 = l * k / m, l * (k + 1) / m; h = max(y(x0), y(x1)) + .62; r = [p + t * x0 - n * .12, p + t * x1 - n * .12, p + t * x1 + n * .12, p + t * x0 + n * .12]; prism(r, min(y(x0), y(x1)) - .5, h, "mao_tanca", top="teula")
            g = Wall(p + t * x0, p + t * x1)
            for hh in (.2, .75, 1.3): g.bar(.1, l / m - .1, h + hh - .02, h + hh + .02, .02, "verd", d0=-.02)
            for x in np.arange(.12, l / m, .16): beam(g.p(x, h, 0), g.p(x, h + 1.35, 0), .014, .014, "verd")
        for k in range(m + 1): x = l * k / m; o = p + t * x; prism([o + t * i_ * .2 + n * j * .2 for i_, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))], y(x) - .5, y(x) + .95, "mao_tanca", top="teula"); beam((*o, y(x) + .9), (*o, y(x) + 2.05), .06, .06, "verd")
        PF.solid(NAME + f"_{tag}{i}", [p - n * .1, q - n * .1, q + n * .1, p + n * .1], 0)


def around():
    fence(P((227.4, 707.4), (231.4, 711.0), (236.0, 714.0), (250.5, 716.2), (259.5, 713.6), (265.5, 711.6)), "tanca", gate=1); PF.carpet(Polygon(P((229, 706.5), (231.6, 710.8), (236, 713.8), (250.5, 716), (259.5, 713.4), (264.8, 711), (250.9, 702.2), (246.9, 706.6), (237.2, 700.4), (235, 700))), "asfalt", .05)
    PF.carpet(Polygon(P((237.0, 712.8), (249.8, 715.0), (250.8, 712.6), (246.6, 709.2), (240.2, 706.0))).difference(Polygon(P((238, 712), (242, 713), (241, 703), (238, 702)))), "gespa", .09)
    for x, y, s in ((244.6, 712.6, 1), (249.4, 713.6, 2)):                # moreres podades
        o = P((x, y))[0]; g = gz(o); beam((*o, g - .2), (*o, g + 1.7), .34, .34, "escorca"); rnd = np.random.default_rng(s)
        for i in range(7): t = i * .9 + s; e = np.array([*(o + V(np.cos(t), np.sin(t)) * rnd.uniform(.8, 1.3)), g + 1.7 + rnd.uniform(.7, 1.3)]); beam((*o, g + 1.6), tuple(e), .13, .13, "escorca"); PF.ball(tuple(e), .17, "escorca", seed=i)


if __name__ == "__main__":
    rec = Polygon([K.game(*p) for p in (W, S, E, N, a, b, *P((248.4, 676.4), (276.9, 695.1), (245.8, 680.4)))]).convex_hull.buffer(2.6)
    desa(NAME, MATS, [("", [W, S, E, N]), ("_entrada", [a, b, c, d])], (block, entrance, around), rec)
