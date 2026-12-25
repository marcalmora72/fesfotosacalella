#!/usr/bin/env python3
"""
Cementiri Vell de Calella (1899) amb la forma real: portal d'arc amb la creu i els dos xiprers, eix fins a la capella,
blocs de nínxols d'una planta, murs blancs i l'entrada de mar. Al joc hi havia cases de dos pisos amb balcons.

Fonts (vegeu README.md):
  * planta: Catastro INSPIRE, 2573801DG7027S (parts 1 a 11), EPSG:25831;
  * alçades sobre el terra: LiDAR 1 m de l'ICGC 2021-2023 (nínxols 3,3-4,0 m, front de mar 2,5 m, capella fins a 8-9 m);
  * eix, xiprers i cobertes: ortofoto de l'ICGC;
  * portal, entrada de mar i murs: fotos de l'usuari (només com a referència visual; cap textura conté píxels de fotos).
  * capella del Sant Crist (1899): fitxa 08035-234 dels Mapes de Patrimoni Cultural i les seves fotos (només com a referència).
PROVISIONAL: laterals i darrere de la capella, el seu interior (no es veu), tombes, seients i jardí, i el mur del fons del corredor
de mar. Les làpides són genèriques i sense noms.

El terreny del joc fa pendent i el de veritat és pla: tot es dibuixa amb el terra a z = 0 i al final s'hi suma el relleu.

Ús (es pot tornar a executar):  python blender/heroes/cementiri.py
"""
import json, math, os, re
import mapbox_earcut, numpy as np, trimesh
from PIL import Image, ImageDraw, ImageFont
from shapely.geometry import LineString, Point, Polygon
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
from orfeo import tube
import llobet_guri as K
from llobet_guri import R, V, Wall, beam, prism, quad, unit

NAME = "Heroi_Cementiri"
P_ = lambda *r: [V(472000 + a, 4607000 + b) for a, b in r]
SEA = P_((481.77, 98.17), (478.38, 96.7), (481.1, 91.0), (466.25, 84.29), (437.7, 71.26), (399.4, 53.78), (377.74, 43.89), (368.48, 64.42), (365.61, 70.8), (368.79, 72.23), (375.48, 57.33), (379.23, 49.0), (379.95, 49.33),
         (380.17, 48.78), (408.09, 61.5), (444.37, 78.07), (472.5, 90.82), (475.83, 92.36), (476.38, 93.02), (465.21, 117.11), (471.45, 120.01))
EAST = P_((486.87, 100.39), (475.59, 127.26), (478.82, 128.59), (490.07, 101.78))
WEST = P_((361.35, 81.01), (363.64, 82.02), (365.87, 77.03), (382.14, 71.08), (407.95, 83.12), (410.03, 78.64), (375.02, 62.3), (373.76, 64.99), (381.83, 68.76), (370.13, 73.16), (363.81, 75.54))
BEND = P_((411.33, 84.82), (449.17, 101.65), (454.85, 117.37), (459.71, 115.37), (453.91, 99.07), (453.19, 97.83), (451.3, 96.8), (413.68, 80.05))
NORTH = P_((446.51, 131.31), (430.54, 137.08), (410.37, 128.96), (385.05, 118.89), (377.21, 115.49), (365.07, 109.93), (358.37, 91.91), (355.63, 92.95), (358.14, 99.75), (362.71, 112.15), (380.73, 120.38),
           (423.83, 137.67), (430.16, 140.18), (447.52, 133.91))
BLOCKS = [P_((379.41, 59.31), (411.82, 74.13), (414.2, 68.94), (381.62, 54.38)), P_((416.39, 75.87), (468.21, 99.27), (470.37, 94.5), (418.54, 71.1)), P_((406.56, 97.0), (443.08, 112.95), (445.12, 108.27), (408.6, 92.32))]
CHAPEL = P_((451.04, 121.22), (460.99, 125.65), (458.41, 131.41), (448.44, 127.0)); SACRISTY = P_((448.44, 127.0), (453.59, 129.31), (451.36, 133.77), (446.51, 131.31))
HOUSE = P_((457.1, 130.86), (453.96, 136.87), (457.57, 138.89), (463.39, 128.27), (466.73, 122.15), (464.46, 120.91), (461.7, 125.97), (460.99, 125.65), (458.41, 131.41))
GATE_W = P_((355.63, 92.95), (361.35, 81.01)); GATE_S = P_((481.77, 98.17), (486.87, 100.39)); BACK = P_((466.73, 122.15), (475.59, 127.26)); GAP = P_((363.81, 75.54), (365.61, 70.8))
OUTER = [LineString(SEA[:9]), LineString([EAST[0], EAST[3], EAST[2]]), LineString([WEST[0], WEST[-1]]), LineString(NORTH[7:])]
B = -.9                                                                  # fonament sota el terra
AXIS0 = (GATE_W[0] + GATE_W[1]) / 2; AXIS1 = (CHAPEL[0] + CHAPEL[3]) / 2; A = unit(AXIS1 - AXIS0); S = K.right(A); LEN = float(np.linalg.norm(AXIS1 - AXIS0))
at = lambda u, v=0.0: AXIS0 + A * u + S * v                              # metres per l'eix i a la dreta de l'eix

WHITE, STONE = (240, 238, 232), (164, 148, 124)


def tex_niches():      # 3,2 m × l'alçada: 4 × 4 làpides sense noms, amb flors
    im = Image.new("RGB", (512, 512), (214, 208, 196)); d = ImageDraw.Draw(im); r = K.rnd; tones = [(236, 234, 228), (206, 204, 200), (108, 106, 106), (190, 184, 174), (228, 218, 202), (240, 238, 234)]
    fl = [(206, 60, 74), (232, 196, 70), (222, 130, 168), (240, 238, 230), (150, 90, 170)]
    for i in range(4):
        for j in range(4):
            x, y = i * 128, j * 128; d.rectangle([x + 7, y + 9, x + 121, y + 119], fill=(96, 90, 84)); t = tones[int(r.integers(0, 6))]; d.rectangle([x + 13, y + 15, x + 115, y + 113], fill=t)
            k = tuple(max(0, c - 46) if sum(t) > 300 else c + 60 for c in t); d.line([x + 64, y + 26, x + 64, y + 52], fill=k, width=4); d.line([x + 54, y + 34, x + 74, y + 34], fill=k, width=4)
            for q in (64, 74): d.line([x + 40, y + q, x + 88, y + q], fill=k, width=2)
            for side in (30, 98):
                if r.random() < .72:
                    c = fl[int(r.integers(0, 5))]; d.line([x + side, y + 96, x + side, y + 112], fill=(70, 110, 60), width=5)
                    for _ in range(6): a, b = r.integers(-10, 11, 2); d.ellipse([x + side + a - 5, y + 88 + b - 5, x + side + a + 5, y + 88 + b + 5], fill=c)
    return im


