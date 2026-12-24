#!/usr/bin/env python3
"""
Teatre de l'Orfeó Calellenc (C. de l'Església, 249-251) amb la forma real: façana amb frontó baix entre dos cossos
de cantó, pòrtic de quatre columnes jòniques amb reixes de ballesta, balcó corbat de balustres sobre mènsules,
finestres cegues d'arc de ferradura, façana del carrer lateral amb pilastres, i sala i caixa d'escena al darrere.

Fonts (vegeu README.md):
  * planta: Catastro INSPIRE, 2174516DG7027S (EPSG:25831), any 1920;
  * alçades sobre el carrer: LiDAR 1 m de l'ICGC 2021-2023 (cossos de cantó 10,4 m, clau del frontó 11,8 m, sala
    9,4-10,8 m, caixa d'escena 11,5-13,3 m); cobertes de fibrociment: ortofoto de l'ICGC 2025;
  * façanes: fitxa 96397 de patrimonicultural.diba.cat, les seves fotos i una foto de l'usuari (només com a referència
    visual: les obertures s'hi han mesurat per perspectiva, ±0,3 m; cap textura conté píxels de fotografies).
PROVISIONAL (no surt sencer a cap foto): tram final del carrer lateral (la caixa d'escena), mitgera i darrere; la lletra
del rètol és una d'aproximada. No s'hi han posat cables, cartells ni la pancarta d'obres.

Ús (es pot tornar a executar):  python blender/heroes/orfeo.py
"""
import json, math, os, re
import numpy as np, trimesh
from PIL import Image, ImageDraw, ImageFont
from shapely.geometry import Point, Polygon
from shapely.ops import unary_union
import llobet_guri as K
from llobet_guri import R, V, Wall, beam, ground, quad, seg_arch

NAME = "Heroi_Orfeo"                  # el nom es conserva: el fan servir el color progressiu i les col·lisions
A, B = V(472135.30, 4607188.75), V(472145.61, 4607193.31)         # façana, de ponent a la cantonada
C, D = V(472136.31, 4607213.42), V(472125.63, 4607209.83)         # darrere
Z0 = min(ground(p) for p in (A, (A + B) / 2, B))                  # cota del carrer
BASE = Z0 - .6
L, S = float(np.linalg.norm(B - A)), float(np.linalg.norm(C - B)); M = L / 2
BAND, ENDS, TOP, KEY = 5.0, 2.4, 10.4, 11.8                       # canvi de color, cossos de cantó, coronament i clau
HALL, HRIDGE, STAGE, SRIDGE, CUT = 9.4, 10.8, 11.5, 13.3, 17.1    # sala i caixa d'escena (la caixa comença a CUT)
COLS = (M - 2.35, M - .93, M + .93, M + 2.35)                     # eixos de les columnes

SALMON, CREAM, GREY = (220, 164, 146), (236, 214, 176), (146, 148, 138)
STONE, STONE_D, WOOD = (196, 178, 150), (150, 136, 116), (84, 50, 36)


