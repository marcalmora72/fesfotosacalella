#!/usr/bin/env python3
"""
Hospital Comarcal Sant Jaume de Calella (c. Sant Jaume, 209-217), amb la forma real: torre de maó amb el rètol, ala de pedra
clara sobre Urgències, cossos de maó, ala corba, centre de salut i la casa blanca antiga amb golfes de teula del carrer de
Sant Jaume. Al joc eren blocs d'oficines tots iguals.

Fonts (vegeu README.md):
  * planta: Catastro INSPIRE 1473424DG7017S, part per part;
  * alçades: LiDAR 1 m de l'ICGC 2021-2023 (torre 22,5 m, ala 18-21 m, ala corba 17 m, casa antiga 15,5 m);
  * cobertes: ortofoto vigent de l'ICGC;
  * façanes: dues captures de l'usuari i vistes públiques de Google Maps (juliol de 2022, febrer i abril de 2025), només com a
    referència visual (±0,4 m); cap textura conté píxels de fotografies.
PROVISIONAL: les façanes interiors (pati de serveis, ala corba) i els annexos de serveis del darrere; el dibuix del logotip és propi.

Ús (es pot tornar a executar):  python blender/heroes/hospital.py
"""
import json, os, re
import numpy as np, trimesh
from PIL import Image, ImageDraw
from shapely.geometry import Polygon
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
import llobet_guri as K
from llobet_guri import R, V, Wall, beam, flat, prism, quad, seg_arch
from casa_turisme import font

NAME = "Heroi_Hospital"
O = lambda x, y: V(471000 + x, 4607000 + y)
P_ = lambda *r: [O(a, b) for a, b in r]
BASE = 8.0


def tex_brick():
    im = K.noise_img(256, 256, (186, 136, 108), 7, 6); d = ImageDraw.Draw(im); rnd = np.random.default_rng(6)
    for j in range(16):
        for i in range(9):
            x = i * 32 + (j % 2) * 16; c = int(rnd.integers(-14, 12)); d.rectangle([x, j * 16, x + 31, j * 16 + 15], fill=(186 + c, 136 + c, 108 + c)); d.line([x, j * 16, x, j * 16 + 16], fill=(170, 134, 112), width=2)
        d.line([0, j * 16, 256, j * 16], fill=(170, 134, 112), width=2)
    return im


def tex_stone():        # aplacat clar, peces de 0,9 x 0,45 m
    im = K.noise_img(256, 256, (216, 204, 182), 5, 6); d = ImageDraw.Draw(im); rnd = np.random.default_rng(7)
    for j in range(8):
        for i in range(5):
            x = i * 64 + (j % 2) * 32; c = int(rnd.integers(-7, 7)); d.rectangle([x, j * 32, x + 63, j * 32 + 31], fill=(216 + c, 204 + c, 182 + c)); d.line([x, j * 32, x, j * 32 + 32], fill=(190, 178, 158))
        d.line([0, j * 32, 256, j * 32], fill=(190, 178, 158))
    return im


