#!/usr/bin/env python3
"""
Can Marrè (c. del Raval, 17-21): casa noucentista de Jeroni Martorell, amb cinc arcs al segon pis, quatre finestrals amb pilastres al
primer, balcó corregut de balustrada fins a la terrassa del garatge i pati tancat amb mur, reixa i pilars amb fanals.
Substitueix la versió pintada de `patrimoni_heroes.py`.

Fonts (vegeu README.md):
  * planta: Catastro INSPIRE 1672713DG7017S, part per part, i ortofoto de l'ICGC (carener i fondària del pati);
  * composició de les obertures: fitxa 08035-41 dels Mapes de Patrimoni Cultural (node 96400) i les seves fotos;
  * façana i mur: foto de l'usuari i vistes públiques de Google Maps (juny de 2023), només com a referència visual, mesurades amb la
    planta (±0,3 m); cap textura conté píxels de fotografies.
PROVISIONAL: alçades, façana lateral i del darrere, forja i relleus (simplificats).

Ús (es pot tornar a executar, sempre després de patrimoni_heroes.py):  python blender/heroes/can_marre.py
"""
import json, os, re
import numpy as np, trimesh
from PIL import Image, ImageDraw
from shapely.geometry import Polygon
import llobet_guri as K
import placa_ferrer as PF
from llobet_guri import R, V, Wall, beam, prism, quad
from hospital import slope
from la_quadra import relief

NAME = "Heroi_CanMarre"
O = V(471500, 4607000); P = lambda *q: [O + V(*p) for p in q]
F0, C, F1, B1, B0 = P((44.3, 27.3), (41.9, 31.0), (35.6, 40.8), (19.4, 33.4), (24.9, 23.0))
F = Wall(F0, F1); L = F.L; U = float(np.dot(C - F0, F.t))        # façana sencera; el cos principal comença a U
SIDE = Wall(B0, C); PATI = 2.5
G = max(float(K.ground(F.p(u, 0, 1.2)[:2])) for u in (0, L)); z = lambda h: G + h; BASE = G - 1.5
FLOOR, EAVE = 4.95, 11.75                                        # terrassa del primer pis i ràfec


def tex_shutter():
    im = Image.new("RGB", (64, 128), (98, 62, 58)); d = ImageDraw.Draw(im)
    for y in range(0, 128, 8): d.line([0, y, 64, y], fill=(66, 40, 38), width=2); d.line([0, y + 3, 64, y + 3], fill=(116, 78, 72), width=2)
    return im


def tex_window():
    im = Image.new("RGB", (128, 192), (86, 58, 42)); d = ImageDraw.Draw(im)
    for x in (10, 69): d.rectangle([x, 8, x + 49, 184], fill=(70, 84, 92)); d.rectangle([x, 70, x + 49, 76], fill=(86, 58, 42)); d.polygon([(x, 8), (x + 30, 8), (x, 60)], fill=(112, 130, 138))
    return im


def tex_iron(bg):                 # forja de volutes
    im = Image.new("RGB", (256, 384), bg); d = ImageDraw.Draw(im); c = (92, 52, 44) if sum(bg) < 200 else (70, 42, 38)
    for y in range(32, 384, 64):
        for x in range(32, 256, 64):
            for r in (26, 17, 8): d.ellipse([x - r, y - r, x + r, y + r], outline=c, width=5)
    for x in range(0, 257, 64): d.line([x, 0, x, 384], fill=c, width=6)
    for y in range(0, 385, 128): d.line([0, y, 256, y], fill=c, width=10)
    d.rectangle([2, 2, 253, 381], outline=c, width=10); return im


def tex_gate():
    im = Image.new("RGB", (256, 160), (206, 188, 138)); d = ImageDraw.Draw(im)
    for x in range(0, 256, 16): d.line([x, 0, x, 160], fill=(170, 150, 104), width=3)
    d.rectangle([0, 0, 255, 159], outline=(84, 44, 40), width=8); d.line([0, 104, 256, 104], fill=(84, 44, 40), width=9); return im