def tex_bay(w, leaves):
    """Un tram del pòrtic (4 m d'alçada): fris de fusta estriada, finestra alta i reixa de ballesta davant la porta."""
    s = 128; W, H = int(w * s), 4 * s; im = Image.new("RGB", (W, H), WOOD); d = ImageDraw.Draw(im)
    y = lambda z: int(H - z * s)
    for x in range(0, W, 7): d.line([x, y(4), x, y(3.6)], fill=(58, 34, 26), width=2)
    d.rectangle([0, y(3.6), W, y(3.54)], fill=(112, 70, 50))
    d.rectangle([W * .14, y(3.45), W * .86, y(2.62)], fill=(108, 68, 48)); d.rectangle([W * .2, y(3.37), W * .8, y(2.7)], fill=(126, 136, 140))
    d.polygon([(W * .2, y(3.0)), (W * .8, y(3.3)), (W * .8, y(3.1)), (W * .2, y(2.8))], fill=(158, 168, 170))
    d.rectangle([0, y(2.55), W, y(2.45)], fill=(112, 70, 50))
    for k in range(leaves):                                               # portes de vidre fosc
        a, b = W * (.06 + .88 * k / leaves), W * (.06 + .88 * (k + 1) / leaves)
        d.rectangle([a + 4, y(2.4), b - 4, y(.1)], fill=(58, 36, 28)); d.rectangle([a + 14, y(2.28), b - 14, y(.7)], fill=(52, 58, 62))
    n = max(4, round(w / .17)); q = W / n; rows = 6; h = 2.4 * s / rows     # reixa plegable
    for r in range(rows):
        t = y(2.45) + r * h
        for i in range(n):
            for u, v in ((0, 1), (1, 0)): d.line([(i + u) * q, t, (i + v) * q, t + h], fill=(186, 176, 168), width=4)
    for i in range(0, n + 1, 2): d.line([i * q, y(2.45), i * q, y(.05)], fill=(150, 140, 134), width=4)
    d.line([0, y(.75), W, y(.75)], fill=(120, 84, 66), width=6); d.line([0, y(2.45), W, y(2.45)], fill=(120, 84, 66), width=6)
    return im


def tex_sign():      # rètol groc amb lletra rodona (tipus aproximat); el dibuix de les màscares, molt simplificat
    im = Image.new("RGB", (640, 128), (236, 184, 40)); d = ImageDraw.Draw(im); ink = (44, 32, 26)
    d.rectangle([0, 0, 639, 127], outline=(214, 206, 190), width=7)
    from matplotlib import font_manager as fm
    f = lambda px: ImageFont.truetype(fm.findfont(fm.FontProperties(family="DejaVu Sans", weight="bold")), px)
    big = f(54)
    while d.textlength("ORFEÓ CALELLENC", big) > 520: big = f(big.size - 1)
    d.text((364, 84), "ORFEÓ CALELLENC", ink, big, anchor="mm"); d.text((364, 32), "TEATRE", ink, f(32), anchor="mm")
    d.ellipse([24, 22, 66, 74], fill=(240, 232, 214), outline=ink, width=4); d.ellipse([48, 44, 88, 98], fill=ink)
    for x, y0 in ((38, 42), (52, 42)): d.ellipse([x - 3, y0 - 3, x + 3, y0 + 3], fill=ink)
    d.arc([34, 46, 58, 64], 20, 160, fill=ink, width=3)
    return im


def tex_finestral(cols, rows, tint):
    im = Image.new("RGB", (192, 256), (226, 224, 212)); d = ImageDraw.Draw(im); w, h = 192 / cols, 256 / rows
    for i in range(cols):
        for j in range(rows):
            f = 1 - .12 * ((i + j) % 2); d.rectangle([i * w + 6, j * h + 6, (i + 1) * w - 6, (j + 1) * h - 6], fill=tuple(int(c * f) for c in tint))
    d.line([96, 0, 96, 256], fill=(206, 204, 192), width=10); return im


def tex_fibro():     # plaques ondulades de fibrociment, de 3 × 3 m
    a = np.asarray(K.noise_img(256, 256, (146, 142, 130), 4, 9)).astype(float)
    a *= (1 + .13 * np.sin(np.arange(256) / 256 * 2 * math.pi * 17))[None, :, None]
    for y in (0, 128): a[y:y + 3] *= .72
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


