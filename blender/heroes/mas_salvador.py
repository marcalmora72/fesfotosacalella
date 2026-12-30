#!/usr/bin/env python3
"""
Mas Salvador de Capaspre: masia de dues plantes amb coberta de dos vessants desiguals i torre de defensa medieval al cantó de ponent.
Substitueix la versió de `herois2.py`.

Fonts (vegeu README.md):
  * planta: Catastro INSPIRE 08035A00700042 (cos de dues plantes i torre de tres) i ortofoto de l'ICGC (carener i vessants);
  * descripció: fitxa 08035-7 dels Mapes de Patrimoni Cultural (node 95562) i les seves fotos;
  * façanes: foto de l'usuari, només com a referència visual; mides tretes de l'amplada del Catastro (±0,4 m). Cap textura conté píxels de fotografies.
PROVISIONAL: façanes del darrere i de llevant, alçada de la torre, arbres i talús.

Ús (es pot tornar a executar, sempre després de herois2.py):  python blender/heroes/mas_salvador.py
"""
import json, os, re
import numpy as np, trimesh
from PIL import Image, ImageDraw
from shapely.geometry import Polygon
import llobet_guri as K
import placa_ferrer as PF
from llobet_guri import R, V, Wall, beam, prism, seg_arch
from hospital import slope
from la_quadra import relief

NAME = "Heroi_MasSalvador"
P = lambda *q: [V(470000 + x, 4608000 + y) for x, y in q]
S0, S1, T1, T2, N0, N1 = P((330.2, 237.4), (337.9, 252.0), (315.5, 245.3), (322.1, 241.7), (323.1, 259.8), (317.7, 249.6))   # S0-S1: façana principal (sud-est)
F = Wall(S0, S1); T, IN = F.t, -F.n; q = lambda u, d: S0 + T * u + IN * d
L, D, RD = F.L, 16.6, 11.2                    # llargada, fondària i posició del carener
TA, TB, TW = 9.2, 16.7, 4.95                  # torre: de TA a TB cap endins, TW d'ample
G0 = 67.35; z = lambda h: G0 + h; BASE = 62.5; EAVE, RIDGE = 5.75, 8.0
gz = lambda p: float(K.ground((float(p[0]), float(p[1]))))


