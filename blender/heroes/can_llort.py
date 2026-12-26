#!/usr/bin/env python3
"""
Can Llort (c. Francesc Bartrina, 21): el finestral gòtic coronella de debò, amb relleu, i la façana que l'envolta. Substitueix
la caixa pintada de patrimoni_heroes.py i s'executa després.

Fonts (vegeu README.md):
  * finestral: fitxa 95566 del Mapa de Patrimoni (dos arcs conopials lobulats, guardapols amb màscares, escut amb dos angelets);
  * planta: Catastro INSPIRE 1570015DG7017S; ràfec a 6,8 m i carener a 8,6 m, del LiDAR de l'ICGC 2021-2023;
  * façana: foto de la fitxa i vistes públiques de Google Maps (febrer de 2025), només com a referència visual (±0,15 m);
    cap textura conté píxels de fotografies.
PROVISIONAL: mitgeres, darrere i el detall de l'escut (sense llegir-ne les armes).

Ús (es pot tornar a executar):  python blender/heroes/can_llort.py
"""
import json, os, re
import numpy as np, trimesh
from PIL import Image, ImageDraw, ImageFilter
from shapely.geometry import Point, Polygon
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
import llobet_guri as K
from llobet_guri import R, V, Wall, beam, prism, quad
from casa_turisme import font
from hospital import slope

NAME = "Heroi_CanLlort"
P_ = lambda *r: [V(471000 + a, 4607000 + b) for a, b in r]
A, B, C, D = P_((503.73, -173.15), (501.12, -167.10), (487.13, -173.15), (490.04, -179.52)); G = 4.1; BASE = 3.0
W = Wall(A, B); L = W.L; z = lambda h: G + h


def render(base, dark, light, seed):      # arrebossat vell, amb clapes i crostes caigudes
    im = K.noise_img(512, 512, base, 9, 7); d = ImageDraw.Draw(im); rnd = np.random.default_rng(seed); lay = Image.new("L", (512, 512), 0); e = ImageDraw.Draw(lay); lay2 = Image.new("L", (512, 512), 0); f = ImageDraw.Draw(lay2)
    for q, n, r0 in ((e, 34, 34), (f, 26, 24)):
        for _ in range(n):
            x, y = rnd.uniform(0, 512, 2); q.polygon([(x + rnd.uniform(.4, 1.1) * r0 * np.cos(t), y + rnd.uniform(.4, 1.1) * r0 * np.sin(t)) for t in np.linspace(0, 6.1, 13)], fill=int(rnd.integers(60, 150)))
    im.paste(K.noise_img(512, 512, dark, 10, 5), (0, 0), lay.filter(ImageFilter.GaussianBlur(3))); im.paste(K.noise_img(512, 512, light, 8, 5), (0, 0), lay2.filter(ImageFilter.GaussianBlur(1))); return im


def tex_garage():
    im = Image.new("RGB", (256, 256), (206, 200, 184)); d = ImageDraw.Draw(im)
    for y in range(0, 256, 14): d.rectangle([0, y, 256, y + 3], fill=(158, 150, 134)); d.line([0, y + 5, 256, y + 5], fill=(224, 219, 206))
    for x in (0, 250): d.rectangle([x, 0, x + 6, 256], fill=(176, 168, 152))
    d.line([0, 74, 256, 74], fill=(130, 120, 104), width=3); d.rectangle([196, 74, 200, 256], fill=(150, 142, 126))
    for x in (70, 138, 226): d.ellipse([x, 78, x + 9, 84], fill=(134, 88, 58))
    d.ellipse([112, 98, 122, 108], fill=(66, 62, 58)); return im


