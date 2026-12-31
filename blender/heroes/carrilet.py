#!/usr/bin/env python3
"""
Antiga Biblioteca Popular Costa i Fornaguera i antic grup escolar, avui Escola Bressol El Carrilet (c. de Sant Jaume, 341): cos central de
dues plantes amb pòrtic de tres arcs i absis al darrere, dues ales, galeria de columnes a llevant, cossos baixos del darrere i tanca del pati.
Substitueix les tres peces de `patrimoni_heroes.py` (tenien 3 m menys d'alçada al centre).

Fonts (vegeu README.md): Catastro INSPIRE 1976601DG7017N, fitxa 96402 dels Mapes de Patrimoni Cultural i vistes públiques de Google Maps
(c. de Sant Jaume, de Llobet i Guri i de Valeri Saleta), només com a referència i per mesurar (±0,4 m). DEDUÏT: els cossos baixos del
darrere no surten al Catastro; es veuen des del carrer. PROVISIONAL: façanes que donen al pati, límit de llevant del pati, escut i retolació.

Ús (sempre després de patrimoni_heroes.py):  python blender/heroes/carrilet.py
"""
import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import Polygon
import llobet_guri as K, facana as FA, placa_ferrer as PF
from llobet_guri import R, V, Wall, beam, prism, quad
from la_quadra import relief
from hospital import write
from desa import desa

O = V(471000, 4607000); P = lambda *q: [O + V(*p) for p in q]
A1, A2, A3, A4 = P((857.7, 384.5), (868.9, 394.2), (861.0, 403.2), (849.9, 393.0))                    # cos central
W1, W2, W3, W4 = P((849.2, 377.7), (857.4, 384.9), (837.9, 405.9), (830.6, 399.5))                    # ala de ponent
E1, E3, E4 = P((868.5, 394.7), (858.1, 423.5), (849.6, 416.1)); fe = Wall(E1, P((877.8, 403.0))[0]); q = lambda u, d: np.array(fe.p(u, 0, d)[:2]); E2 = q(11.1, 0)
f, fw = Wall(A1, A2), Wall(W1, W2); G = FA.ground_max([f.p(u, 0, 1.5)[:2] for u in (0, 7, 14)]); z = lambda h: G + h; B0 = G - 1.6; EV, TOP = 6.75, 12.1
GREEN = "ceramica"


def tex_window(c=(112, 58, 40)):                  # fusteria vermellosa amb travesser i vidres
    im = Image.new("RGB", (128, 192), c); d = ImageDraw.Draw(im); g = (56, 62, 66)
    for x0, x1 in ((6, 30), (36, 62), (67, 92), (98, 122)): d.rectangle([x0, 62, x1, 186], fill=g); d.polygon([(x0, 186), (x1, 120), (x1, 150), (x0 + 6, 186)], fill=(78, 86, 90))
    d.rectangle([6, 6, 60, 54], fill=(92, 100, 102)); d.rectangle([67, 6, 122, 54], fill=(92, 100, 102)); return im


def tex_flag():
    im = Image.new("RGB", (64, 90), (246, 204, 40)); d = ImageDraw.Draw(im)
    for i in range(4): d.rectangle([7 + i * 14, 0, 13 + i * 14, 90], fill=(206, 36, 40))
    return im


M = lambda: FA.base((240, 232, 208), pedra=(204, 196, 180), porta=(96, 50, 36), fines=(tex_window(), None), ceramica=((126, 178, 140), 0), testa=((178, 124, 94), 0), teula_cantell=((166, 112, 84), 0), oval=((134, 78, 60), 0), columna=(K.noise_img(128, 128, (206, 198, 182), 9, 5), 1.6), fosc=((62, 58, 54), 0),
                    senyera=(tex_flag(), None), vidre=((74, 92, 92), 0), gris=((150, 154, 160), 0), verd=(K.noise_img(128, 128, (44, 96, 62), 16, 4), 1.2), bloc=(FA.ashlar((206, 200, 188), 256, 256, 5, 3, .86), 1.0), escorca=((112, 90, 70), 0),
                    r=((206, 58, 48), 0), b=((54, 92, 176), 0), g=((74, 156, 82), 0), y=((232, 176, 44), 0))


