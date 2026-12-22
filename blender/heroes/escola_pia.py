#!/usr/bin/env python3
"""
Escola Pia de Calella amb la forma real: quatre ales al voltant de dos claustres, l'església al mig
(façana a Sant Pere), galeries i terrats dels claustres, ala de llevant i lletres sobre el mur de
Sant Jaume. El recinte (tanca, mural, murs) continua a patrimoni_heroes.py.

Fonts (vegeu README.md):
  * planta: Catastro INSPIRE, 1974201DG7017S; alçades absolutes: LiDAR 1 m de l'ICGC 2021-2023
    (ràfec 22,2 m, carener 23,6 m, església 24,3 m, terrats dels claustres 15,9 i 16,9 m, patis 6,2 m);
  * cobertes: ortofoto de l'ICGC 2025;
  * façanes: fitxa 96172 de patrimonicultural.diba.cat i fotos de l'usuari (només com a referència visual).

Ús (després de patrimoni_heroes.py; es pot tornar a executar):  python blender/heroes/escola_pia.py
"""
import json, math, os, re
import numpy as np, trimesh
from PIL import Image, ImageDraw, ImageFont
from shapely.geometry import LineString, Point, Polygon, box as sbox
from shapely.affinity import translate
from shapely.ops import unary_union
import shapely
import llobet_guri as K
from llobet_guri import R, V, Wall, beam, flat, gable, ground, orient, prism, quad, slanted, unit

OCHRE, OCHRE_D, RED, PLINTH = (236, 198, 138), (222, 182, 122), (196, 86, 52), (214, 170, 112)
C0, C1, C3 = V(471803.4, 4607314.8), V(471831.6, 4607252.2), V(471837.5, 4607330.9)
SD, VD = unit(C1 - C0), unit(C3 - C0)                 # s: de Sant Jaume cap a mar per Sant Pere; v: cap endins
S, W = float(np.linalg.norm(C1 - C0)), float(np.linalg.norm(C3 - C0))
P = lambda s, v: C0 + SD * s + VD * v
EAVE, RIDGE = 22.2, 23.7
IN_J, IN_P, IN_E, IN_M = 8.8, 8.8, W - 7.9, S - 7.0   # parets interiors: Sant Jaume, Sant Pere, llevant, mar
CH0, CH1, CH_V = 28.6, 39.6, 24.7                     # església: de Sant Jaume a mar, i fondària
ROW0, ROW1, ROW2, FRI = (7.4, 9.2), (11.6, 14.0), (16.7, 19.0), (20.35, 21.4)


def tex_fris():        # 3,6 × 0,75 m: arcuacions cegues vermelles
    im = K.noise_img(384, 80, OCHRE, 2, 1); d = ImageDraw.Draw(im); d.rectangle([0, 0, 384, 26], fill=RED)
    for k in range(4): d.ellipse([k * 96 + 2, -20, k * 96 + 94, 74], fill=RED); d.ellipse([k * 96 + 16, 34, k * 96 + 80, 98], fill=OCHRE)
    return im


def tex_persiana(bars=False):
    im = Image.new("RGB", (96, 192), (58, 48, 40)); d = ImageDraw.Draw(im)
    if bars:
        for x in range(8, 96, 13): d.line([x, 0, x, 192], fill=(150, 140, 120), width=3)
        for y in (30, 96, 162): d.line([0, y, 96, y], fill=(150, 140, 120), width=3)
    else:
        for y in range(0, 192, 8): d.rectangle([0, y, 96, y + 6], fill=(206, 184, 146) if y < 120 else (150, 116, 80))
    d.rectangle([0, 0, 95, 191], outline=(110, 74, 50), width=4); return im


def tex_rosassa():
    im = Image.new("RGB", (256, 256), (62, 70, 84)); d = ImageDraw.Draw(im); st = (196, 184, 160)
    for a in np.linspace(0, 2 * math.pi, 13)[:-1]:
        x, y = 128 + 84 * math.cos(a), 128 + 84 * math.sin(a); d.ellipse([x - 24, y - 24, x + 24, y + 24], outline=st, width=6)
        b = a + math.pi / 12; d.line([128, 128, 128 + 84 * math.cos(b), 128 + 84 * math.sin(b)], fill=st, width=6)
    d.ellipse([100, 100, 156, 156], fill=st); d.ellipse([114, 114, 142, 142], fill=(62, 70, 84)); d.ellipse([2, 2, 253, 253], outline=st, width=10); return im


