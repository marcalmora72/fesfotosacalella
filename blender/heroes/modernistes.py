#!/usr/bin/env python3
"""
Cal Menuts (c. de Jovara, 156, amb el pavelló del c. d'Anselm Clavé) i la casa del c. de Sant Josep, 16 (Can Pedemonte).
Substitueixen les versions pintades de `patrimoni_heroes.py`.

Fonts (vegeu README.md): plantes del Catastro INSPIRE 1870209 i 1871319 (DG7017S) i composició de les fitxes 96517 i 96340 dels Mapes de
Patrimoni Cultural. Façanes mesurades amb les fotos de les fitxes i l'amplada del Catastro; una vista de Google Maps del c. de Jovara per
al 177-179; tot, només com a referència. PROVISIONAL: alçades (±0,4 m), darreres, ordre exacte dels baixos i finestretes de Can Pedemonte
al c. de Jovara, dibuix dels relleus florals i forja. Sense rètols comercials.

Ús (sempre després de patrimoni_heroes.py):  python blender/heroes/modernistes.py
"""
import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import Polygon, Point
from shapely.ops import unary_union
import llobet_guri as K, facana as FA
from llobet_guri import R, V, Wall, beam, prism
from la_quadra import relief
from desa import desa

O = V(471400, 4606800); P = lambda *q: [O + V(*p) for p in q]
arch = lambda c, h, z0, z1, r: K.seg_arch(c - h, c + h, z0, z1, r)


def tex_roller(c):
    im = Image.new("RGB", (128, 256), c); d = ImageDraw.Draw(im); dk = tuple(int(v * .6) for v in c); lt = tuple(min(255, int(v * 1.15)) for v in c)
    for y in range(0, 256, 8): d.line([0, y, 128, y], fill=dk, width=2); d.line([0, y + 3, 128, y + 3], fill=lt)
    return im


def tex_lattice(c, bg):                             # gelosia de llistons creuats
    im = Image.new("RGB", (128, 256), bg); d = ImageDraw.Draw(im)
    for k in range(-256, 256, 12): d.line([k, 0, k + 256, 256], fill=c, width=5); d.line([k + 256, 0, k, 256], fill=c, width=5)
    return im


def tex_herring(c):                                 # porta de posts en espiga
    im = Image.new("RGB", (128, 320), c); d = ImageDraw.Draw(im); dk = tuple(int(v * .6) for v in c)
    for s in (0, 64):
        for y in range(-60, 330, 14): d.line([s + 6, y + (40 if s else 0), s + 58, y + (0 if s else 40)], fill=dk, width=2)
        d.rectangle([s + 3, 60, s + 61, 312], outline=dk, width=3)
    d.rectangle([8, 6, 120, 52], fill=tuple(int(v * .4) for v in c)); return im


def dots(w, pts, r, d0, d1, m):
    for i, (u, y) in enumerate(pts): relief(w, Point(u, y).buffer(r * (1, .75, .9)[i % 3], quad_segs=2), d0, d1 * (1, .7, .85)[i % 3], m)


def flat_roof(ring, zt, h, m, cap): K.flat(ring, zt, "terrat"); FA.parapet(ring, zt, zt + h, m=m, cap=cap)


