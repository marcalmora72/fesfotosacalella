#!/usr/bin/env python3
"""
Club Nàutic Calella: nau baixa de fusta blanca amb sòcol blau i teulada vermella, a la sorra davant del Cementiri Vell.

Fonts (vegeu README.md):
  * planta: OpenStreetMap (ODbL) i ortofoto de l'ICGC (careners, galeria, tendal, tanca, passera i barques);
  * façanes del carrer i de llevant: foto de l'usuari i vistes públiques de Google Maps (febrer de 2025), només com a referència
    visual, mesurades amb la planta (±0,3 m). El gallardet és un dibuix propi i cap textura conté píxels de fotografies.
PROVISIONAL: façanes de ponent i de mar, interior de la terrassa i nombre de barques.

Ús (es pot tornar a executar):  python blender/heroes/club_nautic.py
"""
import json, os, re
import numpy as np, trimesh
from PIL import Image, ImageDraw
from shapely.geometry import Polygon
import cementiri as CE
import llobet_guri as K
import placa_ferrer as PF
from casa_turisme import font
from llobet_guri import R, V, Wall, beam, prism, quad, unit
from cementiri import fronds
from hospital import slope, write
from orfeo import tube

NAME = "Heroi_ClubNautic"
A, B0, C, D = [V(472000 + x, 4607000 + y) for x, y in ((391.7, 36.1), (380.1, 31.0), (388.6, 12.7), (400.2, 17.8))]   # cantó nord-est, nord-oest, sud-oest i sud-est
gz = lambda p: float(K.ground((float(p[0]), float(p[1]))))
G0 = gz((A + B0) / 2); z = lambda h: G0 + h; BASE = gz((C + D) / 2) - 1.0
N, E_, S, W_ = Wall(A, B0), Wall(D, A), Wall(C, D), Wall(B0, C); LE, LN = E_.L, N.L
RU, PU = 5.4, 13.4                                   # carener i principi de la galeria, mesurats des del cantó del carrer
EAVE, RIDGE, FLAT = 2.5, 3.95, 3.0
q = lambda u, d: A + N.t * u - E_.t * d              # u cap a ponent, d cap a mar


def tex_boards(c, line):
    im = K.noise_img(128, 256, c, 3, 3).convert("RGB"); d = ImageDraw.Draw(im)
    for y in range(0, 256, 32): d.line([0, y, 128, y], fill=line, width=2)
    return im


def tex_glass(nx, frame):
    im = Image.new("RGB", (256, 128), frame); d = ImageDraw.Draw(im)
    for i in range(nx): a, b = 6 + i * 250 // nx, (i + 1) * 250 // nx; d.rectangle([a, 6, b, 121], fill=(92, 112, 122)); d.polygon([(a, 90), (a, 40), (min(b, a + 60), 6), (min(b, a + 96), 6)], fill=(122, 142, 150))
    return im


def tex_flag():                   # gallardet: marc blau, quatre barres i camp blanc
    im = Image.new("RGB", (256, 128), (36, 58, 112)); d = ImageDraw.Draw(im); d.polygon([(8, 26), (8, 102), (226, 64)], fill=(240, 238, 230)); d.polygon([(8, 26), (8, 102), (82, 86), (82, 42)], fill=(232, 178, 60))
    for i in range(4): d.rectangle([16 + i * 17, 24, 23 + i * 17, 104], fill=(196, 60, 44))
    d.polygon([(8, 0), (8, 26), (226, 64), (255, 64)], fill=(36, 58, 112)); d.polygon([(8, 128), (8, 102), (226, 64), (255, 64)], fill=(36, 58, 112)); d.text((118, 64), "cnc", font=font(34), fill=(36, 58, 112), anchor="mm"); return im


def tex_red_tile():
    a = np.asarray(K.tex_tile().convert("RGB"), float); g = a.mean(2, keepdims=True); return Image.fromarray(np.clip(g / g.mean() * np.array([196, 74, 66]), 0, 255).astype("uint8"))


