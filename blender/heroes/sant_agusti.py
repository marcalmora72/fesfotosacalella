#!/usr/bin/env python3
"""
Convent dels Agustins (c. de Balmes, 152): església blanca del 1709 amb una nau lateral baixa, torre de maó inclinada amb la creu de
ferro, convent dels anys seixanta i pati tancat amb mur, gelosia de formigó, reixa, pi i palmera.
Substitueix la versió de `herois2.py`.

Fonts (vegeu README.md):
  * planta: Catastro INSPIRE 2378001DG7027N, part per part, i ortofoto de l'ICGC (teulades i tanca);
  * descripció: fitxa 08035-16 dels Mapes de Patrimoni Cultural (node 96128) i les seves fotos;
  * façanes: foto de l'usuari i vistes públiques de Google Maps (2025), només com a referència visual, mesurades amb la planta
    (±0,3 m); cap textura conté píxels de fotografies.
PROVISIONAL: façanes de llevant i de migdia del convent, finestres del convent i posició exacta dels arbres.

Ús (es pot tornar a executar, sempre després de herois2.py):  python blender/heroes/sant_agusti.py
"""
import json, os, re
import numpy as np, trimesh
from PIL import Image, ImageDraw
from shapely.geometry import Polygon
import llobet_guri as K
import placa_ferrer as PF
from llobet_guri import R, V, Wall, beam, prism, quad, seg_arch
from cementiri import fronds
from hospital import slope
from la_quadra import relief
from orfeo import tube

NAME = "Heroi_SantAgusti"
O = V(472000, 4607600); P = lambda *q: [O + V(*p) for p in q]
A0, A1 = P((207.8, 86.1), (227.9, 98.7))                              # nau lateral: cantó de la façana i del darrere
F = Wall(A0, A0 + V(9.3, -15.0)); T, IN = F.t, -F.n                    # façana: u cap a migdia, IN cap a dins
G0 = 15.85; z = lambda h: G0 + h; AISLE, NAVE, TOW, LEN = 4.6, 13.55, 17.65, 23.7
gz = lambda p: float(K.ground((float(p[0]), float(p[1])))); q = lambda u, d: A0 + T * u + IN * d
BASE = 13.2