def tex_retol():       # 7,8 × 0,95 m, lletres blaves i figura verda sobre l'estuc
    im = Image.new("RGB", (768, 94), OCHRE); d = ImageDraw.Draw(im); f = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
    f = ImageFont.truetype(f, 64) if os.path.exists(f) else ImageFont.load_default(64)
    d.text((66, 48), "Escola Pia Calella", font=f, fill=(84, 104, 168), anchor="lm")
    d.line([(18, 86), (28, 44), (12, 16)], fill=(130, 196, 170), width=8); d.line([(28, 44), (46, 18)], fill=(130, 196, 170), width=8); d.ellipse([22, 6, 36, 20], fill=(130, 196, 170)); return im


def tex_porta():
    im = Image.new("RGB", (128, 192), (92, 60, 44)); d = ImageDraw.Draw(im)
    for x in (8, 70):
        for y in (8, 70, 132): d.rectangle([x, y, x + 50, y + 52], outline=(62, 40, 30), width=4)
    d.line([64, 0, 64, 192], fill=(48, 32, 24), width=4); return im


K.MATS.clear(); K.MATS.update({
    "estuc": (K.noise_img(256, 256, OCHRE, 2, 3), 6.0), "relleu": (OCHRE_D, 0), "vermell": (RED, 0), "socol": (PLINTH, 0),
    "fris": (tex_fris(), None), "persiana": (tex_persiana(), None), "reixa": (tex_persiana(True), None), "fosc": ((52, 46, 42), 0),
    "pedra": ((198, 186, 162), 0), "pedra_fosca": ((174, 162, 138), 0), "rosassa": (tex_rosassa(), None), "retol": (tex_retol(), None),
    "porta": (tex_porta(), None), "teulada": (K.tex_tile(), 3.0), "facana_motllura": (RED, 0), "terrat": ((190, 118, 92), 0),
    "claustre": ((234, 220, 188), 0), "paviment": ((206, 200, 184), 0),
    "lletres": ((66, 88, 160), 0), "figura": ((130, 196, 170), 0),
})
K.buf.clear(); K.buf.update({k: ([], [], []) for k in K.MATS})


def arch(u0, u1, z0, z1, n=7):
    """Obertura d'arc de mig punt."""
    c, r = (u0 + u1) / 2, (u1 - u0) / 2
    return Polygon([(u0, z0), (u1, z0)] + [(c + r * math.cos(t), z1 - r + r * math.sin(t)) for t in np.linspace(0, math.pi, n + 2)])


def window(w, c, z, mat="persiana", ww=1.1, fr=.2):
    w.frame(c - ww / 2 - fr, c + ww / 2 + fr, z[0] - fr, z[1] + fr, "vermell", w=fr, d=.07)
    return R(c - ww / 2, c + ww / 2, *z), .2, mat


def frieze(w, u0, u1, top=EAVE):
    n = max(1, round((u1 - u0) / 3.6)); s = (u1 - u0) / n
    for i in range(n): w.face(R(u0 + i * s, u0 + (i + 1) * s, top - .85, top - .1), "fris", d=.05)
    w.bar(u0, u1, top - .14, top + .06, .34, "vermell")


def facade(w, z0, bays, u0=0.0, u1=None, doors=(), vents=()):
    """Façana de tres rengles i fris; `bays` = nombre d'eixos entre u0 i u1."""
    u1 = w.L if u1 is None else u1; s = (u1 - u0) / bays; op = []
    for i in range(bays):
        c = u0 + (i + .5) * s
        if i in doors: op.append((R(c - .9, c + .9, z0 + .6, 9.3), .25, "porta"))
        else: op.append(window(w, c, ROW0, "reixa"))
        op.append(window(w, c, ROW1, "reixa"))
        if i in vents: op += [(R(c - 1.1 + k * .6, c - .75 + k * .6, 17.4, 18.0), .2, "fosc") for k in range(4)]
        else: op.append(window(w, c, ROW2))
        op.append((arch(c - .3, c + .3, *FRI, 4), .2, "fosc"))
        if i % 3 == 0 and i: w.bar(u0 + i * s - .3, u0 + i * s + .3, 7.1, 21.3, .07, "relleu", bottom=False)
    for a, b in ((u0, u0 + .6), (u1 - .6, u1)): w.bar(a, b, 7.1, 21.3, .07, "relleu", bottom=False)
    for z in (9.9, 14.4): w.bar(u0, u1, z, z + .2, .09, "vermell")
    if not doors: w.bar(u0, u1, z0, 7.1, .1, "socol", bottom=False)
    w.wall(R(u0, u1, z0, EAVE), "estuc", op); frieze(w, u0, u1)


