#!/usr/bin/env python3
"""
Escorxador Municipal i torre de l'aigua (Jeroni Martorell, 1927): nau de dos vessants amb llanternes de ventilació, avui gimnàs; pavelló
baix del costat, tanca amb porta de reixa, i torre de maó amb mènsules i dipòsit rodó de formigó. Substitueix la versió de `herois2.py`.

Fonts (vegeu README.md):
  * planta: Catastro INSPIRE 0767001DG7006N, part per part, i ortofoto de l'ICGC (careners, llanternes i centre del dipòsit);
  * descripció: fitxes 08035-46 i 08035-141 dels Mapes de Patrimoni Cultural (nodes 96442 i 97368);
  * façanes: les fotos de les fitxes, només com a referència visual; mides tretes de l'amplada del Catastro (±0,4 m). Cap textura conté
    píxels de fotografies i els rètols són lletres pròpies, sense logotips.
PROVISIONAL: façana de ponent, finestres amagades pels arbres, coberts del fons i alçada de la torre.

Ús (es pot tornar a executar, sempre després de herois2.py):  python blender/heroes/escorxador.py
"""
import json, os, re
import numpy as np, trimesh
from PIL import Image, ImageDraw
from shapely.geometry import Polygon
import llobet_guri as K
import placa_ferrer as PF
from hospital import slope, write
from la_quadra import relief
from llobet_guri import R, V, Wall, beam, prism, quad, seg_arch
from orfeo import tube

NAME = "Heroi_Escorxador"
P = lambda *q: [V(470000 + x, 4606000 + y) for x, y in q]
A, B0, C, D = P((646.2, 530.5), (641.5, 538.4), (606.9, 517.9), (611.6, 510.0))       # façana (sud-est, nord-est) i fons
F, NW, W_, SE = Wall(A, B0), Wall(B0, C), Wall(C, D), Wall(D, A)
gz = lambda p: float(K.ground((float(p[0]), float(p[1]))))
G0 = 9.5; z = lambda h: G0 + h; BASE = 8.4; EAVE, RIDGE = 5.3, 7.7; W, L = F.L, NW.L; H2 = W / 2
q = lambda u, d: A + F.t * u - F.n * d            # u: del cantó de mar al de muntanya; d: cap al fons
TC = P((668.6, 539.4))[0]


