#!/usr/bin/env python3
"""
Plaça de Vicenç Ferrer (c. Jovara): parc infantil amb terra de cautxú, arbres i tanca de colors al nord; escenari, plafons
pintats, bancs, fanals i el mural dedicat a Vicenç Ferrer al sud. Al joc era un paviment buit.

Fonts (vegeu README.md):
  * contorn i situació: OpenStreetMap (way 958679637 i nodes del parc infantil i del memorial) i ortofoto vigent de l'ICGC;
  * alçades: LiDAR 1 m de l'ICGC 2021-2023 (escenari 1 m, mur del mural 7,1 m, arbres de 7 a 8 m);
  * mobiliari: situat i mesurat amb vistes públiques de Google Maps (febrer de 2025), només com a referència visual (±0,4 m).
El mural real és una fotografia d'autor: aquí hi ha una composició pròpia de siluetes sense cap retrat, amb la frase del mur en
català. Els dibuixos de l'escenari i dels plafons també són propis. Cap textura conté píxels de fotografies.
PROVISIONAL: forma exacta dels jocs, espècie dels arbres i mobiliari que canvia (contenidors).

Ús (es pot tornar a executar):  python blender/heroes/placa_ferrer.py
"""
import json, os, re
import numpy as np, trimesh
from PIL import Image, ImageDraw
from shapely.geometry import LineString, Point, Polygon, box
from shapely.geometry.polygon import orient
import llobet_guri as K
from llobet_guri import R, V, Wall, beam, prism, quad
from casa_turisme import font

NAME = "Heroi_PlacaFerrer"
O = lambda x, y: V(471000 + x, 4607000 + y)
P_ = lambda *r: [O(a, b) for a, b in r]
gz = lambda p: float(K.ground((float(p[0]), float(p[1]))))
G = gz(O(690, -112)); SOLID = []


def tex_mural():        # siluetes sense rostre, garlanda blanca i cel clar
    im = Image.new("RGB", (1024, 340), (196, 204, 206)); d = ImageDraw.Draw(im); rnd = np.random.default_rng(3)
    for i in range(9): x = 30 + i * 118; c = int(rnd.integers(-14, 14)); d.ellipse([x - 46, 30 + (i % 3) * 14, x + 40, 140 + (i % 3) * 14], fill=(142 + c, 126 + c, 122 + c)); d.rounded_rectangle([x - 84, 130 + (i % 3) * 14, x + 78, 380], 50, fill=(128 + c, 142 + c, 154 + c))
    for x, y, s, skin, shirt in ((130, 70, 1.0, (146, 108, 90), (226, 228, 226)), (330, 62, .95, (138, 102, 86), (176, 196, 206)), (800, 66, 1.0, (150, 112, 94), (232, 232, 228)), (960, 84, .9, (136, 100, 84), (150, 172, 188)), (560, 34, 1.25, (206, 164, 142), (150, 200, 222))):
        d.rounded_rectangle([x - 110 * s, y + 118 * s, x + 110 * s, 420], 60, fill=shirt); d.rectangle([x - 20 * s, y + 90 * s, x + 20 * s, y + 132 * s], fill=skin); d.ellipse([x - 42 * s, y, x + 42 * s, y + 112 * s], fill=skin)
        d.pieslice([x - 46 * s, y - 8 * s, x + 46 * s, y + 90 * s], 180, 360, fill=(228, 228, 224) if s > 1.1 else (38, 34, 36))
    for t in np.linspace(0, np.pi, 34):                                                    # garlanda
        x, y = 560 + 74 * np.cos(t), 196 + 134 * np.sin(t); r = 11 + rnd.uniform(-2, 3); d.ellipse([x - r, y - r, x + r, y + r], fill=(246, 246, 238), outline=(206, 214, 200))
    return im


