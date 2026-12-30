#!/usr/bin/env python3
"""
Can Mainegre (c. de la Bruguera, 2, cantonada amb el c. del Raval): casa groga del segle XVI amb portal de carros, carreus vistos i balcó, i
la meitat blanca del c. del Raval, 10, amb el gran portal adovellat. Substitueix la versió pintada de `patrimoni_heroes.py`.

Fonts (vegeu README.md):
  * planta: Catastro INSPIRE 1772601DG7017S;
  * descripció: fitxa 08035-21 dels Mapes de Patrimoni Cultural (node 96136) i la seva foto;
  * façanes: foto de l'usuari i vistes públiques de Google Maps (2022-2023), només com a referència visual, mesurades amb la planta
    (±0,3 m); cap textura conté píxels de fotografies.
PROVISIONAL: cobertes, façana del darrere i alçades exactes. No s'hi posa el rètol del restaurant.

Ús (es pot tornar a executar, sempre després de patrimoni_heroes.py):  python blender/heroes/can_mainegre.py
"""
import json, os, re
import numpy as np, trimesh
from PIL import Image, ImageDraw
from shapely.geometry import Polygon
import llobet_guri as K
import placa_ferrer as PF
from hospital import slope, write
from la_quadra import relief
from llobet_guri import R, V, Wall, beam, prism, seg_arch
from orfeo import tube

NAME = "Heroi_CanMainegre"
P = lambda *q: [V(471000 + x, 4606000 + y) for x, y in q]
E0, C0, S0, M0 = P((583.0, 987.2), (578.2, 984.5), (584.7, 972.5), (587.5, 978.3))      # extrem de la Bruguera, cantonada, extrem del Raval i mitgera
B, S = Wall(E0, C0), Wall(C0, S0)                                                     # façanes de la Bruguera i del Raval
gz = lambda p: float(K.ground((float(p[0]), float(p[1]))))
G0 = gz(C0); z = lambda h: G0 + h; BASE = G0 - .8; SPLIT, DEP = 8.9, 5.4
EAVE, TOP = 6.35, 7.25
r = lambda c, w, a, b: R(c - w / 2, c + w / 2, z(a), z(b))


