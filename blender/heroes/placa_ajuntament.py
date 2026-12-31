#!/usr/bin/env python3
"""
Les tres cases antigues de la plaça de l'Ajuntament: Can Galceran (16), Can Basart (5-6) i Can Salvador de la Plaça (30, biblioteca).
Substitueixen les versions pintades de `patrimoni_heroes.py` i `polish_heroes.py`.

Fonts (vegeu README.md): plantes del Catastro INSPIRE 1470438, 1570002 i 1571504 (DG7017S); composició de les fitxes 95564, 96133 i
95563 dels Mapes de Patrimoni Cultural. Façanes mesurades amb les fotos de les fitxes i vistes públiques de Google Maps, només com a
referència visual (±0,3 m). PROVISIONAL: façanes laterals i del darrere, pendent de les teulades, dibuix de l'esgrafiat i escultures.

Ús (sempre després de patrimoni_heroes.py):  python blender/heroes/placa_ajuntament.py
"""
import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import Polygon
import llobet_guri as K, facana as FA
from llobet_guri import R, V, Wall, beam
from la_quadra import relief
from desa import desa

O = V(471400, 4606800); P = lambda *q: [O + V(*p) for p in q]
STONE = (176, 150, 114)


def galceran():
    A, B = P((5.8, 97.4), (1.0, 110.2)); ring = [A, B, *P((-13.7, 106.1), (-12.0, 101.6), (-11.4, 99.8), (-10.7, 97.6), (-8.6, 91.5), (-4.2, 93.4), (1.2, 95.7))]
    f = Wall(A, B); g = FA.ground_max([f.p(u, 0, 1)[:2] for u in (0, 7, 13)]); z = lambda h: g + h; b0 = g - 1.5; cob = FA.Coberta(ring, f, 7.6, z(9.5), 2.2, .45)
    M = FA.base((226, 214, 198), pedra=STONE, porta=(116, 80, 48), paredat=(FA.tex_rubble((174, 138, 98)), 4.0), fosca=(FA.tex_bars((40, 40, 42)), None), verda=(FA.tex_louver((58, 74, 58)), None),
                tendal=((214, 210, 200), 0), rotol=((28, 26, 28), 0), marc=((150, 126, 94), 0))

    def front():
        w = f; c = 5.38; small = lambda x, s, y0, y1: R(x - s, x + s, z(y0), z(y1)); at = [(small(2.9, .3, 8.3, 9.0), .2, "verda"), (small(7.05, .5, 8.25, 8.98), .25, "verda"), (small(11.3, .25, 8.05, 8.7), .2, "verda")]
        twin = FA.gothic(w, c, z(4.45), z(6.0), 1.2); two = FA.gothic(w, 10.55, z(4.35), z(5.35), .8)
        up = [(R(1.4, 2.6, z(3.62), z(6.15)), .25, "fosca"), (twin, .28, "fosca"), (two, .22, "verda")] + at
        lo = [(R(1.4, 2.75, z(.55), z(2.85)), .25, "fosca"), (FA.round_door(c, .86, z(-.2), z(2.3)), .45, "porta"), (R(7.75, 8.7, z(.95), z(2.75)), .25, "fosca"), (FA.round_door(11.3, .6, z(-.2), z(2.0)), .3, "porta")]
        o = cob.outline(w, b0); cut = z(4.15); FA.holes(w, o.intersection(R(-1, 20, b0 - 1, cut)).difference(R(1.4, 2.6, z(3.62), cut + .1)), "estuc", lo); FA.holes(w, o.intersection(R(-1, 20, cut, 99)), "paredat", up[1:]); w.wall(R(1.4, 2.6, z(3.62), z(3.63)), "estuc")
        w.face(R(1.4, 2.6, z(3.62), z(6.15)), "fosca", d=.012, uv01=True)
        FA.voussoirs(w, c, .86, 1.85, z(2.3), 17, .05, "pedra", z(-.2), .42); FA.voussoirs(w, 11.3, .6, .95, z(2.0), 9, .04, "pedra", z(-.2))
        FA.jambs(w, 1.4, 2.6, z(4.2), z(6.15), .16, .3, m="pedra"); FA.balcony(w, .85, 3.25, z(3.6), .7, scroll=False)
        for a, b_, y0, y1 in ((1.4, 2.75, .55, 2.85), (7.75, 8.7, .95, 2.75)): FA.jambs(w, a, b_, z(y0), z(y1), .1, .16, lintel=.18); FA.grille(w, a - .12, b_ + .12, z(y0 - .1), z(y1 + .1), .2, .13)
        for q, _, _ in at: a, y0, b_, y1 = q.bounds; FA.jambs(w, a, b_, y0, y1, .1, .16, .3, lintel=.16, sill=.1)
        w.bar(c - .78, c + .78, z(8.55), z(9.5), .75, "pedra_clara")                                    # matacà sobre l'eix del portal
        for s in (-.62, .62): FA.corbel(w, c + s, z(8.55), .7, .62, .14, "pedra")
        for s in (-1, 1): relief(w, Polygon([(c + s * .28, z(6.86)), (c + s * .46, z(6.95)), (c + s * .4, z(7.2)), (c + s * .2, z(7.28)), (c + s * .16, z(7.0))]), 0, .1, "pedra")
        relief(w, Polygon([(c - .13, z(6.9)), (c, z(6.8)), (c + .13, z(6.9)), (c + .13, z(7.2)), (c - .13, z(7.2))]), 0, .08, "pedra_clara")
        # tendal del bar i baixants
        w.bar(9.1, 13.3, z(3.0), z(3.12), 1.35, "tendal"); w.bar(9.1, 13.3, z(2.82), z(3.0), 1.35, "tendal", d0=1.3); w.bar(10.0, 12.6, z(3.25), z(3.8), .1, "rotol")
        for u in (.45, 9.35): beam(w.p(u, z(.1), .08), w.p(u, z(9.3), .08), .1, .1, "tendal")
        FA.tile_eave(w, z(9.5))

    def rest():
        n = Wall(ring[1], ring[2]); w = n; ops = [(R(c - .4, c + .4, z(h), z(h + t)), .25, "verda") for c, h, t in ((3.2, 1.2, 1.2), (8.2, 1.4, 1.1), (4.4, 5.0, 1.0), (10.6, 5.2, .9), (6.8, 7.9, .7))]
        FA.holes(w, cob.outline(w, b0), "paredat", ops); [FA.jambs(w, q.bounds[0], q.bounds[2], q.bounds[1], q.bounds[3], .12, .2, .3, lintel=.18) for q, _, _ in ops]
        FA.plain(ring, cob, (0, 1), "paredat", b0); cob.emit(); FA.quoins(f, 0, 1, z(4.2), z(9.2)); FA.quoins(f, f.L, -1, z(4.2), z(9.2)); FA.quoins(n, 0, 1, z(.1), z(9.2))
        q = np.array(f.p(9.0, 0, -9.5)[:2]); K.prism([q + V(*k) for k in ((-.35, -.35), (.35, -.35), (.35, .35), (-.35, .35))], z(9.6), z(12.6), "estuc", top="teula_cantell")
    desa("Heroi_CanGalceran", M, [("", ring)], [front, rest], around=.3)


