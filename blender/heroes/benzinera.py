#!/usr/bin/env python3
"""
Benzinera de la N-II (Carretera N-II, 667): marquesina en L sobre pilars blancs, botiga, bugaderia, casa del darrere, túnel de rentat,
illes de sortidors i tòtem de preus. Substitueix les tres caixes que dibuixava `src/world/WorldCorrections.ts`.

Fonts (vegeu README.md): Catastro INSPIRE 1170702DG7017S i vistes públiques de Google Maps (juny de 2023 i abril de 2025), només com a
referència i per mesurar (±0,5 m). Els rètols són text propi, sense logotips; els preus del tòtem són inventats. PROVISIONAL: túnel de rentat,
casa del darrere i mides de la marquesina pel cantó de llevant.

Ús:  python blender/heroes/benzinera.py
"""
import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import Polygon
import llobet_guri as K, facana as FA, placa_ferrer as PF
from llobet_guri import R, V, Wall, beam, prism
from hospital import write
from minerva import font
from desa import desa

O = V(471000, 4606000); P = lambda *q: [O + V(*p) for p in q]
A, B = P((25.7, 825.7), (7.4, 815.8)); f = Wall(A, B); q = lambda u, d: np.array(f.p(u, 0, d)[:2]); L = f.L                    # u cap a ponent, d cap a la carretera
gr = lambda p: float(K.ground((float(p[0]), float(p[1])))); G = max(gr(q(u, d)) for u in (0, 6, 12, 18) for d in (1, 5, 9)); z = lambda h: G + h; B0 = G - 1.6
SO, FA_H = 4.55, 1.0                              # sota de la marquesina i alçada del cantell
CAN = [(-3, 0), (17.4, 0), (17.4, 8.1), (10, 8.1), (10, 12.7), (-3, 12.7)]


def ring(pts): r = [q(*p) for p in pts]; return r if Polygon(r).exterior.is_ccw else r[::-1]
def block(u0, u1, d0, d1, z0, z1, m, top=None, bottom=False): r = ring([(u0, d0), (u1, d0), (u1, d1), (u0, d1)]); prism(r, z0, z1, m, top=top, bottom=bottom); return r


def tex_soffit():
    im = Image.new("RGB", (128, 128), (226, 224, 216)); d = ImageDraw.Draw(im)
    for y in range(0, 128, 16): d.line([0, y, 128, y], fill=(186, 184, 176), width=2)
    return im


def tex_shop():                                   # aparador: prestatges, porta i vidre
    im = Image.new("RGB", (512, 256), (52, 56, 60)); d = ImageDraw.Draw(im); rnd = np.random.default_rng(4)
    for x0, x1 in ((8, 120), (128, 250), (300, 504)):
        d.rectangle([x0, 10, x1, 250], fill=(74, 82, 84))
        for y in range(60, 240, 36):
            d.rectangle([x0, y + 26, x1, y + 29], fill=(150, 146, 136))
            for x in range(x0 + 4, x1 - 8, 11): d.rectangle([x, y + int(rnd.integers(0, 10)), x + 8, y + 25], fill=tuple(int(v) for v in rnd.choice([(188, 96, 60), (206, 176, 80), (92, 130, 110), (176, 176, 170), (110, 120, 150)])))
    d.rectangle([256, 0, 296, 256], fill=(206, 70, 40)); d.polygon([(20, 250), (90, 10), (112, 10), (44, 250)], fill=(104, 112, 114)); return im


def tex_pump():
    im = Image.new("RGB", (160, 224), (206, 208, 206)); d = ImageDraw.Draw(im); d.rectangle([0, 0, 160, 34], fill=(34, 40, 60)); d.rectangle([12, 44, 74, 84], fill=(44, 52, 50)); d.rectangle([84, 44, 148, 84], fill=(44, 52, 50))
    for x, c in ((14, (62, 150, 80)), (50, (222, 150, 40)), (86, (40, 44, 48)), (122, (62, 90, 160))): d.rectangle([x, 94, x + 24, 120], fill=c); d.rectangle([x + 6, 124, x + 18, 200], fill=(30, 32, 34))
    return im


