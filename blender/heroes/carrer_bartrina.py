#!/usr/bin/env python3
"""
Tres edificis del c. de Francesc Bartrina: la capella de Sant Elm (Sant Quirze i Santa Julita), Can Bartrina, al costat (18-20), i Can
Rodona (44), a la cantonada amb el c. de l'Església. Substitueixen les versions de `polish_heroes.py` i `patrimoni_heroes.py`.

Fonts (vegeu README.md): Catastro INSPIRE 1670119, 1670120 i 1670101 (DG7017S); composició de les fitxes 95907, 95565 i 95736 dels Mapes
de Patrimoni Cultural. Façanes mesurades amb les fotos de les fitxes i vistes públiques de Google Maps, només com a referència (±0,4 m).
DEDUÏT: el Catastro dona 9,8 m de façana a la capella i 8,9 a Can Bartrina, però a les vistes la capella en fa uns 6,6 i la casa uns 12;
la partió s'ha posat on es veu. PROVISIONAL: façanes del darrere, alçada de la torre i del campanaret, i escultures (simplificades).

Ús (sempre després de patrimoni_heroes.py):  python blender/heroes/carrer_bartrina.py
"""
import numpy as np
from shapely.geometry import Polygon
import llobet_guri as K, facana as FA
from llobet_guri import R, V, Wall, beam
from la_quadra import relief
from desa import desa

O = V(471400, 4606800); P = lambda *q: [O + V(*p) for p in q]
N, S = P((104.9, 35.5), (112.9, 18.5)); LINE = Wall(N, S); CUT = 12.2; at = lambda u, d=0.0: np.array(LINE.p(u, 0, -d)[:2])
G = FA.ground_max([LINE.p(u, 0, 1)[:2] for u in (0, 6, 12, 18)]); z = lambda h: G + h; B0 = G - 1.8