def tex_blind():
    im = Image.new("RGB", (128, 128), (128, 78, 60)); d = ImageDraw.Draw(im); rnd = np.random.default_rng(2)
    for y in range(0, 128, 4): c = int(rnd.integers(-18, 20)); d.rectangle([0, y, 128, y + 2], fill=(128 + c, 78 + c // 2, 60 + c // 2)); d.line([0, y + 3, 128, y + 3], fill=(84, 48, 38))
    d.line([58, 0, 54, 128], fill=(70, 120, 96)); return im


def tex_number():
    im = Image.new("RGB", (64, 80), (36, 38, 52)); d = ImageDraw.Draw(im); d.rectangle([2, 2, 61, 77], outline=(214, 214, 206), width=2); d.text((32, 40), "21", font=font(38), fill=(232, 232, 226), anchor="mm"); return im


MATS = {
    "arrebossat": (render((170, 138, 106), (122, 102, 84), (194, 168, 134), 3), 4.2), "arrebossat_baix": (render((186, 178, 162), (150, 144, 132), (210, 204, 190), 5), 4.2), "mitgera": (K.noise_img(256, 256, (196, 184, 162), 6, 6), 5.0),
    "pedra": (K.noise_img(256, 256, (192, 166, 132), 9, 5), 1.6), "pedra_clara": (K.noise_img(256, 256, (206, 182, 148), 7, 5), 1.6), "pedra_fosca": ((92, 74, 58), 0), "llosa": (K.noise_img(256, 256, (128, 122, 110), 12, 4), 2.0),
    "persiana": (tex_blind(), None), "garatge": (tex_garage(), None), "marbre": ((214, 208, 196), 0), "numero": (tex_number(), None), "baixant": ((204, 206, 204), 0), "fosc": ((60, 48, 40), 0),
    "teulada": (K.tex_tile(), 3.0), "facana_motllura": ((150, 84, 58), 0), "teula_cantell": ((158, 96, 70), 0),
}


def relief(poly, d0, d1, mat, side=None):
    """Peça plana amb gruix: cara a d1 i cantells fins a d0."""
    for g in getattr(poly, "geoms", [poly]):
        if g.area < 1e-4: continue
        g = orient(g); W.face(g, mat, d=d1)
        for ring in (g.exterior, *g.interiors):
            q = list(ring.coords)
            for a, b in zip(q, q[1:]): quad(side or mat, W.p(*a, d0), W.p(*b, d0), W.p(*b, d1), W.p(*a, d1))


def blob(u, h, r, d, mat="pedra_clara", k=1.25):     # caps i angelets: bola de poques cares
    s = trimesh.creation.icosphere(subdivisions=1, radius=1.0); c = np.array(W.p(u, z(h), d)); t, n = np.append(W.t, 0), np.append(W.n, 0)
    pts = [c + t * x * r + n * y * r + np.array([0, 0, q * r * k]) for x, y, q in s.vertices]; f = [tuple(a) for a in s.faces]; a, b, e = (pts[i] for i in f[0])
    if np.dot(np.cross(b - a, e - a), a - c) < 0: f = [i[::-1] for i in f]
    K.emit(mat, pts, f, [(p[0] / 1.6, p[2] / 1.6) for p in pts])


def shaft(u, h0, h1, r, d, mat="pedra_clara", n=8):
    c = V(*W.p(u, 0, d)[:2]); prism([c + V(np.cos(t), np.sin(t)) * r for t in np.linspace(0, 2 * np.pi, n + 1)[:-1]], z(h0), z(h1), mat, bottom=True)


def window():
    U0, U1, UC = 2.78, 4.0, 3.39; H0, SP = 3.95, 5.72; c = (UC - .315, UC + .315); hw = .285
    prof = [(1.0, 0), (.97, .12), (.86, .24), (.66, .34), (.42, .41), (.2, .48), (.07, .57), (0, .68)]
    ogee = lambda m, k=1.0, e=0.0: Polygon([(m + s * hw * k * x + s * e * (y > 0), z(SP + y * k)) for s, seq in ((-1, prof), (1, prof[-2::-1])) for x, y in seq])
    opening = unary_union([R(U0, U1, z(H0), z(SP + .001))] + [ogee(m) for m in c])
    W.wall(Polygon([(2.42, z(3.72)), (4.36, z(3.72)), (4.36, z(6.62)), (2.42, z(6.62))]), "pedra", [(opening, .34, "pedra_fosca")], reveal="pedra_clara", d=.03)
    W.face(R(U0, U1, z(H0), z(5.5)), "persiana", d=-.24, uv01=True); W.bar(U0, U1, z(5.48), z(5.66), -.12, "pedra", d0=-.33)          # persiana i llinda recta de darrere
    for m in c:                                                                            # arquets lobulats penjats dins de cada arc
        lobes = unary_union([Point(m + dx, z(SP + dy)).buffer(r, 6) for dx, dy, r in ((-.155, .1, .115), (0, .24, .13), (.155, .1, .115))] + [R(m - .27, m + .27, z(SP - .2), z(SP + .06))])
        relief(ogee(m).difference(lobes), -.16, -.03, "pedra_clara")
        relief(ogee(m).buffer(.075, 2).difference(ogee(m).buffer(.004)).intersection(R(U0 - .1, U1 + .1, z(SP), z(7))), .03, .13, "pedra_clara")                     # guardapols
        for s in (-1, 1): blob(m + s * .075, SP + .1, .035, -.06, "pedra_clara")
    blob(UC, SP - .02, .06, .0, k=1.7); shaft(UC, SP + .04, SP + .2, .05, .02)              # pinjant del mig
    for u in (U0 - .07, U1 + .07):                                                         # columnetes amb base bossellada i màscara
        shaft(u, 4.5, 5.6, .042, .07); shaft(u, 3.95, 4.12, .115, .07); shaft(u, 4.12, 4.3, .09, .07); shaft(u, 4.3, 4.34, .11, .07); shaft(u, 4.34, 4.5, .07, .07); shaft(u, 5.6, 5.72, .075, .07)
        for t in (-1, 0, 1): shaft(u + t * .05, 4.12, 4.3, .022, .165)
    for u in (2.56, 4.22): blob(u, 5.66, .085, .1); W.bar(u - .075, u + .075, z(5.42), z(5.54), .1, "pedra_clara")
    sh = Polygon([(UC - .14, z(6.52)), (UC + .14, z(6.52)), (UC + .14, z(6.34)), (UC + .07, z(6.23)), (UC, z(6.18)), (UC - .07, z(6.23)), (UC - .14, z(6.34))]); relief(sh, .03, .12, "pedra_clara")          # escut i angelets
    W.bar(UC - .012, UC + .012, z(6.25), z(6.5), .135, "pedra", d0=.12); W.bar(UC - .12, UC + .12, z(6.37), z(6.395), .135, "pedra", d0=.12)
    for s in (-1, 1): blob(UC + s * .24, 6.46, .055, .08); blob(UC + s * .24, 6.32, .07, .07, k=1.5); relief(Polygon([(UC + s * .27, z(6.3)), (UC + s * .44, z(6.44)), (UC + s * .28, z(6.45))]), .03, .08, "pedra_clara")
    W.bar(2.34, 4.44, z(6.62), z(6.7), .09, "pedra_clara")
    for a, b in ((2.34, 2.42), (4.36, 4.44)): W.bar(a, b, z(5.75), z(6.62), .09, "pedra_clara")
    for h in np.arange(4.15, 5.7, .42): W.bar(2.42, 2.64, z(h), z(h + .012), .034, "pedra_fosca"); W.bar(4.14, 4.36, z(h), z(h + .012), .034, "pedra_fosca")
    W.bar(2.36, 4.42, z(3.72), z(3.84), .1, "pedra_clara"); W.bar(2.3, 4.48, z(3.84), z(3.95), .17, "pedra_clara")                  # ampit motllurat


def house():
    door = R(1.3, 5.45, z(-.6), z(2.62)); up = R(0, L, z(3.55), z(6.85)).difference(R(2.42, 4.36, z(3.72), z(6.62)))
    W.wall(R(0, L, BASE, z(3.55)), "arrebossat_baix", [(door, .55, None)]); W.face(R(1.3, 5.45, z(.12), z(2.62)), "garatge", d=-.54, uv01=True); W.face(R(1.3, 5.45, z(-.6), z(.13)), "marbre", d=-.53)
    n = Wall(W.p(1.3, 0, -.55)[:2], W.p(5.45, 0, -.55)[:2]); n.bar(0, n.L, BASE, z(.14), .5, "marbre"); W.face(up, "arrebossat")
    W.bar(.04, L - .02, z(3.52), z(3.68), .42, "llosa"); W.bar(.04, L - .02, z(3.45), z(3.52), .2, "llosa")              # llosa damunt del garatge
    W.bar(0, L, z(6.72), z(6.82), .16, "teula_cantell"); W.bar(0, L, z(6.9), z(6.98), .3, "teula_cantell")               # ràfec d'imbricacions
    for i, u in enumerate(np.arange(.06, L - .1, .22)): W.bar(u, u + .13, z(6.82), z(6.9), .27, "facana_motllura")
    beam(W.p(.1, z(3.0), .1), W.p(.1, z(6.7), .1), .1, .1, "baixant"); W.bar(.56, .78, z(2.72), z(2.98), .02, "numero"); W.face(R(.56, .78, z(2.72), z(2.98)), "numero", d=.025, uv01=True)
    e, r, b = z(6.98), z(8.65), z(6.75); m0, m1 = A + (D - A) * .56, B + (C - B) * .56
    for p, q, f in ((B, C, 1), (D, A, -1)):
        w = Wall(p, q); k = .56 if f > 0 else .44; ends = (e, b) if f > 0 else (b, e); w.face(Polygon([(0, BASE), (w.L, BASE), (w.L, ends[1] - .06), (w.L * k, r - .06), (0, ends[0] - .06)]), "mitgera")
    w = Wall(C, D); w.face(R(0, w.L, BASE, b), "mitgera"); o = W.n * .32; q = lambda p, h: (*p, h)
    slope(q(A + o, e - .04), q(B + o, e - .04), q(m1, r), q(m0, r)); slope(q(C, b), q(D, b), q(m0, r), q(m1, r))
    prism(P_((487.3, -180.8), (490.04, -179.52), (489.34, -177.97), (486.59, -179.2)), BASE, z(9.1), "mitgera", top="llosa"); prism(P_((485.94, -181.43), (487.3, -180.8), (486.59, -179.2), (489.34, -177.97), (488.38, -175.86), (484.28, -177.65)), BASE, z(3.4), "mitgera", top="llosa")


def main():
    sc = trimesh.load(K.GLB); own = re.compile(r"^Hero_%s_" % NAME)
    for node in [n for n in sc.graph.nodes_geometry if own.match(n)]: sc.graph.transforms.remove_node(node)
    for g in [g for g in sc.geometry if own.match(g)]: sc.geometry.pop(g)
    K.MATS.clear(); K.MATS.update(MATS); K.buf.clear(); K.buf.update({k: ([], [], []) for k in MATS}); house(); window(); n = K.add_meshes(sc, NAME, srgb=True)
    sc.export(K.GLB); print(f"Can Llort: {n} triangles, façana de {L:.1f} m (l'empremta és la de patrimoni_heroes.py). GLB {os.path.getsize(K.GLB) // 1024} KB")


if __name__ == "__main__":
    main()