K.MATS.clear(); K.MATS.update({
    "salmo": (K.noise_img(256, 256, SALMON, 2, 5), 6.0), "crema": (K.noise_img(256, 256, CREAM, 2, 4), 6.0), "socol": (K.noise_img(256, 256, (136, 134, 126), 3, 7), 5.0),
    "salmo_fosc": ((184, 112, 96), 0), "motllura": ((226, 196, 160), 0), "gris": (GREY, 0), "gris_fosc": ((118, 120, 112), 0), "pedra": (STONE, 0), "pedra_fosca": (STONE_D, 0),
    "fosc": ((38, 38, 40), 0), "fusta": (WOOD, 0), "tram_lateral": (tex_bay(1.2, 1), None), "tram_central": (tex_bay(1.6, 2), None), "retol": (tex_sign(), None),
    "finestral": (tex_finestral(4, 4, (150, 178, 158)), None), "finestra": (tex_finestral(2, 3, (96, 112, 120)), None), "porta": ((224, 220, 210), 0),
    "mitgera": ((206, 190, 168), 0), "fibrociment": (tex_fibro(), 3.0), "bronze": ((92, 62, 46), 0), "ferro": ((40, 40, 44), 0), "fanal": ((244, 236, 214), 0),
})
K.buf.clear(); K.buf.update({k: ([], [], []) for k in K.MATS})


# ------------------------------------------------------------------ peces
def tube(c, prof, mat, n=14):
    """Cos de revolució vertical: prof = [(radi, alçada)], de baix a dalt."""
    ring = lambda r, z: [(c[0] + r * math.cos(t), c[1] + r * math.sin(t), z) for t in np.linspace(0, 2 * math.pi, n + 1)]
    for (r0, z0), (r1, z1) in zip(prof, prof[1:]):
        a, b = ring(r0, z0), ring(r1, z1)
        for i in range(n): quad(mat, a[i], a[i + 1], b[i + 1], b[i], uv=[(0, 0)] * 4)


def column(w, u):
    """Columna jònica: dau, base, fust amb èntasi, anell, volutes amb garlanda i dau de l'entaulament."""
    c = w.p(u, 0, .06)[:2]; z = lambda h: Z0 + h
    w.bar(u - .27, u + .27, BASE, z(.62), .33, "gris_fosc", d0=-.22, bottom=False)
    tube(c, [(.27, z(.62)), (.27, z(.70)), (.22, z(.74)), (.25, z(.8)), (.2, z(.86)), (.2, z(1.6)), (.165, z(4.02))], "gris")
    tube(c, [(.21, z(2.5)), (.21, z(2.55))], "gris_fosc")
    for s in (-1, 1):                                                     # volutes: cilindres de cara al carrer
        q, r = u + s * .17, .1
        pts = [(q + r * math.cos(t), z(4.1) + r * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 11)]
        for (a, za), (b, zb) in zip(pts, pts[1:]): quad("gris", w.p(b, zb, -.12), w.p(a, za, -.12), w.p(a, za, .27), w.p(b, zb, .27))
        w.face(Polygon(pts), "gris", d=.27); w.face(Point(q, z(4.1)).buffer(.045, quad_segs=2), "gris_fosc", d=.275)
    for k in range(4): w.bar(u - .13 + k * .065, u - .065 + k * .065, z(3.93 if k in (1, 2) else 3.98), z(4.05), .29, "gris")
    w.bar(u - .25, u + .25, z(4.16), z(4.26), .3, "gris", d0=-.2); w.bar(u - .23, u + .23, z(4.26), z(4.76), .27, "gris")


def framed_slit(w, c, seed=0):
    """Finestra estreta entre dues pilastres grises amb capitell esglaonat, a cada cantó de la planta baixa."""
    z = lambda h: Z0 + h; a, b = c - .65, c + .65
    for x, y in ((a, c - .22), (c + .22, b)): w.bar(x, y, z(1.1), z(4.5), .13, "gris", bottom=False)
    w.bar(c - .22, c + .22, z(1.1), z(1.55), .13, "gris"); w.bar(c - .22, c + .22, z(4.1), z(4.5), .13, "gris")
    for z0, z1, e, dd in ((4.2, 4.32, .05, .19), (4.5, 4.66, .07, .2), (4.66, 4.88, .13, .28)): w.bar(a - e, b + e, z(z0), z(z1), dd, "gris")
    return R(c - .22, c + .22, z(1.55), z(4.1)), .3, "fosc"


