#!/usr/bin/env python3
"""
Tanatori Municipal de Calella (ctra. d'Hortsavinyà): caixa de planxa metàl·lica grisa sobre una planta baixa de maó i vidre, porxo blanc amb
pilars rodons, graons de granit, murs esglaonats i l'olivera de l'aparcament.

Fonts (vegeu README.md): planta del Catastro INSPIRE 1473428DG7017S i ortofoto de l'ICGC; façanes mesurades amb vistes públiques de Google
Maps (2018 i 2025) i la planta (±0,3 m), només com a referència visual.
PROVISIONAL: façana de darrere, finestres de llevant més llunyanes i alçada dels murs (el relleu del joc no té l'esplanada retallada).

Ús (es pot tornar a executar):  python blender/heroes/tanatori.py
"""
import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import Polygon
import llobet_guri as K
import placa_ferrer as PF
from desa import desa
from hospital import write
from llobet_guri import R, V, Wall, beam, prism, quad
from orfeo import tube

NAME = "Heroi_Tanatori"
P = lambda *q: [V(471000 + x, 4607000 + y) for x, y in q]
A, B, C, D = P((292.4, 103.3), (303.5, 97.3), (311.9, 112.3), (301.1, 118.4)); SUD, LLEV, NORD, PON = Wall(A, B), Wall(B, C), Wall(C, D), Wall(D, A)
X, Y_, Z_ = P((317.1, 100.7), (313.1, 114.3), (310.4, 115.6)); CAN = Wall(B, X); F = Wall(X, Y_); U, T_ = P((289.0, 115.8), (302.6, 119.9)); G = Wall(U, A)
G0 = 19.9; z = lambda h: G0 + h; BASE, SOF, TOP = 17.0, 2.5, 7.05
gz = lambda p: float(K.ground((float(p[0]), float(p[1]))))


def tex_metal():                    # planxa plegada: filades de 55 cm amb junts verticals alternats
    im = K.noise_img(512, 256, (120, 128, 138), 3, 6).convert("RGB"); g = ImageDraw.Draw(im); rnd = np.random.default_rng(3)
    for j in range(8):
        y = j * 32; v = int(rnd.integers(-4, 5)); g.rectangle([0, y, 512, y + 30], fill=(120 + v, 128 + v, 138 + v)); g.line([0, y, 512, y], fill=(76, 82, 90), width=2); g.line([0, y + 2, 512, y + 2], fill=(142, 150, 158))
        x = int(rnd.integers(0, 256)); g.line([x, y, x, y + 31], fill=(84, 90, 98), width=2); g.line([x + 256, y, x + 256, y + 31], fill=(84, 90, 98), width=2)
    return im


def tex_brick():
    im = K.noise_img(256, 256, (150, 108, 88), 5, 4).convert("RGB"); g = ImageDraw.Draw(im); rnd = np.random.default_rng(9)
    for r in range(32):
        x = -int(rnd.integers(0, 60))
        while x < 256: v = int(rnd.integers(-16, 16)); g.rectangle([x + 1, r * 8 + 1, x + 61, r * 8 + 6], fill=(186 + v, 100 + v, 74 + v)); x += 64
    return im


def tex_glass(n, bars=False):
    im = Image.new("RGB", (128, 128), (92, 98, 106)); g = ImageDraw.Draw(im)
    for i in range(n): a, b = 5 + i * 123 // n, (i + 1) * 123 // n; g.rectangle([a, 5, b, 122], fill=(54, 64, 74)); g.polygon([(a, 80), (a, 30), (b, 8), (b, 58)], fill=(84, 100, 114))
    if bars: [g.line([0, y, 128, y], fill=(148, 152, 154)) for y in range(66, 82, 3)]
    return im


MATS = {
    "metall": (tex_metal(), 4.4), "mao": (tex_brick(), 1.9), "vidre": (tex_glass(1), None), "vidre_porta": (tex_glass(2, True), None), "blanc": (K.noise_img(256, 256, (232, 230, 224), 4, 5), 4.0), "blanc_brut": (K.noise_img(256, 256, (206, 204, 196), 9, 5), 4.0), "formigo": (K.noise_img(256, 256, (168, 166, 158), 9, 5), 4.0),
    "granit": (K.noise_img(128, 128, (178, 174, 164), 16, 2), 1.5), "alumini": ((150, 156, 164), 0), "fosc": ((64, 70, 78), 0), "terrat": (K.noise_img(256, 256, (140, 120, 94), 14, 4), 4.0), "lletres": ((52, 52, 54), 0), "asfalt": (K.noise_img(256, 256, (168, 160, 146), 7, 5), 4.0),
    "escorca": PF.MATS["escorca"], "fulles": PF.MATS["fulles"],
}


