#!/usr/bin/env python3
"""
Els Filipinos (Francesc de Paula Sellés, a partir de 1902) amb la forma real: la casa del c. Jovara, 166 i, a l'altra banda
del jardí, el pavelló de mar del c. Anselm Clavé, 86. Al joc hi havia un bloc de quatre plantes i el pavelló no hi era.

Fonts (vegeu README.md):
  * planta: Catastro INSPIRE, 1870204DG7017S (parts 1 a 4), EPSG:25831;
  * alçades sobre el carrer: LiDAR 1 m de l'ICGC 2021-2023 (terrat 12,6 m, capcer 13,8 m, cos alt 15,6 m; pavelló 5-6 m);
  * façanes: fitxa 96351 de patrimonicultural.diba.cat, les seves tres fotos i una de l'usuari (només com a referència
    visual: mides preses sobre les fotos, ±0,3 m; cap textura conté píxels de fotografies).
PROVISIONAL (no surt a cap foto): darrere de la casa, cos alt del terrat i cara del pavelló que dona al jardí.

Ús (es pot tornar a executar):  python blender/heroes/filipinos.py
"""
import json, math, os, re
import numpy as np, trimesh
from PIL import Image, ImageDraw, ImageFont
from shapely.geometry import Point, Polygon
from shapely.ops import unary_union
import llobet_guri as K
from llobet_guri import R, V, Wall, beam, ground, prism, quad

NAME, PAV = "Heroi_Filipinos", "Heroi_FilipinosPavello"
P_ = lambda *r: [V(471000 + a, 4606000 + b) for a, b in r]
CASA = P_((758.74, 921.32), (752.95, 918.80), (761.78, 901.56), (767.01, 904.05), (763.43, 911.53), (762.17, 910.93), (760.28, 914.95), (761.54, 915.49))
ALT = P_((764.85, 908.58), (763.43, 911.53), (760.08, 909.93), (761.53, 907.07)); BAIX = P_((763.01, 899.17), (768.15, 901.67), (767.01, 904.05), (761.78, 901.56))
PAVELLO = P_((775.56, 873.98), (780.83, 876.33), (778.14, 881.62), (772.90, 879.31), (773.59, 877.93))
TERRAT, CAP = 12.6, 13.45
STONE, IRON, SALMON, GREEN = (178, 158, 136), (40, 40, 44), (232, 172, 134), (170, 201, 180)


def curl(d, pts, col, w): d.line([tuple(p) for p in pts], fill=col, width=w, joint="curve")


def spiral(cx, cy, r, a0, turn, n=22, end=.25):
    return [(cx + r * (1 - (1 - end) * t) * math.cos(a0 + turn * t), cy + r * (1 - (1 - end) * t) * math.sin(a0 + turn * t)) for t in np.linspace(0, 1, n)]


def tex_sgraffito():     # esgrafiat floral, 0,9 × 0,9 m
    im = K.noise_img(384, 384, SALMON, 3, 5); lo, hi = Image.new("RGBA", (1152, 1152)), (250, 208, 176, 255); d = ImageDraw.Draw(lo)
    for off, col in ((5, (176, 112, 82, 255)), (0, hi)):
        for gx in range(3):
            for gy in range(3):
                for sx, sy in ((0, 0), (.5, .5)):
                    x, y = (gx + sx) * 384 + off, (gy + sy) * 384 + off
                    curl(d, [(x, y + 150), (x, y - 60)], col, 7)
                    for s in (-1, 1):
                        curl(d, spiral(x + s * 62, y + 40, 62, math.pi if s > 0 else 0, s * 5.2), col, 7); curl(d, spiral(x + s * 44, y - 76, 44, math.pi if s > 0 else 0, s * -4.4), col, 6)
                    for k in range(5): a = -math.pi / 2 + (k - 2) * .62; d.ellipse([x + 34 * math.cos(a) - 15, y - 62 + 34 * math.sin(a) - 15, x + 34 * math.cos(a) + 15, y - 62 + 34 * math.sin(a) + 15], outline=col, width=6)
    c = lo.crop((384, 384, 768, 768)); im.paste(c, (0, 0), c.getchannel("A").point(lambda v: int(v * .75))); return im


