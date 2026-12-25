#!/usr/bin/env python3
"""
Torre Macaya (C. Anselm Clavé, 96) amb la forma real, i la casa vermella del costat.

El model antic era a la parcel·la del veí i tenia una torre que no existeix. La Torre Macaya és el pavelló de mar de la
casa del c. Sant Josep: planta baixa, pis i golfes, carener paral·lel al carrer, gran ràfec de fusta amb arc de mig
punt a la façana del pati, gablet trilobulat al carrer, franges amb rajoles blaves, forja blava i tanca amb portalada.

Fonts (vegeu README.md):
  * planta: Catastro INSPIRE, 1971720DG7017S (part 12) i 1971707DG7017S (la casa vermella), EPSG:25831;
  * alçades sobre el carrer: LiDAR 1 m de l'ICGC 2021-2023 (carener 12,0 m, ràfec 8,2 m; casa vermella 13,5 m);
  * façanes: fitxa 96249 de patrimonicultural.diba.cat, les seves quatre fotos i dues de l'usuari (només com a
    referència visual: mides preses sobre la foto frontal, ±0,3 m; cap textura conté píxels de fotografies).
PROVISIONAL (no surt a cap foto): façana de darrere, planta baixa del pati sota el balcó, cos petit posterior, darrere i
costats de la casa vermella, i el tram de tanca de més a ponent.

Ús (es pot tornar a executar):  python blender/heroes/torre_macaya.py
"""
import json, math, os, re
import mapbox_earcut, numpy as np, trimesh
from PIL import Image, ImageDraw
from shapely.geometry import LineString, Point, Polygon
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
from orfeo import tube
import llobet_guri as K
from llobet_guri import R, V, Wall, beam, ground, quad, seg_arch, unit

NAME, NEXT = "Heroi_Macaya", "Heroi_MacayaVeina"
E_ = lambda a, b: V(471000 + a, 4606000 + b)
O, E, F = E_(834.05, 900.31), E_(840.51, 903.18), E_(831.20, 906.18)      # cantó del pati, cantó del veí, darrere
RING = [O, E, E_(836.02, 911.78), E_(833.45, 910.66), E_(834.75, 907.82), F]
VEI = [E, E_(845.43, 905.39), E_(837.91, 919.79), E_(834.82, 925.69), E_(834.70, 925.93), E_(832.03, 924.54), E_(834.66, 919.49), E_(833.03, 917.51), E_(836.02, 911.78)]
T = unit(E - O); N = -K.right(T); L, D = float(np.linalg.norm(E - O)), float(np.dot(F - O, N))
Z0 = min(ground(p) for p in (O, E, VEI[1])); BASE = Z0 - .6
G = lambda u, v, z: (*(O + T * u + N * v), Z0 + z)
C, AX, RIDGE, PEND, OV = 3.43, 3.1, 12.1, .93, 1.1                        # eix del gablet, carener, pendent i volada
DW, DTOP, DPEND = 1.65, 11.75, 1.3                                       # gablet: mitja amplada, cim i pendent
main_h = lambda u, v: RIDGE - PEND * abs(v - AX)
dorm_h = lambda u, v: DTOP - DPEND * abs(u - C)

STUCCO, WOOD, WOOD_D, BLUE, IRON, BRICK, CREAM = (226, 206, 172), (128, 72, 54), (88, 48, 38), (36, 112, 196), (44, 44, 48), (166, 82, 66), (228, 212, 184)


def tex_dark_tile():   # teula plana fosca, 2 × 2 m
    im = K.noise_img(256, 256, (78, 68, 66), 4, 8); d = ImageDraw.Draw(im, "RGBA")
    for r in range(8):
        for k in range(-1, 9):
            x = (k + .5 * (r % 2)) * 32; v = int(K.rnd.integers(-20, 20))
            d.rectangle([x, r * 32, x + 31, r * 32 + 31], fill=(255, 235, 220, v * 2) if v > 0 else (20, 14, 14, -v * 3)); d.rectangle([x, r * 32, x + 4, r * 32 + 31], fill=(24, 18, 18, 110))
        d.rectangle([0, r * 32 + 27, 256, r * 32 + 31], fill=(22, 16, 16, 150))
    return im


def tex_azulejo():     # rajola blava i blanca entre llates de fusta, 1 × 1 m
    im = Image.new("RGB", (256, 256), (226, 230, 232)); d = ImageDraw.Draw(im); b = (38, 70, 150)
    for i in range(4):
        for j in range(4):
            x, y = i * 64, j * 64; d.rectangle([x + 2, y + 2, x + 61, y + 61], outline=b, width=3)
            d.polygon([(x + 32, y + 10), (x + 54, y + 32), (x + 32, y + 54), (x + 10, y + 32)], fill=b); d.ellipse([x + 23, y + 23, x + 41, y + 41], fill=(230, 234, 238)); d.ellipse([x + 28, y + 28, x + 36, y + 36], fill=b)
    for i in range(3): d.rectangle([i * 128 - 9, 0, i * 128 + 9, 256], fill=WOOD_D)
    return im


