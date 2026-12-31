"""Peces comunes de les cases del nucli antic: persianes, balcons de forja, reixes, cornises i mènsules, amb volum real.
Tot són dibuixos i volums propis; cap textura conté píxels de fotografies. Es fa servir amb `desa.py`."""
import numpy as np
from PIL import Image, ImageDraw
import llobet_guri as K
from llobet_guri import R, Wall, beam, prism, quad
from la_quadra import relief


def tex_louver(c, leaves=2):                       # porticons de llibret
    im = Image.new("RGB", (128, 256), c); d = ImageDraw.Draw(im); dk = tuple(int(v * .55) for v in c); lt = tuple(min(255, int(v * 1.25)) for v in c); w = 128 // leaves
    for k in range(leaves):
        x = k * w
        for a, b in ((14, 118), (134, 242)):
            for y in range(a, b, 8): d.line([x + 9, y, x + w - 10, y], fill=dk, width=3); d.line([x + 9, y + 3, x + w - 10, y + 3], fill=lt, width=1)
        d.rectangle([x, 0, x + w - 1, 255], outline=dk, width=2)
    return im


def tex_glass(c):                                  # fusteria amb vidre
    im = Image.new("RGB", (128, 256), c); d = ImageDraw.Draw(im)
    for x in (10, 69):
        for a, b in ((10, 74), (84, 178)): d.rectangle([x, a, x + 48, b], fill=(62, 74, 84)); d.polygon([(x, a), (x + 26, a), (x, a + 44)], fill=(98, 114, 124))
        d.rectangle([x, 190, x + 48, 244], outline=tuple(int(v * .6) for v in c), width=3)
    return im


def tex_door(c, grille=False):                     # porta de fusta de dues fulles amb plafons
    im = Image.new("RGB", (192, 320), c); d = ImageDraw.Draw(im); dk = tuple(int(v * .55) for v in c); lt = tuple(min(255, int(v * 1.2)) for v in c)
    for x in range(0, 192, 7): d.line([x, 0, x, 320], fill=tuple(int(v * (.9 + .1 * (x % 3))) for v in c))
    for x in (12, 106):
        for i, (a, b) in enumerate(((14, 84), (98, 214), (228, 306))):
            if grille and i == 0:
                d.rectangle([x, a, x + 74, b], fill=(46, 48, 42))
                for r in (30, 20, 9): d.ellipse([x + 37 - r, 49 - r, x + 37 + r, 49 + r], outline=(140, 130, 96), width=3)
            d.rectangle([x, a, x + 74, b], outline=dk, width=3); d.rectangle([x + 5, a + 5, x + 69, b - 5], outline=lt, width=1)
    d.line([96, 0, 96, 320], fill=dk, width=4); return im