def horseshoe(w, c):
    """Finestra cega d'arc de ferradura amb ampit i la motllura que hi puja pel voltant."""
    z = lambda h: Z0 + h
    w.bar(c - .32, c + .32, z(7.3), z(7.42), .12, "pedra_fosca")
    x = .62
    for u0, u1, z0, z1 in ((c - 1.1, c - x, 8.25, 8.33), (c + x, c + 1.1, 8.25, 8.33), (c - x, c - x + .08, 8.33, 9.35), (c + x - .08, c + x, 8.33, 9.35), (c - x, c + x, 9.35, 9.43)):
        w.bar(max(u0, 0), min(u1, w.L), z(z0), z(z1), .05, "motllura")
    return unary_union([R(c - .17, c + .17, z(7.42), z(8.8)), Point(c, z(8.88)).buffer(.23, quad_segs=5)]), .16, "salmo_fosc"


def cornice(w, pts, thick=.26, d=.24):
    for (a, za), (b, zb) in zip(pts, pts[1:]):
        K.slanted(w, a, Z0 + za, b, Z0 + zb, thick, d, "pedra_fosca"); K.slanted(w, a, Z0 + za - thick, b, Z0 + zb - thick, .1, d * .55, "pedra")


def parapet_back(w, pts, foot, t=.3):
    """Cara de darrere i cantell de l'ampit, perquè des de dalt no sigui un full de paper."""
    for (a, za), (b, zb) in zip(pts, pts[1:]):
        quad("salmo", w.p(b, Z0 + foot, -t), w.p(a, Z0 + foot, -t), w.p(a, Z0 + za, -t), w.p(b, Z0 + zb, -t))
        quad("pedra_fosca", w.p(a, Z0 + za, .02), w.p(b, Z0 + zb, .02), w.p(b, Z0 + zb, -t), w.p(a, Z0 + za, -t))