MATS = {
    "teulada": (tex_red_tile(), 3.0), "uralita": (tex_boards((150, 130, 104), (122, 104, 82)), 1.6), "arrebossat": (K.noise_img(128, 128, (226, 220, 206), 6, 4), 3.0),
    "blanc": (tex_boards((236, 234, 226), (196, 194, 186)), 1.6), "blau": (tex_boards((40, 78, 150), (30, 60, 122)), 1.6), "facana_motllura": ((226, 224, 216), 0), "teula_cantell": ((172, 60, 54), 0),
    "vermell_pla": (K.noise_img(128, 128, (190, 66, 60), 5, 4), 3.0), "lletres": ((26, 38, 66), 0), "lletres_blau": ((52, 88, 150), 0), "gallardet": (tex_flag(), None), "vidre": (tex_glass(2, (150, 104, 66)), None), "galeria": (tex_glass(6, (238, 238, 232)), None),
    "fosc": ((44, 46, 48), 0), "metall": ((150, 154, 156), 0), "pintura": ((238, 236, 228), 0), "tendal": (K.noise_img(128, 128, (38, 92, 168), 5, 4), 3.0), "passera": (tex_boards((112, 166, 208), (92, 142, 184)), 1.6),
    "grava": (K.noise_img(256, 256, (176, 164, 144), 14, 3), 3.0), "gespa": (K.noise_img(128, 128, (106, 138, 62), 12, 3), 2.0), "barca": ((234, 236, 234), 0), "barca_fosc": ((58, 70, 92), 0), "coberta": ((196, 178, 146), 0),
    "tronc": CE.MATS["tronc"], "palma": CE.MATS["palma"], "palla": CE.MATS["palla"], "fulles": PF.MATS["fulles"],
}


def house():
    N.face(R(0, LN, z(.95), z(EAVE)), "blanc"); N.face(R(0, LN, BASE, z(.95)), "blau"); N.bar(-.12, LN + .12, z(EAVE - .1), z(EAVE), .16, "fosc")
    write(N, "CLUB NÀUTIC CALELLA", 2.65, z(1.55), .5, .04); flag = lambda w, u, h, s: w.face(Polygon([(u, z(h)), (u, z(h + s)), (u + s * 2, z(h + s / 2))]), "gallardet", d=.05, uv01=True); flag(N, .5, 1.4, .82)
    N.bar(LN - 1.0, LN - .7, z(1.2), z(1.55), .14, "metall")
    # llevant: a E_ la u creix cap al carrer
    u = lambda d: LE - d; gable = Polygon([(u(PU), BASE), (LE, BASE), (LE, z(EAVE)), (u(RU), z(RIDGE)), (u(PU), z(EAVE))]); win = [R(u(12.95), u(10.35), z(.6), z(2.25)), R(u(10.0), u(7.4), z(.6), z(2.25))]
    E_.wall(gable, "blanc", [(o, .12, None) for o in win]); [E_.face(o, "vidre", d=-.12, uv01=True) for o in win]; E_.face(R(u(6.9), LE, BASE, z(.95)), "blau", d=.02)
    write(E_, "CLUB NÀUTIC CALELLA", u(6.7), z(1.5), .38, .05, "lletres_blau"); flag(E_, u(8.0), 2.72, .55); E_.bar(u(3.4), u(.9), BASE, z(.7), 1.0, "blau")                       # dipòsits del costat del carrer
    # galeria vidrada, de sostre pla
    for w, a, b in ((E_, 0, u(PU)), (S, 0, S.L)):
        w.face(R(a, b, BASE, z(.55)), "blanc"); w.face(R(a, b, z(2.6), z(FLAT)), "blanc"); n = max(1, round((b - a) / 3.4))
        for i in range(n): x0, x1 = a + (b - a) * i / n, a + (b - a) * (i + 1) / n; w.face(R(x0, x1, z(.55), z(2.6)), "galeria", d=-.04, uv01=True); w.bar(x0 - .07, x0 + .07, z(0), z(2.6), .06, "pintura")
    prism([q(-.2, PU - .1), q(LN + .2, PU - .1), q(LN + .2, LE + .3), q(-.2, LE + .3)], z(FLAT), z(FLAT + .16), "teula_cantell", top="vermell_pla", bottom=True)
    W_.face(Polygon([(0, BASE), (LE, BASE), (LE, z(FLAT)), (PU, z(FLAT)), (PU, z(EAVE)), (RU, z(RIDGE)), (0, z(EAVE))]), "blanc"); W_.face(R(.8, 1.9, z(0), z(2.05)), "blau", d=.03)
    prism([q(0, PU), q(LN, PU), q(LN, PU + .05), q(0, PU + .05)], z(EAVE), z(FLAT), "blanc")
    p = lambda a, d, h: (*q(a, d), z(h)); k0, k1 = (RIDGE - EAVE) / RU, (RIDGE - EAVE) / (PU - RU); o = .3
    slope(p(LN + o, -o, EAVE - o * k0 + .08), p(-o, -o, EAVE - o * k0 + .08), p(-o, RU, RIDGE + .08), p(LN + o, RU, RIDGE + .08)); slope(p(-o, PU, EAVE + .08), p(LN + o, PU, EAVE + .08), p(LN + o, RU, RIDGE + .08), p(-o, RU, RIDGE + .08))
    for x in (-o + .06, LN + o - .06): beam(p(x, -o, EAVE - o * k0 + .06), p(x, RU, RIDGE + .06), .1, .22, "teula_cantell"); beam(p(x, PU, EAVE + .06), p(x, RU, RIDGE + .06), .1, .22, "teula_cantell")
    c = q(.5, 4.9); tube(c, [(.17, z(3.4)), (.17, z(5.3))], "metall", 10); tube(c, [(.17, z(5.3)), (.27, z(5.45)), (.27, z(5.6))], "metall", 10); c = q(.5, 3.4); tube(c, [(.11, z(3.0)), (.11, z(5.0)), (.17, z(5.05)), (.17, z(5.2))], "metall", 8)