def ogee(c, a, z0, zs, h):                        # llinda mixtilínia: espatlles còncaves i arc rebaixat al mig
    l = [(-a, zs)] + [(-a + .42 * a * np.sin(t), zs + .5 * h * (1 - np.cos(t))) for t in np.linspace(.3, np.pi / 2, 4)] + [(.58 * a * np.sin(t), zs + .5 * h + .5 * h * np.cos(t)) for t in np.linspace(-np.pi / 2 + .35, 0, 4)]
    return Polygon([(c - a, z0), (c + a, z0)] + [(c - x, y) for x, y in l] + [(c + x, y) for x, y in l[::-1][1:]])


def win(w, cs, a, z0, zs, h, outline, mat="estuc", extra=(), depth=.3):
    o = [ogee(c, a, z(z0), z(zs), h) for c in cs]; w.wall(outline, mat, [(p, depth, None) for p in o] + list(extra))
    for c, p in zip(cs, o): w.face(p, "fines", d=-depth, uv01=True); w.bar(c - a - .1, c + a + .1, z(z0) - .13, z(z0), .1, GREEN); w.bar(c - a, c + a, z(z0), z(z0) + .03, 0, GREEN, d0=-depth)


def ovals(w, us, h):
    for u in us: w.face(Polygon([(u + .26 * np.cos(t), z(h) + .14 * np.sin(t)) for t in np.linspace(0, 6.28, 11)[:-1]]), "oval", d=.02)


def hip(ring, h, rise, ov=.75, fins=(0, 1), ridge=None):
    """Teulada de quatre vessants sobre un quadrilàter antihorari, amb pinacles de terracota als caps del carener."""
    o = [V(*p) for p in list(Polygon(ring).buffer(ov, join_style=2).exterior.coords)[:-1]]; o = o if Polygon(o).exterior.is_ccw else o[::-1]
    i = int(np.argmax([np.linalg.norm(o[(k + 1) % 4] - o[k]) for k in range(4)])); a, b, c, d = o[i:] + o[:i]; w = min(np.linalg.norm(c - b), np.linalg.norm(a - d)) / 2
    m0, m1 = (a + d) / 2, (b + c) / 2; t = (m1 - m0) / np.linalg.norm(m1 - m0); r0, r1 = m0 + t * w, m1 - t * w; g = lambda p, y: (*p, z(y)); e, k = h + .12, h + .12 + rise
    for s in ((a, b, r1, r0), (c, d, r0, r1), (b, c, r1), (d, a, r0)):
        t = (s[1] - s[0]) / np.linalg.norm(s[1] - s[0]); uv = [(float(np.dot(p - s[0], t)) / 3, (0 if j < 2 else (w * w + rise ** 2) ** .5 / 3)) for j, p in enumerate(s)]
        K.emit("teulada", [g(p, e if j < 2 else k) for j, p in enumerate(s)], [(0, 1, 2)] + ([(0, 2, 3)] if len(s) == 4 else []), uv)
    for x, r in ((a, r0), (d, r0), (b, r1), (c, r1)): beam(g(x, e + .05), g(r, k + .05), .2, .12, "teula_cantell")
    if np.linalg.norm(r1 - r0) > .1: beam(g(r0, k + .05), g(r1, k + .05), .22, .14, "teula_cantell")
    prism(o, z(h - .02), z(e) - .01, "teula_cantell", top="teula_cantell", bottom=True)
    for j in fins:
        c = (r0, r1)[j]; ring8 = lambda r: [c + r * V(np.cos(x), np.sin(x)) for x in np.linspace(0, 6.28, 9)[:-1]]
        for y0, y1, r in ((0, .3, .2), (.3, .42, .34), (.42, .52, .24), (.52, .72, .13), (.72, .9, .07)): prism(ring8(r), z(k + y0), z(k + y1), "testa", bottom=True)


def eave(w, h, u0=0.0, u1=None):                  # ràfec de tres filades de teula girada, sota la coberta
    for i in range(3): w.bar(u0, w.L if u1 is None else u1, z(h - .34 + .11 * i), z(h - .25 + .11 * i), .2 + .17 * i, "teula_cantell" if i % 2 else "testa")


