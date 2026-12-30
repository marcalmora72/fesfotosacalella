#!/usr/bin/env python3
"""
La Banda del Mar (Passeig Manuel Puigvert): la «Casa del Pescador» del 1904, blanca amb faixes blaves, coronament corbat amb l'any i,
a la cara de mar, les gelosies de ceràmica, el tendal blau i el rètol en arc.

Fonts (vegeu README.md):
  * planta: OpenStreetMap (via 652166796, «Llar dels pescadors»), comprovada amb l'ortofoto de l'ICGC;
  * façanes: foto de l'usuari (maig de 2014) i vistes públiques de Google Maps (febrer de 2025), només com a referència visual,
    mesurades amb l'amplada de la planta (±0,2 m); cap textura conté píxels de fotografies.
PROVISIONAL: paret de ponent, terrassa coberta, pendent de la teulada i lletres petites. Es fa amb la pintura del 2014, no l'escrostonada d'avui.

Ús (es pot tornar a executar):  python blender/heroes/banda.py
"""
import json, os, re
import numpy as np, trimesh
from PIL import Image, ImageDraw
from shapely.geometry import Polygon
import llobet_guri as K
import placa_ferrer as PF
from llobet_guri import R, V, Wall, beam, prism, quad
from casa_turisme import font as K_font
from hospital import slope, write
from la_quadra import relief, tex_line

NAME = "Heroi_BandaMar"
NW, NE, SE, SW = (V(472000 + a, 4606900 + b) for a, b in ((40.89, 37.47), (51.53, 42.72), (54.61, 36.52), (43.87, 31.27)))
FRONT, WEST, SEA, EAST = Wall(NE, NW), Wall(NW, SW), Wall(SW, SE), Wall(SE, NE); L, D = FRONT.L, EAST.L
G, BASE = 4.62, 3.4; z = lambda h: G + h


