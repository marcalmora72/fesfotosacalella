#!/usr/bin/env python3
"""
Comissaria de la Policia Local (av. del Parc, 22): caixa de plafons blancs que vola sobre una planta baixa de vidre, finestra correguda de
marc negre que gira la cantonada, torre de formigó i rètol. Substitueix el bloc pintat d'`herois2.py`.

Fonts (vegeu README.md): planta d'OpenStreetMap (amenity=police, via 297844480) i proporcions de quatre fotos de l'usuari (`policia*`,
`comissaria-policia-local-web`), només com a referència. L'escut del rètol no es reprodueix. PROVISIONAL: alçades (±0,4 m, amb les motos i
la porta com a mida), façanes del darrere i de ponent.

Ús (sempre després de herois2.py):  python blender/heroes/policia.py
"""
import numpy as np
from PIL import Image, ImageDraw
import llobet_guri as K, facana as FA
from llobet_guri import R, V, Wall, beam, prism
from minerva import font
from desa import desa
from hospital import write

O = V(471000, 4607000); P = lambda *q: [O + V(*p) for p in q]
S, F, E, D, C, B, A, W = P((716.0, 357.8), (730.9, 370.4), (728.3, 373.4), (729.9, 374.7), (728.6, 376.2), (727.5, 375.3), (717.2, 387.3), (701.9, 374.4))
RING = [S, F, E, D, C, B, A, W]; f, k, n, w = Wall(S, F), Wall(F, A), Wall(A, W), Wall(W, S)
G = FA.ground_max([f.p(u, 0, 1)[:2] for u in (0, 10, f.L)] + [k.p(u, 0, 1.5)[:2] for u in (1, 12, k.L)]); z = lambda h: G + h; B0 = G - 2; TOP, SOF = 8.6, 3.25
T0, T1 = 3.97, float(np.dot(B - F, k.t))                                       # la torre, sobre la façana de la plaça


def tex_glass_wall():                              # vidre fosc amb quadres blaus i blancs a baix
    im = Image.new("RGB", (1024, 256), (38, 50, 58)); d = ImageDraw.Draw(im)
    for x in range(0, 1024, 128): d.polygon([(x, 0), (x + 70, 0), (x + 10, 256), (x, 256)], fill=(54, 70, 78)); d.line([x, 0, x, 256], fill=(24, 28, 32), width=4)
    for i in range(64):
        for j in range(2):
            if (i + j) % 2: d.rectangle([i * 16, 196 + j * 16, i * 16 + 15, 211 + j * 16], fill=(46, 62, 142))
            else: d.rectangle([i * 16, 196 + j * 16, i * 16 + 15, 211 + j * 16], fill=(150, 166, 176))
    d.ellipse([890, 60, 980, 150], fill=(44, 60, 146)); d.text((935, 105), "092", font=font(38), fill=(210, 220, 232), anchor="mm"); return im


def tex_sign():
    im = Image.new("RGB", (384, 256), (238, 240, 242)); d = ImageDraw.Draw(im); d.rectangle([0, 0, 384, 30], fill=(38, 52, 132)); d.rectangle([0, 226, 384, 256], fill=(38, 52, 132))
    d.polygon([(0, 30), (60, 30), (0, 96)], fill=(38, 52, 132)); d.text((206, 104), "Policia", font=font(84), fill=(24, 28, 40), anchor="mm")
    for i in range(24):
        for j in range(3):
            if (i + j) % 2: d.rectangle([i * 16, 170 + j * 16, i * 16 + 15, 185 + j * 16], fill=(24, 28, 40))
    return im


def tex_info():
    im = Image.new("RGB", (128, 288), (62, 160, 172)); d = ImageDraw.Draw(im); d.rectangle([0, 0, 128, 18], fill=(28, 40, 48)); d.rectangle([14, 66, 114, 122], fill=(46, 56, 62)); d.rectangle([24, 86, 84, 114], fill=(150, 158, 160))
    for y in list(range(34, 58, 8)) + list(range(140, 210, 9)) + list(range(224, 262, 8)): d.line([14, y, 60 + (y * 37) % 54, y], fill=(222, 240, 240), width=3)
    return im


def tex_concrete():
    im = K.noise_img(512, 512, (196, 184, 156), 7, 6); d = ImageDraw.Draw(im)
    for x, y in ((90, 90), (90, 410), (420, 90), (420, 410)): d.ellipse([x - 4, y - 4, x + 4, y + 4], fill=(150, 140, 118))
    return im