def tex_prices():
    im = Image.new("RGB", (160, 320), (30, 34, 50)); d = ImageDraw.Draw(im)
    for i, (c, t) in enumerate((((70, 160, 90), "1,59"), ((226, 150, 50), "1,54"), ((150, 154, 160), "1,69"), ((80, 110, 190), "0,99"))): y = 12 + i * 76; d.rectangle([8, y, 152, y + 66], outline=c, width=4); d.text((80, y + 34), t, font=font(46), fill=(240, 160, 60), anchor="mm")
    return im


M = FA.base((236, 234, 228), marí=((36, 40, 60), 0), blanc=((236, 236, 232), 0), negre=((34, 34, 36), 0), sostre=(tex_soffit(), 1.6), paviment=(K.noise_img(256, 256, (132, 128, 120), 9, 6), 6.0), aparador=(tex_shop(), None), taronja=((226, 116, 44), 0), roig=((196, 48, 40), 0),
            sortidor=(tex_pump(), None), preus=(tex_prices(), None), vorada=((52, 56, 74), 0), groc=(K.noise_img(32, 32, (222, 182, 60), 5, 4), 1.0), llum=((250, 248, 236), 0), vidre=((66, 78, 84), 0), grisf=((74, 78, 84), 0), metall=((176, 178, 178), 0), blauclar=((92, 146, 196), 0))


def canopy():
    r = ring(CAN); K.flat(r, z(SO), "sostre", up=False); K.flat(r, z(SO + FA_H - .15), "terrat")
    for a, b in zip(r, r[1:] + r[:1]):
        x = Wall(a, b); x.face(R(0, x.L, z(SO), z(SO + FA_H)), "marí"); x.bar(0, x.L, z(SO), z(SO + .09), .03, "blanc"); y = Wall(b, a); y.face(R(0, y.L, z(SO + FA_H - .15), z(SO + FA_H)), "marí"); x.bar(0, x.L, z(SO + FA_H), z(SO + FA_H + .04), .02, "marí", d0=-.12)
        for u in np.arange(1.8, x.L, 1.8): x.bar(u - .012, u + .012, z(SO + .1), z(SO + FA_H), .008, "negre")
    for (a, b), u0 in ((((-3, 0), (-3, 12.7)), 3.2), (((17.4, 8.1), (17.4, 0)), 1.6), (((10, 12.7), (-3, 12.7)), 4.4)):   # rètols als tres costats
        x = Wall(q(*a), q(*b)); x = x if np.dot(x.n, (q(*a) + q(*b)) / 2 - q(5, 5)) > 0 else Wall(q(*b), q(*a)); write(x, "REPSOL", u0, z(SO + .27), .56, .03, "blanc")
        c = u0 + 4.1; x.face(Polygon([(c + .5 * np.cos(t), z(SO + .55) + .4 * np.sin(t)) for t in np.linspace(0, 6.28, 19)[:-1]]), "taronja", d=.04)
    for u, d in ((1, 3), (7, 3), (13, 3), (1, 8.5), (7, 8.5), (14, 6.6), (4, 11.4)): K.flat([p for p in ring([(u - .5, d - .25), (u + .5, d - .25), (u + .5, d + .25), (u - .5, d + .25)])], z(SO - .015), "llum", up=False)
    for u, d, w in ((3.0, .22, .9), (9.0, .22, .9), (11.7, .22, .9), (11.4, 5.4, .9), (5.8, 10.2, .8)):                 # pilars, amb la franja negra
        block(u - w / 2, u + w / 2, d - .2, d + .2, B0, z(SO), "blanc"); block(u - w / 2 - .02, u - w / 2 + .16, d - .22, d + .22, B0, z(SO), "negre")