def tex_cypress():
    im = K.noise_img(128, 256, (46, 66, 42), 9, 6); d = ImageDraw.Draw(im, "RGBA")
    for _ in range(420): x, y = K.rnd.integers(0, 128), K.rnd.integers(0, 256); d.line([x, y, x + int(K.rnd.integers(-3, 4)), y - 14], fill=(86, 108, 66, 90) if K.rnd.random() < .5 else (18, 30, 18, 110), width=3)
    return im


def tex_straw():       # fulles seques que pengen
    im = K.noise_img(128, 128, (142, 118, 86), 8, 5); d = ImageDraw.Draw(im, "RGBA")
    for _ in range(300): x, y = K.rnd.integers(0, 128), K.rnd.integers(0, 128); d.line([x, y, x + int(K.rnd.integers(-3, 4)), y + 26], fill=(192, 168, 128, 110) if K.rnd.random() < .5 else (78, 60, 42, 120), width=2)
    return im


def font(s): return ImageFont.truetype(next(p for p in ("/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf", "C:/Windows/Fonts/timesbd.ttf") if os.path.exists(p)), s)


def tex_sign():
    im = Image.new("RGB", (512, 128), (74, 48, 38)); d = ImageDraw.Draw(im); d.rectangle([8, 8, 503, 119], outline=(206, 190, 160), width=3); d.text((256, 64), "CEMENTIRI VELL", font=font(46), fill=(230, 218, 192), anchor="mm"); return im


def tex_hours():
    im = Image.new("RGB", (256, 170), (74, 48, 38)); d = ImageDraw.Draw(im); d.text((128, 22), "HORARI", font=font(20), fill=(230, 218, 192), anchor="mm")
    for y in range(48, 150, 14): d.line([40, y, 216, y], fill=(190, 174, 146), width=3)
    return im


def tex_arch():        # dovelles amb la inscripció, desplegada d'esquerra a dreta
    im = K.noise_img(1024, 96, STONE, 6, 6); d = ImageDraw.Draw(im); f = font(50); w = (66, 54, 42)
    for a, b, t in ((40, 430, "CEMENTIRI"), (600, 984, "MUNICIPAL")):
        for i, c in enumerate(t): d.text((a + (b - a) * (i + .5) / len(t), 50), c, font=f, fill=w, anchor="mm")
    d.line([0, 5, 1024, 5], fill=(120, 106, 86), width=5); return im


def tex_date():
    im = Image.new("RGB", (128, 72), (176, 160, 134)); d = ImageDraw.Draw(im); d.rectangle([3, 3, 124, 68], outline=(112, 98, 78), width=4); d.text((64, 36), "1899", font=font(38), fill=(70, 58, 44), anchor="mm"); return im


MATS = {
    "blanc": (K.noise_img(256, 256, WHITE, 3, 5), 5.0), "blanc_relleu": ((246, 244, 238), 0), "pedra": (K.noise_img(256, 256, STONE, 6, 7), 2.0), "ninxols": (tex_niches(), 1.0), "formigo": ((176, 168, 154), 0), "teulada": (K.tex_tile(), 3.0),
    "facana_motllura": ((236, 233, 226), 0),                              # el nom que fa servir K.gable per al ràfec
    "arc": (tex_arch(), None), "data": (tex_date(), None), "retol": (tex_sign(), None), "horari": (tex_hours(), None), "xiprer": (tex_cypress(), 1.0), "tronc": ((104, 86, 68), 0), "palma": ((86, 112, 58), 0), "palla": (tex_straw(), 1.0), "terracota": ((178, 92, 58), 0), "pedra_vermella": (K.noise_img(256, 256, (164, 132, 112), 7, 7), 1.6), "porta_vella": ((84, 48, 40), 0), "bardissa": ((74, 102, 54), 0),
    "cami": (K.noise_img(256, 256, (196, 180, 152), 5, 8), 4.0), "llosa": ((214, 208, 194), 0), "ferro": ((40, 42, 46), 0), "vidre_porta": ((52, 44, 40), 0), "fanal": ((238, 232, 214), 0), "marbre": ((222, 220, 214), 0), "sot": ((112, 88, 66), 0),
}


# ------------------------------------------------------------------ nínxols i murs
def cuts(a, b, step=6.0):
    n = max(1, round(float(np.linalg.norm(b - a)) / step)); return [a + (b - a) * i / n for i in range(n + 1)]


def side(a, b, h, niches):
    """Una cara (l'exterior queda a la dreta de a→b): paret blanca o quatre fileres de nínxols."""
    l = float(np.linalg.norm(b - a)); s = 0.0
    for p, q in zip(cuts(a, b), cuts(a, b)[1:]):
        w = Wall(p, q); e = s + w.L
        if not niches: quad("blanc", w.p(0, B), w.p(w.L, B), w.p(w.L, h), w.p(0, h))
        else:
            n = max(1, round(l / .8)) * .8 / l / 3.2; quad("ninxols", w.p(0, .22), w.p(w.L, .22), w.p(w.L, h - .16), w.p(0, h - .16), uv=[(s * n, 0), (e * n, 0), (e * n, 1), (s * n, 1)])
            w.bar(0, w.L, B, .22, .16, "formigo", ends=False, bottom=False); quad("formigo", w.p(0, h - .16), w.p(w.L, h - .16), w.p(w.L, h), w.p(0, h))
        s = e