def tex_glazing(cols, rows, w=256, h=128, frame=(232, 232, 226), glass=(70, 84, 92), seed=1):
    im = Image.new("RGB", (w, h), glass); d = ImageDraw.Draw(im); rnd = np.random.default_rng(seed)
    for i in range(cols):
        for j in range(rows):
            c = int(rnd.integers(-12, 26)); x, y = i * w // cols, j * h // rows; d.rectangle([x, y, x + w // cols, y + h // rows], fill=tuple(int(np.clip(v + c, 0, 255)) for v in glass))
    d.polygon([(0, h), (w // 2, 0), (w * 3 // 4, 0), (w // 4, h)], fill=tuple(v + 18 for v in glass)); k = 5
    for i in range(cols + 1): x = min(i * w // cols, w - 3); d.rectangle([x - k // 2, 0, x + k // 2, h], fill=frame)
    for j in range(rows + 1): y = min(j * h // rows, h - 3); d.rectangle([0, y - k // 2, w, y + k // 2], fill=frame)
    return im


def tex_shutter():
    im = Image.new("RGB", (64, 128), (78, 92, 104)); d = ImageDraw.Draw(im)
    for y in range(6, 122, 6): d.line([6, y, 58, y], fill=(56, 68, 80), width=2)
    d.rectangle([0, 0, 63, 127], outline=(94, 108, 120), width=4); return im


def tex_louvre():
    im = Image.new("RGB", (64, 128), (214, 216, 214)); d = ImageDraw.Draw(im)
    for y in range(0, 128, 16): d.rectangle([0, y, 64, y + 5], fill=(166, 170, 170))
    return im


def tex_stripes():      # coberta de la sala: faixes en diagonal, clares i verdoses
    im = Image.new("RGB", (256, 256), (236, 234, 224)); d = ImageDraw.Draw(im)
    for k in range(-256, 256, 64): d.polygon([(k, 256), (k + 256, 0), (k + 280, 0), (k + 24, 256)], fill=(126, 130, 96))
    return im


def tex_lattice():      # gelosia de ceràmica del balustre del terrat
    im = Image.new("RGB", (64, 64), (146, 78, 58)); d = ImageDraw.Draw(im)
    for x in (4, 36): d.rectangle([x, 12, x + 22, 52], fill=(74, 46, 40))
    return im


def tex_logo():         # fulla sobre verd groguenc, dibuix propi
    im = Image.new("RGB", (128, 128), (206, 200, 66)); d = ImageDraw.Draw(im); d.ellipse([34, 22, 96, 78], outline=(90, 120, 52), width=5); d.line([40, 88, 86, 36], fill=(90, 120, 52), width=5); d.arc([4, 78, 124, 150], 200, 340, fill=(244, 244, 236), width=6); return im


MATS = {
    "maons": (tex_brick(), 1.5), "pedra": (tex_stone(), 3.6), "blanc": (K.noise_img(256, 256, (234, 230, 220), 4, 6), 5.0), "crema": (K.noise_img(256, 256, (206, 196, 176), 5, 6), 5.0), "formigo": (K.noise_img(256, 256, (178, 174, 164), 7, 6), 4.0),
    "franja": (tex_glazing(5, 1), None), "finestra": (tex_glazing(2, 1, 128, 128), None), "vidre_torre": (tex_glazing(3, 18, 192, 1024, seed=3), None), "vidre_sala": (tex_glazing(8, 1, 512, 128, glass=(74, 74, 72), seed=5), None), "vidre_blau": (tex_glazing(4, 5, 256, 256, (36, 70, 140), (92, 136, 160), 8), None), "porta": (tex_glazing(4, 1, 256, 160, (150, 154, 156), (52, 58, 62), 9), None),
    "porticons": (tex_shutter(), None), "gelosia_blanca": (tex_louvre(), 1.6), "faixes": (tex_stripes(), 10.0), "balustre": (tex_lattice(), .9), "logotip": (tex_logo(), None), "lletres": ((246, 246, 242), 0), "marc": ((236, 236, 230), 0), "capcal": ((206, 204, 196), 0),
    "terrat": (K.noise_img(256, 256, (146, 144, 138), 9, 5), 4.0), "terrat_vermell": (K.noise_img(256, 256, (196, 112, 82), 7, 5), 4.0), "claraboia": ((206, 190, 140), 0), "maquines": ((186, 192, 194), 0), "ferro": ((96, 102, 106), 0), "tanca": ((142, 152, 156), 0), "fosc": ((52, 54, 56), 0),
    "teulada": (K.tex_tile(), 3.0), "facana_motllura": ((150, 84, 58), 0), "teula_cantell": ((176, 104, 74), 0), "socol": (tex_brick(), 1.1),
}


def slope(a, b, c, d):
    """Pla de teulada: ràfec a-b i carener c-d (punts 3D), amb cantell."""
    a, b, c, d = (np.array(p, float) for p in (a, b, c, d)); l, s = np.linalg.norm(b - a), np.linalg.norm(d - a); uv = [(0, 0), (l / 3, 0), (l / 3, s / 3), (0, s / 3)]; pts = [a, b, c, d]
    if np.cross(b - a, d - a)[2] < 0: pts, uv = pts[::-1], uv[::-1]
    quad("teulada", *pts, uv=uv); quad("facana_motllura", *[p - (0, 0, .14) for p in pts][::-1])
    for i in range(4): p, q = pts[i], pts[(i + 1) % 4]; quad("teula_cantell", p - (0, 0, .14), q - (0, 0, .14), q, p)


def write(w, text, u, z, h, d=.12, mat="lletres"):
    """Lletres de relleu: contorns de la font, sense textura."""
    from matplotlib.font_manager import FontProperties
    from matplotlib.textpath import TextPath
    s = h / .73; tp = TextPath((0, 0), text, size=100, prop=FontProperties(fname=font(10).path)); area = Polygon()
    for r in tp.to_polygons(closed_only=True):
        if len(r) > 3: area = area.symmetric_difference(Polygon(r).buffer(0))
    for g in getattr(area, "geoms", [area]):
        g = g.simplify(1.2); f = lambda r: [(u + x * s / 100, z + y * s / 100) for x, y in r.coords]; w.face(Polygon(f(g.exterior), [f(i) for i in g.interiors]), mat, d=d)


def pane(w, u0, u1, z0, z1, mat="franja", depth=.18, shut=False, box=False, wallmat=None):
    """Forat de finestra; torna l'obertura i, si cal, hi posa porticons o caixa de persiana."""
    if shut:
        k = (u1 - u0) / 2
        for a, b in ((u0 - k * .9, u0), (u1, u1 + k * .9)): w.bar(a, b, z0, z1, .06, "ferro"); w.face(R(a, b, z0, z1), "porticons", d=.065, uv01=True)
    if box: w.bar(u0, u1, z1 - .45, z1, .02, "marc", d0=-.16)
    w.bar(u0 - .06, u1 + .06, z0 - .07, z0, .07, "marc" if mat == "franja" else "capcal"); return (R(u0, u1, z0, z1), depth, mat)


def block(ring, top, mat, roof="terrat", holes={}, skip=(), base=BASE, cap="capcal"):
    """Volum d'una part: parets (antihorari), ampit i coberta. `holes[i]` rep la paret i torna les obertures."""
    r = [np.array(p) for p in orient(Polygon(ring)).exterior.coords][:-1]
    k = next(i for i, p in enumerate(r) if np.allclose(p, ring[0])); r = r[k:] + r[:k]
    for i, (p, q) in enumerate(zip(r, r[1:] + r[:1])):
        if i in skip: continue
        w = Wall(p, q); f = holes.get(i, holes.get("tots")); w.wall(R(0, w.L, base, top), mat, f(w) if f else [])
        if cap: w.bar(-.05, w.L + .05, top - .1, top + .06, .05, cap, d0=-.25)
    flat(r, top - .02, roof); return r


# ------------------------------------------------------------------ torre i ala d'Urgències
def tower():
    ST, TOP = 23.8, 34.2
    ring = P_((370.5, 139.0), (367.6, 84.0), (385.7, 83.5), (388.6, 138.1)); cols = [48.5 - 3.45 * k for k in range(14)]
    w = Wall(ring[0], ring[1]); L = w.L
    low = [pane(w, u - 5.3, u, z0, z1) for u in (54.0 - 6.9 * np.arange(1, 7)) + 0 for z0, z1 in ((21.4, 22.8), (18.4, 19.5))] + [pane(w, 48.2, 53.6, 21.4, 22.8), (R(47.6, 53.4, 12, 19.3), .5, "porta")]
    w.wall(R(0, L, BASE, ST), "maons", low); w.wall(R(0, L, ST, TOP), "pedra", [pane(w, u - .8, u + .8, z - 1.75, z, "finestra", box=True) for u in cols for z in (32.7, 29.4, 26.2)])
    for u in 54.45 - 6.9 * np.arange(0, 8): w.bar(u - .3, u + .3, BASE, ST, .18, "maons")
    w.bar(0, L, TOP - .12, TOP + .08, .08, "capcal", d0=-.3)
    e = Wall(ring[2], ring[3]); e.wall(R(0, e.L, BASE, 36.4), "pedra", [pane(e, u - .8, u + .8, z - 1.75, z, "finestra", box=True) for u in np.arange(6, e.L - 1, 3.45) for z in (32.7, 29.6)]); e.bar(0, e.L, 36.3, 36.5, .06, "capcal", d0=-.3)
    n = Wall(ring[3], ring[0]); n.face(Polygon([(0, BASE), (n.L, BASE), (n.L, TOP), (10.8, TOP), (10.8, 36.9), (7.2, 36.9), (7.2, 35.8), (.3, 35.8), (.3, 36.4), (0, 36.4)]), "pedra")
    at = lambda s, t: ring[1] + (ring[2] - ring[1]) * s + (ring[0] - ring[1] + (ring[3] - ring[2] - ring[0] + ring[1]) * s) * t        # s: d'oest a est, t: cap a muntanya
    a, b = .40, .60; flat([at(0, 0), at(a, 0), at(a, 1), at(0, 1)], TOP - .05, "terrat"); flat([at(b, 0), at(1, 0), at(1, 1), at(b, 1)], 35.8, "terrat")
    ks = np.linspace(0, 1, 7); z = lambda k: 36.2 + .8 * np.sin(np.pi * k)                                     # claraboia de volta
    for p, q in zip(ks, ks[1:]): quad("claraboia", (*at(a + (b - a) * p, 0), z(p)), (*at(a + (b - a) * q, 0), z(q)), (*at(a + (b - a) * q, 1), z(q)), (*at(a + (b - a) * p, 1), z(p)))
    for s, f in ((a, 1), (b, -1)): Wall(*[at(s, 1), at(s, 0)][::f]).face(R(0, Wall(at(s, 1), at(s, 0)).L, TOP - .1 if f > 0 else 35.7, 36.25), "crema")
    # cap de maó, amb la tira de vidre i el rètol
    h = P_((369.9, 81.0), (385.5, 80.3), (385.8, 86.5), (370.2, 87.2)); T = 38.7; S = Wall(h[0], h[1]); L = S.L
    S.wall(R(0, L, BASE, T), "maons", [(R(5.0, 7.95, 16.6, 36.0), .15, "vidre_torre")]); S.bar(0, L, T - .1, T + .06, .05, "capcal", d0=-.25)
    for p, q in ((h[1], h[2]), (h[2], h[3]), (h[3], h[0])): w = Wall(p, q); w.face(R(0, w.L, BASE, T), "maons"); w.bar(0, w.L, T - .1, T + .06, .05, "capcal", d0=-.25)
    flat(h, T - .02, "terrat"); S.bar(1.6, 4.6, 33.1, 36.0, .15, "marc"); S.face(R(1.65, 4.55, 33.15, 35.95), "logotip", d=.16, uv01=True)
    for i, t in enumerate(("Hospital", "Comarcal", "Sant Jaume", "de Calella")): write(S, t, 8.75, 34.55 - i * 1.32, .84)
    c = O(369.7, 84.3); prism([c + V(np.cos(x), np.sin(x)) * (2.2, 2.7) for x in np.linspace(np.pi / 2, 3 * np.pi / 2, 9)], BASE, 35.0, "pedra")          # escala arrodonida
    m = O(378.5, 84.2); beam((*m, T), (*m, T + 5.5), .12, .12, "ferro"); beam((*(m - (1, 0)), T + 3.2), (*(m + (1, 0)), T + 3.2), .1, .1, "ferro")
    for dx in (-.9, .9): prism([m + V(dx, 0) + V(np.cos(x), np.sin(x)) * .35 for x in np.linspace(0, 2 * np.pi, 9)[:-1]], T + 2.7, T + 3.4, "marc", bottom=True)
    can = P_((367.9, 97.0), (365.0, 97.0), (364.4, 78.6), (380.0, 77.9), (380.0, 80.6), (367.2, 82.0)); prism(can, 20.0, 20.45, "capcal", bottom=True)          # marquesina
    W = Wall(can[1], can[2]); write(W, "URGÈNCIES", 5.0, 20.5, 1.35, d=-.3); Y = Wall(can[2], can[3]); write(Y, "URGÈNCIES", 1.2, 20.5, 1.35, d=-.3)
    for x, y in ((365.0, 79.4), (372.2, 78.7), (379.4, 78.5), (365.6, 96.2)): beam((*O(x, y), BASE), (*O(x, y), 20.0), .3, .3, "capcal")
    return [ring, h, can]


def middle():
    rows = lambda us, zs: lambda w: [pane(w, a, b, z0, z1) for a, b in us for z0, z1 in zs]
    def south(w):
        for z0, z1 in ((25.1, 25.75), (21.7, 22.3)): w.bar(.9, 6.9, z0, z1, .1, "marc")
        w.bar(8.2, 13.7, 17.9, 18.55, .1, "marc"); return rows([(8.15, 13.75)], [(24.2, 25.65), (20.7, 22.1)])(w)
    ring = P_((385.5, 80.3), (400.0, 79.7), (400.3, 86.4), (402.7, 136.9), (388.6, 138.1)); inner = lambda w: rows([(a, a + 4.6) for a in np.arange(2.5, w.L - 5, 6.2)], [(24.2, 25.7), (20.7, 22.1), (17.2, 18.6)])(w)
    block(ring, 26.9, "maons", holes={0: south, 2: inner}); up = P_((395.2, 84.5), (400.1, 84.3), (402.6, 136.8), (397.7, 137.2)); block(up, 28.6, "maons", base=26.5, cap="capcal")
    rnd = np.random.default_rng(2)
    for y in np.arange(100, 134, 4.2):                                                     # màquines de la coberta
        x = 390.0 + rnd.uniform(-.6, .6) + (y - 100) * .05; prism(P_((x, y), (x + 3.0, y), (x + 3.0, y + 2.6), (x, y + 2.6)), 26.8, 28.0 + rnd.uniform(0, .7), "maquines"); prism(P_((x + 6.3, y), (x + 9.2, y), (x + 9.2, y + 2.4), (x + 6.3, y + 2.4)), 28.5, 29.6 + rnd.uniform(0, .5), "maquines")
    link = P_((400.0, 82.4), (407.5, 82.1), (408.0, 86.0), (400.3, 86.4)); block(link, 26.3, "maons", holes={0: lambda w: rows([(.7, 6.4)], [(23.7, 25.2), (20.3, 21.7)])(w) + [(R(1.0, 6.2, 13.0, 17.4), .3, "porta")]})
    b = P_((407.2, 78.3), (418.9, 77.5), (420.1, 88.4), (408.5, 90.2)); T, Z = 32.3, 29.5
    for i in range(4):
        w = Wall(b[i], b[(i + 1) % 4]); u = (5.0, 0, w.L, w.L)[i]; band = R(u, w.L, Z, T) if u < w.L else Polygon(); hol = []
        if i == 0: hol = [pane(w, 4.5, 6.6, 27.6, 28.4)]
        if i == 1: hol = [pane(w, a, a + 1.6, z, z + 1.3, "finestra") for a in (2.0, 5.2, 8.2) for z in (26.4, 23.2)]
        w.wall(R(0, w.L, BASE, T).difference(band), "maons", hol)
        if u < w.L: w.wall(band, "crema", [pane(w, a, c, 30.45, 31.35) for a, c in (((5.2, 6.7), (7.5, 11.3)) if i == 0 else ((.8, 5.2), (6.0, w.L - .6)))]); w.bar(u, w.L + .15, Z, Z + .55, .15, "crema"); w.bar(u, w.L + .15, T - .5, T, .15, "crema")
        if i == 0: w.bar(w.L - .4, w.L, BASE, Z, .06, "crema")
        w.bar(0, w.L, T - .1, T + .06, .06, "capcal", d0=-.25)
    flat(b, T - .02, "terrat"); m = O(411, 84); beam((*m, T), (*m, T + 7), .1, .1, "ferro")
    for z in (3.6, 4.6, 5.6): beam((*(m - (.6, 0)), T + z), (*(m + (.6, 0)), T + z), .06, .06, "ferro")
    return [ring, link, b]


def hall():             # sala vidrada i menjador, davant dels cossos de maó
    r = P_((402.2, 59.8), (427.5, 57.7), (429.0, 74.5), (418.9, 77.6), (403.7, 78.4)); S = Wall(r[0], r[1]); L = S.L; G = 11.6
    S.wall(R(0, L, BASE, 16.3), "maons", [pane(S, a, a + .95, 14.05, 14.95, "finestra") for a in (2.9, 4.1, 5.3)] + [pane(S, a, a + 2.2, 13.5, 14.9, "franja") for a in (12.6, 15.8, 19.0, 22.2)]); S.bar(6.95, 9.1, 13.7, 14.95, .06, "marc")
    S.wall(R(0, G, 16.3, 19.8), "blanc", [(R(.85, G - .4, 16.38, 18.6), .2, "vidre_sala")]); S.face(R(G, L, 16.3, 20.3), "maons"); S.bar(G, L, 20.25, 20.4, .06, "capcal", d0=-.3); S.bar(-.1, G, 18.95, 19.15, .18, "marc"); S.bar(-.1, G, 19.7, 19.85, .25, "marc", d0=-.4)
    W = Wall(r[4], r[0]); W.face(R(0, W.L, BASE, 16.3), "maons"); W.wall(R(0, W.L, 16.3, 19.8), "blanc", [(R(W.L - 8.2, W.L - .6, 16.38, 18.6), .2, "vidre_sala"), (R(2.0, 7.6, 14.2 + 2.1, 18.6), .3, "porta")]); W.bar(0, W.L + .2, 19.7, 19.85, .25, "marc", d0=-.4)
    for i in (1, 2): w = Wall(r[i], r[i + 1]); w.face(R(0, w.L, BASE, 20.3), "maons")
    flat(r, 19.75, "terrat"); v = P_((403.4, 61.0), (418.6, 59.8), (419.8, 76.2), (404.8, 77.3))
    for i in range(4): w = Wall(v[i], v[(i + 1) % 4]); w.face(R(0, w.L, 19.7, 21.45), "gelosia_blanca"); w.bar(0, w.L, 21.4, 21.5, .05, "marc", d0=-.1)
    flat(v, 21.2, "faixes")
    for y in (62, 66.5, 71): prism(P_((421.2, y), (424.6, y), (424.6, y + 3.4), (421.2, y + 3.4)), 19.7, 21.6, "maquines")
    p = O(426.6, 60.2); prism([p + V(np.cos(x), np.sin(x)) * .38 for x in np.linspace(0, 2 * np.pi, 11)[:-1]], BASE, 23.4, "ferro")
    c = P_((396.8, 66.4), (402.6, 66.0), (403.4, 75.6), (397.6, 76.0)); prism(c, 18.05, 18.6, "marc", bottom=True)
    for x, y in ((397.4, 67.1), (398.1, 75.2)): beam((*O(x, y), BASE), (*O(x, y), 18.1), .35, .35, "marc")
    return [r]


def curved():           # ala corba, amb terrat de rajola vermella
    ring = P_((408.5, 90.2), (404.9, 90.8), (406.5, 99.0), (408.8, 106.8), (411.5, 105.9), (416.0, 117.2), (413.3, 118.4), (416.8, 125.3), (421.3, 133.0), (427.0, 129.0), (431.5, 135.5), (438.1, 130.7), (431.8, 120.8), (427.1, 111.9), (423.0, 100.7), (420.1, 88.4)); T = 29.5
    def windows(w):
        if w.L < 4: return []
        n = max(1, int(w.L // 3.6)); s = w.L / n
        return [pane(w, s * i + .7, s * (i + 1) - .7, z, z + 1.5, "finestra") for i in range(n) for z in (27.0, 23.9, 20.8, 17.7)]
    r = block(ring, T, "maons", roof="terrat_vermell", holes={"tots": windows})
    for p, q in zip(r, r[1:] + r[:1]):
        w = Wall(p, q)
        for z in (T - .35, 26.2, 23.1, 20.0): w.bar(-.12, w.L + .12, z, z + .4, .14, "crema")
    for x, y in ((411, 95), (413, 103), (416, 109), (421, 117), (425, 124), (430, 130)): prism(P_((x, y), (x + 1.3, y), (x + 1.3, y + 1.3), (x, y + 1.3)), T - .1, T + .35, "marc")
    return [ring]


def clinic():           # centre de salut: cos baix amb la claraboia triangular
    T = 21.4; ring = P_((431.9, 87.3), (441.5, 89.0), (455.3, 87.6), (455.7, 94.6), (461.1, 98.0), (440.0, 129.9), (438.9, 131.5), (432.3, 121.6), (428.3, 114.4), (423.0, 100.7), (420.1, 88.6))
    block(ring, T, "crema", holes={3: lambda w: [(R(.3, w.L - .3, 9.6, T - .3), .1, "vidre_blau")], 2: lambda w: [(R(.3, w.L - .3, 9.6, T - .3), .1, "vidre_blau")]})
    e = Wall(ring[4], ring[5]); n = 5
    for i in range(n): u = i * e.L / n; e.bar(u, u + 5.3, BASE, T + 1.1 - i * .25, 1.5, "crema"); e.bar(u - .06, u + 5.36, T + 1.05 - i * .25, T + 1.2 - i * .25, 1.56, "capcal")
    a = P_((435.7, 117.4), (429.8, 102.7), (447.6, 100.9)); c = (*(sum(a) / 3), 24.0)
    for p, q in zip(a, a[1:] + a[:1]):
        K.emit("vidre_blau", [(*p, T), (*q, T), c], ((0, 1, 2),), [(0, 0), (1, 0), (.5, 1)])
        for k in np.linspace(0, .75, 4): s = np.array([*p, T]) * (1 - k) + np.array(c) * k; t = np.array([*q, T]) * (1 - k) + np.array(c) * k; beam(s, t, .09, .09, "tanca")
        beam((*p, T), c, .12, .12, "tanca")
    c = O(458.4, 89.3); prism([c + V(np.cos(x), np.sin(x)) * 2.5 for x in np.linspace(0, 2 * np.pi, 19)[:-1]], BASE, 23.7, "crema", top="terrat")
    return [ring, e_ring(e)]


def e_ring(e): return [V(*e.p(u, 0, d)[:2]) for u, d in ((0, 1.5), (e.L, 1.5), (e.L, 0), (0, 0))]


# ------------------------------------------------------------------ casa blanca antiga del carrer de Sant Jaume
def bay(w, c, half, z0, z1, d=1.0):
    """Tribuna de tres cares amb mènsules i teulada."""
    pts = [w.p(c + u, 0, o)[:2] for u, o in ((-half, 0), (-half * .62, d), (half * .62, d), (half, 0))]; pts = [V(*p) for p in pts]
    prism(pts, z0, z0 + .22, "capcal", bottom=True); sill = z0 + 1.35; top = z1 - .35
    for p, q in zip(pts, pts[1:]): f = Wall(p, q); f.wall(R(0, f.L, z0 + .22, z1), "blanc", [(R(.14, f.L - .14, sill, top), .1, "finestra" if f.L < 1.6 else "franja")]); f.bar(-.05, f.L + .05, sill - .1, sill, .08, "facana_motllura"); f.bar(-.08, f.L + .08, z1 - .05, z1 + .1, .14, "capcal")
    m = lambda u, o, z: (*w.p(c + u, 0, o)[:2], z); h = half; zt = z1 + .75
    slope(m(-h * .62 - .1, d + .25, z1 + .08), m(h * .62 + .1, d + .25, z1 + .08), m(h * .5, 0, zt), m(-h * .5, 0, zt))
    for f in (1, -1): K.emit("teulada", [m(f * (h + .25), 0, z1 + .08), m(f * (h * .62 + .1), d + .25, z1 + .08), m(f * h * .5, 0, zt)], ((0, 1, 2), (0, 2, 1)), [(0, 0), (.4, 0), (.2, .4)])
    for u in (-half * .5, half * .5):
        for k in range(3): w.bar(c + u - .13, c + u + .13, z0 - .3 * (k + 1), z0 - .3 * k, d * (.85 - .27 * k), "capcal")


def old_house():
    C = 20.6                                                                              # cornisa
    body = P_((437.8, 72.9), (438.6, 79.2), (463.7, 76.7), (469.0, 86.2), (441.5, 89.2), (431.9, 87.3), (430.9, 80.3), (428.8, 80.6), (428.1, 75.8), (434.6, 73.3))
    def south(w):
        o = [pane(w, a, b, 17.15, 19.1, "finestra", shut=s) for a, b, s in ((3.4, 4.5, 1), (6.2, 7.4, 0), (12.3, 13.4, 1), (16.1, 17.4, 0), (19.2, 20.2, 1), (22.8, 24.0, 1))]
        o += [pane(w, a, b, 13.6, 15.2, "finestra", shut=s) for a, b, s in ((3.4, 4.5, 1), (6.2, 7.4, 0), (16.1, 17.4, 0), (19.0, 20.4, 0), (22.4, 23.8, 0))] + [pane(w, 8.4, 9.0, 17.9, 18.4, "fosc"), pane(w, 18.1, 18.6, 17.9, 18.4, "fosc"), pane(w, 19.6, 20.8, 10.6, 12.4, "porticons"), pane(w, 13.6, 14.6, 10.4, 12.4, "finestra")]
        bay(w, 10.2, 1.45, 12.9, 15.7, 1.1); return o
    east = lambda w: [pane(w, .8, 2.4, z, z + 1.4, "finestra") for z in (17.4, 13.8)] + [pane(w, 2.9, 6.0, z, z + 1.4) for z in (17.4, 13.8)]
    def street(w):
        for c in (2.75, 9.05): bay(w, c, 2.2, 14.5, 17.75, 1.15)
        for u0, u1 in ((1.6, 4.6),): w.bar(u0 - .25, u1 + .25, 12.0, 12.25, .1, "capcal"); w.bar(u0 - .25, u0, BASE, 12.0, .06, "capcal"); w.bar(u1, u1 + .25, BASE, 12.0, .06, "capcal")
        q = lambda r: Polygon([(3.1 + r * np.cos(x), 13.2 + r * np.sin(x)) for x in np.linspace(0, 2 * np.pi, 21)[:-1]]); w.face(q(.78), "capcal", [q(.55)], d=.06); w.bar(5.4, 6.0, 10.4, 11.0, .04, "tanca")
        return [pane(w, c - 1.0, c + 1.0, 18.95, 21.0 - .5, "porticons") for c in (2.85, 9.25)] + [(q(.55), .2, "fosc"), (R(7.2, 10.85, BASE, 13.0), 3.2, "vidre_blau")]
    north = lambda w: [pane(w, a, a + 1.1, z, z + 1.6, "finestra") for a in (2.5, 6.0, 9.5) for z in (17.2, 13.6)]
    block(body, C, "blanc", roof="terrat_vermell", holes={0: east, 1: south, 2: street, 3: north}, cap=None)
    for p, q in ((0, 1), (1, 2), (2, 3), (3, 4)): w = Wall(body[p], body[q]); w.bar(-.1, w.L + .1, C - .25, C, .22, "capcal", d0=-.05); w.bar(-.05, w.L + .05, C - .5, C - .38, .1, "capcal")
    E1, E2 = O(454.6, 77.6), O(455.6, 87.7)                                                # ampits del terrat del carrer
    for p, q, z in ((E1, body[2], 21.7), (body[2], body[3], 22.9), (body[3], E2, 21.7)):
        w = Wall(p, q); w.face(R(0, w.L, C, z), "blanc"); w.bar(-.05, w.L + .05, z, z + .12, .1, "capcal", d0=-.35); i = Wall(w.p(w.L, 0, -.28)[:2], w.p(0, 0, -.28)[:2]); i.face(R(0, i.L, C, z), "blanc")
    F = Wall(body[2], body[3]); c = F.L / 2; F.bar(c - .55, c + .55, 22.9, 23.9, 0, "blanc", d0=-.5); prism([V(*F.p(c + u, 0, d)[:2]) for u, d in ((-.65, .1), (.65, .1), (.65, -.6), (-.65, -.6))], 23.9, 24.05, "capcal"); beam(F.p(c, 24.0, -.25), F.p(c, 25.0, -.25), .14, .14, "capcal")
    # golfes de l'ala del pati, amb la filera de finestres i la teulada a dues aigües
    a = P_((437.9, 79.3), (455.2, 77.6), (456.0, 87.3), (432.0, 87.3), (431.2, 79.9)); w = Wall(a[0], a[1]); w.wall(R(0, w.L, C, 23.35), "blanc", [pane(w, u, u + 1.7, 21.45, 23.0, "franja", depth=.1) for u in 2.2 + 2.45 * np.arange(6)])
    m = lambda p, q, z: (*((p + q) / 2), z)
    e = Wall(a[1], a[2]); e.face(Polygon([(0, C), (e.L, C), (e.L, 23.4), (e.L * .45, 25.15), (0, 23.35)]), "blanc"); n = Wall(a[2], a[3]); n.face(R(0, n.L, C, 23.4), "blanc")
    k = lambda p, z: (*p, z); s0, s1, n0, n1 = O(430.3, 79.4), O(455.7, 77.0), O(431.2, 88.0), O(456.4, 87.9); r0, r1 = s0 + (n0 - s0) * .45, s1 + (n1 - s1) * .45
    slope(k(s0, 23.25), k(s1, 23.25), k(r1, 25.2), k(r0, 25.2)); slope(k(n1, 23.3), k(n0, 23.3), k(r0, 25.2), k(r1, 25.2))
    # ala del costat de mar: terrat amb balustre, golfes i teulada d'un sol pendent
    y = P_((427.5, 57.7), (434.9, 56.7), (436.9, 73.1), (437.8, 72.9), (438.0, 75.0), (428.4, 76.5))
    side = lambda w: [pane(w, a_, a_ + 1.05, 17.1, 18.9, "finestra", shut=1) for a_ in (3.2, 9.4)] + [pane(w, 6.6, 7.2, 18.0, 18.7, "fosc"), pane(w, 14.0, 15.0, 13.5, 14.6, "finestra")] + [pane(w, a_, a_ + 1.0, 13.3, 14.6, "finestra") for a_ in (3.2, 6.4, 9.4)]
    block(y, C - .4, "blanc", roof="terrat_vermell", holes={1: side}, cap=None)
    for i in (0, 1): w = Wall(y[i], y[i + 1]); w.bar(-.1, w.L + .1, C - .55, C - .35, .2, "teula_cantell")
    B = Wall(y[1], y[2]); z0 = C - .4                                                     # balustre de ceràmica
    for i in range(5): u = i * B.L / 5; B.bar(u, u + .4, z0, z0 + 1.15, 0, "blanc", d0=-.3); B.bar(u + .4, u + B.L / 5, z0 + .15, z0 + .95, -.05, "blanc", d0=-.2); B.face(R(u + .45, u + B.L / 5 - .05, z0 + .2, z0 + .9), "balustre", d=-.04)
    B.bar(0, B.L, z0 + 1.1, z0 + 1.25, .03, "teula_cantell", d0=-.35); s = Wall(O(432.5, 57.05), y[1]); s.bar(0, s.L, z0, z0 + 1.15, 0, "blanc", d0=-.2)
    g = P_((427.5, 57.7), (432.5, 57.02), (435.2, 78.5), (428.4, 79.0)); w = Wall(g[0], g[1]); w.face(Polygon([(0, z0), (w.L, z0), (w.L, 23.9), (0, 22.5)]), "blanc"); w = Wall(g[1], g[2]); w.wall(R(0, w.L, z0, 23.8), "blanc", [pane(w, a_, a_ + 1.5, 21.4, 23.0, "finestra") for a_ in (3, 6.5, 10, 13.5)]); w = Wall(g[3], g[0]); w.face(R(0, w.L, z0, 22.5), "blanc")
    slope((*O(427.2, 57.3), 22.5), (*O(428.0, 79.5), 22.5), (*O(435.5, 78.9), 24.05), (*O(432.8, 56.6), 24.05))
    return [body, y]


def street_front():     # casa baixa, mur i porta del pati
    A, B = P_((440.95, 53.4), (451.6, 64.0)); w = Wall(A, B); L = w.L; U = 4.05; dep = 3.4
    grid = lambda a, b, z0, z1: [beam(w.p(u, z0, -.02), w.p(u, z1, -.02), .03, .03, "ferro") for u in np.linspace(a + .1, b - .1, 5)]
    low = [(R(a, a + .85, 11.25, 12.47), .18, "fosc") for a in (.95, 2.55)]; arcs = [(seg_arch(a, a + .55, 11.2, 12.5, .27), .2, "fosc") for a in (4.5, 5.6, 6.5)] + [(R(9.85, 10.4, 11.25, 12.4), .15, "finestra")]
    w.wall(R(0, U, BASE, 14.8), "blanc", low); w.wall(R(U, L, BASE, 13.0), "blanc", arcs)
    for a in (.95, 2.55): grid(a, a + .85, 11.25, 12.47); w.bar(a - .05, a + .9, 11.17, 11.25, .06, "teula_cantell")
    for a in (4.5, 5.6, 6.5): grid(a, a + .55, 11.2, 12.45)
    w.bar(1.0, 3.2, 14.18, 14.55, .02, "teula_cantell"); w.face(R(1.05, 3.15, 14.2, 14.53), "balustre", d=.03); w.bar(0, L, BASE, 10.0, .05, "socol"); w.bar(-.05, U, 14.75, 14.88, .06, "capcal", d0=-.3)
    p = lambda u, d: V(*w.p(u, 0, d)[:2])
    for a, b, z in ((p(L, 0), p(L, -dep), 13.9), (p(L, -dep), p(0, -dep), 14.0), (p(0, -dep), p(0, 0), 14.8)): Wall(a, b).face(R(0, Wall(a, b).L, BASE, z), "blanc")
    flat([p(0, 0), p(U, 0), p(U, -dep), p(0, -dep)], 14.7, "terrat_vermell"); slope(w.p(U, 13.0, .35), w.p(L + .2, 13.0, .35), w.p(L + .2, 14.25, -dep), w.p(U, 14.25, -dep)); t = Wall(p(U, -dep), p(U, 0)); t.face(R(0, t.L, 12.9, 14.8), "blanc", d=-.01); Wall(p(U, 0), p(U, -dep)).face(R(0, dep, 12.9, 14.8), "blanc")
    g = O(457.9, 70.5); m = Wall(B, g); m.face(R(0, m.L, BASE, 10.9), "blanc"); m.bar(0, m.L, BASE, 9.75, .05, "socol"); m.bar(0, m.L, 10.9, 11.1, .06, "socol", d0=-.35); Wall(g, B).face(R(0, m.L, BASE, 10.9), "blanc", d=.28)
    for u in np.linspace(.1, m.L - .1, 24): beam(m.p(u, 11.1, -.15), m.p(u, 12.6, -.15), .035, .035, "tanca")
    for z in (11.2, 11.9, 12.6): beam(m.p(0, z, -.15), m.p(m.L, z, -.15), .05, .05, "tanca")
    E = O(463.6, 76.5); q = Wall(g, E); prism([V(*q.p(u, 0, d)[:2]) for u, d in ((0, .25), (.6, .25), (.6, -.35), (0, -.35))], BASE, 11.9, "socol", top="blanc")          # porta corredissa
    q.bar(.6, q.L, 9.0, 10.9, -.05, "tanca", d0=-.12)
    for z in np.arange(9.2, 10.9, .24): q.bar(.6, q.L, z, z + .03, -.02, "ferro", d0=-.05)
    for u in np.linspace(.7, q.L - .1, 22): beam(q.p(u, 10.9, -.08), q.p(u, 12.5, -.08), .035, .035, "tanca")
    q.bar(0, q.L, 12.5, 12.75, .08, "tanca", d0=-.15)
    lowa = P_((436.2, 67.4), (444.2, 66.4), (444.5, 68.4), (447.6, 68.1), (448.7, 78.3), (438.6, 79.2), (437.8, 72.9), (436.9, 73.1)); block(lowa, 12.9, "blanc", roof="blanc", holes={0: lambda w_: [pane(w_, 1, 2.4, 10.7, 12.1, "finestra"), pane(w_, 4.5, 6.5, 9.0, 12.1, "porta")], 3: lambda w_: [pane(w_, a_, a_ + 1.6, 10.7, 12.0, "finestra") for a_ in (1.2, 4, 6.8)]})
    s = Wall(O(434.9, 56.9), A); s.face(R(0, s.L, BASE, 13.6), "formigo"); s.bar(0, s.L, 13.6, 13.75, .08, "capcal", d0=-.3); Wall(A, O(434.9, 56.9)).face(R(0, s.L, BASE, 13.6), "formigo", d=.28)
    return [[A, B, g, E, O(448.7, 78.3), O(436.9, 73.1), O(434.9, 56.9)]]


def services():         # annexos del darrere, volums simples
    out = []
    for r, h, m in ((P_((373.8, 138.9), (377.4, 138.7), (388.6, 138.1), (390.9, 138.0), (391.3, 146.8), (374.3, 147.6)), 6.0, "maons"), (P_((419.9, 141.8), (397.1, 151.0), (402.0, 162.9), (424.1, 153.9)), 4.6, "capcal"), (P_((394.5, 158.1), (390.4, 152.6), (386.5, 153.4), (398.0, 168.5), (399.5, 167.5)), 3.4, "maons"), (P_((408.4, 165.3), (410.1, 170.0), (414.7, 168.2), (415.9, 166.3), (414.5, 162.8)), 3.4, "formigo")):
        g = [K.ground(tuple(p)) for p in r]; block(r, max(g) + h, m, base=min(g) - 1); out.append(r)
    for i in range(3): c = O(402.5 + i * 6.2, 154.5 - i * 2.5); z = max(K.ground(tuple(p)) for p in P_((419.9, 141.8), (402, 162.9), (424.1, 153.9), (397.1, 151))) + 4.5; prism([c + V(a, b) for a, b in ((0, 0), (4, -1.6), (5, .9), (1, 2.5))], z, z + 1.3, "maquines")
    return out


def main():
    sc = trimesh.load(K.GLB); foot = json.load(open(K.JSON)); own = re.compile(r"^Hero_%s_" % NAME)
    for node in [n for n in sc.graph.nodes_geometry if own.match(n)]: sc.graph.transforms.remove_node(node)
    for g in [g for g in sc.geometry if own.match(g)]: sc.geometry.pop(g)
    K.MATS.clear(); K.MATS.update(MATS); K.buf.clear(); K.buf.update({k: ([], [], []) for k in MATS})
    rings = tower() + middle() + hall() + curved() + clinic() + old_house() + street_front(); back = services(); n = K.add_meshes(sc, NAME, srgb=True)
    r2 = lambda g: [[round(x, 2), round(y, 2)] for x, y in g.exterior.coords[:-1]]; P = lambda r: Polygon([K.game(*p) for p in r]).buffer(0)
    big = lambda g: max(getattr(g, "geoms", [g]), key=lambda x: x.area)
    solid = big(unary_union([P(r).buffer(.05, join_style=2) for r in rings + back[:1]]).buffer(.3, join_style=2).buffer(-.3, join_style=2)); solid = Polygon(solid.exterior)
    others = unary_union([Polygon(f.get("solid") or f["polygon"]) for f in foot["footprints"] if not f["name"].startswith(NAME)])
    rear = [P(r) for r in back[1:]]; cover = big(unary_union([solid] + rear).buffer(6, join_style=2).buffer(-4.8, join_style=2).difference(others.buffer(.02)))
    foot["footprints"] = [f for f in foot["footprints"] if not f["name"].startswith(NAME)] + [{"name": NAME, "polygon": r2(Polygon(cover.exterior)), "solid": r2(solid)}] + [{"name": f"{NAME}_servei{i}", "polygon": r2(p), "solid": r2(p)} for i, p in enumerate(rear)]
    sc.export(K.GLB); json.dump(foot, open(K.JSON, "w"), indent=1)
    print(f"Hospital: {n} triangles. GLB {os.path.getsize(K.GLB) // 1024} KB")


if __name__ == "__main__":
    main()