def tex_fretwork():    # fusta calada, 1 × 1 m
    im = Image.new("RGB", (256, 256), WOOD); d = ImageDraw.Draw(im); k = (58, 32, 28)
    for i in range(4):
        for j in range(4):
            x, y = i * 64, j * 64; d.arc([x + 6, y + 6, x + 58, y + 58], 20, 300, fill=k, width=8); d.ellipse([x + 25, y + 25, x + 39, y + 39], fill=k); d.ellipse([x - 7, y - 7, x + 7, y + 7], fill=k)
    return im


def tex_vault():       # intradós de l'arc: tires amb sanefa daurada
    im = Image.new("RGB", (256, 128), (96, 60, 44)); d = ImageDraw.Draw(im)
    for x in range(0, 256, 32): d.polygon([(x + 16, 30), (x + 28, 56), (x + 16, 82), (x + 4, 56)], fill=(196, 158, 92)); d.ellipse([x + 11, 50, x + 21, 62], fill=(70, 42, 34))
    d.rectangle([0, 0, 256, 14], fill=WOOD); d.rectangle([0, 98, 256, 112], fill=(196, 158, 92)); return im


def tex_shutter():
    im = Image.new("RGB", (128, 256), (186, 184, 172)); d = ImageDraw.Draw(im)
    for y in range(10, 250, 8): d.line([8, y, 120, y], fill=(120, 118, 110), width=3)
    for x in (0, 60, 122): d.rectangle([x, 0, x + 6, 255], fill=(206, 204, 192))
    for y in (0, 126, 250): d.rectangle([0, y, 128, y + 6], fill=(206, 204, 192))
    return im


def tex_brick():       # 2 × 2 m
    im = K.noise_img(256, 256, BRICK, 5, 7); d = ImageDraw.Draw(im, "RGBA")
    for r in range(32):
        d.line([0, r * 8, 256, r * 8], fill=(226, 190, 170, 90), width=1)
        for k in range(9): x = (k + .5 * (r % 2)) * 32; d.line([x, r * 8, x, r * 8 + 8], fill=(226, 190, 170, 80), width=1)
    return im


def tex_frieze():
    im = Image.new("RGB", (256, 64), (224, 226, 224)); d = ImageDraw.Draw(im); b = (40, 82, 160)
    d.rectangle([0, 0, 256, 8], fill=b); d.rectangle([0, 56, 256, 64], fill=b)
    for x in range(0, 256, 32): d.arc([x + 2, 14, x + 34, 50], 180, 360, fill=b, width=6); d.ellipse([x + 12, 32, x + 22, 44], fill=b)
    return im


def tex_door():
    im = Image.new("RGB", (128, 256), (224, 220, 208)); d = ImageDraw.Draw(im)
    for x in (8, 70):
        for y0, y1 in ((14, 90), (104, 170), (184, 246)): d.rectangle([x, y0, x + 50, y1], outline=(160, 156, 144), width=4)
    d.line([64, 0, 64, 256], fill=(120, 116, 106), width=4); return im


MATS = {
    "estuc": (K.noise_img(256, 256, STUCCO, 3, 5), 5.0), "estuc_relleu": ((232, 214, 182), 0), "ombra": ((108, 88, 68), 0), "granit": (K.noise_img(256, 256, (178, 156, 124), 7, 8), 3.0),
    "rajola_blava": ((44, 84, 164), 0), "rajoles": (tex_azulejo(), 1.0), "sanefa": (tex_frieze(), None), "fusta": (WOOD, 0), "fusta_fosca": (WOOD_D, 0), "calat": (tex_fretwork(), 1.0), "volta": (tex_vault(), None),
    "teula": (tex_dark_tile(), 2.0), "carener": ((40, 36, 38), 0), "porticons": (tex_shutter(), None), "vidre": ((58, 66, 74), 0), "blau": (BLUE, 0), "ferro": (IRON, 0),
    "coronament": ((150, 62, 48), 0), "tanca": (K.noise_img(256, 256, (238, 226, 198), 2, 4), 5.0), "porta_ferro": ((84, 86, 92), 0), "fanal": ((236, 228, 204), 0),
    "mao": (tex_brick(), 2.0), "crema": (CREAM, 0), "crema_fosca": ((206, 188, 158), 0), "porta": (tex_door(), None), "mitgera": ((222, 206, 176), 0), "terrat": (K.tex_tile(), 3.0), "blanc": ((232, 230, 222), 0),
}


def reset():
    K.MATS.clear(); K.MATS.update(MATS); K.buf.clear(); K.buf.update({k: ([], [], []) for k in MATS})