def cap(poly, h, t=.16, mat="teulada"):
    """Coberta plana de rajola amb el cantell de formigó; partida perquè segueixi el terreny com les parets."""
    ring = [V(*p) for p in orient(poly).segmentize(6.0).exterior.coords[:-1]]; pts = np.array(ring)
    tri = mapbox_earcut.triangulate_float64(pts, np.array([len(pts)], np.uint32)).reshape(-1, 3); r = MATS[mat][1] or 1
    for up, z, m in ((True, h + t, mat), (False, h, "formigo")):
        f = [q if (K.cross2(pts[q[1]] - pts[q[0]], pts[q[2]] - pts[q[0]]) > 0) == up else q[::-1] for q in tri]; K.emit(m, [(x, y, z) for x, y in pts], f, [(x / r, y / r) for x, y in pts])
    for a, b in zip(ring, ring[1:] + ring[:1]): quad("formigo", (*a, h), (*b, h), (*b, h + t), (*a, h + t))


def outer(a, b): return any(o.distance(Point(*((a + b) / 2))) < .4 for o in OUTER)


def strip(ring, h, white_ends=5.6):
    poly = orient(Polygon(ring)); pts = [V(*p) for p in poly.exterior.coords[:-1]]; keep = []
    for a, b in zip(pts, pts[1:] + pts[:1]):
        o = outer(a, b); niches = not o and np.linalg.norm(b - a) > white_ends; side(a, b, h, niches)
        if niches: n = K.right(unit(b - a)) * .4; keep.append(Polygon([a, b, b + n, a + n]))
    cap(unary_union([poly, *keep]).buffer(.01, join_style=2), h)


def block(ring, eave, ridge, ov=.4):
    """Bloc aïllat de nínxols, amb teulada baixa a dues aigües."""
    r = [V(*p) for p in orient(Polygon(ring)).exterior.coords[:-1]]
    if np.linalg.norm(r[1] - r[0]) < np.linalg.norm(r[2] - r[1]): r = r[1:] + r[:1]
    a, b, c, d = r; side(a, b, eave, True); side(c, d, eave, True); n = K.right(unit(b - a)) * ov; m0, m1 = (a + d) / 2, (b + c) / 2
    for p, q, m in ((b, c, m1), (d, a, m0)): w = Wall(p, q); w.face([(0, B), (w.L, B), (w.L, eave), (w.L / 2, ridge - .05), (0, eave)], "blanc")
    x, y, k, k2 = cuts(a, b), cuts(d, c), cuts(m0, m1), len(cuts(a, b)) - 1
    for i in range(k2):
        for p, q, s, mm in ((x[i], x[i + 1], n, (k[i], k[i + 1])), (y[i + 1], y[i], -n, (k[i + 1], k[i]))):
            quad("teulada", (*(p + s), eave - .02), (*(q + s), eave - .02), (*mm[1], ridge), (*mm[0], ridge)); quad("formigo", (*(q + s), eave - .12), (*(p + s), eave - .12), (*p, eave - .12), (*q, eave - .12)); quad("formigo", (*(p + s), eave - .12), (*(q + s), eave - .12), (*(q + s), eave - .02), (*(p + s), eave - .02))


def wall2(a, b, h, t=.35):
    """Mur blanc exempt; l'exterior a la dreta de a→b."""
    n = -K.right(unit(b - a)) * t
    for p, q in zip(cuts(a, b), cuts(a, b)[1:]): prism([p, q, q + n, p + n], B, h, "blanc")
    return Polygon([a, b, b + n, a + n])


