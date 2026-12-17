#!/usr/bin/env python3
"""Segona tanda d'edificis singulars de Calella (low poly, textures dibuixades; les fotos només fan de referència).
Orfeó, Caseta de treure barques, Can Salvador de la Plaça, Torre Macaya, Els Filipinos, Escorxador,
Torre d'aigua del Mercat, Antiga Biblioteca Costa i Fornaguera, Convent de Sant Agustí i Mas Salvador de Capaspre.
Ús: python3 herois2.py --map OUT_DIR --geojson raw/calella_overture.geojson [--only Orfeo,Caseta]
Nodes: Heroi_<Grup>_<n> (els recull blender/heroes/export_heroes.py)."""
import argparse, math, os
import numpy as np, trimesh
from PIL import Image, ImageDraw
from shapely.geometry import Polygon, Point
import landmark_kit as K, edge_info as E

HERE = os.path.dirname(os.path.abspath(__file__)); TEX = os.path.join(HERE, "herois2_tex"); os.makedirs(TEX, exist_ok=True)
PX = 20
WIN = (58, 66, 74); DOOR = (92, 60, 40); SHUT = (70, 110, 80); TILE = (168, 84, 58); FLAT = (150, 140, 128)
STUCCO = (232, 220, 196); CREAM = (226, 210, 178); CREAM_D = (198, 180, 146); STONE = (190, 176, 150)
BRICK = (164, 82, 56); OCHRE = (214, 170, 104); WHITE = (238, 236, 228); GRAN = (176, 174, 168)

# ------------------------------------------------------------------ eines de dibuix
class Canvas:
    def __init__(self, w, h, base=STUCCO, kind="noisy", seed=0):
        self.w, self.h = w, h; W, H = max(8, int(w * PX)), max(8, int(h * PX))
        self.im = {"noisy": lambda: K.noisy(W, H, base, 4, seed), "ashlar": lambda: K.ashlar(W, H, PX, base, seed=seed),
                   "rubble": lambda: K.rubble(W, H, PX, base, seed=seed),
                   "brick": lambda: brick(W, H, base, seed)}[kind]()
        self.d = ImageDraw.Draw(self.im)
    def X(self, m): return m * PX
    def Y(self, m): return self.im.height - m * PX
    def rect(self, x0, y0, x1, y1, c): self.d.rectangle([self.X(x0), self.Y(y1), self.X(x1), self.Y(y0)], fill=c)
    def band(self, y0, y1, c, x0=0, x1=None): self.rect(x0, y0, self.w if x1 is None else x1, y1, c)
    def win(self, cx, y0, y1, w, style="rect", frame=None, fill=WIN, shutters=None, bars=False):
        if frame: self.rect(cx - w / 2 - .15, y0 - .15, cx + w / 2 + .15, y1 + (.15 if style == "rect" else w / 2 + .15), frame)
        if style == "rect": self.rect(cx - w / 2, y0, cx + w / 2, y1, fill)
        elif style in ("arch", "gothic"):
            K.arch_opening(self.d, self.X(cx), self.X(w), self.Y(y0), self.Y(y1 + w / 2), fill,
                           frame=frame, fw=int(.15 * PX) if frame else 4)
            if style == "gothic":   # mainell i traceria simple
                self.d.line([self.X(cx), self.Y(y1 + w / 2), self.X(cx), self.Y(y0)], fill=frame or STONE, width=4)
        if shutters:
            self.rect(cx - w / 2 - w * .45, y0, cx - w / 2, y1, shutters); self.rect(cx + w / 2, y0, cx + w / 2 + w * .45, y1, shutters)
        if bars:
            for k in range(1, 4): x = cx - w / 2 + k * w / 4; self.d.line([self.X(x), self.Y(y1), self.X(x), self.Y(y0)], fill=(30, 30, 30), width=2)
    def balcony(self, cx, y, w, c=(40, 40, 40)):
        self.rect(cx - w / 2, y - .12, cx + w / 2, y, GRAN)
        self.d.rectangle([self.X(cx - w / 2), self.Y(y + .9), self.X(cx + w / 2), self.Y(y)], outline=c, width=3)
        for x in np.arange(cx - w / 2, cx + w / 2, .2): self.d.line([self.X(x), self.Y(y + .9), self.X(x), self.Y(y)], fill=c, width=1)
    def text(self, cx, cy, s, size=1.0, c=(70, 60, 50)):
        self.d.text((self.X(cx), self.Y(cy)), s, font=K.font("DejaVuSans-Bold.ttf", int(size * PX)), fill=c, anchor="mm")
    def save(self, name): self.im.save(os.path.join(TEX, name + ".png")); return self.im