def tex_slabs():         # lloses de la planta baixa, 2 × 2 m
    im = K.noise_img(256, 256, (216, 200, 160), 3, 5); d = ImageDraw.Draw(im, "RGBA")
    for r in range(3):
        y = r * 85; d.line([0, y, 256, y], fill=(150, 130, 92, 130), width=2)
        for k in range(3): x = (k + .5 * (r % 2)) * 128; d.line([x, y, x, y + 85], fill=(150, 130, 92, 110), width=2)
    return im


def tex_shutter(col=(176, 194, 172), leaves=2):
    im = Image.new("RGB", (64 * leaves, 256), col); d = ImageDraw.Draw(im); dk = tuple(int(c * .62) for c in col); lt = tuple(min(255, int(c * 1.1)) for c in col)
    for i in range(leaves):
        x = i * 64
        for y in range(10, 248, 8): d.line([x + 9, y, x + 55, y], fill=dk, width=3)
        d.rectangle([x + 2, 0, x + 61, 255], outline=lt, width=6); d.rectangle([x + 2, 122, x + 61, 130], fill=lt); d.line([x, 0, x, 256], fill=dk, width=3)
    return im


def tex_wood_door():     # porta de roure amb la flor calada
    im = K.noise_img(192, 384, (134, 82, 46), 4, 6); d = ImageDraw.Draw(im); k = (74, 40, 22)
    for i in range(2):
        x = i * 96; d.rectangle([x + 5, 6, x + 90, 378], outline=k, width=3)
        for y in range(30, 90, 26):
            for q in (26, 48, 70): d.ellipse([x + q - 7, y, x + q + 7, y + 14], outline=k, width=3); d.line([x + q, y + 14, x + q, y + 26], fill=k, width=3)
        for q in range(16, 90, 15): d.line([x + q, 122, x + q, 300], fill=k, width=2)
        d.rectangle([x + 14, 316, x + 82, 366], outline=k, width=3)
    return im


def tex_window():        # finestral de fusta fosca i vidre
    im = Image.new("RGB", (192, 384), (44, 50, 58)); d = ImageDraw.Draw(im); w = (96, 56, 34)
    d.polygon([(0, 190), (192, 70), (192, 130), (0, 250)], fill=(66, 78, 92))
    for x in (0, 88, 180): d.rectangle([x, 0, x + 12, 384], fill=w)
    for y in (0, 96, 300, 372): d.rectangle([0, y, 192, y + 12], fill=w)
    d.rectangle([0, 312, 192, 384], fill=w); return im


# ------------------------------------------------------------------ pavelló: contorn i esgrafiat (metres; u des del cantó de ponent)
CASA_W = Wall(CASA[0], CASA[1]); W = CASA_W.L; Z0 = ground(CASA_W.p(W / 2, 0, .5)[:2])
PAV_W = Wall(PAVELLO[0], PAVELLO[1]); PW = PAV_W.L; PC = PW / 2; Z1 = ground(PAV_W.p(PC, 0, .5)[:2]); B = -.6
_half = [(2.42, 6.13), (2.2, 6.2), (2.0, 6.26), (1.86, 6.16), (1.84, 5.95), (1.88, 5.72), (1.84, 5.46), (1.7, 5.3), (1.52, 5.25), (1.34, 5.36), (1.2, 5.58), (1.0, 5.74), (.75, 5.83), (.4, 5.9), (0, 5.93)]
CREST = [(PC - a, z) for a, z in _half] + [(PC + a, z) for a, z in _half[-2::-1]]
D0, D1, DH = PC - .69, PC + .69, 3.53                                    # porta
J = .5                                                                   # brancals de pedra


def side_window(s):      # mig arc a cada costat de la porta
    a, b = .69 + J, 1.95; c = [(a, 1.12), (b, 1.12), (b, 2.55)] + [(a + (b - a) * math.cos(t), 2.55 + .95 * math.sin(t)) for t in np.linspace(.2, math.pi / 2, 7)]
    return Polygon([(PC + s * u, z) for u, z in c]).buffer(0)


ARCH = unary_union([side_window(-1), side_window(1), R(D0 - J, D1 + J, .2, 3.55)]).buffer(.2, quad_segs=4)
PAV_OUT = Polygon([(0, B), (PW, B), (PW, 6.08)] + CREST[::-1] + [(0, 6.08)])
FIELD = Polygon([(.3, 1.0), (PW - .3, 1.0), (PW - .3, 6.05)] + CREST[::-1] + [(.3, 6.05)]).buffer(0).difference(ARCH).difference(R(D0 - J, D1 + J, 0, 3.98))


