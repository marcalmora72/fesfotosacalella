#!/usr/bin/env python3
"""
Les Torretes (torres de telegrafia òptica del Capaspre, mitjan s. XIX) tal com són avui: dues ruïnes estabilitzades.
  Torreta0, la civil (al nord-oest): 10,2 m, parets atalussades, cornisa clara i dues finestres; esfondrada pel sud.
  Torreta1, la militar (al sud-est): només en queden dretes dues parets, amb ampit de maó, sobre un sòcol molt atalussat.

Fonts (vegeu README.md):
  * alçades sobre el terreny i quines parets són dretes: LiDAR 1 m de l'ICGC 2021-2023 i ortofoto de l'ICGC 2025;
  * aspecte: fitxa 96152 de patrimonicultural.diba.cat i fotos de l'usuari (només com a referència visual: les
    textures es dibuixen aquí i no contenen píxels de cap fotografia; obertures mesurades a ull, ±0,4 m).
PROVISIONAL: cares interiors, gruix dels murs, reblert interior i el perfil exacte de les vores trencades.
La planta (calella_heroes.json) no canvia, i l'alçada és relativa al terreny del joc, com la resta de herois.

Ús (es pot tornar a executar):  python blender/heroes/torretes.py
  i després  node blender/heroes/optimize_heroes.mjs  i  npm run build:tutorial
"""
import json, os, re
import mapbox_earcut, numpy as np, trimesh
from PIL import Image, ImageDraw
from shapely.geometry import Polygon, box as sbox
from shapely.geometry.polygon import orient
import llobet_guri as K
from llobet_guri import V, beam, ground, quad, unit

SINK = .4                                                      # com reseat_heroes.py
PX = 64                                                        # píxels per metre de les cares
rnd = np.random.default_rng(1848)

# Cantonades S, E, N, O de la planta (EPSG:25831): costats 0 = SE, 1 = NE, 2 = NO, 3 = SO, sempre d'esquerra a dreta
CIVIL = [V(470150.6, 4606299.0), V(470156.5, 4606302.1), V(470153.5, 4606307.9), V(470147.5, 4606304.8)]
MILITAR = [V(470165.5, 4606281.2), V(470172.3, 4606285.0), V(470169.1, 4606290.7), V(470162.3, 4606286.9)]

MAO, MAO_D, MORTER = (146, 88, 66), (118, 70, 54), (172, 152, 122)


# ------------------------------------------------------------------ textures dibuixades
def smooth(w, h, cell, wrap=False):
    """Soroll suau entre 0 i 1, amb taques d'uns `cell` píxels."""
    nx, ny = max(2, round(w / cell)), max(2, round(h / cell)); a = rnd.random((ny, nx)).astype(np.float32)
    if wrap: a = np.pad(a, 3, mode="wrap"); b = (3, 3, 3 + nx, 3 + ny)
    else: a = rnd.random((ny + 6, nx + 6)).astype(np.float32); b = (3, 3, 3 + nx, 3 + ny)
    return np.clip(np.asarray(Image.fromarray(a, "F").resize((w, h), Image.BICUBIC, box=b)), 0, 1)


def rubble(w, h, stone=17, wrap=False):
    """Maçoneria irregular: pedres (cel·les de Voronoi aixafades) amb junta de morter, ombra a sota i llum a dalt."""
    nx, ny = max(3, round(w / (stone * 1.25))), max(3, round(h / (stone * .85))); cx, cy = w / nx, h / ny
    jx, jy = rnd.uniform(0, 1, (ny, nx)), rnd.uniform(.05, .95, (ny, nx)); tone = rnd.normal(0, 17, (ny, nx)); warm = rnd.normal(0, 7, (ny, nx))
    Y, X = np.mgrid[0:h, 0:w].astype(np.float32); X += 5 * (smooth(w, h, 20, wrap) - .5); Y += 5 * (smooth(w, h, 20, wrap) - .5)
    I, J = np.floor(X / cx).astype(int), np.floor(Y / cy).astype(int)
    d1 = np.full((h, w), 1e9); d2 = d1.copy(); T = np.zeros((h, w)); W = T.copy(); DY = T.copy()
    for a in range(-2, 3):
        for b in range(-2, 3):
            i, j = I + a, J + b; ii, jj = i % nx, j % ny
            dy = Y - (j + jy[jj, ii]) * cy; d = np.hypot((X - (i + jx[jj, ii]) * cx) * .8, dy * 1.2); near = d < d1
            d2 = np.where(near, d1, np.minimum(d2, d)); d1 = np.where(near, d, d1)
            T = np.where(near, tone[jj, ii], T); W = np.where(near, warm[jj, ii], W); DY = np.where(near, dy, DY)
    joint = np.clip((d2 - d1) / 2.6, 0, 1)[..., None]
    st = np.stack([199 + T + W, 182 + T, 150 + T - W * 1.4], -1) - .5 * DY[..., None] + 44 * (smooth(w, h, 7, wrap)[..., None] - .5)
    mo = np.array((142, 122, 94)) + 30 * (smooth(w, h, 12, wrap)[..., None] - .5)
    return st * joint + mo * (1 - joint)