def balcony(w):
    """Balcó de planta corbada: llosa motllurada, quatre mènsules, balustres i passamà."""
    z = lambda h: Z0 + h; h0, fl = 2.62, 1.12
    def path(k, n=8):                                                    # contorn de la llosa eixamplat k metres
        q = [(-1.55 - (1.07 + k) * math.cos(t), (fl + k) * math.sin(t)) for t in np.linspace(0, math.pi / 2, n + 1)]
        return [(M + u, d) for u, d in q + [(-u, d) for u, d in q[::-1]]]
    def band(k0, z0, k1, z1, mat):
        for (a, b), (c, d) in zip(zip(path(k0), path(k0)[1:]), zip(path(k1), path(k1)[1:])):
            quad(mat, w.p(a[0], z(z0), a[1]), w.p(b[0], z(z0), b[1]), w.p(d[0], z(z1), d[1]), w.p(c[0], z(z1), c[1]), uv=[(0, 0)] * 4)
    plan = lambda k: [w.p(u, 0, d)[:2] for u, d in path(k)]
    K.flat(plan(-.12), z(6.12), "salmo_fosc", up=False)
    band(-.12, 6.12, -.06, 6.22, "salmo_fosc"); band(-.06, 6.22, .04, 6.3, "pedra"); band(.04, 6.3, .04, 6.42, "pedra"); band(.04, 6.42, -.02, 6.48, "pedra"); K.flat(plan(.0), z(6.48), "pedra")
    rail = path(-.12, 10)
    def strip(z0, z1, r, mat):
        inn, out = path(-.12 - r, 10), path(-.12 + r, 10)
        for i in range(len(rail) - 1):
            a, b, c, d = out[i], out[i + 1], inn[i + 1], inn[i]; p = lambda q, h: w.p(q[0], z(h), q[1])
            quad(mat, p(a, z0), p(b, z0), p(b, z1), p(a, z1), uv=[(0, 0)] * 4); quad(mat, p(c, z0), p(d, z0), p(d, z1), p(c, z1), uv=[(0, 0)] * 4)
            quad(mat, p(a, z1), p(b, z1), p(c, z1), p(d, z1), uv=[(0, 0)] * 4); quad(mat, p(d, z0), p(c, z0), p(b, z0), p(a, z0), uv=[(0, 0)] * 4)
    strip(6.48, 6.58, .1, "pedra"); strip(7.2, 7.36, .13, "pedra")
    seg = [math.dist(a, b) for a, b in zip(rail, rail[1:])]; tot = sum(seg); n = round(tot / .235)
    posts = {0, n, round(n * .285), n - round(n * .285)}
    for k in range(n + 1):
        s = min(tot - .1, max(.1, tot * k / n)); i = 0
        while s > seg[i] and i < len(seg) - 1: s -= seg[i]; i += 1
        q = np.array(rail[i]) + (np.array(rail[i + 1]) - rail[i]) * min(1, s / seg[i]); c = w.p(q[0], 0, q[1])[:2]
        if k in posts: tube(c, [(.13, z(6.5)), (.13, z(7.24))], "pedra", 4)
        else: tube(c, [(.045, z(6.58)), (.078, z(6.78)), (.035, z(7.02)), (.06, z(7.2))], "pedra", 6)
    for u in COLS:                                                       # mènsules de doble voluta
        pts = [(0, 5.5), (.13, 5.53), (.17, 5.68), (.24, 5.86), (.46, 5.93), (.52, 6.04), (.5, 6.13), (0, 6.13)]; a, b = u - .13, u + .13
        for (d0, h), (d1, g) in zip(pts, pts[1:]): quad("pedra", w.p(a, z(h), d0), w.p(b, z(h), d0), w.p(b, z(g), d1), w.p(a, z(g), d1))
        for i in range(1, len(pts) - 1):
            t = [(0, 5.8), pts[i - 1] if i > 1 else pts[0], pts[i]]
            for x, o in ((a, 1), (b, -1)): K.emit("pedra", [w.p(x, z(h), d0) for d0, h in t[::o]], ((0, 1, 2),))
        K.emit("pedra", [w.p(a, z(h), d0) for d0, h in ((0, 5.8), pts[-2], pts[-1])], ((0, 1, 2),)); K.emit("pedra", [w.p(b, z(h), d0) for d0, h in ((0, 5.8), pts[-1], pts[-2])], ((0, 1, 2),))


def lamp(w, u, h, reach):
    """Projector petit amb braç, dels que il·luminen la façana de nit."""
    a, b = w.p(u, Z0 + h, 0), w.p(u, Z0 + h + .25, reach); beam(a, b, .035, .035, "ferro")
    c = V(*b); n = np.append(w.n, 0); beam(c + n * .12 + V(0, 0, .02), c - n * .12 + V(0, 0, -.06), .26, .12, "ferro")
    q = lambda s, t: tuple(c + np.append(w.t, 0) * s - n * .13 + V(0, 0, t)); quad("fanal", q(.11, -.11), q(-.11, -.11), q(-.11, .0), q(.11, .0))


