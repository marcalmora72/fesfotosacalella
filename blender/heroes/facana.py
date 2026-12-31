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


# ---------------------------------------------------------------- cases de pedra i teulada a dues aigües
def tex_rubble(c, n=420, seed=3):                 # paredat vell, amb restes d'arrebossat (dibuix propi)
    rng = np.random.default_rng(seed); im = K.noise_img(512, 512, c, 10, 6); d = ImageDraw.Draw(im)
    for _ in range(n):
        x, y, a, b = rng.uniform(0, 512), rng.uniform(0, 512), rng.uniform(6, 26), rng.uniform(4, 12); k = rng.uniform(.84, 1.1); q = tuple(int(np.clip(v * k + rng.uniform(-8, 8), 0, 255)) for v in c)
        for ox in (-512, 0, 512):
            for oy in (-512, 0, 512): d.polygon([(x + ox + a * np.cos(t) * r, y + oy + b * np.sin(t) * r) for t, r in zip(np.linspace(0, 6.28, 7)[:-1], (1, .8, .95, 1, .85, .9))], fill=q)
    return im


def tex_bars(c):                                  # finestra de fusta fosca amb vidres petits
    im = tex_glass(c); d = ImageDraw.Draw(im)
    for y in (42, 116, 148): d.line([10, y, 118, y], fill=c, width=5)
    return im


class Coberta:
    """Teulada a dues aigües amb el carener paral·lel a la façana `f`, a `r` metres endins."""
    def __init__(self, ring, f, r, eave, rise, ov=.4):
        from shapely.geometry import Polygon
        self.poly = Polygon(ring); self.f, self.r, self.top, self.rate, self.ov = f, r, eave + rise, rise / r, ov
    def d(self, p): return -float(np.dot(np.asarray(p[:2]) - self.f.P, self.f.n))
    def h(self, p): return self.top - self.rate * abs(self.d(p) - self.r)
    def outline(self, w, z0, u0=0.0, u1=None):
        """Contorn de la paret `w` de z0 fins sota la teulada."""
        from shapely.geometry import Polygon
        u1 = w.L if u1 is None else u1; P = lambda u: w.p(u, 0)[:2]; a, b = self.d(P(u0)) - self.r, self.d(P(u1)) - self.r; pts = [(u0, z0), (u1, z0), (u1, self.h(P(u1)))]
        if a * b < -1e-6: k = u0 + (u1 - u0) * a / (a - b); pts.append((k, self.h(P(k))))
        return Polygon(pts + [(u0, self.h(P(u0)))])
    def emit(self, mat="teulada", lift=.05):
        from shapely.geometry import Polygon
        import mapbox_earcut
        o = self.poly.buffer(self.ov, join_style=2); f = self.f; c = lambda u, d: f.P + f.t * u - f.n * d; F = 200
        for a, b in ((-F, self.r), (self.r, F)):
            g = o.intersection(Polygon([c(-F, a), c(F, a), c(F, b), c(-F, b)]))
            for q in getattr(g, "geoms", [g]):
                if q.area < .05: continue
                from shapely.geometry.polygon import orient
                q = orient(q); pts = np.array(q.exterior.coords)[:-1]; tri = mapbox_earcut.triangulate_float64(pts, np.array([len(pts)], np.uint32)).reshape(-1, 3)
                cr = lambda t: np.cross(np.append(pts[t[1]] - pts[t[0]], 0), np.append(pts[t[2]] - pts[t[0]], 0))[2]; tri = [t if cr(t) > 0 else t[::-1] for t in tri]
                P3 = [(x, y, self.h((x, y)) + lift + .12) for x, y in pts]; k = np.hypot(1, self.rate); uv = [(float(np.dot(p - f.P, f.t)) / 3, (self.d(p) if a < 0 else -self.d(p)) * k / 3) for p in pts]
                K.emit(mat, P3, tri, uv); K.emit("facana_motllura", [(x, y, z - .12) for x, y, z in P3], [t[::-1] for t in tri], [(0, 0)] * len(P3))
                for i in range(len(P3)): p, r = np.array(P3[i]), np.array(P3[(i + 1) % len(P3)]); quad("teula_cantell", p - (0, 0, .12), r - (0, 0, .12), r, p)
        g = [c(u, self.r) for u in np.linspace(-F, F, 2)]
        from shapely.geometry import LineString
        l = o.intersection(LineString(g))
        for s in getattr(l, "geoms", [l]):
            if s.length > .1: a, b = s.coords[0], s.coords[-1]; beam((*a, self.top + lift + .14), (*b, self.top + lift + .14), .24, .14, "teula_cantell")


def tile_eave(w, zf, u0=0.0, u1=None, rows=3, m="teula_cantell"):       # ràfec d'imbricacions (filades de teula i rajola)
    u1 = w.L if u1 is None else u1
    for i in range(rows): z1 = zf - .1 * (rows - 1 - i); w.bar(u0, u1, z1 - .1, z1 - (.03 if i % 2 else 0), .1 + .1 * i, m if i % 2 else "pedra_clara")
    for u in np.arange(u0 + .12, u1, .24): w.bar(u - .07, u + .07, zf - .2, zf - .13, .24, m, bottom=True)


def holes(w, outline, mat, ops):
    """Paret amb obertures: [(polígon, fondària, material)], el material del fons estirat a tota l'obertura."""
    w.wall(outline, mat, [(o, d, None) for o, d, _ in ops])
    for o, d, m in ops: w.face(o, m, d=-d, uv01=True)