def basart():
    A, B, C = P((50.8, 97.9), (41.5, 94.5), (38.1, 93.1)); r1 = [A, B, *P((46.4, 82.6), (55.8, 86.3))]; r2 = [B, C, *P((38.3, 92.5), (39.1, 90.5), (37.6, 89.9), (37.9, 89.1), (41.9, 80.8), (46.4, 82.6))]
    f, k = Wall(A, B), Wall(B, C); g = FA.ground_max([f.p(u, 0, 1)[:2] for u in (0, 5, 9.8)]); z = lambda h: g + h; b0 = g - 1.5; cob = FA.Coberta(r1, f, 6.2, z(9.0), 1.9, .4)

    def sgraf():                                        # esgrafiat de plafons amb hexàgons allargats: dibuix propi
        im = K.noise_img(512, 640, (206, 182, 148), 12, 6); d = ImageDraw.Draw(im); lt = (230, 212, 180); dk = (170, 142, 108)
        for i in range(4):
            for j in range(3):
                x, y = i * 128 + 10, j * 213 + 12; w, h = 108, 188; c = 16
                oct_ = lambda m: [(x + m + c, y + m), (x + w - m - c, y + m), (x + w - m, y + m + c), (x + w - m, y + h - m - c), (x + w - m - c, y + h - m), (x + m + c, y + h - m), (x + m, y + h - m - c), (x + m, y + m + c)]
                d.polygon(oct_(0), fill=lt, outline=dk); d.polygon(oct_(12), fill=(216, 194, 160), outline=dk); X = x + w / 2; Y = y + h / 2
                for s, q in ((1, lt), (.72, (198, 172, 136))): d.polygon([(X, Y - 66 * s), (X + 26 * s, Y - 26 * s), (X + 26 * s, Y + 26 * s), (X, Y + 66 * s), (X - 26 * s, Y + 26 * s), (X - 26 * s, Y - 26 * s)], fill=q, outline=dk)
        a = np.asarray(im).astype(int) + np.random.default_rng(5).normal(0, 9, (640, 512, 1)).astype(int); return Image.fromarray(np.clip(a, 0, 255).astype("uint8"))
    M = FA.base((232, 200, 168), pedra=(172, 152, 122), persiana=(104, 42, 40), porta=(138, 82, 46), esgrafiat=(sgraf(), 2.6), finestra2=(FA.tex_bars((132, 78, 48)), None), portic=(FA.tex_door((116, 68, 40)), None))

    def front():
        w = f; line = z(3.35); lo = [(R(1.95, 2.95, z(.55), z(2.85)), .25, "finestra2"), (R(5.4, 7.0, z(-.1), z(3.0)), .35, "porta"), (R(8.0, 9.2, z(.45), z(2.7)), .25, "finestra2")]
        up = [(R(2.5, 3.6, z(3.5), z(5.95)), .25, "persiana"), (R(5.65, 6.75, z(3.5), z(6.0)), .25, "persiana"), (R(2.65, 3.6, z(6.75), z(8.4)), .25, "persiana"), (R(5.75, 6.65, z(6.8), z(8.45)), .25, "persiana")]
        o = cob.outline(w, b0); FA.holes(w, o.intersection(R(-1, 20, b0 - 1, line)), "estuc", lo); FA.holes(w, o.intersection(R(-1, 20, line, 99)), "esgrafiat", up)
        for (q, _, _), s in zip(lo + up, (0.12, 0, .12, 0, 0, 0, 0)): a, y0, b, y1 = q.bounds; FA.jambs(w, a, b, max(y0, z(0)), y1, .2, .36, .4, .035, sill=s)
        for a, b, y0, y1 in ((1.95, 2.95, .55, 2.85), (8.0, 9.2, .45, 2.7)): FA.grille(w, a + .02, b - .02, z(y0), z(y1), .06, .14)
        for a, b, y, d in ((2.05, 4.05, 3.5, .6), (4.95, 7.45, 3.5, .72), (2.4, 3.85, 6.75, .38), (5.5, 6.9, 6.8, .38)): FA.balcony(w, a, b, z(y), d, scroll=False)
        FA.tile_eave(w, z(9.0))

    def rest():
        w = k; q = [(R(.35, 3.3, z(-.1), z(2.65)), .2, "portic"), (R(1.3, 2.3, z(4.7), z(6.2)), .22, "finestra2"), (R(.8, 2.75, z(7.2), z(8.35)), .2, "persiana")]
        FA.holes(w, R(0, w.L, b0, z(9.3)), "estuc", q); FA.jambs(w, 1.3, 2.3, z(4.7), z(6.2), .2, .34, .38, .03, sill=.16); w.bar(0, w.L, z(9.3), z(9.4), .08, "pedra_clara", d0=-.25)
        FA.plain(r1, cob, (0,), "mitgera", b0); FA.plain(r2, z(9.3), (0,), "mitgera", b0); K.flat(r2, z(9.05), "terrat"); cob.emit()
    desa("Heroi_CanBasart", M, [("", [A, B, C, *P((38.3, 92.5), (39.1, 90.5), (37.6, 89.9), (37.9, 89.1), (41.9, 80.8), (46.4, 82.6), (55.8, 86.3))])], [front, rest], around=.3)