def tex_pavilion():
    x0, z0, x1, z1 = PAV_OUT.bounds; S = 170; w, h = round((x1 - x0) * S), round((z1 - z0) * S); px = lambda u, z: ((u - x0) * S, (z1 - z) * S)
    im = K.noise_img(w, h, (222, 192, 160), 3, 6); d = ImageDraw.Draw(im)
    d.rectangle([*px(0, 1.0), *px(PW, B)], fill=(216, 176, 158))
    for a in (0, PW - .3): d.rectangle([*px(a, 6.4), *px(a + .3, 1.0)], fill=(204, 172, 140))
    g = K.noise_img(w, h, GREEN, 3, 5); e = ImageDraw.Draw(g); hi, dk = (214, 224, 196), (126, 168, 146)
    for r, z in enumerate(np.arange(3.96, 6.4, .66)):                     # palmells en portell, de baix a dalt
        for c in range(-6, 7):
            u = PC + (c + .5 * (r % 2)) * .66; X, Y = px(u, z)
            for off, col, k in ((4, dk, 5), (0, hi, 5)):
                curl(e, [(X + off, Y + off), (X + off, Y - 92 + off)], col, k)
                for s in (-1, 1):
                    for m, (ex, ey) in enumerate(((22, 104), (40, 88), (54, 62), (54, 30))):
                        curl(e, [(X + off + s * ex * t ** 1.7, Y + off - ey * (1 - (1 - t) ** 1.8) - 4) for t in np.linspace(0, 1, 9)], col, k - (m > 1))
    for s in (-1, 1):                                                    # tiges llargues que baixen pels costats
        for q in range(4):
            u0 = PW / 2 + s * (PW / 2 - .34 - q * .07); pts = [px(u0 - s * (.5 * max(0, (z - 2.6) / 1.4) ** 2 + .16 * max(0, (1.5 - z)) ** 2), z) for z in np.linspace(1.05, 3.9, 26)]
            curl(e, [(a + 3, b + 3) for a, b in pts], dk, 5); curl(e, pts, hi, 5)
    m = Image.new("L", (w, h), 0); md = ImageDraw.Draw(m)
    for q in getattr(FIELD, "geoms", [FIELD]): md.polygon([px(*p) for p in q.exterior.coords], fill=255)
    im.paste(g, (0, 0), m)
    a, b = px(PC - .1, 4.2); d.rectangle([a, b, a + 34, b + 27], fill=(238, 238, 232), outline=(60, 70, 110)); d.text((a + 17, b + 14), "86", fill=(30, 40, 90), anchor="mm", font=ImageFont.load_default(20))
    return im


def tex_boards():
    im = K.noise_img(192, 384, (164, 192, 168), 4, 6); d = ImageDraw.Draw(im)
    for x in range(0, 192, 24): d.line([x, 0, x, 384], fill=(112, 142, 120), width=2)
    d.line([96, 0, 96, 384], fill=(66, 88, 74), width=5)
    for x in (82, 110): d.ellipse([x - 4, 218, x + 4, 238], fill=(50, 56, 52))
    return im


MATS = {
    "esgrafiat": (tex_sgraffito(), .9), "lloses": (tex_slabs(), 2.0), "pedra": (K.noise_img(256, 256, STONE, 5, 8), 3.0), "pedra_fosca": ((122, 112, 102), 0), "capcer": (K.noise_img(256, 256, (212, 178, 150), 4, 7), 3.0),
    "porticons": (tex_shutter(), None), "porticons_4": (tex_shutter(leaves=4), None), "porta": (tex_wood_door(), None), "finestral": (tex_window(), None), "ferro": (IRON, 0), "ampit": ((178, 96, 66), 0),
    "pavello": (tex_pavilion(), None), "pavello_porta": (tex_boards(), None), "pavello_pedra": (K.noise_img(256, 256, (192, 162, 128), 6, 9), 2.0), "pavello_motllura": ((150, 118, 92), 0), "pavello_vora": ((226, 200, 168), 0),
    "roseta": ((112, 46, 36), 0), "reixa": ((206, 208, 196), 0), "mitgera": ((214, 196, 168), 0), "terrat": ((176, 104, 84), 0), "pedra_brancal": ((206, 188, 150), 0), "facana_motllura": (STONE, 0),
}


