#!/usr/bin/env python3
"""
Can Dalmau (c. de Sant Pere, 1-15): casa cantonera amb xamfrà, terrassa de columnes, tanca del jardí i pavelló d'estiu a l'altra cantonada.
Substitueix la versió pintada de `patrimoni_heroes.py`.

Fonts (vegeu README.md): plantes del Catastro INSPIRE 2071122DG7027S (casa) i 2071101DG7027S (pavelló) i composició de la fitxa 96399 dels
Mapes de Patrimoni Cultural. Façanes mesurades amb les fotos de la fitxa i l'amplada del Catastro, només com a referència. DEDUÏT: el
pavelló és la parcel·la de la cantonada de migdia, perquè a les fotos la tanca del jardí uneix els dos edificis. PROVISIONAL: alçades
(±0,4 m), façanes de l'interior, posició exacta de les columnes i jardí.

Ús (sempre després de patrimoni_heroes.py):  python blender/heroes/can_dalmau.py
"""
import numpy as np
from shapely.geometry import Polygon, LineString
import llobet_guri as K, facana as FA
from llobet_guri import R, V, Wall, beam, prism
from la_quadra import relief
from can_marre import baluster
from desa import desa

O = V(471400, 4606800); P = lambda *q: [O + V(*p) for p in q]
HOUSE = P((541.9, 182.6), (535.0, 197.2), (531.4, 198.4), (526.7, 196.3), (534.0, 182.1), (535.4, 179.6), (536.6, 180.1))
TER = P((542.6, 181.3), (541.9, 182.6), (536.6, 180.1), (535.4, 179.6), (538.0, 174.5), (540.7, 175.7), (538.9, 179.6))
PAV = P((549.6, 151.5), (554.1, 153.5), (554.7, 155.8), (549.8, 166.1), (543.8, 163.2), (547.8, 155.1))
e, x, n = (Wall(HOUSE[i], HOUSE[i + 1]) for i in range(3)); gw = Wall(PAV[3], TER[0]); ps, px, pe = (Wall(PAV[i], PAV[i + 1]) for i in range(3))
G = FA.ground_max([w.p(u, 0, 1)[:2] for w in (e, x, n) for u in (0, w.L)]); GP = FA.ground_max([w.p(u, 0, 1)[:2] for w in (ps, px, pe) for u in (0, w.L)]); z = lambda h: G + h; y = lambda h: GP + h; B0 = min(G, GP) - 1.8
arch = FA.round_door
M = FA.base((226, 200, 150), pedra=(192, 176, 144), persiana=(132, 62, 48), porta=(70, 48, 38), carreus=(FA.ashlar((228, 202, 152), 512, 512, 12, 5, .87), 5.0), baix=(FA.ashlar((222, 192, 140), 512, 512, 10, 5, .72), 4.6), socol_m=(K.noise_img(128, 128, (146, 126, 98), 9, 5), 2.0),
            fusta=((92, 68, 50), 0), roure=(FA.tex_glass((190, 140, 78)), None), vidre=(FA.tex_glass((176, 168, 150)), None), panell=((44, 42, 42), 0), blanc=((222, 214, 192), 0), bardissa=(K.noise_img(128, 128, (72, 102, 54), 26, 4), 1.2), ferro=((40, 42, 42), 0))


def balustrade(w, u0, u1, z0, h, m="blanc", d=-.12, step=.24):
    w.bar(u0, u1, z0, z0 + .1, d + .12, m, d0=d - .12); w.bar(u0, u1, z0 + h - .12, z0 + h, d + .15, m, d0=d - .15)
    for u in np.arange(u0 + step / 2, u1, step): p = w.p(u, 0, d); [prism([np.array(p[:2]) + r * V(np.cos(t), np.sin(t)) for t in np.linspace(0, 2 * np.pi, 7)[:-1]], z0 + a, z0 + b, m) for r, a, b in ((.045, .1, .2), (.075, .2, .42), (.045, .42, h - .12))]


