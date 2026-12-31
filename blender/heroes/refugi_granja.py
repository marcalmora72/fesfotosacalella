#!/usr/bin/env python3
"""
Refugi antiaeri de la Granja (carrer del Doctor Vivas): marge de sauló, paret arrebossada amb les dues boques d'arc, reixa i faristol.

Fonts (vegeu README.md):
  * lloc i descripció: fitxa 08035-185 dels Mapes de Patrimoni Cultural (dues boques tancades en un marge);
  * composició i mides: vistes públiques de Google Maps (febrer de 2025), només com a referència (±0,4 m). Cap textura conté píxels de fotografies.
PROVISIONAL: fons del marge, relleu de la roca, vegetació, text del faristol. L'interior no és visitable i no s'ha modelat.
El relleu del joc no té el tall vertical del marge: la roca s'hi afegeix a sobre i s'hi fon uns metres endins.

Ús (es pot tornar a executar):  python blender/heroes/refugi_granja.py
"""
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from shapely.geometry import Polygon
import llobet_guri as K
import placa_ferrer as PF
from llobet_guri import R, V, Wall, beam, quad
from desa import desa
from mas_salvador import tex_cane

NAME = "Heroi_RefugiGranja"
F = Wall(V(471913.9, 4607554.3), V(471930.0, 4607568.3))       # peu del marge, mirant al carrer
U0, UW, U1, DEEP = -13.0, 21.4, 36.6, 15.0                     # roca de U0 a UW, paret de UW a U1, fondària del marge
MOUTHS = ((24.1, 1.7), (30.6, 2.0)); FU0, FU1, FD = 22.0, 32.6, 2.5    # boques (centre, amplada) i reixa
gz = lambda p: float(K.ground((float(p[0]), float(p[1]))))
P = lambda u, d=0.0: V(*F.p(u, 0, d)[:2])                      # d positiu cap al carrer
g = lambda u, d=0.0: gz(P(u, d))
GM = min(g(u, d) for u in (FU0, FU1) for d in (0, FD)); TOPW = max(g(UW), g(U1)) + 2.75


def noise(seed, n=512, pw=1.5):              # soroll suau que es repeteix sense junta
    r = np.random.default_rng(seed); f = np.hypot(np.fft.fftfreq(n)[:, None], np.fft.fftfreq(n)[None]) * n; f[0, 0] = 1
    o = np.fft.ifft2(np.fft.fft2(r.normal(size=(n, n))) / f ** pw * (f > 2)).real; return o / o.std()


def mix(cols, seed, cuts, grain=6):
    n = noise(seed); c = np.array(cols, float); x = (-2.2, *cuts); fine = noise(seed + 1, pw=.7)
    o = np.stack([np.interp(n + fine * .25, x, c[:, k]) for k in range(3)], -1) + fine[..., None] * grain
    return Image.fromarray(np.clip(o, 0, 255).astype(np.uint8)).resize((256, 256), Image.LANCZOS)


def tex_rock():
    im = mix(((158, 130, 98), (182, 156, 120), (204, 182, 148), (222, 206, 178)), 3, (-.7, .2, 1.1), 9); d = ImageDraw.Draw(im); r = np.random.default_rng(4)
    for _ in range(46):
        x, y = r.integers(0, 256, 2)
        for _ in range(5): a, b = x + int(r.integers(-16, 17)), y + int(r.integers(4, 18)); d.line([x, y, a, b], fill=(128, 102, 76), width=1); x, y = a, b
    return im


def tex_board():
    im = Image.new("RGB", (512, 336), (96, 44, 44)); d = ImageDraw.Draw(im); f = lambda s: ImageFont.load_default(s)
    d.rectangle([0, 0, 511, 58], fill=(74, 32, 34)); d.text((22, 12), "Refugi de la Granja", font=f(32), fill=(244, 236, 224))
    for i, l in enumerate(("Calella va decidir obrir tres refugis", "el 2 de novembre de 1936.", "Aquest es va excavar al marge: dues", "boques i unes galeries que porten", "a una cambra circular.")): d.text((22, 76 + i * 34), l, font=f(22), fill=(232, 220, 206))
    d.arc([370, 236, 440, 306], 0, 360, fill=(232, 220, 206), width=4); d.line([60, 300, 220, 300, 372, 276], fill=(232, 220, 206), width=4); d.line([60, 262, 372, 266], fill=(232, 220, 206), width=4)
    return im