def band(w, pts, thick, d, mat, d0=0.0):
    """Motllura que segueix una línia: `pts` és el cantell de dalt."""
    for (a, x), (b, y) in zip(pts, pts[1:]):
        n = V(-(y - x), b - a); n = n / np.linalg.norm(n) * thick; p = w.p
        quad(mat, p(a - n[0], x - n[1], d), p(b - n[0], y - n[1], d), p(b, y, d), p(a, x, d)); quad(mat, p(a, x, d), p(b, y, d), p(b, y, d0), p(a, x, d0))
        quad(mat, p(a - n[0], x - n[1], d0), p(b - n[0], y - n[1], d0), p(b - n[0], y - n[1], d), p(a - n[0], x - n[1], d))


def back(w, poly, d, mat):
    """La mateixa peça vista per darrere."""
    b = Wall(V(*w.p(w.L, 0, d)[:2]), V(*w.p(0, 0, d)[:2])); b.face(Polygon([(w.L - u, z) for u, z in poly.exterior.coords]), mat)


def arc3(w, pts, d, mat, k=.028):
    for a, b in zip(pts, pts[1:]): beam(w.p(*a, d), w.p(*b, d), k, k, mat)


def basket(c, h, z0, z1, rise, n=12): return Polygon([(c - h, z0), (c + h, z0)] + [(c + h * math.cos(t), z1 - rise + rise * math.sin(t) ** .8) for t in np.linspace(0, math.pi, n + 1)])


# ------------------------------------------------------------------ la casa del c. Jovara
def flower(w, u, z):
    for k in range(6): a = k * math.pi / 3; w.face(Point(u + .13 * math.cos(a), z + .13 * math.sin(a)).buffer(.1, quad_segs=2), "pedra", d=.12)
    w.face(Point(u, z).buffer(.09, quad_segs=2), "pedra_fosca", d=.15)
    for s in (-1, 1): w.face(Polygon([(u, z - .2), (u + s * .34, z - .1), (u + s * .4, z - .3), (u + s * .12, z - .42)]), "pedra", d=.07)
    w.bar(u - .035, u + .035, Z0 + 12.3, z - .15, .06, "pedra")