def tex_relief():                 # fris de garlandes, dibuix propi
    im = Image.new("RGB", (256, 72), (206, 188, 156)); d = ImageDraw.Draw(im)
    for s in (-1, 1):
        for k in range(4): x = 128 + s * (22 + k * 26); d.arc([x - 14, 20 + k % 2 * 8, x + 14, 48 + k % 2 * 8], 0, 330, fill=(164, 142, 108), width=5)
    d.ellipse([112, 18, 144, 56], fill=(222, 206, 178), outline=(164, 142, 108), width=3); d.rectangle([2, 2, 253, 69], outline=(176, 156, 122), width=3); return im


MATS = {
    "estuc": (K.noise_img(256, 256, (226, 194, 150), 6, 5), 4.0), "pedra_clara": (K.noise_img(128, 128, (218, 204, 176), 5, 4), 2.0), "pedra_mur": (K.noise_img(256, 256, (200, 174, 138), 6, 6), 3.0), "pedra_fosca": (K.noise_img(128, 128, (146, 126, 100), 14, 5), 1.5),
    "mitgera": (K.noise_img(256, 256, (216, 200, 172), 6, 6), 5.0), "terrat": (K.noise_img(256, 256, (178, 128, 98), 9, 5), 3.0), "teulada": (K.tex_tile(), 3.0), "facana_motllura": ((186, 168, 136), 0), "teula_cantell": ((168, 96, 66), 0),
    "persiana": (tex_shutter(), None), "finestra": (tex_window(), None), "reixa": (tex_iron((40, 38, 38)), None), "porta_forja": (tex_iron((58, 34, 32)), None), "garatge": (tex_gate(), None), "fris": (tex_relief(), None), "forja": ((92, 50, 42), 0), "fanal": ((238, 206, 120), 0), "terra": (K.noise_img(128, 128, (170, 156, 134), 8, 4), 2.0),
}


def basket(c, w, z0, zs, rise, n=14):      # arc carpanell: brancals fins a zs i mitja el·lipse
    return Polygon([(c - w / 2, z0), (c + w / 2, z0)] + [(c + w / 2 * np.cos(a), zs + rise * np.sin(a) ** .8) for a in np.linspace(0, np.pi, n)])


def baluster(x, y, z0, h):
    r = [(.035, 0), (.075, .28), (.03, .62), (.06, .9), (.06, 1)]; ring = lambda s, t: [(x + s * np.cos(a), y + s * np.sin(a), z0 + h * t) for a in np.linspace(0, 2 * np.pi, 6)[:-1]]
    for (a, s), (b, t) in zip(r, r[1:]):
        p, q = ring(a, s), ring(b, t)
        for i in range(5): j = (i + 1) % 5; quad("pedra_clara", p[i], p[j], q[j], q[i])


def balustrade(w, u0, u1, z0, d, h=.95, posts=None, solid=()):
    """Barana de balustrada entre u0 i u1, amb el centre a `d` de la paret i daus als `posts`; `solid`: trams cecs."""
    w.bar(u0, u1, z0, z0 + .14, d + .11, "pedra_clara", d0=d - .11); w.bar(u0, u1, z0 + h - .13, z0 + h, d + .14, "pedra_clara", d0=d - .14)
    quad("pedra_clara", w.p(u1, z0 + h, d - .14), w.p(u0, z0 + h, d - .14), w.p(u0, z0 + h - .13, d - .14)[:3], w.p(u1, z0 + h - .13, d - .14))
    ps = sorted(posts or [u0 + .16, u1 - .16])
    for p in ps: w.bar(p - .16, p + .16, z0, z0 + h + .02, d + .15, "pedra_clara", d0=d - .15); quad("pedra_clara", w.p(p + .16, z0, d - .15), w.p(p - .16, z0, d - .15), w.p(p - .16, z0 + h, d - .15), w.p(p + .16, z0 + h, d - .15))
    for a, b in zip(ps, ps[1:]):
        a, b = a + .16, b - .16
        if any(s < (a + b) / 2 < t for s, t in solid): w.bar(a, b, z0, z0 + h - .1, d + .08, "pedra_clara", d0=d - .08); w.bar(a + .12, b - .12, z0 + .24, z0 + h - .24, d + .1, "pedra_clara", d0=d); quad("pedra_clara", w.p(b, z0, d - .08), w.p(a, z0, d - .08), w.p(a, z0 + h, d - .08), w.p(b, z0 + h, d - .08)); continue
        n = max(1, round((b - a) / .24))
        for i in range(n): x, y, _ = w.p(a + (b - a) * (i + .5) / n, 0, d); baluster(x, y, z0 + .14, h - .27)