def salvador():
    A, B = P((65.8, 121.0), (75.9, 97.7)); ring = [A, B, *P((87.6, 102.7), (83.1, 114.3), (82.8, 115.0), (78.8, 113.2), (75.9, 119.5), (80.0, 121.4), (79.3, 122.8), (77.9, 126.2))]
    f, n = Wall(A, B), Wall(ring[-1], A); g = FA.ground_max([f.p(u, 0, 1)[:2] for u in (0, 12, 25)]); z = lambda h: g + h; b0 = g - 1.5; cob = FA.Coberta(ring, f, 6.4, z(8.6), 2.0, .5)
    M = FA.base((240, 229, 206), pedra=(158, 144, 122), persiana=(150, 88, 50), porta=(142, 74, 44), fusta=(FA.tex_glass((146, 86, 50)), None), pedrafosca=(K.noise_img(128, 128, (134, 122, 104), 14, 5), 1.4))

    def front():
        w = f; at = [(R(c - .32, c + .32, z(7.1), z(7.95)), .3, "fusta") for c in (3.85, 8.4, 14.4, 19.6)]; lin = R(7.75, 9.05, z(3.6), z(6.05))
        lo = [(R(3.2, 4.55, z(1.0), z(2.95)), .3, "fusta"), (K.seg_arch(7.55, 9.25, z(-.1), z(2.95), .3), .4, "porta"), (R(13.8, 15.1, z(1.0), z(2.95)), .3, "fusta"), (R(21.6, 22.6, z(-.1), z(2.3)), .3, "porta")]
        up = [(R(3.3, 4.45, z(3.6), z(6.1)), .3, "persiana"), (lin, .3, "persiana"), (R(13.85, 15.0, z(3.6), z(6.05)), .3, "persiana"), (R(19.2, 20.0, z(4.4), z(6.0)), .3, "fusta")]
        FA.holes(w, cob.outline(w, b0), "estuc", lo + up + at)
        for a, b, y0, y1, s in ((3.2, 4.55, 1.0, 2.95, .14), (13.8, 15.1, 1.0, 2.95, .14), (21.6, 22.6, 0, 2.3, 0), (3.3, 4.45, 3.6, 6.1, 0), (13.85, 15.0, 3.6, 6.05, 0), (19.2, 20.0, 4.4, 6.0, .14)): FA.jambs(w, a, b, z(y0), z(y1), .22, .42, .42, .04, sill=s)
        FA.jambs(w, 7.55, 9.25, z(0), z(2.65), .26, .46, .44, .05, lintel=0); relief(w, R(7.1, 9.7, z(2.65), z(3.32)).difference(lo[1][0]), 0, .05, "pedra")
        FA.jambs(w, 7.75, 9.05, z(3.6), z(6.05), .2, .38, .42, .04, lintel=0)                           # balconera gòtica: llinda amb arcs i traceria
        relief(w, R(7.55, 9.25, z(6.05), z(6.95)), 0, .05, "pedra"); w.bar(7.45, 9.35, z(6.95), z(7.05), .14, "pedra")
        for c in (7.98, 8.4, 8.82): relief(w, FA.ogee(c, .19, z(6.1), z(6.35), .38).difference(FA.ogee(c, .12, z(6.05), z(6.33), .26)), .05, .11, "pedrafosca")
        for s in (-1, 1): w.bar(8.4 + s * .86 - .12, 8.4 + s * .86 + .12, z(6.0), z(6.28), .17, "pedra")
        for a, b, d in ((2.7, 5.15, .75), (7.15, 9.75, .75), (13.1, 15.75, .75)): FA.balcony(w, a, b, z(3.55), d, h=1.0, under=.1, scroll=False)
        for a, b in ((3.2, 4.55), (13.8, 15.1)): FA.grille(w, a - .12, b + .12, z(.9), z(3.05), .2, .15)
        FA.quoins(w, 0, 1, z(0), z(7.2), .36, .7, .46, .04)
        for u in (.62, 1.3): FA.corbel(w, u, z(8.25), .75, .95, .13, "pedrafosca")                      # mènsules del matacà desaparegut
        FA.tile_eave(w, z(8.6), rows=4)

    def rest():
        w = n; ops = [(R(4.6, 5.7, z(1.0), z(3.0)), .3, "fusta"), (R(8.9, 10.0, z(3.6), z(6.0)), .3, "persiana"), (R(1.6, 2.7, z(3.6), z(6.0)), .3, "persiana"), (R(5.0, 5.6, z(7.0), z(7.8)), .3, "fusta")]
        FA.holes(w, cob.outline(w, b0), "estuc", ops)
        for q, _, _ in ops[:3]: a, y0, b, y1 = q.bounds; FA.jambs(w, a, b, y0, y1, .22, .4, .42, .04, sill=.12)
        FA.grille(w, 4.4, 5.9, z(.9), z(3.1), .22, .14); FA.balcony(w, 1.0, 3.3, z(3.55), .7, scroll=False); FA.quoins(w, w.L, -1, z(0), z(7.2), .36, .7, .46, .04)
        for u in (.62, 1.3): FA.corbel(w, w.L - u, z(8.25), .75, .95, .13, "pedrafosca")
        FA.plain(ring, cob, (0, len(ring) - 1), "estuc", b0); cob.emit()
        s = Wall(ring[1], ring[2])
        for c in (3.0, 7.5): 
            for h in (1.0, 3.7): s.face(R(c - .5, c + .5, z(h), z(h + 2)), "persiana", d=.01, uv01=True); FA.jambs(s, c - .5, c + .5, z(h), z(h + 2), .2, .36, .4, .03)
    desa("Heroi_CanSalvador", M, [("", ring)], [front, rest], around=.3)


if __name__ == "__main__":
    galceran(); basart(); salvador()