def terrace():
    a = [q(-.2, LE + .2), q(LN + .2, LE + .2), q(LN - .4, LE + 3.9), q(-.4, LE + 3.4)]; h = lambda i: z(FLAT if i < 2 else 2.35); t = [(*p, h(i)) for i, p in enumerate(a)]; quad("tendal", *t); quad("tendal", *t[::-1])
    for i in (2, 3): beam((*a[i], gz(a[i]) - .2), (*a[i], h(i)), .1, .1, "pintura")
    beam((*a[2], h(2)), (*a[3], h(3)), .08, .22, "tendal"); PF.carpet(Polygon([q(-2.3, LE - 6), q(-2.3, LE + 5.4), q(LN + .4, LE + 5.4), q(LN + .4, LE), q(0, LE), q(0, LE - 6)]), "passera", .06); PF.carpet(Polygon([q(1.2, LE + 5.4), q(1.2, LE + 12.5), q(3.0, LE + 12.5), q(3.0, LE + 5.4)]), "passera", .06)
    for u, d in ((2.2, 1.6), (5.2, 1.7), (8.2, 1.6), (3.6, 3.9), (6.8, 4.2)):       # taules i cadires
        p = q(u, LE + d); g = gz(p); beam((*p, g), (*p, g + .72), .08, .08, "metall"); beam((*(p - N.t * .4), g + .74), (*(p + N.t * .4), g + .74), .8, .05, "pintura")
        for s in (-1, 1): c = p + N.t * s * .72; beam((*(c - N.t * .2), g + .45), (*(c + N.t * .2), g + .45), .4, .05, "tendal"); beam((*(c + N.t * .2 * s), g), (*(c + N.t * .2 * s), g + .85), .4, .05, "tendal")
    line = [q(-.1, -.1), q(-2.4, .3), q(-2.4, 12), q(-2.6, LE + 9.5)]                 # tanca blanca de llistons
    for a, b in zip(line, line[1:]):
        l = np.linalg.norm(b - a); n = int(l / .24); m = max(1, round(l / 2.4))
        for i in range(m): x, y = a + (b - a) * i / m, a + (b - a) * (i + 1) / m; [beam((*x, gz(x) + h), (*y, gz(y) + h), .04, .08, "pintura") for h in (.3, .72)]; beam((*x, gz(x) - .3), (*x, gz(x) + 1.05), .1, .1, "pintura")
        for i in range(n): x = a + (b - a) * (i + .5) / n; g = gz(x); beam((*x, g + .06), (*x, g + .95), .03, .11, "pintura")
    PF.solid(NAME + "_tanca", [line[1], line[2], line[2] - N.t * .1, line[1] - N.t * .1], 0); PF.solid(NAME + "_tanca2", [line[2], line[3], line[3] - N.t * .1, line[2] - N.t * .1], 0)