def church_front(w, z0):
    a, b = CH0, CH1; c = (a + b) / 2; apex = 25.0; zc, r = 17.4, 1.8
    circle = lambda x: Point(c, zc).buffer(x, quad_segs=6)
    zs = 10.8; door = lambda q: arch(c - q, c + q, z0 + .3, zs + q, 13)
    gab = Polygon([(a, z0), (b, z0), (b, EAVE), (c, apex), (a, EAVE)])
    w.wall(gab, "estuc", [(circle(r), .35, "rosassa"), (door(2.5), .16, None), (arch(c - .3, c + .3, 22.4, 23.5, 4), .2, "fosc")])
    at = lambda d: Wall(w.p(0, 0, d)[:2], w.p(w.L, 0, d)[:2])
    for k, (q, m) in enumerate(((2.5, "pedra"), (2.15, "pedra_fosca"), (1.8, "pedra"))):    # arquivoltes en degradació
        last = k == 2; at(-.16 * (k + 1)).wall(door(q), m, [(door(q - .35), .16 if not last else .2, None if not last else "estuc")])
    i = at(-.6); i.bar(c - 1.45, c + 1.45, 10.25, 10.8, .12, "pedra"); i.face(R(c - 1.2, c + 1.2, z0 + .3, 10.25), "porta", d=.05)
    for q in (1.62, 1.97, 2.32):                                                          # columnetes i capitells
        for sg in (-1, 1): w.bar(c + sg * q - .09, c + sg * q + .09, z0, zs - .3, -.02 - .16 * (2.4 - q) / .35, "pedra", d0=-.5); w.bar(c + sg * q - .15, c + sg * q + .15, zs - .3, zs, .04, "pedra_fosca", d0=-.5)
    at(.1).wall(circle(r + .32), "pedra", [(circle(r), .45, None)])
    ring = np.array(orient(circle(r + .32)).exterior.coords)
    for p, q in zip(ring[:-1], ring[1:]): quad("pedra", w.p(*p), w.p(*q), w.p(*q, .1), w.p(*p, .1))
    w.face(R(c - 3.9, c + 3.9, 14.1, 15.05), "retol", d=.03)
    for u in (a, b): w.bar(u - .35, u + .35, 7.1, EAVE - .2, .12, "relleu", bottom=False)
    for (p, zp), (q, zq) in (((a - .5, EAVE - .1), (c, apex + .15)), ((c, apex + .15), (b + .5, EAVE - .1))):
        slanted(w, p, zp, q, zq, .3, .4, "vermell")
        for f in np.linspace(.08, .92, 6): x, z = p + (q - p) * f, zp + (zq - zp) * f; w.face(Point(x, z - .3).buffer(.36, quad_segs=4), "vermell", d=.05)
    w.bar(c - .35, c + .35, apex, apex + .75, .3, "vermell", d0=-.3)


def court(s0, s1, v0, v1, z0, z1, floors, pitch=2.9, sides="jeps"):
    """Parets d'un pati (miren cap a dins) amb una arcada per pis. Costats: j Sant Jaume, e llevant, p Sant Pere, s mar."""
    E = {"j": (P(s0, v0), P(s0, v1)), "e": (P(s0, v1), P(s1, v1)), "s": (P(s1, v1), P(s1, v0)), "p": (P(s1, v0), P(s0, v0))}
    for k in sides:
        w = Wall(*E[k]); n = max(1, round(w.L / pitch)); q = w.L / n; op = []
        for za, zb in floors:
            op += [(arch((i + .5) * q - q * .34, (i + .5) * q + q * .34, za, zb), .5, "fosc") for i in range(n)]
        w.wall(R(0, w.L, z0, z1), "claustre", op); w.bar(0, w.L, z1 - .2, z1 + .5, .12, "claustre", ends=False)
        for za, _ in floors[1:]: w.bar(0, w.L, za - .35, za - .15, .1, "relleu", ends=False)


def rect(s0, s1, v0, v1): return [P(s0, v0), P(s1, v0), P(s1, v1), P(s0, v1)]


def upper(p, q, z0, bays):
    w = Wall(p, q); s = w.L / bays
    w.wall(R(0, w.L, z0, EAVE - .1), "estuc", [window(w, (i + .5) * s, (z0 + 1.7, z0 + 3.6), ww=.95, fr=.16) for i in range(bays)]); w.bar(0, w.L, EAVE - .4, EAVE - .1, .2, "vermell")