def capella():
    A, B = at(CUT), S; E, F = P((127.3, 24.9), (124.7, 31.0)); f, s = Wall(A, B), Wall(B, E); ring = [A, B, E, F]; c = f.L / 2
    M = FA.base((236, 214, 194), pedra=(182, 164, 134), porta=(136, 84, 46), socol_marro=((124, 74, 62), 0), rajola=((140, 58, 46), 0), nínxol=((206, 140, 104), 0), groc=(K.noise_img(256, 256, (236, 220, 182), 7, 6), 4.0), vidre=((52, 58, 66), 0), imatge=((206, 192, 168), 0), lletra=((30, 28, 28), 0), bronze=((92, 78, 48), 0))
    steps = [(0, 6.35), (.8, 6.8), (1.55, 7.25), (2.25, 7.75)]; bell = .85                                   # coronament esglaonat i campanaret

    def front():
        pts = [(0, B0), (f.L, B0)]; prof = [(u, h) for u, h in steps]
        for i, (u, h) in enumerate(prof): pts += [(f.L - u, z(h))] + ([(f.L - prof[i + 1][0], z(h))] if i + 1 < len(prof) else [])
        pts += [(c + bell, z(7.75)), (c + bell, z(9.6)), (c + bell * .6, z(10.0)), (c, z(10.15)), (c - bell * .6, z(10.0)), (c - bell, z(9.6)), (c - bell, z(7.75))]
        for i, (u, h) in reversed(list(enumerate(prof))): pts += ([(prof[i + 1][0], z(h))] if i + 1 < len(prof) else []) + [(u, z(h))]
        o = Polygon(pts); door = FA.round_door(c + .1, .78, z(-.2), z(1.95)); nin = FA.round_door(c + .15, .42, z(4.55), z(5.75)); eye = FA.round_door(c, .42, z(8.0), z(8.95))
        f.wall(o, "estuc", [(door, .35, None), (nin, .3, "nínxol"), (eye, .45, None)]); f.face(door, "porta", d=-.35, uv01=True)
        bk = Wall(f.p(f.L, 0, -.45)[:2], f.p(0, 0, -.45)[:2]); m = lambda q: Polygon([(f.L - u, h) for u, h in q.exterior.coords]); bk.face(m(o).intersection(R(-1, 20, z(5.8), 99)), "estuc", [m(eye)])
        q = list(o.exterior.coords)                                                                      # rajola vermella a tots els graons
        for (u0, h0), (u1, h1) in zip(q, q[1:]):
            if h0 > z(6) and h1 > z(6) and u0 > u1: f.bar(u1 - .05, u0 + .05, min(h0, h1), max(h0, h1) + .09, .08, "rajola", d0=-.5) if abs(h0 - h1) < .01 else beam(f.p(u0, h0 + .04, -.22), f.p(u1, h1 + .04, -.22), .6, .1, "rajola")
        f.bar(c - bell - .1, c + bell + .1, z(9.05), z(9.15), .1, "rajola", d0=-.55); f.bar(c - .55, c + .55, z(7.9), z(8.0), .1, "rajola", d0=-.55)
        for h0, h1, r in ((8.35, 8.5, .26), (8.5, 8.75, .2), (8.75, 8.9, .1)): K.prism([np.array(f.p(c, 0, -.22)[:2]) + r * V(np.cos(a), np.sin(a)) for a in np.linspace(0, 6.28, 9)[:-1]], z(h0), z(h1), "bronze", bottom=True)
        FA.voussoirs(f, c + .1, .78, 1.28, z(1.95), 11, .06, "pedra", z(-.2), .5)
        for a, b in ((0, c + .1 - 1.28), (c + .1 + 1.28, f.L)): f.bar(a, b, B0, z(1.3), .02, "socol_marro")
        f.bar(c - .32, c + .62, z(4.42), z(4.55), .1, "rajola")
        p = np.array(f.p(c + .15, 0, -.14)[:2]); d8 = lambda r: [p + r * V(np.cos(a), np.sin(a)) for a in np.linspace(0, 6.28, 9)[:-1]]
        for h0, h1, r in ((4.55, 4.75, .24), (4.75, 5.3, .16), (5.3, 5.62, .19), (5.66, 5.86, .09)): K.prism(d8(r), z(h0), z(h1), "imatge", bottom=True)
        from hospital import write
        write(f, "Capella de Sant Quirze", .22, z(2.62), .112, .03, "lletra"); write(f, "i Santa Julita", .22, z(2.38), .112, .03, "lletra")
        FA.quoins(f, f.L, -1, z(0), z(6.1), .26, .46, .4, .03)

    def rest():
        w = s; e = z(6.0); ops = [(FA.round_door(u, .36, z(3.0), z(4.55)), .3, "vidre") for u in (3.3, 7.6, 11.9)]
        w.wall(R(0, w.L, B0, e), "groc", ops); w.bar(.0, w.L, B0, z(1.3), .02, "socol_marro"); FA.quoins(w, 0, 1, z(0), z(5.7), .26, .46, .4, .03)
        for u in (5.4, 9.8, 14.8): beam(w.p(u, z(1.6), .07), w.p(u, e, .07), .1, .1, "socol_marro")
        for u in (3.3, 7.6, 11.9): w.face(R(u - .16, u + .16, z(5.15), z(5.4)), "socol_marro", d=.01)
        FA.courses(w, 0, w.L, [(e - .3, e - .2, .12), (e - .2, e - .1, .24), (e - .1, e, .36)], "rajola")
        cr = FA.Coberta(ring, Wall(E, A) if False else s, f.L / 2, 6.1 + G, 1.35, .35); cr.poly = Polygon([f.p(.0, 0, -.45)[:2], f.p(f.L, 0, -.45)[:2], E, F]); cr.ov = .25; cr.emit()
        for a, b in ((E, F), (F, A)): x = Wall(a, b); x.face(cr.outline(x, B0), "groc")
    desa("Heroi_SantElm", M, [("", ring)], [front, rest], around=.3)