def washingtonia(p, h, r=1.0):
    g = gz(p); top = g + h; tube(p, [(.34, g - .4), (.27, g + .6), (.21, g + h * .6), (.23, top)], "tronc", 8); prof = [(.55, top - 2.4), (.85, top - 1.7), (.72, top - .6), (.3, top + .1)]; n = 9
    f = lambda k, i: (*(p + prof[k][0] * r * (1 + .16 * np.sin((i % n) * 2.7 + p[0])) * V(np.cos(2 * np.pi * i / n), np.sin(2 * np.pi * i / n))), prof[k][1] - (.3 * np.sin(i % n * 1.9) if k == 0 else 0))
    for k in range(3):
        for i in range(n): quad("palla", f(k, i), f(k, i + 1), f(k + 1, i + 1), f(k + 1, i), uv=[(i / 5, k / 3), ((i + 1) / 5, k / 3), ((i + 1) / 5, (k + 1) / 3), (i / 5, (k + 1) / 3)])
    for i in range(n): quad("palla", f(0, i + 1), f(0, i), (*p, top - 2.0), (*p, top - 2.0))
    fronds(p, top, 1.6 * r, 20)


def boat(p, a, l=5.2, dark=False):
    t = V(np.cos(a), np.sin(a)); s = V(-t[1], t[0]); g = gz(p) + .12; m = "barca_fosc" if dark else "barca"
    ring = lambda k, h, c: [(*(p + t * x * l * c + s * y * k), g + h) for x, y in ((-.5, -.9), (.1, -1), (.36, -.62), (.5, 0), (.36, .62), (.1, 1), (-.5, .9))]
    lo, hi = ring(.45, 0, .86), ring(1.0, .85, 1); n = len(lo)
    for i in range(n): j = (i + 1) % n; quad(m, lo[i], lo[j], hi[j], hi[i])
    deck = ring(.86, .7, .94); K.flat([V(*x[:2]) for x in deck], g + .7, "coberta")
    for i in range(n): j = (i + 1) % n; quad("barca", hi[i], hi[j], deck[j], deck[i])
    c = p + t * .1 * l; beam((*(c - t * .35), g + 1.0), (*(c + t * .35), g + 1.0), .8, .7, "barca"); beam((*(c + t * .4), g + 1.35), (*(c + t * .25), g + 1.75), .85, .05, "galeria"); b = p - t * l * .53; beam((*b, g + .1), (*b, g + 1.2), .3, .35, "barca_fosc")


def around():
    PF.carpet(Polygon([q(.1, 0), q(LN + .5, 0), q(LN + .5, -2.3), q(1.6, -2.5)]), "grava", .05); PF.carpet(Polygon([q(1.6, -2.5), q(.1, 0), q(-2.6, .2), q(-6, -1.2), q(-5.5, -2.6)]), "gespa", .05)
    def trunk(p, n, r=.2): PF.solid(f"{NAME}_{n}", [p + V(x, y) * r for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))], 0)
    for i, (u, d, h) in enumerate(((LN - 3.6, -2.0, 7.4), (LN - .2, -2.2, 7.9), (LN + 3.4, 8.4, 6.6), (LN + 4.6, 9.4, 7.0))): p = q(u, d); washingtonia(p, h); trunk(p, f"palmera{i}")
    for i, (u, d) in enumerate(((-1.4, 1.4), (-1.3, 5.6), (-1.3, 9.2))): p = q(u, d); g = gz(p); tube(p, [(.26, g - .3), (.2, g + .9)], "tronc", 8); fronds(p, g + .95, 1.5, 18)
    for i, (u, d) in enumerate(((-1.6, .7), (-1.5, 16.0), (-1.6, 17.6))): p = q(u, d); PF.ball((*p, gz(p) + .3), .6, "fulles", .8, 30 + i)
    for i in range(5): p = q(2.0 + i * 1.9, -2.55); g = gz(p); tube(p, [(.07, g - .2), (.07, g + .95)], "pintura", 8); tube(p, [(.075, g + .6), (.075, g + .78)], "blau", 8)
    for i, (x, y, a, dk) in enumerate(((388.3, -.4, .45, 0), (389.6, -3.2, .5, 0), (385.4, 5.0, .1, 0), (376.4, -8.6, .35, 0), (371.3, 1.2, .45, 0), (372.0, -2.2, .4, 1), (370.0, 4.4, .4, 1), (366.6, 6.3, .45, 0))): p = V(472000 + x, 4607000 + y); boat(p, a, 5.4 if not dk else 4.8, bool(dk)); PF.solid(f"{NAME}_barca{i}", [p + V(np.cos(a), np.sin(a)) * s * 2.6 + V(-np.sin(a), np.cos(a)) * r * .9 for s, r in ((-1, -1), (1, -1), (1, 1), (-1, 1))], 0)