def centre():
    L = f.L; arcs = [4.03, 7.46, 10.9]; r = 1.4; zs = z(3.75); fl = z(.18); dep = 3.6
    doors = [FA.round_door(c, r, fl, zs) for c in arcs]; side = [ogee(c, .34, z(2.0), z(3.55), .3) for c in (1.65, L - 1.65)]; up = [ogee(c, 1.2, z(8.1), z(10.0), .75) for c in (3.0, 7.4, 11.8)]
    f.wall(R(0, L, B0, z(TOP)), "estuc", [(o, .45, None) for o in doors] + [(o, .25, None) for o in side + up])
    for o in side + up: f.face(o, "fines", d=-.25, uv01=True); a, y0, b, _ = o.bounds; f.bar(a - .08, b + .08, y0 - .13, y0, .1, GREEN)
    ovals(f, (3.0, 11.8), 11.45); f.bar(0, arcs[0] - r - .3, B0, z(1.15), .05, "pedra"); f.bar(arcs[2] + r + .3, L, B0, z(1.15), .05, "pedra")
    for u, s in ((0, 1), (L, -1)): FA.quoins(f, u, s, z(1.15), z(TOP - .4), .32, .6, .48, .035)
    for c in arcs: FA.voussoirs(f, c, r, r + .3, zs, 11, .05, "pedra")
    for u, s in ((arcs[0] - r, -1), (arcs[2] + r, 1)): FA.quoins(f, u, s, fl, zs, .3, .5, .45, .05)
    for a, b in zip(arcs, arcs[1:]):                                                                   # columnes de pedra
        u = (a + b) / 2; p = np.array(f.p(u, 0, -.2)[:2]); c8 = lambda r: [p + r * V(np.cos(x), np.sin(x)) for x in np.linspace(0, 6.28, 11)[:-1]]
        f.bar(u - .33, u + .33, fl - .02, fl + .3, .1, "pedra", d0=-.5); prism(c8(.27), fl + .3, zs - .3, "columna"); f.bar(u - .33, u + .33, zs - .3, zs, .1, "pedra", d0=-.5)
    # pòrtic: fons, costats, sostre i terra
    u0, u1 = arcs[0] - r, arcs[2] + r; bk = Wall(f.p(u0, 0, -dep)[:2], f.p(u1, 0, -dep)[:2]); m = bk.L / 2; ho = [(R(m - .8, m + .8, fl, z(3.3)), .15, "porta")] + [(R(m + s * 3.4 - .6, m + s * 3.4 + .6, z(1.0), z(3.2)), .15, "fines") for s in (-1, 1)]
    FA.holes(bk, R(0, bk.L, fl, z(5.4)), "estuc", ho)
    for a, b in ((f.p(u0, 0, -.44), bk.P), (bk.p(bk.L, 0), f.p(u1, 0, -.44))): x = Wall(a[:2], b[:2]); x.face(R(0, x.L, fl, z(5.4)), "estuc")
    pq = [f.p(u0, 0, 0)[:2], f.p(u1, 0, 0)[:2], bk.p(bk.L, 0)[:2], bk.P]; K.flat(pq, fl, "terrat"); K.flat([f.p(u0, 0, -.44)[:2], f.p(u1, 0, -.44)[:2], *pq[2:]], z(5.4), "estuc", up=False); f.bar(u0, u1, B0, fl, .35, "pedra", d0=0)
    ib = Wall(f.p(u1, 0, -.45)[:2], f.p(u0, 0, -.45)[:2]); ib.face(R(0, ib.L, zs, z(5.4)), "estuc", [Polygon([(u1 - x, y) for x, y in o.exterior.coords]) for o in doors])
    for i, c in enumerate(arcs):
        a, b = c - r + (.03 if i != 0 else 0), c + r; FA.rail(f, a, b, fl + .05, -.2, 1.15 if i != 1 else 1.05, .17, -.2)
        if i != 1: [beam(f.p(c + r * np.cos(t), fl + 1.2 + .5 * np.sin(t), -.2), f.p(c + r * np.cos(t2), fl + 1.2 + .5 * np.sin(t2), -.2), .03, .03, "forja") for t, t2 in zip(np.linspace(.3, 2.84, 6), np.linspace(.3, 2.84, 6)[1:])]
    # escut (relleu simplificat) i senyera
    relief(f, Polygon([(7.05, z(5.95)), (7.46, z(5.6)), (7.87, z(5.95)), (7.87, z(6.55)), (7.7, z(6.65)), (7.46, z(6.95)), (7.22, z(6.65)), (7.05, z(6.55))]), 0, .16, "pedra"); relief(f, Polygon([(7.2, z(6.0)), (7.46, z(5.78)), (7.72, z(6.0)), (7.72, z(6.45)), (7.2, z(6.45))]), .16, .2, "facana_motllura")
    beam(f.p(7.46, z(6.95), .15), f.p(7.46, z(10.4), .75), .05, .05, "gris"); s = Wall(f.p(7.46, 0, .66)[:2], f.p(8.1, 0, .72)[:2])
    for x in (s, Wall(s.p(s.L, 0)[:2], s.P)): x.face(R(0, x.L, z(8.0), z(9.9)), "senyera", d=.01, uv01=True)
    # laterals i darrere
    for a, b in ((A2, A3), (A3, A4), (A4, A1)): x = Wall(a, b); x.face(R(0, x.L, B0, z(TOP)), "estuc"); eave(x, TOP)
    for x, u, s in ((Wall(A2, A3), 0, 1), (Wall(A4, A1), Wall(A4, A1).L, -1)): FA.quoins(x, u, s, z(EV + 1.6), z(TOP - .4), .32, .6, .48, .035)
    eave(f, TOP); hip([A1, A2, A3, A4], TOP, 2.0)
    # absis amb finestres altes de vitrall
    c = (A3 + A4) / 2; rd = 4.65; x = (A4 - A3) / np.linalg.norm(A4 - A3); y = V(-x[1], x[0]); y = y if np.dot(c + y - (A1 + A2) / 2, y) > np.dot(c - (A1 + A2) / 2, y) and not Polygon([A1, A2, A3, A4]).contains(PF.Point(*(c + y)) if hasattr(PF, "Point") else Polygon([c + y, c + y + .01, c + y + V(.01, 0)])) else -y
    an = np.linspace(0, np.pi, 8); pts = [c - x * rd * np.cos(t) + y * rd * np.sin(t) for t in an]; o8 = [c - x * (rd + .5) * np.cos(t) + y * (rd + .5) * np.sin(t) for t in an]
    if Polygon(pts).exterior.is_ccw is False: pts, o8 = pts[::-1], o8[::-1]
    apex = (*(c + y * .02), z(9.1 + 1.25))
    for i in range(7):
        w = Wall(pts[i], pts[i + 1]); m = w.L / 2; ho = [(R(m - .48, m + .48, z(a), z(b)), .2, "fines") for a, b in ((4.6, 6.3), (6.8, 8.3))] if 0 < i < 6 else []; FA.holes(w, R(0, w.L, B0, z(9.1)), "estuc", ho); w.bar(0, w.L, z(8.75), z(9.1), .22, "testa")
        a, b = (*o8[i], z(9.15)), (*o8[i + 1], z(9.15)); l = float(np.linalg.norm(o8[i + 1] - o8[i])); K.emit("teulada", [a, b, apex], [(0, 1, 2)], [(0, 0), (l / 3, 0), (l / 6, 1.7)]); beam((*o8[i], z(9.2)), (apex[0], apex[1], apex[2] + .05), .16, .1, "teula_cantell")
    prism(o8, z(9.03), z(9.14), "teula_cantell", bottom=True)