def brick(W, H, base, seed):
    im = K.noisy(W, H, base, 5, seed); d = ImageDraw.Draw(im); bh = max(2, int(.075 * PX))
    for r, y in enumerate(range(H, 0, -bh)):
        d.line([0, y, W, y], fill=(200, 186, 170), width=1)
    return im

def side_tex(name, base, h, bay=4.0, floors=None, kind="noisy", style="rect", shutters=None, frame=None, plinth=None):
    """Tram repetible de paret lateral: una crugia d'ample 'bay' amb una finestra per planta."""
    c = Canvas(bay, h, base, kind, seed=hash(name) % 100)
    if plinth: c.band(0, .9, plinth)
    for y0, y1 in floors or []: c.win(bay / 2, y0, y1, 1.0, style, frame=frame, shutters=shutters)
    return c.save(name)

# ------------------------------------------------------------------ geometria
def quad(a, b, y0, y1, img, off=0.04, u0=0.0, u1=1.0):
    """Quadre texturitzat sobre l'aresta a→b (anell CCW), lleugerament desplaçat cap enfora."""
    t = (b - a) / np.linalg.norm(b - a); n = np.array([t[1], -t[0]]) * off; a, b = a + n, b + n
    V = [K.G(a, y0), K.G(b, y0), K.G(b, y1), K.G(a, y1)]
    m = trimesh.Trimesh(np.array(V, float), np.array([(0, 1, 2), (0, 2, 3)]), process=False)
    m.visual = trimesh.visual.TextureVisuals(uv=np.array([(u0, 0), (u1, 0), (u1, 1), (u0, 1)]), material=K.tex_mat(img)); return m

def gable_face(a, b, y0, eave, peak, img, off=0.04, outline=None):
    """Façana amb silueta (frontó). outline en metres (u, v), u de 0 a L; per defecte triangle a dues aigües."""
    L = float(np.linalg.norm(b - a)); t = (b - a) / L; n = np.array([t[1], -t[0]])
    outline = outline or [(0, 0), (L, 0), (L, eave), (L / 2, peak), (0, eave)]
    ol = [(u, v + y0) for u, v in outline]
    m = K.facade_plane(a + n * off, t, L, ol, img, peak + y0, n)
    m.visual.uv[:, 1] = (m.visual.uv[:, 1] * (peak + y0) - y0) / peak
    return m

def ring(poly):
    pts = [np.array(p, float) for p in poly.exterior.coords][:-1]
    return pts if Polygon(pts).exterior.is_ccw else pts[::-1]

def body(poly, h, side_img=None, color=None, repeat=4.0, roof=FLAT, y0=0.0):
    return [K.walls(ring(poly) + [ring(poly)[0]], y0, h, img=side_img, color=color, repeat=repeat if side_img else None, v_span=h - y0),
            K.cap(poly, h, roof)]

def rect_axes(poly):
    """Rectangle mínim: A-B costat llarg."""
    c = np.array(poly.minimum_rotated_rectangle.exterior.coords)[:4]
    if np.linalg.norm(c[1] - c[0]) < np.linalg.norm(c[2] - c[1]): c = np.roll(c, -1, axis=0)
    return c

def hip_or_gable(poly, eave, ridge, color=TILE, inset=0.0):
    A, B, C, D = rect_axes(poly.buffer(inset, join_style=2) if inset else poly)
    return K.gable_roof(A, B, C, D, eave, ridge, color)

def edge(es, i): e = es[i]; return e["a"], e["b"]

# ------------------------------------------------------------------ edificis
def orfeo(ctx):
    poly, _ = ctx.building_at(2.665589, 41.615922); es = E.edges(ctx, poly); a, b = edge(es, 12)
    L = float(np.linalg.norm(b - a)); H, PK = 13.5, 16.2
    c = Canvas(L, PK, CREAM, "noisy", 3)
    c.band(0, 1.0, GRAN); c.band(4.6, 5.0, CREAM_D); c.band(H - .5, H, CREAM_D)
    for k, cx in enumerate((L * .2, L * .5, L * .8)):                       # tres portes en arc
        c.win(cx, .0, 3.0, 1.9 if k == 1 else 1.5, "arch", frame=CREAM_D, fill=DOOR)
    c.win(L / 2, 6.0, 10.0, 3.2, "arch", frame=CREAM_D); c.balcony(L / 2, 5.6, 4.4)   # finestral central
    for cx in (L * .17, L * .83): c.win(cx, 6.2, 9.0, 1.3, "rect", frame=CREAM_D); c.win(cx, 10.8, 12.4, 1.1, "rect", frame=CREAM_D)
    for cx in (0.35, L - 0.35): c.rect(cx - .35, 1.0, cx + .35, H, CREAM_D)                    # pilastres
    c.text(L / 2, H + 1.0, "ORFEÓ CALELLENC", .6)
    img = c.save("orfeo_facana")
    ol = [(0, 0), (L, 0), (L, H), (L * .78, H), (L * .7, H + 1.6), (L * .5, PK), (L * .3, H + 1.6), (L * .22, H), (0, H)]
    side = side_tex("orfeo_lateral", CREAM, H, 4.0, [(6.5, 9.5)], style="arch", frame=CREAM_D, plinth=GRAN)
    return [*body(poly, H, side, repeat=4.0), gable_face(a, b, 0, H, PK, img, outline=ol),
            hip_or_gable(poly, H, H + 3.2, TILE, inset=-0.6)]