def annexes():                    # coberts baixos del costat de ponent (OSM)
    for i, (r, h) in enumerate(((((370.7, 19.0), (379.9, 23.1), (377.0, 29.3), (373.3, 27.7), (372.0, 29.7), (366.9, 27.6), (368.3, 24.5)), 2.8), (((370.7, 19.0), (366.6, 17.3), (364.0, 22.7), (368.3, 24.5)), 2.5), (((366.9, 27.6), (365.2, 32.0), (368.8, 33.4), (369.5, 31.7), (370.9, 32.2), (372.0, 29.7)), 2.6))):
        ring = [V(472000 + x, 4607000 + y) for x, y in r]; ring = ring if Polygon(ring).exterior.is_ccw else ring[::-1]; g = max(gz(p) for p in ring); prism(ring, g - 1.8, g + h, "arrebossat"); o = list(Polygon(ring).buffer(.25, join_style=2).exterior.coords)[:-1]; o = o if Polygon(o).exterior.is_ccw else o[::-1]
        prism([V(*p) for p in o], g + h, g + h + .14, "coberta", top="uralita", bottom=True); PF.solid(f"{NAME}_cobert{i}", ring, 0)
        for a, b in zip(ring, ring[1:] + ring[:1]):
            w = Wall(a, b)
            if w.L > 4.5: w.face(R(w.L / 2 - .9, w.L / 2 + .9, g + .02, g + 2.1), "blau", d=.03)


def main():
    sc = trimesh.load(K.GLB); foot = json.load(open(K.JSON)); own = re.compile(r"^(Hero_)?%s(_|$)" % NAME)
    for node in [n for n in sc.graph.nodes_geometry if own.match(n)]: sc.graph.transforms.remove_node(node)
    for g in [g for g in sc.geometry if own.match(g)]: sc.geometry.pop(g)
    K.MATS.clear(); K.MATS.update(MATS); PF.MATS.update(MATS); PF.SOLID.clear(); K.buf.clear(); K.buf.update({k: ([], [], []) for k in MATS})
    PF.solid(NAME, [A, B0, C, D], 0)
    for f in (house, terrace, around, annexes): f()
    for m, (_, _, uv) in K.buf.items():                          # les cobertes de prism porten coordenades UTM
        k = MATS[m][1] or 1; o = (472000 // k, 4607000 // k)
        for i, (a, b) in enumerate(uv):
            if abs(b) > 1e4: uv[i] = (a - o[0], b - o[1])
    n = K.add_meshes(sc, NAME, srgb=True); r2 = lambda g: [[round(x, 2), round(y, 2)] for x, y in g.exterior.coords[:-1]]
    foot["footprints"] = [f for f in foot["footprints"] if f["name"] != NAME and not f["name"].startswith(NAME + "_")] + [{"name": k, "polygon": r2(p.buffer(.6 if k == NAME else .05, join_style=2)), "solid": r2(p)} for k, p in PF.SOLID]
    rec = Polygon([K.game(*p) for p in (A, B0, C, D)]).union(Polygon([K.game(472000 + x, 4607000 + y) for x, y in ((379.9, 23.1), (370.7, 19.0), (366.6, 17.3), (364.0, 22.7), (365.2, 32.0), (372.0, 33.0))])).convex_hull.buffer(2.5)
    foot["footprints"].append({"name": NAME + "_recinte", "polygon": r2(rec), "solid": r2(rec.centroid.buffer(.01, quad_segs=1)), "slot": True})   # amaga sencers els blocs genèrics de sobre la sorra
    sc.export(K.GLB); json.dump(foot, open(K.JSON, "w"), indent=1); print(f"Club Nàutic: {n} triangles, terra {G0:.2f}. GLB {os.path.getsize(K.GLB) // 1024} KB")


if __name__ == "__main__":
    main()