def tex_wood(c, n):
    im = K.noise_img(128, 192, c, 8, 3).convert("RGB"); d = ImageDraw.Draw(im)
    for i in range(1, n): d.line([i * 128 // n, 0, i * 128 // n, 192], fill=tuple(v * 3 // 4 for v in c), width=2)
    return im


def tex_doors(c, n, y1):           # portes de fusta amb vidres translúcids a dalt
    im = tex_wood(c, 8).resize((256, 256)); d = ImageDraw.Draw(im)
    for i in range(n): a, b = 256 * i // n, 256 * (i + 1) // n; d.line([a, 0, a, 256], fill=(76, 40, 24), width=4); d.rectangle([a + 14, 22, b - 14, y1], fill=(176, 196, 192), outline=(92, 50, 30), width=4)
    return im


def tex_window():
    im = Image.new("RGB", (128, 224), (46, 50, 56)); d = ImageDraw.Draw(im)
    for x in (8, 68): d.rectangle([x, 62, x + 52, 216], fill=(98, 108, 114)); d.rectangle([x + 6, 70, x + 40, 216], fill=(176, 172, 164))
    d.rectangle([8, 8, 120, 54], fill=(92, 106, 118)); return im


MATS = {
    "groc": (K.noise_img(256, 256, (232, 196, 112), 5, 5), 4.0), "crema": (K.noise_img(256, 256, (232, 218, 168), 5, 5), 4.0), "blanc": (K.noise_img(256, 256, (232, 230, 222), 6, 6), 4.0), "mitgera": (K.noise_img(128, 128, (206, 196, 176), 8, 5), 4.0),
    "motllura": ((228, 188, 100), 0), "facana_motllura": ((196, 130, 96), 0), "teulada": (K.tex_tile(), 3.0), "teula_cantell": ((178, 84, 58), 0), "carreu": (K.noise_img(128, 128, (170, 150, 126), 14, 4), 1.0), "junta": ((132, 118, 100), 0),
    "porta": (tex_doors((158, 82, 46), 2, 78), None), "garatge": (tex_doors((166, 92, 52), 3, 74), None), "finestra": (tex_window(), None), "fusta": (tex_wood((140, 74, 44), 3), 1.0), "ferro": ((38, 38, 40), 0), "ferro_vell": ((112, 72, 44), 0), "fosc": ((40, 34, 30), 0), "baixant": ((92, 60, 50), 0),
    "pedra_bola": (K.noise_img(64, 64, (196, 190, 176), 8, 3), 1.0), "terra": ((120, 88, 62), 0), "xiprer": (PF.MATS["fulles"][0], 1.5), "test": ((186, 104, 66), 0), "lletres": ((44, 40, 38), 0),
}


def quoins(w, u, side, z0, z1, seed):          # carreus irregulars que mosseguen l'arrebossat
    rnd = np.random.default_rng(seed); h = z0
    while h < z1 - .12: t = min(float(rnd.uniform(.26, .44)), z1 - h); l = float(rnd.choice([.34, .42, .78, .88])); a, b = (u, u + l) if side > 0 else (u - l, u); w.bar(a, b, h + .012, h + t - .012, .025, "carreu"); h += t
    a, b = (u, u + .34) if side > 0 else (u - .34, u); w.bar(a, b, z0, z1, .012, "junta")


def rough(w, o, seed, wide=.26):               # marc de pedra carejada, de vores desiguals
    rnd = np.random.default_rng(seed); u0, v0, u1, v1 = o.bounds; h = v0
    while h < v1 - .05:
        t = min(float(rnd.uniform(.3, .5)), v1 - h)
        for a, b in ((u0 - wide * float(rnd.uniform(.8, 1.6)), u0), (u1, u1 + wide * float(rnd.uniform(.8, 1.6)))): w.bar(a, b, h + .01, h + t - .01, .035, "carreu")
        h += t
    w.bar(u0 - .3, u1 + .3, v1, v1 + .3, .04, "carreu"); w.bar(u0 - .16, u1 + .16, v0 - .13, v0, .1, "carreu")


def rail(w, u0, u1, h, out, mat, top=1.0):
    n = int((u1 - u0) / .13); m = int(out / .13)
    for a, b in (((u0, out), (u1, out)), ((u0, 0), (u0, out)), ((u1, 0), (u1, out))):
        for t in (.08, top): beam(w.p(a[0], z(h + t), a[1]), w.p(b[0], z(h + t), b[1]), .04, .035, mat)
    for i in range(n + 1): u = u0 + (u1 - u0) * i / n; beam(w.p(u, z(h + .08), out), w.p(u, z(h + top), out), .018, .018, mat)
    for u in (u0, u1):
        for j in range(m): beam(w.p(u, z(h + .08), out * j / m), w.p(u, z(h + top), out * j / m), .018, .018, mat)


def bruguera():
    win, bal, door = r(1.12, .86, 4.05, 5.5), r(4.17, .84, 3.35, 5.85), seg_arch(1.72, 3.68, BASE, z(2.75), .5); L = B.L
    B.wall(R(0, L, BASE, z(TOP)), "groc", [(o, .24, None) for o in (win, bal, door)])
    for o in (win, bal): B.face(o, "finestra", d=-.24, uv01=True)
    B.face(seg_arch(1.72, 3.68, z(.02), z(2.75), .5), "porta", d=-.24, uv01=True); relief(B, door.buffer(.34, join_style=2).difference(door).intersection(R(0, L, z(0), z(3.4))), 0, .05, "carreu"); B.bar(1.72, 3.68, BASE, z(.06), .1, "carreu", d0=-.2)
    for u in (1.55, 3.85): tube(V(*B.p(u, 0, .22)[:2]), [(.2, z(-.1)), (.17, z(.3)), (.06, z(.62))], "carreu", 8)              # guarda-rodes
    for h in (.7, 1.2, 1.7, 2.2):
        for a, b in ((1.38, 1.72), (3.68, 4.02)): B.bar(a, b, z(h), z(h + .015), .055, "junta")
    for h0, h1, o in ((6.5, 6.6, .06), (6.6, 6.75, .13), (6.75, 6.95, .24), (6.95, 7.12, .36), (7.12, TOP, .42)): B.bar(-.02, L + o, z(h0), z(h1), o, "motllura")
    B.bar(3.3, 5.0, z(3.17), z(3.35), .62, "motllura"); rail(B, 3.34, 4.96, 3.35, .56, "ferro")
    for u, d in ((3.55, .42), (3.95, .44), (4.75, .4)): p = B.p(u, z(3.37), d); tube(V(p[0], p[1]), [(.08, p[2]), (.11, p[2] + .2)], "test", 8); PF.ball((p[0], p[1], p[2] + .32), .17, "xiprer", .9)
    write(B, "2", 4.2, z(2.62), .17, .02); quoins(B, L, -1, z(0), z(6.5), 5)


def raval():
    L = S.L; w1, bal, w0, gar = r(2.5, .8, 3.95, 5.3), r(5.6, .84, 3.3, 5.35), r(2.35, .72, 1.15, 2.5), R(6.0, 8.65, BASE, z(2.7))
    S.wall(R(0, SPLIT, BASE, z(EAVE)), "crema", [(w1, .22, None), (bal, .22, None), (w0, .14, None), (gar, .14, None)]); S.face(w1, "finestra", d=-.22, uv01=True); S.face(bal, "finestra", d=-.22, uv01=True); S.face(w0, "fusta", d=-.14); S.face(R(6.0, 8.65, z(.02), z(2.7)), "garatge", d=-.14, uv01=True)
    S.bar(5.95, 8.7, z(2.7), z(2.86), .03, "fusta"); rough(S, bal, 3, .24); S.bar(4.85, 6.35, z(3.12), z(3.3), .5, "carreu"); S.bar(5.0, 6.2, z(2.98), z(3.12), .32, "carreu"); rail(S, 4.9, 6.3, 3.3, .46, "ferro_vell", .95); quoins(S, 0, 1, z(0), z(EAVE - .15), 9)
    for u in (4.25, 4.7): S.bar(u, u + .32, z(.45), z(.9), .02, "mitgera")
    c, w, sp = 11.55, .8, 1.75; arch = lambda k: Polygon([(c - k, BASE), (c + k, BASE)] + [(c + k * np.cos(t), z(sp) + k * np.sin(t)) for t in np.linspace(0, np.pi, 17)]); up = r(11.6, .8, 4.3, 5.2)
    S.wall(R(SPLIT, L, BASE, z(EAVE)), "blanc", [(arch(w), .35, None), (up, .25, None)]); S.face(up, "fosc", d=-.25); S.face(arch(w), "fosc", d=-.35); rough(S, up, 6, .22)
    for a in (c - w, c + w - .55): S.bar(a, a + .55, z(0), z(2.0), .05, "mitgera", d0=-.32)
    relief(S, arch(w + .72).difference(arch(w)).intersection(R(0, L, z(0), 99)), 0, .04, "carreu")
    for t in np.linspace(0, np.pi, 14): a, b = [S.p(c + k * np.cos(t), z(sp) + k * np.sin(t), .045) for k in (w, w + .72)]; beam(a, b, .02, .02, "junta")
    for h in (.55, 1.15):
        for a, b in ((c - w - .72, c - w), (c + w, c + w + .72)): S.bar(a, b, z(h), z(h + .02), .046, "junta")
    for u in (.16, SPLIT): beam(S.p(u, z(0), .07), S.p(u, z(EAVE - .1), .07), .09, .09, "baixant")
    for i in range(int(L / .28)): S.bar(i * .28 + .04, i * .28 + .22, z(EAVE - .22), z(EAVE - .04), .3, "facana_motllura")       # imbricació de rajols i teules
    S.bar(0, L, z(EAVE - .3), z(EAVE - .22), .12, "teula_cantell"); S.bar(0, L, z(EAVE - .04), z(EAVE + .02), .4, "teula_cantell")


def body():
    n, t, L, hi = S.n, S.t, S.L, TOP - .15; q = lambda u, d: C0 + t * u - n * d; p = lambda u, d, h: (*q(u, d), z(h))
    slope(p(.12, -.55, EAVE), p(L, -.55, EAVE), p(L, DEP, hi), p(.12, DEP, hi))
    prism([q(0, 0), q(.16, 0), q(.16, DEP), q(0, DEP)], z(EAVE) - .1, z(TOP), "groc", top="motllura")               # ampit de la Bruguera
    b = Wall(q(L, DEP), q(0, DEP)); b.face(R(0, b.L, BASE, z(hi)), "mitgera"); s = Wall(S0, q(L, DEP)); s.face(Polygon([(0, BASE), (s.L, BASE), (s.L, z(hi)), (0, z(EAVE))]), "mitgera")
    prism(P((587.5, 978.3), (589.45, 974.85), (595.3, 977.6), (597.7, 978.8), (595.8, 982.6)), BASE, z(5.9), "mitgera", top="teulada"); beam(p(0, DEP, hi + .04), p(L, DEP, hi + .04), .2, .12, "teula_cantell")


def street():
    sq = ((-1, -1), (1, -1), (1, 1), (-1, 1))
    def trunk(p, n, k): PF.solid(f"{NAME}_{n}", [p + V(x, y) * k for x, y in sq], 0)
    for i, (u, h) in enumerate(((4.45, 4.2), (-1.7, 3.0))):                                      # xiprers amb tutors
        p = V(*B.p(u, 0, .95)[:2]); g = gz(p); prism([p + V(x, y) * .42 for x, y in sq], g - .1, g + .09, "terra"); tube(p, [(.05, g), (.05, g + .6)], "fusta", 6)
        tube(p, [(.1, g + .5), (.34, g + .8), (.42, g + 1.5), (.36, g + h * .6), (.2, g + h * .85), (.03, g + h)], "xiprer", 9); trunk(p, f"xiprer{i}", .3)
        for a, b in ((.32, .2), (-.32, .2), (0, -.38)): beam((*(p + V(a, b)), g), (*(p + V(a, b)), g + 1.15), .06, .06, "fusta")
    for i, u in enumerate((5.9, 1.0, -.5, -3.2)): p = V(*B.p(u, 0, 1.1)[:2]); g = gz(p); tube(p, [(.32 * np.sin(a), g + .31 - .32 * np.cos(a)) for a in np.linspace(.25, np.pi - .02, 9)], "pedra_bola", 14); trunk(p, f"bola{i}", .3)


def main():
    sc = trimesh.load(K.GLB); foot = json.load(open(K.JSON)); own = re.compile(r"^(Hero_)?%s(_|$)" % NAME)
    for node in [n for n in sc.graph.nodes_geometry if own.match(n)]: sc.graph.transforms.remove_node(node)
    for g in [g for g in sc.geometry if own.match(g)]: sc.geometry.pop(g)
    K.MATS.clear(); K.MATS.update(MATS); PF.MATS.update(MATS); PF.SOLID.clear(); K.buf.clear(); K.buf.update({k: ([], [], []) for k in MATS})
    PF.solid(NAME, P((578.2, 984.5), (584.7, 972.5), (595.3, 977.6), (597.7, 978.8), (595.8, 982.6), (587.5, 978.3), (583.0, 987.2)), 0)
    for f in (bruguera, raval, body, street): f()
    for m, (_, _, uv) in K.buf.items():                          # les cobertes de prism porten coordenades UTM
        k = MATS[m][1] or 1; o = (471000 // k, 4606000 // k)
        for i, (a, b) in enumerate(uv):
            if abs(b) > 1e4: uv[i] = (a - o[0], b - o[1])
    n = K.add_meshes(sc, NAME, srgb=True); r2 = lambda g: [[round(x, 2), round(y, 2)] for x, y in g.exterior.coords[:-1]]
    foot["footprints"] = [f for f in foot["footprints"] if f["name"] != NAME and not f["name"].startswith(NAME + "_")] + [{"name": k, "polygon": r2(p.buffer(.6 if k == NAME else .05, join_style=2)), "solid": r2(p)} for k, p in PF.SOLID]
    sc.export(K.GLB); json.dump(foot, open(K.JSON, "w"), indent=1); print(f"Can Mainegre: {n} triangles. GLB {os.path.getsize(K.GLB) // 1024} KB")


if __name__ == "__main__":
    main()