def caseta(ctx):
    poly, _ = ctx.building_at(2.66366, 41.61320); es = E.edges(ctx, poly)
    H, PK = 3.4, 5.6
    def face(name, L, door=True):
        c = Canvas(L, PK, WHITE, "noisy", 5); c.band(0, .5, OCHRE)
        if door: c.win(L / 2, 0, 2.4, 2.6, "arch", frame=OCHRE, fill=(70, 100, 130))
        else: c.win(L / 2, 1.2, 2.4, 1.0, "arch", frame=OCHRE)
        c.text(L / 2, H + .9, "1918", .6, OCHRE); return c.save(name)
    out = body(poly, H, side_tex("caseta_lateral", WHITE, H, 3.0, [(1.2, 2.3)], style="arch", frame=OCHRE, plinth=OCHRE))
    A, B, C, D = rect_axes(poly)                     # carener al llarg del costat llarg; frontons als curts
    out.append(K.gable_roof(A, B, C, D, H, PK, TILE))
    for (p, q), nm, door in (((B, C), "caseta_front", True), ((D, A), "caseta_darrere", False)):
        pq = [p, q] if Polygon([A, B, C, D]).exterior.is_ccw else [q, p]
        out.append(gable_face(pq[0], pq[1], 0, H, PK, face(nm, float(np.linalg.norm(q - p)), door)))
    return out

def can_salvador(ctx):
    poly, _ = ctx.building_at(2.657665, 41.613404); es = E.edges(ctx, poly); H = 11.5
    out = body(poly, H, side_tex("salvador_lateral", STONE, H, 4.0, [(4.6, 6.2), (8.0, 9.4)], kind="ashlar", frame=(160, 146, 120)), roof=TILE)
    for i, nm in ((2, "salvador_facana"), (1, "salvador_facana_plaça")):
        a, b = edge(es, i); L = float(np.linalg.norm(b - a))
        c = Canvas(L, H, STONE, "ashlar", 7 + i)
        c.win(L * .3, 0, 3.0, 2.2, "arch", frame=(150, 136, 110), fill=DOOR)                   # portal adovellat
        for k in range(9): ang = math.pi * (k + .5) / 9; c.d.line([c.X(L * .3 + 1.1 * math.cos(ang)), c.Y(3.0 + 1.1 * math.sin(ang) * 0 + 1.1 * math.sin(ang)),
                                                                     c.X(L * .3 + 1.8 * math.cos(ang)), c.Y(3.0 + 1.8 * math.sin(ang))], fill=(120, 108, 88), width=2)
        for cx in np.linspace(L * .55, L * .9, max(1, int(L / 6))): c.win(cx, 1.4, 2.6, .8, "rect", bars=True)
        for cx in np.linspace(L * .15, L * .85, max(2, int(L / 4.5))):                          # finestres gòtiques
            c.win(cx, 4.8, 6.6, 1.3, "gothic", frame=(150, 136, 110)); c.win(cx, 8.2, 9.4, 1.0, "rect", frame=(150, 136, 110))
        c.band(H - .35, H, (150, 136, 110))
        out.append(quad(a, b, 0, H, c.save(nm)))
    return out

