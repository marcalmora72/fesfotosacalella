#!/usr/bin/env python3
"""
Casa del Turisme (l'oficina de turisme del c. Sant Jaume) i Can Saleta, la casa del costat, amb la forma real.
Al joc l'oficina eren tres blocs corrents i Can Saleta feia 1,5 m de més, amb porticons verds que no té.

Fonts (vegeu README.md):
  * planta: Catastro INSPIRE, 1575501DG7017N (parts 7, 8 i 9) i 1473401DG7017S (part 2), EPSG:25831;
  * alçades sobre el carrer: LiDAR 1 m de l'ICGC 2021-2023 (oficina: nau 9-10 m, crugies laterals 6-7 m; Can Saleta: 9-11 m);
  * façanes: dues captures de l'usuari i Street View (abril de 2025), només com a referència visual (mides preses sobre les imatges, ±0,3 m; cap
    textura conté píxels de fotografies).
PROVISIONAL (no surt a cap foto): darrere i cantó de ponent de tots dos edificis, i la tanca del pas que hi ha al mig.

Ús (es pot tornar a executar):  python blender/heroes/casa_turisme.py
"""
import json, math, os, re
import numpy as np, trimesh
from PIL import Image, ImageDraw, ImageFont
from shapely.geometry import Point, Polygon
from shapely.ops import unary_union
import llobet_guri as K
from llobet_guri import R, V, Wall, beam, prism, quad
from orfeo import tube

NAME, SAL = "Heroi_CasaTurisme", "Heroi_CanSaleta"
P_ = lambda *r: [V(471000 + a, 4607000 + b) for a, b in r]
# Casa del Turisme: S0 cantonada de carrer, N0 cantonada de darrere (façana); S1 i N1, les mateixes del cantó de ponent
S0, C0, D0, N0 = P_((520.57, 130.64), (518.88, 133.04), (515.92, 137.26), (514.28, 139.58))
S1, C1, D1, N1 = P_((512.84, 125.62), (511.12, 128.06), (508.07, 132.39), (506.58, 134.52))
SALETA = P_((486.61, 107.06), (510.08, 123.67), (502.46, 134.59), (478.70, 118.24))
Z0 = 8.2; B = -1.0; z = lambda h: Z0 + h

STONE = (206, 176, 128)


def font(s): return ImageFont.truetype(next(p for p in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "C:/Windows/Fonts/arialbd.ttf") if os.path.exists(p)), s)