def tex_grille(w, h, bg):         # reixa de ferro davant de fusta i vidre fosc
    im = Image.new("RGB", (w, h), bg); d = ImageDraw.Draw(im)
    for x in range(8, w, 60): d.rectangle([x, 8, min(w - 8, x + 52), h - 8], outline=(112, 62, 34), width=7)
    for x in range(6, w, 20): d.line([x, 0, x, h], fill=(26, 24, 26), width=4)
    for y in (6, h // 3, 2 * h // 3, h - 7): d.line([0, y, w, y], fill=(26, 24, 26), width=5)
    return im


def tex_window():                 # dues fulles de fusta amb vidres petits
    im = Image.new("RGB", (128, 208), (126, 70, 40)); d = ImageDraw.Draw(im)
    for x in (10, 68):
        for y in range(10, 200, 48): d.rectangle([x, y, x + 49, y + 40], fill=(58, 68, 74), outline=(92, 50, 28), width=2)
    d.line([64, 0, 64, 208], fill=(84, 44, 26), width=3); return im


def tex_door():
    im = K.noise_img(128, 256, (118, 62, 36), 8, 4); d = ImageDraw.Draw(im)
    for y0, y1 in ((14, 86), (100, 160), (174, 244)): d.rectangle([16, y0, 112, y1], outline=(78, 38, 22), width=4)
    return im


def tex_metal():                  # portes de l'armari de comptadors
    im = Image.new("RGB", (256, 160), (186, 164, 140)); d = ImageDraw.Draw(im)
    for x in range(0, 256, 64):
        d.rectangle([x + 2, 2, x + 61, 157], outline=(132, 112, 94), width=3); d.line([x + 6, 24, x + 58, 136], fill=(158, 138, 116), width=3); d.line([x + 58, 24, x + 6, 136], fill=(158, 138, 116), width=3)
        for y in (6, 11, 16, 141, 146, 151): d.line([x + 6, y, x + 58, y], fill=(120, 100, 84), width=2)
    return im


def tex_plate():
    im = Image.new("RGB", (192, 144), (236, 232, 222)); d = ImageDraw.Draw(im); d.rectangle([3, 3, 188, 140], outline=(120, 150, 170), width=3); d.ellipse([16, 30, 66, 80], fill=(196, 92, 62))
    for y in (42, 60, 98, 114): d.line([76 if y < 80 else 20, y, 172, y], fill=(120, 130, 140), width=5)
    return im


def tex_slats():
    im = Image.new("RGB", (128, 128), (224, 226, 222)); d = ImageDraw.Draw(im)
    for x in range(0, 128, 16): d.line([x, 0, x, 128], fill=(176, 186, 190), width=3)
    return im


def tex_sign():
    im = Image.new("RGB", (512, 144), (34, 62, 104)); d = ImageDraw.Draw(im); d.rectangle([5, 5, 506, 138], outline=(226, 230, 234), width=4)
    for t, y, s in (("RESTAURANTE", 46, 58), ("MARISCO DEL NORTE", 104, 42)): d.text((256, y), t, font=K_font(s), fill=(236, 238, 240), anchor="mm")
    return im


MATS = {
    "calc": (K.noise_img(256, 256, (234, 234, 230), 4, 5), 4.0), "beix": (K.noise_img(256, 256, (206, 196, 180), 5, 6), 4.0), "blau": (K.noise_img(128, 128, (118, 184, 212), 4, 4), 2.0), "crema": ((236, 228, 206), 0), "pedra": (K.noise_img(128, 128, (150, 122, 94), 12, 3), 1.0),
    "teulada": (K.tex_tile(), 3.0), "facana_motllura": ((112, 72, 56), 0), "teula_cantell": ((168, 84, 62), 0), "gelosia": ((168, 74, 54), 0), "reixa": (tex_grille(200, 280, (54, 44, 38)), None), "porta_mar": (tex_grille(400, 300, (150, 96, 54)), None), "finestra": (tex_window(), None), "porta": (tex_door(), None),
    "armari": (tex_metal(), None), "placa": (tex_plate(), None), "rotol": (tex_sign(), None), "casa_pescador": (tex_line("CASA DEL PESCADOR", 512, 84, 44, (92, 168, 204), (34, 74, 104)), None), "lletres": ((98, 112, 132), 0), "lletres_blau": ((52, 104, 134), 0),
    "tendal": ((44, 82, 168), 0), "aire": ((222, 218, 206), 0), "ferro": ((52, 52, 56), 0), "vorera": (K.noise_img(128, 128, (172, 166, 154), 8, 4), 2.0), "coberta_blanca": (tex_slats(), 2.0), "fusta": (K.noise_img(64, 64, (136, 104, 76), 10, 3), .8), "bardissa": (PF.tex_leaves(), 1.6),
}


def canopy(w, u0, u1, h, out=.34):    # teuladet sobre una obertura
    slope(w.p(u0, z(h), out), w.p(u1, z(h), out), w.p(u1, z(h + .26), 0), w.p(u0, z(h + .26), 0))
    for u in (u0 + .12, u1 - .12): beam(w.p(u, z(h - .2), .02), w.p(u, z(h), out - .08), .035, .035, "ferro")


def front():
    w = FRONT; win = lambda u: R(u, u + .92, z(3.68), z(5.12)); bars = (R(1.98, 3.08, z(.9), z(2.4)), R(8.45, 9.7, z(.9), z(2.25))); door = R(.52, 1.26, z(.02), z(2.05))
    c = 5.93; curl = lambda t: .28 * (1 - np.cos(np.pi * t)) / 2                                       # voluta dels extrems
    top = [(L, BASE), (L, z(7.12)), (L - .45, z(7.12))] + [(L - .45 - .4 * t, z(7.12 - curl(t))) for t in np.linspace(.2, 1, 5)] + [(c + .72, z(6.84)), (c + .72, z(7.3))] + [(c + .72 * np.cos(a), z(7.3) + .24 * np.sin(a)) for a in np.linspace(.15, np.pi - .15, 9)] + [(c - .72, z(7.3)), (c - .72, z(6.84))] + [(.45 + .4 * t, z(7.12 - curl(t))) for t in np.linspace(1, .2, 5)] + [(.45, z(7.12)), (0, z(7.12))]
    shape = Polygon([(0, BASE)] + top); w.wall(shape, "calc", [(door, .16, None), *[(win(u), .18, None) for u in (2.06, 8.72)], *[(b, .16, None) for b in bars]])
    for o, m, dd in ((door, "porta", -.16), (win(2.06), "finestra", -.18), (win(8.72), "finestra", -.18), (bars[0], "reixa", -.1), (bars[1], "reixa", -.1)): w.face(o, m, d=dd, uv01=True)
    # faixes blaves: cantonades, sòcol, cornisa i coronament
    for a, b in ((0, .46), (L - .3, L)): w.bar(a, b, BASE, z(5.75), .05, "blau")
    for a, b in ((.46, .52), (1.44, 1.7), (3.34, 8.17), (9.98, L - .3)): w.bar(a, b, BASE, z(.38), .03, "blau")
    para = shape.intersection(R(0, L, z(6.0), z(8))); panels = [R(.72, 4.96, z(6.12), z(6.62)), R(5.38, 6.48, z(6.12), z(6.55)), R(6.9, L - .5, z(6.12), z(6.62))]
    for p in panels: para = para.difference(p.buffer(-.1).buffer(.1))
    relief(w, para, 0, .06, "blau"); [w.face(p, "crema", d=.012) for p in panels]
    w.bar(-.04, L + .04, z(5.74), z(5.88), .1, "blau"); w.bar(-.06, L + .06, z(5.88), z(6.0), .2, "blau"); write(w, "1904", c - .46, z(6.92), .34, d=.09, mat="lletres_blau")
    for u in (3.92, 7.95): w.bar(u - .05, u + .05, z(-.1), z(5.74), .1, "blau")                              # baixants
    for u in (2.06, 8.72): w.frame(u - .19, u + 1.11, z(3.49), z(5.31), "blau", w=.19, d=.05); canopy(w, u - .3, u + 1.22, 5.4)
    w.bar(.33, .52, BASE, z(2.24), .06, "blau"); w.bar(1.26, 1.44, BASE, z(2.24), .06, "blau"); w.bar(.33, 1.44, z(2.05), z(2.24), .06, "blau")
    for b, h in ((bars[0], 2.6), (bars[1], 2.45)):
        u0, _, u1, z1 = b.bounds; w.bar(u0 - .27, u0, BASE, z1 + .2, .05, "pedra"); w.bar(u1, u1 + .27, BASE, z1 + .2, .05, "pedra"); w.bar(u0, u1, z1, z1 + .2, .05, "pedra"); w.bar(u0, u1, z(.82), z(.9), .05, "teula_cantell"); canopy(w, u0 - .38, u1 + .38, h)
    w.bar(4.72, 7.08, z(3.22), z(3.9), .05, "blau"); w.face(R(4.74, 7.06, z(3.24), z(3.88)), "rotol", d=.056, uv01=True)
    cart = Polygon([(4.98, z(4.12)), (5.5, z(4.12)), (5.56, z(4.02)), (6.3, z(4.02)), (6.36, z(4.12)), (6.88, z(4.12)), (6.96, z(4.26)), (6.96, z(4.38)), (6.88, z(4.52)), (6.36, z(4.52)), (6.3, z(4.64)), (5.56, z(4.64)), (5.5, z(4.52)), (4.98, z(4.52)), (4.9, z(4.38)), (4.9, z(4.26))])
    relief(w, cart, 0, .07, "blau"); w.face(R(5.0, 6.86, z(4.18), z(4.46)), "casa_pescador", d=.076, uv01=True); w.bar(5.5, 6.22, z(2.12), z(2.6), .02, "calc"); w.face(R(5.5, 6.22, z(2.12), z(2.6)), "placa", d=.026, uv01=True)
    w.bar(-.3, L + .3, BASE, z(.06), 1.15, "vorera"); relief(w, Polygon([(-.32 + .3 * np.cos(a), z(.1) + .3 * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 13)[:-1]]), -.1, .5, "blau")   # vorera i pedra de la cantonada


def sea():
    w = SEA; door, side = R(2.4, 5.2, z(-.05), z(2.16)), R(7.35, 8.5, z(-.05), z(2.2)); wins = [R(u, u + .8, z(4.12), z(5.5)) for u in (2.26, 7.5)]
    w.wall(R(0, L, BASE, z(7.6)), "calc", [(o, .16, None) for o in (door, side, *wins)]); w.face(door, "porta_mar", d=-.1, uv01=True); w.face(side, "reixa", d=-.1, uv01=True)
    for o in wins: w.face(o, "finestra", d=-.16, uv01=True); u = o.bounds[0]; canopy(w, u - .22, u + 1.02, 5.58)
    canopy(w, 6.95, 8.92, 2.4); w.bar(7.08, 7.35, BASE, z(2.2), .03, "pedra"); w.bar(8.5, 8.77, BASE, z(2.2), .03, "pedra")
    w.bar(0, L, z(6.3), z(6.4), .1, "calc"); slope(w.p(-.02, z(6.4), .22), w.p(L - .32, z(6.4), .22), w.p(L - .32, z(6.56), 0), w.p(-.02, z(6.56), 0)); w.bar(-.03, L + .03, z(7.5), z(7.62), .05, "calc")
    w.bar(L - .32, L + .02, BASE, z(7.86), .1, "calc", d0=-.3)
    for u in (2.0, 4.42, 6.84, 9.26):                                                                         # gelosies de ceràmica
        for i in range(4):
            for j in range(2): a, b = u + i * .19, z(6.68 + j * .17); w.bar(a, a + .15, b, b + .13, .02, "gelosia"); beam(w.p(a + .02, b + .02, .03), w.p(a + .13, b + .11, .03), .03, .02, "calc"); beam(w.p(a + .13, b + .02, .03), w.p(a + .02, b + .11, .03), .03, .02, "calc")
    n, us = "RESTAURANT", np.linspace(3.42, 6.72, 10)
    for ch, u in zip(n, us): t = (u - 5.24) / 1.9; write(w, ch, u, z(5.72 - .72 * t * t), .4, d=.05)
    write(w, "LA LLAR", 4.72, z(4.68), .24, d=.04); write(w, "DELS PESCADORS", 4.18, z(4.28), .2, d=.04)
    a, b, c, d = w.p(1.62, z(2.36), 1.15), w.p(5.36, z(2.36), 1.15), w.p(5.36, z(3.05), .02), w.p(1.62, z(3.05), .02); quad("tendal", a, b, c, d); quad("tendal", d, c, b, a); e, f = w.p(1.62, z(2.14), 1.15), w.p(5.36, z(2.14), 1.15); quad("tendal", e, f, b, a); quad("tendal", a, b, f, e)
    for u in (1.66, 5.32): beam(w.p(u, z(2.3), .02), w.p(u, z(2.36), 1.13), .03, .03, "ferro")
    w.bar(0, L, BASE, z(-.02), 1.4, "vorera")


def sides():
    for w, m in ((EAST, "beix"), (WEST, "calc")):                                                            # parets amb el coronament inclinat, més alt cap a mar
        a, b = (7.6, 6.84) if w is EAST else (6.84, 7.6); w.face(Polygon([(0, BASE), (w.L, BASE), (w.L, z(b)), (0, z(a))]), m); beam(w.p(0, z(a), -.1), w.p(w.L, z(b), -.1), .3, .1, "calc")
    w = EAST; w.bar(0, .3, BASE, z(7.5), .04, "calc"); w.bar(w.L - .4, w.L, BASE, z(5.74), .05, "blau")
    for u in (.5, 1.6): w.bar(u - .04, u + .04, z(2.2), z(6.6 if u < 1 else 5.6), .08, "calc")
    beam(w.p(.5, z(3.7), .03), w.p(w.L - .5, z(3.55), .03), .03, .03, "ferro")
    w.bar(.45, 3.7, BASE, z(1.95), .95, "beix"); w.face(R(.75, 3.55, z(.05), z(1.85)), "armari", d=.956, uv01=True); slope(w.p(.3, z(1.95), 1.1), w.p(3.85, z(1.95), 1.1), w.p(3.85, z(2.24), 0), w.p(.3, z(2.24), 0))
    for u in (3.75, 4.95): w.bar(u, u + .95, z(2.35), z(3.02), .36, "aire", d0=.06); relief(w, Polygon([(u + .36 + .25 * np.cos(a), z(2.68) + .25 * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 13)[:-1]]), .36, .375, "ferro")
    q = lambda u, d, h: FRONT.p(u, z(h), -d)                                                                  # teulada a dos vessants, darrere del coronament
    slope(q(.1, .1, 5.95), q(L - .1, .1, 5.95), q(L - .1, D / 2, 6.62), q(.1, D / 2, 6.62)); slope(q(.1, D - .1, 6.1), q(L - .1, D - .1, 6.1), q(L - .1, D / 2, 6.62), q(.1, D / 2, 6.62))
    # el revers dels coronaments, vist des de dalt
    for w, h in ((FRONT, 6.84), (SEA, 7.6)): a, b = w.p(w.L, z(5.6), -.22), w.p(0, z(5.6), -.22); quad("calc", a, b, (*b[:2], z(h)), (*a[:2], z(h))); quad("calc", w.p(0, z(h), 0), w.p(w.L, z(h), 0), (*a[:2], z(h)), (*b[:2], z(h)))


def terrace():                     # terrassa coberta del costat de ponent
    w = WEST; q = lambda u, d, h=0: w.p(u, z(h), d); gz = PF.gz; N, F = -.1, 5.6
    prism([q(N, .05)[:2], q(N, F)[:2], q(w.L + .2, F)[:2], q(w.L + .2, .05)[:2]][::-1], BASE, z(-.02), "vorera", top="vorera")
    for u in (.1, w.L / 2, w.L):
        for d in (2.8, 5.4): beam(q(u, d, -.3), q(u, d, 2.5), .1, .1, "fusta"); PF.solid(f"{NAME}_pal{u:.0f}{d:.0f}", [q(u + a, d + b)[:2] for a, b in ((-.07, -.07), (.07, -.07), (.07, .07), (-.07, .07))], 0)
    a, b, c, d = q(0, .05, 2.62), q(0, 5.5, 2.5), q(w.L + .1, 5.5, 2.5), q(w.L + .1, .05, 2.62); up = (a, b, c, d) if np.cross(np.subtract(b, a), np.subtract(d, a))[2] > 0 else (d, c, b, a); quad("coberta_blanca", *up); quad("coberta_blanca", *up[::-1])
    for p, r in ((a, b), (b, c), (c, d)): beam((*p[:2], p[2] - .12), (*r[:2], r[2] - .12), .04, .36, "calc")
    for u in (1.4, 4.6):
        for dd in (1.5, 4.0): beam(q(u - .55, dd, .72), q(u + .55, dd, .72), .75, .05, "fusta"); beam(q(u, dd, -.05), q(u, dd, .7), .08, .08, "ferro"); [beam(q(u - .5, dd + s * .72, .42), q(u + .5, dd + s * .72, .42), .3, .05, "fusta") for s in (-1, 1)]; [beam(q(u + t * .4, dd + s * .72, -.05), q(u + t * .4, dd + s * .72, .42), .05, .05, "ferro") for s in (-1, 1) for t in (-1, 1)]


def main():
    sc = trimesh.load(K.GLB); foot = json.load(open(K.JSON)); own = re.compile(r"^Hero_%s_" % NAME)
    for node in [n for n in sc.graph.nodes_geometry if own.match(n)]: sc.graph.transforms.remove_node(node)
    for g in [g for g in sc.geometry if own.match(g)]: sc.geometry.pop(g)
    K.MATS.clear(); K.MATS.update(MATS); PF.SOLID.clear(); K.buf.clear(); K.buf.update({k: ([], [], []) for k in MATS}); PF.solid(NAME, [NW, NE, SE, SW], 0); PF.solid(NAME + "_armari", [EAST.p(u, 0, d)[:2] for u, d in ((.45, 0), (3.7, 0), (3.7, .95), (.45, .95))], 0)
    for f in (front, sea, sides, terrace): f()
    for m, (_, _, uv) in K.buf.items():                          # les cobertes de prism porten coordenades UTM
        k = MATS[m][1] or 1; o = (472000 // k, 4606900 // k)
        for i, (a, b) in enumerate(uv):
            if abs(b) > 1e4: uv[i] = (a - o[0], b - o[1])
    n = K.add_meshes(sc, NAME, srgb=True); r2 = lambda g: [[round(x, 2), round(y, 2)] for x, y in g.exterior.coords[:-1]]
    foot["footprints"] = [f for f in foot["footprints"] if f["name"] != NAME and not f["name"].startswith(NAME + "_")] + [{"name": k, "polygon": r2(p.buffer(1.0 if k == NAME else .05, join_style=2)), "solid": r2(p)} for k, p in PF.SOLID]
    sc.export(K.GLB); json.dump(foot, open(K.JSON, "w"), indent=1); print(f"La Banda del Mar: {n} triangles. GLB {os.path.getsize(K.GLB) // 1024} KB")


if __name__ == "__main__":
    main()
