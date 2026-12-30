#!/usr/bin/env python3
"""
La Quadra (c. del Raval, 52): la taverna de la ferradura i l'esquella, amb la façana blanca baixa, les gelosies de totxo
i la col·lecció de gerres, rajoles i bótes penjades.

Fonts (vegeu README.md):
  * planta: Catastro INSPIRE 1672337DG7017S; volums i terrats, del LiDAR de l'ICGC 2021-2023;
  * façana: set fotos aportades per l'usuari i vistes públiques de Google Maps (juny de 2023), només com a referència visual
    (±0,2 m); cap textura conté píxels de fotografies, i els plafons de rajoles són dibuix propi.
PROVISIONAL: darrere, mitgeres, interior de les terrasses, porta de la dreta i els textos petits dels plafons.

Ús (es pot tornar a executar):  python blender/heroes/la_quadra.py
"""
import json, os, re
import numpy as np, trimesh
from PIL import Image, ImageDraw, ImageFilter
from shapely.geometry import Point, Polygon
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
import llobet_guri as K
from llobet_guri import R, V, Wall, beam, prism, quad
from casa_turisme import font
from hospital import slope, write

NAME = "Heroi_LaQuadra"
A, B = V(471515.2, 4607084.0), V(471520.6, 4607075.3); W = Wall(A, B); L = W.L
G, BASE = 6.3, 4.6; z = lambda h: G + h
DEPTH, D5, D4 = 11.7, 17.5, 19.4                                      # fondàries del cos principal i dels dos de darrere
TERRA, BLAU, TARONJA, CREMA, VERD = (176, 84, 44), (36, 66, 140), (222, 134, 40), (238, 228, 204), (66, 120, 70)


def tex_rough():                 # arrebossat a cops de paleta: relleu fals amb llum de dalt a l'esquerra
    k = np.fft.fftfreq(512) ** 2; k = k[:, None] + k[None]; N = np.fft.fft2(np.random.default_rng(4).normal(size=(512, 512))); f = lambda r: np.real(np.fft.ifft2(N * np.exp(-2 * np.pi ** 2 * r * r * k)))       # soroll que es repeteix sense junta
    a = f(4) * 1.2 + f(9) * 4; g = (np.roll(a, 2, 0) - a) + (np.roll(a, 2, 1) - a); g = np.clip(g / g.std() * 13, -46, 18); t = f(40); t = (t - t.mean()) / t.std() * 2
    return Image.fromarray(np.clip(np.stack([c + g + t for c in (236, 232, 222)], -1), 0, 255).astype("uint8"))