def macaya(ctx):
    poly, _ = ctx.building_at(2.662047, 41.613335); es = E.edges(ctx, poly); H = 11.0
    out = body(poly, H, side_tex("macaya_lateral", (226, 200, 170), H, 4.0, [(1.2, 2.8), (4.6, 6.4), (8.0, 9.6)], frame=BRICK))
    for i, nm in ((1, "macaya_facana"), (2, "macaya_lateral_jardi")):
        a, b = edge(es, i); L = float(np.linalg.norm(b - a))
        c = Canvas(L, H, (226, 200, 170), "noisy", 11 + i); c.band(0, .8, BRICK)
        for y in (3.6, 7.2): c.band(y, y + .3, BRICK)
        n = max(1, int(L / 2.6))
        for k, cx in enumerate(np.linspace(L / (2 * n), L - L / (2 * n), n)):
            if i == 1 and k == n // 2: c.win(cx, 0, 2.8, 1.4, "arch", frame=BRICK, fill=DOOR)
            else: c.win(cx, 1.0, 2.8, 1.0, "arch", frame=BRICK)
            c.win(cx, 4.4, 6.6, 1.0, "arch", frame=BRICK); c.win(cx, 8.0, 9.8, .9, "arch", frame=BRICK)
            if i == 1: c.balcony(cx, 4.2, 1.6)
        for x in np.arange(0, L, .5): c.rect(x, H - .4, x + .25, H, BRICK)                    # merlets de maó
        out.append(quad(a, b, 0, H, c.save(nm)))
    # la torre de la cantonada, amb teulat piramidal de rajola vidriada
    corner = es[2]["a"]; t = (es[2]["b"] - corner) / np.linalg.norm(es[2]["b"] - corner); n = np.array([-t[1], t[0]])
    tw = 3.4; base = Polygon([corner, corner + t * tw, corner + t * tw + n * tw, corner + n * tw])
    ti = side_tex("macaya_torre", (226, 200, 170), 5.0, tw, [(1.2, 3.6)], style="arch", frame=BRICK)
    out += [K.walls(list(base.exterior.coords), H, H + 5.0, img=ti, repeat=tw, v_span=5.0),
            K.pyramid(np.array(base.centroid.coords[0]), tw * .78, 4, H + 5.0, H + 8.0, (60, 110, 96),
                      rot=math.atan2(t[1], t[0]) + math.pi / 4)]
    return out

def filipinos(ctx):
    poly, _ = ctx.building_at(2.661025, 41.61351); es = E.edges(ctx, poly); H = 13.5
    out = body(poly, H, color=(236, 226, 206))
    for i, nm in ((1, "filipinos_clave"), (10, "filipinos_jovara")):
        a, b = edge(es, i); L = float(np.linalg.norm(b - a))
        c = Canvas(L, H, (240, 214, 170), "noisy", 20 + i); c.band(0, 1.0, GRAN)
        for y in (3.4, 6.6, 9.8):                                                               # franges de trencadís
            for x in np.arange(0, L, .3): c.rect(x, y, x + .3, y + .35, [(60, 120, 150), (220, 190, 80), (170, 70, 60)][int(x / .3) % 3])
        c.win(L * .3, 0, 2.8, 1.3, "arch", frame=(200, 160, 110), fill=DOOR); c.win(L * .72, .9, 2.8, 1.2, "rect", bars=True)
        for y0 in (4.2, 7.4, 10.6):
            for cx in (L * .3, L * .72): c.win(cx, y0, y0 + 2.0, 1.0, "arch", frame=(200, 160, 110)); c.balcony(cx, y0, 1.5)
        for x in np.linspace(0, L, 5)[:-1]: c.rect(x + .3, H - .8, x + L / 4 - .3, H, (200, 160, 110))   # coronament ondulat
        out.append(quad(a, b, 0, H, c.save(nm)))
    return out