# ------------------------------------------------------------------ peces
def slope(poly, h, top, under, t=.12):
    """Vessant pla: polígon en (u, v), alçada h(u, v), amb cara de sota i cantells."""
    g = orient(poly); ring = np.array(g.exterior.coords)[:-1]
    tri = mapbox_earcut.triangulate_float64(ring, np.array([len(ring)], np.uint32)).reshape(-1, 3)
    for up, dz, m in ((True, 0, top), (False, -t, under)):
        P = [G(u, v, h(u, v) + dz) for u, v in ring]
        f = [q if (np.cross(np.subtract(P[q[1]], P[q[0]]), np.subtract(P[q[2]], P[q[0]]))[2] > 0) == up else q[::-1] for q in tri]
        r = MATS[m][1] or 1; k = math.hypot(1, PEND); K.emit(m, P, f, [((u / r, v * k / r) if h is main_h else (v / r, abs(u - C) * 1.64 / r)) for u, v in ring])
    for (a, b), (c, d) in zip(ring, np.roll(ring, -1, axis=0)):
        quad("fusta", G(a, b, h(a, b) - t), G(c, d, h(c, d) - t), G(c, d, h(c, d)), G(a, b, h(a, b)))


def disc(w, u, z, r, d, mat, n=12): w.face(Point(u, Z0 + z).buffer(r, quad_segs=n // 4), mat, d=d)


def ring(w, u, z, r, d, mat, k=.03, n=8):
    p = [(u + r * math.cos(t), Z0 + z + r * math.sin(t)) for t in np.linspace(0, 2 * math.pi, n + 1)]
    for a, b in zip(p, p[1:]): beam(w.p(*a, d), w.p(*b, d), k, k, mat)


def bracket(w, u, z, reach, h=1.35, k=.13):
    """Mènsula de fusta: muntant a la paret, braç i tornapunta amb voluta."""
    z += Z0; beam(w.p(u, z - h, .07), w.p(u, z, .07), k, k, "fusta"); beam(w.p(u, z - .07, 0), w.p(u, z - .07, reach), k, k, "fusta")
    q = [(.1, -h + .12), (.24, -.74 * h), (.55 * reach, -.36 * h), (.9 * reach, -.14)]
    for (a, x), (b, y) in zip(q, q[1:]): beam(w.p(u, z + x, a), w.p(u, z + y, b), k * .9, k, "fusta")
    beam(w.p(u, z - .35, reach * .92), w.p(u, z + .05, reach * .92), k * .8, k * .8, "fusta_fosca")


def bands(w, a, b, z0, z1, step=.79):
    """Franges horitzontals en relleu; a les juntes, ombra i una rajola blava a cada punta."""
    z = z0
    while z + .3 < z1:
        t = min(z + step - .13, z1); w.bar(a, b, Z0 + z, Z0 + t, .05, "estuc_relleu")
        if t < z1:
            w.face(R(a + .16, b - .16, Z0 + t + .01, Z0 + t + .12), "ombra", d=.012)
            for x in (a, b - .16): w.bar(x, x + .16, Z0 + t - .015, Z0 + t + .145, .075, "rajola_blava")
        z += step


def window(w, c, ww, z0, z1, fill="porticons", hood=True):
    a, b = c - ww / 2, c + ww / 2
    for x, y in ((a - .13, a), (b, b + .13)): w.bar(x, y, Z0 + z0, Z0 + z1 - .12, .09, "estuc_relleu")
    if hood:                                                             # guardapols d'arc rebaixat
        p = [(c + (ww / 2 + .22) * s, z1 + .3 - .2 * s * s) for s in np.linspace(-1, 1, 7)]
        for (u, h), (v, g) in zip(p, p[1:]): K.slanted(w, u, Z0 + h, v, Z0 + g, .28, .15, "estuc_relleu")
    return seg_arch(a, b, Z0 + z0, Z0 + z1, .16), .24, fill


def rail(pts, z0, z1, mat, step=.17):
    """Barana de forja sobre una poligonal de punts en planta (coordenades UTM)."""
    pts = [np.asarray(p, float) for p in pts]
    for a, b in zip(pts, pts[1:]):
        for z in (z0, z1 - .22, z1): beam((*a, Z0 + z), (*b, Z0 + z), .035, .04, mat)
        l = float(np.linalg.norm(b - a)); n = max(1, round(l / step)); w = Wall(a, b)
        for i in range(n + 1): q = a + (b - a) * i / n; beam((*q, Z0 + z0), (*q, Z0 + z1), .022, .022, mat)
        for i in range(max(1, round(l / .42))): c = (i + .5) * l / max(1, round(l / .42)); ring(w, c, (z0 + z1 - .22) / 2, min(.17, l * .3), 0, mat, .028)


def grille(w, a, b, z0, z1, mat="blau"):
    for i in range(8): u = a + (b - a) * i / 7; beam(w.p(u, Z0 + z0, .3), w.p(u, Z0 + z1 + (.12 if i % 2 else 0), .3), .03, .03, mat)
    for z in (z0 + .12, z0 + .5, z1 - .25):
        beam(w.p(a, Z0 + z, .3), w.p(b, Z0 + z, .3), .035, .05, mat)
        for u in (a, b): beam(w.p(u, Z0 + z, 0), w.p(u, Z0 + z, .3), .03, .04, mat)
    for i in range(3): ring(w, a + (b - a) * (i + .5) / 3, z0 + .31, .13, .3, mat, .025, 6)


def finial(u, v, z0, z1): tube(G(u, v, 0)[:2], [(.07, Z0 + z0), (.09, Z0 + z0 + .3), (.05, Z0 + z0 + .36), (.055, Z0 + z1 - .5), (.085, Z0 + z1 - .42), (.01, Z0 + z1)], "fusta", 6)


# ------------------------------------------------------------------ la torre
def street():
    w = Wall(O, E); z = lambda h: Z0 + h; w1, w2 = C - .93, C + .93
    op = [window(w, u, 1.0, 1.75, 4.6, "porticons") for u in (w1, w2)] + [window(w, u, .98, 6.12, 8.85) for u in (w1, w2)]
    op.append((unary_union([Point(C + s * .2, z(10.05) + t * .2).buffer(.2, quad_segs=3) for s, t in ((1, 0), (-1, 0), (0, 1), (0, -1))]), .2, "vidre"))
    top = [(0, 9.1), (C - DW, 9.1), (C - DW, 9.5), (C, DTOP - .1), (C + DW, 9.5), (C + DW, 9.1), (L, 9.1)]
    w.wall([(0, BASE), (L, BASE)] + [(u, z(h)) for u, h in top[::-1]], "estuc", op)
    w.bar(0, L, BASE, z(1.0), .14, "granit", bottom=False)
    for a, b in ((.08, 1.72), (5.14, L - .08)): bands(w, a, b, 1.05, 8.7)
    w.bar(C - .2, C + .2, z(1.0), z(9.2), .08, "estuc_relleu", bottom=False)                 # pilastra del mig amb rajoles
    for h in (1.5, 3.1, 4.2, 5.2, 6.4, 7.3, 8.2, 8.95): w.bar(C - .09, C + .09, z(h), z(h + .15), .11, "rajola_blava")
    ring(w, C, 10.05, .5, .06, "estuc_relleu", .13, 14)
    for u in (w1, w2):
        w.bar(u - .6, u + .6, z(1.35), z(1.62), .16, "estuc_relleu"); grille(w, u - .55, u + .55, 1.62, 4.55)
        w.bar(u - .58, u + .58, z(5.86), z(6.06), .5, "fusta"); w.face(R(u - .5, u + .5, z(5.68), z(5.86)), "sanefa", d=.2, uv01=True); w.bar(u - .5, u + .5, z(5.66), z(5.88), .18, "fusta_fosca")
        rail([V(*w.p(u + s * .54, 0, d)[:2]) for s, d in ((-1, .02), (-1, .44), (1, .44), (1, .02))], 6.08, 6.98, "blau")
    for u in (.3, 1.35, 5.45, L - .3): bracket(w, u, main_h(0, -OV) + .02, OV - .1, 1.1)
    for u in (C - DW + .05, C + DW - .05): bracket(w, u, 9.62, OV, 1.75, .17)


def west():
    """Façana principal, al pati: balcó sobre pilars, òcul i gran ràfec amb arc de mig punt."""
    w = Wall(F, O); W = w.L; c = W - AX; z = lambda h: Z0 + h
    outline = [(0, BASE), (W, BASE), (W, z(main_h(0, 0) - .1)), (c, z(RIDGE - .1)), (0, z(main_h(0, W) - .1))]
    w.wall(outline, "estuc", [window(w, c, 1.15, 5.8, 8.35), window(w, c, 1.5, .35, 4.2, "vidre", False), (Point(c, z(9.95)).buffer(.33, quad_segs=5), .2, "vidre")])
    ring(w, c, 9.95, .46, .07, "estuc_relleu", .14, 16)
    for a, b in ((0, c - .85), (c + .85, W)): w.bar(a, b, BASE, z(.95), .12, "granit", bottom=False)
    for a, b in ((.08, c - .95), (c + .95, W - .08)): bands(w, a, b, 1.05, 8.6)
    for s in (-1, 1): w.bar(c + s * .33 - .16, c + s * .33 + .16, z(8.95), z(9.3), .16, "estuc_relleu"); w.bar(c + s * .33 - .08, c + s * .33 + .08, z(9.05), z(9.2), .19, "rajola_blava")
    # balcó de cantons aixamfranats, amb sanefa de rajola i dos pilars
    q = [(c - 1.55, 0), (c - 1.55, .85), (c - 1.2, 1.25), (c + 1.2, 1.25), (c + 1.55, .85), (c + 1.55, 0)]; pl = [V(*w.p(u, 0, d)[:2]) for u, d in q]
    K.prism(pl, z(5.6), z(5.78), "fusta", top="fusta_fosca", bottom=True)
    for a, b in zip(pl, pl[1:]):
        a2, b2 = [p - (p - V(*w.p(c, 0, 0)[:2])) * .05 for p in (a, b)]; k = Wall(a2, b2); k.face(R(0, k.L, z(5.22), z(5.52)), "sanefa", uv01=True); k.bar(0, k.L, z(5.5), z(5.62), .05, "fusta_fosca"); k.bar(0, k.L, z(5.12), z(5.24), .03, "fusta_fosca")
    rail(pl, 5.8, 6.75, "blau")
    for s in (-1, 1): p = V(*w.p(c + s * 1.2, 0, 1.08)[:2]); tube(p, [(.16, BASE), (.16, z(.5)), (.1, z(.6)), (.09, z(4.9)), (.17, z(5.15))], "fusta", 8)
    # frontal de fusta calada, a la punta del ràfec
    f = Wall(V(*w.p(0, 0, OV)[:2]), V(*w.p(W, 0, OV)[:2])); half = AX + OV; r, zc = 2.2, 8.95
    tri = Polygon([(c - half, z(RIDGE - PEND * half)), (c + half, z(RIDGE - PEND * half)), (c, z(RIDGE))])
    scr = tri.difference(Point(c, z(zc)).buffer(r, quad_segs=10)).difference(R(c - r, c + r, 0, z(zc))).intersection(R(-9, 20, z(8.55), 99))
    b = Wall(V(*f.p(W, 0, -.1)[:2]), V(*f.p(0, 0, -.1)[:2]))                                                                       # cara de dins
    for g in getattr(scr, "geoms", [scr]):
        f.face(g, "calat"); b.face(Polygon([(W - u, h) for u, h in g.exterior.coords]), "fusta_fosca")
    n = 16; arc = [(c + r * math.cos(t), zc + r * math.sin(t)) for t in np.linspace(0, math.pi, n + 1)]
    for i, ((u0, h0), (u1, h1)) in enumerate(zip(arc, arc[1:])):                                                            # intradós
        quad("volta", w.p(u0, z(h0), 0), w.p(u0, z(h0), OV + .04), w.p(u1, z(h1), OV + .04), w.p(u1, z(h1), 0), uv=[(0, i % 2), (1, i % 2), (1, i % 2 + 1), (0, i % 2 + 1)])
        beam(f.p(u0, z(h0), .03), f.p(u1, z(h1), .03), .1, .13, "fusta")
    for s in (-1, 1):
        a, t = (c + s * half, RIDGE - PEND * half), (c, RIDGE); beam(f.p(a[0], z(a[1]), .05), f.p(t[0], z(t[1]), .05), .12, .3, "fusta")
        bracket(w, c + s * r, zc, OV + .05, 1.5, .18); bracket(w, c + s * (AX - .15), 8.75, OV, 1.0, .13)
        beam(w.p(c + s * r, z(zc), OV), w.p(c + s * half, z(RIDGE - PEND * half + .25), OV), .1, .14, "fusta")
    beam(f.p(c - r, z(zc + .05), 0), f.p(c + r, z(zc + .05), 0), .05, .05, "fusta_fosca"); disc(f, c, zc + .05, .24, .06, "fusta"); disc(f, c, zc + .05, .1, .08, "fusta_fosca")


def roofs():
    s, e, a, b = -OV, L + .02, -OV, 2 * AX + OV - .35
    cut = Polygon([(C - DW, a - 1), (C + DW, a - 1), (C + DW, AX - (RIDGE - dorm_h(C + DW, 0)) / PEND), (C, AX - (RIDGE - DTOP) / PEND), (C - DW, AX - (RIDGE - dorm_h(C - DW, 0)) / PEND)])
    front = Polygon([(s, a), (e, a), (e, AX), (s, AX)]).difference(cut)
    for g in getattr(front, "geoms", [front]): slope(g, main_h, "teula", "rajoles")
    slope(Polygon([(s, AX), (e, AX), (e, b), (s, b)]), main_h, "teula", "fusta_fosca")
    v1, v2 = cut.exterior.coords[2][1], cut.exterior.coords[3][1]
    for k in (-1, 1): slope(Polygon([(C, a - .06), (C + k * (DW + .12), a - .06), (C + k * (DW + .12), v1 - .12), (C, v2)]), dorm_h, "teula", "rajoles")
    # carener amb cresteria de ferro
    beam(G(s, AX, RIDGE + .03), G(e, AX, RIDGE + .03), .2, .1, "carener"); beam(G(C, a, DTOP + .03), G(C, v2, DTOP + .03), .16, .1, "carener")
    n = round((e - s) / .24)
    for i in range(n + 1): u = s + (e - s) * i / n; beam(G(u, AX, RIDGE), G(u, AX, RIDGE + (.36 if i % 2 else .24)), .035, .035, "carener")
    beam(G(s, AX, RIDGE + .19), G(e, AX, RIDGE + .19), .025, .03, "carener")
    finial(s, AX, RIDGE - .2, 14.1); finial(C, a - .05, DTOP - .4, 13.7)
    for k in (-1, 1): finial(C + k * DW, a - .05, 9.1, 12.0)
    # frontal trilobulat del gablet
    f = Wall(V(*G(0, a - .06, 0)[:2]), V(*G(L, a - .06, 0)[:2])); z = lambda h: Z0 + h
    tri = Polygon([(C - DW, z(dorm_h(C - DW, 0))), (C + DW, z(dorm_h(C + DW, 0))), (C, z(DTOP))])
    hole = unary_union([Point(C, z(10.72)).buffer(.34, quad_segs=5), Point(C - .42, z(10.1)).buffer(.4, quad_segs=5), Point(C + .42, z(10.1)).buffer(.4, quad_segs=5), R(C - .82, C + .82, z(9.4), z(10.1))])
    scr = tri.difference(hole)
    for g in getattr(scr, "geoms", [scr]): f.face(g, "calat"); Wall(V(*f.p(L, 0, -.08)[:2]), V(*f.p(0, 0, -.08)[:2])).face(Polygon([(L - u, h) for u, h in g.exterior.coords]), "fusta_fosca")
    for k in (-1, 1): beam(f.p(C + k * (DW + .12), z(dorm_h(C + DW + .12, 0) + .02), .04), f.p(C, z(DTOP + .02), .04), .12, .24, "fusta")
    beam(f.p(C - DW, z(9.64), 0), f.p(C + DW, z(9.64), 0), .07, .08, "fusta"); disc(f, C, 9.64, .17, .06, "fusta_fosca"); beam(f.p(C, z(9.2), 0), f.p(C, z(9.64), 0), .06, .06, "fusta")


def rear():
    w = Wall(O + T * L + N * D, F); w.wall(R(0, w.L, BASE, Z0 + main_h(0, D) - .1), "estuc", [window(w, 4.6, 1.0, z, z + 2.0) for z in (1.4, 5.6)]); bands(w, 5.4, w.L - .08, 1.05, 8.4)
    e = Wall(E, O + T * L + N * D); e.face([(0, BASE), (e.L, BASE), (e.L, Z0 + main_h(0, D) - .1), (AX, Z0 + RIDGE - .1), (0, Z0 + main_h(0, 0) - .1)], "mitgera")
    K.prism([RING[4], O + T * L + N * D, RING[2], RING[3]], BASE, Z0 + 4.4, "mitgera", top="terrat")          # cos petit de darrere


def pillar(w, u, top, half=.33):
    z = lambda h: Z0 + h; c = V(*w.p(u, 0, -.25)[:2]); t, n = w.t, w.n
    sq = lambda h: [c + t * a * h + n * b * h for a, b in ((-1, 1), (1, 1), (1, -1), (-1, -1))][::-1]
    K.prism(sq(half + .12), BASE, z(.9), "tanca"); K.prism(sq(half), z(.9), z(top), "tanca"); K.prism(sq(half + .08), z(2.5), z(3.35), "tanca"); K.prism(sq(half + .07), z(top), z(top + .16), "tanca")
    for a, b in zip(sq(half), sq(half)[1:] + sq(half)[:1]):
        k = Wall(a, b)
        if np.dot(K.right(b - a), (a + b) / 2 - c) > 0: k.face(R(0, k.L, z(top - .42), z(top - .16)), "sanefa", d=.02, uv01=True)
    k = Wall(V(*w.p(u - 1, 0, half - .25 + .08)[:2]), V(*w.p(u + 1, 0, half - .25 + .08)[:2])); k.face(Polygon([(1 + a * .27, z(2.92) + b * .27) for a, b in ((0, -1), (1, 0), (0, 1), (-1, 0))]), "rajola_blava", d=.012); k.face(Polygon([(1 + a * .12, z(2.92) + b * .12) for a, b in ((0, -1), (1, 0), (0, 1), (-1, 0))]), "blanc", d=.02)
    tube(c, [(.04, z(top + .16)), (.04, z(top + .3)), (.1, z(top + .32))], "ferro", 6); tube(c, [(.1, z(top + .32)), (.16, z(top + .62))], "fanal", 6); tube(c, [(.19, z(top + .62)), (.05, z(top + .82)), (.01, z(top + .9))], "ferro", 6)


FENCE = 10.2
def fence():
    """Tanca del pati: murs amb coronament vermell, reixa, dos pilars i la porta de ferro."""
    w = Wall(O - T * FENCE, O); z = lambda h: Z0 + h; X = lambda u: FENCE + u
    def run(a, b, h, g):
        w.bar(X(a), X(b), BASE, z(h), 0, "tanca", d0=-.45, bottom=False); q = Wall(w.p(X(b), 0, -.45)[:2], w.p(X(a), 0, -.45)[:2]); q.face(R(0, q.L, BASE, z(h)), "tanca")
        for lo, hi, k in ((h, h + .14, .1), (h + .14, h + .26, -.03)): w.bar(X(a), X(b), z(lo), z(hi), k, "coronament", d0=-.45 - k); quad("coronament", w.p(X(b), z(lo), -.45 - k), w.p(X(a), z(lo), -.45 - k), w.p(X(a), z(hi), -.45 - k), w.p(X(b), z(hi), -.45 - k))
        n = max(2, round((b - a) / .16))
        for i in range(n + 1): u = X(a + (b - a) * i / n); beam(w.p(u, z(h + .2), -.22), w.p(u, z(g + (.14 if i % 2 else 0)), -.22), .03, .03, "ferro")
        for y in (h + .5, g - .45, g - .15): beam(w.p(X(a), z(y), -.22), w.p(X(b), z(y), -.22), .035, .05, "ferro")
    run(-1.35, -.02, 2.05, 3.75); run(-6.5, -5.05, 2.05, 3.75); run(-FENCE + .6, -7.1, 1.0, 2.9)
    for u, t in ((-1.7, 4.45), (-4.68, 4.45), (-6.8, 3.3), (-FENCE + .3, 3.3)): pillar(w, X(u), t, .33 if t > 4 else .28)
    a, b = X(-4.32), X(-2.06); m = (a + b) / 2                                                # porta de dues fulles
    for x, y in ((a, m - .02), (m + .02, b)):
        w.bar(x, y, z(.08), z(1.4), -.2, "porta_ferro", d0=-.28); q = Wall(V(*w.p(y, 0, -.28)[:2]), V(*w.p(x, 0, -.28)[:2])); q.face(R(0, q.L, z(.08), z(1.4)), "porta_ferro")
        for i in range(8):
            u = x + (y - x) * i / 7; s = abs(u - m) / (m - a); beam(w.p(u, z(1.4), -.24), w.p(u, z(3.05 + .75 * s), -.24), .03, .03, "ferro")
        for h in (1.6, 2.1): beam(w.p(x, z(h), -.24), w.p(y, z(h), -.24), .035, .05, "ferro")
        s0, s1 = abs(x - m) / (m - a), abs(y - m) / (m - a)
        for h in (2.75, 3.0): beam(w.p(x, z(h + .75 * s0), -.24), w.p(y, z(h + .75 * s1), -.24), .035, .05, "ferro")
        for i in range(3): ring(w, x + (y - x) * (i + .5) / 3, 1.85, .14, -.24, "ferro", .028, 6)


# ------------------------------------------------------------------ la casa vermella del costat
def neighbour():
    w = Wall(VEI[0], VEI[1]); W = w.L; z = lambda h: Z0 + h; m1, m2 = W * .27, W * .73; top = 13.4
    arch = lambda c, h, z0, z1: Polygon([(c - h, z(z0)), (c + h, z(z0))] + [(c + h * math.cos(t), z(z1 - h * .6) + h * .6 * math.sin(t)) for t in np.linspace(0, math.pi, 11)])
    ga = [W * .2, W * .5, W * .8]
    op = [(arch(m1, .72, .25, 4.0), .3, "porta"), (arch(m2, .62, 1.2, 3.9), .3, "vidre")] + [(seg_arch(c - .52, c + .52, z(5.7), z(8.5), .14), .25, "porticons") for c in (m1, m2)] + [(R(c - .38, c + .38, z(10.6), z(12.0)), .4, "porticons") for c in ga]
    w.wall(R(0, W, BASE, z(top)), "mao", op)
    for a, b in ((0, m1 - .8), (m1 + .8, W)): w.bar(a, b, BASE, z(.95), .12, "crema_fosca", bottom=False)
    for c, h, z1 in ((m1, .72, 4.0), (m2, .62, 3.9)):                                             # dovelles i brancals alternats
        for k in range(9):
            t0, t1 = math.pi * k / 9 + .03, math.pi * (k + 1) / 9 - .03; zc = z(z1 - h * .6); o = h + (.42 if k % 2 == 0 else .3)
            f = lambda r, t: (c + r * math.cos(t), zc + (r if r > h else r * .6) * (math.sin(t) if r <= h else math.sin(t) * (.6 * h + r - h) / r))
            w.face(Polygon([f(h, t0), f(o, t0), f(o, t1), f(h, t1)]), "crema" if k % 2 == 0 else "mao", d=.05)
        for s in (-1, 1):
            for y in (1.3, 2.1, 2.9): w.bar(min(c + s * h, c + s * (h + .28)), max(c + s * h, c + s * (h + .28)), z(y), z(y + .36), .06, "crema")
    for c in (m1, m2):
        for s in (-1, 1):
            w.bar(min(c + s * .52, c + s * .66), max(c + s * .52, c + s * .66), z(5.7), z(8.4), .07, "crema")
            for y in (6.6, 7.6, 8.35): w.bar(min(c + s * .52, c + s * .88), max(c + s * .52, c + s * .88), z(y), z(y + .32), .1, "crema")
        w.bar(c - .2, c + .2, z(8.45), z(9.0), .14, "crema")
    w.bar(m1 - .95, m2 + .95, z(5.4), z(5.62), .85, "crema")                                       # balcó corregut
    for u in (m1 - .6, W / 2, m2 + .6): w.bar(u - .14, u + .14, z(4.85), z(5.4), .5, "crema_fosca")
    rail([V(*w.p(u, 0, d)[:2]) for u, d in ((m1 - .9, .02), (m1 - .9, .78), (m2 + .9, .78), (m2 + .9, .02))], 5.62, 6.6, "blanc", .15)
    for i in range(7): u = m2 - .55 + 1.1 * i / 6; beam(w.p(u, z(1.2), .1), w.p(u, z(3.6), .1), .035, .035, "blanc")
    for y in (1.35, 2.4, 3.4): beam(w.p(m2 - .58, z(y), .1), w.p(m2 + .58, z(y), .1), .04, .05, "blanc")
    w.bar(0, W, z(9.5), z(9.68), .16, "crema"); w.bar(0, W, z(9.68), z(9.9), .28, "crema")
    ed = [0, *[(a + b) / 2 for a, b in zip(ga, ga[1:])], W]                                        # galeria de les golfes
    for u in ed: c = min(max(u, .22), W - .22); w.bar(c - .2, c + .2, z(9.9), z(12.0), .22, "mao"); w.bar(c - .24, c + .24, z(10.5), z(10.68), .27, "crema"); w.bar(c - .24, c + .24, z(11.8), z(12.1), .27, "crema")
    w.bar(0, W, z(12.1), z(12.35), .22, "mao"); w.bar(0, W, z(12.35), z(12.5), .3, "crema")
    n = 13
    for i in range(n): u = (i + .5) * W / n; w.bar(u - .1, u + .1, z(12.5), z(12.95), .42, "crema")
    w.bar(0, W, z(12.95), z(13.2), .6, "crema"); w.bar(0, W, z(13.2), z(top), .66, "crema", d0=-.3)
    for u in (.3, W / 2, W - .3): c = V(*w.p(u, 0, -.02)[:2]); sq = lambda h: [c + w.t * a * h - w.n * b * h for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; K.prism(sq(.26), z(top), z(13.95), "mao"); K.prism(sq(.33), z(13.95), z(14.15), "crema")
    rail([V(*w.p(u, 0, .05)[:2]) for u in (.5, W - .5)], top, 14.0, "ferro", .2)
    for a, b in zip(VEI[1:], VEI[2:] + VEI[:1]): k = Wall(a, b); k.face(R(0, k.L, BASE, z(top)), "mitgera")
    K.flat(VEI, z(top - .02), "terrat")
    v = [VEI[0] + (VEI[8] - VEI[0]) * .32, VEI[1] + (VEI[2] - VEI[1]) * .2, VEI[2], VEI[3], VEI[6], VEI[8]]; K.prism(v, z(top - .02), z(14.9), "mitgera", top="terrat")
    c = VEI[8] + (VEI[2] - VEI[8]) * .35; K.prism([c + V(a, b) for a, b in ((-.3, -.3), (.3, -.3), (.3, .3), (-.3, .3))], z(14.9), z(16.3), "crema_fosca")


CARS = [(293.2, 52.5), (302.3, 48.5)]                                   # centre dels cotxes, en metres del joc (màscara de col·lisions)
def street_dir(): return unit(np.subtract(K.game(*E), K.game(*O)))


def main():
    sc = trimesh.load(K.GLB); foot = json.load(open(K.JSON)); own = re.compile(r"^Hero_(%s|%s)_" % (NAME, NEXT))
    for node in [n for n in sc.graph.nodes_geometry if own.match(n)]: sc.graph.transforms.remove_node(node)
    for g in [g for g in sc.geometry if own.match(g)]: sc.geometry.pop(g)
    reset(); street(); west(); roofs(); rear(); fence(); n1 = K.add_meshes(sc, NAME, srgb=True)
    reset(); neighbour(); n2 = K.add_meshes(sc, NEXT, srgb=True)
    r2 = lambda g: [[round(x, 2), round(y, 2)] for x, y in g.exterior.coords[:-1]]; P = lambda r: Polygon([K.game(*p) for p in r]).buffer(0)
    names = [f["name"] for f in foot["footprints"]]; at = names.index(NAME)
    prev = next(f for f in foot["footprints"] if f["name"] == (NEXT if NEXT in names else NAME))["polygon"]     # la zona reservada del model antic és la del veí
    tor, vei = P(RING), P(VEI); assert Polygon(prev).contains(vei)
    wall = P([O - T * FENCE, O, O + N * .45, O - T * FENCE + N * .45])
    new = [{"name": NAME, "polygon": r2(tor.buffer(.3, join_style=2)), "solid": r2(tor.buffer(.05, join_style=2)), "slot": True}, {"name": NEXT, "polygon": prev, "solid": r2(vei)},
           {"name": NAME + "_tanca", "polygon": r2(wall.buffer(.02, join_style=2)), "solid": r2(wall), "slot": True}]
    # els dos cotxes aparcats al davant continuen aturant el pas, però amb nom propi: són baixos i no tapen la torre a la foto
    d = V(*street_dir()); q = V(d[1], -d[0])
    for i, c in enumerate(CARS):
        box = lambda a, b: Polygon([V(*c) + d * x + q * y for x, y in ((-a, -b), (a, -b), (a, b), (-a, b))])
        new.append({"name": f"{NAME}_cotxe{i}", "polygon": r2(box(3.1, 1.75).difference(tor.buffer(.31, join_style=2))), "solid": r2(box(2.3, 1.0)), "slot": True})
    rest = [f for f in foot["footprints"] if not re.match(NAME, f["name"])]; at = min(at, len(rest))
    foot["footprints"] = rest[:at] + new + rest[at:]
    sc.export(K.GLB); json.dump(foot, open(K.JSON, "w"), indent=1)
    la, lo = K.utm31_to_latlon(*(O + T * C - N * 1.5))
    print(f"Torre Macaya: {n1} triangles i {n2} la casa del costat; façana {L:.1f} × {D:.1f} m, carrer a {Z0:.2f} m; punt {la:.6f}, {lo:.6f}. GLB {os.path.getsize(K.GLB) // 1024} KB")


if __name__ == "__main__":
    main()
