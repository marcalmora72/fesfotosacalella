#!/usr/bin/env python3
"""
Els hotels de Garbí: Amaika, Les Palmeres, Maritim i Garbí. Blocs de vacances dels anys seixanta, amb galeries corregudes de baranes de vidre
o de ferro, piscines i palmeres.

Fonts (vegeu README.md): plantes del Catastro INSPIRE 1269201, 1269504, 1269503 i 1269502 (DG7016N) i d'OpenStreetMap (ODbL); piscines i
terrats de l'ortofoto; façanes i alçades mesurades amb vistes públiques de Google Maps (2014-2025) i la planta (±0,5 m), només com a
referència visual. Els rètols són lletres pròpies, sense logotips.
PROVISIONAL: façanes del darrere, plantes baixes tapades per murs i arbres, i interiors de les piscines.

Ús (es pot tornar a executar):  python blender/heroes/hotels_garbi.py
"""
import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import Polygon
import cementiri as CE
import llobet_guri as K
import placa_ferrer as PF
from club_nautic import washingtonia
from desa import desa
from hospital import write
from llobet_guri import R, V, Wall, beam, prism, quad

P = lambda *q: [V(471000 + x, 4606000 + y) for x, y in q]
gz = lambda p: float(K.ground((float(p[0]), float(p[1]))))