M = FA.base((236, 238, 238), plafo=((236, 238, 240), 0), junta=((176, 180, 184), 0), formigo=(tex_concrete(), 3.4), junta_f=((150, 134, 104), 0), marc=((58, 64, 70), 0), vidre=(tex_glass_wall(), None), franja=((40, 52, 58), 0), sostre=((206, 206, 200), 0), retol=(tex_sign(), None), info=(tex_info(), None),
            blau=((52, 72, 168), 0), barana=((120, 140, 150), 0), interior=((52, 60, 64), 0), porta_v=(FA.tex_glass((92, 98, 102)), None))


def panels(x, u0, u1, z0, z1, skip=(), rows=.9, cols=2.45):                    # juntes de la xapa: línies primes de relleu
    r = max(1, round((z1 - z0) / rows)); c = max(1, round((u1 - u0) / cols))
    for i in range(1, r):
        h = z0 + (z1 - z0) * i / r
        if not any(a < h < b for a, b in skip): x.bar(u0, u1, z(h) - .011, z(h) + .011, .006, "junta")
    for i in range(0, c + 1):
        u = u0 + (u1 - u0) * i / c; lo = z0
        for a, b in list(skip) + [(z1, z1)]: x.bar(max(u - .011, u0), min(u + .011, u1), z(lo), z(min(a, z1)), .006, "junta"); lo = b


def box():
    L = f.L; b0, b1 = 4.95, 5.85                                                # finestra correguda de cantonada
    band = R(.5, L, z(b0), z(b1)); f.wall(R(0, L, z(SOF), z(TOP)), "plafo", [(band, .35, "franja")]); side = R(0, 3.35, z(b0), z(b1)); k.wall(R(0, T0, z(SOF), z(TOP)), "plafo", [(side, .35, "franja")])
    for x, a, b, e in ((f, .5, L, (True, False)), (k, 0, 3.35, (False, True))):
        x.bar(a, b + (.45 if e[0] else 0), z(b0) - .14, z(b0), .45, "marc", d0=-.34); x.bar(a, b + (.45 if e[0] else 0), z(b1), z(b1) + .14, .45, "marc", d0=-.34)
        if e[0]: x.bar(a - .12, a, z(b0) - .14, z(b1) + .14, .45, "marc", d0=-.34)
        if e[1]: x.bar(b, b + .12, z(b0) - .14, z(b1) + .14, .45, "marc", d0=-.34)
    for u in np.arange(1.9, L, 1.4): f.bar(u - .03, u + .03, z(b0), z(b1), -.28, "marc", d0=-.35)
    panels(f, 0, L, SOF, TOP, [(b0 - .14, b1 + .14)]); panels(k, 0, T0, SOF, TOP, [(b0 - .14, b1 + .14)], cols=1.95)
    for x, a, b in ((f, 0, L), (k, 0, T0)): x.bar(a, b, z(TOP), z(TOP) + .09, .03, "junta", d0=-.25); x.bar(a, b, z(SOF), z(SOF) + .1, .02, "junta")
    # planta baixa enretirada
    r = 1.5; i0 = np.array(f.p(0, 0, -r)[:2]); t = f.t; ic = F - f.n * r - k.n * r; it = np.array(k.p(T0, 0, -r)[:2]); g1, g2 = Wall(i0, ic), Wall(ic, it)
    g1.face(R(0, g1.L, z(.0), z(SOF)), "vidre", uv01=True); g2.face(R(0, .5, z(0), z(SOF)), "vidre"); g2.face(R(.5, g2.L, z(0), z(SOF)), "porta_v", uv01=True)
    K.flat([i0, S, F, k.p(T0, 0)[:2], it, ic], z(SOF), "sostre", up=False); K.flat([i0, S, F, np.array(k.p(T0, 0)[:2]), it, ic], z(.02), "formigo")
    x = Wall(S, i0); x.face(R(0, r, B0, z(SOF)), "formigo"); y = Wall(i0, S); y.face(R(0, r, B0, z(SOF)), "formigo")
    f.bar(0, L - 1.2, B0, z(1.05), 0, "formigo", d0=-.22); f.bar(0, L - 1.2, z(1.05), z(1.09), .02, "junta_f", d0=-.24)
    q = [f.p(0, 0, -.22), f.p(L - 1.2, 0, -.22)]; inner = Wall(q[1][:2], q[0][:2]); inner.face(R(0, inner.L, z(0), z(1.05)), "formigo"); f.face(R(L - 1.2, L, B0, z(.02)), "formigo"); k.face(R(0, T0, B0, z(.02)), "formigo")
    for u in np.arange(.1, L - 1.2, 1.2): beam(f.p(u, z(1.05), -.11), f.p(u, z(1.75), -.11), .03, .03, "barana")
    beam(f.p(0, z(1.75), -.11), f.p(L - 1.2, z(1.75), -.11), .04, .04, "barana")
    write(f, "Policia Local", 5.6, z(1.24), .42, -.09, "blau")
    for a in range(0, 16):
        for b in range(2):
            if (a + b) % 2: f.face(R(L - 9.4 + a * .2, L - 9.2 + a * .2, z(1.2 + b * .2), z(1.4 + b * .2)), "blau", d=-.09)