# ------------------------------------------------------------------ façanes
def front():
    w = Wall(A, B); z = lambda h: Z0 + h; c0, c1 = 1.15, L - 1.15
    a, b = COLS[0] - .02, COLS[3] + .02
    low = [(R(a, b, z(.34), z(4.3)), .5, None), framed_slit(w, c0), framed_slit(w, c1)]
    w.wall(R(0, L, BASE, z(BAND)), "crema", low)
    i = Wall(w.p(0, 0, -.5)[:2], w.p(L, 0, -.5)[:2])                      # tancament del pòrtic, endarrerit
    for (u0, u1), m in zip(zip(COLS, COLS[1:]), ("tram_lateral", "tram_central", "tram_lateral")): i.face(R(max(u0, a), min(u1, b), z(.34), z(4.3)), m, uv01=True)
    K.flat([w.p(u, 0, d)[:2] for u, d in ((a, .1), (b, .1), (b, -.5), (a, -.5))], z(.342), "socol")
    w.bar(a - .3, b + .3, BASE, z(.17), .62, "socol", bottom=False); w.bar(a - .2, b + .2, z(.17), z(.34), .3, "socol", bottom=False)
    for u in COLS: column(w, u)
    w.bar(a - .1, b + .1, z(4.26), z(4.76), .14, "gris", d0=-.5)            # entaulament amb dos solcs
    for u0, u1 in zip(COLS, COLS[1:]):
        for h in (4.42, 4.53): w.bar(u0 + .32, u1 - .32, z(h), z(h + .035), .16, "gris_fosc")
    w.bar(0, L, z(4.78), z(4.9), .12, "gris"); w.bar(0, L, z(4.9), z(BAND), .2, "gris")
    for x, y in ((0, a - .3), (b + .3, L)): w.bar(x, y, BASE, z(1.1), .06, "socol", bottom=False)
    top = [(0, TOP), (ENDS, TOP), (M, KEY), (L - ENDS, TOP), (L, TOP)]
    vent = unary_union([Point(M + s * .24, z(10.12)).buffer(.17, quad_segs=4) for s in (-1, 0, 1)] + [Point(M, z(10.22)).buffer(.2, quad_segs=4)])
    up = [horseshoe(w, c0), horseshoe(w, c1), (seg_arch(M - .92, M + .92, z(6.48), z(9.25), .36), .32, "finestral"), (vent, .2, "fosc")]
    w.wall([(0, z(BAND)), (L, z(BAND))] + [(u, z(h)) for u, h in top[::-1]], "salmo", up)
    w.bar(M - .5, M + .5, z(9.86), z(9.93), .1, "pedra_fosca")
    cornice(w, top); parapet_back(w, top, HALL - .4)
    balcony(w)
    s = Wall(w.p(0, 0, .12)[:2], w.p(L, 0, .12)[:2]); s.bar(M - 1.36, M + 1.36, z(5.14), z(5.76), .1, "ferro", d0=-.12); s.face(R(M - 1.32, M + 1.32, z(5.17), z(5.73)), "retol", d=.105)
    w.bar(2.15, 2.6, z(2.0), z(2.42), .04, "bronze"); w.bar(L - 2.5, L - 2.2, z(2.05), z(2.27), .03, "pedra")   # plaques
    for u, h in ((.35, 6.7), (M - 1.9, 7.4), (M + 1.9, 7.4), (L - .35, 6.7)): lamp(w, u, h, 1.5 if abs(u - M) < 3 else 1.1)


PILS = (4.5, 8.3, 12.6)
def side():
    """Carrer lateral: cantó igual que la façana, tres trams amb pilastres i la caixa d'escena, més alta."""
    w = Wall(B, C); z = lambda h: Z0 + h; bays = [6.4, 10.45, 14.85]
    low, up = [framed_slit(w, 1.15)], [horseshoe(w, 1.15)]
    for v in bays: low.append((R(v - .85, v + .85, z(.05), z(4.2)), .1, None)); up += [(seg_arch(v - .5, v + .5, z(a), z(a + 1.32), .2), .22, "finestra") for a in (5.12, 7.1)]
    w.wall(R(0, S, BASE, z(BAND)), "crema", low)
    n = Wall(w.p(0, 0, -.1)[:2], w.p(S, 0, -.1)[:2])
    for v in bays: n.wall(R(v - .85, v + .85, z(.05), z(4.2)), "crema", [(R(v - .5, v + .5, z(.12), z(2.25)), .06, "porta")])
    top = [(0, TOP), (2.5, TOP), (2.5, HALL + .1), (CUT, HALL + .1), (CUT, STAGE), (S, STAGE)]
    w.wall([(0, z(BAND)), (S, z(BAND))] + [(u, z(h)) for u, h in top[::-1]], "salmo", up)
    for v in bays:
        for a in (5.12, 7.1): w.bar(v - .56, v + .56, z(a - .08), z(a), .08, "pedra")
    for k in (0, 2, 4): cornice(w, top[k:k + 2], .22, .22 if k == 0 else .12)
    parapet_back(w, top[:2], HALL - .4); parapet_back(w, top[2:4], HALL - .4)
    e = Wall(w.p(2.5, 0, 0)[:2], w.p(2.5, 0, -.3)[:2]); e.face(R(0, .3, z(HALL - .4), z(TOP)), "salmo")   # cantell del cos de cantó
    for x in (*PILS, CUT + .25):
        w.bar(x - .25, x + .25, BASE, z(BAND), .12, "gris", bottom=False); w.bar(x - .25, x + .25, z(BAND), z(HALL if x < CUT else STAGE - .2), .1, "motllura", bottom=False)
    w.bar(0, S, z(BAND - .07), z(BAND), .08, "gris")
    x = [0, *[q for p in PILS for q in (p - .25, p + .25)], CUT, S]
    doors = [(v - .85, v + .85) for v in bays]; u = 0
    for p, q in [*doors, (S, S)]: w.bar(u, p, BASE, z(1.1), .06, "socol", bottom=False); u = q