def islands():
    for u0, u1, d, pumps in ((10.6, 15.4, 5.4, (12.9,)), (4.9, 9.4, 10.2, (7.2,))):
        r = ring([(u0, d - .6), (u1 - .5, d - .6), (u1, d), (u1 - .5, d + .6), (u0, d + .6), (u0 - .4, d)]); prism(r, B0, z(.17), "vorada", top="paviment")
        for u in pumps:
            block(u - .75, u + .75, d - .32, d + .32, z(.17), z(2.15), "metall", top="marí")
            for s in (-1, 1): a, b = q(u - .72 * s, d + .33 * s), q(u + .72 * s, d + .33 * s); x = Wall(a, b); x = x if np.dot(x.n, f.n) * s > 0 else Wall(b, a); x.face(R(0, x.L, z(.25), z(2.1)), "sortidor", d=.01, uv01=True); [beam(x.p(.35 + .28 * i, z(1.35), .08), x.p(.4 + .28 * i, z(.55), .16), .04, .04, "negre") for i in range(4)]
        block(u1 - 1.15, u1 - .55, d - .3, d + .3, z(.17), z(1.05), "blanc"); w = Wall(q(u0 + .55, d + .22), q(u0 + 1.05, d + .22))
    for u0, u1, d in ((4.5, 16, 2.6), (4.5, 16, 7.4), (2, 9.5, 12.2)): PF.carpet(Polygon(ring([(u0, d), (u1, d), (u1, d + .1), (u0, d + .1)])), "groc", .09)