def bricks(d, x0, y0, x1, y1, vertical=False):
    """Filades de maó de 5 cm amb la junta clara."""
    d.rectangle([x0, y0, x1, y1], fill=MORTER); s, k = 4, 0
    y = y0
    while y < y1:
        x = x0 - (k % 2) * 9
        while x < x1:
            c = MAO if rnd.random() < .6 else MAO_D; v = int(rnd.integers(-14, 14))
            if x + 16 > x0: d.rectangle([max(x, x0), y, min(x + 16, x1), min(y + s - 2, y1)], fill=tuple(int(q + v) for q in c))
            x += 18
        y += s; k += 1


def face_tex(L, H, render, frames=(), tint=(150, 134, 108), side=0):
    """Cara d'una torre: maçoneria amb els trams d'arrebossat que en queden i els marcs de maó de les finestres."""
    w, h = round(L * PX), round(H * PX); a = rubble(w, h)
    n = .6 * smooth(w, h, 105) + .28 * smooth(w, h, 38) + .12 * smooth(w, h, 9); z = np.linspace(H, 0, h)[:, None]
    cut = np.quantile(n[(z[:, 0] > 3)], 1 - render) + np.clip((3.4 - z) * .07, 0, .3)           # a baix gairebé no en queda
    m = np.clip((n - cut) * 42, 0, 1)[..., None]; edge = np.clip(1 - np.abs(n - cut + .012) * 60, 0, 1)[..., None]
    streak = smooth(w, h, 1e9)[:1] * 0 + np.asarray(Image.fromarray(rnd.random((1, w // 9)).astype(np.float32), "F").resize((w, 1), Image.BICUBIC))
    plaster = np.array(tint) + 34 * (smooth(w, h, 46)[..., None] - .5) + 22 * (smooth(w, h, 5)[..., None] - .5) - 20 * (streak[..., None] - .5)
    a = a * (1 - .38 * edge * (1 - m)); a = a * (1 - m) + plaster * m
    im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)); d = ImageDraw.Draw(im)
    for u0, u1, z0, z1, q in frames:
        f = lambda u, zz: (round(u * PX), round((H - zz) * PX))
        for k in range(round((z1 - z0) / .24)):                                                    # brancals dentats
            e = q + (.13 if k % 2 else 0); za = z0 + k * .24
            for x0, x1 in ((u0 - e, u0), (u1, u1 + e)): bricks(d, *f(x0, min(za + .24, z1)), *f(x1, za))
        bricks(d, *f(u0 - q - .1, z1 + q * .9), *f(u1 + q + .1, z1)); bricks(d, *f(u0 - q, z0), *f(u1 + q, z0 - .16))
    return im


def brick_tex():
    im = Image.new("RGB", (144, 144), MORTER); bricks(ImageDraw.Draw(im), 0, 0, 144, 144); return im


# ------------------------------------------------------------------ geometria: quatre murs amb talús sobre una planta
class Tower:
    def __init__(self, corners, profile, inner):
        """profile = [(alçada, reculada)] de la cara de fora; inner = distància de la cara de dins a la base."""
        self.c, self.prof, self.inner = corners, profile, inner; self.z0 = min(ground(p) for p in corners)
        self.mid = sum(corners) / 4

    def ring(self, i):
        """Les quatre cantonades de la planta reculades `i` metres."""
        out = []
        for k in range(4):
            a, b = unit(self.c[k] - self.c[k - 1]), unit(self.c[(k + 1) % 4] - self.c[k])
            out.append(self.c[k] + i * (b - a) / abs(K.cross2(a, b)))
        return out

    def length(self, s): return float(np.linalg.norm(self.c[(s + 1) % 4] - self.c[s]))
    def inset(self, z): return float(np.interp(z, *zip(*self.prof)))

    def at(self, s, u, z, out=True, d=0.0):
        r = self.ring((self.inset(z) if out else self.inner) - d); t = u / self.length(s)
        q = r[s] * (1 - t) + r[(s + 1) % 4] * t; return (*q, z + self.z0)

    def panel(self, s, poly, mat, H, out):
        L = self.length(s); cuts = [-2] + [z for z, _ in self.prof[1:-1]] + [30]; r = K.MATS[mat][1]
        for za, zb in zip(cuts, cuts[1:]) if out else ((-2, 30),):
            part = poly.intersection(sbox(-1, za, L + 1, zb))
            for g in getattr(part, "geoms", [part]):
                if g.geom_type != "Polygon" or g.area < 1e-4: continue
                g = orient(g); rings = [np.array(q.coords)[:-1] for q in (g.exterior, *g.interiors)]
                pts = np.vstack(rings); ends = np.cumsum([len(q) for q in rings]).astype(np.uint32)
                tri = mapbox_earcut.triangulate_float64(pts, ends).reshape(-1, 3)
                tri = [t if (K.cross2(pts[t[1]] - pts[t[0]], pts[t[2]] - pts[t[0]]) > 0) == out else t[::-1] for t in tri]
                K.emit(mat, [self.at(s, u, z, out) for u, z in pts], tri, [(u / r, z / r) if r else (u / L, z / H) for u, z in pts])

    def wall(self, s, outline, face, H, holes=(), broken="pedra"):
        """Mur trencat: cara de fora, cara de dins i el gruix a totes les vores i obertures (es veu el cel a través)."""
        body = Polygon(outline).buffer(0)
        for u0, u1, z0, z1, _ in holes: body = body.difference(sbox(u0, z0, u1, z1))
        self.panel(s, body, face, H, True); self.panel(s, body, "pedra", H, False)
        for g in getattr(body, "geoms", [body]):
            g = orient(g)
            for k, ring in enumerate((g.exterior, *g.interiors)):
                q = list(ring.coords)
                for a, b in zip(q, q[1:]):
                    if max(a[1], b[1]) <= -.39: continue
                    m = broken
                    for u0, u1, z0, z1, mm in holes:
                        if k and u0 - .01 <= min(a[0], b[0]) and max(a[0], b[0]) <= u1 + .01 and z0 - .01 <= min(a[1], b[1]) and max(a[1], b[1]) <= z1 + .01: m = mm
                    quad(m, self.at(s, *b), self.at(s, *a), self.at(s, *a, False), self.at(s, *b, False))

    def band(self, s, u0, u1, z0, z1, d, mat):
        """Motllura correguda a la cara de fora."""
        p = lambda u, z, e: self.at(s, u, z, True, e); L = self.length(s)
        a = lambda e: u0 if u0 > .01 else 0; b = u1 if u1 < L - .01 else L
        quad(mat, p(a(d), z0, d), p(b, z0, d), p(b, z1, d), p(a(d), z1, d)); quad(mat, p(a(d), z1, d), p(b, z1, d), p(b, z1, -.02), p(a(d), z1, -.02))
        quad(mat, p(a(d), z0, -.02), p(b, z0, -.02), p(b, z0, d), p(a(d), z0, d))
        quad(mat, p(a(d), z0, -.02), p(a(d), z0, d), p(a(d), z1, d), p(a(d), z1, -.02)); quad(mat, p(b, z0, d), p(b, z0, -.02), p(b, z1, -.02), p(b, z1, d))

    def stones(self, s, top, n, size=(.22, .5)):
        """Pedres soltes i desiguals damunt d'un mur trencat; `top(u)` és l'alçada de la vora."""
        L = self.length(s)
        for _ in range(n):
            u = rnd.uniform(.15, L - .15); f = rnd.uniform(.1, .9); z = top(u)
            c = np.array(self.at(s, u, z)) * (1 - f) + np.array(self.at(s, u, z, False)) * f; rock(c, rnd.uniform(*size))

    def fill(self, z):
        """Reblert de terra i runa de l'interior."""
        r = self.ring(self.inner - .05); K.flat(r, self.z0 + z, "runa")


def rock(c, size):
    t = rnd.uniform(0, np.pi); R = np.array([[np.cos(t), -np.sin(t), 0], [np.sin(t), np.cos(t), 0], [0, 0, 1]])
    q = np.array([(x, y, z) for z in (-.6, .5) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))], float)
    q[4:, :2] *= .72; q = (q * (size * .62, size * .42, size * .42) * rnd.uniform(.8, 1.2, (8, 3))) @ R.T + c
    for f in ((0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)): quad("pedra", *(tuple(q[i]) for i in f))