def tex_wood(c, n=6):
    im = K.noise_img(128, 256, c, 8, 3).convert("RGB"); d = ImageDraw.Draw(im)
    for i in range(1, n): d.line([i * 128 // n, 0, i * 128 // n, 256], fill=tuple(v * 3 // 5 for v in c), width=2)
    for y in (40, 128, 216): d.rectangle([0, y, 128, y + 10], fill=tuple(v * 5 // 6 for v in c))
    d.line([64, 0, 64, 256], fill=(20, 20, 18), width=3); return im


def tex_brick():                   # maó pla de fil, amb junta ampla
    im = K.noise_img(256, 256, (206, 172, 124), 8, 4).convert("RGB"); d = ImageDraw.Draw(im); rnd = np.random.default_rng(4)
    for j in range(32):
        x = -int(rnd.integers(0, 40))
        while x < 256: w = int(rnd.integers(44, 60)); c = int(rnd.integers(-16, 16)); d.rectangle([x + 1, j * 8 + 2, x + w - 2, j * 8 + 7], fill=(194 + c, 126 + c, 78 + c)); x += w
    return im


def tex_window(n, frame):
    im = Image.new("RGB", (128, 224), frame); d = ImageDraw.Draw(im)
    for i in range(n):
        for j in range(4): d.rectangle([7 + i * 121 // n, 7 + j * 55, (i + 1) * 121 // n, 1 + (j + 1) * 55], fill=(66, 78, 84))
    return im


def tex_mesh():
    im = Image.new("RGB", (128, 128), (120, 134, 92)); d = ImageDraw.Draw(im)
    for i in range(-128, 256, 12): d.line([i, 0, i + 128, 128], fill=(176, 180, 172)); d.line([i, 128, i + 128, 0], fill=(176, 180, 172))
    d.rectangle([0, 0, 127, 127], outline=(190, 192, 188), width=6); return im


def tex_poster():                  # fons del cartell: degradat blau propi
    x = np.linspace(0, 1, 256)[None, :, None]; e = np.clip(np.abs(x - .5) * 2 - .55, 0, 1) * 1.6
    return Image.fromarray(np.broadcast_to(np.array([246, 249, 250]) * (1 - e) + np.array([110, 190, 214]) * e, (96, 256, 3)).astype("uint8"))


MATS = {
    "salmo": (K.noise_img(256, 256, (232, 184, 138), 5, 6), 5.0), "groc": (K.noise_img(256, 256, (226, 184, 98), 8, 6), 5.0), "crema": (K.noise_img(256, 256, (234, 214, 164), 6, 5), 4.0), "humitat": (K.noise_img(128, 128, (178, 158, 126), 14, 5), 3.0),
    "teulada": (K.tex_tile(), 3.0), "facana_motllura": ((150, 98, 66), 0), "teula_cantell": ((172, 116, 82), 0), "fusta_fosca": (tex_wood((62, 50, 44)), 2.5), "porta": (tex_wood((44, 66, 52)), None), "finestra": (tex_window(2, (52, 48, 44)), None), "finestra3": (tex_window(3, (104, 74, 52)), None),
    "maons": (tex_brick(), 1.6), "formigo": (K.noise_img(256, 256, (164, 148, 104), 16, 6), 3.0), "ferro": ((40, 36, 34), 0), "metall": ((150, 156, 152), 0), "reixa": (tex_mesh(), 1.6), "cartell": (tex_poster(), None), "blau": ((24, 58, 112), 0), "granat": ((112, 34, 38), 0), "lletres": ((24, 58, 112), 0),
    "gespa": (K.noise_img(128, 128, (112, 142, 66), 12, 3), 2.0), "sorra": (K.noise_img(256, 256, (214, 190, 156), 7, 5), 4.0), "vermell": ((196, 52, 44), 0),
}
wavy = lambda u, w, a, b: Polygon([(u - w / 2, a), (u + w / 2, a), (u + w / 2, b - .22)] + [(u + w / 2 * np.cos(t), b - .22 + .22 * np.sin(t) + .05 * np.sin(3 * t)) for t in np.linspace(.2, np.pi - .2, 7)] + [(u - w / 2, b - .22)])


def eaves(w, u0, u1, h):              # ràfec d'imbricació
    w.bar(u0, u1, z(h - .34), z(h - .24), .12, "facana_motllura"); w.bar(u0, u1, z(h - .1), z(h), .34, "facana_motllura"); n = int((u1 - u0) / .34)
    for i in range(n): a = u0 + (u1 - u0) * i / n; w.bar(a + .04, a + .2, z(h - .24), z(h - .1), .24, "teula_cantell")


def slit(w, u):                       # finestral de dues obertures estretes sota un arc enfonsat
    f = lambda c, k, a, b: R(c - k / 2, c + k / 2, z(a), z(b)); rec = seg_arch(u - .72, u + .72, z(1.75), z(4.55), .3)
    return rec, [f(u - .38, .42, 1.95, 4.0), f(u + .38, .42, 1.95, 4.0)]


def nave():
    door = seg_arch(3.75, 5.45, BASE, z(3.95), .1); ap = Polygon([(0, BASE), (W, BASE), (W, z(EAVE)), (H2, z(RIDGE)), (0, z(EAVE))])
    F.wall(ap, "salmo", [(door, .35, None)]); F.face(seg_arch(3.75, 5.45, z(.05), z(3.95), .1), "porta", d=-.35, uv01=True); F.face(R(0, 3.75, BASE, z(.5)), "humitat", d=.012); F.face(R(5.45, W, BASE, z(.5)), "humitat", d=.012)
    F.bar(2.45, 6.85, z(4.75), z(6.35), .07, "metall"); F.face(R(2.5, 6.8, z(4.8), z(6.3)), "cartell", d=.08, uv01=True); write(F, "GIMNÀS", 2.85, z(5.25), .6, .1, "blau")
    # cantó de mar: finestrals grans d'arc sinuós i portal lateral; u de SE va del fons cap a la façana
    us = [L - x for x in (2.6, 5.7, 12.4, 15.4, 18.4, 21.4, 24.4, 27.6, 30.8, 34.0)]; ho = [wavy(u, 1.45, z(1.9), z(4.55)) for u in us]; po = seg_arch(L - 10.1, L - 8.0, BASE, z(3.6), .45)
    SE.wall(R(0, L, BASE, z(EAVE)), "groc", [(o, .24, None) for o in ho] + [(po, .35, None)])
    for o in ho: SE.face(o, "finestra3", d=-.24, uv01=True); relief(SE, o.buffer(.12, join_style=2).difference(o), 0, .05, "crema"); u0, v0, u1, _ = o.bounds; SE.bar(u0 - .15, u1 + .15, v0 - .12, v0, .12, "crema")
    SE.face(seg_arch(L - 10.1, L - 8.0, z(0), z(3.6), .45), "porta", d=-.35, uv01=True)
    # cantó de muntanya
    sl = [slit(NW, u) for u in (2.2, 7.4, 27.0, 31.5, 35.8)]; dr = R(4.35, 5.25, BASE, z(2.1)); NW.wall(R(0, L, BASE, z(EAVE)), "groc", [(r, .1, None) for r, _ in sl] + [(dr, .25, None)])
    for r, ws in sl: slitface(r, ws)
    NW.face(R(4.35, 5.25, z(0), z(2.1)), "porta", d=-.25, uv01=True)
    W_.face(Polygon([(0, BASE), (W, BASE), (W, z(EAVE)), (H2, z(RIDGE)), (0, z(EAVE))]), "groc")
    p = lambda u, d, h: (*q(u, d), z(h)); k = (RIDGE - EAVE) / H2; o = .5
    slope(p(-o, L + .35, EAVE - o * k + .1), p(-o, -.45, EAVE - o * k + .1), p(H2, -.45, RIDGE + .1), p(H2, L + .35, RIDGE + .1)); slope(p(W + o, -.45, EAVE - o * k + .1), p(W + o, L + .35, EAVE - o * k + .1), p(H2, L + .35, RIDGE + .1), p(H2, -.45, RIDGE + .1))
    for a in (-o, W + o): beam(p(a, -.32, EAVE - o * k - .02), p(H2, -.32, RIDGE - .02), .28, .2, "facana_motllura"); beam(p(a, -.2, EAVE - o * k - .16), p(H2, -.2, RIDGE - .16), .36, .1, "teula_cantell")
    beam(p(H2, -.45, RIDGE + .16), p(H2, L + .35, RIDGE + .16), .24, .14, "teula_cantell"); eaves(SE, -.3, L + .4, EAVE - .02); eaves(NW, -.4, L + .3, EAVE - .02)
    for d0, d1 in ((4.5, 9.8), (17.2, 25.6)): lantern(p, k, d0, d1)


def slitface(r, ws):
    g = r
    for o in ws: g = g.difference(o)
    NW.face(g, "groc", d=-.1)
    for o in ws: NW.face(o, "finestra", d=-.103, uv01=True)
    u0, v0, u1, _ = r.bounds; NW.bar(u0 - .05, u1 + .05, v0 - .1, v0, .1, "crema")


def lantern(p, k, d0, d1):             # llanterna de fusta fosca sobre el carener
    w = 1.05; lo, hi, top = RIDGE - k * w, RIDGE + .75, RIDGE + 1.2; r = [q(H2 - w, d0), q(H2 + w, d0), q(H2 + w, d1), q(H2 - w, d1)]; prism(r if Polygon(r).exterior.is_ccw else r[::-1], z(lo), z(hi), "fusta_fosca")
    for d in (d0, d1): t = [p(H2 - w, d, hi), p(H2 + w, d, hi), p(H2, d, top)]; K.emit("fusta_fosca", t, [(0, 1, 2), (0, 2, 1)], [(0, 0), (.8, 0), (.4, .2)])
    s = (top - hi) / w; o = .35; a, b = d0 - .4, d1 + .4
    slope(p(H2 - w - o, b, hi - o * s + .05), p(H2 - w - o, a, hi - o * s + .05), p(H2, a, top + .05), p(H2, b, top + .05)); slope(p(H2 + w + o, a, hi - o * s + .05), p(H2 + w + o, b, hi - o * s + .05), p(H2, b, top + .05), p(H2, a, top + .05))
    beam(p(H2, a, top + .1), p(H2, b, top + .1), .2, .12, "teula_cantell")


def annexes():
    for r, h, wins in (((9.4, 13.4, 3.1), 3.9, (.0,)), ((17.3, 26.8, 2.7), 3.1, ())):      # cossos afegits al cantó de muntanya
        a, b, dep = r; f = Wall(q(W + dep, a), q(W + dep, b)); s = Wall(q(W, a), q(W + dep, a)); e = Wall(q(W + dep, b), q(W, b)); T = min(EAVE - .4, h + .9)
        ho = [R(c - .55, c + .55, z(1.6), z(2.7)) for c in np.arange(1.5, f.L - .8, 2.3)]; f.wall(R(0, f.L, BASE, z(h)), "groc", [(o, .15, None) for o in ho]); [f.face(o, "finestra", d=-.15, uv01=True) for o in ho]
        o = R(dep / 2 - .45, dep / 2 + .45, z(1.5), z(3.0)); s.wall(Polygon([(0, BASE), (dep, BASE), (dep, z(h)), (0, z(T))]), "groc", [(o, .15, None)]); s.face(o, "finestra", d=-.15, uv01=True); e.face(Polygon([(0, BASE), (dep, BASE), (dep, z(T)), (0, z(h))]), "groc")
        p = lambda u, d, h: (*q(u, d), z(h)); slope(p(W + dep + .35, a - .25, h), p(W + dep + .35, b + .25, h), p(W, b + .25, T + .12), p(W, a - .25, T + .12)); f.bar(-.2, f.L + .2, z(h - .2), z(h - .05), .22, "facana_motllura")


def hip(ring, h, rise, mat, over=.45):    # pavelló rectangular de quatre vessants
    a, b, c, d = ring; [Wall(x, y).face(R(0, np.linalg.norm(y - x), BASE, z(h)), mat) for x, y in zip(ring, ring[1:] + ring[:1])]
    o = [V(*p) for p in list(Polygon(ring).buffer(over, join_style=2).exterior.coords)[:-1]]; o = o if Polygon(o).exterior.is_ccw else o[::-1]; i = int(np.argmax([np.linalg.norm(o[(k + 1) % 4] - o[k]) for k in range(4)])); a, b, c, d = o[i:] + o[:i]; w = np.linalg.norm(c - b); t = (b - a) / np.linalg.norm(b - a); r0, r1 = (a + d) / 2 + t * w / 2, (b + c) / 2 - t * w / 2; g = lambda p, y: (*p, z(y))
    slope(g(a, h), g(b, h), g(r1, h + rise), g(r0, h + rise)); slope(g(c, h), g(d, h), g(r0, h + rise), g(r1, h + rise))
    for x, y, r in ((b, c, r1), (d, a, r0)): l = np.linalg.norm(y - x); s = (w * w / 4 + rise ** 2) ** .5; K.emit("teulada", [g(x, h), g(y, h), g(r, h + rise)], [(0, 1, 2)], [(0, 0), (l / 3, 0), (l / 6, s / 3)])
    for x, r in ((a, r0), (d, r0), (b, r1), (c, r1), (r0, r1)): beam(g(x, h + .05) if x is not r0 else g(x, h + rise + .05), g(r, h + rise + .05), .2, .12, "teula_cantell")
    prism(o, z(h - .16), z(h), "facana_motllura", top="teula_cantell", bottom=True)


def cesc():
    a, b, c, d = P((634.1, 543.6), (631.7, 547.8), (611.4, 536.0), (614.0, 531.7)); hip([a, b, c, d], 3.0, 1.35, "crema")
    f = Wall(a, b); f.face(R(0, f.L, BASE, z(.55)), "humitat", d=.012)
    for t, h, s in (("C.E.S.C.", 2.25, .42), ("ACTIVITATS SUBAQUÀTIQUES", 1.95, .17), ("CURSOS DE BUSSEIG", 1.55, .15), ("SORTIDES COL·LECTIVES", 1.25, .15)): write(f, t, .55, z(h), s, .02, "granat")
    s = Wall(d, a)
    for u in np.arange(s.L - 2.2, 2, -4.4):
        for x in (0, -1.3): o = R(u + x - .32, u + x + .32, z(1.2), z(2.25)); s.face(o, "finestra", d=.02, uv01=True); relief(s, o.buffer(.1, join_style=2).difference(o), 0, .05, "crema")
    # tanca i porta de reixa entre la nau i el pavelló
    m = Wall(q(W - .05, .1), a);
    for u0, u1 in ((0, 2.3), (m.L - 2.5, m.L)): r = [V(*m.p(u, 0, v)[:2]) for u, v in ((u0, 0), (u1, 0), (u1, -.25), (u0, -.25))]; prism(r if Polygon(r).exterior.is_ccw else r[::-1], BASE, z(1.95), "salmo", top="humitat")
    for u0, u1 in ((2.35, 4.35), (4.4, m.L - 2.55)):
        for y in (.15, 1.0, 1.95): beam(m.p(u0, z(y), -.1), m.p(u1, z(y), -.1), .05, .05, "metall")
        for u in (u0, u1): beam(m.p(u, z(0), -.1), m.p(u, z(2.0), -.1), .07, .07, "metall")
        for a_, b_ in ((.15, 1.95), (1.95, .15)): beam(m.p(u0, z(a_), -.1), m.p(u1, z(b_), -.1), .03, .03, "metall")
        for u in np.arange(u0 + .16, u1, .16): beam(m.p(u, z(.15), -.1), m.p(u, z(1.95), -.1), .012, .012, "metall")
    PF.solid(NAME + "_tanca", [V(*m.p(u, 0, v)[:2]) for u, v in ((0, 0), (m.L, 0), (m.L, -.25), (0, -.25))], 0)
    PF.carpet(Polygon([q(W, .3), a, d, P((611.4, 530.0))[0], q(W, 33)]), "gespa", .05); PF.carpet(Polygon([q(-3, -.2), q(W + 9, -.2), q(W + 9, -15), q(-3, -15)]), "sorra", .05)


def tower():                         # maó: fust quadrat, mènsules esglaonades als cantons i dipòsit rodó
    s, H, cap, rt = 1.0, 7.3, 1.75, 1.62; g = gz(TC); t = V(np.cos(.62), np.sin(.62)); n = V(-t[1], t[0]); c = [TC + t * a * s + n * b * s for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; y = lambda h: g + h
    for i in range(4):
        w = Wall(c[i], c[(i + 1) % 4]); ho = [R(.88, 1.12, y(a), y(a + 1.15)) for a in (2.75, 5.35)]; door = R(.62, 1.38, y(.05), y(1.25)); w.wall(R(0, 2, g - .8, y(H)), "maons", [(o, .1, "ferro") for o in ho] + ([(door, .1, "ferro")] if i == 1 else []))
        for a in (2.75, 5.35): w.bar(.84, 1.16, y(a + 1.15), y(a + 1.23), .05, "ferro"); w.bar(.84, 1.16, y(a - .06), y(a), .05, "ferro")
        d = (c[i] - TC) / np.linalg.norm(c[i] - TC)                                     # dues mènsules per cantonada, cap a cada cara
        for e in (Wall(c[i], c[(i + 1) % 4]), None):
            f = e or Wall(c[i - 1], c[i]); u = .16 if e else 1.84
            for k in range(11): h0 = H - 2.2 + k * .2; o = .06 + .62 * ((k + 1) / 11) ** 1.25; f.bar(u - .16, u + .16, y(h0), y(h0 + .2), o, "maons")
        for k in range(8): h0 = H - 1.6 + k * .2; m = c[i] + d * (.08 + .055 * k); prism([m + V(a, b) * .17 for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], y(h0), y(h0 + .2), "maons", bottom=True)
    tube(TC, [(1.0, y(H - .75)), (1.2, y(H - .5)), (1.38, y(H - .25)), (1.5, y(H))], "maons", 28); tube(TC, [(1.5, y(H)), (rt, y(H + .02)), (rt, y(H + cap)), (rt - .12, y(H + cap + .06)), (0.02, y(H + cap + .16))], "formigo", 28)
    beam((*(TC - n * 1.15 - t * .25), g - .2), (*(TC - n * 1.15 - t * .25), y(3.4)), .11, .11, "metall"); PF.solid(NAME + "_torre", c, .12)


def main():
    sc = trimesh.load(K.GLB); foot = json.load(open(K.JSON)); own = re.compile(r"^(Hero_)?%s(_|$)" % NAME)
    for node in [n for n in sc.graph.nodes_geometry if own.match(n)]: sc.graph.transforms.remove_node(node)
    for g in [g for g in sc.geometry if own.match(g)]: sc.geometry.pop(g)
    K.MATS.clear(); K.MATS.update(MATS); PF.MATS.update(MATS); PF.SOLID.clear(); K.buf.clear(); K.buf.update({k: ([], [], []) for k in MATS})
    PF.solid(NAME, [A, B0, C, D], 0); PF.solid(NAME + "_annex", [q(W, 9.4), q(W + 3.1, 9.4), q(W + 3.1, 13.4), q(W, 13.4)], 0); PF.solid(NAME + "_annex2", [q(W, 17.3), q(W + 2.7, 17.3), q(W + 2.7, 26.8), q(W, 26.8)], 0); PF.solid(NAME + "_pavello", P((634.1, 543.6), (631.7, 547.8), (611.4, 536.0), (614.0, 531.7)), 0)
    for f in (nave, annexes, cesc, tower): f()
    for m, (_, _, uv) in K.buf.items():                          # les cobertes de prism porten coordenades UTM
        k = MATS[m][1] or 1; o = (470000 // k, 4606000 // k)
        for i, (a, b) in enumerate(uv):
            if abs(b) > 1e4: uv[i] = (a - o[0], b - o[1])
    n = K.add_meshes(sc, NAME, srgb=True); r2 = lambda g: [[round(x, 2), round(y, 2)] for x, y in g.exterior.coords[:-1]]
    foot["footprints"] = [f for f in foot["footprints"] if f["name"] != NAME and not f["name"].startswith(NAME + "_")] + [{"name": k, "polygon": r2(p.buffer(.05 if k.endswith(("torre", "tanca")) else .6, join_style=2)), "solid": r2(p)} for k, p in PF.SOLID]
    rec = Polygon([K.game(*p) for p in P((650, 531), (634, 552), (607, 536.5), (603, 517), (611, 507))]).buffer(.5); foot["footprints"].append({"name": NAME + "_recinte", "polygon": r2(rec), "solid": r2(rec.centroid.buffer(.01, quad_segs=1)), "slot": True})   # amaga les cases genèriques del pati
    sc.export(K.GLB); json.dump(foot, open(K.JSON, "w"), indent=1); print(f"Escorxador: {n} triangles. GLB {os.path.getsize(K.GLB) // 1024} KB")


if __name__ == "__main__":
    main()
