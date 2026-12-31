#!/usr/bin/env python3
"""
Ca l'Aleix Serra (c. de l'Església, 139): façana de maó vist amb sòcol de pedra, balcó de rajola blava i blanca i plafó de Sant Antoni.
Substitueix la versió pintada de `patrimoni_heroes.py`.

Fonts (vegeu README.md): planta del Catastro INSPIRE 1972225DG7017S i composició de la fitxa 96398 dels Mapes de Patrimoni Cultural.
Mesurada amb les fotos de la fitxa i vistes públiques de Google Maps, només com a referència. El plafó és un dibuix propi i molt
esquemàtic. PROVISIONAL: alçades (±0,5 m, la càmera hi és molt a prop), façana del darrere i coberta.

Ús (sempre després de patrimoni_heroes.py):  python blender/heroes/aleix_serra.py
"""
import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import Polygon
import llobet_guri as K, facana as FA
from llobet_guri import R, V, Wall, beam, prism
from la_quadra import relief
from desa import desa

O = V(471400, 4606800); P = lambda *q: [O + V(*p) for p in q]
ring = P((441.6, 256.0), (449.3, 259.4), (443.9, 269.6), (433.5, 264.6), (435.9, 259.7), (439.0, 261.2))
w = Wall(ring[0], ring[1]); G = FA.ground_max([w.p(u, 0, 1)[:2] for u in (0, 4, 8)]); z = lambda h: G + h; B0 = G - 1.5; L = w.L; AX = (L * .19, L * .5, L * .81)
TOP = 9.0


def tex_brick(c=(148, 98, 80), joint=(128, 106, 92)):          # 1,12 x 1,12 m: filades de 7 cm
    rng = np.random.default_rng(4); im = Image.new("RGB", (512, 512), joint); d = ImageDraw.Draw(im)
    for r in range(16):
        for k in range(-1, 5): x = k * 128 + (64 if r % 2 else 0); q = rng.uniform(.82, 1.14); d.rectangle([x + 2, r * 32 + 3, x + 125, r * 32 + 29], fill=tuple(int(min(255, v * q)) for v in c))
    a = np.asarray(im).astype(float); a += rng.normal(0, 5, a.shape); return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def tex_check(a, b, n=4):
    im = Image.new("RGB", (n * 32, n * 32), a); d = ImageDraw.Draw(im)
    for i in range(n):
        for j in range(n):
            if (i + j) % 2: d.rectangle([i * 32, j * 32, i * 32 + 31, j * 32 + 31], fill=b)
            d.rectangle([i * 32, j * 32, i * 32 + 31, j * 32 + 31], outline=(206, 206, 200))
    return im


def tex_dots():                                    # rajola blanca amb daus verds sota les finestres
    im = Image.new("RGB", (512, 96), (232, 230, 218)); d = ImageDraw.Draw(im)
    for i in range(16):
        for j in range(3):
            d.rectangle([i * 32, j * 32, i * 32 + 31, j * 32 + 31], outline=(196, 194, 182))
            if (i + j) % 2 == 0: d.rectangle([i * 32 + 10, j * 32 + 10, i * 32 + 21, j * 32 + 21], fill=(58, 92, 82))
    return im


def tex_saint():                                   # plafó de Sant Antoni amb el Nen, dibuix propi
    im = K.noise_img(256, 208, (176, 186, 150), 10, 6); d = ImageDraw.Draw(im); rng = np.random.default_rng(2)
    for _ in range(160): x, y = rng.uniform(0, 256), rng.uniform(0, 150); r = rng.uniform(3, 9); d.ellipse([x - r, y - r, x + r, y + r], fill=[(120, 146, 112), (150, 168, 130), (196, 198, 156)][int(rng.integers(3))])
    d.polygon([(94, 208), (104, 96), (128, 78), (152, 96), (166, 208)], fill=(112, 78, 58)); d.ellipse([112, 48, 144, 86], fill=(214, 172, 138)); d.arc([100, 34, 156, 92], 0, 360, fill=(226, 200, 110), width=4); d.pieslice([111, 44, 145, 80], 180, 360, fill=(84, 58, 44))
    d.polygon([(140, 116), (152, 88), (176, 92), (178, 136), (148, 140)], fill=(228, 210, 190)); d.ellipse([150, 62, 176, 90], fill=(222, 182, 150)); d.line([106, 122, 150, 130], fill=(92, 62, 46), width=10); d.line([82, 200, 100, 110], fill=(232, 232, 214), width=5)
    for x in range(0, 257, 42): d.line([x, 0, x, 208], fill=(150, 152, 126))
    for y in range(0, 209, 42): d.line([0, y, 256, y], fill=(150, 152, 126))
    return im


M = FA.base((206, 190, 164), pedra=(170, 160, 142), persiana=(218, 192, 146), porta=(66, 38, 34), mao=(tex_brick(), 1.12), carreus=(FA.ashlar((158, 150, 134), 512, 256, 3, 4, .66), 1.5),
            escacs=(tex_check((232, 232, 226), (34, 58, 132)), .6), daus=(tex_dots(), None), franja=(tex_check((222, 226, 214), (92, 136, 128), 4), .28), sant=(tex_saint(), None), blau=((40, 62, 146), 0), mao_fosc=((112, 66, 56), 0), rajola_fosca=((58, 44, 46), 0), rètol=((38, 34, 34), 0), interior=((44, 36, 34), 0))