def tower():
    h = 9.75; q = [E, D, C, B]
    for a, b in zip(q, q[1:]): x = Wall(a, b); x.face(R(0, x.L, B0, z(h)), "formigo"); [x.bar(0, x.L, z(y) - .02, z(y) + .02, .006, "junta_f") for y in (3.25, 6.4, 8.9)]
    x = Wall(B, E); x.face(R(0, x.L, z(TOP - .6), z(h)), "formigo"); inside = [np.array(k.p(T0, 0, -1.9)[:2]), np.array(k.p(T1, 0, -1.9)[:2])]
    for a, b in ((inside[0], E), (B, k.p(T1, 0)[:2]), (inside[1], inside[0])): x = Wall(a, b); x.face(R(0, x.L, B0 if a is not inside[1] else z(TOP - .6), z(h)), "formigo")
    K.flat([E, D, C, B, np.array(k.p(T1, 0)[:2]), inside[1], inside[0]], z(h), "formigo"); x = Wall(D, C)
    for a, b in ((E, D), (D, C), (C, B)): y = Wall(a, b); y.bar(0, y.L, z(h), z(h) + .07, .04, "junta", d0=-.15)
    y = Wall(E, D); y.face(R(.5, 1.6, z(.08), z(2.5)), "info", d=.09, uv01=True); y.bar(.48, 1.62, z(.05), z(2.53), .08, "marc")
    o = np.array(x.p(x.L * .8, 0)[:2]); s0 = Wall(o, o + x.n * 1.75)               # rètol en bandera, de dues cares
    for s in (s0, Wall(s0.p(1.75, 0)[:2], o)): s.face(R(.12, 1.72, z(4.9), z(6.0)), "retol", d=.07, uv01=True)
    s0.bar(.1, 1.74, z(4.88), z(4.9), .07, "blau", d0=-.07); s0.bar(.1, 1.74, z(6.0), z(6.02), .07, "blau", d0=-.07)
    s0.bar(1.72, 1.74, z(4.88), z(6.02), .07, "blau", d0=-.07); [beam(s0.p(0, z(y)), s0.p(.12, z(y)), .06, .06, "marc") for y in (5.1, 5.8)]


def rest():
    L = k.L; g = R(T1, T1 + 6.2, z(-.05), z(3.05)); k.wall(R(T1, L, B0, z(TOP - .5)), "plafo", [(g, .3, None)]); k.face(g, "vidre", d=-.3, uv01=True)
    for u in np.arange(T1 + 1.55, T1 + 6, 1.55): k.bar(u - .03, u + .03, z(0), z(3.05), -.24, "marc", d0=-.3)
    for i, h in enumerate(np.arange(3.05, TOP - .5, .72)): k.bar(T1, L, z(h) - .011, z(h) + .011, .006, "junta")
    for h in (.8, 1.55, 2.3): k.bar(T1 + 6.2, L, z(h) - .011, z(h) + .011, .006, "junta")
    for u in np.arange(T1 + 2.4, L, 2.4): k.bar(u - .011, u + .011, z(3.05 if u < T1 + 6.2 else 0), z(TOP - .5), .006, "junta")
    k.bar(T1, L, z(TOP - .5), z(TOP - .42), .03, "junta", d0=-.25)
    for x in (n, w): x.face(R(0, x.L, B0, z(TOP - .5)), "plafo"); panels(x, 0, x.L, 0, TOP - .5, cols=2.9)
    w.face(R(w.L - 8, w.L, z(TOP - .5), z(TOP)), "plafo"); m = np.array(w.p(w.L - 8, 0)[:2]); e = np.array(k.p(T0, 0)[:2]); x = Wall(e, m); x.face(R(0, x.L, z(TOP - .55), z(TOP)), "plafo")
    K.flat([S, F, e, m], z(TOP - .02), "terrat"); K.flat([m, e, np.array(k.p(T1, 0)[:2]), A, W], z(TOP - .55), "terrat")
    for u, v in ((-6, 6), (-3.2, 9)): p = np.array(k.p(9 + v, 0, u - 2)[:2]); prism([p + V(a, b) for a, b in ((-.8, -.6), (.8, -.6), (.8, .6), (-.8, .6))], z(TOP - .55), z(TOP + .5), "marc")


if __name__ == "__main__": desa("Heroi_Policia", M, [("", RING)], [box, tower, rest], around=.6)