def upper():
    w4 = lambda us, s: [R(u, u + s, z(4.25), z(5.5)) for u in us]
    for w, us in ((SUD, (2.4, 5.4, 8.35, 11.0)), (LLEV, (1.6, 5.4, 9.3, 13.2)), (PON, (3.2, 7.4, 11.6)), (NORD, (4.6, 8.0))):
        ho = w4(us, 1.22); w.wall(R(0, w.L, z(SOF), z(TOP)), "metall", [(o, .1, None) for o in ho]); w.bar(-.03, w.L + .03, z(TOP), z(TOP + .08), .05, "alumini", d0=-.35)
        for o in ho: w.face(o, "vidre", d=-.1, uv01=True); f = o.buffer(.1, join_style=2).difference(o); w.face(f, "alumini", d=.03)
    prism([A, B, C, D], z(TOP - .3), z(TOP - .25), "terrat"); K.emit("fosc", [(*p, z(SOF)) for p in (A, B, C, D)], [(0, 2, 1), (0, 3, 2)], [(0, 0)] * 4)


def ground():
    dp, L = .45, SUD.L                                  # planta baixa enretirada, amb pilars a la vora
    for i in range(4):
        u0 = .15 + i * (L - .5) / 4; u1 = u0 + (L - .5) / 4; m = u1 - .72; SUD.face(R(u0, m, BASE, z(1.68)), "mao", d=-dp); SUD.face(R(u0, m, z(1.68), z(SOF)), "vidre", d=-dp, uv01=True); SUD.face(R(m, u1, z(.0), z(SOF)), "vidre", d=-dp, uv01=True); SUD.face(R(m, u1, BASE, z(.45)), "fosc", d=-dp + .02); SUD.bar(m - .05, m, z(0), z(SOF), -dp + .06, "fosc", d0=-dp)
        tube(V(*SUD.p(u1 + .02, 0, -.2)[:2]), [(.13, z(-.3)), (.13, z(SOF))], "blanc_brut", 14)
    SUD.bar(-.1, L + .1, BASE, z(-.02), .3, "granit", d0=-dp)
    for u in (2.6, 6.2): SUD.bar(u, u + 1.5, BASE, z(.28), .55, "granit", d0=0)                       # jardineres
    # porxo: paret enretirada 3 m, porta de vidre fosc i rètol
    n = -CAN.n; q = lambda u, d: V(*CAN.p(u, 0, 0)[:2]) + n * d; r3 = 3.1; i0 = B + LLEV.t * (r3 / abs(np.dot(LLEV.t, n))); back = Wall(i0, q(CAN.L - .9, r3)); bl = back.L
    s = Wall(B - LLEV.n * .3, i0); s.face(R(.5, s.L, BASE, z(SOF + .1)), "mao"); s.face(R(-.1, .5, BASE, z(SOF)), "vidre", d=.01, uv01=True)
    back.face(R(0, 5.6, z(0), z(2.75)), "vidre_porta", uv01=True); back.face(R(5.6, bl, BASE, z(2.75)), "mao"); [back.bar(u - .03, u + .03, z(0), z(2.4), .05, "fosc") for u in (0.03, 1.5, 2.8, 4.2, 5.57)]; back.bar(2.5, 2.54, z(.8), z(1.8), .12, "alumini", d0=.08); write(back, "TANATORI MUNICIPAL", 6.15, z(1.98), .26, .03)
    quad("granit", (*B, z(0)), (*X, z(0)), (*q(CAN.L - .9, r3), z(0)), (*i0, z(0)))
    CAN.bar(-.1, CAN.L, z(2.85), z(3.72), .15, "blanc", d0=-.2); CAN.bar(.9, CAN.L - .1, z(2.5), z(2.87), -.1, "blanc_brut", d0=-.4); ring = [B, X, Y_, Z_, C]
    prism(ring, z(3.3), z(3.55), "blanc", top="terrat"); K.emit("blanc", [(*p, z(2.75)) for p in ring], [(0, 2, 1), (0, 3, 2), (0, 4, 3)], [(0, 0)] * 5); F.face(R(0, F.L, BASE, z(3.72)), "formigo"); Wall(Y_, Z_).face(R(0, 3.0, BASE, z(3.72)), "formigo")
    for u in (4.35, 8.3): tube(q(u, .25), [(.14, z(-.3)), (.14, z(2.6))], "blanc_brut", 14)
    for i in range(3): CAN.bar(-.3 + i * .1, CAN.L - 1.6 + i * .3, BASE, z(-.02 - i * .15), .25 + i * .34, "granit", d0=-.2)
    p0, p1 = (np.array(CAN.p(CAN.L - k, z(0), .15)) for k in (3.6, .6)); [beam(p0 + V(0, 0, h), p1 + V(0, 0, h), .04, .04, "alumini") for h in (.5, .9)]; [beam(p0 + (p1 - p0) * k, p0 + (p1 - p0) * k + V(0, 0, .9), .04, .04, "alumini") for k in (0, .5, 1)]
    # cos baix de ponent
    G.wall(R(0, G.L, BASE, z(3.75)), "mao", [(R(8.6, 11.4, z(1.7), z(2.6)), .12, None)]); G.face(R(8.6, 11.4, z(1.7), z(2.6)), "vidre", d=-.12, uv01=True); G.bar(-.05, G.L, z(3.75), z(4.0), .1, "blanc", d0=-.3); Wall(T_, U).face(R(0, 14.3, BASE, z(4.0)), "blanc_brut"); prism([U, A, D, T_], z(3.7), z(3.8), "blanc", top="terrat")