def front():
    hw = .62; arc = lambda c, a, b, r=.24, h=hw: K.seg_arch(c - h, c + h, z(a), z(b), r)
    low = [(arc(AX[0], 2.1, 4.75), .16, "persiana"), (arc(AX[2], 2.1, 4.75), .16, "persiana")]; up = [(arc(c, 6.55, 8.3), .16, "persiana") for c in AX]
    door = R(AX[1] - hw, AX[1] + hw, z(.12), z(3.55)); pan = K.seg_arch(AX[1] - hw, AX[1] + hw, z(3.62), z(4.75), .28)
    cel = [(K.seg_arch(c - .72, c + .72, B0, z(1.2), .26), .4, "interior") for c in (AX[0], AX[2])]
    FA.holes(w, R(0, L, B0, z(TOP)), "mao", low + up + [(door, .3, "porta"), (pan, .14, "sant")] + cel)
    s = R(0, L, B0, z(1.45)).difference(door).difference(cel[0][0]).difference(cel[1][0]); relief(w, s, 0, .09, "carreus")          # sòcol de pedra
    for a, b in ((0, AX[1] - hw - .02), (AX[1] + hw + .02, L)): w.bar(a, b, z(1.45), z(1.62), .15, "pedra")
    for c in (AX[0], AX[2]):
        relief(w, K.seg_arch(c - .92, c + .92, z(.5), z(1.36), .3).difference(cel[0][0] if c == AX[0] else cel[1][0]), .09, .16, "rètol" if c == AX[0] else "pedra")
        w.bar(c - hw - .06, c + hw + .06, z(2.02), z(2.1), .1, "blau")
    for q, _, _ in low + up + [(pan, 0, 0)]:                                                                             # arcs de maó a sardinell i clau de pedra
        a, y0, b, y1 = q.bounds; c = (a + b) / 2; relief(w, K.seg_arch(a - .2, b + .2, y1 - .5, y1 + .2, .3).difference(q).intersection(R(a - .3, b + .3, y1 - .34, y1 + 1)), 0, .05, "mao_fosc")
        relief(w, Polygon([(c - .1, y1 - .06), (c + .1, y1 - .06), (c + .16, y1 + .32), (c - .16, y1 + .32)]), 0, .11, "pedra")
    lis = [0, AX[0] - 1.0, AX[0] + 1.0, AX[1] - .92, AX[1] + .92, AX[2] - 1.0, AX[2] + 1.0, L]                              # pilastres de maó
    for a, b in zip(lis[::2], lis[1::2]): w.bar(a, b, z(1.62), z(5.45), .07, "mao", bottom=False); w.bar(a, b, z(6.0), z(8.62), .07, "mao", bottom=False)
    for a, b, d, m in ((5.45, 5.53, .11, "mao_fosc"), (5.53, 5.67, .06, "franja"), (5.67, 5.75, .11, "mao_fosc"), (5.75, 5.89, .06, "franja"), (5.89, 6.0, .13, "mao_fosc")): w.bar(0, L, z(a), z(b), d, m)
    for c in (AX[0], AX[2]): w.face(R(c - .75, c + .75, z(6.08), z(6.38)), "daus", d=.012, uv01=True); w.bar(c - .72, c + .72, z(6.44), z(6.55), .1, "mao_fosc")
    for a, b, d, m in ((8.62, 8.72, .1, "mao_fosc"), (8.72, 8.8, .06, "rajola_fosca"), (8.8, 8.9, .3, "mao_fosc"), (8.9, 9.0, .42, "teula_cantell")): w.bar(0, L, z(a), z(b), d, m)
    for u in np.arange(.12, L, .24): w.bar(u - .06, u + .06, z(8.66), z(8.8), .24, "mao_fosc")
    for u in np.arange(.1, L, .22): w.bar(u - .08, u + .08, z(9.0), z(9.09), .5, "teula_cantell")
    # balcó corbat de rajola: llosa el·líptica que s'aprima cap avall
    c = AX[1]; r = 1.5; arc_ = lambda k, d: [(c + r * k * np.cos(t), .02 + d * np.sin(t)) for t in np.linspace(0, np.pi, 17)]; ring3 = lambda k, d: [np.array(w.p(u, 0, max(e, -.02))[:2]) for u, e in arc_(k, d)][::-1]
    for k, d, a, b in ((.72, .35, 5.62, 5.78), (.84, .5, 5.78, 5.94), (.94, .66, 5.94, 6.1)): fix(ring3(k, d), z(a), z(b), "escacs")
    fix(ring3(1, .78), z(6.1), z(6.36), "escacs"); fix(ring3(1.02, .81), z(6.36), z(6.42), "pedra")
    pts = arc_(.98, .74)
    for h, t in ((.06, .02), (.95, .035)):
        for (a, d), (b, e) in zip(pts, pts[1:]): beam(w.p(a, z(6.42 + h), d), w.p(b, z(6.42 + h), e), t, t, "forja")
    for t in np.linspace(0, np.pi, 34): a, d = c + r * .98 * np.cos(t), .02 + .74 * np.sin(t); beam(w.p(a, z(6.42), d), w.p(a, z(7.37), d), .014, .014, "forja")


def fix(p, a, b, m):
    from shapely.geometry import LinearRing
    prism(p if LinearRing(p).is_ccw else p[::-1], a, b, m, bottom=True)


def rest():
    for i in range(1, len(ring)): x = Wall(ring[i], ring[(i + 1) % len(ring)]); x.face(R(0, x.L, B0, z(TOP)), "mitgera")
    b = Wall(ring[2], ring[3])
    for h in (.9, 4.0, 6.9):
        for u in (2.4, 5.6, 8.8): b.face(R(u - .5, u + .5, z(h), z(h + 1.5)), "persiana", d=.012, uv01=True)
    K.flat(ring, z(TOP - .15), "terrat"); FA.parapet(ring, z(TOP - .15), z(TOP + .1), m="mitgera", cap="teula_cantell")


if __name__ == "__main__": desa("Heroi_AleixSerra", M, [("", ring)], [front, rest], around=.3)
