#!/usr/bin/env python3
"""
Can Quadras (c. del Romaní, 26 - c. de l'Església, 20): casa historicista de cantonada rodona, amb balcó corregut al primer pis
del c. del Romaní, garlandes, reixes de forja i la imatge de sant Josep sobre la mènsula de l'escut.
Substitueix la versió pintada de `patrimoni_heroes.py`.

Fonts (vegeu README.md): planta del Catastro INSPIRE 1670321DG7017S; composició de la fitxa 96248 dels Mapes de Patrimoni
Cultural; façanes mesurades amb les fotos de l'usuari i vistes públiques de Google Maps, només com a referència visual (±0,3 m).
PROVISIONAL: alçades del segon pis i de l'ampit, façana del jardí, escut i imatge (simplificats).

Ús (sempre després de patrimoni_heroes.py):  python blender/heroes/can_quadras.py
"""
import numpy as np
from shapely.geometry import Polygon
import llobet_guri as K, placa_ferrer as PF
from llobet_guri import R, V, Wall, beam, prism, quad
from la_quadra import relief
import facana as FA
from desa import desa

NAME = "Heroi_CanQuadras"; O = V(471500, 4606900); P = lambda *q: [O + V(*p) for p in q]
C, S, E, G1, G0 = P((25.2, 14.4), (29.3, 5.5), (37.9, 19.5), (40.5, 13.7), (41.7, 10.7))
BACK = P((29.3, 5.5), (34.0, 7.5), (37.2, 8.8), (39.3, 9.7), (41.7, 10.7), (40.5, 13.7), (37.9, 19.5))
G = FA.ground_max(P((24.5, 14.6), (28.7, 5.3), (37.6, 20.2))); z = lambda h: G + h; BASE = G - 1.5
F1, F2, EAVE, TOP = 4.65, 8.6, 11.9, 12.75; RAD = .85
A, B = Wall(E, C), Wall(C, S); tA, tB = A.t, B.t                       # Església i Romaní
c0, c1 = C - tA * RAD, C + tB * RAD; A, B = Wall(E, c0), Wall(c1, S)
bez = lambda t: c0 * (1 - t) ** 2 + 2 * C * t * (1 - t) + c1 * t * t
ARC = [bez(t) for t in np.linspace(0, 1, 7)]; ROUND = [Wall(a, b) for a, b in zip(ARC, ARC[1:])]
RING = [*ARC, *BACK]
MATS = FA.base((226, 194, 144), pedra=(204, 184, 148), persiana=(64, 96, 92), porta=(112, 60, 38), estuc_carreu=(FA.ashlar((228, 196, 146)), 4.0), imatge=((226, 218, 200), 0), escut=((112, 100, 84), 0))


def bands(w, l=0.0, r=0.0, gap=None):
    a, b = -l, w.L + r
    for u0, u1 in ([(a, gap - .9), (gap + .9, b)] if gap else [(a, b)]): w.bar(u0, u1, BASE, z(.5), .07, "socol")
    FA.courses(w, a, b, [(z(4.0), z(4.1), .06), (z(4.42), z(4.52), .1), (z(4.52), z(F1), .2), (z(8.32), z(8.42), .07), (z(8.42), z(F2), .16), (z(11.35), z(11.45), .05), (z(EAVE - .2), z(EAVE - .1), .18), (z(EAVE - .1), z(EAVE), .34)], "pedra_clara")


def garland(w, c, h, n=3):                                             # merlets trilobats sobre les finestres
    w.bar(c - .8, c + .8, z(h), z(h + .07), .1, "pedra_clara")
    for i in range(n): u = c + (i - (n - 1) / 2) * .5; relief(w, Polygon([(u - .17, z(h + .07)), (u + .17, z(h + .07)), (u + .12, z(h + .22)), (u, z(h + .38)), (u - .12, z(h + .22))]), 0, .09, "pedra_clara")


def frieze(w, u0, u1):                                                 # fris de fulles entre les dues motllures
    for u in np.arange(u0 + .14, u1 - .1, .25): relief(w, Polygon([(u, z(4.12)), (u + .1, z(4.26)), (u, z(4.4)), (u - .1, z(4.26))]), 0, .05, "pedra")


def panel(w, c, hw=.72):                                               # plafó amb flor i volutes
    w.bar(c - hw, c + hw, z(4.1), z(4.42), .05, "pedra_clara")
    for i, r in ((0, .15), (-.27, .1), (.27, .1), (-.48, .08), (.48, .08)): relief(w, Polygon([(c + i + r * np.cos(a), z(4.26) + r * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 8)[:-1]]), .05, .1, "pedra")