def steps(pts, tops, mat, tag):                          # mur de contenció esglaonat
    k = 0
    for i, (p, q) in enumerate(zip(pts, pts[1:])):
        l = np.linalg.norm(q - p); t = (q - p) / l; n = V(-t[1], t[0]) * .15; m = max(1, round(l / 3.2))
        for j in range(m): x, y = p + t * l * j / m, p + t * l * (j + 1) / m; h = max(gz(x), gz(y)) + tops[min(k, len(tops) - 1)]; k += 1; prism([x - n, y - n, y + n, x + n], min(gz(x), gz(y)) - .5, h, mat)
        PF.solid(NAME + f"_{tag}{i}", [p - n, q - n, q + n, p + n], 0)


def around():
    steps(P((317.2, 100.3), (313.4, 90.6), (310.6, 84.6)), (2.6, 2.3, 1.9, 1.5, 1.1), "formigo", "mur"); steps(P((288.6, 115.6), (285.2, 111.6), (279.4, 101.2)), (.9, 1.3, 1.7, 1.5, 1.2, .9), "blanc_brut", "murp")
    PF.carpet(Polygon(P((280.2, 101.6), (285.6, 111), (288.6, 114.6), (291.6, 103), (303.6, 96.2), (316.4, 99.4), (313, 91), (310.4, 85.4), (301, 91), (290.5, 95.2))), "asfalt", .05)
    o = P((311.4, 95.4))[0]; g = gz(o); rnd = np.random.default_rng(6); tube(o, [(1.0, g - .1), (1.0, g + .14), (.8, g + .16)], "granit", 14); top = np.array([*o, g + 1.2]); beam((*o, g), tuple(top), .42, .42, "escorca")
    for i in range(7): t = i * .9; e = np.array([*(o + V(np.cos(t), np.sin(t)) * rnd.uniform(.9, 1.6)), g + rnd.uniform(1.9, 3.2)]); beam(tuple(top - V(0, 0, .15)), tuple(e), .15, .15, "escorca"); PF.ball(tuple(e + V(0, 0, .15)), rnd.uniform(.55, .75), "fulles", .55, seed=i)
    PF.solid(NAME + "_olivera", [o + V(a, b) * .3 for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], 0)


if __name__ == "__main__":
    ring = [U, A, B, X, Y_, Z_, T_]; n = -CAN.n; e = LLEV.t
    body = [B + e * 3.4, X + n * 3.1 - CAN.t * .9, X + n * 3.1, Y_, Z_, C]                 # el porxo queda obert
    desa(NAME, MATS, [("", [A, B, C, D]), ("_llevant", body), ("_ponent", [U, A, D, T_])], (upper, ground, around), Polygon([K.game(*p) for p in ring]).buffer(.8))
