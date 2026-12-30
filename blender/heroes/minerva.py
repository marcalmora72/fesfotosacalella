#!/usr/bin/env python3
"""
Escola La Minerva (c. Sant Jaume), amb la forma real: cos principal de quatre plantes amb el mural, ala del darrere,
planta baixa que envolta el pati, i el mur de buguenvíl·lies del carrer. Al joc eren blocs corrents.

Fonts (vegeu README.md):
  * planta: Catastro INSPIRE 1575501DG7017N (parts 3 i 4) i pati d'OpenStreetMap, corregida amb el LiDAR (el cap de mar
    del cos principal surt 1,7 m més enfora que al Catastro);
  * alçades: LiDAR 1 m de l'ICGC 2021-2023 (cos principal 14 m sobre la plataforma, caixa vermella 13,2 m, baixos 3,1 m);
  * façanes: foto de l'usuari i Street View (abril de 2025 i octubre de 2022), només com a referència visual: les mides
    surten de projectar-hi els píxels (±0,3 m) i cap textura conté píxels de fotografies.
PROVISIONAL: façanes del pati i del darrere, i el dibuix del mural (composició pròpia que n'imita el color i la idea).

Ús (es pot tornar a executar):  python blender/heroes/minerva.py
"""
import json, os, re
import numpy as np, trimesh
from PIL import Image, ImageDraw
from shapely.geometry import Polygon
from shapely.ops import unary_union
import llobet_guri as K
from llobet_guri import R, V, Wall, prism, quad
from casa_turisme import font

NAME = "Heroi_Minerva"
P_ = lambda *r: [V(471000 + a, 4607000 + b) for a, b in r]
A, B = P_((528.7, 163.0), (535.6, 167.9))                    # cap de mar del cos principal (oest, est)
D = V(-.558, .830); W_ = V(-D[1], D[0]); LEN = 39.5         # cap a muntanya i cap a ponent
A1, B1 = A + D * LEN, B + D * LEN
E0, E1, E2, E3 = P_((481.7, 172.0), (511.4, 191.4), (508.3, 197.7), (477.8, 177.8))       # ala del darrere
RING = P_((539.5, 162.2), (504.0, 138.3), (481.7, 172.0), (511.4, 191.4)); YARD = P_((505.4, 152.0), (490.2, 175.5), (509.9, 188.2), (525.2, 164.8))
RED = [A + D * 2.7, A + D * 2.7 + W_ * 4.6, A + D * 11.5 + W_ * 4.6, A + D * 11.5]
HEDGE = P_((542.0, 158.6), (513.6, 141.4), (511.4, 143.3), (539.5, 162.2))
Z0, LOW, ROOF, REDZ, SOIL = 11.1, 14.3, 25.1, 24.2, 12.25   # plataforma, sostre dels baixos, coberta, caixa vermella, peu de la tanca

DEEP = 7.0                                                 # les parets baixen fins sota el carrer
ROWS = (15.8, 19.1, 22.45)                                 # ampits de les tres plantes


def tex_strip():        # quatre fulles d'alumini amb cortines
    im = Image.new("RGB", (512, 128), (74, 88, 98)); d = ImageDraw.Draw(im); rnd = np.random.default_rng(3)
    for i in range(4):
        x = i * 128; d.polygon([(x, 90), (x + 128, 20), (x + 128, 58), (x, 128)], fill=(96, 112, 122))
        for k in range(int(rnd.integers(2, 6))): c = 176 + k % 2 * 14; d.rectangle([x + k * 12, 0, x + k * 12 + 11, 128], fill=(c, c - 4, c - 16))
        d.rectangle([x, 0, x + 6, 128], fill=(214, 216, 216)); d.rectangle([x + 121, 0, x + 128, 128], fill=(214, 216, 216))
    d.rectangle([0, 0, 512, 6], fill=(214, 216, 216)); d.rectangle([0, 121, 512, 128], fill=(214, 216, 216)); return im