# ------------------------------------------------------------------ portal de 1899
def portal():
    a, b = GATE_W; w = Wall(a, b); c = w.L / 2; D = .75; back = Wall(w.p(w.L, 0, -D)[:2], w.p(0, 0, -D)[:2]); X = lambda u: c + u
    H, SP, RISE = 1.3, 3.35, .98; t = np.linspace(0, math.pi, 21); arc = lambda k, z=0: [(X((H + k) * math.cos(x)), SP + (RISE + k * 1.0) * math.sin(x)) for x in t]
    prof = [(3.68, 3.45), (3.68, 3.95), (2.2, 4.62), (1.72, 4.62)]; scroll = [(3.68 + .16 * math.sin(x), 3.45 - .4 * x / math.pi) for x in np.linspace(0, math.pi, 6)] + [(3.9 + 1.25 * k, 3.05 - .45 * math.sin(k * math.pi * .9)) for k in np.linspace(0, 1, 6)][1:]
    half = [(u, z) for u, z in [(w.L / 2, 3.0), (5.15, 3.0)] + scroll[::-1] + prof]
    top = [(X(u), z) for u, z in half] + [p for p in arc(.45)[2:-2]] + [(X(-u), z) for u, z in half[::-1]]
    hole = Polygon([(X(H), B)] + arc(0) + [(X(-H), B)]); shape = Polygon([(0, B), (w.L, B)] + top).buffer(0).difference(hole)
    nic = lambda s: unary_union([R(X(s * 2.72) - .4, X(s * 2.72) + .4, 1.35, 2.75), Point(X(s * 2.72), 2.75).buffer(.4, quad_segs=6)])
    for g in getattr(shape, "geoms", [shape]): w.wall(g, "blanc", [(o, .3, "blanc") for o in (nic(-1), nic(1)) if g.contains(o)]); back.face(Polygon([(w.L - u, z) for u, z in g.exterior.coords]), "blanc")
    ring = np.array(orient(shape if shape.geom_type == "Polygon" else max(shape.geoms, key=lambda g: g.area)).exterior.coords)
    for p, q in zip(ring, ring[1:]): quad("blanc_relleu", w.p(*p), w.p(*p, -D), w.p(*q, -D), w.p(*q))
    for s in (-1, 1):                                                                            # pilastres, sòcol, cornises i ràfec inclinat
        lo, hi = sorted((X(s * 3.68), X(s * 1.8))); w.bar(lo, hi, B, .62, .1, "blanc_relleu"); lo, hi = sorted((X(s * 3.55), X(s * 3.27))); w.bar(lo, hi, 1.1, 3.4, .07, "blanc_relleu"); w.bar(lo - .05, hi + .05, 3.4, 3.52, .12, "blanc_relleu")
        lo, hi = sorted((X(s * 3.8), X(s * 1.8))); w.bar(lo, hi, 3.72, 3.84, .12, "blanc_relleu"); w.bar(lo, hi, 3.84, 3.95, .2, "blanc_relleu")
        p, q = (X(s * 3.8), 3.97), (X(s * 2.15), 4.7); (p, q) = (p, q) if s < 0 else (q, p); K.slanted(w, *p, *q, .16, .16, "blanc_relleu")
        for u0, u1 in ((H, H + .28),): lo, hi = sorted((X(s * u0), X(s * u1))); w.bar(lo, hi, B, SP, .16, "pedra", bottom=False); quad("pedra", w.p(X(s * H), B, .16 if s < 0 else -D), w.p(X(s * H), B, -D if s < 0 else .16), w.p(X(s * H), SP, -D if s < 0 else .16), w.p(X(s * H), SP, .16 if s < 0 else -D)); lo, hi = sorted((X(s * (H + .3)), X(s * (H + .5)))); w.bar(lo, hi, B, SP - .2, .06, "pedra", bottom=False)
    i0, i1 = arc(0), arc(.45); m = len(t) - 1                                                    # arquivolta amb la inscripció
    for i in range(m):
        u0, u1 = 1 - i / m, 1 - (i + 1) / m; quad("arc", w.p(*i0[i], .16), w.p(*i1[i], .16), w.p(*i1[i + 1], .16), w.p(*i0[i + 1], .16), uv=[(u0, 0), (u0, 1), (u1, 1), (u1, 0)])
        quad("pedra", w.p(*i0[i + 1], -D), w.p(*i0[i], -D), w.p(*i0[i], .16), w.p(*i0[i + 1], .16)); quad("blanc_relleu", w.p(*i1[i], .16), w.p(*i1[i], -D), w.p(*i1[i + 1], -D), w.p(*i1[i + 1], .16))
    w.bar(X(-.5), X(.5), 4.72, 4.86, .3, "pedra", d0=-D); w.bar(X(-.26), X(.26), 4.36, 4.72, .24, "pedra"); w.face(R(X(-.2), X(.2), 4.4, 4.64), "data", d=.25, uv01=True)
    for k, z0, z1 in ((.58, 4.86, 5.0), (.42, 5.0, 5.12), (.28, 5.12, 5.24), (.16, 5.24, 5.32)): o = V(*w.p(c, 0, -.2)[:2]); prism([o + w.t * x + w.n * y for x, y in ((-k, -k * .6), (-k, k * .6), (k, k * .6), (k, -k * .6))], z0, z1, "pedra")
    beam(w.p(c, 5.3, -.2), w.p(c, 6.5, -.2), .15, .15, "pedra"); beam(w.p(X(-.36), 6.1, -.2), w.p(X(.36), 6.1, -.2), .15, .15, "pedra")
    w.face(R(X(4.05), X(5.45), 2.05, 2.4), "retol", d=.03, uv01=True); w.face(R(X(4.35), X(5.15), 1.4, 1.9), "horari", d=.03, uv01=True)
    for s in (-1, 1):
        u = X(s * 2.95); w.bar(u - .85, u + .85, .36, .5, .55, "pedra", d0=.12); [w.bar(u + k - .1, u + k + .1, B, .36, .48, "blanc_relleu", d0=.15) for k in (-.6, .6)]         # bancs
        cypress(V(*w.p(X(s * 1.95), 0, .62)[:2]), 9.6 + .7 * s, .8, 1.15); leaf(V(*w.p(X(s * H), 0, -.4)[:2]), -w.n, 1.25, 2.9)
    return [Polygon([w.p(u, 0, d)[:2] for u, d in ((x, 0), (y, 0), (y, -D), (x, -D))]) for x, y in ((0, X(-H)), (X(H), w.L))]


def leaf(p, d, l, h):
    """Full de porta de ferro, obert contra el pas."""
    w = Wall(p, p + unit(d) * l)
    for i in range(10): u = l * i / 9; beam(w.p(u, .1), w.p(u, h - .5 * u / l), .03, .03, "ferro")
    for z in (.12, .95, h - .65): beam(w.p(0, z), w.p(l, z), .05, .06, "ferro")
    for d_, s in ((.012, 1), (-.012, -1)): k = w if s > 0 else Wall(p + unit(d) * l, p); k.face(R(0, l, .1, .95), "ferro", d=.012)


def sea_gate():
    a, b = GATE_S; w = Wall(a, b); u0, u1 = .5, 3.3; solids = []
    for x, y in ((0, u0), (u1, w.L)): p, q = (V(*w.p(k, 0)[:2]) for k in (x, y)); solids.append(wall2(p, q, 3.0))
    w.face(R(3.6, 4.9, 1.55, 2.3), "horari", d=.03, uv01=True); w.face(R(3.6, 4.9, 2.36, 2.68), "retol", d=.03, uv01=True)
    for u in (u0, u1): leaf(V(*w.p(u, 0, -.36)[:2]), -w.n, 1.4, 3.3)
    return solids