def tex_quote():
    im = K.noise_img(512, 460, (96, 114, 130), 3, 7); d = ImageDraw.Draw(im)
    for r in range(20, 100, 16): d.arc([256 - r * 2, 250 - r, 256 + r * 2, 250 + r], 0, 360, fill=(84, 102, 118), width=3)
    for i, t in enumerate(("La pobresa no existeix", "per ser entesa,", "sinó per ser resolta")): d.text((486, 70 + i * 52), t, font=font(33), fill=(214, 220, 222), anchor="rm")
    d.line([286, 262, 486, 254], fill=(214, 220, 222), width=2); d.text((486, 300), "Vicenç Ferrer", font=font(28), fill=(236, 238, 236), anchor="rm"); return im


def figure(d, x, y, s, a, b, hat):       # personatge de conte, dibuix propi
    d.polygon([(x - 14 * s, y), (x + 14 * s, y), (x + 7 * s, y - 34 * s), (x - 7 * s, y - 34 * s)], fill=a, outline=(60, 50, 50)); d.ellipse([x - 8 * s, y - 50 * s, x + 8 * s, y - 33 * s], fill=(240, 206, 178), outline=(60, 50, 50))
    d.polygon([(x - 10 * s, y - 46 * s), (x + 10 * s, y - 46 * s), (x + (hat - 1) * 6 * s, y - 68 * s)], fill=b, outline=(60, 50, 50))
    for k in (-1, 1): d.line([x + k * 6 * s, y, x + k * 7 * s, y + 13 * s], fill=(60, 50, 50), width=max(2, int(2 * s))); d.line([x + k * 7 * s, y - 27 * s, x + k * 18 * s, y - 14 * s], fill=(60, 50, 50), width=max(2, int(2 * s)))


INK = [((196, 52, 48), (60, 110, 180)), ((66, 128, 184), (228, 180, 60)), ((226, 176, 66), (150, 70, 140)), ((110, 150, 80), (200, 60, 60)), ((156, 96, 160), (90, 140, 90))]


def tex_stage():
    im = Image.new("RGB", (768, 160), (238, 236, 230)); d = ImageDraw.Draw(im)
    for x in (0, 256, 512, 765): d.line([x, 0, x, 160], fill=(190, 188, 182), width=2)
    for i in range(9): figure(d, 48 + i * 84, 122, 1.15 + .25 * (i % 2), *INK[i % 5], i % 3)
    return im


def tex_board(k):
    im = Image.new("RGB", (128, 256), (240, 238, 232)); d = ImageDraw.Draw(im); figure(d, 64, 204, 2.6, *INK[k], k % 3); d.rectangle([0, 0, 127, 255], outline=(170, 166, 160), width=3); return im


def tex_rubber(base):
    im = K.noise_img(256, 256, base, 9, 4); rnd = np.random.default_rng(1); px = im.load()
    for x, y in rnd.integers(0, 256, (1400, 2)): v = int(rnd.integers(-22, 26)); px[int(x), int(y)] = tuple(int(np.clip(c + v, 0, 255)) for c in base)
    return im


def tex_slab():         # soleres de formigó amb junts
    im = K.noise_img(512, 512, (178, 170, 158), 7, 7); d = ImageDraw.Draw(im)
    for k in (0, 256): d.line([k, 0, k, 512], fill=(140, 132, 122), width=3); d.line([0, k, 512, k], fill=(140, 132, 122), width=3)
    return im


def tex_deck():
    im = K.noise_img(256, 256, (52, 54, 58), 5, 4); d = ImageDraw.Draw(im)
    for k in range(0, 256, 64): d.line([k, 0, k, 256], fill=(34, 36, 40), width=3); d.line([0, k, 256, k], fill=(34, 36, 40), width=3)
    return im


def tex_bin():
    im = Image.new("RGB", (128, 96), (150, 156, 154)); d = ImageDraw.Draw(im)
    for x in range(0, 128, 8): d.line([x, 0, x, 96], fill=(128, 134, 132), width=3)
    d.rectangle([0, 0, 127, 95], outline=(58, 62, 68), width=8); d.rectangle([48, 26, 80, 68], fill=(120, 184, 190)); return im