def cloisters():
    # parets altes de les ales, per sobre dels terrats de les galeries
    upper(P(IN_J, IN_P), P(IN_J, IN_E), 15.6, 5); upper(P(IN_J, IN_E), P(CH0 - .1, IN_E), 15.6, 5); upper(P(CH0, IN_P), P(IN_J, IN_P), 15.6, 5)
    upper(P(CH0, IN_E), P(IN_M, IN_E), 15.6, 8); upper(P(IN_M, IN_E), P(IN_M, IN_P), 15.6, 5); upper(P(IN_M, IN_P), P(CH1, IN_P), 15.6, 5)
    # claustre de Sant Jaume
    a, b, c, d = 11.8, 21.7, 11.0, 27.6; two = ((6.5, 10.4), (11.6, 15.4))
    court(a, b, c, d, 5.2, 16.9, two, sides="jpe"); court(a, b, c, d, 5.2, 15.9, two, sides="s")
    for r in ((IN_J, a, IN_P, IN_E), (a, b, IN_P, c), (a, b, d, IN_E)): flat(rect(*r), 16.9, "terrat")
    flat(rect(b, CH0, IN_P, IN_E), 15.9, "terrat")
    for v0, v1, sg in ((IN_P, c, 1), (d, IN_E, 1)): quad("claustre", *[(*p, z) for p, z in ((P(b, v0), 15.9), (P(b, v0), 16.9), (P(b, v1), 16.9), (P(b, v1), 15.9))][::-1])
    # claustre de mar: capelles, porxo d'una planta i galeries
    a, b, c, d = 48.6, 59.8, 10.9, 26.9
    court(a, b, c, d, 5.2, 11.2, two[:1], sides="j"); court(a, b, c, d, 5.2, 15.9, two, sides="eps")
    flat(rect(46.0, a, c, d), 11.2, "terrat"); w = Wall(P(46.0, c), P(46.0, d)); w.wall(R(0, w.L, 11.2, 15.9), "claustre", [window(w, (i + .5) * w.L / 5, (12.4, 14.4), ww=1.0) for i in range(5)])
    for v, q in ((c, 1), (d, -1)): e = (P(a, v), P(46.0, v)) if q > 0 else (P(46.0, v), P(a, v)); x = Wall(*e); x.wall(R(0, x.L, 11.2, 15.9), "claustre")
    for r in ((CH1, 46.0, IN_P, IN_E), (46.0, IN_M, IN_P, c), (46.0, IN_M, d, IN_E), (b, IN_M, c, d)): flat(rect(*r), 15.9, "terrat")
    flat(rect(CH0, CH1, CH_V, IN_E), 16.2, "terrat")
    # patis
    drape(Polygon([P(11.8, 11.0), P(21.7, 11.0), P(21.7, 27.6), P(11.8, 27.6)]), "paviment"); drape(Polygon([P(48.6, 10.9), P(59.8, 10.9), P(59.8, 26.9), P(48.6, 26.9)]), "paviment")


def church():
    for p, q in ((P(CH0, CH_V), P(CH0, IN_P)), (P(CH1, IN_P), P(CH1, CH_V))):
        w = Wall(p, q); w.wall(R(0, w.L, 15.7, 22.0), "estuc", [(arch((i + .5) * w.L / 4 - .5, (i + .5) * w.L / 4 + .5, 18.0, 20.4), .25, "fosc") for i in range(4)]); w.bar(0, w.L, 21.75, 22.0, .25, "vermell")
        for i in range(1, 4):                                                     # contraforts sobre els terrats de les capelles
            u = i * w.L / 4; g = [w.p(u + x, 0, y)[:2] for x, y in ((-.35, 0), (-.35, 2.6), (.35, 2.6), (.35, 0))]; h = (20.9, 17.6, 17.6, 20.9)
            for k in range(3): quad("estuc", (*g[k], 15.8), (*g[k + 1], 15.8), (*g[k + 1], h[k + 1]), (*g[k], h[k]))
            quad("terrat", *[(*g[k], h[k]) for k in range(4)])
    e = Wall(P(CH1, CH_V), P(CH0, CH_V)); e.wall(R(0, e.L, 15.9, 22.0), "estuc"); e.wall([(0, 22.0), (e.L, 22.0), (e.L / 2, 24.4)], "estuc")
    gable(P(CH0, .25), P(CH0, CH_V), P(CH1, .25), P(CH1, CH_V), 22.0, 24.4, ov=.3)
    b = P(CH1 - 3.0, CH_V - .5); prism([b + SD * x + VD * y for x, y in ((-1, -.3), (-1, .3), (1, .3), (1, -.3))], 22, 25.4, "estuc", top="vermell")   # espadanya