def annex(a, b, dep=4.6):
    """Cos baix del darrere d'una ala: paret `a`→`b` (antihorari) de l'ala, prolongada `dep` metres."""
    w = Wall(a, b); g = FA.ground_max([w.p(u, 0, dep + .5)[:2] for u in (0, w.L / 2, w.L)]); h = max(g + 2.85, z(3.6)) - G; T = min(h + 1.9, EV - .75); c = [np.array(w.p(u, 0, d)[:2]) for u, d in ((0, 0), (0, dep), (w.L, dep), (w.L, 0))]
    s0, m, s1 = Wall(c[0], c[1]), Wall(c[1], c[2]), Wall(c[2], c[3]); n = 3; ho = [(R(m.L * (i + .5) / n - 1.15, m.L * (i + .5) / n + 1.15, g + 1.05, z(h) - .45), .15, "vidre") for i in range(n)]
    FA.holes(m, R(0, m.L, g - 2, z(h)), "estuc", ho); [m.bar(q_.bounds[0] + k * 1.15 - .03, q_.bounds[0] + k * 1.15 + .03, q_.bounds[1], q_.bounds[3], -.1, "fosc", d0=-.15) for q_, _, _ in ho for k in (0, 1, 2)]
    e, i = .5, 2.4; at = lambda u, d, y: (*w.p(u, 0, d)[:2], z(y))
    for s in (s0, s1): s.face(R(0, s.L, g - 2, z(h)), "estuc")
    lo0, lo1, hi0, hi1 = at(-e, dep + e, h + .05), at(w.L + e, dep + e, h + .05), at(i, .02, T), at(w.L - i, .02, T); b0, b1 = at(-e, .02, h + .05), at(w.L + e, .02, h + .05); l = (dep + e) / 3
    K.emit("teulada", [lo0, lo1, hi1, hi0], [(0, 1, 2), (0, 2, 3)], [(0, 0), ((w.L + 2 * e) / 3, 0), ((w.L - i + e) / 3, l), ((i + e) / 3, l)])
    K.emit("teulada", [b0, lo0, hi0], [(0, 1, 2)], [(0, 0), (l, 0), (0, 1)]); K.emit("teulada", [lo1, b1, hi1], [(0, 1, 2)], [(0, 0), (l, 0), (l, 1)])
    for p, r in ((lo0, hi0), (lo1, hi1)): beam(p, r, .2, .14, "teula_cantell")
    prism([lo0[:2], lo1[:2], b1[:2], b0[:2]], z(h) - .08, z(h) + .04, "teula_cantell", bottom=True)
    return c