def tex_plinth():                # 1,2 x 1,2 m: rajola de fang de 20 cm
    im = Image.new("RGB", (384, 384), (120, 74, 52)); d = ImageDraw.Draw(im); rnd = np.random.default_rng(6)
    for i in range(6):
        for j in range(6): c = rnd.integers(-16, 17); d.rectangle([i * 64 + 2, j * 64 + 2, i * 64 + 61, j * 64 + 61], fill=(164 + c, 88 + c // 2, 56 + c // 3))
    return im


def tex_door():                  # posts en espiga, tatxes i dues anelles
    im = Image.new("RGB", (256, 384), (62, 32, 24)); d = ImageDraw.Draw(im); rnd = np.random.default_rng(3)
    for s in (0, 1):
        for k in range(-7, 20):
            c = int(rnd.integers(-9, 10)); y = k * 26; e = lambda x, o: (128 + (x if s else -x), y + o - x * .95 + 122); d.polygon([e(0, 0), e(128, 0), e(128, 24), e(0, 24)], fill=(70 + c, 37 + c // 2, 28 + c // 2)); d.line([e(0, 25), e(128, 25)], fill=(30, 15, 12), width=2)
            for x in (22, 62, 102):
                if (k + x // 20) % 3 == 0: p, q = e(x, 12); d.polygon([(p - 3, q), (p, q - 3), (p + 3, q), (p, q + 3)], fill=(158, 146, 128))
    d.line([128, 0, 128, 384], fill=(26, 13, 10), width=3)
    for x in (62, 194): d.ellipse([x - 13, 98, x + 13, 128], outline=(168, 138, 80), width=5); d.ellipse([x - 5, 92, x + 5, 104], fill=(150, 120, 66))
    return im


def tex_panels():                # porta de la dreta, de plafons
    im = Image.new("RGB", (128, 256), (58, 30, 24)); d = ImageDraw.Draw(im)
    for y0, y1 in ((14, 84), (98, 160), (174, 242)): d.rectangle([20, y0, 108, y1], outline=(28, 14, 11), width=4); d.rectangle([32, y0 + 12, 96, y1 - 12], fill=(72, 38, 30), outline=(98, 58, 46), width=2)
    return im


def text(d, x, y, t, s, col): d.text((x, y), t, font=font(s), fill=col, anchor="mm")


def border(d, w, h, b, a, c):    # sanefa de rajola: esses alternades
    d.rectangle([0, 0, w - 1, h - 1], fill=a)
    for x in range(b // 2, w, b):
        for y in (b // 2, h - b // 2): d.ellipse([x - b * .36, y - b * .36, x + b * .36, y + b * .36], outline=c, width=max(2, b // 7))
    for y in range(b // 2 + b, h - b, b):
        for x in (b // 2, w - b // 2): d.ellipse([x - b * .36, y - b * .36, x + b * .36, y + b * .36], outline=c, width=max(2, b // 7))


def tex_dancing():
    im = Image.new("RGB", (224, 384)); d = ImageDraw.Draw(im); border(d, 224, 384, 20, (226, 206, 170), TERRA); d.rectangle([22, 22, 201, 361], fill=CREMA)
    text(d, 112, 60, "LA QUADRA", 29, (30, 28, 32)); text(d, 112, 100, "TABERNA", 25, TERRA); text(d, 112, 130, "TÍPICA", 25, TERRA); text(d, 112, 186, "DANCING", 36, (30, 28, 32))
    text(d, 112, 240, "~ · ~", 28, TERRA); text(d, 112, 288, "I BONA", 27, (30, 28, 32)); text(d, 112, 324, "MÚSICA", 30, (30, 28, 32)); return im


def horse(d, x, y, s, col):      # cavall de perfil, dibuix propi
    P = lambda *q: [(x + a * s, y + b * s) for a, b in q]
    d.polygon(P((-26, -10), (-8, -13), (8, -12), (16, -26), (15, -40), (20, -34), (32, -24), (31, -18), (24, -20), (22, -6), (18, 6), (17, 36), (12, 36), (11, 10), (-10, 9), (-16, 18), (-15, 36), (-20, 36), (-23, 14), (-27, 4)), fill=col); d.line(P((-26, -9), (-33, 4), (-32, 18)), fill=col, width=int(4 * s))


def tex_1962():
    im = Image.new("RGB", (192, 224), (196, 160, 104)); d = ImageDraw.Draw(im); d.rectangle([28, 34, 163, 186], fill=(226, 212, 176), outline=(110, 74, 40), width=2)
    text(d, 96, 18, "FDA. 1962", 21, (92, 52, 28)); text(d, 96, 205, "LA QUADRA", 21, (92, 52, 28)); horse(d, 96, 118, 1.7, (122, 120, 122)); d.line([40, 180, 152, 180], fill=(120, 128, 80), width=4); return im


def tex_scenes():                # plafó gran: sanefa i sis escenes de pagès, molt esquemàtiques
    im = Image.new("RGB", (256, 352)); d = ImageDraw.Draw(im); border(d, 256, 352, 32, BLAU, TARONJA); d.rectangle([33, 33, 222, 318], fill=(244, 238, 218))
    for i in range(2):
        for j in range(3):
            x, y = 35 + i * 95, 35 + j * 95; d.rectangle([x, y, x + 91, y + 91], fill=(246, 240, 220), outline=(150, 140, 120)); d.rectangle([x + 2, y + 68, x + 89, y + 89], fill=((190, 160, 80), VERD, (170, 130, 70))[(i + j) % 3])
            k = i + 2 * j
            if k == 0: [d.ellipse([x + 34 + a * 9 - b * 4, y + 22 + b * 9, x + 44 + a * 9 - b * 4, y + 32 + b * 9], fill=VERD) for b in range(4) for a in range(4 - b)]
            elif k in (3,): horse(d, x + 46, y + 48, .85, (130, 78, 44))
            elif k == 5: d.ellipse([x + 20, y + 18, x + 74, y + 72], fill=(150, 72, 40)); d.ellipse([x + 36, y + 34, x + 62, y + 66], fill=(96, 50, 34))
            else: d.ellipse([x + 38, y + 16, x + 52, y + 30], fill=(200, 140, 96)); d.polygon([(x + 45, y + 28), (x + 60, y + 72), (x + 30, y + 72)], fill=(BLAU, TARONJA, (190, 60, 48))[k % 3]); d.rectangle([x + 62, y + 40, x + 82, y + 72], fill=VERD)
    return im


def tex_strip():                 # columna de cinc rajoles
    im = Image.new("RGB", (64, 320), (232, 228, 216)); d = ImageDraw.Draw(im)
    for k in range(5): y = k * 64; d.rectangle([4, y + 3, 59, y + 58], fill=(246, 242, 230), outline=(150, 150, 150)); d.rectangle([6, y + 44, 57, y + 56], fill=(BLAU, TARONJA)[k % 2]); d.ellipse([24, y + 10, 36, y + 22], fill=(196, 130, 84)); d.polygon([(30, y + 20), (42, y + 46), (18, y + 46)], fill=((190, 52, 44), BLAU, BLAU, (188, 78, 40), BLAU)[k])
    return im


def tex_line(t, w, h, s, bg, fg, frame=None):
    im = Image.new("RGB", (w, h), bg); d = ImageDraw.Draw(im); text(d, w // 2, h // 2, t, s, fg)
    if frame: d.rectangle([1, 1, w - 2, h - 2], outline=frame, width=3)
    return im


def tex_note():
    im = Image.new("RGB", (128, 96), (214, 190, 140)); d = ImageDraw.Draw(im); d.rectangle([1, 1, 126, 94], outline=(120, 90, 60), width=2)
    for k in range(5): d.line([(x, 18 + k * 14 + (x // 4 % 3) - 1) for x in range(14, 112 - k % 2 * 24, 4)], fill=(120, 84, 56) if k < 4 else (190, 66, 44), width=2)
    return im


def tex_plate():
    im = Image.new("RGB", (96, 128), (74, 60, 50)); d = ImageDraw.Draw(im); d.arc([34, 18, 62, 52], 150, 30, fill=(226, 220, 206), width=6); text(d, 48, 74, "la Quadra", 17, (232, 226, 212)); d.line([24, 96, 72, 96], fill=(190, 80, 50), width=4); return im


def tex_pot(a, b, c):            # gerra pintada a franges
    im = Image.new("RGB", (64, 64), a); d = ImageDraw.Draw(im)
    for y in (12, 26, 40): d.line([(x, y + (4 if x // 8 % 2 else -4)) for x in range(0, 72, 8)], fill=b, width=4)
    d.rectangle([0, 52, 64, 64], fill=c); return im


def tex_barrel():
    im = K.noise_img(128, 128, (78, 50, 38), 12, 4); d = ImageDraw.Draw(im)
    for x in range(0, 128, 13): d.line([x, 0, x, 128], fill=(42, 26, 20), width=2)
    return im


MATS = {
    "arrebossat": (tex_rough(), 1.7), "mitgera": (K.noise_img(256, 256, (222, 214, 198), 6, 6), 5.0), "socol": (tex_plinth(), 1.2), "terrat": (K.noise_img(256, 256, (166, 104, 78), 10, 5), 3.0), "pedra": (K.noise_img(128, 128, (150, 144, 132), 14, 3), 1.0),
    "fusta": (K.noise_img(128, 128, (72, 46, 36), 14, 4), .8), "fusta_grisa": (K.noise_img(128, 128, (112, 98, 86), 16, 3), .7), "porta": (tex_door(), None), "porta_plafons": (tex_panels(), None), "biga_text": (tex_line("· CASA FUNDADA L'ANY 1962 ·", 512, 56, 32, (72, 44, 34), (214, 176, 84)), None),
    "totxo": (K.noise_img(128, 128, (176, 92, 62), 10, 4), 1.0), "teulada": (K.tex_tile(), 3.0), "facana_motllura": ((92, 60, 44), 0), "teula_cantell": ((158, 96, 70), 0), "lletres": ((216, 172, 72), 0), "llauto": ((206, 164, 74), 0), "ferro": ((38, 38, 42), 0), "ferro_rovell": ((112, 72, 52), 0), "fosc": ((40, 34, 32), 0),
    "bombeta": ((232, 112, 34), 0), "ferradura": ((92, 78, 66), 0), "dancing": (tex_dancing(), None), "any1962": (tex_1962(), None), "escenes": (tex_scenes(), None), "columna": (tex_strip(), None), "placa": (tex_plate(), None), "rotol52": (tex_line("52", 96, 72, 50, (238, 238, 232), (58, 60, 84), (58, 60, 84)), None),
    "avis": (tex_note(), None), "bota": (tex_barrel(), .8), "bota_fons": (K.noise_img(128, 128, (112, 80, 54), 12, 4), .8), "tendal": ((46, 92, 66), 0),
    "fang": (K.noise_img(64, 64, (184, 118, 80), 10, 4), .5), "vidre": ((198, 192, 172), 0), "gerra_blava": (tex_pot((34, 40, 66), (226, 218, 200), (176, 70, 48)), .3), "gerra_groga": (tex_pot((222, 194, 120), (44, 84, 90), (206, 176, 104)), .3), "gerra_clara": (tex_pot((222, 210, 178), (110, 140, 96), (206, 188, 150)), .3), "gerra_vermella": ((172, 70, 44), 0),
}


def relief(w, poly, d0, d1, mat, side=None):
    for g in getattr(poly, "geoms", [poly]):
        if g.area < 1e-4: continue
        g = orient(g); w.face(g, mat, d=d1)
        for ring in (g.exterior, *g.interiors):
            q = list(ring.coords)
            for a, b in zip(q, q[1:]): quad(side or mat, w.p(*a, d0), w.p(*b, d0), w.p(*b, d1), w.p(*a, d1))


def lathe(u, h, d, prof, mat, n=8, flat=1.0, w=W):
    """Peça de revolució vertical: prof = [(radi, alçada)...] de baix a dalt."""
    c = V(*w.p(u, 0, d)[:2]); rings = [[(*(c + w.t * r * np.cos(a) + w.n * r * flat * np.sin(a)), z(h + y)) for a in np.linspace(0, 2 * np.pi, n, endpoint=False)] for r, y in prof]; k = MATS[mat][1] or 1
    for p, q in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n; f = (p[j], p[i], q[i], q[j]); quad(mat, *(f if np.dot(np.cross(np.subtract(f[1], f[0]), np.subtract(f[3], f[0])), np.append(np.add(f[0], f[1])[:2] / 2 - c, 0)) > 0 else f[::-1]))
    for ring, up in ((rings[0], -1), (rings[-1], 1)): K.emit(mat, ring, [(0, i, i + 1) if (np.cross(np.subtract(ring[1], ring[0]), np.subtract(ring[2], ring[0]))[2] > 0) == (up > 0) else (0, i + 1, i) for i in range(1, n - 1)], [(p[0] / k, p[1] / k) for p in ring])


def rect(u0, u1, d0, d1): return [V(*W.p(u, 0, -d)[:2]) for u, d in ((u0, d0), (u1, d0), (u1, d1), (u0, d1))]


def lattice(u0, u1, h0, h1):     # gelosia de totxo: dues filades de triangles
    m = (h0 + h1) / 2; W.bar(u0, u1, z(h0), z(h0 + .05), .04, "totxo", d0=-.1); W.bar(u0, u1, z(m - .02), z(m + .02), .03, "totxo", d0=-.1); W.bar(u0, u1, z(h1 - .06), z(h1), .05, "totxo", d0=-.12)
    n = round((u1 - u0) / .36); s = (u1 - u0) / n
    for i in range(n):
        for lo, hi in ((h0 + .05, m - .02), (m + .02, h1 - .06)):
            a, c, b = u0 + i * s, u0 + (i + .5) * s, u0 + (i + 1) * s
            for p, q in ((a, c), (b, c)): beam(W.p(p, z(lo), -.035), W.p(q, z(hi), -.035), .09, .035, "totxo")


def shell():
    D1, D2 = R(.72, 2.24, z(-.5), z(2.3)), R(4.55, 6.1, z(-.5), z(2.66)); D3 = R(8.42, 9.9, z(-.6), z(2.7)); SPLIT = 4.62
    arch = unary_union([R(.5, 2.45, z(2.56), z(3.36))] + [Polygon([(.5 + 1.95 * t, z(3.35 + .3 * np.sin(np.pi * t))) for t in np.linspace(0, 1, 9)])])
    W.wall(Polygon([(0, BASE), (L, BASE), (L, z(5.15)), (SPLIT, z(5.15)), (SPLIT, z(4.8)), (0, z(4.8))]), "arrebossat", [(D1, .32, None), (arch, .5, "fosc"), (D2, .62, "arrebossat"), (D3, .42, "porta_plafons")])
    W.bar(8.42, 8.62, z(-.6), z(2.7), -.2, "arrebossat", d0=-.41); W.face(R(.72, 2.24, z(-.02), z(2.3)), "porta", d=-.3, uv01=True)
    for a, b in ((.66, .8), (2.16, 2.32)): W.bar(a, b, z(-.3), z(2.3), .02, "fusta", d0=-.3)                                # muntants
    W.bar(4.78, 5.88, z(-.4), z(2.4), -.56, "fusta", d0=-.61); W.face(R(4.84, 5.82, z(-.02), z(2.34)), "porta", d=-.55, uv01=True)
    for a, b, u0, u1, d in ((-.35, .12, .72, 2.24, 0), (-.4, .02, 4.55, 6.1, 0), (-.6, -.12, 8.42, 9.9, 0)): W.bar(u0, u1, z(a), z(b), d + .02, "pedra", d0=-.6)                                # llindars
    for a, b in ((2.45, 4.55), (6.1, 8.42), (9.9, L), (.0, .62)): W.bar(a, b, BASE, z(.93 if a else .3), .035, "socol"); W.bar(a, b, z(.93 if a else .3), z(.965 if a else .335), .05, "totxo")
    for u, s in ((4.55, 1), (6.1, -1)):                                                                                   # sòcol dins de l'entrant
        w = Wall(W.p(u, 0, 0)[:2], W.p(u, 0, -.6)[:2]) if s > 0 else Wall(W.p(u, 0, -.6)[:2], W.p(u, 0, 0)[:2]); w = w if np.dot(w.n, W.t) * s > 0 else Wall(w.p(w.L, 0)[:2], w.P); w.bar(0, .6, BASE, z(.93), .02, "socol")
        for h, m in ((1.95, "placa"), (1.55, "avis"), (1.2, "columna")): w.face(R(.14, .42, z(h - .16), z(h + .12)), m, d=.012, uv01=True) if s > 0 else None
    # bigues
    W.bar(.42, 2.52, z(2.27), z(2.57), .07, "fusta", d0=-.35); W.bar(4.3, 6.42, z(2.66), z(2.93), .16, "fusta", d0=-.1); W.face(R(4.42, 6.3, z(2.7), z(2.89)), "biga_text", d=.166, uv01=True)
    relief(W, Polygon([(8.05, z(2.72)), (10.12, z(2.7)), (10.14, z(2.93)), (9.4, z(3.02)), (8.2, z(3.0)), (8.03, z(2.9))]), -.05, .24, "fusta")
    # reixa de troncs dins de l'arc
    beam(W.p(.5, z(3.22), -.06), W.p(2.45, z(3.12), -.06), .09, .09, "fusta_grisa"); beam(W.p(.86, z(2.57), -.1), W.p(.86, z(3.5), -.1), .2, .2, "fusta_grisa"); rnd = np.random.default_rng(8)
    for u in np.arange(1.12, 2.44, .19): a, b = rnd.uniform(-.03, .03, 2); beam(W.p(u + a, z(2.57), -.03), W.p(u + b, z(3.36 + .27 * np.sin(np.pi * (u - .5) / 1.95)), -.03), .06, .06, "fusta_grisa")
    W.bar(.42, .8, z(3.06), z(3.12), .1, "pedra", d0=-.3)
    lattice(.72, SPLIT - .02, 4.8, 5.56); lattice(SPLIT + .22, L - .28, 5.15, 6.0); W.bar(L - .28, L, z(5.15), z(6.15), .0, "arrebossat", d0=-.3); W.bar(0, .72, z(4.8), z(5.56), .0, "arrebossat", d0=-.25)
    prism(rect(SPLIT, SPLIT + .22, 0, .4), z(4.8), z(7.05), "arrebossat", top="arrebossat"); prism(rect(4.85, 5.3, .95, 1.4), z(4.6), z(9.7), "arrebossat", top="totxo"); prism(rect(4.8, 5.35, .9, 1.45), z(9.7), z(9.78), "pedra", top="pedra", bottom=True)
    # terrasses, cossos i cobertes (alçades del LiDAR)
    prism(rect(0, L, .7, 2.6), BASE, z(4.62), "fosc", top="terrat"); quad("terrat", *[(*p, z(4.62)) for p in rect(0, L, 0, .7)]); prism(rect(0, SPLIT + .1, 1.15, DEPTH), z(4.6), z(7.15), "arrebossat", top="terrat"); prism(rect(SPLIT + .1, L, 2.1, 5.2), z(4.6), z(8.35), "arrebossat", top="terrat"); prism(rect(SPLIT + .1, L, 5.2, DEPTH), z(4.6), z(7.25), "mitgera", top="terrat")
    prism(rect(0, L, 2.6, DEPTH), BASE, z(4.62), "mitgera"); prism(rect(0, L, DEPTH, D5), BASE, z(9.75), "mitgera"); prism(rect(0, 9.9, D5, D4), BASE, z(8.3), "mitgera", top="terrat")
    q = lambda u, d, h: W.p(u, z(h), -d); slope(q(-.05, -.62, 6.95), q(SPLIT + .15, -.62, 6.95), q(SPLIT + .15, 2.7, 8.2), q(-.05, 2.7, 8.2)); slope(q(-.1, D5 + .2, 9.72), q(L + .1, D5 + .2, 9.72), q(L + .1, DEPTH - .1, 10.9), q(-.1, DEPTH - .1, 10.9))
    for u, s in ((0, -1), (SPLIT + .1, 1)): p = [q(u, 0, 7.05), q(u, 2.7, 7.05), q(u, 2.7, 8.06), q(u, 0, 7.06)]; quad("arrebossat", *(p if s > 0 else p[::-1]))
    quad("arrebossat", q(SPLIT + .1, 2.7, 7.1), q(0, 2.7, 7.1), q(0, 2.7, 8.07), q(SPLIT + .1, 2.7, 8.07)); quad("mitgera", q(0, DEPTH, 7.1), q(L, DEPTH, 7.1), q(L, DEPTH, 10.72), q(0, DEPTH, 10.72))
    for u, s in ((0, -1), (L, 1)): p = [q(u, DEPTH, 9.7), q(u, D5, 9.7), q(u, DEPTH, 10.72)]; K.emit("mitgera", p if s > 0 else p[::-1], [(0, 1, 2)], [(0, 0), (1, 0), (0, 1)])
    for u in np.arange(.1, SPLIT + .1, .48): beam(q(u, -.5, 6.79), q(u, 1.15, 7.4), .09, .12, "fusta")                                    # cabirons del ràfec
    beam(q(.0, .1, 6.92), q(SPLIT + .1, .1, 6.92), .16, .18, "fusta"); slope(q(5.4, .55, 6.35), q(7.6, .55, 6.35), q(7.6, 2.1, 6.95), q(5.4, 2.1, 6.95))
    W2 = Wall(W.p(5.4, 0, -.54)[:2], W.p(7.6, 0, -.54)[:2]); W2.bar(0, 2.2, z(6.18), z(6.38), .02, "tendal")


def disc(u, h, r, d0, d1, side="bota", face="bota_fons"):
    relief(W, Polygon([(u + r * np.cos(a), z(h) + r * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 15)[:-1]]), d0, d1, face, side)


def tap(u, h):                   # aixeta de ferro
    beam(W.p(u, z(h), 0), W.p(u, z(h), .2), .1, .1, "ferro_rovell"); beam(W.p(u, z(h + .02), .16), W.p(u, z(h - .09), .3), .075, .07, "ferro_rovell"); beam(W.p(u, z(h), .13), W.p(u, z(h + .13), .13), .05, .05, "ferro_rovell"); beam(W.p(u - .09, z(h + .14), .13), W.p(u + .09, z(h + .14), .13), .04, .035, "ferro_rovell")


def shoe(r, t, k=1.12, leg=.8, n=14):   # ferradura cap per avall, centrada a (0, 0)
    a = np.linspace(-.08 * np.pi, 1.08 * np.pi, n); out = [(r * np.cos(x), r * k * np.sin(x)) for x in a]; inn = [((r - t) * np.cos(x), (r - t) * k * np.sin(x)) for x in a[::-1]]
    return Polygon([(r * .8, -r * leg * 1.6)] + out + [(-r * .8, -r * leg * 1.6), (-r * .8 + t, -r * leg * 1.6)] + inn + [(r * .8 - t, -r * leg * 1.6)])


def at(poly, u, h): return Polygon([(u + x, z(h) + y) for x, y in poly.exterior.coords])


def sign():
    """Rètol en banderola: post de fusta amb lletres, ferradura de bombetes i esquella."""
    U, c, h, r = 2.75, .72, 4.55, .5; w1 = Wall(W.p(U, 0, .0)[:2], W.p(U, 0, 1.5)[:2]); w2 = Wall(W.p(U, 0, 1.5)[:2], W.p(U, 0, .0)[:2]); s = shoe(r, .17)
    for w, m in ((w1, c), (w2, 1.5 - c)):
        relief(w, at(s, m, h), 0, .09, "ferradura", "fusta"); w.bar(m - .66, m + .66, z(5.34), z(5.62), .07, "fusta", d0=0); write(w, "LA QUADRA", m - .53, z(5.41), .135, d=.085)
        for q, n in ((.065, 21), (.125, 18)):
            e = Polygon(shoe(r - q, .0101).exterior.coords).exterior; N = len(e.coords); half = [e.interpolate(e.length / 2 * (i + .5) / n) for i in range(n)]
            for p in half: a, b = m + p.x, z(h) + p.y; k = .021; t = w.p(a, b, .115); v = [w.p(a + x, b + y, .09) for x, y in ((-k, -k), (k, -k), (k, k), (-k, k))]; K.emit("bombeta", [t] + v, [(0, 1, 2), (0, 2, 3), (0, 3, 4), (0, 4, 1)], [(0, 0)] * 5)
    for d in (.3, 1.14): beam(W.p(U, z(5.0), d), W.p(U, z(5.36), d), .025, .025, "ferro")
    beam(W.p(U, z(5.68), 0), W.p(U, z(5.68), 1.36), .05, .05, "ferro"); beam(W.p(U, z(6.2), 0), W.p(U, z(5.7), 1.2), .03, .03, "ferro")
    lathe(U, 4.06, c, [(.2, 0), (.215, .06), (.19, .12), (.15, .66), (.07, .72)], "ferro", 10); beam(W.p(U, z(3.92), c), W.p(U, z(4.1), c), .09, .09, "fusta"); beam(W.p(U, z(4.76), c), W.p(U, z(5.0), c), .05, .05, "ferro_rovell")


def ornaments():
    for u, h, k, m in ((.72, 3.98, 1.9, "fang"), (1.12, 3.92, 1.15, "vidre"), (1.42, 3.88, 1.1, "gerra_blava"), (1.75, 3.76, .8, "gerra_clara"), (1.96, 3.7, .75, "gerra_vermella"), (2.17, 3.62, .85, "gerra_groga"), (2.42, 3.5, .95, "gerra_clara")):
        lathe(u, h, .09 * k ** .5, [(.03 * k, 0), (.11 * k, .1 * k), (.12 * k, .17 * k), (.06 * k, .25 * k), (.075 * k, .28 * k)] if k < 1.5 else [(.04 * k, -.05), (.12 * k, .13 * k), (.13 * k, .2 * k), (.14 * k, .22 * k)], m, 9, .8)
    write(W, "LA QUADRA", 1.24, z(2.355), .125, d=.082); s = shoe(.095, .036)
    relief(W, at(s, .62, 2.43), .07, .09, "llauto"); relief(W, Polygon([(.92 - x, z(2.42) - y) for x, y in s.exterior.coords]), .07, .09, "llauto")
    for a, b, h0, h1, m in ((.1, .36, 3.0, 3.2, "rotol52"), (.12, .5, 1.3, 1.62, "avis"), (.2, .44, .84, 1.08, "columna"), (2.62, 2.8, 1.0, 1.98, "columna"), (3.2, 3.94, 1.02, 2.2, "dancing"), (3.52, 3.76, 3.08, 3.42, "placa"), (6.9, 7.42, 2.12, 2.72, "any1962"), (6.78, 7.56, .98, 2.04, "escenes")): W.bar(a, b, z(h0), z(h1), .02, "pedra"); W.face(R(a, b, z(h0), z(h1)), m, d=.025, uv01=True)
    lathe(2.7, 2.14, .06, [(.03, 0), (.075, .06), (.07, .13), (.03, .18), (.05, .21)], "gerra_clara", 8)
    for i, u in enumerate(np.arange(3.0, 4.2, .15)):                                                       # teuladet decoratiu
        relief(W, Polygon([(u + .07 * np.cos(a), z(2.72) + .07 * np.sin(a)) for a in np.linspace(0, np.pi, 6)]), 0, .17, "teula_cantell")
    for u, h in [(x, 4.55) for x in (1.75, 3.0, 4.1)] + [(x, 4.9) for x in (5.6, 7.0, 8.6)]:                         # gàrgoles de fang
        relief(W, Polygon([(u + .07 * np.cos(a), z(h) + .07 * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 9)[:-1]]), 0, .26, "totxo")
    disc(5.12, 3.29, .35, 0, .36); disc(5.86, 3.23, .28, 0, .1); disc(4.6, 3.15, .2, 0, .12)
    for d in (.1, .27): disc(5.12, 3.29, .362, d, d + .03, "ferro", "ferro")
    for u, h in ((6.55, 3.42), (6.98, 3.47), (7.42, 3.52)): tap(u, h)


def main():
    sc = trimesh.load(K.GLB); foot = json.load(open(K.JSON)); own = re.compile(r"^Hero_%s_" % NAME)
    for node in [n for n in sc.graph.nodes_geometry if own.match(n)]: sc.graph.transforms.remove_node(node)
    for g in [g for g in sc.geometry if own.match(g)]: sc.geometry.pop(g)
    K.MATS.clear(); K.MATS.update(MATS); K.buf.clear(); K.buf.update({k: ([], [], []) for k in MATS}); shell(); sign(); ornaments()
    for m, (_, _, uv) in K.buf.items():                          # les cobertes de prism porten coordenades UTM: a prop de zero perquè la textura no perdi precisió
        k = MATS[m][1] or 1; o = (471500 // k, 4607000 // k)
        for i, (a, b) in enumerate(uv):
            if abs(b) > 1e4: uv[i] = (a - o[0], b - o[1])
    n = K.add_meshes(sc, NAME, srgb=True)
    r2 = lambda g: [[round(x, 2), round(y, 2)] for x, y in g.exterior.coords[:-1]]; p = Polygon([K.game(*q) for q in rect(0, L, 0, D4)])
    foot["footprints"] = [f for f in foot["footprints"] if f["name"] != NAME] + [{"name": NAME, "polygon": r2(p.buffer(.35, join_style=2)), "solid": r2(p.buffer(-.05, join_style=2))}]
    sc.export(K.GLB); json.dump(foot, open(K.JSON, "w"), indent=1); print(f"La Quadra: {n} triangles, façana de {L:.1f} m. GLB {os.path.getsize(K.GLB) // 1024} KB")


if __name__ == "__main__":
    main()