# ------------------------------------------------------------------ capella, jardí i eix
def chapel():
    """Capella del Sant Crist: façana amb pilastres, rosetó, campanar de pedra d'un ull i porxo de volta obert per tres costats."""
    P0, P1, Q1, Q0 = CHAPEL; ea, ri = 6.8, 8.85; K.gable(P0, P1, Q0, Q1, ea, ri, .25, "teulada")
    f, r, s0 = Wall(Q0, P0), Wall(P1, Q1), Wall(P0, P1); L = f.L; c = L / 2; T = .35
    s0.wall(R(0, s0.L, B, ea), "blanc", [(unary_union([R(u - .35, u + .35, 3.6, 4.9), Point(u, 4.9).buffer(.35, quad_segs=5)]), .2, "vidre_porta") for u in (3.4, 7.4)]); w = Wall(Q1, Q0); w.face(R(0, w.L, B, ea), "blanc")
    r.face(Polygon([(0, B), (r.L, B), (r.L, ea), (r.L / 2, ri - .06), (0, ea)]), "blanc")
    top = [(L, 7.1), (L - .72, 7.1), (c + .62, 8.6), (c + .62, 9.1), (c - .62, 9.1), (c - .62, 8.6), (.72, 7.1), (0, 7.1)]; shape = Polygon([(0, B), (L, B), *top])
    door, stone = K.seg_arch(c - .95, c + .95, B, 3.1, .34), K.seg_arch(c - 1.2, c + 1.2, B, 3.38, .38); rose = Point(c, 6.2).buffer(.48, quad_segs=7); ring = Point(c, 6.2).buffer(.7, quad_segs=7)
    f.wall(shape, "blanc", [(door, .5, "vidre_porta"), (rose, .3, "vidre_porta")]); f.wall(stone.difference(door).buffer(0), "pedra", d=.04); f.face(ring, "blanc_relleu", [rose], d=.07)
    for g, d in ((ring, .07), (rose, .07)):
        q = np.array(orient(g).exterior.coords); q = q if g is ring else q[::-1]
        for x, y in zip(q, q[1:]): quad("blanc_relleu", f.p(*x, d), f.p(*x), f.p(*y), f.p(*y, d))
    back = Wall(f.p(L, 0, -T)[:2], f.p(0, 0, -T)[:2]); back.face(Polygon([(L - u, z) for u, z in [(0, ea - .4), (L, ea - .4), *top]]), "blanc")
    for x, y in zip([(L, B), *top], [*top, (0, B)]): quad("blanc_relleu", f.p(*x), f.p(*x, -T), f.p(*y, -T), f.p(*y))
    for lo, hi, e in ((0, .42, (-.12, .72)), (L - .42, L, (L - .72, L + .12))):                    # pilastres, cornisa i boles de terra cuita
        f.bar(lo, hi, B, 6.8, .08, "blanc_relleu"); f.bar(*e, 6.8, 6.93, .1, "blanc_relleu", d0=-T); f.bar(*e, 6.93, 7.12, .2, "blanc_relleu", d0=-T - .05)
        o = V(*f.p((lo + hi) / 2, 0, -.12)[:2]); tube(o, [(.17, 7.12), (.17, 7.2), (.08, 7.24), (.08, 7.32)] + [(max(.01, .19 * math.sin(x)), 7.48 - .19 * math.cos(x)) for x in np.linspace(.4, math.pi, 7)], "terracota", 10)
    for (u0, z0), (u1, z1) in (((.72, 7.12), (c - .62, 8.62)), ((c + .62, 8.62), (L - .72, 7.12))): K.slanted(f, u0, z0, u1, z1, .2, .2, "blanc_relleu"); K.slanted(f, u0, z0 - .2, u1, z1 - .2, .14, .1, "blanc_relleu")
    f.bar(c - .62, c + .62, 8.78, 8.92, .1, "blanc_relleu"); f.bar(c - .7, c + .7, 8.92, 9.12, .18, "blanc_relleu", d0=-T - .05)
    belfry(f, c); porch(f, c)
    for s, h in ((-1, 7.0), (1, 6.3)): cypress(V(*f.p(c + s * 2.45, 0, .85)[:2]), h, .56, .15)     # els dos xiprers de la façana
    for ring, h in ((SACRISTY, 4.1), (HOUSE, 3.6)):
        q = [V(*p) for p in orient(Polygon(ring)).exterior.coords[:-1]]; west = ring is SACRISTY
        for a, b in zip(q, q[1:] + q[:1]):
            if west and np.allclose(a, SACRISTY[3]) and np.allclose(b, SACRISTY[0]): sacristy_front(Wall(a, b), h)
            else: side(a, b, h, False)
        cap(Polygon(ring).buffer(-.05 if west else .2, join_style=2), h)


def belfry(f, c):
    """Campanar de paret, de pedra vermellosa, amb la campana i la creu de ferro."""
    H, W, D, z0, sp = .32, .56, .22, 9.1, 10.12; cd = -.17; g = Wall(f.p(c - W, 0, cd + D)[:2], f.p(c + W, 0, cd + D)[:2]); k = Wall(f.p(c + W, 0, cd - D)[:2], f.p(c - W, 0, cd - D)[:2])
    hole = unary_union([R(W - H, W + H, z0 - .01, sp), Point(W, sp).buffer(H, quad_segs=6)]); body = Polygon([(0, z0), (2 * W, z0), (2 * W, 10.62), (W, 10.95), (0, 10.62)])
    g.wall(body, "pedra_vermella", [(hole.intersection(body), 2 * D, None)]); k.face(body, "pedra_vermella", [hole])
    for u in (0, 2 * W): q = [g.p(u, z0), g.p(u, z0, -2 * D), g.p(u, 10.62, -2 * D), g.p(u, 10.62)]; quad("pedra_vermella", *(q[::-1] if u == 0 else q))
    for s in (-1, 1):                                                                            # dues lloses inclinades
        a, b = W + s * (W + .16), W; za, zb = 10.6, 11.08; quad_ = lambda *p: quad("pedra_vermella", *(p if s < 0 else p[::-1])); d0, d1 = -2 * D - .1, .1
        quad_(g.p(a, za, d1), g.p(b, zb, d1), g.p(b, zb, d0), g.p(a, za, d0)); quad_(g.p(a, za - .14, d0), g.p(b, zb - .14, d0), g.p(b, zb - .14, d1), g.p(a, za - .14, d1))
        quad_(g.p(a, za - .14, d1), g.p(b, zb - .14, d1), g.p(b, zb, d1), g.p(a, za, d1)); quad_(g.p(a, za, d0), g.p(b, zb, d0), g.p(b, zb - .14, d0), g.p(a, za - .14, d0)); quad_(g.p(a, za - .14, d0), g.p(a, za - .14, d1), g.p(a, za, d1), g.p(a, za, d0))
    o = V(*g.p(W, 0, -D)[:2]); tube(o, [(.21, 9.52), (.17, 9.6), (.12, 9.82), (.09, 9.95), (.01, 10.0)], "ferro", 10); beam(g.p(W - H, 10.05, -D), g.p(W + H, 10.05, -D), .09, .11, "ferro")
    beam(g.p(W, 11.02, -D), g.p(W, 12.0, -D), .05, .05, "ferro"); beam(g.p(W - .27, 11.72, -D), g.p(W + .27, 11.72, -D), .05, .05, "ferro")


