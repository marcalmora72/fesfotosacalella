#!/usr/bin/env python3
"""
Museu-Arxiu Municipal Josep M. Codina i Bagué (Can Liro, C. Escoles Pies, 36) amb la forma real: casa de dos
cossos units, façana blanca sobre planta baixa ataronjada, portal adovellat, mènsules del matacà, ràfec vermell
d'imbricacions, dues teulades amb el cos alt al mig i pati posterior obert.

Fonts (vegeu README.md):
  * planta: Catastro INSPIRE, 1570027DG7017S (EPSG:25831);
  * alçades sobre el carrer: LiDAR 1 m de l'ICGC 2021-2023 (ràfec 9,5 i 9,7 m, careners 11,0 i 11,3 m, cos alt 11,5 m);
  * cobertes, plaques solars i pati: ortofoto de l'ICGC 2025;
  * façana: fitxa 95975 de patrimonicultural.diba.cat i les seves fotos (només com a referència visual: les
    posicions de les obertures s'hi han mesurat per perspectiva, ±0,4 m; cap textura conté píxels de fotografies).
PROVISIONAL (no surt a cap foto): façana del pati, murs del pati, espècie i mida exacta de la palmera.
No s'hi han posat la pancarta d'exposicions, els cables ni els fanals municipals.

Ús (després de patrimoni_heroes.py; es pot tornar a executar):  python blender/heroes/museu_arxiu.py
"""
import json, math, os, re
import mapbox_earcut, numpy as np, trimesh
from PIL import Image, ImageDraw
from shapely.affinity import translate
from shapely.geometry import Point, Polygon, box as sbox
from shapely.geometry.polygon import orient
import llobet_guri as K
from llobet_guri import R, V, Wall, beam, ground, prism, quad, unit

NAME = "Heroi_CanLiro"                # el nom es conserva: el fan servir el color progressiu i les col·lisions
A, B = V(471438.25, 4606858.28), V(471444.61, 4606840.48)                     # façana del carrer, de muntanya a mar
C, D = V(471449.11, 4606842.41), V(471450.37, 4606839.84)                     # entrant del costat de mar
E, F = V(471455.84, 4606842.06), V(471447.65, 4606861.75)                     # façana del pati
RING = [A, B, C, D, E, F]
PATI = [F, E, V(471459.84, 4606843.84), V(471461.34, 4606840.43), V(471466.41, 4606842.47), V(471460.49, 4606856.01), V(471455.12, 4606853.50), V(471450.58, 4606862.84)]
PALM = V(471458.9, 4606853.6)
T, IN = unit(B - A), -K.right(unit(B - A))                                    # al llarg de la façana; cap endins
L = float(np.linalg.norm(B - A))
Z0 = min(ground(p) for p in (A, (A + B) / 2, B))                              # cota del carrer
loc = lambda p: (float(np.dot(p - A, T)), float(np.dot(p - A, IN)))
glob = lambda u, v: A + T * u + IN * v
# trams de coberta: u0, u1, ràfec, carener i fondària del carener (LiDAR)
MID0, MID1 = 9.55, 13.53                                                      # cos alt i terradet del mig
NORD, SUD = (9.5, 11.0, 4.95), (9.7, 11.3, 5.5)
CABLE, OV = 4.65, .5                                                          # canvi de color de la façana; volada

# façana: eix (m des del cantó de muntanya) i alçades de les obertures sobre el carrer
PB = [(2.55, 1.05, 1.35, 3.35), (5.2, .95, 1.45, 3.05), (7.0, .95, 1.45, 3.05)]
PIS = [(2.55, 1.0, 5.1, 6.65)] + [(u, .9, 5.0, 6.4) for u in (5.2, 7.0, 10.7, 14.4, 16.5)]
GOLFES = [(u, .85, 7.65, 8.65) for u in (2.55, 5.2, 7.0, 10.7, 14.4, 16.5)]
DOOR, PORTAL, METAL = 10.7, 14.4, (16.95, 18.65)

WHITE, ORANGE, RED = (232, 228, 222), (246, 180, 124), (168, 72, 62)
STONE, STONE_D, GRANITE, GRANITE_D = (196, 162, 118), (176, 142, 102), (170, 158, 128), (152, 140, 112)