# ------------------------------------------------------------------ Cal Menuts
def menuts():
    ring = P((333.6, 110.2), (328.8, 108.1), (331.7, 102.4), (338.7, 88.6), (343.6, 90.9)); pav = P((351.4, 63.2), (356.5, 65.5), (353.6, 71.2), (348.6, 68.7))
    f, s = Wall(ring[0], ring[1]), Wall(pav[0], pav[1]); L = f.L; g = FA.ground_max([f.p(u, 0, 1)[:2] for u in (0, L)]); z = lambda h: g + h; b0 = g - 1.5; gs = FA.ground_max([s.p(u, 0, 1)[:2] for u in (0, s.L)]); y = lambda h: gs + h
    M = FA.base((236, 228, 206), pedra=(206, 192, 164), persiana=(98, 142, 92), porta=(24, 78, 62), ocre=(K.noise_img(256, 256, (224, 178, 124), 8, 6), 4.0), blanc=((236, 230, 212), 0), gris=((196, 194, 190), 0), flor=((168, 146, 116), 0), metall=(tex_roller((156, 138, 112)), None),
                gelosia=(tex_lattice((104, 156, 116), (34, 48, 42)), None), espiga=(tex_herring((24, 82, 64)), None), blau=((142, 162, 174), 0), crema=(K.noise_img(256, 256, (238, 226, 206), 5, 6), 4.0), ferro=((62, 66, 70), 0))

    def window(c):                                  # arc lobulat amb espatlles
        z0 = 4.3; a = np.linspace(0, np.pi, 11)
        return Polygon([(c - .52, z(z0)), (c + .52, z(z0)), (c + .52, z(6.05)), (c + .4, z(6.2)), (c + .4, z(6.32))] + [(c + .34 * np.cos(t), z(6.36 + .36 * np.sin(t))) for t in a] + [(c - .4, z(6.32)), (c - .4, z(6.2)), (c - .52, z(6.05))])

    def street():
        f.wall(R(0, L, b0, z(4.02)), "ocre", [(R(.75, L - .75, z(0), z(2.85)), .22, None)]); m = L / 2
        for a, b in ((.75, m - .02), (m + .02, L - .75)): f.face(R(a, b, z(0), z(2.85)), "metall", d=-.22, uv01=True)
        f.bar(m - .05, m + .05, z(0), z(2.85), -.15, "gris", d0=-.24)
        ws = [window(L * .27), window(L * .73)]; FA.holes(f, R(0, L, z(4.02), z(8.2)), "estuc", [(o, .2, "persiana") for o in ws])
        for o in ws:
            c = o.centroid.x; relief(f, o.buffer(.13).difference(o).intersection(R(0, L, z(4.3), z(9))), 0, .07, "blanc"); relief(f, R(c - .8, c + .8, z(5.75), z(7.05)).difference(o.buffer(.13)), 0, .015, "gris")
            dots(f, [(c + .62 * np.cos(t), z(6.72 + .3 * np.sin(t))) for t in np.linspace(.35, np.pi - .35, 9)], .09, .015, .12, "blanc"); dots(f, [(c, z(7.12)), (c - .12, z(7.05)), (c + .12, z(7.05))], .1, .015, .14, "blanc")
            for q in (-.78, .78): dots(f, [(c + q + a, z(6.02 + b)) for a in (-.12, 0, .12) for b in (-.08, .08)], .075, 0, .09, "blanc")
        n = 6; st = (L - .5) / n; band = R(.12, L - .12, z(7.45), z(7.95))                                        # sis arcs lobulats cecs sobre mènsules
        cut = unary_union([unary_union([R(.25 + st * (i + .5) - .24, .25 + st * (i + .5) + .24, z(7.3), z(7.58)), Point(.25 + st * (i + .5), z(7.62)).buffer(.17), Point(.25 + st * (i + .5) - .14, z(7.56)).buffer(.11), Point(.25 + st * (i + .5) + .14, z(7.56)).buffer(.11)]) for i in range(n)])
        relief(f, band.difference(cut), 0, .16, "gris")
        for i in range(n + 1): u = .25 + st * i; u = min(max(u, .22), L - .22); f.bar(u - .09, u + .09, z(7.22), z(7.45), .13, "blanc"); dots(f, [(u, z(7.18))], .08, 0, .1, "blanc")
        f.bar(0, L, z(7.95), z(8.05), .22, "blanc"); f.bar(.35, L - .35, z(8.05), z(8.5), .1, "estuc", d0=-.25); f.bar(.3, L - .3, z(8.5), z(8.58), .18, "blanc", d0=-.3)
        for a, b in ((0, .38), (L - .38, L)): f.bar(a, b, z(7.0), z(8.75), .2, "gris", d0=-.25); f.bar(a - .02, b + .02, z(8.75), z(8.85), .26, "blanc", d0=-.3); dots(f, [((a + b) / 2, z(8.55)), ((a + b) / 2, z(8.38))], .12, .2, .3, "blanc")
        # balcó panxut
        f.bar(.08, L - .08, z(4.02), z(4.14), .72, "pedra"); f.bar(.02, L - .02, z(4.14), z(4.26), .84, "blanc"); prof = [(0, .74), (.18, .9), (.38, .94), (.62, .8), (.82, .78), (1.0, .9)]
        q = lambda u, k: f.p(u, z(4.26 + prof[k][0]), prof[k][1])
        for u in np.arange(.1, L - .05, .135):
            for k in range(5): beam(q(u, k), q(u, k + 1), .018, .018, "forja")
        for k, t in ((0, .02), (2, .016), (5, .045)): beam(q(.1, k), q(L - .1, k), t, t, "forja")
        for u in (.1, L - .1):
            for d in np.arange(.1, .75, .13): beam(f.p(u, z(4.26), d), f.p(u, z(5.26), d), .016, .016, "forja")
            beam(f.p(u, z(5.26), 0), f.p(u, z(5.26), .9), .04, .04, "forja")
        # relleu de fulles sota el balcó i garlandes
        c = L / 2
        for t in np.linspace(-1.25, 1.25, 11): a = np.array([np.sin(t), .32 * np.cos(t)]); tip = V(c, z(3.62)) + a * 1.05; b = V(-a[1], a[0]) / np.hypot(*a) * .1; relief(f, Polygon([(c, z(3.55)), tuple(tip * .4 + V(c, z(3.55)) * .6 + b), tuple(tip), tuple(tip * .4 + V(c, z(3.55)) * .6 - b)]), 0, .2, "flor")
        dots(f, [(c + x, z(3.5 - .13 * k)) for k in range(5) for x in ((-.16, 0, .16) if k < 3 else (0,))], .11, 0, .17, "flor")
        for s_ in (-1, 1): dots(f, [(c + s_ * (.35 + 2.0 * t), z(3.5 - .16 * np.sin(np.pi * min(1, t * 1.15)) + .12 * t - (.5 * max(0, t - .82) / .18 * 1.1))) for t in np.linspace(0, 1, 22)], .1, 0, .13, "flor")

    def body():
        for i in range(1, 5): x = Wall(ring[i], ring[(i + 1) % 5]); x.face(R(0, x.L, b0, z(8.2)), "mitgera")
        r = Wall(ring[3], ring[4])
        for h in (.4, 4.3): r.face(R(1.0, 2.0, z(h), z(h + 2.2)), "persiana", d=.012, uv01=True); r.face(R(3.2, 4.2, z(h), z(h + 2.2)), "persiana", d=.012, uv01=True)
        K.flat(ring, z(8.05), "terrat"); FA.parapet([*ring[1:], ring[0]], z(8.05), z(8.3), m="mitgera", cap="blanc")

    def pavilion():
        w = s; L2 = w.L; k = L2 / 5.6; c = 2.85 * k; W1, W2 = 1.03 * k, 4.62 * k
        def oval(u):
            a = np.linspace(0, -np.pi, 13); top = [(u + .52, y(2.55)), (u + .42, y(2.85)), (u + .18, y(3.08)), (u, y(3.2)), (u - .18, y(3.08)), (u - .42, y(2.85)), (u - .52, y(2.55))]
            return Polygon(top + [(u + .52 * np.cos(np.pi + t * -1) if False else u - .58 * np.cos(t), y(1.35 + .75 * np.sin(t))) for t in a])
        door = FA.ogee(c, .6, y(.15), y(2.95), .42); ws = [oval(W1), oval(W2)]
        FA.holes(w, R(0, L2, gs - 1.5, y(4.4)), "crema", [(door, .22, "espiga")] + [(o, .18, "gelosia") for o in ws])
        for o in [door] + ws: relief(w, o.buffer(.09).difference(o).intersection(R(0, L2, y(.15), y(5))), 0, .07, "blau")
        dots(w, [(c, y(3.55)), (c - .16, y(3.48)), (c + .16, y(3.48)), (c - .62, y(3.3)), (c + .62, y(3.3))], .1, 0, .11, "blanc")
        for u in (W1, W2): dots(w, [(u, y(3.34)), (u - .15, y(3.26)), (u + .15, y(3.26)), (u - .66, y(2.5)), (u + .66, y(2.5))], .09, 0, .1, "blanc")
        wave = [(u, y(.5 + .07 * np.cos(u * 2 * np.pi / 2.8) + .1 * (abs(u - W1) < 1 or abs(u - W2) < 1) * 0)) for u in np.linspace(0, L2, 40)]
        for a, b in ((0, c - .72), (c + .72, L2)): q = [(u, v) for u, v in wave if a <= u <= b]; relief(w, Polygon(q + [(u, v - .07) for u, v in q[::-1]]), 0, .04, "blau")
        w.bar(0, L2, y(4.25), y(4.32), .1, "blau"); w.bar(0, L2, y(4.4), y(4.55), .18, "blanc", d0=-.25); K.quad("blanc", w.p(0, y(4.55), .18), w.p(0, y(4.4), .18), w.p(0, y(4.4), 0), w.p(0, y(4.55), 0))
        for u in (.12, L2 * .34, L2 * .66, L2 - .12): w.bar(u - .06, u + .06, y(3.75), y(4.4), .1, "blau"); dots(w, [(u, y(3.68))], .09, 0, .12, "blanc")
        for u in (.6, 1.15, L2 / 2 - .3, L2 / 2 + .3, L2 - 1.15, L2 - .6): dots(w, [(u + a, y(4.02 + b)) for a, b in ((-.12, .04), (0, -.04), (.12, .04))], .08, 0, .08, "blanc")
        for o in ws:                                 # reixa bombada
            a, y0, b, y1 = o.bounds
            for u in np.linspace(a + .06, b - .06, 7):
                pr = [(y0 + .12, .02), (y0 + .3, .2), (y0 + .8, .26), (y1 - .7, .12), (y1 - .1, .12)]
                for (h0, d0), (h1, d1) in zip(pr, pr[1:]): beam(w.p(u, h0, d0), w.p(u, h1, d1), .016, .016, "ferro")
            for h, d in ((y0 + .45, .22), (y0 + .9, .24), (y1 - .7, .13), (y1 - .3, .13)): beam(w.p(a, h, d), w.p(b, h, d), .02, .02, "ferro")
        for i in range(1, 4): x = Wall(pav[i], pav[(i + 1) % 4]); x.face(R(0, x.L, gs - 1.5, y(4.55)), "crema")
        r = Wall(pav[2], pav[3]); r.face(R(1.6, 2.7, y(.1), y(2.4)), "espiga", d=.012, uv01=True); r.face(R(3.6, 4.6, y(.9), y(2.3)), "gelosia", d=.012, uv01=True)
        K.flat(pav, y(4.5), "terrat")
        for h, t in ((4.62, .025), (4.95, .02), (5.3, .02), (5.55, .035)): beam(w.p(0, y(h), -.05), w.p(L2, y(h), -.05), t, t, "ferro")
        for u in np.arange(.05, L2, .2):
            beam(w.p(u, y(4.55), -.05), w.p(u, y(5.55), -.05), .016, .016, "ferro")
            for t in np.linspace(0, np.pi, 5)[:-1]: e = t + np.pi / 4; beam(w.p(u + .1 + .08 * np.cos(t), y(5.12 - .12 * np.sin(t)), -.05), w.p(u + .1 + .08 * np.cos(e), y(5.12 - .12 * np.sin(e)), -.05), .014, .014, "ferro")
        for i in (1, 3):
            x = Wall(pav[i], pav[(i + 1) % 4])
            for h in (4.62, 5.55): beam(x.p(0, y(h), -.05), x.p(x.L, y(h), -.05), .025, .025, "ferro")
            for u in np.arange(.1, x.L, .2): beam(x.p(u, y(4.5), -.05), x.p(u, y(5.55), -.05), .016, .016, "ferro")
        q = np.array(w.p(3.3, 0, -4.3)[:2]); sq = lambda r_: [q + r_ * V(a, b) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; prism(sq(.35), y(4.5), y(6.3), "blanc"); prism(sq(.45), y(6.3), y(6.42), "teula_cantell", bottom=True)
    desa("Heroi_CalMenuts", M, [("", ring), ("_pavello", pav)], [street, body, pavilion], around=.3)


# ------------------------------------------------------------------ c. de Sant Josep, 16
def pedemonte():
    A, B, C, D = P((376.4, 141.5), (379.5, 135.6), (394.7, 142.3), (391.0, 149.1)); E, F = P((406.4, 147.5), (402.5, 155.0)); w, k, e, n = Wall(A, B), Wall(B, C), Wall(C, D), Wall(D, A); gl, gb = Wall(C, E), Wall(F, D)
    g = FA.ground_max([w.p(u, 0, 1)[:2] for u in (0, 6)] + [k.p(u, 0, 1)[:2] for u in (0, 8, 16)]); z = lambda h: g + h; b0 = g - 1.5; H = 11.0; S = 1.15; z2, zt = 7.75, 10.15
    M = FA.base((232, 212, 176), pedra=(196, 172, 136), persiana=(150, 150, 142), porta=(92, 54, 40), carreus=(FA.ashlar((230, 210, 174), 512, 512, 14, 5, .9), 5.0), roig=(tex_roller((92, 48, 44)), None), taronja=(K.noise_img(256, 256, (222, 176, 122), 7, 6), 4.0),
                verda=((92, 128, 78), 0), groga=((198, 158, 82), 0), fusta=((104, 80, 62), 0), socol_fosc=((92, 90, 88), 0), vidre=(FA.tex_glass((216, 212, 202)), None), blanc=((222, 216, 204), 0), gespa=((62, 92, 60), 0))

    def bars_door(x, c, h, z0, z1, m, d=.2): o = arch(c, h, z(z0), z(z1), .18); return (o, d, m)

    def west():
        L = w.L; top = R(0, L, b0, z(H)).difference(R(L - S, L + 1, z(z2), z(zt))); a1, a2 = L * .28, L * .66
        ops = [(R(.55, 2.6, z(.55), z(2.75)), .3, "vidre"), (R(3.1, 5.2, z(-.1), z(2.75)), .3, "vidre"), bars_door(w, a1, .5, 4.45, 7.0, "vidre"), bars_door(w, a2, .5, 4.45, 7.0, "vidre"), (R(a1 - .42, a1 + .42, z(8.4), z(9.9)), .2, "vidre"), (R(a2 - .62, a2 + .22, z(8.4), z(9.9)), .2, "vidre")]
        FA.holes(w, top, "carreus", ops); w.bar(0, L - .5, z(3.72), z(3.84), .07, "pedra")
        FA.balcony(w, .3, L - .75, z(4.4), .85, corbels=(.9, 2.4, 3.9, 5.2), scroll=False)
        shutters(w, [(a1, .5, 4.45, 6.85), (a2, .5, 4.45, 6.85)], .22); shutters(w, [(a1, .42, 8.4, 9.9), (a2 - .2, .42, 8.4, 9.9)], .42)
        for c in (a1, a2 - .2): w.bar(c - .5, c + .5, z(8.28), z(8.4), .1, "pedra")
        lintels(w, [(a1, 6.98), (a2, 6.98)]); dentil(w, 0, L)

    def shutters(x, q, open_):
        for c, h, z0, z1 in q:                       # fulles obertes, girades enfora
            for s in (-1, 1): a, b = (c + s * h, .02), (c + s * (h + open_), .3); p = [x.p(a[0], z(z0), a[1]), x.p(b[0], z(z0), b[1]), x.p(b[0], z(z1), b[1]), x.p(a[0], z(z1), a[1])]; K.quad("persiana", *p, uv=[(0, 0), (.5, 0), (.5, 1), (0, 1)]); K.quad("persiana", *p[::-1], uv=[(0, 1), (.5, 1), (.5, 0), (0, 0)])

    def lintels(x, q):
        for c, h in q: x.bar(c - .72, c - .42, z(h - .45), z(h + .12), .035, "pedra"); x.bar(c + .42, c + .72, z(h - .45), z(h + .12), .035, "pedra"); x.bar(c - .42, c + .42, z(h + .02), z(h + .16), .035, "pedra")

    def dentil(x, a, b):
        x.bar(a, b, z(10.62), z(10.72), .12, "pedra")
        for u in np.arange(a + .12, b, .3): x.bar(u - .07, u + .07, z(10.42), z(10.62), .1, "pedra")

    def jovara():
        L = k.L; top = R(0, L, b0, z(H)).difference(R(-1, S, z(z2), z(zt)))
        ops = [(R(1.6, 2.8, z(-.1), z(2.9)), .25, "vidre"), (R(4.2, 5.5, z(-.1), z(2.9)), .25, "vidre"), (R(7.0, 8.1, z(-.1), z(2.9)), .35, "porta"), (R(9.0, 11.7, z(-.1), z(2.75)), .22, "roig"), (R(13.0, 15.5, z(-.1), z(2.75)), .22, "roig"),
               bars_door(k, 7.3, .5, 4.45, 6.95, "vidre"), bars_door(k, 9.7, .5, 4.45, 6.95, "vidre"), bars_door(k, 3.1, .4, 5.0, 6.7, "vidre"), bars_door(k, 13.4, .4, 5.0, 6.7, "vidre"), (R(2.75, 3.45, z(8.3), z(9.9)), .2, "vidre"), bars_door(k, 6.6, .45, 7.9, 10.0, "vidre")]
        ops += [(FA.round_door(c, .27, z(8.8), z(9.65)), .25, "vidre") for c in (9.6, 10.4, 11.2, 12.0)] + [(R(14.2, 14.9, z(8.3), z(9.7)), .2, "vidre")]
        FA.holes(k, top, "carreus", ops); k.bar(.5, L, z(3.72), z(3.84), .07, "pedra"); k.bar(.5, L, b0, z(.7), .03, "socol_fosc") if False else None
        for a, b in ((.5, 1.6), (2.8, 4.2), (5.5, 7.0), (8.1, 9.0), (11.7, 13.0), (15.5, L)): k.bar(a, b, b0, z(.75), .035, "socol_fosc")
        for a, b, m in ((1.6, 2.8, "verda"), (4.2, 5.5, "groga")): k.bar(a, b, z(0), z(.95), -.12, m, d0=-.24); FA.surround(k, R(a, b, z(0), z(2.9)), .1, -.05, m)
        for a, b in ((9.0, 11.7), (13.0, 15.5)): relief(k, R(a - .18, b + .18, z(1.95), z(3.2)).difference(R(a, b, z(0), z(2.75))), 0, .05, "pedra_clara"); k.bar(a - .1, b + .1, z(3.42), z(3.54), .1, "pedra_clara")
        FA.balcony(k, 6.0, 11.0, z(4.4), .8, corbels=(6.5, 7.8, 9.2, 10.5), scroll=False); FA.balcony(k, 5.8, 7.4, z(7.85), .6, corbels=(6.1, 7.1), scroll=False)
        shutters(k, [(7.3, .5, 4.45, 6.8), (9.7, .5, 4.45, 6.8), (3.1, .35, 8.3, 9.9)], .3); lintels(k, [(7.3, 6.93), (9.7, 6.93)]); dentil(k, 0, L); beam(k.p(.95, z(.8), .08), k.p(.95, z(10.4), .08), .09, .09, "socol_fosc"); beam(k.p(12.4, z(4.1), .08), k.p(12.4, z(10.4), .08), .08, .08, "fusta")

    def corner():                                    # carreus arrodonits, tribuna oberta amb columna i balcó octogonal
        a, b = np.array(w.p(w.L - S, 0)[:2]), np.array(k.p(S, 0)[:2]); c = a + b - B
        x1, x2 = Wall(a, c), Wall(c, b); hh = R(0, S, z(z2), z(zt)); x1.face(hh, "pedra_clara"); x2.face(hh, "pedra_clara"); x1.face(R(.2, .95, z(z2), z(9.8)), "vidre", d=.012, uv01=True); K.flat([a, B, b, c], z(z2), "terrat"); K.flat([a, B, b, c], z(zt), "taronja", up=False)
        disc = lambda q, r, n=12, t=0: [q + r * V(np.cos(v + t), np.sin(v + t)) for v in np.linspace(0, 2 * np.pi, n + 1)[:-1]]
        i = B + (c - B) / np.linalg.norm(c - B) * .22
        for j, h in enumerate(np.arange(0, z2 - 1.0, .46)): prism(disc(i, .4 if j % 2 else .34, 12), z(h), z(h + .44), "pedra", bottom=True)
        for r, h0, h1 in ((.5, 6.72, 6.92), (.68, 6.92, 7.12), (.88, 7.12, 7.34), (1.08, 7.34, 7.56), (1.2, 7.56, 7.75)): prism(disc(i, r, 8, np.pi / 8), z(h0), z(h1), "pedra", bottom=True)
        for j in range(9): prism(disc(i, .15, 8, j * .4), z(z2 + .25 + j * .22), z(z2 + .25 + (j + 1) * .22), "pedra_clara")
        prism(disc(i, .24, 8), z(z2), z(z2 + .25), "pedra"); prism(disc(i, .27, 8), z(9.95), z(zt), "pedra", bottom=True)
        o = Polygon([A, B, C, D]); q = disc(i, 1.13, 8, np.pi / 8)
        for p0, p1 in zip(q, q[1:] + q[:1]):
            if o.contains(Point((p0 + p1) / 2)): continue
            for h, t in ((.06, .02), (.35, .014), (.98, .04)): beam((*p0, z(z2 + h)), (*p1, z(z2 + h)), t, t, "forja")
            for t in np.linspace(0, 1, 8): v = p0 + (p1 - p0) * t; beam((*v, z(z2)), (*v, z(z2 + .98)), .015, .015, "forja")
        for q0, q1 in ((np.array(k.p(.25, 0, .1)[:2]), .0),): beam((*(i + (B - c) * .25), z(zt)), (*(i + (B - c) * .62), z(10.95)), .12, .12, "fusta")

    def rest():
        e.face(R(0, e.L, b0, z(H)), "taronja"); n.face(R(0, n.L, b0, z(H)), "mitgera"); dentil(e, 0, e.L)
        for u, h in ((1.8, 8.3), (4.9, 8.3), (1.8, 5.2)): q = arch(u, .42, z(h), z(h + 1.55), .2); e.face(q, "persiana", d=.012, uv01=True); FA.surround(e, q, .1, .04, "pedra")
        ov = .95; o = Polygon([A, B, C, D]).buffer(ov, join_style=2); q = [np.array(p) for p in o.exterior.coords[:-1]]; q = q if o.exterior.is_ccw else q[::-1]; j = int(np.argmin([np.linalg.norm(p - A) for p in q])); a, b, c, d = q[j:] + q[:j]
        ax = (c - b) / np.linalg.norm(c - b); hw = np.linalg.norm(b - a) / 2; r0, r1 = (a + b) / 2 + ax * hw, (c + d) / 2 - ax * hw; ze, zr = z(H - .05), z(H + 1.75); three = lambda p, h: np.array([*p, h])
        from hospital import slope
        for p0, p1, s1, s0 in ((b, c, r1, r0), (d, a, r0, r1)): slope(three(p0, ze), three(p1, ze), three(s1, zr), three(s0, zr))
        for p0, p1, r in ((a, b, r0), (c, d, r1)):
            t = [three(p0, ze), three(p1, ze), three(r, zr)]; l = np.linalg.norm(p1 - p0); K.emit("teulada", t, ((0, 1, 2),), [(0, 0), (l / 3, 0), (l / 6, hw / 2.8)]); K.emit("facana_motllura", [v - (0, 0, .14) for v in t], ((0, 2, 1),), [(0, 0)] * 3); K.quad("teula_cantell", t[0] - (0, 0, .14), t[1] - (0, 0, .14), t[1], t[0])
        for x in (w, k, e):                           # cabirons del ràfec
            for u in np.arange(-.6, x.L + .7, .55): beam(x.p(u, z(H - .17), -.1), x.p(u, z(H - .24), ov - .06), .1, .12, "fusta")
        for s, t in ((r0, r1),): beam(three(s, zr + .08), three(t, zr + .08), .24, .14, "teula_cantell")
        # garatges d'una planta al costat
        L = gl.L; top = R(0, L, b0, z(4.7)); ops = [(R(.7, 3.2, z(-.1), z(3.0)), .3, "roig"), (R(4.6, 10.4, z(-.1), z(3.2)), .3, "roig")]; FA.holes(gl, top, "estuc", ops); gl.bar(0, L, z(3.75), z(3.9), .12, "pedra_clara"); gl.bar(0, L, z(4.7), z(4.8), .06, "pedra_clara", d0=-.3)
        relief(gl, Polygon([(4.4, z(2.7)), (4.4, z(3.25)), (4.9, z(3.6)), (10.1, z(3.6)), (10.6, z(3.25)), (10.6, z(2.7))]).difference(ops[1][0]), 0, .06, "pedra_clara")
        for a_, b_ in ((0, .7), (3.2, 4.6), (10.4, L)): gl.bar(a_, b_, b0, z(.8), .05, "socol_fosc"); gl.bar(a_, b_, z(.8), z(2.6), .04, "pedra_clara")
        for p0, p1 in ((E, F), (F, D)): x = Wall(p0, p1); x.face(R(0, x.L, b0, z(4.7)), "mitgera")
        K.flat([C, E, F, D], z(4.45), "terrat"); FA.parapet([C, E, F, D], z(4.45), z(4.7), m="mitgera", cap="pedra_clara")
    desa("Heroi_CanPedemonte", M, [("", [A, B, C, D]), ("_garatges", [C, E, F, D])], [west, jovara, corner, rest], around=.3)


if __name__ == "__main__": menuts(); pedemonte()
