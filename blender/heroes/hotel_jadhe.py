#!/usr/bin/env python3
"""
Hotel htop Jadhe (c. de Maria Cardona i ctra. d'Hortsavinyà): bloc en L de galeries amb baranes de vidre blau i cantells granat, testers de
franges vermelles, escala d'incendis al tester de migdia, torre de l'ascensor, cos baix de tramuntana amb pantalla al terrat i terrassa amb piscina.

Fonts (vegeu README.md): planta del Catastro INSPIRE 1273301DG7017S i carrers i piscina d'OpenStreetMap; composició i alçades de vistes
públiques de Google Maps (febrer de 2025), només com a referència. DEDUÏT: el Catastro i OpenStreetMap col·loquen l'hotel amb 11 m de
diferència; s'ha posat al mig, que és el que quadra amb les vistes des dels dos carrers. PROVISIONAL: alçades (±1 m), planta baixa i terrassa.

Ús (sempre després de hotels_garbi.py):  python blender/heroes/hotel_jadhe.py
"""
import numpy as np
from shapely.geometry import Polygon
import llobet_guri as K, placa_ferrer as PF, hotels_garbi as HG
from llobet_guri import R, V, Wall, beam, prism
from hotels_garbi import COMU, n_, tex_room, tex_glassrail, grid, gallery, roof, box, pool, wall_line, palms, bushes, gz
from hospital import write
from desa import desa

DX = 5.0
P = lambda *q: [V(471000 + x + DX, 4607000 + y) for x, y in q]; P0 = lambda *q: [V(471000 + x, 4607000 + y) for x, y in q]
ELL = P((156.7, 120.0), (171.7, 113.8), (196.4, 173.0), (181.5, 179.2), (179.1, 173.4), (164.2, 179.6), (158.1, 165.0), (173.0, 158.8))
NORD = P((181.5, 179.2), (196.4, 173.0), (201.6, 185.4), (186.3, 191.9))
g = 19.5; POD, FH, N, NN = 6.3, 2.85, 8, 6; z0 = g + POD; TOP = z0 + N * FH; TN = z0 + NN * FH; B0 = 17.0
M = {**COMU, "crema": n_((228, 212, 180)), "granat": n_((122, 62, 55), 6), "roig": n_((178, 88, 70), 6), "roig_clar": n_((206, 116, 94), 6), "blanc_n": n_((236, 232, 222)), "hab": (tex_room((226, 208, 172), (74, 48, 42), (82, 92, 98), 2, .6), None),
     "finestral": (tex_room((226, 208, 172), (74, 48, 42), (78, 88, 92), 3, .74), None), "vidre_blau": (tex_glassrail((104, 142, 206), 2), None), "blau_fosc": ((72, 92, 146), 0), "granet": n_((124, 84, 72), 16), "vidre_mat": (tex_glassrail((196, 206, 214), 2), None), "pantalla": n_((206, 206, 204)), "terra": n_((196, 172, 146), 8), "verd": (K.noise_img(128, 128, (70, 84, 62), 16, 4), 1.4), "senyal": ((236, 236, 230), 0)}


def bands(w, u0, u1, a, b, d=0.0, step=2):       # franges de dos vermells, de dos en dos pisos
    z, i = a, 0
    while z < b - .01: y = min(b, z + step * FH); w.face(R(u0, u1, z, y), "roig" if i % 2 else "roig_clar", d=d); z, i = y, i + 1


def galleries(w, n, u0=.15, u1=None, top=None):
    u1 = w.L - .15 if u1 is None else u1; zs = [z0 + i * FH for i in range(n)]; t = z0 + n * FH; w.face(R(0, w.L, B0, z0), "crema"); grid(w, "hab", 0, w.L, z0, t, 3.4, FH); gallery(w, u0, u1, zs, 1.35, "granat", "vidre_blau", part="blau_fosc", bay=3.4, th=.42, up=.05)
    w.bar(0, w.L, t - .3, t + .12, 1.35, "granat")