def facade(w, axes, door, first, second):
    g = [R(c - .55, c + .55, z(.35), z(3.6)) if i != door else R(c - .68, c + .68, z(.02), z(3.45)) for i, c in enumerate(axes)]
    p1 = [R(c - .55, c + .55, z(F1 + .03), z(7.3)) for c in axes]; p2 = [R(c - .48, c + .48, z(F2 + .05 if i in second else 9.25), z(11.0)) for i, c in enumerate(axes)]
    ops = [(o, .28, "persiana" if i != door else "porta_reixa") for i, o in enumerate(g)] + [(o, .24, "persiana") for o in p1 + p2]
    w.wall(R(0, w.L, BASE, z(EAVE)), "estuc_carreu", [(o, d, None) for o, d, _ in ops])
    for o, d, m in ops: w.face(o, m, d=-d, uv01=True)
    for i, c in enumerate(axes):
        FA.surround(w, g[i], .2, .05, "pedra"); FA.surround(w, p1[i], .17, .04, "pedra_clara"); FA.surround(w, p2[i], .12, .04, "pedra_clara")
        if i != door: FA.grille(w, c - .62, c + .62, z(.3), z(3.66), .16)
        garland(w, c, 7.62); panel(w, c)
        if first == "rail": FA.balcony(w, c - .95, c + .95, z(F1), .62, (c - .6, c + .6)) if i == 1 else FA.rail(w, c - .6, c + .6, z(F1), .12, 1.0)
        if i in second: FA.balcony(w, c - .85, c + .85, z(F2), .45, (c - .55, c + .55), ch=.3)
        else:
            w.bar(c - .72, c + .72, z(9.12), z(9.25), .16, "pedra_clara"); [FA.corbel(w, c + s * .5, z(9.12), .13, .26, .08, "pedra_clara") for s in (-1, 1)]
    for a, b in zip([-.1] + [c + .75 for c in axes], [c - .75 for c in axes] + [w.L]): frieze(w, a, b)
    bands(w, gap=axes[door] if door else None)


def romani():
    w = B; ax = [.55, 3.6, 6.75]; facade(w, ax, 2, "corregut", (1,))
    a, b = -.35, w.L - 1.15                                            # balcó corregut dels tres finestrals
    FA.balcony(w, a, b, z(F1), .78, [.0, 1.15, 2.05, 5.0, 6.1, 7.35], ch=.55); beam(w.p(5.2, z(F1), .72), w.p(5.2, z(F1 + 1), .72), .05, .05, "forja")
    for u0, u1 in ((1.3, 2.75), (4.4, 5.85), (w.L - 1.0, w.L)):        # pilastres encoixinades de la planta baixa
        for h in np.arange(.6, 3.9, .47): w.bar(u0 + .08, u1 - .08, z(h), z(h + .41), .06, "pedra_clara")
    x = 5.0; beam(w.p(x, z(F1), .1), w.p(x, z(EAVE - .2), .1), .1, .1, "forja")     # baixant


def esglesia():
    w = A; facade(w, [1.7, 5.85, 10.9], None, "rail", (1,))
    for h in np.arange(.6, 11, .47):                                   # cantonera del costat del jardí
        if not 3.9 < h < 4.6 and not 8.2 < h < 8.6: w.bar(0, .55 if round(h / .47) % 2 else .42, z(h), z(h + .42), .05, "pedra_clara")


def corner():
    for w in ROUND:
        w.wall(R(0, w.L, BASE, z(EAVE)), "estuc"); bands(w, .02, .02)
        for h in np.arange(.6, 3.9, .47): w.bar(-.01, w.L + .01, z(h), z(h + .41), .05, "pedra_clara")
    n = -(tB - tA); n = n / np.linalg.norm(n); m = bez(.5); s = V(-n[1], n[0])      # imatge sobre la mènsula, amb dosseret
    def ring(r, d, k=8): return [m + n * d + s * (r * np.cos(a)) + n * (r * np.sin(a)) for a in np.linspace(0, 2 * np.pi, k + 1)[:-1]]
    for h0, h1, r, d, q in ((4.75, 4.95, .12, .02, "escut"), (4.95, 5.2, .22, .06, "escut"), (5.2, 5.55, .32, .1, "escut"), (5.55, 5.63, .38, .14, "escut"), (5.63, 5.75, .27, .16, "imatge"),
                            (7.75, 7.95, .3, .16, "escut"), (7.95, 8.25, .36, .14, "escut"), (8.25, 8.4, .26, .08, "escut")): prism(ring(r, d), z(h0), z(h1), q, bottom=True)
    relief(Wall(m - s * .25 + n * .4, m + s * .25 + n * .4) if np.dot(Wall(m - s, m + s).n, n) > 0 else Wall(m + s * .25 + n * .4, m - s * .25 + n * .4), Polygon([(.07, z(5.0)), (.43, z(5.0)), (.5, z(5.2)), (.5, z(5.5)), (0, z(5.5)), (0, z(5.2))]), 0, .06, "pedra")
    for h0, h1, r0 in ((5.75, 6.1, .21), (6.1, 6.55, .18), (6.55, 6.85, .2), (6.85, 7.0, .13), (7.0, 7.08, .06)): prism(ring(r0, .17), z(h0), z(h1), "imatge", bottom=True)
    prism(ring(.105, .18), z(7.06), z(7.32), "imatge", bottom=True)
    kid = lambda r: [q + s * .19 + n * .06 for q in ring(r, .2)]; prism(kid(.09), z(6.6), z(6.88), "imatge", bottom=True); prism(kid(.07), z(6.9), z(7.05), "imatge", bottom=True)