def tex_brick():
    im = K.noise_img(256, 256, (204, 118, 88), 8, 4); d = ImageDraw.Draw(im); rnd = np.random.default_rng(3)
    for j in range(32):
        for x in range(-16 if j % 2 else 0, 256, 32): c = int(rnd.integers(-12, 13)); d.rectangle([x + 1, j * 8 + 1, x + 30, j * 8 + 6], fill=(206 + c, 120 + c // 2, 90 + c // 2))
    for j in range(33): d.line([0, j * 8, 256, j * 8], fill=(160, 118, 96))
    return im


def tex_block():                  # gelosia de formigó: peces de 40 x 27 cm
    im = Image.new("RGB", (192, 128), (52, 54, 46)); d = ImageDraw.Draw(im); c = (170, 160, 138)
    for y in (0, 64):
        for x in (0, 96):
            d.rectangle([x, y, x + 95, y + 63], outline=c, width=7); d.line([x + 48, y, x + 48, y + 64], fill=c, width=6)
            for p in ((x, y, x + 48, y + 32), (x + 96, y, x + 48, y + 32), (x, y + 64, x + 48, y + 32), (x + 96, y + 64, x + 48, y + 32)): d.line(p, fill=c, width=7)
            d.ellipse([x + 38, y + 22, x + 58, y + 42], fill=c)
    return im


def tex_glass(w, h, nx, ny, frame, glass=(70, 80, 88)):
    im = Image.new("RGB", (w, h), frame); d = ImageDraw.Draw(im)
    for i in range(nx):
        for j in range(ny): d.rectangle([6 + i * (w - 6) // nx, 6 + j * (h - 6) // ny, (i + 1) * (w - 6) // nx, (j + 1) * (h - 6) // ny], fill=glass)
    return im


def tex_door():
    im = K.noise_img(192, 192, (112, 52, 42), 6, 4); d = ImageDraw.Draw(im); d.line([96, 0, 96, 192], fill=(66, 28, 24), width=4)
    for x in (14, 110):
        for y0, y1 in ((52, 108), (118, 180)): d.rectangle([x, y0, x + 68, y1], outline=(76, 34, 28), width=4)
        d.line([x + 34, 20, x + 34, 44], fill=(76, 34, 28), width=5); d.line([x + 24, 30, x + 44, 30], fill=(76, 34, 28), width=5)
    return im


def tex_shutter():
    im = Image.new("RGB", (96, 96), (226, 226, 220)); d = ImageDraw.Draw(im)
    for y in range(6, 92, 7): d.line([6, y, 90, y], fill=(176, 178, 176), width=2)
    d.line([48, 0, 48, 96], fill=(150, 152, 152), width=4); d.rectangle([1, 1, 94, 94], outline=(196, 196, 190), width=4); return im


def tex_gate():
    im = Image.new("RGB", (256, 96), (104, 100, 88)); d = ImageDraw.Draw(im)
    for x in range(4, 256, 13): d.line([x, 0, x, 70], fill=(186, 186, 180), width=4)
    d.rectangle([0, 0, 255, 5], fill=(186, 186, 180)); d.rectangle([0, 68, 255, 95], fill=(178, 176, 164)); return im


MATS = {
    "calc": (K.noise_img(256, 256, (238, 236, 230), 4, 5), 4.0), "calc_vell": (K.noise_img(256, 256, (222, 218, 206), 7, 6), 4.0), "teulada": (K.tex_tile(), 3.0), "facana_motllura": ((120, 74, 56), 0), "teula_cantell": ((128, 70, 50), 0), "maons": (tex_brick(), 2.0), "vora": (K.noise_img(64, 64, (182, 84, 68), 5, 3), 1.0),
    "terrat": (K.noise_img(256, 256, (176, 92, 82), 8, 5), 3.0), "terrat_clar": (K.noise_img(128, 128, (214, 212, 204), 5, 4), 3.0), "pedra": (K.noise_img(128, 128, (188, 164, 132), 10, 4), 1.0), "ferro": ((44, 50, 60), 0), "porta": (tex_door(), None), "vitrall": (tex_glass(96, 160, 3, 4, (92, 50, 36)), None), "vidre_bloc": (tex_glass(64, 256, 3, 14, (120, 116, 108), (54, 60, 62)), None),
    "persiana": (tex_shutter(), None), "vidriera": (tex_glass(256, 96, 6, 1, (110, 92, 74), (76, 96, 108)), None), "fusta": (K.noise_img(64, 64, (146, 96, 62), 8, 3), 1.0), "formigo": (K.noise_img(256, 256, (188, 174, 156), 9, 6), 4.0), "bloc": (K.noise_img(128, 128, (160, 148, 124), 10, 4), 1.5), "gelosia": (tex_block(), .8), "reixa": (tex_gate(), None),
    "sorra": (K.noise_img(256, 256, (198, 174, 138), 7, 5), 4.0), "cami": (K.noise_img(128, 128, (176, 170, 156), 8, 4), 3.0), "escorca": PF.MATS["escorca"], "fulles": PF.MATS["fulles"], "tronc": (K.noise_img(64, 64, (116, 92, 66), 14, 3), .6), "palma": ((92, 122, 58), 0), "fanal": ((232, 230, 220), 0),
}


def church():
    ap = (AISLE + NAVE) / 2; arch = lambda c, w, a, b: Polygon([(c - w / 2, z(a)), (c + w / 2, z(a))] + [(c + w / 2 * np.cos(t), z(b) - w / 2 + w / 2 * np.sin(t)) for t in np.linspace(0, np.pi, 9)])
    wins = [arch(7.55, .5, 4.95, 7.45), arch(ap, .98, 5.5, 8.15), arch(10.8, .5, 4.95, 7.45)]; door = seg_arch(ap - 1.25, ap + 1.25, BASE, z(2.75), .5); vent = R(ap - .22, ap + .22, z(9.7), z(10.2))
    F.wall(Polygon([(0, BASE), (NAVE, BASE), (NAVE, z(10.35)), (ap, z(12.4)), (AISLE, z(10.35)), (AISLE, z(6.0)), (0, z(4.2))]), "calc", [(o, .3, None) for o in wins] + [(door, .3, None), (vent, .1, "ferro")])
    for o in wins: F.face(o, "vitrall", d=-.3, uv01=True)
    F.face(seg_arch(ap - 1.25, ap + 1.25, gz(q(ap, 0)) - .1, z(2.75), .5), "porta", d=-.3, uv01=True); relief(F, door.buffer(.28, join_style=2).difference(door).intersection(R(0, 20, BASE, 40)), 0, .07, "pedra"); F.bar(ap - 1.6, ap + 1.6, BASE, gz(q(ap, 0)) + .06, .5, "pedra")
    for u in (ap - 1.85, ap + 1.85): F.bar(u - .11, u + .11, z(2.0), z(2.35), .22, "fanal", d0=.05); F.bar(u - .14, u + .14, z(2.35), z(2.42), .25, "ferro")
    n = Wall(q(AISLE, LEN), q(AISLE, 0)); s = Wall(q(NAVE, 0), q(NAVE, LEN)); a = Wall(q(0, LEN), q(0, 0)); b = Wall(q(NAVE, LEN), q(0, LEN))
    ow = [R(LEN - d - .5, LEN - d + .5, z(7.0), z(8.35)) for d in (3.4, 8.2, 13.4)]; n.wall(R(0, LEN, BASE, z(10.35)), "calc", [(o, .25, None) for o in ow])
    for o in ow: n.face(o, "vitrall", d=-.25, uv01=True); relief(n, o.buffer(.17, join_style=2).difference(o), 0, .06, "pedra")
    a.face(R(0, LEN, BASE, z(4.2)), "calc_vell"); s.face(R(0, LEN, BASE, z(10.35)), "calc"); b.face(Polygon([(0, BASE), (NAVE, BASE), (NAVE, z(4.2)), (NAVE - AISLE, z(6.0)), (NAVE - AISLE, z(10.35)), (NAVE - ap, z(12.4)), (0, z(10.35))]), "calc")
    p = lambda u, d, h: (*q(u, d), z(h)); k = (12.4 - 10.35) / (ap - AISLE); e = .42
    slope(p(AISLE - e, -.22, 10.45 - e * k), p(AISLE - e, LEN + .2, 10.45 - e * k), p(ap, LEN + .2, 12.5), p(ap, -.22, 12.5)); slope(p(NAVE + e, LEN + .2, 10.45 - e * k), p(NAVE + e, -.22, 10.45 - e * k), p(ap, -.22, 12.5), p(ap, LEN + .2, 12.5)); slope(p(-.4, -.22, 4.12), p(-.4, LEN + .2, 4.12), p(AISLE, LEN + .2, 6.1), p(AISLE, -.22, 6.1))
    # cossos baixos del darrere i del costat de la carretera (Catastro)
    prism(P((227.9, 98.7), (230.3, 94.8), (235.1, 87.2), (237.6, 88.8), (230.4, 100.2)), BASE, z(4.4), "calc_vell", top="terrat"); prism(P((207.0, 87.4), (207.8, 86.1), (215.3, 90.8), (213.0, 94.4)), BASE, z(2.7), "calc_vell", top="terrat")


def tower():                       # torre de maó que s'estreny cap amunt, amb la creu de ferro
    b = [q(NAVE, -.25), q(TOW, -.25), q(TOW, 5.2), q(NAVE, 5.2)]; m = sum(b) / 4; t = [m + (p - m) * V(.76, .76) for p in b]; h = 17.9
    lo, hi = [(*p, BASE) for p in b], [(*p, z(h)) for p in t]
    for i in range(4):
        j = (i + 1) % 4; a, c, d, e = lo[j], lo[i], hi[i], hi[j]; l = np.linalg.norm(b[i] - b[j]); quad("maons", a, c, d, e, uv=[(0, 0), (l / 2, 0), (l / 2 * .88, 9), (l / 2 * .12, 9)]) if np.dot(np.cross(np.subtract(c, a), np.subtract(e, a))[:2], (b[i] + b[j]) / 2 - m) > 0 else quad("maons", c, a, e, d, uv=[(0, 0), (l / 2, 0), (l / 2 * .88, 9), (l / 2 * .12, 9)])
    for i in range(4): beam((*(b[i] + (m - b[i]) * .03), BASE), (*(t[i] + (m - t[i]) * .03), z(h)), .34, .34, "vora")
    prism([m + (p - m) * 1.03 for p in t], z(h - .02), z(h + .16), "vora", top="terrat", bottom=True)
    f = lambda s, y: (*(q(NAVE + (TOW - NAVE) * s, -.25) + (m - q((NAVE + TOW) / 2, -.25)) * .24 * y), BASE + (z(h) - BASE) * y)
    y0, y1 = .28, .72; quad("vidre_bloc", *[tuple(np.array(f(s, y)) + np.append(F.n * .03, 0)) for s, y in ((.4, y0), (.6, y0), (.6, y1), (.4, y1))], uv=[(0, 0), (1, 0), (1, 1), (0, 1)])
    c, r = z(h + .16), [m + (p - m) * .9 for p in t]; top = c + 1.7
    for i in range(4): beam((*r[i], c), (*r[i], top), .11, .11, "ferro"); beam((*r[i], top), (*r[(i + 1) % 4], top), .1, .1, "ferro"); beam((*r[i], top - .1), (*m, c + .2), .1, .1, "ferro"); beam((*r[i], c + .1), (*m, top - .2), .09, .09, "ferro")
    beam((*m, c), (*m, z(22.9)), .24, .24, "ferro"); beam((*(m - T * .85), z(21.7)), (*(m + T * .85), z(21.7)), .24, .24, "ferro")


def convent():
    w = Wall(*P((217.1, 71.1), (221.5, 64.0))); door = seg_arch(1.4, 3.0, BASE, z(2.35), .7); r = [R(u, u + 1.05, z(h), z(h + 1.15)) for h in (3.6, 6.5, 9.4) for u in (1.2, 4.3, 6.4)] + [R(3.0, 3.5, z(h + .3), z(h + .9)) for h in (3.6, 6.5, 9.4)]
    w.wall(R(0, w.L, BASE, z(12.4)), "calc", [(o, .12, "persiana") for o in r] + [(door, .3, None), (R(4.4, 7.3, BASE, z(2.2)), .2, "vidriera")]); w.face(door, "porta", d=-.3, uv01=True); relief(w, door.buffer(.22, join_style=2).difference(door), 0, .06, "pedra")
    lo = P((217.1, 71.1), (221.5, 64.0), (228.8, 68.4), (226.0, 72.4), (228.4, 73.8), (231.0, 69.8), (236.9, 73.4), (232.4, 80.6), (221.8, 74.1)); hi = P((221.8, 74.1), (232.4, 80.6), (236.9, 73.4), (241.9, 76.5), (235.1, 87.2), (219.4, 77.6))
    for ring, h0, h1 in ((lo, BASE, 12.4), (hi, BASE, 15.1)):
        for a, b in zip(ring, ring[1:] + ring[:1]):
            x = Wall(a, b)
            if ring is lo and np.allclose(a, lo[0]): continue
            rows = (3.6, 6.5, 9.4) + (() if ring is lo else (12.4,)); n = int((x.L - .8) // 2.9)
            ho = [R(c - .5, c + .5, z(h), z(h + 1.2)) for h in rows for c in ((i + .5) * x.L / n for i in range(n))] if n else []; x.wall(R(0, x.L, h0, z(h1)), "calc", [(o, .1, "persiana") for o in ho]); x.bar(-.05, x.L + .05, z(h1 - .12), z(h1), .08, "calc_vell")
        K.flat(ring, z(h1), "terrat" if ring is hi else "terrat_clar")
    # àtic retirat amb coberta volada i barana
    at = P((219.0, 71.0), (222.6, 65.3), (229.0, 69.2), (226.4, 73.4), (225.4, 75.0)); prism(at, z(12.4), z(15.0), "calc", top="terrat_clar"); g = Wall(at[0], at[1]); g.face(R(.6, g.L - .3, z(12.7), z(14.8)), "vidriera", d=.03, uv01=True)
    prism([w.p(-.1, 0, .5)[:2], w.p(w.L, 0, .5)[:2], w.p(w.L, 0, -5)[:2], w.p(-.1, 0, -5)[:2]][::-1], z(15.0), z(15.35), "fusta", top="terrat_clar", bottom=True)
    for h in (.35, .7, 1.05): beam(w.p(.1, z(12.4 + h), -.1), w.p(w.L - .1, z(12.4 + h), -.1), .035, .035, "fanal")
    for u in np.linspace(.1, w.L - .1, 7): beam(w.p(u, z(12.4), -.1), w.p(u, z(13.45), -.1), .04, .04, "fanal")
    tube(P((234.0, 86.0))[0], [(.22, z(15.0)), (.22, z(17.2)), (.34, z(17.25)), (.34, z(17.5))], "ferro", 8)


def run(a, b, h, mat, thick=.2, name=None, base=1.0, lattice=False):       # mur que segueix el pendent a trams de 3 m
    a, b = np.array(a), np.array(b); n = max(1, round(np.linalg.norm(b - a) / 3))
    for i in range(n):
        p, r = a + (b - a) * i / n, a + (b - a) * (i + 1) / n; w = Wall(p, r); g = (gz(p) + gz(r)) / 2; bk = Wall(w.p(w.L, 0, -thick)[:2], w.p(0, 0, -thick)[:2]); m = g + (.75 if lattice else h)
        for x in (w, bk):
            x.face(R(0, x.L, g - base, m), mat)
            if lattice: x.face(R(0, x.L, m, g + h), "gelosia")
        w.bar(0, w.L, g + h, g + h + .07, .04, "formigo", d0=-thick - .04)
        if lattice: w.bar(-.14, .14, g - base, g + h + .1, .05, "calc_vell", d0=-thick - .05)
        for e in (0, w.L): f = [w.p(e, g - base, 0), w.p(e, g - base, -thick), w.p(e, g + h, -thick), w.p(e, g + h, 0)]; quad(mat, *f); quad(mat, *f[::-1])
    if name: d = b - a; d = V(d[1], -d[0]) / np.linalg.norm(d); PF.solid(f"{NAME}_{name}", [a, b, b - d * thick, a - d * thick], 0)


def yard():
    N0, N1, C0 = P((207.0, 87.9), (189.2, 67.6), (202.4, 47.4)); w = Wall(N1, C0); gate = 2.2, 7.1; ped = w.L - 4.0, w.L - 2.9
    run(N0, N1, 2.15, "formigo", name="mur_n2"); run(N1, w.p(gate[0], 0)[:2], 1.5, "calc", name="mur_cantonada"); run(w.p(gate[1], 0)[:2], w.p(9.9, 0)[:2], 1.5, "calc", name="mur_blanc"); run(w.p(9.9, 0)[:2], w.p(ped[0], 0)[:2], 1.55, "bloc", name="gelosia", lattice=True); run(w.p(ped[1], 0)[:2], C0, 1.55, "bloc", name="gelosia2", lattice=True)
    for (a, b), n in ((gate, "porta"), (ped, "porteta")): g = gz(w.p((a + b) / 2, 0)[:2]); [quad("reixa", *(f if s else f[::-1]), uv=[(0, 0), ((b - a) / 3, 0), ((b - a) / 3, 1), (0, 1)] if s else [(0, 1), ((b - a) / 3, 1), ((b - a) / 3, 0), (0, 0)]) for s in (1, 0) for f in [[w.p(a, g + .04, -.1), w.p(b, g + .04, -.1), w.p(b, g + 1.5, -.1), w.p(a, g + 1.5, -.1)]]]; PF.solid(f"{NAME}_{n}", [w.p(u, 0, d)[:2] for u, d in ((a, 0), (b, 0), (b, -.2), (a, -.2))], 0)
    PF.carpet(Polygon([N0, N1, C0, *P((216.5, 56.6), (221.5, 64.0), (217.1, 71.1), (207.8, 86.1))]), "sorra", .05); PF.carpet(Polygon([w.p(2.4, 0)[:2], w.p(6.9, 0)[:2], q(10.6, -.5), q(7.6, -.5)]), "cami", .08)
    def trunk(p, n, r=.2): PF.solid(f"{NAME}_{n}", [p + V(x, y) * r for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))], 0)
    p = P((202.6, 66.0))[0]; g = gz(p); beam((*p, g - .2), (*(p + V(.3, .2)), g + 3.4), .34, .34, "escorca"); trunk(p, "pi")                                                         # pi pinyer
    for i, (x, y, h, r) in enumerate(((0, 0, 5.4, 2.6), (2.1, .8, 4.9, 2.0), (-1.9, 1.3, 4.8, 2.0), (.8, -2.1, 4.8, 2.0), (-1.2, -1.7, 5.0, 1.8), (.7, 2.2, 4.9, 1.8))): PF.ball((*(p + V(x, y)), g + h), r, "fulles", .62, 20 + i, 2 if i == 0 else 1)
    p = P((195.8, 71.6))[0]; g = gz(p); tube(p, [(.45, g - .3), (.4, g + 1.2), (.46, g + 1.5)], "tronc", 9); fronds(p, g + 1.5, 2.7, 26); trunk(p, "palmera", .35)
    for i, (x, y, h, r) in enumerate(((208.2, 57.8, 3.6, 1.7), (204.8, 59.4, 1.4, 1.3), (212.8, 58.9, 1.2, 1.2))): p = P((x, y))[0]; g = gz(p); beam((*p, g - .2), (*p, g + h), .16, .16, "escorca"); PF.ball((*p, g + h), r, "fulles", .85, 40 + i); PF.ball((*(p + V(.9, .5)), g + h - .3), r * .75, "fulles", .85, 50 + i); trunk(p, f"arbust{i}", .15 if h > 2 else r * .6)
    for i, (x, y) in enumerate(((201.0, 61.0), (210.5, 61.5))): p = P((x, y))[0]; g = gz(p); tube(p, [(.06, g - .2), (.045, g + 2.9)], "fanal", 6); PF.ball((*p, g + 3.1), .24, "fanal"); trunk(p, f"fanal{i}", .07)


def main():
    sc = trimesh.load(K.GLB); foot = json.load(open(K.JSON)); own = re.compile(r"^(Hero_)?%s(_|$)" % NAME)
    for node in [n for n in sc.graph.nodes_geometry if own.match(n)]: sc.graph.transforms.remove_node(node)
    for g in [g for g in sc.geometry if own.match(g)]: sc.geometry.pop(g)
    K.MATS.clear(); K.MATS.update(MATS); PF.MATS.update(MATS); PF.SOLID.clear(); K.buf.clear(); K.buf.update({k: ([], [], []) for k in MATS})
    PF.solid(NAME, [q(0, 0), q(TOW, -.25), *P((221.5, 64.0), (241.9, 76.5), (230.4, 100.2), (227.9, 98.7))], 0); PF.solid(NAME + "_annex", P((207.0, 87.4), (207.8, 86.1), (215.3, 90.8), (213.0, 94.4)), 0)
    for f in (church, tower, convent, yard): f()
    for m, (_, _, uv) in K.buf.items():                          # les cobertes de prism porten coordenades UTM
        k = MATS[m][1] or 1; o = (472000 // k, 4607600 // k)
        for i, (a, b) in enumerate(uv):
            if abs(b) > 1e4: uv[i] = (a - o[0], b - o[1])
    n = K.add_meshes(sc, NAME, srgb=True); r2 = lambda g: [[round(x, 2), round(y, 2)] for x, y in g.exterior.coords[:-1]]
    foot["footprints"] = [f for f in foot["footprints"] if f["name"] != NAME and not f["name"].startswith(NAME + "_")] + [{"name": k, "polygon": r2(p.buffer(.6 if k == NAME else .05, join_style=2)), "solid": r2(p)} for k, p in PF.SOLID]
    sc.export(K.GLB); json.dump(foot, open(K.JSON, "w"), indent=1); print(f"Convent de Sant Agustí: {n} triangles. GLB {os.path.getsize(K.GLB) // 1024} KB")


if __name__ == "__main__":
    main()