def podium(w, u0, u1):                            # planta baixa i entresolat amb la faixa fosca
    grid(w, "finestral", u0, u1, g + .15, g + 2.75, 3.2, 2.6, .03); w.bar(u0 - .4, u1 + .4, g + 2.95, g + 3.75, .1, "granat"); grid(w, "finestral", u0, u1, g + 3.85, z0 - .5, 3.2, 1.95, .03)


def body():
    ws = [Wall(a, b) for a, b in zip(ELL, ELL[1:] + ELL[:1])]; south, east, north, inner, armn, arme, arms, west = ws
    for w in (east, armn, arms, west): galleries(w, N)
    podium(west, 1.5, west.L - 2); podium(arms, 1, arms.L - 2); podium(armn, 1, armn.L - 1.5); inner.face(R(0, inner.L, B0, TOP), "crema"); north.face(R(0, north.L, B0, TOP), "roig")
    # tester de migdia: franges, pilastra i costats clars; escala d'incendis de baranes massisses
    for w, a, b, p in ((south, 1.7, south.L - 2.2, 6.9), (arme, 1.6, arme.L - 1.4, None)):
        for u0, u1 in ((0, a), (b, w.L)): w.face(R(u0, u1, B0, TOP), "blanc_n")
        w.face(R(a, b, B0, z0), "crema"); bands(w, a, b, z0, TOP)
        if p: bands(Wall(w.p(0, 0, .35)[:2], w.p(w.L, 0, .35)[:2]), p, p + 1.7, z0, TOP + .5); [K.quad("roig", w.p(u, z0, x0), w.p(u, z0, x1), w.p(u, TOP + .5, x1), w.p(u, TOP + .5, x0)) for u, x0, x1 in ((p, 0, .35), (p + 1.7, .35, 0))]
    w = south
    for i in range(N):
        y = z0 + i * FH; m = y + FH / 2
        for a, b, d in (((1.9, y), (5.2, m), 2.5), ((5.2, m), (1.9, y + FH), 1.2)): beam(w.p(*a, d) if len(a) == 3 else w.p(a[0], a[1] + .45, d), w.p(b[0], b[1] + .45, d), .1, .95, "roig"); beam(w.p(a[0], a[1], d - .55), w.p(b[0], b[1], d - .55), 1.05, .1, "granat")
        w.bar(5.2, 6.4, m - .1, m + .95, 2.55, "roig", d0=2.45); w.bar(5.2, 6.4, m - .1, m, 2.5, "granat"); w.bar(6.3, 6.4, m - .1, m + .95, 2.55, "roig"); w.bar(.9, 1.9, y - .1, y + .95, 2.55, "roig", d0=2.45); w.bar(.9, 1.9, y - .1, y, 2.5, "granat"); w.bar(.9, 1.0, y - .1, y + .95, 2.55, "roig")
    for u in (1.9, 5.2): beam(w.p(u, g, 1.85), w.p(u, TOP, 1.85), .16, .16, "granat")
    w.bar(.9, 6.4, TOP - .1, TOP + .95, 2.55, "roig", d0=2.45); w.bar(.9, 6.4, TOP - .1, TOP, 2.5, "granat")
    # torre de l'ascensor al tester del braç
    c = arme.L * .42; pr = [np.array(arme.p(u, 0, d)[:2]) for u, d in ((c - 1.5, -1.5), (c + 1.5, -1.5), (c + 1.5, 1.7), (c - 1.5, 1.7))]; pr = pr if Polygon(pr).exterior.is_ccw else pr[::-1]; prism(pr, B0, TOP + 1.6, "roig")
    hd = [np.array(arme.p(u, 0, d)[:2]) for u, d in ((c - 1.9, -1.8), (c + 1.9, -1.8), (c + 1.9, 2.1), (c - 1.9, 2.1))]; hd = hd if Polygon(hd).exterior.is_ccw else hd[::-1]; prism(hd, TOP + 1.6, TOP + 4.2, "granat", bottom=True); arme.bar(c - .7, c + .7, g + 6, TOP - 6, 1.78, "fosc", d0=1.7); arme.bar(c - .65, c + .65, TOP - 9, TOP - 6.4, 2.5, "metall", d0=1.7)
    # terrats: el gran amb barana de vidre, el de tramuntana amb la pantalla
    K.flat(ELL, TOP, "terrat")
    for x in ws:
        x.bar(0, x.L, TOP, TOP + .12, .02, "granat", d0=-.2); n = max(1, round(x.L / 2)); K.emit("vidre_blau", [x.p(0, TOP + .12, -.1), x.p(x.L, TOP + .12, -.1), x.p(x.L, TOP + 1.1, -.1), x.p(0, TOP + 1.1, -.1)], [(0, 1, 2), (0, 2, 3), (0, 2, 1), (0, 3, 2)], [(0, 0), (n / 2, 0), (n / 2, 1), (0, 1)])
    box(P((176, 146), (183, 143), (187, 152.6), (180, 155.6)), TOP, TOP + 2.8, "crema")