def back():
    """Mitgera, darrere i cobertes: volum real; parets llises (no surten a cap foto)."""
    z = lambda h: Z0 + h; f = CUT / S; P1, Q1 = B + (C - B) * f, A + (D - A) * f
    Wall(D, Q1).face(R(0, float(np.linalg.norm(Q1 - D)), BASE, z(STAGE)), "mitgera"); Wall(Q1, A).face(R(0, float(np.linalg.norm(Q1 - A)), BASE, z(HALL)), "mitgera")
    r = Wall(C, D); r.face(Polygon([(0, BASE), (r.L, BASE), (r.L, z(STAGE)), (r.L / 2, z(SRIDGE)), (0, z(STAGE))]), "mitgera")
    s = Wall(P1, Q1); s = Wall(Q1, P1); s.face(Polygon([(0, z(HALL - .3)), (s.L, z(HALL - .3)), (s.L, z(STAGE)), (s.L / 2, z(SRIDGE)), (0, z(STAGE))]), "mitgera")
    K.gable(A, Q1, B, P1, z(HALL), z(HRIDGE), 0, "fibrociment", under=False); K.gable(Q1, D, P1, C, z(STAGE), z(SRIDGE), .12, "fibrociment", under=False)
    for a, b, h in (((A + B) / 2, (Q1 + P1) / 2, HRIDGE), ((Q1 + P1) / 2, (C + D) / 2, SRIDGE)): beam((*a, z(h) + .03), (*b, z(h) + .03), .3, .1, "pedra_fosca")


def main():
    front(); side(); back()
    sc = trimesh.load(K.GLB); foot = json.load(open(K.JSON)); own = re.compile(r"^Hero_%s_" % NAME)
    for node in [n for n in sc.graph.nodes_geometry if own.match(n)]: sc.graph.transforms.remove_node(node)
    for g in [g for g in sc.geometry if own.match(g)]: sc.geometry.pop(g)
    n = K.add_meshes(sc, NAME, srgb=True)
    entry = next(f for f in foot["footprints"] if f["name"] == NAME); solid = Polygon([K.game(*p) for p in (A, B, C, D)])
    assert Polygon(entry["polygon"]).contains(solid)                    # la zona reservada no canvia: el nivell tampoc
    entry["solid"] = [[round(x, 2), round(y, 2)] for x, y in solid.exterior.coords[:-1]]
    sc.export(K.GLB); json.dump(foot, open(K.JSON, "w"), indent=1)
    print(f"Orfeó: {n} triangles, façana {L:.1f} m, lateral {S:.1f} m, planta {solid.area:.0f} m², carrer a {Z0:.2f} m. GLB {os.path.getsize(K.GLB) // 1024} KB")


if __name__ == "__main__":
    main()