def ashlar(c, w=512, h=256, rows=4, cols=2, joint=.8):          # arrebossat amb carreus marcats
    im = K.noise_img(w, h, c, 6, 6); d = ImageDraw.Draw(im); dk = tuple(int(v * joint) for v in c); rh = h // rows; cw = w // cols
    for r in range(rows):
        d.line([0, r * rh, w, r * rh], fill=dk, width=2)
        for k in range(cols): x = k * cw + (cw // 2 if r % 2 else 0); d.line([x, r * rh, x, (r + 1) * rh], fill=dk, width=2)
    return im


def base(estuc, pedra=(206, 192, 164), persiana=(52, 82, 80), porta=(104, 62, 40), **extra):
    m = {
        "estuc": (K.noise_img(256, 256, estuc, 6, 6), 4.0), "pedra": (K.noise_img(128, 128, pedra, 9, 5), 1.6), "pedra_clara": (K.noise_img(128, 128, pedra, 6, 5), 2.0),
        "socol": (K.noise_img(128, 128, tuple(int(v * .78) for v in pedra), 12, 5), 1.6), "mitgera": (K.noise_img(256, 256, (206, 190, 164), 7, 6), 5.0),
        "terrat": (K.noise_img(256, 256, (178, 128, 98), 9, 5), 3.0), "teulada": (K.tex_tile(), 3.0), "teula_cantell": ((168, 96, 66), 0), "persiana": (tex_louver(persiana), None),
        "finestra": (tex_glass(porta), None), "porta": (tex_door(porta), None), "porta_reixa": (tex_door(porta, True), None), "forja": ((40, 38, 38), 0), "facana_motllura": ((198, 182, 152), 0),
    }
    m.update(extra); return m


def rail(w, u0, u1, z0, d, h=1.0, step=.13, back=0.0, m="forja", scroll=True):
    """Barana de forja amb els dos retorns fins a la paret (`back`); volutes a la part de baix."""
    P = w.p; path = [(u0, back), (u0, d), (u1, d), (u1, back)] if d - back > .12 else [(u0, d), (u1, d)]
    for a, b in zip(path, path[1:]):
        for z, t in ((z0 + .06, .02), (z0 + .34, .014), (z0 + h, .035)): beam(P(a[0], z, a[1]), P(b[0], z, b[1]), t, t, m)
        l = np.hypot(b[0] - a[0], b[1] - a[1]); n = max(1, round(l / step)); q = lambda t: (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
        for i in range(n + 1): u, k = q(i / n); beam(P(u, z0, k), P(u, z0 + h, k), .014, .014, m)
        if scroll:
            for i in range(n // 2):
                pts = [q(((i + .5) * 2 + .85 * np.cos(t)) / n) + (z0 + .2 + .11 * np.sin(t),) for t in np.linspace(0, 2 * np.pi, 7)]
                for (u, k, z), (u2, k2, z2) in zip(pts, pts[1:]): beam(P(u, z, k), P(u2, z2, k2), .012, .012, m)


def corbel(w, c, z1, d, h=.45, r=.13, m="pedra"):          # mènsula de voluta
    for a, b, k in ((0, .3, 1), (.3, .62, .72), (.62, 1, .4)): w.bar(c - r * (1 - .25 * a), c + r * (1 - .25 * a), z1 - h * b, z1 - h * a, d * k, m)


def balcony(w, u0, u1, z, d, corbels=(), h=1.0, m="pedra", under=.14, ch=.45, scroll=True):
    w.bar(u0 + .06, u1 - .06, z - under, z - .06, d - .06, m); w.bar(u0, u1, z - .06, z, d, m)
    for c in corbels: corbel(w, c, z - under, d * .85, ch, m=m)
    rail(w, u0 + .05, u1 - .05, z, d - .06, h, scroll=scroll)


def grille(w, u0, u1, z0, z1, d=.14, step=.15, m="forja"):   # reixa de planta baixa, separada de la paret
    P = w.p; n = max(2, round((u1 - u0) / step))
    for z in (z0 + .1, z0 + (z1 - z0) * .3, z0 + (z1 - z0) * .62, z1 - .1):
        beam(P(u0, z, d), P(u1, z, d), .03, .02, m)
        for u in (u0, u1): beam(P(u, z, 0), P(u, z, d), .02, .02, m)
    for i in range(n + 1): u = u0 + (u1 - u0) * i / n; beam(P(u, z0, d), P(u, z1, d), .018, .018, m)


def surround(w, poly, t=.16, d=.05, m="pedra", sill=False):  # marc de pedra a brancals i llinda
    a, b, c, e = poly.bounds; relief(w, poly.buffer(t, join_style=2).intersection(R(a - 9, c + 9, b if not sill else b - t, e + 9)).difference(poly), 0, d, m)


def courses(w, u0, u1, rows, m="pedra"):                     # cornisa: [(z0, z1, volada)]
    for a, b, d in rows: w.bar(u0, u1, a, b, d, m)


def parapet(ring, z0, z1, t=.22, m="estuc", cap="pedra", inset=0.0):
    """Ampit del terrat per tot el contorn (antihorari), amb la cara de dins i el coronament."""
    from shapely.geometry import Polygon
    o = Polygon(ring).buffer(-inset, join_style=2) if inset else Polygon(ring); i = o.buffer(-t, join_style=2); q = [np.array(p) for p in i.exterior.coords[:-1]]
    if not i.exterior.is_ccw: q = q[::-1]
    for a, b in zip(q, q[1:] + q[:1]): x = Wall(b, a); x.face(R(0, x.L, z0, z1), m)
    p = [np.array(v) for v in o.exterior.coords[:-1]]; p = p if o.exterior.is_ccw else p[::-1]
    for a, b in zip(p, p[1:] + p[:1]): x = Wall(a, b); x.bar(-.06, x.L + .06, z1, z1 + .1, .07, cap, d0=-t - .05)


def ground_max(pts): return max(float(K.ground(p)) for p in pts)