MATS = {
    "roca": (tex_rock(), 4.0), "marge": (mix(((124, 110, 72), (146, 128, 88), (102, 106, 62), (170, 148, 108)), 11, (-.5, .5, 1.2)), 4.0),
    "paret": (mix(((158, 144, 120), (184, 172, 150), (200, 191, 173), (222, 216, 204)), 21, (-.5, .5, 1.8)), 4.0), "tunel": (mix(((52, 46, 40), (66, 58, 50)), 31, (.2,)), 3.0), "fosc": ((20, 18, 17), 0),
    "ferro": ((132, 138, 138), 0), "acer": ((86, 54, 44), 0), "plafo": (tex_board(), None), "vorada": (K.noise_img(128, 128, (176, 168, 154), 8, 5), 2.0),
    "sauló": (K.noise_img(256, 256, (196, 164, 120), 9, 5), 4.0), "fulles": PF.MATS["fulles"], "canyes": (tex_cane(), 2.5),
}
MATS["sauló".replace("ó", "o")] = MATS.pop("sauló")


def tri(m, a, b, c, uv): K.emit(m, [tuple(a), tuple(b), tuple(c)], ((0, 1, 2),), uv)


def rock():
    r = np.random.default_rng(7); us = np.linspace(U0, UW, 30); rows = (-.08, .1, .28, .48, .68, .86, 1.0); H = lambda u: 3.7 + .5 * np.sin(u * .55) + .3 * np.sin(u * 1.7 + 1) if u > U0 + 3 else 3.7 * (u - U0) / 3 + .3
    face = []
    for i, u in enumerate(us):
        h = H(u); b = g(u); col = []
        for j, t in enumerate(rows): d = -1.1 * max(t, 0) ** 1.4 + (0 if j == 0 else r.uniform(-.34, .3)) * (.35 if i in (0, len(us) - 1) else 1); w = u + (r.uniform(-.28, .28) if 0 < i < len(us) - 1 else 0); col.append((w, d, b + h * t))
        face.append(col)
    face[-1] = [(UW, -.25 * max(t, 0), g(UW) + (TOPW - g(UW)) * t) for t in rows]
    pt = lambda q: (*P(q[0], q[1]), q[2]); uv = lambda q: (q[0] / 4, q[2] / 4)
    for a, b in zip(face, face[1:]):
        for j in range(len(rows) - 1):
            q = a[j], b[j], b[j + 1], a[j + 1]
            for t in (((0, 1, 2), (0, 2, 3)) if (j + int(a[0][0])) % 2 else ((0, 1, 3), (1, 2, 3))): tri("roca", *[pt(q[k]) for k in t], [uv(q[k]) for k in t])
    crest = [c[-1] for c in face] + [(u, -.3, TOPW) for u in np.linspace(UW, U1, 12)[1:]]; ds = (0, 1.5, 3.5, 6, 9, 12, DEEP); grid = []
    for u, d0, z in crest:                                     # el damunt puja i es fon amb el relleu
        col = [(u, d0, z)]
        for d in ds[1:]: t = d / DEEP; e = g(u, -d) + .05; k = z + 1.5 * min(1, d / 5) + r.uniform(-.2, .2); col.append((u, -d - .3 * (1 - t), e if d == DEEP else max(e, k * (1 - t ** 3) + e * t ** 3)))
        grid.append(col)
    uv2 = lambda q: (q[0] / 4, q[1] / 4)
    for a, b in zip(grid, grid[1:]):
        for j in range(len(ds) - 1): q = a[j], b[j], b[j + 1], a[j + 1]; [tri("marge", *[pt(q[k]) for k in t], [uv2(q[k]) for k in t]) for t in ((0, 1, 2), (0, 2, 3))]
    for side, col in ((0, grid[0]), (1, grid[-1])):            # tancament dels dos caps
        for a, b in zip(col, col[1:]):
            lo = lambda q: (q[0], q[1], g(q[0], q[1]) - .3); q = (a, lo(a), lo(b), b) if side else (b, lo(b), lo(a), a)
            for t in ((0, 1, 2), (0, 2, 3)): tri("paret" if side else "roca", *[pt(q[k]) for k in t], [(q[k][1] / 4, q[k][2] / 4) for k in t])
    for i, (u, d0, z) in enumerate(crest):                     # mates i canyes de dalt
        if i % 2 == 0 and u > U0 + 3: PF.ball((*P(u, -1.5 - r.uniform(0, 1.2)), z + .5), r.uniform(.7, 1.15), "fulles", .7, 40 + i)
        if U0 + 5 < u < 12:
            for _ in range(5): a = P(u + r.uniform(-.6, .6), -.8 - r.uniform(0, .9)); beam((*a, z - .2), (*(a + r.uniform(-.25, .25, 2)), z + r.uniform(1.3, 2.4)), .07, .07, "canyes")
    for i, (u, d, s) in enumerate(((-6, 7, 2.3), (3, 8.5, 2.6), (11, 7, 2.2), (18, 9, 2.6), (25, 6.5, 2.1), (33, 4.5, 2.5), (35, 8, 2.4))): PF.ball((*P(u, -d), max(g(u, -d), g(u) + 4.4) + s * .55), s, "fulles", .75, 80 + i, 2)