def tex_porta():      # portal de dues fulles amb claus de forja i espiells
    im = Image.new("RGB", (256, 384), (152, 88, 46)); d = ImageDraw.Draw(im)
    for x in range(0, 256, 32): d.rectangle([x, 0, x + 30, 384], fill=(158, 92, 48) if x // 32 % 2 else (146, 82, 42)); d.line([x + 31, 0, x + 31, 384], fill=(112, 62, 32), width=1)
    for y in range(60, 330, 62):
        for x in range(12, 256, 16): d.ellipse([x - 2, y - 2, x + 2, y + 2], fill=(52, 42, 36))
    for x0 in (22, 186): d.rectangle([x0, 122, x0 + 46, 156], fill=(58, 60, 60)); d.rectangle([x0 + 6, 127, x0 + 40, 151], outline=(120, 120, 112), width=2); d.line([x0 + 23, 127, x0 + 23, 151], fill=(120, 120, 112), width=2)
    d.line([128, 0, 128, 384], fill=(70, 38, 20), width=4); d.rectangle([0, 344, 256, 384], fill=(92, 46, 34)); return im


def tex_louvre(base, dark, frame, leaves=2):
    im = Image.new("RGB", (128, 192), base); d = ImageDraw.Draw(im)
    for y in range(0, 192, 7): d.line([0, y, 128, y], fill=dark, width=3)
    for k in range(leaves):
        x0, x1 = k * 128 / leaves, (k + 1) * 128 / leaves - 1
        for y0, y1 in ((0, 96), (96, 191)): d.rectangle([x0, y0, x1, y1], outline=frame, width=6)
    return im


def tex_grille():     # porticons verds darrere la reixa de les finestres baixes
    im = tex_louvre((70, 100, 88), (42, 62, 54), (56, 84, 74)); d = ImageDraw.Draw(im)
    for x in range(8, 128, 14): d.line([x, 0, x, 192], fill=(20, 22, 24), width=3)
    for y in (10, 66, 126, 182): d.line([0, y, 128, y], fill=(20, 22, 24), width=3)
    for x in (40, 88): d.ellipse([x - 9, 88, x + 9, 106], outline=(20, 22, 24), width=3)
    return im


def tex_panel():
    im = Image.new("RGB", (256, 128), (30, 42, 78)); d = ImageDraw.Draw(im)
    for x in range(0, 257, 64): d.line([x, 0, x, 128], fill=(196, 204, 214), width=4)
    for x in range(0, 256, 16): d.line([x, 0, x, 128], fill=(54, 70, 112), width=1)
    for y in range(0, 129, 64): d.line([0, y, 256, y], fill=(196, 204, 214), width=4)
    return im


def tex_old_tile():   # la mateixa teula, envellida i més grisa (cos de mar, ortofoto)
    a = np.asarray(K.tex_tile()).astype(float); g = a.mean(axis=2, keepdims=True)
    return Image.fromarray(np.clip((a * .45 + g * .55) * (1.0, .97, .88), 0, 255).astype(np.uint8))


K.MATS.clear(); K.MATS.update({
    "blanc": (K.noise_img(256, 256, WHITE, 2, 4), 6.0), "taronja": (K.noise_img(256, 256, ORANGE, 2, 4), 6.0), "vermell": (RED, 0),
    "vermell_fosc": ((116, 40, 36), 0), "mitgera": ((214, 206, 192), 0), "pedra": (STONE, 0), "pedra_fosca": (STONE_D, 0),
    "granit": (GRANITE, 0), "granit_fosc": (GRANITE_D, 0), "junta": ((206, 196, 172), 0), "mataca": ((112, 104, 86), 0),
    "porticons": (tex_louvre((104, 108, 118), (52, 58, 74), (50, 58, 84)), None), "reixa": (tex_grille(), None), "porta": (tex_porta(), None),
    "porta_museu": ((128, 62, 40), 0), "metall": ((228, 156, 102), 0), "lamelles": (tex_louvre((150, 92, 62), (104, 58, 40), (212, 142, 92), 1), None),
    "lamelles_baixes": (tex_louvre((132, 52, 46), (92, 34, 30), (148, 60, 52), 1), None),
    "teulada": (K.tex_tile(), 3.0), "teulada_vella": (tex_old_tile(), 3.0), "teula": ((186, 108, 72), 0),
    "forja": ((34, 34, 38), 0), "fanal": ((236, 226, 196), 0), "lletres": ((36, 32, 34), 0), "plaques": (tex_panel(), None),
    "paviment": ((204, 192, 166), 0), "tronc": ((126, 102, 78), 0), "palma": ((86, 116, 62), 0),
})
K.buf.clear(); K.buf.update({k: ([], [], []) for k in K.MATS})


# ------------------------------------------------------------------ façana del carrer
def stone_window(w, c, ww, z0, z1, glass, seed=0):
    """Finestra de pedra: brancals de carreus desiguals, llinda d'una peça i ampit."""
    a, b = c - ww / 2, c + ww / 2; h = (z1 - z0) / 3; z0, z1 = Z0 + z0, Z0 + z1
    for k in range(3):
        q, r = (.48, .3) if (k + seed) % 2 else (.3, .46); m = "pedra" if (k + seed) % 3 else "pedra_fosca"
        w.bar(a - q, a, z0 + k * h, z0 + (k + 1) * h - .01, .03, m); w.bar(b, b + r, z0 + k * h, z0 + (k + 1) * h - .01, .03, m)
    w.bar(a - .36, b + .36, z1, z1 + .4, .035, "pedra" if seed % 2 else "pedra_fosca"); w.bar(a - .3, b + .3, z0 - .26, z0, .07, "pedra")
    return R(a, b, z0, z1), .2, glass


def arch(c, r, z0, spring, n=16):
    return Polygon([(c - r, z0), (c + r, z0)] + [(c + r * math.cos(t), spring + r * math.sin(t)) for t in np.linspace(0, math.pi, n + 1)])


def portal(w, c, r=.88, z0=.12, spring=1.62, ring=1.06, n=13):
    """Portal de mig punt: 13 dovelles llargues en relleu i brancals de carreus que s'estrenyen cap avall."""
    z0, spring, d = Z0 + z0, Z0 + spring, .05
    P = lambda q, t, dd: w.p(c + q * math.cos(t), spring + q * math.sin(t), dd)
    o = r + ring
    band = Polygon([(c + o * math.cos(t), spring + o * math.sin(t)) for t in np.linspace(0, math.pi, 27)] + [(c + r * math.cos(t), spring + r * math.sin(t)) for t in np.linspace(math.pi, 0, 27)])
    w.face(band, "junta", d=.03)
    for k in range(n):
        g = .012; t0, t1 = math.pi * k / n + g, math.pi * (k + 1) / n - g; tm = (t0 + t1) / 2; m = "granit" if k % 3 else "granit_fosc"
        for a, b in ((t0, tm), (tm, t1)):
            quad(m, P(o, a, d), P(o, b, d), P(r, b, d), P(r, a, d)); quad(m, P(o, a, 0), P(o, b, 0), P(o, b, d), P(o, a, d))
    h = (spring - z0) / 4
    for k, q in enumerate((.5, .5, .68, .98)):
        for a, b in ((c - r - q, c - r), (c + r, c + r + q)): w.bar(a, b, z0 + k * h, z0 + (k + 1) * h - .015, d, "granit" if k % 2 else "granit_fosc", bottom=False)
    w.bar(c - r - .1, c + r + .1, z0 - .5, z0, .2, "granit_fosc", bottom=False)                      # llindar
    return arch(c, r, z0, spring), .38, "porta"


def corbel(w, u, top):
    """Mènsula de l'antic matacà: dos rotllos de pedra superposats, el de dalt més sortit."""
    for zc, d1, r in ((top - .2, .42, .2), (top - .58, .22, .2)):
        n = 6; pts = [(d1 + r * math.cos(t), zc + r * math.sin(t)) for t in np.linspace(-math.pi / 2, math.pi / 2, n + 1)]
        pts = [(0, zc - r)] + pts + [(0, zc + r)]; a, b = u - .15, u + .15
        for (d0, z0), (e, z1) in zip(pts, pts[1:]): quad("mataca", w.p(a, z0, d0), w.p(b, z0, d0), w.p(b, z1, e), w.p(a, z1, e))
        for i in range(1, len(pts) - 1):
            K.emit("mataca", (w.p(a, pts[0][1], 0), w.p(a, pts[i][1], pts[i][0]), w.p(a, pts[i + 1][1], pts[i + 1][0])), ((0, 1, 2),))
            K.emit("mataca", (w.p(b, pts[0][1], 0), w.p(b, pts[i + 1][1], pts[i + 1][0]), w.p(b, pts[i][1], pts[i][0])), ((0, 1, 2),))


def eaves(w, u0, u1, top):
    """Ràfec d'imbricacions pintat de vermell: llistell, dues filades de caps de teula i la canal de teules."""
    w.bar(u0, u1, top - .56, top - .46, .08, "vermell"); w.bar(u0, u1, top - .3, top - .25, .24, "vermell"); w.bar(u0, u1, top - .09, top - .04, .4, "vermell")
    n = round((u1 - u0) / .27); s = (u1 - u0) / n; p = w.p
    for i in range(n):
        a, b = u0 + i * s, u0 + (i + 1) * s; m = (a + b) / 2
        for z, y, d0, d1 in ((top - .46, top - .3, .06, .2), (top - .25, top - .09, .2, .36)):
            quad("vermell_fosc", p(a, z, d0), p(m, z, d1), p(m, y, d1), p(a, y, d0)); quad("vermell", p(m, z, d1), p(b, z, d0), p(b, y, d0), p(m, y, d1))
            K.emit("vermell_fosc", (p(a, z, d0), p(b, z, d0), p(m, z, d1)), ((0, 1, 2),))
        beam(p(m, top + .05, .1), p(m, top - .02, OV + .06), s * .62, .1, "teula")                  # caps de les teules


def lantern(w, u, z):
    """Fanal de forja de sis cares amb braç, a banda i banda de l'entrada."""
    z += Z0; c = w.p(u, 0, .42)[:2]
    beam(w.p(u, z - .55, 0), w.p(u, z - .2, .42), .04, .05, "forja"); beam(w.p(u, z - .75, .03), w.p(u, z - .1, .03), .1, .05, "forja")
    ring = lambda r: [V(*c) + r * V(math.cos(t), math.sin(t)) for t in np.linspace(0, 2 * math.pi, 7)[:-1]]
    prism(ring(.1), z - .25, z - .18, "forja", bottom=True); a, b, t = ring(.12), ring(.19), ring(.04)
    for i in range(6):
        j = (i + 1) % 6
        quad("fanal", (*a[i], z - .18), (*a[j], z - .18), (*b[j], z + .28), (*b[i], z + .28)); quad("forja", (*b[i], z + .28), (*b[j], z + .28), (*t[j], z + .48), (*t[i], z + .48))
        beam((*a[i], z - .18), (*b[i], z + .28), .02, .02, "forja")


def sign(w, text, u, z, size):
    """Rètol de lletra gòtica retallada (el tipus real no s'ha identificat; UnifrakturMaguntia, OFL, s'hi assembla)."""
    from matplotlib.font_manager import FontProperties
    from matplotlib.textpath import TextPath
    fp = FontProperties(fname=os.path.join(K.HERE, "fonts/UnifrakturMaguntia.ttf"))
    shape = Polygon()
    for q in sorted((Polygon(q).buffer(0) for q in TextPath((0, 0), text, size=size, prop=fp).to_polygons() if len(q) > 3), key=lambda q: -q.area): shape = shape.symmetric_difference(q)
    for g in getattr(shape, "geoms", [shape]):
        g = translate(g.simplify(.006), u, Z0 + z)
        if g.geom_type == "Polygon" and g.area > 1e-5: w.face(g, "lletres", d=.03)
    return u + shape.bounds[2]


def street_front():
    w = Wall(A, B); base = min(ground(p) for p in (A, B)) - .6; up, low = [], []
    low += [stone_window(w, *q, "reixa", k) for k, q in enumerate(PB)]
    up += [stone_window(w, *q, "porticons", k) for k, q in enumerate(PIS)] + [stone_window(w, *q, "porticons", k + 1) for k, q in enumerate(GOLFES)]
    low.append(portal(w, PORTAL))
    a, b = DOOR - .55, DOOR + .55                                                                     # entrada del museu
    low.append((R(a, b, Z0 + .12, Z0 + 2.65), .32, "porta_museu")); w.bar(a - .4, b + .4, Z0 + 2.65, Z0 + 3.1, .04, "granit")
    for k in range(5):
        q = .42 if k % 2 else .28
        for x, y in ((a - q, a), (b, b + q)): w.bar(x, y, Z0 + .1 + k * .51, Z0 + .6 + k * .51, .04, "granit" if k % 2 else "granit_fosc", bottom=False)
    w.bar(a - .1, b + .1, base, Z0 + .12, .16, "granit_fosc", bottom=False)
    i = Wall(w.p(0, 0, -.32)[:2], w.p(L, 0, -.32)[:2])
    for x in (DOOR - .5, DOOR + .04):
        for z0, z1 in ((.3, 1.1), (1.25, 2.5)): i.bar(x, x + .46, Z0 + z0, Z0 + z1, .03, "porta_museu")
    w.wall(R(0, L, base, Z0 + CABLE), "taronja", low, reveal="pedra")
    for u0, u1, top in ((0, MID1, NORD[0]), (MID1, L, SUD[0])):
        w.wall(R(u0, u1, Z0 + CABLE, Z0 + top), "blanc", [o for o in up if u0 < o[0].centroid.x < u1], reveal="pedra"); eaves(w, u0, u1, Z0 + top)
    for x, y in ((0, a - .3), (b + .3, PORTAL - 1.4), (PORTAL + 1.4, L)): w.bar(x, y, base, Z0 + .85, .03, "vermell", bottom=False)
    for k in range(4): corbel(w, 11.55 + k * .65, Z0 + NORD[0] - .62)
    m0, m1 = METAL; mm = (m0 + m1) / 2                                                               # portes metàl·liques de servei
    for x, y in ((m0, mm - .02), (mm + .02, m1)):
        w.bar(x, y, Z0 + .85, Z0 + 2.8, .045, "metall"); w.face(R(x + .08, y - .08, Z0 + 2.2, Z0 + 2.7), "lamelles", d=.05); w.face(R(x + .08, y - .08, Z0 + .1, Z0 + .8), "lamelles_baixes", d=.04)
    w.face(R(16.05, 16.75, Z0 + .15, Z0 + .78), "lamelles_baixes", d=.04)
    lantern(w, 9.55, 3.6); lantern(w, 11.7, 3.6)
    e = sign(w, "Museu-Arxiu de Calella", 12.0, 3.8, .265); sign(w, "J.M. Codina i Bagué", 12.0, 3.47, .185); print(f"rètol fins a u = {e:.2f} m")


# ------------------------------------------------------------------ cobertes i cossos
def hroof(spec, back):
    e, r, m = spec
    return lambda v: Z0 + (e + (r - e) * v / m if v <= m else r - (r - e) * (v - m) / (back - m))


def slope(poly, h, mat):
    """Vessant de teules (pla) sobre un polígon en coordenades (u, v), amb el cantell i la cara de sota."""
    g = orient(poly); ring = np.array(g.exterior.coords)[:-1]
    tri0 = mapbox_earcut.triangulate_float64(ring, np.array([len(ring)], np.uint32)).reshape(-1, 3)
    for up, dz, m in ((True, .1, mat), (False, 0, "teula")):
        P3 = [(*glob(u, v), h(v) + dz) for u, v in ring]
        tri = [t if (np.cross(np.subtract(P3[t[1]], P3[t[0]]), np.subtract(P3[t[2]], P3[t[0]]))[2] > 0) == up else t[::-1] for t in tri0]
        K.emit(m, P3, tri, [(u / 3, v / 3) for u, v in ring])
    ctr = glob(*g.centroid.coords[0])
    for p, q in zip(ring, np.roll(ring, -1, axis=0)):
        a, b = glob(*p), glob(*q); za, zb = h(p[1]), h(q[1]); f = [(*a, za), (*b, zb), (*b, zb + .1), (*a, za + .1)]
        quad("teula", *(f if np.dot(K.right(b - a), (a + b) / 2 - ctr) > 0 else [f[1], f[0], f[3], f[2]]))


def curtain(p, q, lo, hi, mat="blanc"):
    """Paret entre dos punts (u, v), de `lo` a `hi` (funcions de v), visible des dels dos costats."""
    n = max(1, int(abs(q[1] - p[1]) / .5)); pts = [np.add(p, np.subtract(q, p) * k / n) for k in range(n + 1)]
    for a, b in zip(pts, pts[1:]):
        f = [(*glob(*a), lo(a[1])), (*glob(*b), lo(b[1])), (*glob(*b), max(hi(b[1]), lo(b[1]))), (*glob(*a), max(hi(a[1]), lo(a[1])))]
        quad(mat, *f); quad(mat, *f[::-1])


def roofs():
    c = {k: loc(p) for k, p in zip("ABCDEF", RING)}; bn, bs = 10.2, 10.9
    hn, hs = hroof(NORD, bn), hroof(SUD, bs); flat = lambda z: (lambda v: Z0 + z)
    nm, sm = NORD[2], SUD[2]; o = OV
    slope(Polygon([(-.1, -o), (MID1, -o), (MID1, nm), (-.1, nm)]), hn, "teulada")                    # cos de muntanya
    slope(Polygon([(-.1, nm), (MID0, nm), (MID0, 10.45 + .3), (-.15, 10.02 + .3)]), hn, "teulada")
    slope(Polygon([(MID1, -o), (L + .1, -o), (18.62, 4.89), (21.5, 5.15), (21.5, sm), (MID1, sm)]), hs, "teulada_vella")   # cos de mar
    slope(Polygon([(MID1, sm), (21.5, sm), (21.25, 11.11 + .3), (MID1, 10.74 + .3)]), hs, "teulada_vella")
    beam((*glob(-.1, nm), hn(nm) + .12), (*glob(MID1, nm), hn(nm) + .12), .24, .14, "teula"); beam((*glob(MID1, sm), hs(sm) + .12), (*glob(21.5, sm), hs(sm) + .12), .24, .14, "teula")
    # cos alt del mig (4 plantes al Catastro), terradet i cobert que mira al pati
    v0, v1, top = 3.9, 7.0, 11.25
    for p, q in (((MID0, v0), (MID1, v0)), ((MID0, v1), (MID1, v1)), ((MID0, v0), (MID0, v1)), ((MID1, v0), (MID1, v1))): curtain(p, q, flat(9.3), flat(top))
    slope(Polygon([(MID0 - .15, v0 - .2), (MID1 + .15, v0 - .2), (MID1 + .15, 5.45), (MID0 - .15, 5.45)]), lambda v: Z0 + top + .12 + (v - v0) * .16, "teulada")
    slope(Polygon([(MID0 - .15, 5.45), (MID1 + .15, 5.45), (MID1 + .15, v1 + .2), (MID0 - .15, v1 + .2)]), lambda v: Z0 + top + .12 + (v1 - v) * .16, "teulada")
    K.flat([glob(*p) for p in ((MID0, 6.9), (MID1, 6.9), (MID1, 10.74), (MID0, 10.45))], Z0 + 9.42, "teula")
    curtain((MID0, 8.7), (MID1, 8.7), flat(9.4), flat(10.0)); slope(Polygon([(MID0, 8.6), (MID1, 8.6), (MID1, 11.0), (MID0, 10.75)]), lambda v: Z0 + 10.0 + (v - 8.6) * .2, "teulada")
    shed = lambda v: Z0 + (9.42 if v < 8.6 else 10.0 + (v - 8.6) * .2)
    curtain((MID0, 7.0), (MID0, 10.45), flat(8.5), lambda v: max(hn(v), shed(v))); curtain((MID1, 0), (MID1, 10.74), flat(8.5), lambda v: max(hn(v) if v < nm else 0, hs(v), shed(v) if v > 7 else 0))
    # mitgeres, fins a sota les teules
    base = min(ground(p) for p in RING) - .6
    curtain(c["F"], c["A"], flat(base - Z0), hn, "mitgera")
    for a, b in ("BC", "CD", "DE"): curtain(c[a], c[b], flat(base - Z0), hs, "mitgera")
    # plaques solars del cos de muntanya
    for va, vb in ((.8, 4.4), (5.7, 9.2)):
        f = [(*glob(u, v), hn(v) + .22) for u, v in ((.35, va), (7.1, va), (7.1, vb), (.35, vb))]; k = np.cross(np.subtract(f[1], f[0]), np.subtract(f[3], f[0]))[2] > 0
        uv = [(0, 0), (3, 0), (3, 2), (0, 2)]; quad("plaques", *(f if k else f[::-1]), uv=uv if k else uv[::-1])
    return base


def back_front(base):
    """Façana del pati (PROVISIONAL): el volum i les alçades són reals; les obertures, senzilles i sense detall."""
    w = Wall(E, F); u = lambda x: w.L - x - .1; op = []
    for x in (2.2, 5.0, 7.8, 11.5, 15.4, 18.6):
        op += [(R(u(x) - .5, u(x) + .5, Z0 + z0, Z0 + z1), .22, "porticons") for z0, z1 in ((.6 if x in (7.8, 11.5) else 1.2, 2.9), (4.9, 6.4))]
    b1, b0 = u(MID1), u(MID0)
    for a, b, top in ((0, b1, SUD[0]), (b1, b0, 10.45), (b0, w.L, NORD[0])): w.wall(R(a, b, base, Z0 + top + .02), "blanc", [o for o in op if a < o[0].centroid.x < b])


def courtyard():
    """Pati obert amb paviment clar i la palmera (ortofoto i LiDAR); murs de tanca provisionals."""
    pts = orient(Polygon(PATI)); ring = [V(*p) for p in pts.exterior.coords[:-1]]
    z = max(ground(p) for p in ring) + .06; K.flat(ring, z, "paviment")
    for a, b in zip(ring, ring[1:] + ring[:1]):
        if {tuple(a), tuple(b)} == {tuple(E), tuple(F)}: continue
        n = -K.right(unit(b - a)) * .2; prism([a, b, b + n, a + n], z - .8, z + 2.8, "mitgera", top="teula")
    n, r, top = 8, .24, z + 9.6
    ring_ = lambda q, h: [(*(PALM + q * V(math.cos(t), math.sin(t))), h) for t in np.linspace(0, 2 * math.pi, n + 1)[:-1]]
    for (r0, h0), (r1, h1) in (((.34, z), (r, z + 1.2)), ((r, z + 1.2), (r * .85, top))):
        a, b = ring_(r0, h0), ring_(r1, h1)
        for i in range(n): quad("tronc", a[i], a[(i + 1) % n], b[(i + 1) % n], b[i])
    for k in range(26):                                                                # palmes: tires corbes de dues cares
        t = k * 2.399; lift = 1.0 - 1.5 * k / 26; d = V(math.cos(t), math.sin(t)); s = K.right(d); prev = None
        for i in range(6):
            f = i / 5; c = PALM + d * (2.7 * f); h = top + 2.4 * lift * f - 2.6 * f * f + .1; q = .34 * math.sin(math.pi * min(1, f * .85 + .12))
            cur = ((*(c - s * q), h - .12), (*c, h), (*(c + s * q), h - .12))
            if prev:
                for x in (0, 1): quad("palma", prev[x], prev[x + 1], cur[x + 1], cur[x]); quad("palma", cur[x], cur[x + 1], prev[x + 1], prev[x])
            prev = cur


def main():
    street_front(); back_front(roofs()); courtyard()
    sc = trimesh.load(K.GLB); foot = json.load(open(K.JSON))
    own = re.compile(r"^Hero_%s_" % NAME)
    for node in [n for n in sc.graph.nodes_geometry if own.match(n)]: sc.graph.transforms.remove_node(node)
    for g in [g for g in sc.geometry if own.match(g)]: sc.geometry.pop(g)
    n = K.add_meshes(sc, NAME, srgb=True)
    r2 = lambda g: [[round(x, 2), round(y, 2)] for x, y in g.exterior.coords[:-1]]
    solid, pati = (Polygon([K.game(*p) for p in r]).buffer(0) for r in (RING, PATI))
    new = [{"name": NAME, "polygon": r2(solid.buffer(.6, join_style=2)), "solid": r2(solid)},
           # "slot": el nivell deixa de dibuixar el bloc d'una planta del pati sense canviar la resta de la ciutat
           {"name": NAME + "_pati", "polygon": r2(pati.buffer(.1, join_style=2)), "solid": r2(pati), "slot": True}]
    old = [f["name"] for f in foot["footprints"]]; at = old.index(NAME) if NAME in old else len(old)
    rest = [f for f in foot["footprints"] if f["name"] not in (NAME, NAME + "_pati")]
    foot["footprints"] = rest[:at] + new[:1] + rest[at:] + new[1:]
    sc.export(K.GLB); json.dump(foot, open(K.JSON, "w"), indent=1)
    print(f"Museu-Arxiu: {n} triangles, façana de {L:.1f} m, planta {solid.area:.0f} m² i pati {pati.area:.0f} m², carrer a {Z0:.2f} m. GLB {os.path.getsize(K.GLB) // 1024} KB")


if __name__ == "__main__":
    main()