def porch(f, c):
    """Porxo: arcs carpanells sobre columnes cilíndriques i volta blanca, obert per davant i pels costats."""
    W, D, SP, T, cu = 1.75, 2.1, 2.62, .36, 1.5; basket = lambda h, rise, n=16: [(h * math.cos(x), SP + rise * math.sin(x) ** .85) for x in np.linspace(0, math.pi, n + 1)]
    ext = [(W * k, 3.28 + .68 * (1 - k * k)) for k in np.linspace(1, -1, 13)]; inn = basket(1.27, .82); m = lambda pts: [(c + u, z) for u, z in pts]
    shape = Polygon(m([(W, SP), *ext, (-W, SP), *inn[::-1]])).buffer(0); f.face(shape, "blanc", d=D); back = Wall(f.p(c + W, 0, D - T)[:2], f.p(c - W, 0, D - T)[:2]); back.face(Polygon([(W - u + c, z) for u, z in shape.exterior.coords]), "blanc")
    for k0, k1, d in ((1.0, 1.1, .05), (1.1, 1.2, .1)):                                             # arquivolta de dos graons
        lo, hi = ([(u * k, SP + (z - SP) * (1 + (k - 1) * 1.5)) for u, z in inn] for k in (k0, k1))
        for i in range(len(inn) - 1):
            a, b, p, q = (*m([lo[i], lo[i + 1]]), *m([hi[i], hi[i + 1]])); quad("blanc_relleu", f.p(*a, D + d), f.p(*p, D + d), f.p(*q, D + d), f.p(*b, D + d)); quad("blanc_relleu", f.p(*p, D + d), f.p(*p, D), f.p(*q, D), f.p(*q, D + d)); quad("blanc_relleu", f.p(*b, D + d), f.p(*b, D), f.p(*a, D), f.p(*a, D + d))
    for a, b in zip(m(inn), m(inn)[1:]): quad("blanc", f.p(*b, D), f.p(*b, D - T), f.p(*a, D - T), f.p(*a, D))
    for a, b in zip(m(ext), m(ext)[1:]): quad("blanc_relleu", f.p(*a, D), f.p(*a), f.p(*b), f.p(*b, D))  # volta per fora
    vol = [(1.4 * k, 3.2 + .55 * (1 - k * k)) for k in np.linspace(1, -1, 11)]
    for a, b in zip(m(vol), m(vol)[1:]): quad("blanc", f.p(*b, D - T), f.p(*b), f.p(*a), f.p(*a, D - T))     # i per dins
    for s in (-1, 1):
        o = Wall(f.p(c - W, 0, 0)[:2], f.p(c - W, 0, D)[:2]) if s < 0 else Wall(f.p(c + W, 0, D)[:2], f.p(c + W, 0, 0)[:2]); i = Wall(V(*o.p(o.L, 0, -T)[:2]), V(*o.p(0, 0, -T)[:2]))
        gap = lambda: Polygon([(x + ((D - .45) / 2 if s < 0 else D - (D - .45) / 2), z) for x, z in basket((D - .45) / 2 - .02, .45, 12)])
        o.wall(R(0, D, SP, 3.28), "blanc", [(gap(), T, None)]); i.face(R(0, D, SP, 3.28), "blanc", [Polygon([(D - x, z) for x, z in gap().exterior.coords])])
        p = V(*f.p(c + s * cu, 0, D - .25)[:2]); q = [f.p(c + s * cu + x, 0, D - .25 + y)[:2] for x, y in ((-.24, -.24), (.24, -.24), (.24, .24), (-.24, .24))]
        prism(q, B, .55, "blanc_relleu"); tube(p, [(.22, .55), (.2, .63), (.185, .7), (.17, 2.36), (.21, 2.42), (.19, 2.47)], "blanc_relleu", 14); prism(q, 2.47, SP + .01, "blanc_relleu")
        t = V(*f.p(c + s * 1.36, 0, .55)[:2]); tube(t, [(.17, B), (.17, .1), (.24, .5), (.2, .52), (.01, .5)], "marbre", 10); [tube(t + V(x, y), [(.05, .45), (.06, .7 + h * .5), (.05, .5 + h), (.01, .56 + h)], "bardissa", 6) for x, y, h in ((.07, 0, 1.2), (-.06, .06, .9), (0, -.08, .6))]  # cactus en testos
    beam(f.p(c, 3.9, D - .3), f.p(c, 4.35, D - .1), .04, .04, "ferro"); tube(V(*f.p(c, 0, D - .05)[:2]), [(.02, 4.62), (.16, 4.5), (.14, 4.44), (.01, 4.42)], "fanal", 8)


def sacristy_front(w, h):
    """Cos annex, a l'esquerra de la façana: porta d'arc de mig punt, finestra amb reixa i ampit amb un coronament corbat."""
    x = w.L - 2.55; g = [(x + s * k, h + .32 + .75 * (1 - k / 1.0) ** 1.7) for s, ks in ((1, (1.0, .7, .45, .2)), (-1, (0, .2, .45, .7, 1.0))) for k in ks]
    door = unary_union([R(x - .48, x + .48, B, 1.95), Point(x, 1.95).buffer(.48, quad_segs=6)]); win = R(w.L - 1.72, w.L - .8, 1.15, 2.05)
    shape = Polygon([(0, B), (w.L, B), (w.L, h + .32), *g, (0, h + .32)]); w.wall(shape, "blanc", [(door, .18, "porta_vella"), (win, .2, "vidre_porta")])
    k = Wall(w.p(w.L, 0, -.22)[:2], w.p(0, 0, -.22)[:2]); k.face(Polygon([(w.L - u, z) for u, z in [(0, h - .1), (w.L, h - .1), (w.L, h + .32), *g, (0, h + .32)]]), "blanc")
    top = [(w.L, h + .32), *g, (0, h + .32)]
    for a, b in zip(top, top[1:]): quad("blanc_relleu", w.p(*a), w.p(*a, -.22), w.p(*b, -.22), w.p(*b))
    w.bar(0, w.L, h - .5, h - .36, .08, "blanc_relleu"); w.bar(0, w.L, h - .36, h - .2, .16, "blanc_relleu"); q = [(x + .6 * math.cos(t), 1.95 + .6 * math.sin(t)) for t in np.linspace(0, math.pi, 11)]
    for a, b in zip(q, q[1:]): beam(w.p(*a, .02), w.p(*b, .02), .07, .1, "blanc_relleu")
    for u in np.linspace(win.bounds[0], win.bounds[2], 7): beam(w.p(u, 1.1, .1), w.p(u, 2.1, .1), .022, .022, "ferro")
    for z in (1.1, 1.6, 2.1): beam(w.p(win.bounds[0] - .03, z, .1), w.p(win.bounds[2] + .03, z, .1), .03, .03, "ferro")