def wing(front, wins, ring, outer, outer_wins, inner_wins):
    a, b, c, d = ring; w = front; win(w, wins, .85, 2.6, 4.85, .65, R(0, w.L, B0, z(EV))); w.bar(0, w.L, B0, z(1.35), .05, "pedra"); ovals(w, wins, 6.05)
    for i, (p, r) in enumerate(((b, c), (c, d), (d, a))):
        x = Wall(p, r); us = outer_wins if i == outer else inner_wins if i != 1 else (); win(x, us, .85, 2.6, 4.85, .65, R(0, x.L, B0, z(EV))); ovals(x, us, 6.05); eave(x, EV)
    eave(w, EV); hip(ring, EV, 2.3)


def west():
    wing(fw, (2.65, 5.85, 9.0), [W1, W2, W3, W4], 2, (2.0, 5.45, 8.9, 12.5, 16.1, 19.7), (14.6, 18.1, 21.6, 25.1)); s = Wall(W4, W1)
    FA.quoins(fw, 0, 1, z(1.35), z(EV - .4), .32, .6, .48, .035); FA.quoins(s, s.L, -1, z(.2), z(EV - .4), .32, .6, .48, .035)
    for u in (10.7, 21.4, s.L - .75): beam(s.p(u, z(.3), .09), s.p(u, z(EV - .3), .09), .11, .11, "gris")
    annex(W3, W4)


GAL = [q(11.1, 0), q(12.4, 0), q(12.4, 2.48), q(13.88, 3.68), q(15.4, 3.73), q(16.4, -12.5), q(11.1, -12.5)]