def arch(c, w): z0 = g(c) - .5; zs = g(c) + 2.1 - w / 2; return Polygon([(c - w / 2, z0), (c + w / 2, z0)] + [(c + w / 2 * np.cos(a), zs + w / 2 * np.sin(a)) for a in np.linspace(0, np.pi, 15)])


def mouths():
    o = [arch(*m) for m in MOUTHS]; F.wall(R(UW, U1, GM - .9, TOPW), "paret", [(q, 1.8, "tunel") for q in o])
    for q in o: F.face(q, "fosc", d=-1.8)
    F.bar(UW, U1, TOPW - .02, TOPW + .02, 0, "paret", d0=-.32)
    e = lambda q: (*P(U1, q[0]), q[1]); quad("paret", e((0, GM - 1)), e((-.35, GM - 1)), e((-.35, TOPW)), e((0, TOPW)))
    for i, (u, d, s) in enumerate(((23.5, .5, .32), (24.6, .7, .26), (30.1, .6, .34), (31.4, .5, .3), (27, .4, .24), (33.6, .3, .3))): PF.ball((*P(u, d), g(u, d) + s * .4), s, "fulles", .6, 120 + i)


def fence():
    H = 2.2; path = [(FU0, -.3), (FU0, FD), (FU1, FD), (FU1, 0)]
    for (ua, da), (ub, db) in zip(path, path[1:]):
        L = float(np.hypot(ub - ua, db - da)); q = lambda t: (ua + (ub - ua) * t, da + (db - da) * t); n = max(2, round(L / 1.18))
        X = lambda t, z: (*P(*q(t)), g(*q(t)) + z)
        for i in range(n + 1): beam(X(i / n, -.3), X(i / n, H + .04), .06, .06, "ferro")
        for i in range(n):                                     # cada tram segueix el pendent
            for z in (.08, .95, H): beam(X(i / n, z), X((i + 1) / n, z), .045, .04, "ferro")
            for z in np.arange(.26, H, .19): beam(X(i / n, z), X((i + 1) / n, z), .014, .014, "ferro")
            for k in range(1, 9): t = (i + k / 9) / n; beam(X(t, .08), X(t, H), .014, .014, "ferro")


def around():
    PF.carpet(Polygon([P(FU0, 0), P(FU0, 6.5), P(U1 + 3, 6.5), P(U1 + 3, -2), P(U1, -2), P(U1, 0)]), "saulo", .06)
    for c, w in MOUTHS: PF.carpet(Polygon([P(c - w / 2, 0), P(c - w / 2, -1.8), P(c + w / 2, -1.8), P(c + w / 2, 0)]), "saulo", .05)
    c = P(33.6, 5.0); z = gz(c); T, N = F.t, F.n; beam((*c, z - .2), (*c, z + .86), .34, .16, "acer")   # faristol, de cara al carrer
    a = [(c + T * s * .52 + N * k * .32) for s, k in ((-1, 1), (1, 1), (1, -1), (-1, -1))]; h = (z + .84, z + .84, z + 1.14, z + 1.14)
    K.emit("plafo", [(*p, v + .03) for p, v in zip(a, h)], ((0, 1, 2), (0, 2, 3)), [(0, 0), (1, 0), (1, 1), (0, 1)]); K.emit("acer", [(*p, v) for p, v in zip(a, h)], ((0, 2, 1), (0, 3, 2)), [(0, 0)] * 4)
    for i in range(4): j = (i + 1) % 4; quad("acer", (*a[i], h[i]), (*a[j], h[j]), (*a[j], h[j] + .03), (*a[i], h[i] + .03))
    PF.solid(f"{NAME}_faristol", [c + T * x + N * y for x, y in ((-.4, -.2), (.4, -.2), (.4, .2), (-.4, .2))], 0)


if __name__ == "__main__":
    ring = lambda u0, u1, d0, d1: [P(u0, d1), P(u1, d1), P(u1, d0), P(u0, d0)]
    desa(NAME, MATS, [("", ring(U0 + 1, U1, -DEEP + 2, -.05)), ("_reixa", ring(FU0, FU1, -.1, FD))], [rock, mouths, fence, around], around=.6)