def facade(w, low, up, balcs, H=(4.35, 7.85), doors=()):
    ops = [(arch(c, r, z(a), z(b)), .24, m) for c, r, a, b, m in low] + [(R(c - .5, c + .5, z(a), z(7.05)), .2, "persiana") for c, a in up]
    FA.holes(w, R(0, w.L, z(4.35), z(8.05)), "carreus", ops[len(low):]); FA.holes(w, R(0, w.L, B0, z(4.35)), "baix", ops[:len(low)])
    for (c, r, a, b, m), (o, _, _) in zip(low, ops): FA.surround(w, o, .2, .05, "pedra"); a > .5 and w.bar(c - r - .25, c + r + .25, z(a) - .14, z(a), .16, "pedra")
    for (c, a), (o, _, _) in zip(up, ops[len(low):]): FA.surround(w, o, .16, .045, "pedra"); a > 4.8 and w.bar(c - .7, c + .7, z(a) - .12, z(a), .13, "pedra")
    cut = sorted((c - r - .2, c + r + .2) for c, r, a, _, _ in low if a < .5); u = 0
    for a, b in cut + [(w.L, w.L)]: w.bar(u, a, B0, z(.9), .06, "socol_m"); u = b
    for a, b, d in ((4.3, 4.42, .1), (4.42, 4.52, .05), (7.62, 7.7, .06), (7.9, 8.0, .2), (8.0, 8.1, .34), (8.1, 8.2, .44)): w.bar(0, w.L, z(a), z(b), d, "pedra")
    for u in np.arange(.12, w.L, .24): w.bar(u - .06, u + .06, z(7.76), z(7.9), .14, "pedra")
    for c, h, d in balcs: FA.balcony(w, c - h, c + h, z(4.5), d, corbels=(c - h * .6, c + h * .6))
    for c, r, a, b, m in low:
        if a > .5 and m == "persiana": FA.rail(w, c - r - .15, c + r + .15, z(a), .2, .38, scroll=False)


def house():
    N = e.L; sh = "persiana"
    facade(e, [(N - 3.0, .62, -.1, 2.75, "porta"), (N - 6.5, .5, 1.15, 2.75, "vidre"), (N - 9.7, .5, 1.15, 2.75, sh), (N - 10.9, .5, 1.15, 2.75, sh), (N - 14.0, .5, 1.15, 2.75, "vidre")], [(N - 3.0, 4.5), (N - 6.5, 5.25), (N - 10.3, 5.25), (N - 14.0, 5.25)], [(N - 3.0, 1.35, .85)])
    c = x.L / 2; facade(x, [(c, .72, 1.15, 2.7, sh)], [(c, 4.5)], [(c, 1.35, .75)]); x.bar(c - 1.24, c + 1.24, z(4.56), z(5.4), .67, "panell", d0=.66)
    facade(n, [(2.4, .62, 1.15, 2.75, sh)], [(2.4, 4.5)], [(2.4, 1.15, .8)])
    for u in (N - 14, N - 10.3, N - 6.5): e.face(R(u - .3, u + .3, z(.25), z(.6)), "ferro", d=.07)
    for i in range(3, 7): w = Wall(HOUSE[i], HOUSE[(i + 1) % 7]); w.face(R(0, w.L, B0, z(8.2)), "carreus" if i > 4 else "mitgera")
    s = Wall(HOUSE[6], HOUSE[0]); s.face(R(2.2, 3.2, z(4.5), z(6.9)), sh, d=.012, uv01=True); s.face(R(2.0, 3.4, z(.1), z(2.6)), "vidre", d=.012, uv01=True); s.bar(0, s.L, z(8.0), z(8.2), .4, "pedra")
    K.flat(HOUSE, z(8.15), "terrat"); w = x                                                               # coronament: xamfrà massís i balustrades als costats
    x.bar(-.1, x.L + .1, z(8.2), z(9.2), .02, "estuc", d0=-.3); x.bar(-.15, x.L + .15, z(9.2), z(9.34), .12, "pedra", d0=-.38); x.bar(c - 1.1, c + 1.1, z(9.34), z(9.55), .02, "estuc", d0=-.3)
    for w, seg in ((e, 4), (n, 1), (s, 2)):
        k = np.linspace(0, w.L, seg + 1)
        for u in k: a = min(max(u, .25), w.L - .25); w.bar(a - .25, a + .25, z(8.2), z(9.2), .04, "estuc", d0=-.34); w.bar(a - .3, a + .3, z(9.2), z(9.3), .1, "pedra", d0=-.4)
        for a, b in zip(k, k[1:]): balustrade(w, a + .28, b - .28, z(8.2), .95)
    for i in (3, 4, 5): w = Wall(HOUSE[i], HOUSE[(i + 1) % 7]); w.bar(0, w.L, z(8.15), z(8.9), 0, "mitgera", d0=-.2)
    for q, h, r in ((V(-3.4, 2.4), 2.6, .22), (V(-5.0, 5.4), 1.9, .3)): p = HOUSE[0] + q; prism([p + r * V(a, b) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], z(8.1), z(8.2 + h), "estuc"); prism([p + (r + .08) * V(a, b) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], z(8.2 + h), z(8.34 + h), "teula_cantell", bottom=True)