def house_front():
    w = CASA_W; c = W / 2; z = lambda h: Z0 + h; g, f, a = 1.45, 1.3, 1.5; FL = 5.42
    door = basket(c + g, .77, z(.12), z(4.25), .62); win = basket(c - g, .77, z(.7), z(4.25), .62)
    w.wall(R(0, W, z(B), z(5.3)), "lloses", [(door, .42, "porta"), (win, .42, "finestral")], reveal="pedra_brancal")
    w.bar(0, W, z(B), z(.35), .07, "pedra", bottom=False)
    for u in np.linspace(-.6, .6, 7): beam(w.p(c - g + u, z(.7), -.12), w.p(c - g + u, z(3.6 + .5 * (1 - (u / .77) ** 2)), -.12), .025, .025, "ferro")
    for y, r in ((1.35, .34), (2.4, .3), (3.3, .26)):
        for s in (-1, 1): arc3(w, [(c - g + s * (.34 + r * .9 * math.cos(t)), z(y) + r * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 9)], -.1, "ferro")
    for y in (.75, 1.9, 3.55): beam(w.p(c - g - .74, z(y), -.12), w.p(c - g + .74, z(y), -.12), .035, .04, "ferro")
    # pisos: esgrafiat, pilastres de pedra i capcer
    peaks = [c - a, c, c + a]; top = lambda u: z(CAP + .45 * max(math.exp(-((u - p) / .3) ** 4) for p in peaks) + .16 * max(0, abs(u - c) - 2.7))
    us = np.linspace(0, W, 49); crest = [(u, top(u)) for u in us]; wave = lambda u: z(11.78 + .34 * max(math.exp(-((u - p) / .52) ** 4) for p in peaks))
    bals = [R(c + s * f - .62, c + s * f + .62, z(FL), z(8.0)) for s in (-1, 1)]; att = [R(p - .385, p + .385, z(9.8), z(11.55)) for p in peaks]
    w.wall([(0, z(5.3)), (W, z(5.3))] + [(u, wave(u)) for u in us[::-1]], "esgrafiat", [(b, .22, "porticons_4") for b in bals] + [(b, .2, "porticons") for b in att], reveal="pedra")
    upper = Polygon([(u, wave(u)) for u in us] + crest[::-1]); w.face(upper, "capcer"); back(w, Polygon([(0, z(TERRAT)), (W, z(TERRAT))] + crest[::-1]), -.25, "mitgera")
    band(w, crest, .13, .16, "pedra", d0=-.25); band(w, [(u, wave(u) + .1) for u in us], .17, .1, "pedra")
    for x in (0, W - .36): w.bar(x, x + .36, z(5.3), z(CAP - .1), .06, "pedra", bottom=False)
    for p in peaks:
        flower(w, p, z(13.25))
        w.face(Polygon([(p - .5, z(11.55)), (p + .5, z(11.55))] + [(p + u, wave(p + u) - .06) for u in np.linspace(.5, -.5, 9)]), "pedra", d=.03)
        w.bar(p - .5, p + .5, z(9.62), z(9.8), .14, "pedra")
        for y in (9.9, 10.22): beam(w.p(p - .37, z(y), .03), w.p(p + .37, z(y), .03), .03, .03, "ferro")
        for u in np.linspace(-.36, .36, 8): beam(w.p(p + u, z(9.82), .03), w.p(p + u, z(10.22), .03), .02, .02, "ferro")
    for s in (-1, 1):                                                    # guardapols sinuós de les balconeres
        m = c + s * f; hood = [(-1.02, 7.72), (-.93, 7.78), (-.95, 8.2), (-.9, 8.55), (-.72, 8.72), (-.35, 8.66), (0, 8.6), (.35, 8.66), (.72, 8.72), (.9, 8.55), (.95, 8.2), (.93, 7.78), (1.02, 7.72)]
        w.face(Polygon([(m + u, z(h)) for u, h in ((-.62, 8.0), (0, 8.13), (.62, 8.0), (.62, FL), (.82, FL), (.88, 8.45), (.6, 8.62), (0, 8.5), (-.6, 8.62), (-.88, 8.45), (-.82, FL), (-.62, FL))]), "pedra", d=.04)
        band(w, [(m + u, z(h)) for u, h in hood], .13, .2, "pedra")
        q = c + s * g                                                    # mènsula en ventall
        w.bar(q - .16, q + .16, z(4.32), z(4.75), .1, "pedra")
        for k in range(-3, 4):
            r = [(q + .045 * k, 4.4, .12), (q + .06 * k, 4.78, .18), (q + .105 * k, 5.0, .3), (q + .18 * k, 5.14 - .02 * abs(k), .46)]
            for (u0, h0, d0), (u1, h1, d1) in zip(r, r[1:]): beam(w.p(u0, z(h0), d0 - .05), w.p(u1, z(h1), d1 - .05), .1, .1, "pedra")
    # balcó corregut: planta ondulada i barana de panxa
    dep = lambda t: (.72 + .16 * math.cos(math.pi * t) ** 2 * (abs(t) < .5)) * (1 - max(0, abs(t) - .82) ** 2 * 26 * .9)
    pl = [(c + 2.62 * t, dep(t)) for t in np.linspace(-1, 1, 27)]; ed = lambda k: [V(*w.p(u, 0, max(.02, d + k))[:2]) for u, d in pl]
    base = [V(*w.p(c + 2.62, 0, 0)[:2]), V(*w.p(c - 2.62, 0, 0)[:2])]
    prism(ed(-.12) + base, z(5.18), z(5.3), "pedra_fosca", bottom=True); prism(ed(0) + base, z(5.3), z(FL), "pedra", top="ampit", bottom=True)
    P = [V(*q) for q in ed(-.07)]; O = ed(.07); u = np.linspace(0, len(P) - 1, 40)
    at = lambda L, k: L[min(int(k), len(L) - 2)] * (1 - (k - min(int(k), len(L) - 2))) + L[min(int(k), len(L) - 2) + 1] * (k - min(int(k), len(L) - 2))
    for k in u: q = [(*at(P, k), z(FL)), (*at(O, k), z(FL + .28)), (*at(P, k), z(FL + .62)), (*at(P, k), z(FL + .95))]; [beam(a_, b_, .022, .022, "ferro") for a_, b_ in zip(q, q[1:])]
    for h, k in ((FL + .06, .03), (FL + .95, .05)): [beam((*a_, z(h)), (*b_, z(h)), k, k, "ferro") for a_, b_ in zip(P, P[1:])]