def escorxador(ctx):
    poly, _ = ctx.building_at(2.64750, 41.60985); es = E.edges(ctx, poly); H, PK = 6.0, 8.2
    A, B, C, D = rect_axes(poly)
    side = side_tex("escorxador_lateral", CREAM, H, 4.2, [(2.2, 4.8)], style="arch", frame=BRICK, plinth=BRICK)
    out = body(poly, H, side, repeat=4.2) + [K.gable_roof(A, B, C, D, H, PK, TILE)]
    for (p, q), nm in (((B, C), "escorxador_front"), ((D, A), "escorxador_darrere")):
        pq = (p, q) if Polygon([A, B, C, D]).exterior.is_ccw else (q, p); L = float(np.linalg.norm(q - p))
        c = Canvas(L, PK, CREAM, "noisy", 30); c.band(0, .8, BRICK)
        c.win(L / 2, 0, 3.4, 2.6, "arch", frame=BRICK, fill=DOOR)
        for cx in (L * .18, L * .82): c.win(cx, 2.0, 4.6, 1.1, "arch", frame=BRICK)
        c.win(L / 2, 5.6, 6.6, .9, "arch", frame=BRICK); c.text(L / 2, 4.6, "ESCORXADOR", .55, BRICK)
        out.append(gable_face(pq[0], pq[1], 0, H, PK, c.save(nm)))
    # torre de l'aigua a l'extrem (dipòsit a dalt, amb finestrons)
    ctr = (C + D) / 2 - (C - B) / np.linalg.norm(C - B) * 3.0; t = (B - A) / np.linalg.norm(B - A); n = np.array([-t[1], t[0]])
    tw = 3.6; tp = Polygon([ctr + (t * s1 + n * s2) * tw / 2 for s1, s2 in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    ti = side_tex("escorxador_torre", CREAM, 16.0, tw, [(9.0, 10.6), (13.4, 14.6)], style="arch", frame=BRICK)
    tank = tp.buffer(.5, join_style=2)
    out += [K.walls(list(tp.exterior.coords), 0, 16.0, img=ti, repeat=tw, v_span=16.0),
            K.walls(list(tank.exterior.coords), 13.0, 16.0, color=BRICK), K.cap(tank, 16.0, CREAM_D), K.cap(tank, 13.0, BRICK, up=False),
            K.pyramid(np.array(tp.centroid.coords[0]), (tw + 1) * .72, 4, 16.0, 18.0, TILE, rot=math.atan2(t[1], t[0]) + math.pi / 4)]
    return out

def torre_mercat(ctx):
    """Torre d'aigua del Mercat (noucentista, obra vista): posició de l'inventari de la Diputació (41.61604, 2.66028).
    Planta rectangular, tres pisos d'arcs lobulats (3 a les cares principals, 1 als laterals), voladís sobre mènsules."""
    poly, _ = ctx.building_at(2.66043219, 41.6162682); A, B, C, D = rect_axes(poly)
    t = (B - A) / np.linalg.norm(B - A); n = (D - A) / np.linalg.norm(D - A)
    ctr = ctx.ll(2.66028, 41.61604); lw, sw, H = 4.4, 3.2, 13.0
    tp = Polygon([ctr + t * a * lw / 2 + n * b * sw / 2 for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    def face(name, w, k):
        c = Canvas(w, H, (176, 92, 64), "brick", 70 + k)
        c.win(w / 2, 0, 2.2, 1.0, "arch", frame=(206, 190, 160), fill=DOOR) if k == 3 else None
        xs = [w * (q + .5) / k for q in range(k)] if k > 1 else [w / 2]
        for y0 in (4.0, 7.2, 10.4):
            for cx in xs:
                c.win(cx, y0, y0 + 1.8, min(.9, w / k * .6), "arch", frame=(206, 190, 160))
                c.d.ellipse([c.X(cx - .18), c.Y(y0 + 2.45), c.X(cx + .18), c.Y(y0 + 2.1)], fill=(206, 190, 160))  # lòbul
        for y in (3.6, 6.8, 10.0): c.band(y, y + .18, (206, 190, 160))
        for cx in (.2, w - .2):                                                               # mènsules esgraonades
            for q in range(3): c.rect(cx - .15 - q * .08, H - 1.2 + q * .35, cx + .15 + q * .08, H - .85 + q * .35, (150, 76, 52))
        return c.save(name)
    out = []
    ring_ = ring(tp)
    for e in range(4):
        a_, b_ = ring_[e], ring_[(e + 1) % 4]; L = float(np.linalg.norm(b_ - a_))
        k = 3 if L > 4 else 1
        out.append(quad(a_, b_, 0, H, face(f"mercat_torre_{e}", L, 3 if k == 3 and e == 0 else k), off=0.0))
    cor = tp.buffer(.45, join_style=2)
    out += [K.walls(list(cor.exterior.coords), H, H + .6, color=(206, 190, 160)), K.cap(cor, H + .6, (150, 140, 128)),
            K.cap(cor, H, (206, 190, 160), up=False)]
    return out, tp

def biblioteca(ctx):
    poly, _ = ctx.building_at(2.66225, 41.61771); es = E.edges(ctx, poly); H = 7.2; a, b = edge(es, 1); L = float(np.linalg.norm(b - a))
    out = body(poly, H, side_tex("biblio_lateral", CREAM, H, 4.0, [(1.4, 3.2), (4.4, 6.0)], frame=CREAM_D, plinth=GRAN), roof=TILE)
    c = Canvas(L, H + 2.2, CREAM, "noisy", 40); c.band(0, .8, GRAN); c.band(H - .5, H, CREAM_D)
    for cx in np.linspace(L * .08, L * .92, 7): c.rect(cx - .3, .8, cx + .3, H - .5, CREAM_D)   # pilastres noucentistes
    c.win(L / 2, 0, 3.2, 2.0, "arch", frame=CREAM_D, fill=DOOR)
    for cx in np.linspace(L * .15, L * .85, 6):
        if abs(cx - L / 2) > 2: c.win(cx, 1.4, 3.4, 1.2, "arch", frame=CREAM_D)
        c.win(cx, 4.4, 6.0, 1.1, "rect", frame=CREAM_D)
    c.text(L / 2, H + .8, "BIBLIOTECA POPULAR", .5)
    ol = [(0, 0), (L, 0), (L, H), (L * .68, H), (L * .68, H + 1.6), (L / 2, H + 2.2), (L * .32, H + 1.6), (L * .32, H), (0, H)]
    out.append(gable_face(a, b, 0, H, H + 2.2, c.save("biblio_facana"), outline=ol))
    return out

def sant_agusti(ctx):
    poly, _ = ctx.building_at(2.66657, 41.62036); es = E.edges(ctx, poly); a, b = edge(es, 1); L = float(np.linalg.norm(b - a))
    H, PK = 12.0, 17.0; t = (b - a) / L; n = np.array([t[1], -t[0]]); wch = min(13.0, L * .45)
    # convent (bloc baix a tota la planta) + nau de l'església al llarg de la façana principal
    out = body(poly, 9.0, side_tex("agusti_lateral", STUCCO, 9.0, 3.6, [(1.4, 3.0), (5.0, 7.0)], shutters=SHUT, plinth=GRAN), roof=TILE)
    depth = es[2]["L"] * .9
    nave = Polygon([a, a + t * wch, a + t * wch - n * depth, a - n * depth])
    out += [K.walls(list(nave.exterior.coords), 0, H, color=STUCCO),
            K.gable_roof(*(lambda q: (q[1], q[2], q[3], q[0]))([a, a + t * wch, a + t * wch - n * depth, a - n * depth]), H, H + 3.5, TILE)]
    c = Canvas(wch, PK, STUCCO, "noisy", 50); c.band(0, 1.0, STONE)
    c.win(wch / 2, 0, 4.0, 2.4, "arch", frame=STONE, fill=DOOR); c.d.ellipse([c.X(wch / 2 - 1.2), c.Y(9.6), c.X(wch / 2 + 1.2), c.Y(7.2)], fill=WIN, outline=STONE, width=8)
    for cx in (wch * .15, wch * .85): c.win(cx, 5.0, 8.0, .9, "arch", frame=STONE)
    c.rect(wch / 2 - .1, H + 2.3, wch / 2 + .1, H + 4.0, STONE); c.rect(wch / 2 - .6, H + 3.3, wch / 2 + .6, H + 3.5, STONE)   # creu
    out.append(gable_face(a, a + t * wch, 0, H, PK - 1.2, c.save("agusti_facana"),
                          outline=[(0, 0), (wch, 0), (wch, H), (wch / 2, PK - 1.2), (0, H)]))
    # campanar d'espadanya
    bp = a + t * (wch + .2); out.append(quad(bp, bp + t * 3.0, 9.0, H + 2.5, side_tex("agusti_espadanya", STUCCO, H + 2.5 - 9.0, 3.0, [(2.0, 3.6)], style="arch", frame=STONE)))
    return out

def mas_salvador(ctx):
    """Mas Salvador de Capaspre (s. XVI, amb torre de defensa medieval). Posició: inventari de patrimoni de la Diputació (41.62544, 2.64378)."""
    poly, _ = ctx.building_at(2.64378, 41.62544)
    A, B, C, D = rect_axes(poly); H, PK = 8.5, 11.5
    side = side_tex("mas_lateral", STONE, H, 3.5, [(1.4, 2.6), (5.0, 6.4)], kind="rubble", frame=(214, 204, 184))
    out = body(poly, H, side, repeat=3.5)
    out.append(K.gable_roof(A, B, C, D, H, PK, TILE))               # carener al llarg; frontons als costats curts
    fa, fb = (B, C) if Polygon([A, B, C, D]).exterior.is_ccw else (C, B)
    Lf = float(np.linalg.norm(fb - fa)); c = Canvas(Lf, PK, STONE, "rubble", 60)
    c.win(Lf / 2, 0, 2.6, 2.2, "arch", frame=(214, 204, 184), fill=DOOR)
    c.win(Lf / 2, 4.6, 6.4, 1.6, "gothic", frame=(214, 204, 184))                           # finestral gòtic (s. XVI)
    for cx in (Lf * .2, Lf * .8): c.win(cx, 1.4, 2.4, .8, "rect", frame=(214, 204, 184)); c.win(cx, 5.0, 6.4, 1.0, "rect", frame=(214, 204, 184))
    c.d.ellipse([c.X(Lf / 2 - .8), c.Y(9.8), c.X(Lf / 2 + .8), c.Y(8.6)], fill=(230, 224, 210))                    # rellotge de sol
    out.append(gable_face(fa, fb, 0, H, PK, c.save("mas_facana")))
    # torre de defensa a la cantonada del darrere (D), una mica més alta que el carener
    t = (B - A) / np.linalg.norm(B - A); n = (A - D) / np.linalg.norm(A - D); tw = 5.0
    tp = Polygon([D, D + t * tw, D + t * tw + n * tw, D + n * tw])
    ti = side_tex("mas_torre", STONE, 13.5, tw, [(2.0, 2.8), (6.5, 7.5), (10.5, 11.8)], kind="rubble", frame=(214, 204, 184))
    out += [K.walls(list(tp.exterior.coords), 0, 13.5, img=ti, repeat=tw, v_span=13.5), K.cap(tp, 13.5, (120, 108, 90))]
    for k in range(4):                                                                       # merlets
        a_, b_ = np.array(tp.exterior.coords[k]), np.array(tp.exterior.coords[k + 1])
        for s_ in (0.15, 0.55):
            m0 = a_ + (b_ - a_) * s_; m1 = a_ + (b_ - a_) * (s_ + .25); ins = (np.array(tp.centroid.coords[0]) - m0); ins = ins / np.linalg.norm(ins) * .5
            mp = Polygon([m0, m1, m1 + ins, m0 + ins]).buffer(0)
            if mp.area > .05: out += [K.walls(list(mp.exterior.coords), 13.5, 14.3, color=STONE), K.cap(mp, 14.3, STONE)]
    return out, poly

GAME_ORIGIN = (41.61375, 2.65833)   # origen del joc (calella_level.json)

def game_to_ll(x, z):
    R = 6371000.0; olat, olon = GAME_ORIGIN
    return olat - math.degrees(z / R), olon + math.degrees(x / (R * math.cos(math.radians(olat))))

def policia(ctx):
    """Policia Local (Av. del Parc, davant l'entrada de la fàbrica): bloc modern de plafons blancs,
    franja fosca de finestres, planta baixa vidrada i torre de formigó a la cantonada."""
    poly, _ = ctx.building_at(2.660634, 41.617518); es = E.edges(ctx, poly); H = 10.0
    PANEL = (232, 228, 218); CONC = (196, 188, 172); GLASS = (70, 92, 110)
    def panels(name, L, front):
        c = Canvas(L, H, PANEL, "noisy", 90 if front else 91)
        for y in np.arange(1.6, H, 1.6): c.d.line([0, c.Y(y), c.im.width, c.Y(y)], fill=(205, 200, 190), width=2)
        for x in np.arange(0, L, 2.4): c.d.line([c.X(x), 0, c.X(x), c.im.height], fill=(205, 200, 190), width=2)
        c.band(6.6, 7.8, (40, 42, 46)); c.band(6.4, 6.6, (90, 90, 92))                  # franja de finestres
        if front:
            c.band(0, 3.6, GLASS); c.band(3.6, 4.0, (180, 176, 166))
            for x in np.arange(1.0, L, 2.0): c.rect(x, 0, x + .08, 3.6, (40, 46, 52))
            c.text(L * .4, 1.9, "POLICIA LOCAL", .55, (230, 236, 244))
        return c.save(name)
    out = [K.cap(poly, H, (170, 166, 158))]
    ring_ = ring(poly)
    for i in range(len(ring_)):
        a_, b_ = ring_[i], ring_[(i + 1) % len(ring_)]; L = float(np.linalg.norm(b_ - a_))
        if L < .2: continue
        out.append(quad(a_, b_, 0, H, panels(f"policia_{i}", L, i == 5) if L > 3 else panels("policia_curt", 3.0, False), off=0.0))
    # torre de formigó a la cantonada entre la façana (aresta 5) i la de la fàbrica (aresta 0)
    corner = es[0]["a"]; t = (es[0]["b"] - corner) / np.linalg.norm(es[0]["b"] - corner); n = (es[5]["a"] - corner) / np.linalg.norm(es[5]["a"] - corner)
    tp = Polygon([corner - t * 1.5 - n * .5, corner + t * 3.0 - n * .5, corner + t * 3.0 + n * 4.0, corner - t * 1.5 + n * 4.0])
    ct = Canvas(4.5, 13.0, CONC, "noisy", 92)
    for y in (4.3, 8.6): ct.band(y, y + .06, (160, 152, 138))
    out += [K.walls(list(tp.exterior.coords), 0, 13.0, img=ct.save("policia_torre"), repeat=4.5, v_span=13.0), K.cap(tp, 13.0, CONC)]
    return out, poly

ENTRADA_GAME = (189.0, -443.0)   # davant les escales de l'entrada, mirant la Policia Local

def fabrica_entrada(ctx):
    """Entrada de la fàbrica davant la Policia Local: porxo blau, escales i torre blanca (simplificat)."""
    fab, _ = ctx.building_at(2.66095, 41.618061)
    la, lo = game_to_ll(*ENTRADA_GAME); P = Point(ctx.ll(lo, la))
    from shapely.ops import nearest_points
    w = np.array(nearest_points(fab.exterior, P)[0].coords[0]); nrm = np.array(P.coords[0]) - w; nrm /= np.linalg.norm(nrm)
    t = np.array([-nrm[1], nrm[0]]); BLUE = (40, 178, 222); WHITE_ = (240, 238, 232); DARK = (40, 40, 44)
    box = lambda c0, ux, uy, sx, sy: Polygon([c0 + ux * a * sx / 2 + uy * b * sy / 2 for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    out = []
    # porxo: dos pilars blaus a fora, llinda blava i coberta amb ràfec fosc
    c0 = w + nrm * 2.2
    for s_ in (-2.6, 2.6):
        pl = box(c0 + nrm * 1.8 + t * s_, t, nrm, .7, .7); out += [K.walls(list(pl.exterior.coords), .6, 4.4, color=BLUE)]
    roof = box(c0, t, nrm, 6.6, 4.4)
    out += [K.walls(list(roof.exterior.coords), 4.4, 5.4, color=BLUE), K.cap(roof, 5.4, DARK), K.cap(roof, 4.4, WHITE_, up=False)]
    # escales (tres graons) davant el porxo
    for k in range(3):
        st = box(w + nrm * (4.8 + k * .5) , t, nrm, 9.0 + k, 4.6 + k * 1.0 if k == 0 else 1.0)
        st = box(w + nrm * (2.3 + 2.4 + k * .5), t, nrm, 9.0, 4.8 - k * 1.0)
        out += [K.walls(list(st.exterior.coords), 0, .6 - k * .2, color=(186, 182, 172)), K.cap(st, .6 - k * .2, (200, 196, 186))]
    # torre blanca al costat, amb finestres
    tw = box(w + nrm * 1.6 - t * 6.0, t, nrm, 4.6, 3.6)
    out += [K.walls(list(tw.exterior.coords), 0, 18.0, img=side_tex("fabrica_torre", WHITE_, 18.0, 4.6, [(3.0, 5.4), (7.0, 9.4), (11.0, 13.4), (14.6, 16.8)]),
                    repeat=4.6, v_span=18.0), K.cap(tw, 18.0, (200, 198, 192))]
    return out, roof

BUILD = {"Orfeo": orfeo, "Caseta": caseta, "CanSalvador": can_salvador, "Macaya": macaya, "Filipinos": filipinos,
         "Escorxador": escorxador, "TorreMercat": torre_mercat, "Biblioteca": biblioteca, "SantAgusti": sant_agusti, "MasSalvador": mas_salvador,
         "Policia": policia, "FabricaEntrada": fabrica_entrada}
SITE = {"Orfeo": (2.665589, 41.615922), "Caseta": (2.66366, 41.61320), "CanSalvador": (2.657665, 41.613404), "Macaya": (2.662047, 41.613335),
        "Filipinos": (2.661025, 41.61351), "Escorxador": (2.64750, 41.60985), "Biblioteca": (2.66225, 41.61771),
        "SantAgusti": (2.66657, 41.62036), "MasSalvador": (2.639987, 41.625771)}

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--map", required=True); ap.add_argument("--geojson", required=True); ap.add_argument("--only")
    a = ap.parse_args(); ctx = K.MapCtx(a.map, a.geojson)
    for name, fn in BUILD.items():
        if a.only and name not in a.only.split(","): continue
        res = fn(ctx)
        meshes, poly = (res if isinstance(res, tuple) else (res, None))
        if poly is None: poly, _ = ctx.building_at(*SITE[name])
        if name != "FabricaEntrada": ctx.remove_inside(poly)
        for j, m in enumerate(meshes): ctx.add(poly.centroid.coords[0], f"Heroi_{name}_{j}", m)
        print(f"{name:12s} {len(meshes):2d} peces, planta {poly.area:.0f} m²")
    print("Desat:", ctx.save())

if __name__ == "__main__":
    main()