def roofs():
    lo = lambda o: [P(o, o), P(S - o, o), P(S - o, W - o), P(o, W - o)]
    out, inn = lo(-.4), [P(IN_J, IN_P), P(IN_M, IN_P), P(IN_M, IN_E), P(IN_J, IN_E)]
    mid = [P(IN_J / 2, IN_P / 2), P((S + IN_M) / 2, IN_P / 2), P((S + IN_M) / 2, (W + IN_E) / 2), P(IN_J / 2, (W + IN_E) / 2)]
    for i in range(4):
        j = (i + 1) % 4
        for a, b, m1, m0 in ((out[i], out[j], mid[j], mid[i]), (inn[j], inn[i], mid[i], mid[j])):
            t = unit(b - a); r = 3.0; sl = lambda p, z: (float(np.dot(p - a, t)) / r, math.hypot(float(np.linalg.norm((p - a) - t * np.dot(p - a, t))), z - EAVE) / r)
            pts = [(*a, EAVE - .02), (*b, EAVE - .02), (*m1, RIDGE), (*m0, RIDGE)]
            quad("teulada", *pts, uv=[sl(np.array(p[:2]), p[2]) for p in pts])


def east_wing():
    r = [V(471858.8, 4607283.5), V(471881.9, 4607294.4), V(471878.1, 4607302.3), V(471855.0, 4607291.4)]
    for k, n in ((0, 6), (1, 2), (2, 6)):
        w = Wall(r[k], r[k + 1]); z0 = min(ground(p) for p in r) - .6; s = w.L / n
        w.wall(R(0, w.L, z0, 16.6), "estuc", [window(w, (i + .5) * s, z, m) for i in range(n) for z, m in (((8.6, 10.4), "reixa"), ((12.4, 14.6), "persiana"))])
        w.bar(0, w.L, 11.2, 11.4, .08, "vermell"); w.bar(0, w.L, 16.35, 16.6, .25, "vermell")
    gable(r[0], r[1], r[3], r[2], 16.6, 18.0, ends="estuc"); return r


def drape(poly, mat, dz=.12, cell=5.0):
    """Superfície que segueix el terreny: es talla en caselles i cada vèrtex agafa la seva alçada."""
    x0, y0, x1, y1 = poly.bounds
    for x in np.arange(x0, x1, cell):
        for y in np.arange(y0, y1, cell):
            c = poly.intersection(sbox(x, y, x + cell, y + cell))
            for g in getattr(c, "geoms", [c]):
                if g.geom_type != "Polygon" or g.area < 1e-3: continue
                for t in shapely.constrained_delaunay_triangles(g).geoms:
                    q = list(orient(t).exterior.coords)[:3]; K.emit(mat, [(a, b, ground((a, b)) + dz) for a, b in q], ((0, 1, 2),))


def to_utm(x, z, _c={}):
    if not _c:                                                                    # inversa local de K.game (afí a l'escala de l'illa)
        A = np.array([(*K.game(*p), 1) for p in (C0, C1, C3)]); _c["M"] = np.linalg.solve(A, np.array([C0, C1, C3]))
    return tuple(np.array([x, z, 1]) @ _c["M"])