def nord():
    ws = [Wall(a, b) for a, b in zip(NORD, NORD[1:] + NORD[:1])]; galleries(ws[1], NN); galleries(ws[3], NN); w = ws[2]; w.face(R(0, w.L, B0, TN), "roig"); [w.face(R(a, b, B0, TN), "blanc_n", d=.02) for a, b in ((0, 1.2), (w.L - 1.2, w.L))]
    K.flat(NORD, TN, "terrat"); q = [np.array(p) for p in Polygon(NORD).buffer(-1.0, join_style=2).exterior.coords[:-1]]; q = q if Polygon(q).exterior.is_ccw else q[::-1]; prism(q, TN, TN + 3.1, "pantalla", top="terrat")
    for a, b in zip(q, q[1:] + q[:1]):
        x = Wall(a, b)
        for u in np.arange(0, x.L, 2.2): x.bar(u, u + .06, TN, TN + 3.1, .05, "metall")


TER = P0((147.6, 111.5), (161.4, 107.6), (161.7, 120.0), (178.0, 158.8), (163.1, 165.0), (169.2, 179.6), (160.2, 181.0), (154.8, 160.5), (149.0, 133.0))


def terrace():
    """Terrassa plana sobre el carrer: mur de granit, plafons de vidre amb marc vermell, piscina, palmeres i fanals de bola."""
    K.flat(TER, g, "terra"); edge = [TER[6], TER[7], TER[8], TER[0], TER[1]]
    for a, b in zip(edge, edge[1:]):
        x = Wall(a, b); x.face(R(0, x.L, B0 - 1, g + .55), "granet"); y = Wall(b, a); y.face(R(0, y.L, g - .1, g + .55), "granet", d=.2); x.bar(0, x.L, g + .55, g + .65, .04, "granat", d0=-.24); n = max(1, round(x.L / 3)); s = x.L / n
        for i in range(n):
            x.frame(i * s + .02, (i + 1) * s - .02, g + .65, g + 1.95, "granat", .07, .02); K.emit("vidre_mat", [x.p(i * s, g + .7, -.03), x.p((i + 1) * s, g + .7, -.03), x.p((i + 1) * s, g + 1.9, -.03), x.p(i * s, g + 1.9, -.03)], [(0, 1, 2), (0, 2, 3), (0, 2, 1), (0, 3, 2)], [(0, 0), (.5, 0), (.5, 1), (0, 1)])
    t = Wall(TER[5], TER[6]); t.face(R(0, t.L, B0 - 1, g), "granet"); pool(P0((156.6, 121.0), (154.6, 120.4), (151.8, 121.4), (150.4, 123.4), (155.2, 138.8), (161.8, 136.6)), g); palms([(156.6, 147.5, 9.5), (158.0, 112.5, 7.0), (165.0, 154.0, 5.5)])
    for x, y in ((151.6, 141.0), (155.0, 153.0), (166.5, 147.0), (151.5, 115.5)): p = P0((x, y))[0]; beam((*p, g), (*p, g + 2.5), .09, .09, "fosc"); [PF.ball((p[0] + d, p[1], g + 2.6), .2, "senyal") for d in (-.4, .4)]; beam((p[0] - .4, p[1], g + 2.4), (p[0] + .4, p[1], g + 2.4), .05, .05, "fosc")
    # cos de serveis de granit del c. de Timbor de Fenollet, amb el rètol, i cos baix de migdia
    r = P0((160.2, 182.0), (170.0, 180.6), (173.0, 195.4), (163.2, 196.0)); box(r, B0, g + 3.0, "granet"); w = Wall(r[3], r[0]); w.face(R(2, 3.1, g, g + 2.2), "fosc", d=.02); write(w, "htop JADHE", 4.6, g + 1.7, .8, .04, "senyal")
    box(P((157.4, 114.8), (170.6, 109.4), (171.9, 112.6), (158.7, 118.0)), B0, g + 3.6, "crema")
    e = [np.array(Wall(ELL[1], ELL[2]).p(u, 0, 3.7)[:2]) for u in (0, 20, 42, 62)]                      # tanca verda de la carretera
    for a, b in zip(e, e[1:]):
        l = float(np.linalg.norm(b - a)); m = round(l / 3)
        for i in range(m):
            x = Wall(a + (b - a) * i / m, a + (b - a) * (i + 1) / m); ys = [gz(x.p(u, 0, 0)[:2]) for u in (0, x.L)]
            for v, zz in ((x, ys), (Wall(x.p(x.L, 0)[:2], x.P), ys[::-1])): v.face(Polygon([(0, zz[0] - .3), (v.L, zz[1] - .3), (v.L, zz[1] + 1.7), (0, zz[0] + 1.7)]), "verd", d=.02)
            beam((*x.P, ys[0]), (*x.P, ys[0] + 1.95), .06, .06, "metall")