def arch_window(w, c, sill, top, width, mat="finestra", key=True):
    o = Polygon([(c - width / 2, sill), (c + width / 2, sill)] + [(c + width / 2 * np.cos(a), top - width / 2 + width / 2 * np.sin(a)) for a in np.linspace(0, np.pi, 11)])
    fr = o.buffer(.2, join_style=2).intersection(R(c - 2, c + 2, sill, top + 1)).difference(o); relief(w, fr, 0, .07, "pedra_clara")
    if key: relief(w, Polygon([(c - .1, top - .02), (c + .1, top - .02), (c + .16, top + .34), (c - .16, top + .34)]), 0, .15, "pedra_clara")
    return o, .28, mat


def eaves(w, u0, u1):
    w.bar(u0 - .1, u1 + .1, z(EAVE - .62), z(EAVE - .5), .1, "pedra_clara"); w.bar(u0 - .6, u1 + .6, z(EAVE - .12), z(EAVE + .06), .62, "pedra_clara", d0=-.1)
    for u in np.arange(u0 + .2, u1, .55): w.bar(u - .1, u + .1, z(EAVE - .42), z(EAVE - .12), .46, "pedra_clara"); w.bar(u - .1, u + .1, z(EAVE - .58), z(EAVE - .42), .2, "pedra_clara")