def jambs(w, u0, u1, z0, z1, a=.2, b=.34, h=.38, d=.03, m="pedra", lintel=.32, sill=0.0):
    """Marc de carreus desiguals als dos costats, llinda d'una peça i ampit opcional."""
    n = max(1, round((z1 - z0) / h)); s = (z1 - z0) / n
    for i in range(n):
        t = a if i % 2 else b; w.bar(u0 - t, u0, z0 + i * s, z0 + (i + 1) * s - .015, d, m); w.bar(u1, u1 + t, z0 + i * s, z0 + (i + 1) * s - .015, d, m)
    if lintel: w.bar(u0 - b, u1 + b, z1, z1 + lintel, d, m)
    if sill: w.bar(u0 - b, u1 + b, z0 - sill, z0, d + .06, m)


def quoins(w, u, side, z0, z1, a=.3, b=.55, h=.42, d=.03, m="pedra"):
    """Carreus de cantonada: `side` = 1 si la cantonada és a l'inici de la paret, -1 si és al final."""
    for i, z in enumerate(np.arange(z0, z1 - .1, h)): t = a if i % 2 else b; w.bar(min(u, u + side * t), max(u, u + side * t), z, min(z + h - .015, z1), d, m)


def round_door(c, r, z0, zs):
    from shapely.geometry import Polygon
    return Polygon([(c - r, z0), (c + r, z0)] + [(c + r * np.cos(a), zs + r * np.sin(a)) for a in np.linspace(0, np.pi, 17)])


def voussoirs(w, c, r0, r1, zs, n=15, d=.05, m="pedra", z0=None, jamb=None):
    """Dovelles d'un arc de mig punt, separades per juntes, i brancals fins a z0."""
    from shapely.geometry import Polygon
    e = np.linspace(0, np.pi, n + 1); g = .012
    for i, (a, b) in enumerate(zip(e, e[1:])): k = [a + g / r1, (a + b) / 2, b - g / r1]; relief(w, Polygon([(c + r0 * np.cos(t), zs + r0 * np.sin(t)) for t in k] + [(c + r1 * np.cos(t), zs + r1 * np.sin(t)) for t in k[::-1]]), 0, d, m)
    if z0 is not None:
        j = jamb or (r1 - r0); h = max(1, round((zs - z0) / .45)); s = (zs - z0) / h
        for i in range(h): t = j if i % 2 else j * .72; w.bar(c - r0 - t, c - r0, z0 + i * s, z0 + (i + 1) * s - .015, d, m); w.bar(c + r0, c + r0 + t, z0 + i * s, z0 + (i + 1) * s - .015, d, m)


def ogee(c, r, z0, zs, h):                        # arc conopial
    from shapely.geometry import Polygon
    t = np.linspace(0, 1, 9); x = r * (1 - t); y = h * (.62 * np.sqrt(np.clip(1 - (1 - t) ** 2, 0, 1)) + .38 * t ** 5)
    return Polygon([(c - r, z0), (c + r, z0)] + [(c + a, zs + b) for a, b in zip(x, y)] + [(c - a, zs + b) for a, b in zip(x[::-1][1:], y[::-1][1:])])


def gothic(w, c, z0, zs, width, twin=True, m="pedra", hood="rect"):
    """Finestra gòtica: llinda amb un o dos arcs conopials, guardapols i mènsules esculpides. Retorna l'obertura."""
    from shapely.geometry import Polygon
    from shapely.ops import unary_union
    r = width / 2; top = zs + (.42 if twin else .5)
    o = unary_union([ogee(c + s * r / 2, r / 2 + .001, z0, zs, .42) for s in (-1, 1)]) if twin else ogee(c, r, z0, zs, .5)
    relief(w, Polygon([(c - r - .22, z0), (c + r + .22, z0), (c + r + .22, top + .2), (c - r - .22, top + .2)]).difference(o.buffer(.001)), 0, .04, m)
    w.bar(c - r - .34, c + r + .34, z0 - .14, z0, .14, m)
    if hood == "rect":
        w.bar(c - r - .36, c + r + .36, top + .2, top + .32, .13, m); [w.bar(c + s * (r + .29) - .07, c + s * (r + .29) + .07, zs - .05, top + .2, .11, m) for s in (-1, 1)]
    else:
        a = np.linspace(0, np.pi, 13); R1, R0 = r + .36, r + .24; relief(w, Polygon([(c + R1 * np.cos(t), zs + .1 + .62 * np.sin(t)) for t in a] + [(c + R0 * np.cos(t), zs + .1 + .5 * np.sin(t)) for t in a[::-1]]), 0, .12, m)
    for s in (-1, 1): w.bar(c + s * (r + .29) - .12, c + s * (r + .29) + .12, zs - .26, zs - .04, .17, m)
    for u in np.linspace(c - r + .12, c + r - .12, 5 if width > .9 else 4): w.bar(u - .035, u + .035, zs + .02, zs + .16, .03, m, d0=-.12)     # arquets lobulats
    return o


def plain(ring, cob, skip, mat, z0):
    """Parets llises de tot el contorn menys les dels índexs `skip`, fins sota la teulada."""
    p = [np.asarray(q, float) for q in ring]
    for i, (a, b) in enumerate(zip(p, p[1:] + p[:1])):
        if i in skip: continue
        w = Wall(a, b); w.face(cob.outline(w, z0) if hasattr(cob, "outline") else R(0, w.L, z0, cob), mat)