def tex_mural():        # nens, llibres i lletres sobre verd: composició pròpia
    w, h = 512, 892; im = K.noise_img(w, h, (122, 178, 98), 6, 9); d = ImageDraw.Draw(im); rnd = np.random.default_rng(12)
    for _ in range(26): x, y, r = rnd.integers(0, w), rnd.integers(0, h), rnd.integers(18, 60); d.ellipse([x - r, y - r // 2, x + r, y + r // 2], fill=[(98, 158, 84), (150, 198, 118), (176, 210, 130)][int(rnd.integers(3))])
    kids = ((370, 150, 74, (92, 62, 44), (72, 92, 176)), (150, 330, 82, (214, 168, 132), (232, 184, 52)), (380, 440, 78, (232, 192, 158), (200, 58, 52)), (120, 620, 76, (150, 104, 76), (60, 140, 170)), (370, 720, 84, (236, 200, 170), (236, 130, 60)))
    for i, (x, y, r, skin, top) in enumerate(kids):
        d.rounded_rectangle([x - r, y + r * .7, x + r, y + r * 2.1], 26, fill=top); hair = ((46, 32, 26), (120, 76, 40), (216, 164, 72), (28, 24, 26), (150, 70, 40))[i]
        d.ellipse([x - r * .86, y - r * 1.02, x + r * .86, y + r * .7], fill=hair); d.ellipse([x - r * .66, y - r * .62, x + r * .66, y + r * .8], fill=skin)
        for s in (-1, 1): d.ellipse([x + s * r * .28 - 6, y - 6, x + s * r * .28 + 6, y + 8], fill=(34, 28, 28))
        d.arc([x - r * .3, y + r * .1, x + r * .3, y + r * .5], 10, 170, fill=(150, 50, 50), width=5)
        a, b = x - r * .8, y + r * 1.25; d.polygon([(a, b), (x, b + 20), (x, b + 84), (a, b + 62)], fill=(246, 240, 224)); d.polygon([(2 * x - a, b), (x, b + 20), (x, b + 84), (2 * x - a, b + 62)], fill=(230, 222, 204)); d.line([x, b + 20, x, b + 84], fill=(130, 110, 90), width=4)
    for t, x, y, c in (("A", 70, 90, (236, 90, 70)), ("m", 230, 210, (250, 244, 230)), ("7", 250, 560, (250, 214, 70)), ("a", 60, 480, (250, 244, 230)), ("B", 240, 840, (70, 110, 190)), ("3", 470, 300, (236, 130, 60))): d.text((x, y), t, font=font(76), fill=c, anchor="mm")
    return im


def tex_fence():
    im = Image.new("RGB", (128, 128), (120, 134, 148)); d = ImageDraw.Draw(im)
    for x in range(0, 128, 8): d.rectangle([x, 0, x + 3, 128], fill=(92, 106, 122))
    d.rectangle([0, 0, 128, 8], fill=(140, 152, 164)); d.rectangle([0, 120, 128, 128], fill=(82, 94, 108)); return im


def tex_leaves():       # fullatge amb taques de flor
    im = K.noise_img(512, 512, (56, 78, 42), 9, 3); d = ImageDraw.Draw(im); rnd = np.random.default_rng(8)
    for _ in range(5200):
        x, y, r = int(rnd.integers(0, 512)), int(rnd.integers(0, 512)), int(rnd.integers(2, 6)); k = int(rnd.integers(-16, 22)); d.ellipse([x - r, y - r, x + r, y + r // 2], fill=(60 + k, 88 + k, 44 + k // 2))
    for _ in range(17):
        cx, cy = rnd.integers(0, 512, 2)
        for _ in range(48): x, y = int(cx + rnd.normal(0, 26)) % 512, int(cy + rnd.normal(0, 18)) % 512; k = int(rnd.integers(-24, 20)); d.ellipse([x - 4, y - 3, x + 4, y + 3], fill=(150 + k, 58, 118 + k))
    return im


def tex_brick(base=(146, 112, 98), joint=(128, 100, 90)):          # el maó de l'escola és més fosc i terrós que el del pavelló
    im = K.noise_img(256, 256, base, 6, 6); d = ImageDraw.Draw(im)
    for j in range(16):
        d.line([0, j * 16, 256, j * 16], fill=joint, width=2)
        for i in range(9): x = i * 32 + (j % 2) * 16; d.line([x, j * 16, x, j * 16 + 16], fill=joint, width=2)
    return im


MATS = {
    "blanc": (K.noise_img(256, 256, (232, 229, 220), 4, 6), 5.0), "junta": ((196, 192, 182), 0), "terrat": (K.noise_img(256, 256, (150, 148, 142), 9, 5), 4.0), "visera": ((150, 146, 136), 0), "coronament": ((206, 204, 198), 0),
    "vermell": (K.noise_img(256, 256, (172, 88, 80), 4, 6), 5.0), "vermell_baixant": ((150, 72, 66), 0), "finestral": (tex_strip(), None), "mural": (tex_mural(), None), "maons": (tex_brick(), 1.5), "persiana": ((196, 190, 92), 0), "persiana_verda": ((150, 176, 84), 0),
    "porta": ((70, 80, 90), 0), "sorra": (K.noise_img(256, 256, (206, 186, 146), 7, 6), 4.0), "tanca": (tex_fence(), 1.1), "tanca_pal": ((96, 108, 122), 0), "bardissa": (tex_leaves(), 3.2), "flor": ((156, 62, 122), 0), "fulla": ((70, 98, 48), 0),
    "retol": (None, None), "placa": ((232, 232, 228), 0),
}


def tex_sign():
    im = Image.new("RGB", (512, 128), (240, 240, 236)); d = ImageDraw.Draw(im); d.text((256, 44), "Escola", font=font(36), fill=(40, 90, 120), anchor="mm"); d.text((256, 90), "LA MINERVA", font=font(52), fill=(40, 90, 120), anchor="mm"); return im


MATS["retol"] = (tex_sign(), None)


# ------------------------------------------------------------------ peces
def strips(u0, u1, rows, pane=5.0, pier=.28, h=1.0):
    """Finestres correderes en tira, separades per muntants cada quatre fulles."""
    n = max(1, round((u1 - u0) / (pane + pier))); s = (u1 - u0 + pier) / n
    return [(R(u0 + i * s, u0 + (i + 1) * s - pier, z, z + h), .16, "finestral") for z in rows for i in range(n)]


def facade(p, q, z0, z1, mat="blanc", holes=(), cap=True, joints=()):
    w = Wall(p, q); w.wall(R(0, w.L, z0, z1), mat, list(holes))
    for g, _, m in holes:
        if m == "finestral": x0, y0, x1, y1 = g.bounds; w.face(g, "finestral", d=-.155, uv01=True); w.bar(x0 - .05, x1 + .05, y0 - .07, y0, .06, "coronament")
    if cap: w.bar(-.06, w.L + .06, z1, z1 + .08, .06, "coronament", d0=-.25)
    for z in joints: w.bar(0, w.L, z - .015, z + .015, .012, "junta")
    return w


def main_wing():
    J = (18.4, 21.8)
    s = facade(A, B, DEEP, ROOF, joints=J); L = s.L                       # cap de mar: tribunes amb visera
    for z in ROWS:
        a, b, d = 3.95, L + .45, .55; z0 = z - 1.55 if z > 16 else LOW; top = z + 1.0
        s.bar(a, b, z0, z, d, "blanc"); s.bar(a, b, top, top + .5, d, "blanc")
        s.bar(a, a + .1, z, top, d, "blanc"); s.bar(b - .1, b, z, top, d, "blanc"); s.bar((a + b) / 2 - .07, (a + b) / 2 + .07, z, top, d, "blanc")
        for u0, u1 in ((a + .1, (a + b) / 2 - .07), ((a + b) / 2 + .07, b - .1)): s.face(R(u0, u1, z, top), "finestral", d=d - .12, uv01=True)
        s.bar(a - .35, b + .55, z + 1.62, z + 1.85, 1.6, "visera")
        e = Wall(s.p(b, 0, d)[:2], s.p(b, 0, 0)[:2]); e.face(R(0, e.L, z0, top + .5), "blanc")
    e = facade(B, B1, LOW, ROOF, holes=strips(7.0, LEN - 1.0, ROWS), joints=J)      # façana del mural
    e.bar(0, 6.2, LOW + .05, ROOF - .05, .03, "blanc"); e.face(R(0, 6.2, LOW + .05, ROOF - .05), "mural", d=.035, uv01=True)
    facade(B1, A1, LOW, ROOF, holes=strips(1.0, 7.4, ROWS[1:]), joints=J)
    w = facade(A1, A, LOW, ROOF, holes=strips(8.5, LEN - 12.0, ROWS), joints=J)
    prism([A, B, B1, A1], ROOF - .3, ROOF - .02, "terrat")
    r = [Wall(RED[0], RED[3]), Wall(RED[1], RED[0]), Wall(RED[2], RED[1]), Wall(RED[3], RED[2])]
    for w in r[1:]: w.face(R(0, w.L, LOW, REDZ), "vermell"); w.bar(-.04, w.L + .04, REDZ, REDZ + .07, .05, "coronament", d0=-.2)
    for u in (1.0, 1.35): r[1].bar(u, u + .09, LOW, REDZ, .1, "vermell_baixant")
    prism(RED, REDZ - .3, REDZ - .02, "terrat")


def rear_wing():
    facade(E0, E1, LOW, ROOF, holes=strips(1.2, 27.5, ROWS), joints=(18.4, 21.8)); facade(E3, E0, DEEP, ROOF); facade(E2, E3, LOW - 3, ROOF, holes=strips(1.2, 34.0, ROWS[1:]), joints=(18.4, 21.8)); facade(E1, E2, LOW, ROOF, cap=False)
    prism([E0, E1, E2, E3], ROOF - .3, ROOF - .02, "terrat")


def ground_floor():
    N, S = RING[0], RING[1]
    u = lambda a, b, z0, z1, m: (R(a, b, z0, z1), .15, m)
    e = facade(N, N + D * (6.9 + LEN), DEEP, LOW, "maons", [u(1.0, 3.1, 12.2, 13.5, "persiana"), u(4.6, 6.4, 12.2, 13.5, "persiana_verda"), u(8.6, 10.9, Z0 - 1.5, 13.6, "porta")] + [u(a, a + 2.2, 12.3, 13.4, "finestral") for a in (15, 20, 25, 30)])
    e.bar(11.4, 13.4, 12.6, 13.15, .06, "placa"); e.face(R(11.4, 13.4, 12.6, 13.15), "retol", d=.065, uv01=True)
    facade(S, N, DEEP, LOW, holes=strips(3, 40, (12.4,), h=1.0)); facade(RING[2], S, DEEP, LOW, holes=strips(3, 36, (12.4,), h=1.0))
    for i in range(4):                                               # terrat al voltant del pati, un tram per costat
        o, q = RING[(i + 1) % 4], RING[(i + 2) % 4]; quad("terrat", *[(*p, LOW - .02) for p in (o, YARD[i], YARD[(i + 1) % 4], q)])
    prism(YARD, Z0 - .3, Z0, "sorra")
    c = sum(YARD) / 4
    for i in range(4):
        p, q = YARD[i], YARD[(i + 1) % 4]; w = Wall(p, q)
        if np.dot(c - p, w.n) < 0: p, q = q, p
        w = Wall(p, q); facade(p, q, Z0 - .2, LOW, holes=[(R(a, a + 1.6, Z0 + .9, Z0 + 2.3), .15, "persiana") for a in np.arange(1.5, w.L - 2.5, 3.6)])


def hedge():
    """Mur de buguenvíl·lies del carrer amb la tanca de planxa a sobre."""
    e, w0, wb, nb = HEDGE; w = Wall(w0, e); L = w.L; rnd = np.random.default_rng(21); K.flat(Polygon([tuple(p) for p in HEDGE]), SOIL, "sorra")
    us = np.linspace(0, L, 44); zs = np.array([6.8, 8.6, 9.6, 10.6, 11.6, 12.45, 12.7]); dep = np.array([.18, .32, .4, .42, .4, .3, -.1])
    d = dep[:, None] + rnd.uniform(-.13, .16, (len(zs), len(us))) * (dep > 0)[:, None]; z = zs[:, None] + rnd.uniform(-.12, .12, (len(zs), len(us)))
    P = lambda j, i: w.p(us[i], z[j, i], d[j, i])
    for j in range(len(zs) - 1):
        for i in range(len(us) - 1): quad("bardissa", P(j, i), P(j, i + 1), P(j + 1, i + 1), P(j + 1, i), uv=[(us[i] / 3.2, z[j, i] / 3.2), (us[i + 1] / 3.2, z[j, i + 1] / 3.2), (us[i + 1] / 3.2, z[j + 1, i + 1] / 3.2), (us[i] / 3.2, z[j + 1, i] / 3.2)])
    for p, q in ((e, nb), (wb, w0)): s = Wall(p, q); s.face(R(-.35, s.L + .35, 6.8, 12.6), "bardissa")
    for _ in range(700):                                             # fulles i flors soltes que trenquen el pla
        o = w.p(rnd.uniform(.1, L - .1), rnd.uniform(8.4, 12.75), rnd.uniform(.38, .62)); a, b = rnd.normal(0, 1, 3), rnd.normal(0, 1, 3); a *= .1 / np.linalg.norm(a); b *= .08 / np.linalg.norm(b); m = "flor" if rnd.random() < .33 else "fulla"
        quad(m, o - a - b, o + a - b, o + a + b, o - a + b); quad(m, o - a + b, o + a + b, o + a - b, o - a - b)
    f = Wall(w.p(0, 0, -.45)[:2], w.p(L, 0, -.45)[:2]); f.face(R(0, L, SOIL, 13.4), "tanca"); b = Wall(f.p(L, 0, -.05)[:2], f.p(0, 0, -.05)[:2]); b.face(R(0, L, SOIL, 13.4), "tanca")
    for u in np.arange(0, L + .1, 2.6): f.bar(u - .04, u + .04, SOIL, 13.5, .06, "tanca_pal", d0=-.1)


def main():
    sc = trimesh.load(K.GLB); foot = json.load(open(K.JSON)); own = re.compile(r"^Hero_%s_" % NAME)
    for node in [n for n in sc.graph.nodes_geometry if own.match(n)]: sc.graph.transforms.remove_node(node)
    for g in [g for g in sc.geometry if own.match(g)]: sc.geometry.pop(g)
    K.MATS.clear(); K.MATS.update(MATS); K.buf.clear(); K.buf.update({k: ([], [], []) for k in MATS})
    for f in (main_wing, rear_wing, ground_floor, hedge): f()
    n = K.add_meshes(sc, NAME, srgb=True)
    r2 = lambda g: [[round(x, 2), round(y, 2)] for x, y in g.exterior.coords[:-1]]; P = lambda r: Polygon([K.game(*p) for p in r]).buffer(0)
    solid = unary_union([P(r).buffer(.05, join_style=2) for r in ([A, B, B1, A1], [E0, E1, E2, E3], RING, HEDGE)]).buffer(.3, join_style=2).buffer(-.3, join_style=2); solid = Polygon(solid.exterior)
    others = unary_union([Polygon(f["polygon"]) for f in foot["footprints"] if f["name"] != NAME]); cover = solid.buffer(1.2, join_style=2).difference(others.buffer(.02)); cover = max(getattr(cover, "geoms", [cover]), key=lambda g: g.area)
    foot["footprints"] = [f for f in foot["footprints"] if f["name"] != NAME] + [{"name": NAME, "polygon": r2(cover), "solid": r2(solid)}]
    sc.export(K.GLB); json.dump(foot, open(K.JSON, "w"), indent=1)
    print(f"Escola La Minerva: {n} triangles, {Wall(A, B).L:.2f} m de testera. GLB {os.path.getsize(K.GLB) // 1024} KB")


if __name__ == "__main__":
    main()