def washingtonia(p, top):
    """Palmera alta amb la faldilla de fulles seques."""
    tube(p, [(.36, B), (.27, .5), (.22, top * .6), (.24, top)], "tronc", 8); j = lambda i, r: r * (1 + .16 * math.sin(i * 2.7 + p[0])); prof = [(.62, top - 2.7), (.95, top - 1.9), (.8, top - .7), (.3, top + .1)]; n = 10
    g = lambda k, i: (p[0] + j(i % n, prof[k][0]) * math.cos(2 * math.pi * i / n), p[1] + j(i % n, prof[k][0]) * math.sin(2 * math.pi * i / n), prof[k][1] - (.3 * math.sin(i % n * 1.9) if k == 0 else 0))
    for k in range(3):
        for i in range(n): quad("palla", g(k, i), g(k, i + 1), g(k + 1, i + 1), g(k + 1, i), uv=[(i / 5, prof[k][1] / 2), ((i + 1) / 5, prof[k][1] / 2), ((i + 1) / 5, prof[k + 1][1] / 2), (i / 5, prof[k + 1][1] / 2)])
    for i in range(n): quad("palla", g(0, i + 1), g(0, i), (*p, top - 2.2), (*p, top - 2.2))
    fronds(p, top, 1.55, 20)


def topiary(p, r, z0, z1):
    """Arbre retallat en forma de tambor."""
    tube(p, [(.24, B), (.17, .6), (.2, z0 + .2)], "tronc", 8); prof = [(.05, z0), (r * .82, z0), (r, z0 + .3), (r, z1 - .4), (r * .86, z1 - .08), (r * .4, z1 + .05), (.01, z1 + .06)]; n = 18
    g = lambda k, i: (p[0] + prof[k][0] * (1 + .03 * math.sin(i % n * 2.3 + k)) * math.cos(2 * math.pi * i / n), p[1] + prof[k][0] * (1 + .03 * math.sin(i % n * 2.3 + k)) * math.sin(2 * math.pi * i / n), prof[k][1]); t = np.cumsum([0] + [math.dist(x, y) for x, y in zip(prof, prof[1:])]) / 1.5
    for k in range(len(prof) - 1):
        for i in range(n): quad("xiprer", g(k, i), g(k, i + 1), g(k + 1, i + 1), g(k + 1, i), uv=[(i / 2, t[k]), ((i + 1) / 2, t[k]), ((i + 1) / 2, t[k + 1]), (i / 2, t[k + 1])])


def cypress(p, h, r, z0=.5):
    tube(p, [(.14, B), (.12, z0 + .3)], "tronc", 6); prof = [(.15, z0), (r * .85, z0 + .1 * h), (r, z0 + .3 * h), (r * .86, z0 + .58 * h), (r * .5, z0 + .82 * h), (.03, z0 + h)]; n = 9; j = lambda i, k: 1 + .13 * math.sin(i * 2.4 + k * 1.9 + p[0])
    g = lambda k, i: (p[0] + prof[k][0] * j(i % n, k) * math.cos(2 * math.pi * i / n + k * .3), p[1] + prof[k][0] * j(i % n, k) * math.sin(2 * math.pi * i / n + k * .3), prof[k][1])
    for k in range(len(prof) - 1):
        for i in range(n): quad("xiprer", g(k, i), g(k, i + 1), g(k + 1, i + 1), g(k + 1, i), uv=[(i / 4, prof[k][1] / 3), ((i + 1) / 4, prof[k][1] / 3), ((i + 1) / 4, prof[k + 1][1] / 3), (i / 4, prof[k + 1][1] / 3)])


def palm(p, top=4.6):
    tube(p, [(.42, B), (.3, .5), (.27, top)], "tronc", 8); fronds(p, top)


def fronds(p, top, l=2.6, n=24):
    for k in range(n):
        t = k * 2.399; lift = 1.0 - 1.5 * k / n; d = V(math.cos(t), math.sin(t)); s = K.right(d); prev = None
        for i in range(5):
            f = i / 4; c = p + d * l * f; h = top + (2.2 * lift * f - 2.4 * f * f) * l / 2.6; q = .34 * math.sin(math.pi * min(1, f * .85 + .12)); cur = ((*(c - s * q), h - .12), (*c, h), (*(c + s * q), h - .12))
            if prev:
                for x in (0, 1): quad("palma", prev[x], prev[x + 1], cur[x + 1], cur[x]); quad("palma", cur[x], cur[x + 1], prev[x + 1], prev[x])
            prev = cur