def tex_room(wall, frame, glass, n=2, door=.62, curtain=(214, 208, 196)):
    """Una habitació per repetició: paret, vidriera de `n` fulles i una cortina."""
    im = K.noise_img(128, 112, wall, 4, 4).convert("RGB"); g = ImageDraw.Draw(im); w = int(128 * door); x0 = (128 - w) // 2; g.rectangle([x0, 22, x0 + w, 111], fill=frame)
    for i in range(n):
        a, b = x0 + 3 + i * (w - 3) // n, x0 + (i + 1) * (w - 3) // n; g.rectangle([a, 25, b, 109], fill=glass); g.polygon([(a, 80), (a, 50), (b, 28), (b, 58)], fill=tuple(min(255, c + 26) for c in glass))
        if i == 0: g.rectangle([a, 25, a + (b - a) // 2, 109], fill=curtain); [g.line([x, 25, x, 109], fill=tuple(c - 18 for c in curtain)) for x in range(a, a + (b - a) // 2, 4)]
    return im


def tex_small(wall):                 # paret cega amb una finestreta
    im = K.noise_img(128, 112, wall, 4, 4).convert("RGB"); g = ImageDraw.Draw(im); g.rectangle([52, 30, 76, 66], fill=(236, 236, 232)); g.rectangle([55, 33, 73, 63], fill=(70, 86, 96)); return im


def tex_glassrail(c, n=3):
    im = Image.new("RGB", (128, 64), c); g = ImageDraw.Draw(im); g.rectangle([0, 34, 128, 64], fill=tuple(int(v * .9) for v in c)); g.polygon([(20, 64), (60, 0), (84, 0), (44, 64)], fill=tuple(min(255, v + 14) for v in c))
    for i in range(n): g.rectangle([i * 128 // n, 0, i * 128 // n + 3, 64], fill=(236, 236, 232))
    return im


def tex_cane():
    im = Image.new("RGB", (128, 64), (74, 60, 50)); g = ImageDraw.Draw(im); rnd = np.random.default_rng(2)
    for x in range(0, 128, 3): v = int(rnd.integers(-14, 20)); g.line([x, 0, x + int(rnd.integers(-1, 2)), 64], fill=(92 + v, 76 + v, 62 + v), width=2)
    return im


def tex_slabs():                     # aplacat de pedra en filades, de to cru a ocre
    im = K.noise_img(256, 256, (206, 188, 158), 6, 4).convert("RGB"); g = ImageDraw.Draw(im); rnd = np.random.default_rng(11); cs = [(214, 198, 170), (196, 180, 158), (208, 172, 124), (188, 176, 160), (222, 206, 178)]
    for j in range(8):
        x = -int(rnd.integers(0, 40))
        while x < 256: w = int(rnd.integers(40, 80)); g.rectangle([x + 1, j * 32 + 1, x + w - 1, j * 32 + 30], fill=cs[int(rnd.integers(0, 5))]); x += w
    return im


n_ = lambda c, a=4: (K.noise_img(256, 256, c, a, 5), 5.0)
COMU = {
    "terrat": (K.noise_img(256, 256, (188, 170, 150), 8, 5), 4.0), "blanc": n_((238, 236, 230)), "vidre": ((66, 82, 92), 0), "fosc": ((46, 44, 46), 0), "aigua": ((58, 162, 206), 0), "vora": ((232, 226, 212), 0), "gespa": (K.noise_img(128, 128, (112, 142, 74), 12, 3), 2.0), "pati": (K.noise_img(256, 256, (206, 176, 150), 7, 4), 4.0),
    "tronc": CE.MATS["tronc"], "palma": CE.MATS["palma"], "palla": CE.MATS["palla"], "fulles": PF.MATS["fulles"], "escorca": PF.MATS["escorca"], "tendal": ((60, 110, 170), 0), "metall": ((226, 226, 222), 0),
}


def grid(w, mat, u0, u1, z0, z1, bay, fh, d=0.0):      # paret amb una textura per habitació
    n, m = max(1, round((u1 - u0) / bay)), max(1, round((z1 - z0) / fh)); K.emit(mat, [w.p(u0, z0, d), w.p(u1, z0, d), w.p(u1, z1, d), w.p(u0, z1, d)], [(0, 1, 2), (0, 2, 3)], [(0, 0), (n, 0), (n, m), (0, m)])


def gallery(w, u0, u1, zs, d, slab, rail, hr=1.0, part=None, bay=3.4, bars=False, th=.22, up=.0):
    """Galeria correguda a cada pis de `zs`: llosa, barana (vidre o ferro) i envans entre habitacions."""
    for z in zs:
        w.bar(u0, u1, z - th, z + up, d, slab); b = z + up
        for a, c, o in ((w.p(u0, b, d - .05), w.p(u1, b, d - .05), 1), (w.p(u0, b, .0), w.p(u0, b, d - .05), 1), (w.p(u1, b, d - .05), w.p(u1, b, .0), 1)):
            a, c = np.array(a), np.array(c); l = np.linalg.norm(c - a); t = (c - a) / l; H = V(0, 0, hr)
            if bars:
                for h in (.1, hr): beam(a + V(0, 0, h), c + V(0, 0, h), .05, .05, rail)
                for x in np.arange(.12, l, .24): s = t * .013; q = [a + t * x - s + V(0, 0, .1), a + t * x + s + V(0, 0, .1), a + t * x + s + H, a + t * x - s + H]; quad(rail, *q); quad(rail, *q[::-1])
            else:
                n = max(1, round(l / bay)); q = [a + V(0, 0, .08), c + V(0, 0, .08), c + H, a + H]; uv = [(0, 0), (n, 0), (n, 1), (0, 1)]; K.emit(rail, q, [(0, 1, 2), (0, 2, 3), (0, 2, 1), (0, 3, 2)], uv); beam(a + H, c + H, .06, .05, "metall")
        if part: n = max(1, round((u1 - u0) / bay)); [w.bar(u0 + (u1 - u0) * i / n - .04, u0 + (u1 - u0) * i / n + .04, b, b + 1.9, d - .15, part) for i in range(1, n)]


def roof(ring, top, mat, h=.9, coping="metall"):
    prism(ring, top - .1, top - .05, "terrat")
    for a, b in zip(ring, ring[1:] + ring[:1]): w = Wall(a, b); w.face(R(0, w.L, top - .1, top + h), mat); w.bar(0, w.L, top + h, top + h + .08, .05, coping, d0=-.25); K.quad(mat, w.p(w.L, top - .1, -.2), w.p(0, top - .1, -.2), w.p(0, top + h, -.2), w.p(w.L, top + h, -.2))


def box(r, z0, z1, mat, top="terrat"): g = Polygon(r); prism(r if g.exterior.is_ccw else r[::-1], z0, z1, mat, top=top)


def pool(ring, z):
    g = Polygon(ring); f = lambda x: [V(*q) for q in (x.exterior.coords[:-1] if x.exterior.is_ccw else x.exterior.coords[:0:-1])]; prism(f(g.buffer(.5)), z - 1, z + .08, "vora"); prism(f(g), z, z + .1, "aigua")
    c = np.array(g.centroid.coords[0]); d = V(g.bounds[2] - g.bounds[0], g.bounds[3] - g.bounds[1]) / 2
    for i in range(6):                              # gandules i para-sols a la vora
        a = i * 1.05 + .4; p = c + V(np.cos(a), np.sin(a)) * (d + 1.7); t = V(-np.sin(a), np.cos(a)); beam((*(p - t * .9), z + .3), (*(p + t * .5), z + .3), .6, .07, "metall")
        if i % 2: q = p + t * 1.3; beam((*q, z), (*q, z + 2.3), .06, .06, "metall"); m = [np.array([*(q + V(np.cos(k * np.pi / 4), np.sin(k * np.pi / 4)) * 1.2), z + 2.05]) for k in range(8)]; K.emit("tendal", [np.array([*q, z + 2.5])] + m, [(0, 1 + k, 1 + (k + 1) % 8) for k in range(8)] + [(0, 1 + (k + 1) % 8, 1 + k) for k in range(8)], [(0, 0)] * 9)


def wall_line(name, pts, h, mat, th=.14, top=None, solid=True):
    for i, (p, q) in enumerate(zip(pts, pts[1:])):
        l = np.linalg.norm(q - p); t = (q - p) / l; s = V(-t[1], t[0]) * th; m = max(1, round(l / 6))
        for j in range(m): x, y = p + t * l * j / m, p + t * l * (j + 1) / m; g = max(gz(x), gz(y)); prism([x - s, y - s, y + s, x + s], min(gz(x), gz(y)) - .5, g + h, mat, top=top or mat)
        if solid: PF.solid(f"{name}_mur{i}", [p - s, q - s, q + s, p + s], 0)


def palms(ps): [washingtonia(P((x, y))[0], h) for x, y, h in ps]


def bushes(ps, r=.8):
    for i, (x, y) in enumerate(ps): p = P((x, y))[0]; PF.ball((*p, gz(p) + r * .7), r, "fulles", .9, seed=i)


# ---------------------------------------------------------------- Amaika
AMK = P((126.9, 753.8), (179.6, 777.3), (187.6, 764.6), (198.2, 771.3), (187.4, 788.5), (182.8, 787.2), (169.3, 781.2), (168.5, 783.0), (153.8, 776.4), (151.3, 782.0), (125.6, 770.6), (128.9, 763.2), (123.7, 760.9))
AMK_POOL = P((151.8, 752.0), (149.6, 751.6), (147.6, 752.6), (146.6, 754.6), (147.2, 756.4), (152.0, 758.3), (156.3, 760.1), (158.4, 760.0), (160.3, 755.7))


def amaika():
    g = 6.2; z1, z2, fh, n = g + 3.6, g + 6.9, 2.85, 9; top = z2 + n * fh; zs = [z2 + i * fh for i in range(n)]; ws = [Wall(a, b) for a, b in zip(AMK, AMK[1:] + AMK[:1])]
    for i, w in enumerate(ws):
        w.face(R(0, w.L, 4.6, z2), "granolit")
        if i in (0, 1, 3): grid(w, "hab", 0, w.L, z2, top, 3.45, fh); gallery(w, .15, w.L - (1.3 if i == 0 else .15), zs, 1.25, "llosa", "vidre_rosa", part="llosa", bay=3.45, up=.12); w.bar(0, w.L, top - .15, top + .1, 1.25, "llosa")
        elif i == 2: w.face(R(0, w.L, z2, top), "formigo_liso"); [w.bar(0, w.L, z, z + .03, .01, "junt") for z in zs[1::2]]
        elif w.L > 9: grid(w, "hab", 0, w.L, z2, top, 3.45, fh)
        else: w.face(R(0, w.L, z2, top), "formigo_liso")
    grid(ws[0], "finestral", 1, 33, z1 + .3, z2 - .3, 4.0, 2.7, .03); grid(ws[4], "finestral", .5, ws[4].L - .5, z1 + .3, z2 - .3, 4, 2.7, .03) if ws[4].L > 5 else None; ws[3].face(R(1, ws[3].L - 1, g + .3, z1 - .4), "vidre", d=.03)
    roof(AMK, top, "formigo_liso", .7); q = P((150, 768), (159, 772), (156.4, 777.6), (147.6, 773.6)); box(q, top, top + 2.9, "formigo_liso")
    pod = P((158.6, 765.3), (162.5, 767.0), (161.7, 768.7), (168.0, 771.6), (171.1, 764.7), (172.3, 764.5), (178.9, 762.9), (185.1, 766.9), (178.5, 777.3), (157.4, 767.9)); pod = pod if Polygon(pod).exterior.is_ccw else pod[::-1]
    prism(pod, 4.8, z2, "granolit", top="terrat"); PF.solid("Heroi_HotelAmaika_podi", pod, 0)
    for a, b in zip(pod, pod[1:] + pod[:1]):
        w = Wall(a, b)
        if w.L > 5: grid(w, "finestral", .6, w.L - .6, z1 + .3, z2 - .3, 3.4, 2.7, .03)
        w.bar(0, w.L, z2, z2 + .9, .03, "vidre_pla")
    pool(AMK_POOL, 6.3); street = P((126.5, 742.9), (146.0, 750.2), (168.0, 757.6), (189.5, 763.8)); wall_line("Heroi_HotelAmaika", street, .85, "granolit"); wall_line("Heroi_HotelAmaika", street, 2.1, "canya", .05, solid=False)
    wall_line("Heroi_HotelAmaika_p", P((126.5, 742.9), (124.2, 752.2)), 1.9, "granolit"); PF.carpet(Polygon(P((126.9, 743.5), (146, 750.6), (168, 758), (187, 763.6), (179.6, 776.8), (127, 753.4))), "pati", .06)
    palms([(170.5, 760.6, 11), (173.2, 762.0, 12.5), (180.0, 763.2, 7.5), (139.5, 750.0, 8)]); bushes([(164, 758.8), (166, 760.4), (176.6, 761.6), (183.4, 763.4), (131, 747), (134, 748.6)], .95)


# ---------------------------------------------------------------- Les Palmeres
PAL = P((138.0, 731.3), (141.9, 721.2), (206.8, 746.6), (202.8, 756.7))


def palmeres():
    g = 5.6; z1, fh, n = g + 4.0, 2.85, 4; top = z1 + n * fh; zs = [z1 + i * fh for i in range(n)]; w0, s, e, no = (Wall(a, b) for a, b in zip(PAL, PAL[1:] + PAL[:1])); L = no.L
    for w in (w0, s, e, no): w.face(R(0, w.L, 4.6, top), "crema")
    groups = [(5.8, 14.2), (16.6, 21.3), (23.8, 32.2), (34.6, 39.3), (41.8, 50.2), (52.6, 57.3), (59.6, 65.6)]
    for w, rev in ((no, True), (s, False)):
        gs = [(L - b, L - a) for a, b in groups] if rev else groups
        for a, b in gs: grid(w, "hab", a + .15, b - .15, z1, top - .35, 4.1, (top - .35 - z1) / n, .02); gallery(w, a, b, zs, 1.35, "teula", "blanc_ferro", bars=True, part="crema" if b - a > 6 else None, bay=4.2, th=.18)
        for a in [gs[0][0] - 1.1] + [b + 1.15 for _, b in gs]: [(w.face(R(a - .35, a + .35, z + 1.0, z + 2.0), "vidre", d=.02), w.bar(a - .42, a + .42, z + .93, z + 1.0, .07, "teula")) for z in zs]
        grid(w, "finestral", 6, L - 6, g + .5, z1 - .6, 4.0, 3, .03)
    for a, b in ((.6, 4.9), (7.2, 10.35)): grid(w0, "hab", a + .2, b - .2, z1, top - .35, 4, (top - .35 - z1) / n, .02); gallery(w0, a, b, zs, 1.3, "teula", "blanc_ferro", bars=True, th=.18)
    for z in zs: w0.face(R(5.65, 6.6, z + .05, z + 2.2), "vidre", d=.02); gallery(w0, 5.6, 6.65, [z], .15, "teula", "blanc_ferro", bars=True, th=.05)
    grid(w0, "finestral", .8, w0.L - .8, g + .4, z1 - .7, 3.2, 3, .03); w0.bar(.2, w0.L - .2, z1 - .55, z1 - .35, 1.6, "blanc"); write(w0, "HOTEL LES PALMERES", .75, top + .1, .62, .12, "retol")
    [e.face(R(u, u + .8, z + .3, z + 2.2), "vidre", d=.02) for u in (4.6,) for z in zs]; roof(PAL, top, "crema", .85, "teula"); t = (PAL[2] - PAL[1]) / np.linalg.norm(PAL[2] - PAL[1]); m = (PAL[0] - PAL[1]) / np.linalg.norm(PAL[0] - PAL[1])
    f = lambda a, b: PAL[1] + t * a + m * b; box([f(28, 3.4), f(35, 3.4), f(35, 7.6), f(28, 7.6)], top, top + 2.6, "crema"); q = [f(58.5, 2), f(66.5, 2), f(66.5, 7), f(58.5, 7)]; box(q, top, top + .5, "blanc", "aigua")          # piscina del terrat
    # cafeteria de l'extrem de llevant i mur de pedra
    r = [V(*e.p(-.0, 0, 0)[:2]), V(*e.p(0, 0, 3.6)[:2]), V(*e.p(e.L + 1.6, 0, 3.6)[:2]), V(*e.p(e.L + 1.6, 0, 0)[:2])]; box(r, 4.6, g + .9, "lila"); box(r, g + .9, g + 2.7, "vidre"); [grid(Wall(x, y), "cafe", 0, np.linalg.norm(y - x), g + .9, g + 2.7, 1.5, 1.8, .03) for x, y in zip(r, r[1:])]; box([V(*e.p(u, 0, d)[:2]) for u, d in ((-.2, 0), (-.2, 3.9), (e.L + 1.9, 3.9), (e.L + 1.9, 0))], g + 2.7, g + 3.1, "blanc"); PF.solid("Heroi_HotelPalmeres_cafe", r, 0)
    wall_line("Heroi_HotelPalmeres", P((166, 744.4), (133.6, 731.9), (139.9, 716.0), (141.6, 711.0)), 2.3, "aplacat", .16, "vora"); PF.carpet(Polygon(P((134.2, 731.6), (140.2, 716.4), (154, 721), (166, 728), (141.9, 721.2), (138, 731.3), (166, 742))).buffer(0), "pati", .06)
    pool(P(*[(156.6 + 2.0 * np.cos(a), 720.9 + 1.7 * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 11)[:-1]]), 5.6); palms([(137.0, 722.0, 7), (152.0, 740.6, 6.5), (176.5, 749.6, 8)]); bushes([(170, 747), (172, 747.8), (181, 751.6), (184, 752.6), (187, 753.8), (137, 724.6)])


# ---------------------------------------------------------------- Maritim
MAR = P((147.1, 689.8), (149.1, 690.5), (153.5, 691.2), (157.9, 690.6), (161.2, 689.4), (164.4, 687.0), (166.3, 684.7), (167.7, 681.7), (170.1, 682.8), (171.3, 680.1), (178.2, 683.4), (174.2, 691.4), (172.7, 693.6), (169.9, 696.4), (167.3, 701.2), (175.8, 705.4), (170.7, 716.2), (168.3, 717.3), (166.6, 716.7), (153.3, 710.5), (143.1, 705.7), (137.1, 702.9), (142.2, 692.5), (143.0, 688.0))


def maritim():
    g = 5.05; z1, fh, n = g + 4.7, 3.0, 7; top = z1 + n * fh; zs = [z1 + i * fh for i in range(n)]; ws = [Wall(a, b) for a, b in zip(MAR, MAR[1:] + MAR[:1])]
    for i, w in enumerate(ws):
        w.face(R(0, w.L, 4.3, z1), "blanc")
        if i <= 6: grid(w, "hab", 0, w.L, z1, top, 3.6, fh); gallery(w, -.02, w.L + .02, zs, 1.35, "blanc", "vidre_blau", bay=3.4, th=.2); w.face(R(0.05, w.L - .05, g + .4, z1 - 1), "vidre", d=.03)
        elif i in (15, 10, 21): grid(w, "hab", 0, w.L, z1, top, 3.6, fh); gallery(w, .3, w.L - .3, zs, 1.3, "blanc", "vidre_blau", part="blanc", bay=3.6, th=.2)
        elif i in (18, 19, 20): grid(w, "xic", 0, w.L, z1, top, 3.3, fh)
        else: w.face(R(0, w.L, z1, top), "blanc")
    gb = ws[9]; [gb.face(R(5.7, 6.3, z + 1.0, z + 2.0), "vidre", d=.02) for z in zs]
    for i, c in enumerate("MARITIM"): write(gb, c, 3.15 if c != "I" else 3.4, top - 1.6 - i * 1.55, 1.1, .14, "retol")
    write(ws[21], "HOTEL MARITIM", 1.0, top + .25, .8, .12, "retol"); roof(MAR, top, "blanc", 1.15)
    lift = ws[22]; a = [V(*lift.p(u, 0, d)[:2]) for u, d in ((.8, 2.3), (3.3, 2.3), (3.3, 0), (.8, 0))]; box(a, 4.3, top + 3.0, "fosc", "terrat"); box([V(*lift.p(u, 0, d)[:2]) for u, d in ((3.4, .35), (4.5, .35), (4.5, 0), (3.4, 0))], 4.3, top, "gelosia"); PF.solid("Heroi_HotelMaritim_ascensor", a, 0)
    box(P((157, 698.5), (163, 697.2), (165.4, 703.0), (159.6, 706.0)), top, top + 2.8, "blanc")
    # piscina i cossos baixos del passeig
    pool(P((151.6, 681.3), (150.4, 680.9), (149.3, 679.9), (149.0, 678.2), (149.8, 676.6), (150.9, 675.6), (153.6, 674.7), (157.4, 673.4), (159.3, 673.1), (160.8, 674.3), (161.0, 676.6), (159.2, 679.0), (156, 680.8)), 5.1)
    r = P((163.8, 671.8), (175.6, 677.5), (172.6, 680.0), (171.3, 680.1), (167.7, 681.7), (160.6, 678.4)); box(r, 4.3, g + 2.9, "blanc"); w = Wall(r[0], r[1]); grid(w, "persiana", .2, w.L - .2, g, g + 2.6, 2.4, 2.6, .03); w.bar(-.1, w.L + .1, g + 2.75, g + 3.25, .5, "teula_blava"); PF.solid("Heroi_HotelMaritim_baix", r, 0)
    wall_line("Heroi_HotelMaritim", P((163.6, 671.6), (148.4, 668.6), (143.4, 679.0), (141.0, 687.6)), 1.5, "blanc", .12); PF.carpet(Polygon(P((163.6, 672), (148.8, 669), (143.8, 679), (141.5, 687.4), (147, 689.6), (153.5, 691), (161, 689.2), (167.4, 682), (160.6, 678.4))), "pati", .06); bushes([(145.4, 679.4), (144.6, 681.8), (143.9, 684.0), (147.0, 673.6), (148.2, 671.0)]); palms([(146.4, 676.6, 7)])


# ---------------------------------------------------------------- Garbí
GAR = P((183.5, 692.0), (210.9, 704.9), (204.8, 717.6), (183.2, 707.3), (185.6, 702.1), (180.0, 699.4))


def garbi():
    g = 5.0; z1, fh, n = g + 5.0, 2.88, 7; top = z1 + n * fh; zs = [z1 + i * fh for i in range(n)]; ws = [Wall(a, b) for a, b in zip(GAR, GAR[1:] + GAR[:1])]
    for i, w in enumerate(ws):
        w.face(R(0, w.L, 4.3, z1), "blanc")
        if i in (0, 2): grid(w, "hab", 0, w.L, z1, top, 2.75, fh); gallery(w, -.5 if i == 0 else 0, w.L + (.5 if i == 0 else 0), zs, 1.35, "rajola", "fosc", bars=True, part="gris", bay=2.75, th=.34)
        else: w.face(R(0, w.L, z1, top), "crema")
    e = ws[1]; [e.face(R(u, u + .45, z + 1.1, z + 1.7), "vidre", d=.02) for u in (4.2, 7.0) for z in zs]; [(e.face(R(10.4, 11.9, z + .3, z + 2.3), "vidre", d=.02), e.bar(10.3, 12.0, z + .9, z + .96, .1, "fosc")) for z in zs]
    f = ws[0]; f.bar(0, f.L + .9, z1 - .85, z1, 2.6, "rajola"); write(f, "HOTEL GARBÍ", 10.6, z1 - .66, .48, 2.64, "blanc_pla"); grid(f, "finestral", 11.5, f.L - .4, g + 1.1, z1 - 1.2, 2.9, 2.8, .03); f.face(R(6.4, 10.6, g + 1.1, z1 - 1.0), "vidre", d=.03)
    for k in range(7): f.bar(6.4, 10.9, 4.3, g + 1.1 - k * .155, 1.4 + k * .3, "pati", d0=0)
    f.bar(10.9, f.L, 4.3, g + 1.1, 1.3, "blanc"); roof(GAR, top, "crema", .8); q = P((188, 698), (196, 701.8), (193.6, 706.8), (186.6, 703.6)); box(q, top, top + 2.9, "blanc")
    # terrassa: plafons granats, franja blanca i cornisa negra
    r = P((184.2, 681.7), (194.6, 686.6), (191.2, 693.8), (190.2, 695.1), (183.5, 692.0), (180.6, 696.0), (177.9, 694.9)); box(r, 4.3, g + 4.0, "blanc"); box(r, g + 4.0, g + 4.88, "rajola"); PF.solid("Heroi_HotelGarbi_terrassa", r, 0)
    for i, (a, b) in enumerate(((0, 1), (1, 2), (6, 0))):
        w = Wall(r[a], r[b]); m = max(1, round(w.L / 1.15)); w.face(R(0, w.L, 4.3, g + 3.1), "granat", d=.04); w.bar(-.08, w.L + .08, g + 3.98, g + 4.9, .1, "rajola"); [w.bar(w.L * k / m - .02, w.L * k / m + .02, g, g + 3.1, .06, "fosc") for k in range(m + 1)]
        if i == 0: write(w, "TERRASSA GARBÍ", 1.7, g + 4.16, .52, .14, "blanc_pla")
    # tanca ondulada de formigó amb plafons fumats, piscina i verd
    a, b = P((196.4, 687.6), (219.4, 698.2)); w = Wall(a, b); m = 9; s = w.L / m; ho = [K.seg_arch(k * s + .3, (k + 1) * s - .3, g + .35, g + 1.75, .3).intersection(R(0, w.L, g, g + 1.6)) for k in range(m)]
    ring = Polygon([(0, 4.3), (w.L, 4.3)] + [(w.L * (1 - x), g + 1.72 + .1 * np.cos(x * m * 2 * np.pi)) for x in np.linspace(0, 1, 55)])
    for d, sg in ((0, 1), (-.22, -1)): w.face(ring, "tanca", ho, d=d) if sg > 0 else K.emit("tanca", [w.p(0, 4.3, d), w.p(w.L, 4.3, d), w.p(w.L, g + 1.6, d), w.p(0, g + 1.6, d)], [(0, 2, 1), (0, 3, 2)], [(0, 0), (8, 0), (8, 1), (0, 1)])
    [w.face(o, "fumat", d=-.1) for o in ho]; PF.solid("Heroi_HotelGarbi_tanca", [a, b, b - V(*w.n) * .22, a - V(*w.n) * .22], 0)
    pool(P((201.6, 695.6), (203.4, 692.0), (213.6, 696.8), (211.8, 700.6)), 5.05); PF.carpet(Polygon(P((196.6, 688), (219, 698.4), (211.4, 704.6), (191.6, 695.2))), "pati", .06); palms([(198.0, 690.6, 3.4), (201.0, 692.2, 4.6), (217.0, 699.0, 5.2)]); bushes([(194.6, 690.0), (193.6, 692.0), (215.6, 700.6)], .7)


J = lambda ps: Polygon([K.game(*p) for p in ps])
H = [
    ("Heroi_HotelAmaika", amaika, AMK, {"granolit": n_((190, 178, 160), 14), "formigo_liso": n_((198, 186, 168)), "llosa": n_((204, 192, 174)), "junt": ((168, 156, 140), 0), "hab": (tex_room((196, 184, 166), (188, 176, 140), (84, 92, 96)), None), "finestral": (tex_room((190, 178, 160), (170, 158, 104), (86, 98, 102), 3, .86), None), "vidre_rosa": (tex_glassrail((214, 164, 138)), None), "vidre_pla": ((206, 158, 134), 0), "canya": (tex_cane(), 2.0)},
     [J(AMK).convex_hull.buffer(1.6), J(P((123, 742), (170, 757), (187, 764), (179.6, 777.3), (126.9, 753.8))).buffer(.6)]),
    ("Heroi_HotelPalmeres", palmeres, PAL, {"crema": n_((230, 220, 202)), "teula": ((206, 138, 100), 0), "blanc_ferro": ((236, 236, 232), 0), "hab": (tex_room((230, 220, 202), (226, 224, 216), (96, 108, 108), 2, .8), None), "finestral": (tex_room((226, 216, 198), (214, 210, 200), (76, 88, 92), 3, .9), None), "cafe": (tex_glassrail((96, 112, 118), 1), None), "aplacat": (tex_slabs(), 2.4), "retol": ((96, 84, 92), 0), "lila": n_((166, 134, 158))},
     [J(PAL).buffer(4), J(P((125, 708), (143, 709), (165, 719), (165, 729), (136, 734), (124, 730))).buffer(.5)]),
    ("Heroi_HotelMaritim", maritim, MAR, {"hab": (tex_room((238, 236, 230), (240, 240, 238), (108, 124, 132), 2, .78), None), "xic": (tex_small((238, 236, 230)), None), "vidre_blau": (tex_glassrail((128, 196, 214)), None), "retol": ((44, 96, 160), 0), "gelosia": ((104, 132, 96), 0), "persiana": (tex_cane().point(lambda v: min(255, int(v * 1.5 + 60))), None), "teula_blava": ((72, 104, 168), 0)},
     [J(MAR).convex_hull.buffer(1.6), J(P((146, 670), (178, 671), (178, 683), (146, 690))).buffer(1)]),
    ("Heroi_HotelGarbi", garbi, GAR, {"crema": n_((226, 210, 188)), "rajola": ((40, 42, 48), 0), "gris": ((150, 144, 138), 0), "blanc_pla": ((236, 236, 232), 0), "hab": (tex_room((232, 226, 216), (96, 34, 42), (122, 138, 146), 2, .7), None), "finestral": (tex_room((232, 228, 220), (40, 40, 44), (72, 82, 88), 4, .9), None), "granat": n_((122, 34, 44), 6), "tanca": n_((208, 184, 164), 6), "fumat": ((92, 88, 86), 0)},
     [J(GAR).convex_hull.buffer(1.6), J(P((184.2, 681.7), (194.6, 686.6), (191.2, 693.8), (201.4, 698.5), (211.1, 703.3), (204.9, 716.4), (179.8, 707.6), (181.6, 703.8), (178.3, 702.3), (181.1, 696.4), (177.9, 694.9))).buffer(1.2), J(P((202, 686), (219, 694), (216, 702), (200, 694))).buffer(1)]),
]
if __name__ == "__main__":
    for name, f, ring, mats, rec in H: desa(name, {**COMU, **mats}, [("", ring)], (f,), rec, .4)