def tex_leaves():
    im = K.noise_img(128, 128, (84, 122, 58), 12, 4); d = ImageDraw.Draw(im); rnd = np.random.default_rng(9)
    for _ in range(260): x, y = rnd.integers(0, 128, 2); c = int(rnd.integers(-26, 34)); d.ellipse([x, y, x + 6, y + 4], fill=(84 + c, 122 + c, 58 + c // 2))
    return im


MATS = {
    "mur": (K.noise_img(256, 256, (232, 228, 220), 6, 6), 5.0), "mural": (tex_mural(), None), "mural_text": (tex_quote(), None), "escenari": (tex_stage(), None), "tarima": (tex_deck(), 2.2), "plafo_cantell": ((120, 104, 90), 0),
    **{f"plafo{k}": (tex_board(k), None) for k in range(4)}, "cautxu_verd": (tex_rubber((74, 128, 98)), 3.0), "cautxu_vermell": (tex_rubber((170, 84, 66)), 3.0), "solera": (tex_slab(), 6.0), "formigo": (K.noise_img(256, 256, (176, 170, 160), 8, 5), 3.0),
    "metall": ((186, 190, 192), 0), "reixeta": ((214, 180, 92), 0), "fusta_fosca": ((92, 58, 46), 0), "ferro": ((70, 72, 76), 0), "fusta": ((160, 118, 78), 0), "escorca": (K.noise_img(64, 64, (128, 112, 94), 14, 3), .8), "fulles": (tex_leaves(), 2.2),
    "contenidor": (tex_bin(), None), "tapa": ((44, 46, 52), 0), "taronja": ((226, 88, 48), 0), "blanc": ((240, 240, 236), 0), "groc": ((232, 206, 72), 0), "vermell": ((206, 62, 54), 0), "blau": ((52, 104, 168), 0), "blau_clar": ((136, 170, 206), 0), "verd": ((132, 196, 74), 0), "verd_fosc": ((58, 128, 84), 0), "negre": ((40, 40, 44), 0),
}


def solid(name, ring, grow=.05): SOLID.append((name, Polygon([K.game(*p) for p in ring]).buffer(grow, join_style=2)))


def carpet(poly, mat, lift):
    """Terra que segueix el relleu: retalls de 3 m."""
    x0, y0, x1, y1 = poly.bounds; r = MATS[mat][1]
    for x in np.arange(np.floor(x0), x1, 3):
        for y in np.arange(np.floor(y0), y1, 3):
            c = poly.intersection(box(x, y, x + 3, y + 3))
            for g in getattr(c, "geoms", [c]):
                if g.geom_type != "Polygon" or g.area < .01: continue
                q = np.array(orient(g).exterior.coords)[:-1]; m = q.mean(0); pts = [(*m, gz(m) + lift)] + [(*p, gz(p) + lift) for p in q]; n = len(q)
                K.emit(mat, pts, [(0, i + 1, (i + 1) % n + 1) for i in range(n)], [((a - 471000) / r, (b - 4606000) / r) for a, b, _ in pts]) if g.convex_hull.area - g.area < .02 else _tri(g, mat, lift, r)


def _tri(g, mat, lift, r):
    from shapely.ops import triangulate
    for t in triangulate(g):
        if g.buffer(.001).contains(t): q = np.array(orient(t).exterior.coords)[:-1]; K.emit(mat, [(*p, gz(p) + lift) for p in q], ((0, 1, 2),), [((a - 471000) / r, (b - 4606000) / r) for a, b in q])


def ball(c, r, mat, squash=1.0, seed=None, sub=1):
    s = trimesh.creation.icosphere(subdivisions=sub, radius=1.0); v = s.vertices * (1 if seed is None else np.random.default_rng(seed).uniform(.86, 1.12, (len(s.vertices), 1))); pts = [np.array(c) + p * (r, r, r * squash) for p in v]
    K.emit(mat, pts, [tuple(f) for f in s.faces], [((p[0] + p[1]) / 2.2, p[2] / 2.2) for p in pts])


def tree(x, y, h, r, seed):
    c = O(x, y); g = gz(c); rnd = np.random.default_rng(seed); top = h * .42; beam((*c, g - .2), (*c, g + top), .26, .26, "escorca")
    for a in rnd.uniform(0, 1.2) + np.arange(4) * np.pi / 2: beam((*c, g + top - .15), (*(c + V(np.cos(a), np.sin(a)) * r * .5), g + h * .68), .11, .11, "escorca")
    ball((*c, g + h * .76), r * .8, "fulles", h * .24 / (r * .8), seed)
    for i, a in enumerate(rnd.uniform(0, 1.2) + np.arange(4) * np.pi / 2): ball((*(c + V(np.cos(a), np.sin(a)) * r * .52), g + h * (.64 + .05 * (i % 2))), r * .56, "fulles", .8, seed + i + 1)
    solid(f"arbre{seed}", [c + V(a, b) * .18 for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], 0)


def box_(w, u0, u1, d0, d1, z0, z1, mat, top=None):
    r = [V(*w.p(u, 0, d)[:2]) for u, d in ((u0, d1), (u1, d1), (u1, d0), (u0, d0))]; prism(r, z0, z1, mat, top=top); return r


def south():
    carpet(Polygon(P_((678.5, -114.0), (681.0, -110.6), (701.0, -103.6), (707.0, -108.5), (706.0, -118.0), (688.8, -125.4), (684.6, -125.4))), "solera", .045)
    A, B = P_((704.4, -118.45), (688.7, -125.35)); w = Wall(A, B); L = w.L; g = gz(A); H = 7.05                                                  # mur del mural: es mira des del nord
    r = box_(w, 0, L, -.35, 0, g - .5, g + H, "mur"); solid("mur", r); m = 10.6
    w.bar(.3, L - .3, g + 2.45, g + 6.98, .06, "ferro"); w.face(R(.33, m, g + 2.48, g + 6.95), "mural", d=.07, uv01=True); w.face(R(m, L - .33, g + 2.48, g + 6.95), "mural_text", d=.07, uv01=True); w.bar(-.03, L + .03, g + H, g + H + .08, .05, "formigo", d0=-.4)
    s = P_((686.9, -115.6), (689.0, -119.8), (692.9, -117.7), (691.0, -113.7)); prism(s, G - .3, G + .88, "blanc", top="tarima"); solid("escenari", s)                    # escenari
    for i in range(4): f = Wall(s[i], s[(i + 1) % 4]); f.face(R(.03, f.L - .03, G + .06, G + .84), "escenari", d=.015, uv01=True); f.bar(-.02, f.L + .02, G + .84, G + .92, .04, "tapa")
    for i, (x, y, h) in enumerate(((692.9, -113.2, 1.65), (693.9, -114.1, 2.05), (694.4, -115.6, 1.6), (694.9, -117.0, 1.9))):                  # plafons amb personatges
        c = O(x, y); t = V(.80, -.60) if i % 2 else V(.92, -.39); a, b = c - t * .5, c + t * .5; f = Wall(b, a); q = box_(f, 0, 1.0, -.05, 0, G, G + h, "plafo_cantell"); solid(f"plafo{i}", q)
        f.face(R(.02, .98, G + .02, G + h - .02), f"plafo{i}", d=.01, uv01=True); Wall(a, b).face(R(.02, .98, G + .02, G + h - .02), f"plafo{(i + 1) % 4}", d=.06, uv01=True)
        for u in (-.06, 1.0): box_(f, u, u + .08, -.09, .04, G - .1, G + h + .12, "plafo_cantell")
    for i, (x, y) in enumerate(((699.5, -116.9), (695.1, -120.3), (704.3, -115.4))):       # fanals de columna
        c = O(x, y); ring = lambda r: [c + V(np.cos(a), np.sin(a)) * r for a in np.linspace(0, 2 * np.pi, 9)[:-1]]; prism(ring(.13), G - .1, G + 3.5, "metall"); prism(ring(.12), G + 3.5, G + 5.0, "reixeta"); prism(ring(.14), G + 5.0, G + 5.06, "metall"); solid(f"fanal{i}", ring(.13), 0)
    for i, (x, y, a) in enumerate(((694.6, -110.9, -.35), (697.2, -112.0, 1.25))):         # bancs
        c = O(x, y); t = V(np.cos(a), np.sin(a)); f = Wall(c - t * .85, c + t * .85)
        for k in range(3): box_(f, 0, 1.7, k * .15, k * .15 + .12, G + .42, G + .46, "fusta_fosca")
        for k in range(2): box_(f, 0, 1.7, -.06, -.02, G + .58 + k * .16, G + .7 + k * .16, "fusta_fosca")
        for u in (.12, 1.52): box_(f, u, u + .06, -.04, .44, G + .36, G + .42, "ferro"); box_(f, u, u + .06, -.06, -.01, G, G + .86, "ferro"); box_(f, u, u + .06, .38, .44, G, G + .42, "ferro")
        solid(f"banc{i}", [V(*f.p(u, 0, d)[:2]) for u, d in ((0, .45), (1.7, .45), (1.7, -.06), (0, -.06))])
    for i, (x, y) in enumerate(((693.4, -111.6), (697.8, -110.1))): q = [O(x, y) + V(a, b) * .27 for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; prism(q, G, G + .5, "formigo"); solid(f"dau{i}", q)
    tree(702.5, -115.8, 5.2, 1.7, 40); tree(705.3, -112.6, 6.8, 2.5, 50); q = [O(681.9, -107.1) + V(a, b) * .75 for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; prism(q, G - .2, G + .5, "formigo"); tree(681.9, -107.1, 8.2, 3.2, 60); solid("jardinera", q)


def north():
    ring = Polygon(P_((673.4, -98.6), (680.2, -103.4), (700.4, -95.6), (693.6, -81.6), (690.8, -80.6), (672.0, -90.6))); carpet(ring, "cautxu_verd", .04)
    t = np.linspace(0, 1, 13); a0, a1, a2, a3 = P_((684.4, -101.4), (688.5, -96.0), (681.0, -93.6), (684.6, -87.0)); mid = [a0 * (1 - k) ** 3 + 3 * a1 * k * (1 - k) ** 2 + 3 * a2 * k * k * (1 - k) + a3 * k ** 3 for k in t]; carpet(LineString(mid).buffer(2.3, 6).union(Point(O(689.0, -95.6)).buffer(3.4, 8)).intersection(ring), "cautxu_vermell", .055)
    wl = Wall(*P_((672.2, -91.0), (692.8, -79.6))); q = box_(wl, 0, wl.L, -.12, .12, G - .4, G + 2.1, "mur"); wl.bar(-.02, wl.L + .02, G + 2.1, G + 2.18, .16, "formigo", d0=-.16); solid("tanca_nord", q)
    e = Wall(wl.p(0, 0, .13)[:2], wl.p(wl.L, 0, .13)[:2]); e.bar(8.4, 11.2, G + .75, G + 1.75, .03, "vermell"); e.bar(5.2, 7.2, G + .8, G + 1.8, .05, "fusta_fosca"); e.face(R(5.3, 7.1, G + .9, G + 1.7), "blanc", d=.055)
    m = Wall(*P_((681.2, -103.4), (700.6, -95.9))); q = box_(m, 0, 10.6, -.35, 0, G - .3, G + .55, "formigo"); q2 = box_(m, 10.6, m.L, -.9, 0, G - .3, G + .95, "formigo"); solid("mur_a", q); solid("mur_b", q2)
    cols = ("vermell", "groc", "blau", "verd_fosc", "blanc"); n = 0
    for j, (p, r) in enumerate((((673.6, -98.5), (680.6, -103.3)), ((672.2, -91.4), (673.5, -98.2)), ((693.0, -80.4), (696.6, -87.4)))):                  # tanca de fustes de colors
        f = Wall(*P_(p, r)); solid(f"tanca{j}", [V(*f.p(u, 0, d)[:2]) for u, d in ((0, .06), (f.L, .06), (f.L, -.06), (0, -.06))], 0)
        for h in (.22, .72): beam(f.p(0, G + h, 0), f.p(f.L, G + h, 0), .05, .06, "negre")
        for u in np.arange(.08, f.L - .1, .21): f.bar(u, u + .13, G + .08, G + .9, .055, cols[n % 5], d0=.025); f.bar(u, u + .13, G + .08, G + .9, .025, cols[n % 5], d0=.055); n += 1
    for i, (x, y, h, r) in enumerate(((681.6, -98.4, 7.6, 2.9), (685.5, -96.9, 7.6, 2.8), (691.0, -94.8, 7.4, 2.8), (697.0, -91.0, 7.0, 2.7), (677.0, -93.6, 7.8, 2.8), (679.4, -89.6, 7.4, 2.5), (685.6, -86.6, 7.8, 2.8), (691.6, -84.4, 7.6, 2.7))): tree(x, y, h, r, 100 + i * 10)
    # estructura de jocs: torre amb plafons, sostre i tobogan
    c = O(679.9, -94.8); t_ = V(.88, .47); f = Wall(c - t_ * 2.4, c + t_ * 2.4)
    for u in (0, 1.6, 3.2, 4.8):
        for d in (0, 1.4): beam(f.p(u, G, d), f.p(u, G + (2.9 if 1 < u < 4 else 2.3), d), .09, .09, "verd_fosc")
    box_(f, 1.6, 3.2, 0, 1.4, G + 1.1, G + 1.2, "fusta"); f.bar(.1, 1.5, G + .5, G + 1.7, 1.45, "vermell", d0=1.4); f.bar(1.7, 3.1, G + 1.2, G + 2.2, 1.45, "blau_clar", d0=1.4); f.bar(3.3, 4.7, G + .4, G + 1.5, 1.45, "verd", d0=1.4); f.bar(1.7, 3.1, G + 1.2, G + 1.9, -.02, "groc", d0=-.07)
    top = f.p(2.4, G + 3.6, .7); q = [f.p(u, G + 2.85, d) for u, d in ((1.4, -.2), (3.4, -.2), (3.4, 1.6), (1.4, 1.6))]
    for i in range(4): K.emit("blau_clar", [q[i], q[(i + 1) % 4], top], ((0, 1, 2), (0, 2, 1)))
    for h in np.arange(.3, 2.2, .35): beam(f.p(0, G + h, 0), f.p(1.6, G + h, 0), .04, .04, "blau")
    for o, k in ((0, 1), (.03, -1)):                                                       # tobogan groc
        s = [f.p(3.2, G + 1.15 - o, .35), f.p(3.2, G + 1.15 - o, .95), f.p(5.9, G + .2 - o, .95), f.p(5.9, G + .2 - o, .35)]; quad("groc", *s[::k]) if k > 0 else quad("groc", *s[::-1])
    for d in (.35, .95): beam(f.p(3.2, G + 1.3, d), f.p(5.9, G + .35, d), .06, .3, "groc")
    solid("joc", [V(*f.p(u, 0, d)[:2]) for u, d in ((0, 1.45), (5.9, 1.45), (5.9, -.1), (0, -.1))])
    # cúpula verda de grimpar, balancí i caseta
    c = O(688.3, -95.4)
    for i in range(6):
        a = i * np.pi / 3; n0, s0 = V(np.cos(a), np.sin(a)), V(-np.sin(a), np.cos(a)); g = lambda d, s, h: (*(c + n0 * d + s0 * s), G + h)
        pts = [g(1.25, -.62, 0), g(1.25, -.28, 0), g(1.0, -.2, .45), g(1.0, .2, .45), g(1.25, .28, 0), g(1.25, .62, 0), g(.82, .42, .85), g(.62, 0, 1.12), g(.82, -.42, .85)]; tr = [(0, 1, 2), (0, 2, 8), (8, 2, 7), (2, 3, 7), (3, 6, 7), (3, 5, 6), (3, 4, 5)]; K.emit("verd", pts, tr + [x[::-1] for x in tr])
    solid("cupula", [c + V(np.cos(a), np.sin(a)) * 1.2 for a in np.arange(6) * np.pi / 3])
    c = O(683.6, -98.6); beam((*(c - (1.3, -.3)), G + .5), (*(c + (1.3, -.3)), G + .5), .16, .12, "fusta"); beam((*c, G), (*c, G + .5), .2, .2, "fusta_fosca"); [beam((*(c + V(1.3, -.3) * k), G + .55), (*(c + V(1.3, -.3) * k), G + .95), .3, .08, "fusta_fosca") for k in (-.85, .85)]; solid("balanci", [c + V(a, b) for a, b in ((-1.3, .2), (-1.3, .4), (1.3, -.2), (1.3, -.4))])
    c = O(693.6, -92.6); h = [c + V(a, b) for a, b in ((-.8, -.7), (.8, -.7), (.8, .7), (-.8, .7))]; solid("caseta", h); zt = G + 1.25
    for i in range(4):
        w = Wall(h[i], h[(i + 1) % 4]); out = R(0, w.L, G, zt) if i % 2 == 0 else Polygon([(0, G), (w.L, G), (w.L, zt), (w.L / 2, zt + .5), (0, zt)]); w.wall(out, "groc" if i != 1 else "taronja", [(R(w.L / 2 - .3, w.L / 2 + .3, G + (.5 if i != 1 else .02), G + 1.05), .06, "verd_fosc")])
    for k, (a, b) in enumerate(((0, 1), (2, 3))):
        p, q = h[a], h[b]; o = V(0, -.15 if k == 0 else .15); x = V(.12 if k == 0 else -.12, 0); m0, m1 = V(q[0], c[1]) + x, V(p[0], c[1]) - x; pts = [(*(p + o - x), zt - .08), (*(q + o + x), zt - .08), (*m0, zt + .55), (*m1, zt + .55)]; quad("fusta_fosca", *pts); quad("fusta_fosca", *pts[::-1])
    c = O(685.1, -99.9); prism([c + V(np.cos(a), np.sin(a)) * .11 for a in np.linspace(0, 2 * np.pi, 9)[:-1]], G, G + 3.6, "metall"); solid("tub", [c + V(a, b) * .11 for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], 0)          # pal de l'aigua


def bins():             # contenidors del c. Jovara
    w = Wall(*P_((691.3, -103.3), (700.7, -99.6))); n = 6; s = w.L / n
    for i in range(n):
        a, b = i * s + .03, (i + 1) * s - .03; box_(w, a, b, -1.35, 0, G, G + 1.05, "ferro"); w.face(R(a, b, G + .05, G + 1.02), "contenidor", d=.01, uv01=True); q = [w.p(u, G + h, d) for u, d, h in ((a, .06, 1.05), (b, .06, 1.05), (b, -.65, 1.42), (a, -.65, 1.42), (b, -1.4, 1.1), (a, -1.4, 1.1))]
        quad("tapa", q[0], q[1], q[2], q[3]); quad("tapa", q[3], q[2], q[4], q[5]); K.emit("tapa", [q[0], q[3], q[5], q[1], q[2], q[4]], ((0, 1, 2), (3, 5, 4)))
    solid("contenidors", [V(*w.p(u, 0, d)[:2]) for u, d in ((0, .05), (w.L, .05), (w.L, -1.4), (0, -1.4))])
    q = box_(w, -1.5, -.7, -.85, -.1, G, G + 1.6, "taronja"); w.bar(-1.3, -.9, G + .75, G + 1.35, -.09, "blanc", d0=-.1); solid("roba", q)


def main():
    sc = trimesh.load(K.GLB); foot = json.load(open(K.JSON)); own = re.compile(r"^Hero_%s_" % NAME)
    for node in [n for n in sc.graph.nodes_geometry if own.match(n)]: sc.graph.transforms.remove_node(node)
    for g in [g for g in sc.geometry if own.match(g)]: sc.geometry.pop(g)
    K.MATS.clear(); K.MATS.update(MATS); K.buf.clear(); K.buf.update({k: ([], [], []) for k in MATS}); south(); north(); bins(); n = K.add_meshes(sc, NAME, srgb=True)
    r2 = lambda g: [[round(x, 2), round(y, 2)] for x, y in g.exterior.coords[:-1]]
    foot["footprints"] = [f for f in foot["footprints"] if not f["name"].startswith(NAME)] + [{"name": f"{NAME}_{k}", "polygon": r2(p), "solid": r2(p)} for k, p in SOLID]
    sc.export(K.GLB); json.dump(foot, open(K.JSON, "w"), indent=1); print(f"Plaça Vicenç Ferrer: {n} triangles, {len(SOLID)} obstacles. GLB {os.path.getsize(K.GLB) // 1024} KB")


if __name__ == "__main__":
    main()