def front():
    w = F; f = z(FLOOR); arcs = [U + 1.35 + i * (L - U - 2.7) / 4 for i in range(5)]; wins = [U + 1.35 + i * (L - U - 2.7) / 3 for i in range(4)]
    ground = [(basket(2.3, 3.2, z(-.1), z(2.55), 1.15), .35, "reixa"), (basket(6.75, 1.25, z(-.1), z(2.75), .62), .4, "reixa"), (basket(9.7, 1.6, z(-.1), z(2.75), .8), .25, "persiana"), (basket(13.35, 2.5, z(-.1), z(2.65), 1.05), .25, "persiana")]
    up = [arch_window(w, c, z(8.45), z(10.35), 1.02) for c in arcs]; mid = [(R(c - .58, c + .58, z(5.0), z(6.95)), .22, "persiana") for c in wins]
    w.wall(Polygon([(0, BASE), (L, BASE), (L, z(EAVE)), (U, z(EAVE)), (U, f), (0, f)]), "estuc", [(o, d, None) for o, d, _ in ground + up + mid])
    for o, d, m in ground + up + mid: w.face(o, m, d=-d, uv01=True)
    for (o, _, _), c, wd in zip(ground, (2.3, 6.75, 9.7, 13.35), (3.2, 1.25, 1.6, 2.5)):       # arquivolta, pilastres amb capitell i clau
        _, _, _, t = o.bounds; zs = z(2.6); relief(w, o.buffer(.3).intersection(R(c - 3, c + 3, zs, t + 1)).difference(o), 0, .1, "pedra_clara")
        for s in (-1, 1): x = c + s * (wd / 2 + .15); w.bar(x - .16, x + .16, BASE, z(2.25), .1, "pedra_clara"); w.bar(x - .2, x + .2, z(2.25), z(2.52), .15, "pedra_clara"); w.bar(x - .23, x + .23, z(2.52), z(2.62), .19, "pedra_clara")
        relief(w, Polygon([(c - .16, t - .03), (c + .16, t - .03), (c + .24, t + .5), (c - .24, t + .5)]), 0, .2, "pedra_clara")
    door = R(5.82, 7.68, z(2.6), z(4.12)).difference(ground[1][0].buffer(.3)); relief(w, door, 0, .06, "pedra_clara"); w.bar(5.75, 7.75, z(4.12), z(4.3), .16, "pedra_clara")   # carcanyols del portal
    for c in wins:                                                                              # finestrals amb pilastres, fris i cornisa
        for s in (-1, 1): x = c + s * .78; w.bar(x - .16, x + .16, f, z(6.95), .08, "pedra_clara"); w.bar(x - .2, x + .2, z(6.95), z(7.12), .13, "pedra_clara"); w.bar(x - .16, x + .16, z(7.12), z(7.5), .09, "pedra_clara")
        w.bar(c - .62, c + .62, z(7.0), z(7.5), .05, "pedra_clara"); w.face(R(c - .6, c + .6, z(7.04), z(7.46)), "fris", d=.055, uv01=True); w.bar(c - 1.02, c + 1.02, z(7.5), z(7.68), .2, "pedra_clara")
    w.bar(U, L, z(7.78), z(7.92), .12, "pedra_clara"); w.bar(U, L, z(9.35), z(9.43), .05, "pedra_clara")
    a, b = (arcs[0] + arcs[1]) / 2, (arcs[3] + arcs[4]) / 2                                       # balcó central de tres arcs i dos ampits
    w.bar(a, b, z(8.1), z(8.38), .7, "pedra_clara"); balustrade(w, a, b, z(8.38), .56, .85, [a + .16, (arcs[1] + arcs[2]) / 2, (arcs[2] + arcs[3]) / 2, b - .16])
    for u in (a + .3, (arcs[1] + arcs[2]) / 2, (arcs[2] + arcs[3]) / 2, b - .3): w.bar(u - .13, u + .13, z(7.8), z(8.1), .5, "pedra_clara")
    for c in (arcs[0], arcs[4]): w.bar(c - .85, c + .85, z(8.2), z(8.38), .24, "pedra_clara"); balustrade(w, c - .8, c + .8, z(8.38), .12, .8)
    eaves(w, U, L)
    # balcó corregut del primer pis, fins a la terrassa del garatge
    D = 1.25; w.bar(0, L, z(4.5), z(4.72), D - .12, "pedra_clara"); w.bar(-.05, L + .05, z(4.72), f, D + .1, "pedra_clara"); quad("terrat", w.p(0, f + .01, D), w.p(L, f + .01, D), w.p(L, f + .01, 0), w.p(0, f + .01, 0))
    for c in (4.42, 11.6): w.bar(c - .17, c + .17, z(3.95), z(4.5), .75, "pedra_clara"); w.bar(c - .17, c + .17, z(3.6), z(3.95), .4, "pedra_clara")
    ps = [.16, 3.2, 4.4]
    for c in wins: ps += [c - .72, c + .72]
    balustrade(w, 0, L, f, D - .1, .95, ps + [L - .16], solid=[(0, 3.2)] + [(p + .72, q - .72) for p, q in zip(wins, wins[1:])])


