#!/usr/bin/env python3
"""
Cementiri Vell de Calella (1899) amb la forma real: portal d'arc amb la creu i els dos xiprers, eix fins a la capella,
blocs de nínxols d'una planta, murs blancs i l'entrada de mar. Al joc hi havia cases de dos pisos amb balcons.

Fonts (vegeu README.md):
  * planta: Catastro INSPIRE, 2573801DG7027S (parts 1 a 11), EPSG:25831;
  * alçades sobre el terra: LiDAR 1 m de l'ICGC 2021-2023 (nínxols 3,3-4,0 m, front de mar 2,5 m, capella fins a 8-9 m);
  * eix, xiprers i cobertes: ortofoto de l'ICGC;
  * portal, entrada de mar i murs: fotos de l'usuari (només com a referència visual; cap textura conté píxels de fotos).
PROVISIONAL: capella (només se'n veu la façana de lluny i el lateral), tombes, seients i jardí, i el mur del fons del corredor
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
    "arc": (tex_arch(), None), "data": (tex_date(), None), "retol": (tex_sign(), None), "horari": (tex_hours(), None), "xiprer": (tex_cypress(), 1.0), "tronc": ((104, 86, 68), 0), "palma": ((86, 112, 58), 0), "bardissa": ((74, 102, 54), 0),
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
    P0, P1, Q1, Q0 = CHAPEL; ea, ri = 5.9, 7.9; K.gable(P0, P1, Q0, Q1, ea, ri, .25, "teulada", "blanc")
    long = (Wall(P0, P1), Wall(Q1, Q0))
    for w in long: w.wall(R(0, w.L, B, ea), "blanc", [(unary_union([R(u - .35, u + .35, 3.2, 4.4), Point(u, 4.4).buffer(.35, quad_segs=5)]), .2, "vidre_porta") for u in (3.4, 7.4)] if w is long[0] else [])
    f, r = Wall(Q0, P0), Wall(P1, Q1); c = f.L / 2; door = unary_union([R(c - .85, c + .85, B, 2.1), Point(c, 2.1).buffer(.85, quad_segs=7)])
    g = lambda w: Polygon([(0, B), (w.L, B), (w.L, ea), (w.L / 2, ri - .06), (0, ea)]); f.wall(g(f), "blanc", [(door, .4, "vidre_porta"), (Point(c, 5.3).buffer(.42, quad_segs=6), .25, "vidre_porta")]); r.face(g(r), "blanc")
    f.bar(c - 1.1, c - .85, B, 2.1, .1, "pedra"); f.bar(c + .85, c + 1.1, B, 2.1, .1, "pedra")
    for i, x in enumerate(np.linspace(0, math.pi, 9)[:-1]): K.slanted(f, c + .98 * math.cos(x + math.pi / 8), 2.1 + .98 * math.sin(x + math.pi / 8), c + .98 * math.cos(x), 2.1 + .98 * math.sin(x), .24, .1, "pedra")
    o = lambda u, d: V(*f.p(u, 0, d)[:2])                                                        # espadanya d'un sol ull
    for s in (-1, 1): prism([o(c + s * .4 - .14, -.5), o(c + s * .4 - .14, .05), o(c + s * .4 + .14, .05), o(c + s * .4 + .14, -.5)], 7.3, 9.2, "blanc")
    prism([o(c - .62, -.58), o(c - .62, .12), o(c + .62, .12), o(c + .62, -.58)], 9.2, 9.36, "blanc_relleu"); prism([o(c - .36, -.5), o(c - .36, .04), o(c + .36, .04), o(c + .36, -.5)], 9.36, 9.6, "teulada")
    tube(o(c, -.22), [(.2, 8.35), (.12, 8.6), (.04, 8.72)], "ferro", 8); beam(f.p(c, 9.6, -.22), f.p(c, 10.3, -.22), .05, .05, "ferro"); beam(f.p(c - .2, 10.08, -.22), f.p(c + .2, 10.08, -.22), .05, .05, "ferro")
    for ring, h in ((SACRISTY, 5.0), (HOUSE, 3.6)):
        q = [V(*p) for p in orient(Polygon(ring)).exterior.coords[:-1]]
        for a, b in zip(q, q[1:] + q[:1]): side(a, b, h, False)
        cap(Polygon(ring).buffer(.2, join_style=2), h)


def cypress(p, h, r, z0=.5):
    tube(p, [(.14, B), (.12, z0 + .3)], "tronc", 6); prof = [(.15, z0), (r * .85, z0 + .1 * h), (r, z0 + .3 * h), (r * .86, z0 + .58 * h), (r * .5, z0 + .82 * h), (.03, z0 + h)]; n = 9; j = lambda i, k: 1 + .13 * math.sin(i * 2.4 + k * 1.9 + p[0])
    g = lambda k, i: (p[0] + prof[k][0] * j(i % n, k) * math.cos(2 * math.pi * i / n + k * .3), p[1] + prof[k][0] * j(i % n, k) * math.sin(2 * math.pi * i / n + k * .3), prof[k][1])
    for k in range(len(prof) - 1):
        for i in range(n): quad("xiprer", g(k, i), g(k, i + 1), g(k + 1, i + 1), g(k + 1, i), uv=[(i / 4, prof[k][1] / 3), ((i + 1) / 4, prof[k][1] / 3), ((i + 1) / 4, prof[k + 1][1] / 3), (i / 4, prof[k + 1][1] / 3)])


def palm(p, top=4.6):
    tube(p, [(.42, B), (.3, .5), (.27, top)], "tronc", 8)
    for k in range(24):
        t = k * 2.399; lift = 1.0 - 1.5 * k / 24; d = V(math.cos(t), math.sin(t)); s = K.right(d); prev = None
        for i in range(5):
            f = i / 4; c = p + d * 2.6 * f; h = top + 2.2 * lift * f - 2.4 * f * f; q = .34 * math.sin(math.pi * min(1, f * .85 + .12)); cur = ((*(c - s * q), h - .12), (*c, h), (*(c + s * q), h - .12))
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