def house_body():
    z = lambda h: Z0 + h
    for i in range(1, len(CASA)):
        a, b = CASA[i], CASA[(i + 1) % len(CASA)]; w = Wall(b, a) if Polygon(CASA).exterior.is_ccw is False else Wall(a, b)
        op = [(R(w.L * k - .5, w.L * k + .5, z(y), z(y + 2.1)), .15, "porticons") for y in (5.6, 9.2) for k in (.28, .72)] if i == 2 else []
        w.wall(R(0, w.L, z(B), z(TERRAT + .9 * (i != 1))), "mitgera", op)
    K.flat(CASA, z(TERRAT), "terrat"); prism(ALT, z(TERRAT), z(15.6), "mitgera", top="terrat"); prism(BAIX, z(B), z(4.3), "mitgera", top="terrat")


# ------------------------------------------------------------------ el pavelló del c. Anselm Clavé
def pavilion():
    w = PAV_W; z = lambda h: Z1 + h; up = lambda g: Polygon([(u, z(h)) for u, h in g.exterior.coords])
    wins = [side_window(s) for s in (-1, 1)]
    w.wall(up(PAV_OUT), "pavello", [(R(D0, D1, z(.32), z(DH)), .2, "pavello_porta")] + [(up(g), .22, "porticons") for g in wins], reveal="pavello_pedra")
    back(w, up(Polygon([(0, 4.6), (PW, 4.6), (PW, 6.08)] + CREST[::-1] + [(0, 6.08)])), -.24, "mitgera")
    line = [(0, 6.08)] + CREST + [(PW, 6.08)]; band(w, [(u, z(h)) for u, h in line], .13, .13, "pavello_motllura", d0=-.24)
    for s in (-1, 1): m = PC + s * 1.86; w.face(Point(m, z(6.0)).buffer(.13, quad_segs=3), "pavello_motllura", d=.15)
    rim = ARCH.difference(unary_union(wins)).difference(R(D0 - J, D1 + J, -1, 9)).intersection(R(-1, 9, 1.0, 9))
    for g in getattr(rim, "geoms", [rim]): w.face(up(g), "pavello_vora", d=.035)
    for x, y in ((D0 - J, D0), (D1, D1 + J)): w.bar(x, y, z(B), z(DH + .02), .09, "pavello_pedra", bottom=False)
    lint = Polygon([(D0 - .04, DH), (D1 + .04, DH), (D1 + J, DH + .02), (D1 + .28, 3.9), (PC + .3, 4.0), (PC - .3, 4.0), (D0 - .28, 3.9), (D0 - J, DH + .02)]); w.face(up(lint), "pavello_pedra", d=.1)
    band(w, [(u, z(h)) for u, h in ((D0 - J, DH + .02), (D0 - .28, 3.9), (PC - .3, 4.0), (PC + .3, 4.0), (D1 + .28, 3.9), (D1 + J, DH + .02))], .05, .12, "pavello_pedra")
    w.bar(D0 - .1, D1 + .1, z(B), z(.32), .14, "pavello_pedra", bottom=False); w.bar(D0 - .2, D1 + .2, z(B), z(.16), .34, "pavello_pedra", bottom=False)
    safe = FIELD.buffer(-.13)                                            # rosetes de rajola
    for r, h in enumerate(np.arange(3.63, 6.2, .33)):
        for k in range(-5, 6):
            u = PC + (k + .5 * (r % 2)) * .66
            if not safe.contains(Point(u, h)): continue
            q = [(u + .062 * math.cos(t), z(h) + .062 * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 8)[:-1]]; K.emit("roseta", [w.p(*p, .005) for p in q] + [w.p(u, z(h), .06)], [(i, (i + 1) % 7, 7) for i in range(7)])
    for s, g in zip((-1, 1), wins):                                      # reixes
        a, b = PC + s * (.69 + J), PC + s * 1.95; zt = lambda u: 2.55 + .95 * math.sqrt(max(0, 1 - ((u - a) / (b - a)) ** 2))
        for t in np.linspace(.06, .94, 7): u = a + (b - a) * t; beam(w.p(u, z(1.14), -.06), w.p(u, z(zt(u) - .04), -.06), .022, .022, "reixa")
        for y in (1.2, 2.3): beam(w.p(a, z(y), -.06), w.p(b, z(y), -.06), .03, .03, "reixa")
        for (cx, cy, r) in ((.35, 1.7, .26), (.65, 1.7, .26), (.4, 2.75, .28)): arc3(w, [(a + (b - a) * cx + s * r * .9 * math.cos(t), z(cy) + r * math.sin(t)) for t in np.linspace(0, 5.6, 10)], -.05, "reixa", .024)
    for i in range(1, 5):
        k = Wall(PAVELLO[i], PAVELLO[(i + 1) % 5]); op = [(R(k.L / 2 - .6, k.L / 2 + .6, z(.1), z(2.5)), .15, "porticons")] if i == 2 else []
        k.wall(R(0, k.L, z(B), z(5.0)), "mitgera", op)
    K.flat(PAVELLO, z(4.6), "terrat")