def sides():
    w = SIDE; n = 6; cs = [w.L - 1.6 - i * (w.L - 3.2) / (n - 1) for i in range(n)]; up = [arch_window(w, c, z(8.45), z(10.35), 1.02) for c in cs]; mid = [(R(c - .55, c + .55, z(5.0), z(7.0)), .2, "persiana") for c in cs[::2]]
    w.wall(R(0, w.L, BASE, z(EAVE)), "estuc", [(o, d, m) for o, d, m in mid] + [(o, d, None) for o, d, _ in up])
    for o, d, m in up: w.face(o, m, d=-d, uv01=True)
    for c in cs: w.bar(c - .8, c + .8, z(8.2), z(8.38), .24, "pedra_clara"); balustrade(w, c - .75, c + .75, z(8.38), .12, .8)
    for o, _, _ in mid: a, _, b, t = o.bounds; relief(w, o.buffer(.16, join_style=2).difference(o), 0, .07, "pedra_clara"); w.bar(a - .3, b + .3, t + .16, t + .32, .16, "pedra_clara")
    w.bar(0, w.L, z(7.78), z(7.92), .12, "pedra_clara"); eaves(w, 0, w.L)
    for a, b in ((F1, B1), (B1, B0)):
        x = Wall(a, b); x.wall(R(0, x.L, BASE, z(EAVE)), "mitgera", [(R(c - .5, c + .5, z(8.6), z(10.2)), .2, "finestra") for c in np.arange(1.8, x.L - 1, 2.6)] if b is B0 else []); x.bar(-.3, x.L + .3, z(EAVE - .12), z(EAVE + .06), .4, "pedra_clara", d0=-.1)
    # coberta de quatre vessants: carener paral·lel al costat llarg
    ov = .6; c = [np.array(q) for q in Polygon([C, F1, B1, B0]).buffer(ov, join_style=2).exterior.coords[:-1]]; near = lambda q: min(c, key=lambda p: np.linalg.norm(p - q)); c0, f1, b1, b0 = map(near, (C, F1, B1, B0))
    mf, mb = (c0 + f1) / 2, (b0 + b1) / 2; h = np.linalg.norm(c0 - f1) / 2; t = (mb - mf) / np.linalg.norm(mb - mf); r0, r1 = mf + t * h, mb - t * h; e, k = z(EAVE + .08), z(EAVE + 2.55)
    slope((*c0, e), (*b0, e), (*r1, k), (*r0, k)); slope((*b1, e), (*f1, e), (*r0, k), (*r1, k))
    for p, q, r in ((f1, c0, r0), (b0, b1, r1)): a, b, m = (*p, e), (*q, e), (*r, k); tri = (a, b, m) if np.cross(np.subtract(b, a), np.subtract(m, a))[2] > 0 else (b, a, m); l = np.linalg.norm(p - q); K.emit("teulada", tri, [(0, 1, 2)], [(0, 0), (l / 3, 0), (l / 6, h / 3)])
    # cossos baixos: garatge i terrassa del costat i del darrere (Catastro)
    prism(P((37.3, 24.0), (44.3, 27.3), (41.9, 31.0), (35.1, 27.8)), BASE, z(FLOOR), "estuc", top="terrat"); prism(P((10.8, 23.7), (15.9, 13.7), (22.9, 17.1), (27.3, 19.2), (33.2, 22.0), (37.3, 24.0), (35.1, 27.8), (24.9, 23.0), (21.0, 30.5), (16.2, 28.2), (14.5, 31.3), (8.3, 28.5)), BASE, z(FLOOR - .4), "mitgera", top="terrat")
    prism(P((21.0, 30.5), (19.4, 33.4), (14.5, 31.3), (16.2, 28.2)), BASE, z(9.2), "mitgera", top="terrat")
    s = Wall(*P((37.3, 24.0), (44.3, 27.3))); balustrade(s, 0, s.L, z(FLOOR), -.15, .95, [.16, 2.6, 5.1, s.L - .16])


def scroll(w, u, z0, d, s=1):
    for r in (.13, .07): q = [(u + s * (r + .02) + r * np.cos(a), z0 + .17 + r * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 7)]; [beam(w.p(*a, d), w.p(*b, d), .018, .025, "forja") for a, b in zip(q, q[1:])]