J = lambda ps: Polygon([K.game(*p)[:2] for p in ps]); STRIP = [np.array(Wall(ELL[1], ELL[2]).p(u, 0, d)[:2]) for u, d in ((0, 3.6), (62, 3.6), (62, 3.8), (0, 3.8))]
if __name__ == "__main__":
    solids = [("", ELL), ("_nord", NORD), ("_serveis", P0((160.2, 182.0), (170.0, 180.6), (173.0, 195.4), (163.2, 196.0))), ("_migdia", P((157.4, 114.8), (170.6, 109.4), (171.9, 112.6), (158.7, 118.0))), ("_terrassa", TER), ("_tanca", STRIP)]
    old = [V(471000 + x, 4607000 + y) for x, y in ((156.7, 120), (171.7, 113.8), (197.2, 173.5), (198.8, 189.4), (187.6, 194.2), (179, 179.5), (164.2, 180), (157.6, 165), (172.6, 158.8))]
    osm = P0((206.4, 172.2), (183.1, 112.3), (164.6, 119.4), (179.2, 156.9), (166.1, 161.9), (173.4, 180.8), (186.5, 175.7), (193, 190), (205.8, 185), (201, 174.5))   # el bloc genèric del joc
    desa("Heroi_HotelJadhe", M, solids, [body, nord, terrace], recinte=[J(ELL).convex_hull.buffer(1), J(old).buffer(1.5), J(TER).buffer(.5), J(osm).buffer(1.2), J(P0((175.5, 173.6), (181.6, 171.5), (187.5, 190), (184, 192.5))).buffer(1), J(P0((159, 109), (170.5, 109), (173, 116), (159, 119))).buffer(.6)], around=.4)