def bartrina():
    T = 8.0; TD = 4.6; Q = P((119.9, 41.1), (124.7, 31.0)); main = [at(0), at(T), at(T, TD), at(CUT, TD), Q[1], Q[0]]; tow = [at(T), at(CUT), at(CUT, TD), at(T, TD)]
    f = Wall(at(0), at(CUT)); cob = FA.Coberta(main, f, 5.2, z(7.05), 1.7, .3)
    M = FA.base((226, 206, 164), pedra=(176, 156, 126), porta=(62, 46, 38), carreu=(FA.ashlar((228, 208, 166), 512, 512, 12, 5, .84), 3.6), fosca=(FA.tex_bars((44, 40, 40)), None), fusta=((66, 50, 40), 0))

    def front():
        w = f; c = 4.35; g1 = FA.gothic(w, c, z(4.55), z(5.75), 1.05, False, hood="round"); g2 = FA.gothic(w, 10.35, z(4.35), z(5.6), 1.15, False, hood="round")
        lo = [(R(1.0, 1.95, z(.75), z(2.75)), .25, "fosca"), (FA.round_door(c, .72, z(-.3), z(2.0)), .4, "porta"), (R(6.75, 7.55, z(.85), z(2.5)), .25, "fosca"), (R(9.85, 10.75, z(1.1), z(2.4)), .25, "fosca")]
        up = [(R(1.05, 1.95, z(4.7), z(6.2)), .22, "fosca"), (g1, .28, "fosca"), (R(6.8, 7.6, z(4.75), z(6.2)), .22, "fosca"), (g2, .28, "fosca")]; tw = [(R(9.95, 10.95, z(7.6), z(8.35)), .3, "fosca"), (R(9.95, 10.9, z(9.7), z(10.2)), .3, "fosca")]
        o = R(0, CUT, B0, z(7.05)).union(R(T, CUT, z(7), z(11.4))); FA.holes(w, o, "carreu", lo + up + tw)
        FA.voussoirs(w, c, .72, 1.5, z(2.0), 13, .05, "pedra", z(-.3), .4)
        for q, _, _ in (lo[0], lo[2], lo[3]): a, y0, b, y1 = q.bounds; FA.jambs(w, a, b, y0, y1, .16, .3, .42, .035, sill=.14); FA.grille(w, a + .02, b - .02, y0, y1, .05, .13)
        for q, _, _ in (up[0], up[2]): a, y0, b, y1 = q.bounds; w.bar(a - .1, b + .1, y0 - .1, y0, .09, "pedra"); w.bar(a - .1, b + .1, y1, y1 + .14, .03, "pedra")
        relief(w, Polygon([(c, z(3.62)), (c + .27, z(3.92)), (c, z(4.22)), (c - .27, z(3.92))]), 0, .07, "pedra"); relief(w, Polygon([(c - .1, z(3.98)), (c - .1, z(3.86)), (c, z(3.78)), (c + .1, z(3.86)), (c + .1, z(3.98))]), .07, .11, "pedra_clara")
        for u in np.arange(.4, T - .1, .85): w.bar(u - .13, u + .13, z(6.55), z(6.78), .3, "pedra_clara")                 # mènsules i ràfec de fusta
        w.bar(-.1, T, z(6.94), z(7.02), 1.05, "fusta")
        for u in np.arange(.2, T, .5): w.bar(u - .06, u + .06, z(6.78), z(6.94), .95, "fusta")
        FA.quoins(w, T, 1, z(8.4), z(11.0), .3, .6, .45, .03); FA.quoins(w, CUT, -1, z(8.4), z(11.0), .3, .6, .45, .03)

    def rest():
        cob.emit(); e = [f.p(u, 0, d)[:2] for u, d in ((-.1, 0), (T, 0), (T, 1.05), (-.1, 1.05))]; a, b, c_, d_ = e; h0 = cob.h(a) + .17; h1 = h0 - 1.05 * .3
        from hospital import slope
        slope((*d_, h1), (*c_, h1), (*b, h0), (*a, h0))
        FA.plain(main, cob, (0, 1, 2), "mitgera", B0); K.flat(tow, z(11.0), "terrat")
        for i in (1, 2, 3): x = Wall(tow[i], tow[(i + 1) % 4]); x.face(R(0, x.L, z(4), z(11.4)), "carreu"); FA.quoins(x, 0, 1, z(8.4), z(11.0), .3, .6, .45, .03); FA.quoins(x, x.L, -1, z(8.4), z(11.0), .3, .6, .45, .03)
        FA.parapet(tow, z(11.0), z(11.4), m="carreu")
        for i in range(4):
            x = Wall(tow[i], tow[(i + 1) % 4])
            for u in (.25, x.L * .36, x.L * .64, x.L - .25): FA.corbel(x, u, z(11.75), .55, .8, .15, "pedra_clara"); x.bar(u - .15, u + .15, z(11.4), z(11.75), 0, "pedra_clara", d0=-.25); 
    desa("Heroi_CanBartrina", M, [("", [at(0), at(CUT), Q[1], Q[0]])], [front, rest], around=.3)