def fence(w, u0, u1, z0, d):
    w.bar(u0, u1, z0 + .02, z0 + .05, d + .02, "forja", d0=d - .02); n = round((u1 - u0) / .62)
    for i in range(n): u = u0 + (u1 - u0) * (i + .5) / n; beam(w.p(u, z0, d), w.p(u, z0 + .5, d), .025, .025, "forja"); scroll(w, u, z0 + .03, d); scroll(w, u, z0 + .03, d, -1)


def pier(w, c, r, h, lamp):
    d0, d1 = PATI - .55, PATI + .06; x = lambda a, z0, z1, m: prism([w.p(c + i, 0, (d0 + d1) / 2 + j)[:2] for i, j in ((-a, .3 + a - r), (a, .3 + a - r), (a, -.3 - a + r), (-a, -.3 - a + r))], z0, z1, m, top=m, bottom=True)
    x(r, BASE, z(h - .4), "pedra_mur"); x(r + .06, BASE, z(.45), "pedra_mur"); w.bar(c - r + .1, c + r - .1, z(.7), z(h - .75), PATI + .09, "pedra_mur", d0=PATI)
    for k, (a, q0, q1) in enumerate(((.05, -.42, -.34), (.09, -.34, -.18), (.17, -.18, -.06), (.1, -.06, 0))): x(r + a, z(h + q0), z(h + q1), "pedra_fosca" if k > 1 else "pedra_mur")
    PF.solid(f"{NAME}_pilar{c:.0f}", [w.p(c + i, 0, j)[:2] for i, j in ((-r, d1), (r, d1), (r, d0), (-r, d0))], 0)
    if lamp:
        m = w.p(c, 0, (d0 + d1) / 2)[:2]; q = lambda s: [m + V(i, j) * s for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; prism(q(.05), z(h), z(h + .14), "forja", top="forja"); prism(q(.15), z(h + .14), z(h + .6), "fanal", top="forja", bottom=True); prism(q(.21), z(h + .6), z(h + .66), "forja", top="forja", bottom=True); prism(q(.08), z(h + .66), z(h + .78), "forja", top="forja")
        for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1)): beam((*(m + V(i, j) * .15), z(h + .14)), (*(m + V(i, j) * .15), z(h + .6)), .03, .03, "forja")