def east():
    wing(Wall(E1, E2), (1.9, 5.05, 8.25), [E1, E2, E3, E4], 0, (15.4, 18.9, 22.4, 25.9), (3.2, 6.7, 10.2, 13.7)); w = Wall(E1, E2); FA.quoins(w, w.L, -1, z(1.35), z(EV - .4), .32, .6, .48, .035); annex(E3, E4)
    # cos de llevant i galeria de columnes
    h = 5.9; pav = GAL[1:5] + [q(15.55, 0)]; bd = [GAL[0], GAL[1], q(15.55, 0), GAL[5], GAL[6]]
    x = Wall(bd[0], bd[1]); FA.holes(x, R(0, x.L, B0, z(h)), "estuc", [(R(.3, 1.05, z(2.6), z(4.7)), .2, "fines")]); x.bar(.25, 1.1, z(2.47), z(2.6), .1, GREEN); x.bar(0, x.L, B0, z(1.35), .05, "pedra")
    for a, b in ((bd[1], bd[2]), (bd[2], bd[3]), (bd[3], bd[4])): y = Wall(a, b); y.face(R(0, y.L, B0, z(h)), "estuc"); eave(y, h)
    eave(x, h); s = Wall(bd[2], bd[3]); T = h + .75; o = [q(11.0, .6), q(16.2, .6), q(17.0, -13.1), q(11.0, -13.1)]
    K.emit("teulada", [(*o[1], z(h + .05)), (*o[2], z(h + .05)), (*o[3], z(T)), (*o[0], z(T))], [(0, 1, 2), (0, 2, 3)], [(0, 0), (4.6, 0), (4.6, 2), (0, 2)]); prism(o, z(h - .05), z(h + .04), "teula_cantell", bottom=True)
    for a, b in ((o[0], o[1]), (o[2], o[3])): y = Wall(a, b); y.face(Polygon([(0, z(h)), (y.L, z(h)), (y.L if a is o[2] else 0, z(T))]), "testa")
    e = 4.55; c0 = pav; inner = [np.array(p) for p in Polygon(c0).buffer(-.55, join_style=2).exterior.coords[:-1]]; inner = inner if Polygon(inner).exterior.is_ccw else inner[::-1]
    prism(c0, B0, z(1.5), "pedra", top="terrat"); prism(inner, z(1.5), z(e), "fosc")
    for a, b in zip(inner, inner[1:] + inner[:1]):
        y = Wall(a, b)
        if y.L > .7: y.face(R(.12, y.L - .12, z(2.0), z(e - .3)), "vidre", d=.02)
    for i, p in enumerate(c0[1:4]):
        k = p + (np.mean(c0, 0) - p) * .11; c8 = lambda r: [k + r * V(np.cos(t), np.sin(t)) for t in np.linspace(0, 6.28, 11)[:-1]]; prism(c8(.3), z(1.5), z(1.68), "pedra"); prism(c8(.22), z(1.68), z(e - .22), "columna"); prism(c8(.31), z(e - .22), z(e), "pedra", bottom=True)
    for a, b in zip(c0[0:3], c0[1:4]):
        y = Wall(a, b)
        for hh in (1.75, 2.25): beam(y.p(.2, z(hh), -.2), y.p(y.L - .2, z(hh), -.2), .035, .035, "forja")
        for u in np.arange(.3, y.L - .2, .45): beam(y.p(u, z(1.5), -.2), y.p(u, z(2.25), -.2), .025, .025, "forja")
    ov = [np.array(p) for p in (q(12.0, 0), q(11.95, 2.7), q(13.7, 4.25), q(15.95, 4.3), q(16.1, 0))]; tp = [q(12.6, .03), q(15.4, .03)]; H0, H1 = z(e + .12), z(e + 1.3)
    for a, b, t in ((ov[0], ov[1], (tp[0],)), (ov[1], ov[2], (tp[0],)), (ov[2], ov[3], (tp[1], tp[0])), (ov[3], ov[4], (tp[1],))): l = float(np.linalg.norm(b - a)); K.emit("teulada", [(*a, H0), (*b, H0)] + [(*v, H1) for v in t], [(0, 1, 2)] + ([(0, 2, 3)] if len(t) == 2 else []), [(0, 0), (l / 3, 0), (l / 3, 1.4), (0, 1.4)][:2 + len(t)])
    prism(ov, z(e - .02), z(e + .11), "teula_cantell", bottom=True); [beam((*a, H0 + .04), (*t, H1 + .04), .18, .12, "teula_cantell") for a, t in ((ov[1], tp[0]), (ov[2], tp[0]), (ov[3], tp[1]))]
    for i, (t, m) in enumerate(zip(("El", "Ca", "rr", "il", "et"), "rbgyr")): write(w, t, 7.0 + (0, .75, 1.6, 2.2, 2.6)[i], z(.55), .55, .08, m)


# --- pati: porta del c. de Llobet i Guri, tanca verda del c. de Valeri Saleta i mur de llevant
s = Wall(W4, W1); N0 = np.array(s.p(-4.6, 0, 0)[:2]); N1 = np.array(s.p(-7.2, 0, .1)[:2]); N2, N3, N4 = P((825.0, 406.1), (859.0, 436.1), (872.4, 414.9))