def terrace():
    T = z(4.2); K.flat(TER, T, "terrat"); K.flat(TER, T - .3, "blanc", up=False)
    for i in range(len(TER)):
        w = Wall(TER[i], TER[(i + 1) % len(TER)])
        if i in (1, 2): continue
        w.face(R(0, w.L, T - .45, T + .02), "estuc"); w.bar(0, w.L, T - .1, T + .02, .14, "pedra")
        if i == 0: w.face(R(0, w.L, B0, T), "carreus"); continue
        if w.L > .8: balustrade(w, .2, w.L - .2, T, .9)
    disc = lambda p, r, k=10: [p + r * V(np.cos(t), np.sin(t)) for t in np.linspace(0, 2 * np.pi, k + 1)[:-1]]; sq = lambda p, r: [p + r * V(a, b) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    o = Polygon(TER); ins = lambda q: np.array(o.buffer(-.28).exterior.interpolate(o.buffer(-.28).exterior.project(__import__("shapely").Point(*q))).coords[0])
    for i in (0, 4, 5, 6): p = ins(TER[i]); prism(sq(p, .2), B0, T - .4, "estuc"); prism(sq(p, .24), T, T + 1.0, "estuc"); prism(sq(p, .3), T + 1.0, T + 1.1, "pedra", bottom=True)
    for i, d in ((4, V(.35, .1)), (5, V(-.3, .25))):                                                              # parelles de columnes amb arquitrau
        p = ins(TER[i]) + d
        for s in (-.24, .24): q = p + V(.9, .42) * s; prism(disc(q, .13), T + 1.1, T + 3.0, "blanc"); prism(sq(q, .18), T + 3.0, T + 3.12, "blanc", bottom=True)
        prism([p + V(.9, .42) * a + V(-.42, .9) * b for a, b in ((-.55, -.2), (.55, -.2), (.55, .2), (-.55, .2))], T + 3.12, T + 3.32, "pedra", bottom=True)


def garden():
    w = gw; L = w.L; g = lambda u, h: GP + (G - GP) * u / L + h; a, b = L - 5.0, L - 3.4                          # la porta, entre dos pilars
    for u0, u1 in ((0, a - .6), (b + .6, L)):
        K.quad("socol_m", w.p(u0, B0), w.p(u1, B0), w.p(u1, g(u1, .95)), w.p(u0, g(u0, .95))); K.quad("estuc", w.p(u0, g(u0, .95)), w.p(u1, g(u1, .95)), w.p(u1, g(u1, 1.6)), w.p(u0, g(u0, 1.6)))
        K.quad("estuc", w.p(u1, B0, -.3), w.p(u0, B0, -.3), w.p(u0, g(u0, 1.6), -.3), w.p(u1, g(u1, 1.6), -.3)); beam(w.p(u0, g(u0, 1.66), -.15), w.p(u1, g(u1, 1.66), -.15), .46, .14, "pedra")
        n = max(2, round((u1 - u0) / .15)); mid = (u0 + u1) / 2; top = lambda u: 2.95 + .38 * ((u - mid) / (u1 - u0) * 2) ** 2 * (1 if u1 - u0 > 4 else -1)
        us = np.linspace(u0, u1, n + 1)
        for u in us: beam(w.p(u, g(u, 1.7), -.15), w.p(u, g(u, top(u)), -.15), .02, .02, "ferro")
        for f in (lambda u: 1.85, lambda u: 2.12, lambda u: top(u) - .25, top):
            for p, q in zip(us[::3], list(us[3::3]) + [us[-1]]): q - p > .01 and beam(w.p(p, g(p, f(p)), -.15), w.p(q, g(q, f(q)), -.15), .035, .03, "ferro")
        for u in np.arange(u0 + .5, u1 - .4, 1.1): h = 1.9 + .5 * np.sin(u * 2.3); w.bar(u - .55, u + .55, g(u, 0), g(u, h), -.75 - .2 * np.sin(u * 5), "bardissa", d0=-1.6)
    for u in (a - .3, b + .3): w.bar(u - .32, u + .32, B0, g(u, 3.35), .08, "estuc", d0=-.55); K.quad("estuc", w.p(u + .32, B0, -.55), w.p(u - .32, B0, -.55), w.p(u - .32, g(u, 3.35), -.55), w.p(u + .32, g(u, 3.35), -.55)); w.bar(u - .4, u + .4, g(u, 3.35), g(u, 3.5), .16, "pedra", d0=-.63); w.bar(u - .3, u + .3, g(u, 3.5), g(u, 3.62), .06, "pedra", d0=-.53)
    for u in np.linspace(a + .02, b - .02, 14): t = (u - a) / (b - a); beam(w.p(u, g(u, .05), -.2), w.p(u, g(u, 2.75 + .55 * np.sin(np.pi * t)), -.2), .025, .025, "ferro")
    for h in (.12, .9, 1.05, 2.6): beam(w.p(a, g(a, h), -.2), w.p(b, g(b, h), -.2), .04, .035, "ferro")


def pavilion():
    fr = [PAV[0], PAV[1], PAV[2], np.array(pe.p(4.4, 0)[:2])]; t = pe.t; back = np.array(PAV[5]); fr += [np.array(LineString([pe.p(4.4, 0)[:2], np.array(pe.p(4.4, 0)[:2]) - pe.n * 12]).intersection(LineString([PAV[4], PAV[5]])).coords[0]), back]
    H = y(7.3); E2 = y(6.5); c = ps.L * .55; m = px.L / 2; twin = [arch(c + s * .5, .4, y(4.75), y(6.05)) for s in (-1, 1)]
    FA.holes(ps, R(0, ps.L, B0, H), "carreus", [(arch(c, .75, y(1.0), y(2.35)), .22, "roure")] + [(o, .22, "roure") for o in twin]); FA.surround(ps, arch(c, .75, y(1.0), y(2.35)), .16, .05, "pedra", sill=True); ps.bar(c - 1.05, c + 1.05, y(.88), y(1.0), .14, "pedra")
    relief(ps, twin[0].buffer(.12).union(twin[1].buffer(.12)).difference(twin[0]).difference(twin[1]), 0, .05, "pedra"); ps.bar(c - 1.1, c + 1.1, y(4.62), y(4.75), .13, "pedra")
    FA.holes(px, R(0, px.L, B0, H), "carreus", [(R(m - .62, m + .62, y(.85), y(3.05)), .22, "roure"), (R(m - .5, m + .5, y(4.1), y(6.45)), .2, "roure")])
    for q in (R(m - .62, m + .62, y(.85), y(3.05)), R(m - .5, m + .5, y(4.1), y(6.45))): FA.surround(px, q, .17, .05, "pedra")
    px.bar(m - .5, m + .5, y(5.95), y(6.45), -.05, "persiana", d0=-.2); px.bar(m - .62, m + .62, y(2.4), y(3.05), -.05, "persiana", d0=-.2); FA.balcony(px, m - 1.05, m + 1.05, y(4.05), .75, corbels=(m - .6, m + .6), scroll=False)
    o = R(0, 4.4, B0, H).union(R(4.4, pe.L, B0, E2)); FA.holes(pe, o, "carreus", [(R(1.5, 2.3, y(5.0), y(6.3)), .2, "persiana"), (R(5.3, 6.2, y(-.1), y(2.6)), .3, "porta"), (R(5.35, 6.05, y(4.9), y(6.1)), .2, "persiana"), (R(8.2, 8.9, y(4.9), y(6.1)), .2, "persiana"), (R(9.3, 10.4, y(1.3), y(2.9)), .25, "vidre")])
    FA.grille(pe, 9.3, 10.4, y(1.3), y(2.9), .05, .13)
    for q in (R(1.5, 2.3, y(5.0), y(6.3)), R(5.3, 6.2, y(-.1), y(2.6)), R(5.35, 6.05, y(4.9), y(6.1)), R(8.2, 8.9, y(4.9), y(6.1))): FA.surround(pe, q, .13, .045, "pedra")
    for w in (ps, px): w.bar(0, w.L, y(3.86), y(3.98), .08, "pedra"); w.bar(0, w.L, B0, y(.6), .05, "socol_m")
    pe.bar(0, pe.L, y(3.86), y(3.98), .08, "pedra"); pe.bar(0, 5.15, B0, y(.6), .05, "socol_m"); pe.bar(6.35, pe.L, B0, y(.6), .05, "socol_m"); beam(pe.p(4.4, y(.6), .07), pe.p(4.4, y(7), .07), .09, .09, "teula_cantell")
    for i in (3, 4, 5): w = Wall(PAV[i], PAV[(i + 1) % 6]); w.face(R(0, w.L, B0, E2 if i < 4 else H), "carreus" if i < 5 else "mitgera")
    w = Wall(fr[3], fr[4]); w.face(R(0, w.L, E2, H), "carreus"); w = Wall(fr[4], fr[5]); w.face(R(0, w.L, E2, H), "carreus")
    # coberta de ràfec ample sobre la cantonada i teulada més baixa al darrere
    out = Polygon(fr).buffer(.85, join_style=2); q = [np.array(p) for p in out.exterior.coords[:-1]]; q = q if out.exterior.is_ccw else q[::-1]; a = np.array([*Polygon(fr).centroid.coords[0], H + 1.45])
    for p0, p1 in zip(q, q[1:] + q[:1]):
        T = [np.array([*p0, H + .1]), np.array([*p1, H + .1]), a]; l = np.linalg.norm(p1 - p0); s = np.linalg.norm(np.cross(np.append(p1 - p0, 0), a - T[0])) / l; k = float(np.dot(a[:2] - p0, (p1 - p0) / l))
        K.emit("teulada", T, ((0, 1, 2),), [(0, 0), (l / 3, 0), (k / 3, s / 3)]); K.quad("teula_cantell", T[0] - (0, 0, .13), T[1] - (0, 0, .13), T[1], T[0])
        for u in np.arange(.12, l, .24): d = (p1 - p0) / l; v = p0 + d * u; i = np.array([-d[1], d[0]]); beam((*(v - i * .05), H + .12), (*(v + i * .25), H + .17), .13, .1, "teula_cantell")
    K.flat(q, H - .02, "fusta", up=False)
    for w, l0, l1 in ((ps, .1, ps.L), (px, .1, px.L), (pe, .1, 4.4)):
        for u in np.arange(l0, l1, .5): w.bar(u - .06, u + .06, H - .22, H - .02, .78, "fusta")
    rear = [fr[3], PAV[3], PAV[4], fr[4]]; f2 = Wall(fr[3], PAV[3]); cob = FA.Coberta(rear, f2, 3.4, E2, 1.0, .3); cob.emit()
    for i in (1, 3): w = Wall(rear[i], rear[(i + 1) % 4]); w.face(cob.outline(w, E2 - .3), "carreus")


if __name__ == "__main__":
    q = lambda a, b: [np.array(gw.p(a, 0)[:2]), np.array(gw.p(b, 0)[:2]), np.array(gw.p(b, 0, -.4)[:2]), np.array(gw.p(a, 0, -.4)[:2])]
    desa("Heroi_CanDalmau", M, [("", HOUSE), ("_terrassa", TER), ("_pavello", PAV), ("_tanca", q(0, gw.L))], [house, terrace, garden, pavilion], recinte=Polygon([tuple(K.game(*p)[:2]) for p in PAV]).buffer(1.3, join_style=2), around=.3)