def yard():
    w, D = F, PATI; g = max(float(K.ground(w.p(u, 0, D)[:2])) for u in (0, L)) + .04; quad("terra", *[(*w.p(u, 0, d)[:2], g) for u, d in ((0, D), (L, D), (L, 0), (0, 0))])
    for c, r, h, lamp in ((.32, .32, 3.15, 0), (4.35, .36, 3.35, 1), (6.0, .32, 3.2, 1), (L - .36, .36, 3.2, 0)): pier(w, c, r, h, lamp)
    # garatge
    w.bar(.64, 3.99, z(2.2), z(2.55), D + .03, "pedra_fosca", d0=D - .4); w.face(R(.64, 3.99, BASE, z(2.2)), "garatge", d=D - .2, uv01=True); fence(w, .7, 3.95, z(2.55), D - .15)
    w.face(R(4.71, 5.68, z(-.05), z(2.5)), "porta_forja", d=D - .2, uv01=True); [w.bar(a, a + .05, z(-.1), z(2.5), D - .15, "forja", d0=D - .25) for a in (4.71, 5.63)]; fence(w, 4.75, 5.65, z(2.45), D - .2); w.bar(4.6, 5.8, BASE, z(.08), D + .1, "pedra_clara", d0=D - .5)
    u0, u1 = 6.32, L - .72; w.bar(u0, u1, BASE, z(2.2), D - .06, "pedra_mur", d0=D - .32); w.bar(u0, u1, BASE, z(.42), D + .02, "pedra_mur", d0=D - .1); w.bar(u0, u1, z(.42), z(.62), D - .02, "pedra_mur", d0=D - .1)
    for a, b, m in ((1.98, 2.08, D - .01), (2.08, 2.2, D + .03), (2.2, 2.42, D + .08)): w.bar(u0, u1, z(a), z(b), m, "pedra_fosca" if b > 2.3 else "pedra_mur", d0=D - .36)
    fence(w, u0, u1, z(2.42), D - .15)
    back = Wall(w.p(u1, 0, D - .32)[:2], w.p(u0, 0, D - .32)[:2]); back.face(R(0, back.L, BASE, z(2.42)), "pedra_mur"); w2 = Wall(w.p(3.99, 0, D - .4)[:2], w.p(.64, 0, D - .4)[:2]); w2.face(R(0, w2.L, BASE, z(2.55)), "mitgera")
    # parets dels dos costats del pati, amb la balustrada que torna cap al carrer
    for a, sgn in ((L, 1), (0, -1)):
        p, q = w.p(a, 0, 0)[:2], w.p(a, 0, D - .5)[:2]; inn = Wall(p, q); inn = inn if np.dot(inn.n, w.t) * -sgn > 0 else Wall(q, p); inn.bar(0, inn.L, BASE, z(4.72), 0, "estuc", d0=-.28); inn.bar(0, inn.L, z(4.72), z(FLOOR), .1, "pedra_clara", d0=-.3); balustrade(inn, 0, inn.L, z(FLOOR), -.12, .95); out = Wall(inn.p(inn.L, 0, -.28)[:2], inn.p(0, 0, -.28)[:2]); out.face(R(0, out.L, BASE, z(FLOOR)), "mitgera")
        PF.solid(f"{NAME}_costat{int(a)}", [inn.p(u, 0, d)[:2] for u, d in ((0, 0), (inn.L, 0), (inn.L, -.28), (0, -.28))], 0)
    for n, a, b in (("garatge", .64, 3.99), ("porta", 4.71, 5.68), ("mur", u0, u1)): PF.solid(f"{NAME}_{n}", [w.p(u, 0, d)[:2] for u, d in ((a, D), (b, D), (b, D - .3), (a, D - .3))], 0)


def main():
    sc = trimesh.load(K.GLB); foot = json.load(open(K.JSON)); own = re.compile(r"^Hero_%s_" % NAME)
    for node in [n for n in sc.graph.nodes_geometry if own.match(n)]: sc.graph.transforms.remove_node(node)
    for g in [g for g in sc.geometry if own.match(g)]: sc.geometry.pop(g)
    K.MATS.clear(); K.MATS.update(MATS); PF.SOLID.clear(); K.buf.clear(); K.buf.update({k: ([], [], []) for k in MATS})
    PF.solid(NAME, P((44.3, 27.3), (35.6, 40.8), (14.5, 31.3), (8.3, 28.5), (15.9, 13.7)), 0)
    for f in (front, sides, yard): f()
    for m, (_, _, uv) in K.buf.items():                          # les cobertes de prism porten coordenades UTM
        k = MATS[m][1] or 1; o = (471500 // k, 4607000 // k)
        for i, (a, b) in enumerate(uv):
            if abs(b) > 1e4: uv[i] = (a - o[0], b - o[1])
    n = K.add_meshes(sc, NAME, srgb=True); r2 = lambda g: [[round(x, 2), round(y, 2)] for x, y in g.exterior.coords[:-1]]
    foot["footprints"] = [f for f in foot["footprints"] if f["name"] != NAME and not f["name"].startswith(NAME + "_")] + [{"name": k, "polygon": r2(p.buffer(.3 if k == NAME else .05, join_style=2)), "solid": r2(p)} for k, p in PF.SOLID]
    sc.export(K.GLB); json.dump(foot, open(K.JSON, "w"), indent=1); print(f"Can Marrè: {n} triangles, terra {G:.2f}. GLB {os.path.getsize(K.GLB) // 1024} KB")


if __name__ == "__main__":
    main()