def rough(pts, step=.45, amp=.13):
    """Trenca una vora en ressalts de pedra; els punts donats es conserven."""
    out = [pts[0]]
    for a, b in zip(pts, pts[1:]):
        a, b = np.array(a), np.array(b); L = np.linalg.norm(b - a); n = max(1, int(L / step))
        for k in range(1, n): out.append(tuple(a + (b - a) * (k + rnd.uniform(-.25, .25)) / n + rnd.uniform(-amp, amp, 2)))
        out.append(tuple(b))
    return out


def outline(L, edge):
    """Contorn del mur: base soterrada i la vora de dalt, d'esquerra a dreta."""
    return [(0, -SINK), (L, -SINK)] + [(min(max(u, 0), L), z) for u, z in reversed(edge)]


def top_of(edge):
    e = sorted(edge); return lambda u: float(np.interp(u, [p[0] for p in e], [p[1] for p in e]))


def civil():
    t = Tower(CIVIL, [(-SINK, 0), (.55, .1), (3.1, .32), (10.2, .55)], 1.15); L = [t.length(s) for s in range(4)]; H = 10.2
    slot = lambda u, z: (u - .11, u + .11, z, z + .42, "pedra")
    fin = lambda z0, z1: (L[1] / 2 - .36, L[1] / 2 + .36, z0, z1, "mao")
    loops = lambda l, *f: [slot(l * k, 2.3) for k in f]
    K.MATS.update({"cara_se": (face_tex(L[0], H, .16, tint=(196, 178, 142)), 0), "cara_no": (face_tex(L[2], H, .6, tint=(176, 150, 108)), 0),
                   "cara_ne": (face_tex(L[1], H, .42, [fin(4.3, 5.5)[:4] + (.2,), fin(7.3, 8.4)[:4] + (.2,)]), 0)})
    for k in ("cara_se", "cara_no", "cara_ne"): K.buf[k] = ([], [], [])
    se = rough([(0, 1.9), (.35, 2.7), (.9, 3.3), (1.35, 5.0), (2.0, 6.4), (2.3, 8.0), (2.75, 9.0), (2.8, 9.78)])
    t.wall(0, outline(L[0], se + [(L[0], 9.78)]), "cara_se", H, loops(L[0], .42, .62, .8))
    t.wall(1, outline(L[1], [(0, 9.78), (L[1], 9.78)]), "cara_ne", H, [fin(4.3, 5.5), fin(7.3, 8.4)] + loops(L[1], .25, .75))
    no = rough([(L[2] - .55, 9.6), (L[2] - .3, 8.6), (L[2] - .1, 7.2), (L[2] - .2, 5.4), (L[2], 3.6)])
    t.wall(2, outline(L[2], [(0, 9.78), (L[2] - .7, 9.78)] + no), "cara_no", H, loops(L[2], .3, .5, .7))
    so = rough([(0, 3.6), (.45, 2.9), (1.1, 2.1), (2.2, 1.75), (4.2, 1.6), (5.6, 1.75), (L[3], 1.9)], amp=.1)
    t.wall(3, outline(L[3], so), "pedra", H); t.stones(3, top_of(so), 22); t.fill(1.3)
    # cordó de maó, filada baixa i cornisa motllurada (només on el mur arriba a dalt)
    for s, u0, u1 in ((0, .95, L[0]), (1, 0, L[1]), (2, 0, L[2] - .1)): t.band(s, u0, u1, 3.1, 3.24, .06, "mao")
    for s in (0, 1, 2): t.band(s, 0, L[s], .55, .63, .03, "mao")
    for s, u0, u1 in ((0, 2.85, L[0]), (1, 0, L[1]), (2, 0, L[2] - .75)):
        for z0, z1, d in ((9.42, 9.54, .07), (9.66, 9.8, .16), (9.8, 9.98, .28)): t.band(s, u0, u1, z0, z1, d, "cornisa")
        t.band(s, u0, u1, 9.54, 9.66, .02, "mao")
    for s, a, b in ((0, 3.0, L[0]), (1, 0, L[1]), (2, 0, L[2] - .9)):                       # coronament menjat pel temps
        for u in np.arange(a + .3, b - .2, .5):
            c = (np.array(t.at(s, u, 9.96)) + np.array(t.at(s, u, 9.96, False))) / 2; rock(c, rnd.uniform(.4, .62))
        t.wall(s, [(a, 9.7), (b, 9.7), (b, 9.98), (a, 9.98)], "cornisa", H, broken="cornisa")
    q = lambda s, u, z=6.75: np.array(t.at(s, u, z, False)); p0, p1, p2 = q(0, 2.9), q(2, L[2] - 1.0), q(1, L[1] / 2)
    for a, b in ((p0, p1), (p0, p2), (p1, p2)): beam(a, b, .16, .2, "acer")
    return t