def tex_render(seed, stone):                 # morter de calç envellit que deixa veure la pedra
    im = K.noise_img(512, 512, (216, 192, 146), 12, 7).convert("RGB"); d = ImageDraw.Draw(im); rnd = np.random.default_rng(seed)
    for _ in range(stone):
        x, y = rnd.integers(0, 512, 2)
        for _ in range(int(rnd.integers(4, 16))):
            a, b = x + rnd.integers(-46, 47), y + rnd.integers(-26, 27); r = int(rnd.integers(4, 10)); c = int(rnd.integers(-22, 23)); d.ellipse([a - r, b - r * .65, a + r, b + r * .65], fill=(194 + c // 2, 166 + c // 2, 122 + c // 2), outline=(176, 150, 110))
    for _ in range(26): x, y = rnd.integers(0, 512, 2); c = int(rnd.integers(-16, 12)); d.line([x, y, x + int(rnd.integers(-6, 7)), y + int(rnd.integers(20, 90))], fill=(196 + c, 172 + c, 130 + c), width=2)
    return im.resize((256, 256), Image.LANCZOS)


def tex_stone(seed, mortar=(188, 164, 122)):
    im = K.noise_img(512, 512, mortar, 10, 5).convert("RGB"); d = ImageDraw.Draw(im); rnd = np.random.default_rng(seed)
    for y in range(-8, 520, 17):
        x = -20
        while x < 520:
            w = int(rnd.integers(16, 44)); c = int(rnd.integers(-30, 28)); k = [(166, 130, 90), (148, 124, 98), (178, 146, 104), (132, 112, 92)][int(rnd.integers(0, 4))]
            d.rounded_rectangle([x, y + int(rnd.integers(0, 4)), x + w - 4, y + 14 + int(rnd.integers(-2, 3))], 5, fill=tuple(v + c for v in k)); x += w
    return im.resize((256, 256), Image.LANCZOS)


def tex_wood(c, n=4):
    im = K.noise_img(96, 160, c, 9, 3).convert("RGB"); d = ImageDraw.Draw(im)
    for i in range(n + 1): d.line([i * 95 // n, 0, i * 95 // n, 160], fill=tuple(v * 2 // 3 for v in c), width=2)
    d.line([48, 0, 48, 160], fill=tuple(v // 2 for v in c), width=4); return im


def tex_cane():
    im = K.noise_img(256, 256, (150, 140, 86), 14, 3).convert("RGB"); d = ImageDraw.Draw(im); rnd = np.random.default_rng(5)
    for _ in range(420): x, y = rnd.integers(0, 256, 2); c = int(rnd.integers(-24, 30)); d.line([x, y, x + int(rnd.integers(-8, 9)), y - int(rnd.integers(20, 70))], fill=(176 + c, 160 + c, 104 + c), width=2)
    return im


MATS = {
    "calc": (tex_render(2, 26), 5.0), "pedra": (tex_stone(4), 4.0), "torre": (tex_render(9, 110), 4.0), "carreu": (K.noise_img(128, 128, (198, 172, 126), 9, 4), 1.0), "teulada": (K.tex_tile(), 3.0), "facana_motllura": ((168, 104, 74), 0), "teula_cantell": ((176, 108, 76), 0),
    "fosc": ((34, 30, 28), 0), "fusta": (tex_wood((128, 84, 52)), None), "fusta_clara": (tex_wood((178, 126, 78)), None), "vermell": (tex_wood((118, 52, 44)), None), "ferro": ((52, 50, 48), 0), "maons": (K.noise_img(128, 128, (180, 108, 76), 14, 5), 1.0),
    "terra": (K.noise_img(256, 256, (186, 156, 112), 10, 5), 4.0), "escorca": PF.MATS["escorca"], "fulles": PF.MATS["fulles"], "canyes": (tex_cane(), 2.5),
}


def window(w, o, frame=.16, mat="fosc", sill=True, d=.32):
    w.face(o, mat, d=-d, uv01=mat != "fosc"); relief(w, o.buffer(frame, join_style=2).difference(o), 0, .05, "carreu")
    if sill: u0, v0, u1, _ = o.bounds; w.bar(u0 - .22, u1 + .22, v0 - .14, v0, .1, "carreu")


def quoins(w, u, side, z0, z1):               # carreus alternats del cantell
    h, i = z0, 0
    while h < z1 - .1: l = .62 if i % 2 else .36; a, b = (u, u + l) if side > 0 else (u - l, u); w.bar(a, b, h + .015, min(h + .38, z1), .035, "carreu"); h += .4; i += 1


def house():
    r = lambda u, w, a, b: R(u - w / 2, u + w / 2, z(a), z(b)); ogee = lambda u, w, a, b: Polygon([(u - w / 2, z(a)), (u + w / 2, z(a)), (u + w / 2, z(b - .22)), (u + w * .25, z(b - .1)), (u, z(b)), (u - w * .25, z(b - .1)), (u - w / 2, z(b - .22))])
    up = [r(3.05, .72, 3.6, 4.9), ogee(7.55, .98, 3.7, 5.35), r(12.15, .6, 4.1, 5.05)]; low = [r(2.2, .95, -4, 2.0), seg_arch(7.0, 8.15, BASE, z(2.15), .28), r(10.9, 1.25, -4, 2.05), r(13.25, .55, 1.65, 2.15)]
    F.wall(R(0, L, BASE, z(EAVE)), "calc", [(o, .32, None) for o in up + low])
    window(F, up[0]); window(F, up[1], .24, "fusta_clara"); window(F, up[2]); window(F, low[3], .05, sill=False)
    window(F, low[0].intersection(R(0, L, z(-.2), 99)), .1, sill=False); window(F, low[1].intersection(R(0, L, z(-.2), 99)), .26, "vermell", False); window(F, low[2].intersection(R(0, L, z(-.2), 99)), .1, sill=False)
    for u in (13.12, 13.25, 13.38): F.bar(u - .012, u + .012, z(1.65), z(2.15), .02, "ferro", d0=-.05)
    prof = lambda d: EAVE + (RIDGE - EAVE) * d / RD if d <= RD else RIDGE - (RIDGE - 6.3) * (d - RD) / (D - RD)
    e = Wall(q(L, 0), q(L, D)); w = Wall(q(0, D), q(0, 0)); b = Wall(q(L, D), q(0, D))
    ee = [r(3.6, .75, 3.7, 4.95), r(8.3, .8, 4.6, 6.0), r(11.8, .6, 3.4, 4.3)]; e.wall(Polygon([(0, BASE), (D, BASE), (D, z(prof(D))), (RD, z(RIDGE)), (0, z(EAVE))]), "pedra", [(o, .3, None) for o in ee])
    for o in ee: window(e, o)
    ww = [r(D - 4.6, .9, 3.4, 4.8), seg_arch(D - 6.2, D - 4.9, z(-1), z(2.1), .3)]; w.wall(Polygon([(D - TA, BASE), (D, BASE), (D, z(EAVE)), (D - TA, z(prof(TA)))]), "calc", [(o, .3, None) for o in ww]); window(w, ww[0], .2); window(w, ww[1], .24, "fusta", False)
    b.wall(R(0, L, BASE, z(6.3)), "pedra", []); quoins(F, L, -1, z(0), z(EAVE)); quoins(F, 0, 1, z(0), z(EAVE)); quoins(e, 0, 1, z(0), z(EAVE)); quoins(w, D, -1, z(0), z(EAVE))
    p = lambda u, d, h: (*q(u, d), z(h)); k = (RIDGE - EAVE) / RD; o = .38; h = .16
    slope(p(-.2, -o, EAVE + h - o * k), p(L + .2, -o, EAVE + h - o * k), p(L + .2, RD, RIDGE + h), p(-.2, RD, RIDGE + h)); kb = (RIDGE - 6.3) / (D - RD); slope(p(L + .2, D + .3, 6.3 + h - .3 * kb), p(TW, D + .3, 6.3 + h - .3 * kb), p(TW, RD, RIDGE + h), p(L + .2, RD, RIDGE + h))
    beam(p(TW, RD, RIDGE + h + .05), p(L + .2, RD, RIDGE + h + .05), .24, .16, "teula_cantell"); beam(p(8.2, -.1, EAVE + h + .06), p(8.2, RD, RIDGE + h + .06), .3, .12, "carreu"); beam(p(L + .12, -.3, EAVE + h + .03), p(L + .12, RD, RIDGE + h + .05), .24, .12, "carreu")
    for u, d, t in ((3.9, 3.4, 1.7), (4.75, 2.9, 1.25)): c = [q(u + a, d + b) for a, b in ((-.27, .27), (.27, .27), (.27, -.27), (-.27, -.27))]; b0 = z(EAVE + k * d - .2); prism(c, b0, b0 + t, "calc", top="fosc") if Polygon(c).exterior.is_ccw else prism(c[::-1], b0, b0 + t, "calc", top="fosc"); m = q(u, d); beam((*m, b0 + t), (*m, b0 + t + .28), .62, .62, "maons")


def tower():
    a, b, c, d = q(0, TA), q(TW, TA), q(TW, TB), q(0, TB); lo, hi = 10.3, 10.9
    s, e, n, w = Wall(a, b), Wall(b, c), Wall(c, d), Wall(d, a); top = lambda x0, x1: Polygon([(0, BASE), (TW, BASE), (TW, z(x1)), (0, z(x0))])
    win = R(3.7, 4.65, z(3.7), z(5.35)); up = seg_arch(3.35, 4.3, z(6.7), z(8.3), .2); door = seg_arch(3.45, 5.0, BASE, z(2.5), .7); W = w.L
    w.wall(R(0, W, BASE, z(lo)), "torre", [(win, .35, None), (up, .35, None), (door, .35, None)]); window(w, win, .28); window(w, up, .02, "fusta", False); window(w, door.intersection(R(0, W, z(-.3), 99)), .42, "fusta", False)
    s.face(top(lo, hi), "torre"); e.face(R(0, e.L, BASE, z(hi)), "pedra"); n.face(top(hi, lo), "pedra"); relief(s, R(1.1, 2.9, z(8.3), z(9.9)), 0, .03, "calc")
    for x, u, sd, h in ((w, W, -1, lo), (s, 0, 1, lo), (w, 0, 1, lo), (n, n.L, -1, lo), (s, s.L, -1, hi), (e, 0, 1, hi)): quoins(x, u, sd, z(0 if x in (w, n) else 7.6), z(h) - .05)
    w.bar(4.75, 6.05, z(6.95), z(8.45), .62, "maons"); w.bar(4.68, 6.12, z(8.45), z(8.55), .7, "teula_cantell")                      # matacà sobre mènsules
    for u in (4.75, 5.8): w.bar(u, u + .25, z(6.62), z(6.95), .58, "carreu"); w.bar(u, u + .25, z(6.34), z(6.62), .32, "carreu")
    p = lambda u, d, h: (*q(u, d), z(h)); k = (hi - lo) / TW; slope(p(-.16, TB + .12, lo - .16 * k + .12), p(-.16, TA - .12, lo - .16 * k + .12), p(TW + .1, TA - .12, hi + .14), p(TW + .1, TB + .12, hi + .14))


def around():
    PF.carpet(Polygon([q(-3, -4.6), q(L + 1, -4.6), q(L + 1, 0), q(0, 0), q(0, TA), q(-3, TA)]), "terra", .06)
    def trunk(p, n, r=.18): PF.solid(f"{NAME}_{n}", [p + V(x, y) * r for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))], 0)
    for i, (u, d, h) in enumerate(((-1.0, -2.6, 2.3), (4.0, -3.0, 2.2), (7.9, -3.1, 2.4))):                     # plàtans esporgats de l'era
        p = q(u, d); g = gz(p); beam((*p, g - .3), (*p, g + h), .27, .27, "escorca"); trunk(p, f"platan{i}")
        for a in np.linspace(0, 2 * np.pi, 5, endpoint=False) + i: v = V(np.cos(a), np.sin(a)); beam((*p, g + h - .1), (*(p + v * .6), g + h + .5), .15, .15, "escorca"); PF.ball((*(p + v * .66), g + h + .55), .17, "escorca", .9)
    for i in range(12): u = -3 + i * 1.95; p = q(u, -5.7 - (i % 3) * .5); PF.ball((*p, gz(p) + .35), 1.0 + (i % 4) * .13, "fulles", .7, 60 + i)            # matolls del marge
    for i, (u, d, h, r) in enumerate(((L + 1.3, -4.4, 2.3, 1.9), (L + 3.4, -2.3, 2.0, 1.7), (-5.5, 2.0, 1.5, 1.8))): p = q(u, d); g = gz(p); beam((*p, g - .3), (*p, g + h), .16, .16, "escorca"); PF.ball((*p, g + h), r, "fulles", .85, 80 + i); trunk(p, f"arbre{i}", .12)
    rnd = np.random.default_rng(8)
    for i, (u, d) in enumerate(((1.0, 19.8), (3.8, 20.6), (6.8, 19.9), (9.8, 20.7), (12.8, 20.0), (-2.6, 18.5), (-4.6, 19.4))): p = q(u, d); [beam((*(p + a), gz(p + a) - .2), (*(p + a * 1.25), gz(p) + h), .09, .09, "canyes") for a, h in zip(rnd.uniform(-1.5, 1.5, (26, 2)), rnd.uniform(2.2, 3.9, 26))]   # canyes del talús
    for i, (u, d, h, r) in enumerate(((-8.0, 25.0, 6.5, 3.6), (15.0, 24.0, 5.5, 3.0))):                                                             # pins del darrere
        p = q(u, d); g = gz(p); beam((*p, g - .3), (*p, g + h), .42, .42, "escorca"); trunk(p, f"pi{i}", .25); PF.ball((*p, g + h + .6), r, "fulles", .6, 100 + i, 2)
        for j, a in enumerate(np.linspace(0, 2 * np.pi, 5, endpoint=False)): PF.ball((*(p + V(np.cos(a), np.sin(a)) * r * .72), g + h), r * .62, "fulles", .6, 110 + 5 * i + j)


def main():
    sc = trimesh.load(K.GLB); foot = json.load(open(K.JSON)); own = re.compile(r"^(Hero_)?%s(_|$)" % NAME)
    for node in [n for n in sc.graph.nodes_geometry if own.match(n)]: sc.graph.transforms.remove_node(node)
    for g in [g for g in sc.geometry if own.match(g)]: sc.geometry.pop(g)
    K.MATS.clear(); K.MATS.update(MATS); PF.MATS.update(MATS); PF.SOLID.clear(); K.buf.clear(); K.buf.update({k: ([], [], []) for k in MATS})
    PF.solid(NAME, [q(0, 0), q(L, 0), q(L, D), q(0, D)], 0)
    for f in (house, tower, around): f()
    for m, (_, _, uv) in K.buf.items():                          # les cobertes de prism porten coordenades UTM
        k = MATS[m][1] or 1; o = (470000 // k, 4608000 // k)
        for i, (a, b) in enumerate(uv):
            if abs(b) > 1e4: uv[i] = (a - o[0], b - o[1])
    n = K.add_meshes(sc, NAME, srgb=True); r2 = lambda g: [[round(x, 2), round(y, 2)] for x, y in g.exterior.coords[:-1]]
    foot["footprints"] = [f for f in foot["footprints"] if f["name"] != NAME and not f["name"].startswith(NAME + "_")] + [{"name": k, "polygon": r2(p.buffer(.6 if k == NAME else .05, join_style=2)), "solid": r2(p)} for k, p in PF.SOLID]
    sc.export(K.GLB); json.dump(foot, open(K.JSON, "w"), indent=1); print(f"Mas Salvador: {n} triangles. GLB {os.path.getsize(K.GLB) // 1024} KB")


if __name__ == "__main__":
    main()