def tex_letters(text, w, h, size):
    im = Image.new("RGB", (w, h), (238, 235, 228)); ImageDraw.Draw(im).text((w // 2, h // 2), text, font=font(size), fill=(52, 50, 52), anchor="mm"); return im


def tex_info(full):
    im = Image.new("RGB", (128, 256 if full else 160), (24, 66, 140)); d = ImageDraw.Draw(im); y = 0
    if full: im.paste((236, 224, 196), (0, 128, 128, 256)); d.rectangle([0, 0, 128, 34], fill=(236, 190, 40)); d.text((64, 17), "CATALUNYA", font=font(17), fill=(150, 30, 30), anchor="mm"); y = -2; d.text((64, 150), "Oficina de Turisme", font=font(11), fill=(50, 50, 50), anchor="mm")
    d.text((64, 80 + y), "i", font=font(84 if full else 130), fill=(246, 246, 246), anchor="mm"); return im


def tex_door():
    im = K.noise_img(192, 320, (74, 50, 38), 5, 5); d = ImageDraw.Draw(im)
    for x in range(0, 192, 32): d.line([x, 0, x, 320], fill=(40, 26, 20), width=3)
    d.line([96, 0, 96, 320], fill=(24, 16, 12), width=5); return im


def tex_casement():     # balconera de fusta fosca i vidre
    im = Image.new("RGB", (160, 320), (58, 66, 74)); d = ImageDraw.Draw(im); w = (66, 44, 34); d.polygon([(0, 150), (160, 40), (160, 110), (0, 220)], fill=(92, 104, 114))
    for x in (0, 72, 148): d.rectangle([x, 0, x + (16 if x == 72 else 12), 320], fill=w)
    for y in (0, 308): d.rectangle([0, y, 160, y + 12], fill=w)
    return im


def tex_shop():         # aparador amb vinils de colors, disseny propi
    im = Image.new("RGB", (320, 256), (60, 150, 190)); d = ImageDraw.Draw(im)
    for x, y, r, c in ((60, 60, 46, (120, 80, 160)), (250, 200, 70, (240, 150, 70)), (180, 40, 34, (90, 190, 130)), (110, 200, 40, (236, 200, 80))): d.ellipse([x - r, y - r, x + r, y + r], fill=c)
    for x in (0, 78, 236, 310): d.rectangle([x, 0, x + 9, 256], fill=(62, 42, 34))
    d.rectangle([0, 0, 320, 9], fill=(62, 42, 34)); d.rectangle([0, 247, 320, 256], fill=(62, 42, 34)); return im


MATS = {
    "blanc": (K.noise_img(256, 256, (240, 237, 230), 3, 5), 5.0), "pedra": (K.noise_img(256, 256, STONE, 8, 7), 1.5), "pedra_junta": ((158, 130, 92), 0), "pedra_grisa": (K.noise_img(256, 256, (170, 156, 134), 7, 7), 1.5),
    "teulada": (K.tex_tile(), 3.0), "facana_motllura": ((150, 84, 58), 0), "teula_cantell": ((176, 104, 74), 0), "balconera": (tex_casement(), None), "portal": (tex_door(), None), "aparador": (tex_shop(), None),
    "ferro": ((44, 44, 48), 0), "reixa_porta": ((150, 138, 120), 0), "fosc": ((40, 34, 32), 0), "corten": ((112, 68, 50), 0), "tronc": (K.noise_img(128, 128, (112, 98, 82), 10, 5), 1.0), "olivera": ((104, 122, 82), 0),
    "banc": ((92, 62, 44), 0), "baixant": ((168, 74, 52), 0), "retol_casa": (tex_letters("CASA DEL TURISME", 1024, 96, 88), None), "retol_oficina": (tex_letters("OFICINA DEL TURISME", 768, 64, 56), None), "retol_saleta": (tex_letters("CAN SALETA", 384, 64, 54), None),
    "info": (tex_info(False), None), "info_totem": (tex_info(True), None), "placa": ((186, 180, 168), 0),
}


# ------------------------------------------------------------------ peces comunes
def jambs(w, u0, u1, z0, z1, mat="pedra", big=.42, small=.24, top=.38, sill=False):
    """Emmarcat de carreus alterns, com els de les fotos."""
    n = max(2, round((z1 - z0) / .42))
    for i in range(n):
        a, b = z0 + (z1 - z0) * i / n, z0 + (z1 - z0) * (i + 1) / n; k = big if i % 2 else small
        w.bar(u0 - k, u0, a + .01, b - .01, .035, mat); w.bar(u1, u1 + k, a + .01, b - .01, .035, mat)
    if top: w.bar(u0 - big, u1 + big, z1, z1 + top, .04, mat)
    if sill: w.bar(u0 - small, u1 + small, z0 - .2, z0, .08, mat)


def bars(w, u0, u1, z0, z1, step, d, mat="ferro", k=.022, rails=()):
    for u in np.linspace(u0, u1, max(2, round((u1 - u0) / step) + 1)): beam(w.p(u, z0, d), w.p(u, z1, d), k, k, mat)
    for h in rails: beam(w.p(u0, h, d), w.p(u1, h, d), k * 1.5, k * 1.5, mat)


def slope(a, b, c, d, over=((0, 0),) * 2):
    """Pla de teulada a, b (ràfec) → c, d (carener), de punts 3D, amb el cantell de teula."""
    a, b, c, d = (np.array(p, float) for p in (a, b, c, d)); l, s = np.linalg.norm(b - a), np.linalg.norm(d - a); uv = [(0, 0), (l / 3, 0), (l / 3, s / 3), (0, s / 3)]
    pts = [a, b, c, d]
    if np.cross(b - a, d - a)[2] < 0: pts, uv = pts[::-1], uv[::-1]
    quad("teulada", *pts, uv=uv); low = [p - (0, 0, .14) for p in pts]; quad("facana_motllura", *low[::-1])
    for i in range(4): p, q = pts[i], pts[(i + 1) % 4]; quad("teula_cantell", p - (0, 0, .14), q - (0, 0, .14), q, p)


# ------------------------------------------------------------------ Casa del Turisme
F = Wall(S0, N0); U1, U2, L = (float(np.dot(p - S0, F.t)) for p in (C0, D0, N0)); UC = (U1 + U2) / 2
E_S, J_S, E_N, J_N, EDGE, TOP = 5.9, 7.1, 5.7, 7.0, 9.0, 9.9                # ràfecs i trobades amb la nau


def front():
    w = F; a = 5.0; h = .85; arch = Polygon([(a - h, z(B)), (a + h, z(B))] + [(a + h * math.cos(t), z(1.65) + h * math.sin(t)) for t in np.linspace(0, math.pi, 13)])
    shape = Polygon([(0, z(B)), (L, z(B)), (L, z(E_N)), (U2, z(J_N)), (U2, z(EDGE)), (UC, z(TOP)), (U1, z(EDGE)), (U1, z(J_S)), (0, z(E_S))])
    gate, french, mid = R(.78, 2.0, z(-.2), z(2.2)), R(.88, 2.05, z(3.15), z(5.2)), R(4.55, 5.8, z(4.1), z(5.95))
    trio = [Polygon([(u - .17, z(7.0)), (u + .17, z(7.0))] + [(u + .17 * math.cos(t), z(7.72) + .17 * math.sin(t)) for t in np.linspace(0, math.pi, 7)]) for u in (4.76, 5.26, 5.76)]
    side = [R(8.95, 9.95, z(y), z(y + 1.3)) for y in (.95, 4.1)]
    w.wall(shape, "blanc", [(arch, .45, "portal"), (gate, .35, "fosc"), (french, .25, "balconera"), (mid, .25, "balconera")] + [(t, .2, "fosc") for t in trio] + [(s, .25, "fosc") for s in side])
    ts = np.linspace(0, math.pi, 14)                                     # portal dovellat
    ring = Polygon([(a + 1.5 * math.cos(t), z(1.65) + 1.5 * math.sin(t)) for t in ts] + [(a + h * math.cos(t), z(1.65) + h * math.sin(t)) for t in ts[::-1]]); w.face(ring, "pedra_junta", d=.02)
    for t0, t1 in zip(ts, ts[1:]): q = [(a + r * math.cos(t), z(1.65) + r * math.sin(t)) for r, t in ((h, t0 + .008), (1.5, t0 + .008), (1.5, t1 - .008), (h, t1 - .008))]; w.face(Polygon(q), "pedra", d=.045)
    jambs(w, a - h, a + h, z(-.4), z(1.65), big=.65, small=.45, top=0.0); jambs(w, .78, 2.0, z(-.2), z(2.2)); jambs(w, .88, 2.05, z(3.15), z(5.2)); jambs(w, 4.55, 5.8, z(4.1), z(5.95), top=.62)
    for s in side: x0, y0, x1, y1 = s.bounds; jambs(w, x0, x1, y0, y1, sill=True, top=.3, big=.34, small=.2); bars(w, x0 + .04, x1 - .04, y0, y1, .16, -.05, rails=(y0 + .4, y0 + .85))
    x = 5.18                                                             # llinda conopial de la finestra del mig
    for s in (-1, 0, 1): w.face(Polygon([(x + s * .36 + .17 * math.cos(t), z(6.12) + .17 * math.sin(t)) for t in np.linspace(0, math.pi, 8)]), "pedra_junta", d=.05)
    w.bar(4.36, 6.16, z(6.82), z(6.98), .1, "pedra")                     # finestra de tres arcs amb columnetes
    for u in (4.51, 5.01, 5.51, 6.01): w.bar(u - .07, u + .07, z(6.98), z(7.62), .05, "pedra"); w.bar(u - .12, u + .12, z(7.62), z(7.74), .09, "pedra")
    for u in (4.76, 5.26, 5.76):
        for t0, t1 in zip(np.linspace(0, math.pi, 7), np.linspace(0, math.pi, 7)[1:]): w.face(Polygon([(u + r * math.cos(t), z(7.74) + r * math.sin(t)) for r, t in ((.17, t0), (.27, t0), (.27, t1), (.17, t1))]), "pedra", d=.05)
    bars(w, .92, 2.01, z(3.18), z(4.1), .11, .06, rails=(z(3.22), z(4.1))); bars(w, 4.6, 5.75, z(4.12), z(4.95), .11, .06, rails=(z(4.16), z(4.95)))
    for i in range(9):                                                   # reixa plegable de la porta de l'esquerra
        u = .8 + 1.18 * i / 8; beam(w.p(u, z(-.1), -.1), w.p(u, z(2.15), -.1), .03, .03, "reixa_porta")
        if i < 8:
            for y in np.arange(0, 2.0, .5): beam(w.p(u, z(y), -.09), w.p(u + .147, z(y + .5), -.09), .016, .016, "reixa_porta"); beam(w.p(u + .147, z(y), -.09), w.p(u, z(y + .5), -.09), .016, .016, "reixa_porta")
    quoin = lambda u, z0, z1, s: [w.bar(*sorted((u, u + s * k)), y + .01, y + .38, .035, "pedra") for i, y in enumerate(np.arange(z0, z1 - .2, .39)) for k in ((.5, .3)[i % 2],)]
    quoin(0, z(4.6), z(E_S - .1), 1); quoin(U1, z(J_S + .25), z(EDGE - .15), 1); quoin(U2, z(J_N + .3), z(EDGE - .15), -1)
    w.face(R(3.2, 7.4, z(3.42), z(3.8)), "retol_casa", d=.02, uv01=True); w.bar(.06, .66, z(3.75), z(4.55), .06, "info"); w.face(R(.06, .66, z(3.75), z(4.55)), "info", d=.065, uv01=True)
    w.bar(.02, .62, z(-.4), z(2.35), .3, "placa", d0=.14); w.face(R(.02, .62, z(.05), z(2.3)), "info_totem", d=.305, uv01=True); w.bar(6.75, 7.3, z(1.75), z(2.5), .03, "placa"); w.face(R(6.78, 7.27, z(1.78), z(2.47)), "pedra_junta", d=.035)
    for y, d in ((.45, .45), (.45, .3), (.6, .16), (.78, .14)): w.bar(7.6, 9.3, z(y), z(y + .07 if d > .2 else y + .12), d, "banc", d0=d - (.12 if d > .2 else .05))
    for u in (7.75, 9.15): w.bar(u - .03, u + .03, z(-.4), z(.88), .16, "ferro", d0=.11); w.bar(u - .03, u + .03, z(-.4), z(.45), .44, "ferro", d0=.38)


def street():
    w = Wall(S1, S0); l = w.L; tall, low, small, side = R(7.25, 8.25, z(3.15), z(5.1)), R(7.25, 8.4, z(.8), z(2.15)), R(2.35, 3.2, z(4.0), z(5.05)), R(2.2, 3.15, z(.85), z(2.15))
    w.wall(R(0, l, z(B), z(E_S)), "blanc", [(tall, .25, "balconera"), (low, .25, "fosc"), (small, .2, "balconera"), (side, .25, "fosc")])
    for g in (tall, low, small, side): x0, y0, x1, y1 = g.bounds; jambs(w, x0, x1, y0, y1, big=.3, small=.17, top=.28, sill=g is small)
    jambs(w, 7.25, 8.4, z(-.4), z(.8), big=.3, small=.17, top=0)
    for x0, x1, y0, y1 in ((7.27, 8.38, .85, 2.1), (2.22, 3.13, .9, 2.1)): bars(w, x0, x1, z(y0), z(y1), .14, -.05, rails=(z(y0 + .3), z(y1 - .3)))
    bars(w, 7.27, 8.23, z(3.18), z(4.1), .11, .06, rails=(z(3.22), z(4.1))); w.face(R(5.5, 8.85, z(2.6), z(2.95)), "retol_oficina", d=.02, uv01=True)
    q = [V(*w.p(u, 0, d)[:2]) for u, d in ((4.6, -.05), (5.45, -.05), (5.45, .42), (4.6, .42))]; prism(q, z(2.55), z(6.7), "blanc", bottom=True)     # xemeneia de la façana
    c = sum(q) / 4; prism([c + (p - c) * 1.15 for p in q], z(6.7), z(6.8), "teula_cantell"); prism([c + (p - c) * .7 for p in q], z(6.8), z(7.1), "blanc"); prism([c + (p - c) * 1.05 for p in q], z(7.1), z(7.2), "teula_cantell")


def shell():
    b = Wall(N0, N1); b.wall(R(0, b.L, z(B), z(E_N)), "blanc", [(R(u - .4, u + .4, z(y), z(y + 1.2)), .2, "balconera") for u in (2.4, 6.6) for y in (1.2, 4.0)])
    r = Wall(N1, S1); u = lambda p: float(np.dot(p - N1, r.t)); d, c = u(D1), u(C1); r.face(Polygon([(0, z(B)), (r.L, z(B)), (r.L, z(E_S)), (c, z(J_S)), (c, z(EDGE)), ((c + d) / 2, z(TOP)), (d, z(EDGE)), (d, z(J_N)), (0, z(E_N))]), "blanc")
    for p, q, j in ((C1, C0, J_S), (D0, D1, J_N)): Wall(p, q).face(R(0, float(np.linalg.norm(q - p)), z(j - .3), z(EDGE)), "blanc")
    e = F.n * .3; o = F.t * .3; T0, T1 = (C0 + D0) / 2, (C1 + D1) / 2; g = lambda p, h: (*p, z(h))
    sl = (J_S - E_S) / U1; slope(g(S1 - e - o, E_S - .3 * sl + .1), g(S0 + e - o, E_S - .3 * sl + .1), g(C0 + e, J_S + .1), g(C1 - e, J_S + .1))
    sl = (J_N - E_N) / (L - U2); slope(g(N0 + e + o, E_N - .3 * sl + .1), g(N1 - e + o, E_N - .3 * sl + .1), g(D1 - e, J_N + .1), g(D0 + e, J_N + .1))
    sl = (TOP - EDGE) / (UC - U1); k = EDGE - .3 * sl + .1; slope(g(C1 - e - o, k), g(C0 + e - o, k), g(T0 + e, TOP + .1), g(T1 - e, TOP + .1)); slope(g(D0 + e + o, k), g(D1 - e + o, k), g(T1 - e, TOP + .1), g(T0 + e, TOP + .1))


def olive():
    c = V(*F.p(4.05, 0, 2.3)[:2]); q = [c + F.t * a + F.n * b for a, b in ((-1.25, -.55), (1.25, -.55), (1.25, .55), (-1.25, .55))]; prism(q, z(B), z(.55), "corten"); prism([c + (p - c) * .93 for p in q], z(.4), z(.56), "tronc")
    path = [(0, 0, .5, .34), (.1, .02, 1.0, .27), (-.05, .05, 1.5, .24), (.12, 0, 1.95, .2)]; at = lambda x, y, h: np.array([*(c + F.t * x + F.n * y), z(h)])
    for (x0, y0, h0, r0), (x1, y1, h1, r1) in zip(path, path[1:]): a, b = at(x0, y0, h0), at(x1, y1, h1); n = 8; ring = lambda p, r: [p + (r * math.cos(t), r * math.sin(t), 0) for t in np.linspace(0, 2 * math.pi, n + 1)]; p, s = ring(a, r0), ring(b, r1); [quad("tronc", p[i], p[i + 1], s[i + 1], s[i]) for i in range(n)]
    rnd = np.random.default_rng(5); root = at(.12, 0, 1.9)
    for k, (x, y, h) in enumerate(((-1.2, .1, 2.9), (-.75, -.3, 3.3), (.1, .3, 3.15), (.9, -.1, 3.2), (1.3, .25, 2.75), (-.3, .5, 2.8))):
        m, tip = at(x * .55, y * .6, 1.9 + (h - 1.9) * .4), at(x, y, h); beam(root, m, .13, .13, "tronc"); beam(m, tip, .08, .08, "tronc")
        for _ in range(20):
            o = tip + rnd.normal(0, (.2, .2, .13)); v = rnd.normal(0, 1, 3); v /= np.linalg.norm(v); s = np.cross(v, rnd.normal(0, 1, 3)); s /= np.linalg.norm(s); a = .11; quad("olivera", o - v * a - s * a * .5, o + v * a - s * a * .5, o + v * a + s * a * .5, o - v * a + s * a * .5); quad("olivera", o - v * a + s * a * .5, o + v * a + s * a * .5, o + v * a - s * a * .5, o - v * a - s * a * .5)


# ------------------------------------------------------------------ Can Saleta
def saleta():
    A, E, C, D = SALETA; w = Wall(A, E); l = w.L; EV, RG = 9.0, 11.2; bay = l / 5; cs = [bay * (i + .5) for i in range(5)]; op = []
    for i, c in enumerate(cs):
        op += [(R(c - .55, c + .55, z(3.35), z(6.15)), .25, "balconera"), (R(c - .32, c + .32, z(7.35), z(7.95)), .2, "balconera")]
        op.append((R(c - 1.35, c + 1.35, z(.35), z(2.5)), .25, "aparador") if i == 4 else (R(c - .6, c + .6, z(-.4), z(2.55)), .4, "portal") if i == 2 else (R(c - .45, c + .45, z(.6), z(2.5)), .25, "balconera"))
    w.wall(R(0, l, z(B), z(EV)), "blanc", op, reveal="pedra_grisa")
    for i, c in enumerate(cs):
        for a, b, y0, y1, k in ((c - .55, c + .55, z(3.35), z(6.15), .24), (c - .32, c + .32, z(7.35), z(7.95), .24), (*op[3 * i + 2][0].bounds[::2], *op[3 * i + 2][0].bounds[1::2], .26)):
            w.bar(a - k, a, y0, y1, .03, "pedra_grisa"); w.bar(b, b + k, y0, y1, .03, "pedra_grisa"); w.bar(a - k, b + k, y1, y1 + k, .035, "pedra_grisa")
            if y0 > z(7) or (y0 > z(.5) and y0 < z(1)): w.bar(a - k, b + k, y0 - .18, y0, .06, "pedra_grisa")
        w.bar(c - .95, c + .95, z(3.23), z(3.35), .62, "ferro"); f = lambda u, d: w.p(u, 0, d)[:2]
        for p, q in ((f(c - .92, .02), f(c - .92, .58)), (f(c - .92, .58), f(c + .92, .58)), (f(c + .92, .58), f(c + .92, .02))): e = Wall(p, q); bars(e, .02, e.L - .02, z(3.35), z(4.35), .13, 0, rails=(z(3.42), z(4.35)))
    w.face(R(cs[2] - .75, cs[2] + .75, z(2.86), z(3.12)), "retol_saleta", d=.02, uv01=True)
    for i in range(6): u = min(max(bay * i, .12), l - .12); tube(V(*w.p(u, 0, .09)[:2]), [(.055, z(B)), (.055, z(EV - .15))], "baixant", 6)
    b = Wall(C, D); b.wall(R(0, b.L, z(B), z(EV)), "blanc", [(R(b.L * k - .45, b.L * k + .45, z(y), z(y + 1.4)), .2, "balconera") for k in (.12, .37, .62, .88) for y in (4.2,)])
    for p, q, west in ((E, C, False), (D, A, True)):
        g = Wall(p, q); m = g.L / 2; o = [(K.seg_arch(m - 1.35, m + 1.35, z(-.4), z(3.0), .45), .3, "portal")] if west else []
        g.wall(Polygon([(0, z(B)), (g.L, z(B)), (g.L, z(EV)), (m, z(RG)), (0, z(EV))]), "blanc", o + [(R(m - .4, m + .4, z(7.6), z(8.6)), .2, "balconera")])
        if west:
            frame = K.seg_arch(m - 1.75, m + 1.75, z(-.4), z(3.4), .5).difference(o[0][0]); w2 = g; w2.face(frame.buffer(0), "pedra_grisa", d=.03); w2.bar(m - .22, m + .22, z(3.0), z(3.5), .07, "pedra_grisa")
    e, n = w.t * .3, w.n * .4; g = lambda p, h: (*p, z(h)); M0, M1 = (A + D) / 2, (E + C) / 2; k = EV - .4 * (RG - EV) / 6.7 + .1
    slope(g(A - e + n, k), g(E + e + n, k), g(M1 + e, RG + .1), g(M0 - e, RG + .1)); slope(g(C + e - n, k), g(D - e - n, k), g(M0 - e, RG + .1), g(M1 + e, RG + .1))


def passage():          # tanca blanca del pas entre les dues cases
    a, b = SALETA[1], S1; w = Wall(a, b); w.wall(R(0, w.L, z(B), z(2.7)), "blanc", [(R(w.L / 2 - .5, w.L / 2 + .5, z(-.4), z(2.0)), .15, "portal")]); k = Wall(V(*w.p(w.L, 0, -.25)[:2]), V(*w.p(0, 0, -.25)[:2])); k.face(R(0, w.L, z(B), z(2.7)), "blanc"); w.bar(0, w.L, z(2.7), z(2.8), .05, "teula_cantell", d0=-.3)
    return [a, b, b - w.n * .3, a - w.n * .3]


def main():
    sc = trimesh.load(K.GLB); foot = json.load(open(K.JSON)); own = re.compile(r"^Hero_(%s|%s)_" % (NAME, SAL)); n = []; gap = []
    for node in [n_ for n_ in sc.graph.nodes_geometry if own.match(n_)]: sc.graph.transforms.remove_node(node)
    for g in [g for g in sc.geometry if own.match(g)]: sc.geometry.pop(g)
    for name, parts in ((NAME, (front, street, shell, olive, lambda: gap.append(passage()))), (SAL, (saleta,))):
        K.MATS.clear(); K.MATS.update(MATS); K.buf.clear(); K.buf.update({k: ([], [], []) for k in MATS})
        for f in parts: f()
        n.append(K.add_meshes(sc, name, srgb=True))
    r2 = lambda g: [[round(x, 2), round(y, 2)] for x, y in g.exterior.coords[:-1]]; P = lambda r: Polygon([K.game(*p) for p in r]).buffer(0)
    casa, sal, pas = P([S0, N0, N1, S1]), P(SALETA), P(gap[0]); c = V(*F.p(4.05, 0, 2.3)[:2]); pot = P([c + F.t * a + F.n * b for a, b in ((-1.25, -.55), (1.25, -.55), (1.25, .55), (-1.25, .55))])
    grow = lambda g, *o: max((lambda q: getattr(q, "geoms", [q]))(g.buffer(.6, join_style=2).difference(unary_union([x.buffer(.01) for x in o]))), key=lambda q: q.area)
    new = [{"name": NAME, "polygon": r2(grow(casa, sal, pas)), "solid": r2(casa)}, {"name": NAME + "_pas", "polygon": r2(pas.buffer(.05, join_style=2)), "solid": r2(pas), "slot": True},
           {"name": NAME + "_olivera", "polygon": r2(pot.buffer(.3, join_style=2)), "solid": r2(pot), "slot": True}, {"name": SAL, "polygon": r2(grow(sal, casa, pas)), "solid": r2(sal)}]
    foot["footprints"] = [f for f in foot["footprints"] if not re.match("%s|%s" % (NAME, SAL), f["name"])] + new
    sc.export(K.GLB); json.dump(foot, open(K.JSON, "w"), indent=1)
    print(f"Casa del Turisme {n[0]} triangles ({F.L:.2f} m de façana), Can Saleta {n[1]} ({np.linalg.norm(SALETA[1] - SALETA[0]):.2f} m). GLB {os.path.getsize(K.GLB) // 1024} KB")


if __name__ == "__main__":
    main()