def wall_letters(foot):
    """Lletres blaves de peu sobre el mur de Sant Jaume (foto 7), amb la figura verda davant."""
    from matplotlib.font_manager import FontProperties
    from matplotlib.textpath import TextPath
    at = Point(*P(-9, 50)); best = None
    for f in foot["footprints"]:
        if f["name"].startswith("Heroi_EscolaPia_mur"):
            g = Polygon([to_utm(*p) for p in f["solid"]]); best = min([b for b in (best, (g.distance(at), g)) if b], key=lambda t: t[0])
    c = np.array(best[1].minimum_rotated_rectangle.exterior.coords); e = sorted(((np.linalg.norm(c[i + 1] - c[i]), i) for i in range(4)), reverse=True)
    i = e[0][1]; mid0, mid1 = (c[i] + c[(i + 3) % 4]) / 2, (c[i + 1] + c[(i + 2) % 4]) / 2
    if np.dot(K.right(unit(mid1 - mid0)), P(0, 0) - P(5, 0)) < 0: mid0, mid1 = mid1, mid0
    w = Wall(mid0, mid1); print(f"mur de les lletres: {w.L:.1f} m")
    polys = [Polygon(q) for q in TextPath((0, 0), "Escola Pia Calella", size=1.35, prop=FontProperties(family="DejaVu Sans", weight="bold")).to_polygons() if len(q) > 3]
    shape = Polygon()
    for q in sorted((q.buffer(0) for q in polys), key=lambda q: -q.area): shape = shape.symmetric_difference(q)
    x0, _, x1, _ = shape.bounds; u = float(np.clip(np.dot(np.array(at.coords[0]) - w.P, w.t) - (x1 - x0) / 2, 2.2, w.L - (x1 - x0) - .5))
    z = max(ground(w.p(u + k, 0)[:2]) for k in (0, 6, 12)) + 5.4 + .55
    fig = unary_union([LineString([(-1.0, -.3), (-.8, .5), (-1.2, 1.2)]).buffer(.11), LineString([(-.8, .5), (-.35, 1.15)]).buffer(.11), Point(-.78, 1.15).buffer(.17, quad_segs=3)])
    back = Wall(mid1, mid0)
    for g, m in ((shape, "lletres"), (fig, "figura")):
        for q in getattr(g, "geoms", [g]):
            q = translate(q.simplify(.015), u - x0, z)
            w.face(q, m, d=.07); back.face(Polygon([(w.L - a, b) for a, b in q.exterior.coords], [[(w.L - a, b) for a, b in h.coords] for h in q.interiors]), m, d=.07)
            for rg in (orient(q).exterior, *orient(q).interiors):
                k = np.array(rg.coords)
                for a, b in zip(k[:-1], k[1:]): quad(m, w.p(*a, -.07), w.p(*b, -.07), w.p(*b, .07), w.p(*a, .07))
    beam(w.p(u - 1.3, z - .12), w.p(u + x1 - x0, z - .12), .08, .08, "fosc")
    for k in np.linspace(u, u + x1 - x0, 7): beam(w.p(k, z - .7), w.p(k, z - .1), .06, .06, "fosc")


def main():
    sc = trimesh.load(K.GLB); foot = json.load(open(K.JSON))
    z = lambda p, q: min(ground(p + (q - p) * f) for f in np.linspace(0, 1, 9)) - .6
    c = [P(0, 0), P(S, 0), P(S, W), P(0, W)]
    w = Wall(c[0], c[1]); z0 = z(c[0], c[1]); facade(w, z0, 7, 0, CH0 - .35); facade(w, z0, 7, CH1 + .35, S); church_front(w, z0)
    facade(Wall(c[1], c[2]), z(c[1], c[2]), 9, doors=(2, 6)); facade(Wall(c[2], c[3]), z(c[2], c[3]), 16); facade(Wall(c[3], c[0]), z(c[3], c[0]), 9, vents=(5,))
    cloisters(); church(); roofs(); wing = east_wing(); wall_letters(foot)
    own = re.compile(r"^Hero_Heroi_EscolaPia_(?!recinte_)")
    for node in [n for n in sc.graph.nodes_geometry if own.match(n)]: sc.graph.transforms.remove_node(node)
    for g in [g for g in sc.geometry if own.match(g)]: sc.geometry.pop(g)
    n = K.add_meshes(sc, "Heroi_EscolaPia", srgb=True)
    r2 = lambda g: [[round(x, 2), round(y, 2)] for x, y in g.exterior.coords[:-1]]
    main_ = Polygon([K.game(*p) for p in c]).buffer(0); ala = Polygon([K.game(*p) for p in wing]).buffer(0)
    # "slot": el nivell deixa de dibuixar el volum genèric de sota sense canviar la resta de la ciutat
    foot["footprints"] = [f for f in foot["footprints"] if f["name"] not in ("Heroi_EscolaPia", "Heroi_EscolaPia_ala")] + [
        {"name": "Heroi_EscolaPia", "polygon": r2(main_.buffer(.6, join_style=2)), "solid": r2(main_)},
        {"name": "Heroi_EscolaPia_ala", "polygon": r2(ala.buffer(.6, join_style=2)), "solid": r2(ala), "slot": True}]
    sc.export(K.GLB); json.dump(foot, open(K.JSON, "w"), indent=1)
    print(f"Escola Pia: {n} triangles, {S:.1f} × {W:.1f} m. GLB {os.path.getsize(K.GLB) // 1024} KB")


if __name__ == "__main__":
    main()