def shop():
    w = f; sf = R(3.75, 8.35, z(.12), z(3.0)); wi = R(12.4, 14.4, z(.95), z(2.6)); w.wall(R(.4, L, B0, z(SO + .35)), "estuc", [(sf, .25, None), (wi, .15, None)]); w.face(sf, "aparador", d=-.25, uv01=True); w.face(wi, "vidre", d=-.15)
    w.bar(3.6, 8.5, z(3.0), z(3.45), .06, "grisf"); w.face(Polygon([(6.05 + 1.15 * np.cos(t), z(3.62) + .46 * np.sin(t)) for t in np.linspace(0, 6.28, 23)[:-1]]), "taronja", d=.12); write(w, "Botiga", 5.32, z(3.48), .32, .14, "blanc"); w.bar(.4, L, B0, z(.14), .9, "vorada")
    x0, x1, y = .9, 1.9, 1.3; w.face(R(x0, x1, z(y), z(y + 1.5)), "taronja", d=.03); w.bar(x0 + .1, x1 - .1, z(y + .55), z(y + .95), .04, "blanc"); w.bar(2.05, 2.4, z(1.3), z(2.0), .2, "roig"); w.bar(15.2, 16.0, z(1.1), z(1.9), .2, "roig"); w.bar(16.5, 17.0, z(.9), z(1.5), .15, "blauclar")
    for u in (4.2, 5.5, 6.8, 8.1): beam(w.p(u, z(.1), .75), w.p(u, z(1.1), .75), .09, .09, "metall")
    r = P((7.4, 815.8), (9.8, 811.4), (15.8, 814.6), (28.1, 821.2)) + [A]; e = q(.4, 0); r = [B, *r[1:3], P((27.7, 821.0))[0], e]
    for a, b in ((r[0], r[1]), (r[1], r[2]), (r[2], r[3]), (r[3], r[4])): x = Wall(a, b); x.face(R(0, x.L, B0, z(SO + .35)), "estuc")
    K.flat(r, z(SO + .3), "terrat")
    h = P((15.8, 814.6), (18.2, 810.2), (30.5, 816.7), (28.1, 821.2)); FA.parapet(h, z(7.0), z(7.5)); K.flat(h, z(7.02), "terrat")           # casa del darrere, de dues plantes
    for i, (a, b) in enumerate(zip(h, h[1:] + h[:1])):
        x = Wall(a, b); n = int(x.L // 3); ho = [(R(x.L * (k + .5) / n - .5, x.L * (k + .5) / n + .5, z(5.2), z(6.5)), .15, "finestra") for k in range(n)]; FA.holes(x, R(0, x.L, B0 - 1, z(7.0)), "estuc", ho)
    # bugaderia i túnel de rentat
    block(-3.0, .4, -4.6, -1.4, B0, z(3.1), "grisf", top="terrat"); x = Wall(q(-3, -1.4), q(.4, -1.4)); x.face(R(.3, 3.1, z(.1), z(2.35)), "vidre", d=.02); write(x, "Bugaderia", .55, z(2.55), .32, .03, "blanc"); [x.bar(u, u + .06, z(.1), z(2.35), .05, "metall") for u in (.3, 1.2, 2.1, 3.05)]
    block(-17.5, -9.6, -2.6, 2.8, B0, z(3.9), "marí", top="terrat"); x = Wall(q(-17.5, 2.8), q(-9.6, 2.8)); x.face(R(3.4, 7.6, z(.3), z(2.9)), "vidre", d=.02); [x.bar(u - .04, u + .04, z(.3), z(2.9), .05, "metall") for u in np.arange(3.4, 7.7, 1.4)]; write(x, "autorentat", .6, z(3.15), .52, .03, "taronja")
    y = Wall(q(-9.6, 2.8), q(-9.6, -2.6)); y.face(R(.8, 4.6, z(.05), z(3.0)), "negre", d=.02); y.bar(.7, 4.7, z(3.0), z(3.2), .06, "groc")
    e = Wall(q(-17.5, -2.6), q(-17.5, 2.8)); e.face(R(.8, 4.6, z(.05), z(3.0)), "negre", d=.02); e.bar(.7, 4.7, z(3.0), z(3.2), .06, "groc")


def ground():
    PF.carpet(Polygon(ring([(-19, -3), (22.5, -1), (22.5, 11.5), (10.5, 14.2), (-15, 14.2), (-19, 11)])), "paviment", .06)
    y = gr(q(20.5, 9.6)); c = q(20.5, 9.6); t = f.t; prism([c + t * a + f.n * b for a, b in ((-.7, -.14), (-.7, .14), (.7, .14), (.7, -.14))][::-1], y - .5, y + 1.9, "marí"); r = [c + t * a + f.n * b for a, b in ((-.75, -.16), (.75, -.16), (.75, .16), (-.75, .16))]; r = r if Polygon(r).exterior.is_ccw else r[::-1]; prism(r, y + 1.9, y + 5.6, "marí", bottom=True)
    for s in (-1, 1): a, b = c + f.n * s * .17 - t * .7, c + f.n * s * .17 + t * .7; x = Wall(a, b); x = x if np.dot(x.n, f.n) * s > 0 else Wall(b, a); x.face(R(0, x.L, y + 2.0, y + 4.7), "preus", d=.01, uv01=True); write(x, "REPSOL", .13, y + 5.04, .2, .02, "blanc")
    for s in (-1, 1): a, b = c + t * s * .76 - f.n * .16, c + t * s * .76 + f.n * .16; x = Wall(a, b); x = x if np.dot(x.n, t) * s > 0 else Wall(b, a); x.face(R(0, x.L, y + 1.9, y + 5.6), "blanc", d=.01)


if __name__ == "__main__":
    J = lambda pts: Polygon([tuple(K.game(*p)[:2]) for p in ring(pts)])
    desa("Heroi_Benzinera", M, [("", ring([(.4, -4.9), (L, -4.9), (L, 0), (.4, 0)])), ("_casa", P((15.8, 814.6), (18.2, 810.2), (30.5, 816.7), (28.1, 821.2))), ("_bugaderia", ring([(-3, -4.6), (.4, -4.6), (.4, -1.4), (-3, -1.4)])), ("_rentat", ring([(-17.5, -2.6), (-9.6, -2.6), (-9.6, 2.8), (-17.5, 2.8)])),
         ("_illa0", ring([(10.7, 4.9), (15.2, 4.9), (15.2, 5.9), (10.7, 5.9)])), ("_illa1", ring([(5.0, 9.7), (9.2, 9.7), (9.2, 10.7), (5.0, 10.7)])), ("_totem", ring([(19.8, 9.4), (21.2, 9.4), (21.2, 9.8), (19.8, 9.8)]))],
         [canopy, islands, shop, ground], recinte=J([(-19, -5), (0, -10.6), (L + 1, -10.6), (L + 1, 13), (-19, 13)]), around=.4)