def yard():
    w = Wall(N1, N0); g = lambda u: float(K.ground(w.p(u, 0, 0)[:2])); y = min(g(0), g(w.L)) - .1; w.bar(0, .12, y, y + 2.75, .06, "gris", d0=-.06); w.bar(w.L - .12, w.L, y, y + 2.75, .06, "gris", d0=-.06); w.bar(.12, w.L - .12, y + .08, y + 2.5, .03, "gris", d0=-.03)
    for x, k in ((w, 1), (Wall(w.p(w.L, 0)[:2], w.P), -1)): x.face(R(.12, x.L - .12, y + .08, y + 2.5), "gris", d=.035); x.bar(x.L / 2 - .02, x.L / 2 + .02, y + .08, y + 2.5, .05, "fosc", d0=.03); x.bar(x.L / 2 - .2, x.L / 2 - .15, y + .7, y + 1.8, .1, "fosc", d0=.03)
    w.face(Polygon([(1.85 + .5 * np.cos(t), y + 1.6 + .5 * np.sin(t)) for t in np.linspace(0, 6.28, 17)[:-1]]), "estuc", d=.055); write(w, "Carrilet", 1.47, y + 1.53, .16, .062, "b"); relief(w, R(1.6, 2.1, y + 1.8, y + 1.88), .055, .065, "g")
    for a, b, green in ((N2, N1, 1), (N3, N2, 1), (N4, N3, 0)):
        l = float(np.linalg.norm(b - a)); n = max(1, round(l / 3.2))
        for i in range(n):
            x = Wall(a + (b - a) * i / n, a + (b - a) * (i + 1) / n); gs = [float(K.ground(x.p(u, 0, 0)[:2])) for u in (0, x.L)]; y, t = min(gs) - .4, max(gs)
            if not green: x.bar(0, x.L, y, t + 2.2, .1, "estuc", d0=-.1); Wall(x.p(x.L, 0)[:2], x.P).face(R(0, x.L, y, t + 2.2), "estuc", d=.1); continue
            for v in (x, Wall(x.p(x.L, 0)[:2], x.P)): v.face(R(0, v.L, y, t + .55), "bloc", d=.1); v.face(R(0, v.L, t + .55, t + 1.75), "verd", d=.015); v.bar(0, v.L, t + .55, t + .56, .1, "pedra", bottom=False)
            for u in np.arange(.08, x.L, .2): beam(x.p(u, t + .55, .04), x.p(u, t + 2.15, .04), .045, .02, "gris")
            for hh in (.75, 2.0): beam(x.p(0, t + hh, .03), x.p(x.L, t + hh, .03), .04, .04, "gris")
    for p in P((829.2, 407.0), (838.0, 414.6)):                                                       # moreres podades
        y = float(K.ground(p)); beam((*p, y - .2), (p[0] + .1, p[1], y + 2.6), .5, .5, "escorca")
        for a, r, h in ((.4, 1.1, 1.5), (2.4, 1.3, 1.1), (4.3, .9, 1.7), (5.5, .6, 2.0)): beam((p[0] + .1, p[1], y + 2.45), (p[0] + r * np.cos(a), p[1] + r * np.sin(a), y + 2.5 + h), .3, .3, "escorca")


if __name__ == "__main__":
    J = lambda ring: [tuple(K.game(*p)[:2]) for p in ring]; strip = lambda a, b: (lambda x: [np.array(x.p(u, 0, d)[:2]) for u, d in ((0, .12), (x.L, .12), (x.L, -.12), (0, -.12))])(Wall(a, b)); back = lambda a, b: (lambda x: [np.array(x.p(u, 0, d)[:2]) for u, d in ((0, 0), (0, 4.6), (x.L, 4.6), (x.L, 0))])(Wall(a, b))
    desa("Heroi_Biblioteca", M(), [("", [A1, A2, A3, A4]), ("_absis", [np.array(p) for p in PF.Polygon([tuple((A3 + A4) / 2 + 4.6 * V(np.cos(t), np.sin(t))) for t in np.linspace(0, 6.28, 17)[:-1]]).difference(PF.Polygon([A1, A2, A3, A4])).exterior.coords[:-1]])], [centre], around=.4)
    desa("Heroi_BibliotecaAlaO", M(), [("", [W1, W2, W3, W4]), ("_darrere", back(W3, W4)), ("_porta", strip(N1, N0)), ("_tanca0", strip(N2, N1)), ("_tanca1", strip(N3, N2)), ("_tanca2", strip(N4, N3))], [west, yard], recinte=Polygon(J([W1, A1, A2, GAL[4], GAL[5], N4, N3, N2, N1, N0])), around=.4)
    desa("Heroi_BibliotecaAlaE", M(), [("", [E1, E2, E3, E4]), ("_darrere", back(E3, E4)), ("_galeria", GAL)], [east], around=.4)