def militar():
    t = Tower(MILITAR, [(-SINK, 0), (1.7, .5), (3.7, .72), (8.7, .84)], 1.5); L = [t.length(s) for s in range(4)]; H = 8.7
    c = L[1] / 2; slot = lambda u, z, h=.4: (u - .12, u + .12, z, z + h, "mao"); fin = (c - .62, c + .5, 4.45, 6.05, "mao")
    low, up = [L[1] * k for k in (.24, .41, .58, .75)], (c - 1.55, c + 1.5)
    K.MATS.update({"cara_ne": (face_tex(L[1], H, .7, [fin[:4] + (.28,)], (134, 122, 102)), 0), "cara_no": (face_tex(L[2], H, .74, tint=(142, 128, 104)), 0)})
    for k in ("cara_ne", "cara_no"): K.buf[k] = ([], [], [])
    ne = rough([(0, 2.0), (.3, 3.0), (.4, 4.3), (.55, 5.6), (.6, 6.8), (.95, 7.2)]) + [(1.0, 7.75), (1.45, 7.8), (1.5, 8.3), (1.75, 8.35), (1.8, 8.62), (3.1, 8.6), (4.3, 8.42), (4.35, 8.12), (4.75, 8.1), (4.8, 7.9), (L[1], 7.88)]
    t.wall(1, outline(L[1], ne), "cara_ne", H, [fin] + [slot(u, 2.75) for u in low] + [slot(u, 5.1, .36) for u in up] + [(2.8, 2.92, 7.85, 8.25, "mao")], "pedra")
    no = [(0, 8.25), (.45, 8.25), (.5, 8.0), (4.9, 7.95), (5.4, 7.9)] + rough([(5.5, 7.6), (6.1, 7.2), (6.6, 6.6), (L[2] - .75, 5.4), (L[2] - .6, 3.8), (L[2] - .25, 2.8), (L[2], 2.2)])
    t.wall(2, outline(L[2], no), "cara_no", H, [slot(L[2] * k, z) for z in (2.75, 4.95) for k in (.24, .4, .56, .72)], "pedra")
    so = rough([(0, 2.2), (.8, 1.75), (2.4, 1.6), (4.2, 1.75), (5.4, 1.65), (L[3], 1.9)], amp=.1); se = rough([(0, 1.9), (1.0, 1.95), (2.6, 1.6), (4.8, 1.55), (6.6, 1.75), (L[0], 2.0)], amp=.1)
    t.wall(3, outline(L[3], so), "pedra", H); t.wall(0, outline(L[0], se), "pedra", H); t.stones(3, top_of(so), 22); t.stones(0, top_of(se), 26); t.fill(1.25)
    for s, u0, u1, v1 in ((1, .62, 1.08, L[1]), (2, 0, 0, L[2] - .75)):
        for z0, z1, d in ((3.7, 3.82, .07), (3.82, 3.94, .12)): t.band(s, u0 if s == 1 else 0, v1, z0, z1, d, "mao")
        e = L[1] if s == 1 else 5.5
        for z0, z1, d in ((7.1, 7.2, .06), (7.2, 7.32, .14)): t.band(s, u1, e, z0, z1, d, "mao")
    q = lambda s, u, z=6.45: np.array(t.at(s, u, z, False)); n = q(1, L[1]); a, b = q(1, .9), q(2, L[2] - 1.5)
    for x, y in ((a, n), (n, b), (a, b)): beam(x, y, .2, .24, "acer")
    return t


def main():
    np.seterr(all="ignore"); sc = trimesh.load(K.GLB); own = re.compile(r"^Hero_Torreta\d_")
    for node in [n for n in sc.graph.nodes_geometry if own.match(n)]: sc.graph.transforms.remove_node(node)
    for g in [g for g in sc.geometry if own.match(g)]: sc.geometry.pop(g)
    big = Image.fromarray(np.clip(rubble(384, 384, 21, True), 0, 255).astype(np.uint8)); brick = brick_tex()
    for name, build in (("Torreta0", civil), ("Torreta1", militar)):
        K.MATS.clear(); K.buf.clear()
        K.MATS.update({"pedra": (big, 4.8), "mao": (brick, 2.25), "cornisa": ((206, 196, 174), 0), "acer": ((66, 60, 56), 0), "runa": ((176, 152, 116), 0)})
        K.buf.update({k: ([], [], []) for k in K.MATS}); t = build(); n = K.add_meshes(sc, name, srgb=True)
        print(f"{name}: {n} triangles, terreny a {t.z0:.2f} m")
    sc.export(K.GLB); print(f"GLB {os.path.getsize(K.GLB) // 1024} KB")


if __name__ == "__main__":
    main()