def rodona():
    C, D, E, X, Y = P((77.2, 95.3), (81.8, 84.6), (92.9, 88.9), (90.1, 95.7), (88.4, 99.8)); Z = P((94.1, 102.1), (95.3, 97.9)); main = [C, D, E, X, Y]; f, k = Wall(C, D), Wall(Y, C); lw = Wall(Z[0], Y)
    g = FA.ground_max([f.p(u, 0, 1)[:2] for u in (0, 6, 11)] + [k.p(u, 0, 1)[:2] for u in (0, 6, 11)]); z = lambda h: g + h; b0 = g - 1.5; cob = FA.Coberta(main, f, 5.6, z(8.75), 1.7, .4)
    M = FA.base((238, 214, 170), pedra=(168, 146, 118), porta=(150, 88, 50), fusta=(FA.tex_glass((156, 92, 52)), None), vidre=(FA.tex_bars((190, 190, 186)), None), fons=((222, 178, 96), 0), persiana=(118, 72, 46))

    def front():
        w = f; g1 = FA.gothic(w, 2.5, z(4.3), z(5.25), .62, False, hood="round"); g2 = FA.gothic(w, 5.0, z(4.25), z(5.5), 1.05, True); g3 = FA.gothic(w, 8.3, z(4.35), z(5.3), .85, False, hood="round")
        ops = [(R(1.0, 1.95, z(-.1), z(2.65)), .3, "vidre"), (FA.round_door(5.0, .75, z(-.2), z(1.95)), .35, "vidre"), (R(8.35, 9.65, z(.5), z(2.95)), .3, "vidre"), (g1, .25, "fusta"), (g2, .25, "fusta"), (g3, .25, "fusta")]
        gal = [(FA.round_door(u, .62, z(6.95), z(7.75)), 1.1, "fons") for u in (1.0, 2.75, 4.5, 6.25, 8.0)]
        FA.holes(w, cob.outline(w, b0), "estuc", ops + gal); FA.voussoirs(w, 5.0, .75, 1.4, z(1.95), 11, .05, "pedra", z(-.2), .4)
        FA.jambs(w, 1.0, 1.95, z(0), z(2.65), .1, .16, .4, lintel=.22); FA.jambs(w, 8.35, 9.65, z(.5), z(2.95), .18, .32, .42, lintel=.34, sill=.14); FA.grille(w, 8.25, 9.75, z(.45), z(3.05), .14, .13)
        w.bar(.3, 8.9, z(6.78), z(6.88), .07, "pedra_clara"); FA.quoins(w, 0, 1, z(0), z(6.6), .3, .52, .42, .035); FA.tile_eave(w, z(8.75))
        w.bar(0, w.L, z(3.72), z(3.78), .03, "estuc")

    def rest():
        w = k; L = w.L; ops = [(R(L - 4.6, L - 3.0, z(.85), z(2.7)), .25, "vidre"), (R(1.6, 3.4, z(-.1), z(2.7)), .3, "vidre"), (R(5.0, 6.2, z(-.1), z(2.7)), .3, "porta"), (R(L - 3.6, L - 2.5, z(3.75), z(6.0)), .25, "fusta"), (R(2.0, 3.1, z(3.75), z(6.0)), .25, "fusta"), (R(L - 3.5, L - 2.6, z(6.95), z(7.95)), .22, "fusta"), (R(2.1, 3.0, z(6.95), z(7.95)), .22, "fusta")]
        FA.holes(w, cob.outline(w, b0), "estuc", ops)
        for q, _, _ in ops[3:5]: a, y0, b, y1 = q.bounds; FA.jambs(w, a, b, y0, y1, .16, .26, .42, lintel=.26); FA.balcony(w, a - .45, b + .45, z(3.7), .5, scroll=False)
        w.bar(L - 4.75, L - 2.85, z(.74), z(.85), .1, "teula_cantell"); FA.quoins(w, L, -1, z(0), z(6.6), .3, .52, .42, .035); FA.tile_eave(w, z(8.75))
        FA.plain(main, cob, (0, 4), "mitgera", b0); cob.emit()
        low = [Z[0], Y, X, Z[1]]; o = [(R(1.2, 2.3, z(-.1), z(2.6)), .3, "porta"), (R(3.6, 5.0, z(.8), z(2.6)), .25, "vidre"), (R(2.4, 3.5, z(3.7), z(5.7)), .25, "persiana")]; FA.holes(lw, R(0, lw.L, b0, z(6.3)), "estuc", o); FA.balcony(lw, 2.0, 3.9, z(3.65), .45, scroll=False); lw.bar(0, lw.L, z(6.3), z(6.4), .15, "pedra_clara", d0=-.3)
        FA.plain(low, z(6.3), (0, 1), "mitgera", b0); K.flat(low, z(6.1), "terrat")
    desa("Heroi_CanRodona", M, [("", [C, D, E, X, Z[1], Z[0], Y])], [front, rest], around=.3)


if __name__ == "__main__":
    capella(); bartrina(); rodona()