def garden(free):
    def ribbon(u0, u1, v0, v1, z, mat):
        n = max(1, round((u1 - u0) / 2))
        for i in range(n): a, b = u0 + (u1 - u0) * i / n, u0 + (u1 - u0) * (i + 1) / n; quad(mat, *((*at(u, v), z) for u, v in ((a, v1), (b, v1), (b, v0), (a, v0))))
    ribbon(.4, LEN - .1, -1.7, 1.7, .2, "cami"); ribbon(2.5, LEN - 1, -.22, .22, .22, "llosa")
    clear = lambda p, r: free.contains(Point(*p).buffer(r))
    for s in (-1, 1):
        for u in np.arange(5, 82, 3.0):                                  # bardisses baixes i vorada
            if 43 < u < 49: continue
            q = [at(u, s * 1.8), at(u + 2.9, s * 1.8), at(u + 2.9, s * 2.35), at(u, s * 2.35)]
            if clear(at(u + 1.4, s * 2.1), 1.5): prism(q, B, .55, "bardissa")
        for i, u in enumerate(np.arange(7.5, 34, 3.7)):
            if clear(at(u, s * 3.3), .7): cypress(at(u, s * 3.3), 7.4 + 1.3 * math.sin(i * 2.1 + s), .95, .6)
        p = at(3.2, s * 1.95); tube(p, [(.2, B), (.2, .1), (.12, .35), (.06, .6), (.05, 2.6), (.08, 2.65)], "ferro", 8); tube(p, [(.06, 2.65), (.17, 2.8), (.17, 2.95), (.02, 3.1)], "fanal", 8)
    for u, v in ((43, -4), (44, -9), (47, 4.5), (36, -12), (40, 5)):
        if clear(at(u, v), 1): cypress(at(u, v), 7.8, 1.0, .6)
    palm(P_((429.4, 99.4))[0])
    for i, p in enumerate(P_((422.1, 121.2), (425.2, 122.3), (428.2, 123.3), (431.3, 124.0), (434.5, 124.6))): washingtonia(p, 7.6 + .5 * math.sin(i * 2.3))  # filera de palmeres i arbre retallat, situats amb l'ortofoto
    topiary(P_((446.2, 117.0))[0], 2.2, 1.25, 3.25)
    for u in (10, 14.5, 19, 23.5, 28, 32.5):                             # tombes de terra, provisionals
        for v in (-8.5, -13.5, 7.5):
            c = at(u + .6 * math.sin(u + v), v)
            if not clear(c, 1.7): continue
            q = lambda a, b: [c + A * x + S * y for x, y in ((-a, -b), (a, -b), (a, b), (-a, b))]
            prism(q(.62, 1.15), B, .32, "pedra"); prism(q(.52, 1.02), .32, .44, "marbre"); e = c - S * math.copysign(1.0, v) * -1; prism([e + A * x + S * y for x, y in ((-.42, -.08), (.42, -.08), (.42, .08), (-.42, .08))], .32, 1.15, "marbre")
            beam((*e, 1.1), (*e, 1.75), .09, .09, "pedra"); beam((*(e - A * .2), 1.52), (*(e + A * .2), 1.52), .09, .09, "pedra")


def main():
    K.MATS.clear(); K.MATS.update(MATS); K.buf.clear(); K.buf.update({k: ([], [], []) for k in MATS})
    for ring, h in ((SEA, 2.75), (EAST, 3.95), (WEST, 3.3), (BEND, 3.2), (NORTH, 3.4)): strip(ring, h)
    for ring, (e, r) in zip(BLOCKS, ((3.35, 3.95), (3.2, 3.8), (3.45, 4.1))): block(ring, e, r)
    parts = [Polygon(r).buffer(0) for r in (SEA, EAST, WEST, BEND, NORTH, *BLOCKS, CHAPEL, SACRISTY, HOUSE)]
    parts += portal() + sea_gate() + [wall2(BACK[1], BACK[0], 2.6), wall2(GAP[0], GAP[1], 3.0)]; chapel()
    garden(Polygon([*NORTH[:7], *WEST[:1], *SEA[6:8], SEA[2], BACK[0]]).buffer(0).difference(unary_union(parts).buffer(.3)))
    g = {}                                                               # tot segueix el relleu del joc
    for vs, _, _ in K.buf.values(): vs[:] = [(x, y, z + (g.get((x, y)) if (x, y) in g else g.setdefault((x, y), K.ground((x, y))))) for x, y, z in vs]
    sc = trimesh.load(K.GLB); foot = json.load(open(K.JSON)); own = re.compile(r"^Hero_%s_" % NAME)
    for node in [n for n in sc.graph.nodes_geometry if own.match(n)]: sc.graph.transforms.remove_node(node)
    for k in [k for k in sc.geometry if own.match(k)]: sc.geometry.pop(k)
    n = K.add_meshes(sc, NAME, srgb=True); gm = lambda p: Polygon([K.game(*q) for q in p.exterior.coords[:-1]]).buffer(0); solids = [gm(p) for p in parts]
    r2 = lambda p: [[round(x, 2), round(y, 2)] for x, y in p.exterior.coords[:-1]]; new = []
    for i, s in enumerate(solids):                                       # la zona de cada peça tapa el bloc antic sense menjar-se les veïnes
        z = s.buffer(.9, join_style=2).difference(unary_union([o for j, o in enumerate(solids) if j != i])); z = max(getattr(z, "geoms", [z]), key=lambda q: q.area)
        new.append({"name": NAME if i == 0 else f"{NAME}_{i}", "polygon": r2(Polygon(z.exterior)), "solid": r2(s), "slot": True})
    # tot el recinte, al final de la llista: amaga les cases velles senceres i deixa lliure el pas entre les peces
    rec = Polygon([*NORTH[7:], *HOUSE[1:3], *EAST[1:3][::1], EAST[3], EAST[0], *SEA[:9], WEST[-1], WEST[0]]).buffer(0); rec = gm(Polygon(rec.exterior)).buffer(1.3, join_style=2); c = K.game(*at(5))
    new.append({"name": NAME + "_recinte", "polygon": r2(rec), "solid": r2(Point(c).buffer(.01, quad_segs=1)), "slot": True})
    foot["footprints"] = [f for f in foot["footprints"] if not re.match(NAME, f["name"])] + new
    sc.export(K.GLB); json.dump(foot, open(K.JSON, "w"), indent=1)
    print(f"Cementiri: {n} triangles, {len(new)} peces, eix de {LEN:.0f} m; portal a {[round(v, 1) for v in K.game(*AXIS0)]}. GLB {os.path.getsize(K.GLB) // 1024} KB")


if __name__ == "__main__":
    main()