CAR = (249.4, 72.45)                                                    # centre del cotxe, en metres del joc (màscara de col·lisions)


def main():
    sc = trimesh.load(K.GLB); foot = json.load(open(K.JSON)); own = re.compile(r"^Hero_(%s|%s)_" % (NAME, PAV))
    for node in [n for n in sc.graph.nodes_geometry if own.match(n)]: sc.graph.transforms.remove_node(node)
    for g in [g for g in sc.geometry if own.match(g)]: sc.geometry.pop(g)
    n = []
    for name, parts in ((NAME, (house_front, house_body)), (PAV, (pavilion,))):
        K.MATS.clear(); K.MATS.update(MATS); K.buf.clear(); K.buf.update({k: ([], [], []) for k in MATS})
        for f in parts: f()
        n.append(K.add_meshes(sc, name, srgb=True))
    r2 = lambda g: [[round(x, 2), round(y, 2)] for x, y in g.exterior.coords[:-1]]; P = lambda r: Polygon([K.game(*p) for p in r]).buffer(0)
    casa, pav = unary_union([P(CASA).buffer(.02, join_style=2), P(BAIX).buffer(.02, join_style=2)]).simplify(.05), P(PAVELLO); fs = foot["footprints"]; at = next(i for i, f in enumerate(fs) if f["name"] == NAME)
    prev = unary_union([casa.buffer(.3, join_style=2), Polygon(fs[at]["polygon"])]).buffer(0)              # inclou la zona que ja reservava el model antic
    new = [{"name": NAME, "polygon": r2(prev), "solid": r2(casa)}, {"name": PAV, "polygon": r2(pav.buffer(.3, join_style=2)), "solid": r2(pav), "slot": True}]
    # el cotxe aparcat al costat del pavelló continua aturant el pas, però amb nom propi: és baix i no el tapa a la foto
    d = V(*np.subtract(K.game(*PAVELLO[1]), K.game(*PAVELLO[0]))); d /= np.linalg.norm(d); q = V(d[1], -d[0])
    box = lambda a, b: Polygon([V(*CAR) + d * x + q * y for x, y in ((-a, -b), (a, -b), (a, b), (-a, b))])
    new.append({"name": NAME + "_cotxe", "polygon": r2(box(4.0, 1.38).difference(pav.buffer(.31, join_style=2))), "solid": r2(box(2.3, 1.0)), "slot": True})
    rest = [f for f in fs if not re.match(NAME, f["name"])]; at = min(at, len(rest)); foot["footprints"] = rest[:at] + new + rest[at:]
    sc.export(K.GLB); json.dump(foot, open(K.JSON, "w"), indent=1)
    pt = [K.utm31_to_latlon(*w.p(w.L / 2, 0, .3)[:2]) for w in (CASA_W, PAV_W)]
    print(f"Els Filipinos: casa {n[0]} triangles ({W:.2f} m de façana), pavelló {n[1]} ({PW:.2f} m); punts {[(round(a, 6), round(b, 6)) for a, b in pt]}. GLB {os.path.getsize(K.GLB) // 1024} KB")


if __name__ == "__main__":
    main()