def rest():
    for a, b in zip(BACK, BACK[1:]):
        w = Wall(a, b); gar = np.allclose(b, E)
        hs = [(R(c - .5, c + .5, z(h), z(h + 1.9)), .2, "persiana") for c in (1.6, 4.4) for h in (5.2, 9.0)] if gar else []
        w.wall(R(0, w.L, BASE, z(EAVE)), "estuc" if gar else "mitgera", hs)
        for a_, b_, d in ((EAVE - .1, EAVE, .2),): w.bar(0, w.L, z(a_), z(b_), d, "pedra_clara")
    q = RING; K.flat(q, z(EAVE + .02), "terrat")
    for a, b in zip(q, q[1:] + q[:1]):
        w = Wall(a, b); w.face(R(0, w.L, z(EAVE), z(TOP)), "estuc")
    FA.parapet(q, z(EAVE), z(TOP), cap="pedra_clara")
    for w, us in ((A, (.2, 4.2, 8.4, A.L - .2)), (B, (.2, 4.4, B.L - .25))):
        for u in us: w.bar(u - .2, u + .2, z(EAVE), z(TOP + .14), .06, "pedra_clara", d0=-.28)
    prism(P((34.0, 7.5), (37.2, 8.8), (35.9, 11.5), (32.8, 10.2)), z(EAVE), z(14.4), "mitgera", top="terrat")       # caixa de l'escala
    prism(P((40.5, 13.7), (50.5, 17.9), (51.9, 15.0), (44.8, 12.0), (41.7, 10.7)), BASE, z(3.3), "mitgera", top="terrat")
    # mur del jardí, amb la porteta d'arc i la glicina
    e = Wall(E + V(.93, .37) * 11.0, E); j = Wall(P((50.5, 17.9))[0], e.p(0, 0)[:2])
    for w in (e, j):
        w.face(R(0, w.L, BASE, z(2.6)), "mitgera"); x = Wall(w.p(w.L, 0, -.3)[:2], w.p(0, 0, -.3)[:2]); x.face(R(0, x.L, BASE, z(2.6)), "mitgera"); w.bar(-.05, w.L, z(2.6), z(2.78), .08, "socol", d0=-.36)
        PF.solid(NAME + ("_mur" if w is e else "_mur2"), [w.p(0, 0)[:2], w.p(w.L, 0)[:2], w.p(w.L, 0, -.3)[:2], w.p(0, 0, -.3)[:2]], 0)
    u = e.L - 1.7; door = Polygon([(u - .42, z(-.05)), (u + .42, z(-.05))] + [(u + .42 * np.cos(a), z(1.85) + .42 * np.sin(a)) for a in np.linspace(0, np.pi, 9)]); e.face(door, "porteta", d=.01); FA.surround(e, door, .08, .03, "socol")
    rng = np.random.default_rng(4)
    for i in range(16):
        c = e.p(.6 + i * (e.L - 1.0) / 16, 0, rng.uniform(-.9, .05)); r = rng.uniform(.4, .75); h = z(2.75 + rng.uniform(0, .5))
        k = [V(c[0] + r * np.cos(a), c[1] + r * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 7)[:-1]]; o = V(c[0], c[1])
        prism([o + (q_ - o) * .7 for q_ in k], h - r * .5, h - r * .2, "glicina", bottom=True); prism(k, h - r * .2, h + r * .25, "glicina", bottom=True); prism([o + (q_ - o) * .6 for q_ in k], h + r * .25, h + r * .55, "glicina")


MATS["porteta"] = ((66, 84, 80), 0); MATS["glicina"] = (K.noise_img(128, 128, (74, 112, 48), 26, 4), 1.2)
if __name__ == "__main__":
    desa(NAME, MATS, [("", RING), ("_annex", P((40.5, 13.7), (50.5, 17.9), (51.9, 15.0), (44.8, 12.0), (41.7, 10.7)))], [romani, esglesia, corner, rest], around=.3)
