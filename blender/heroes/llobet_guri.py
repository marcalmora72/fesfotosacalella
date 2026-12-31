#!/usr/bin/env python3
"""
Fàbrica Llobet-Guri (Eusebi Bona, 1928-1930), seu de Foto-Film Calella al joc, amb la forma real:
dues naus llargues perpendiculars a la carretera, el cos del rètol amb el porxo de columnes que les uneix,
la gran nau del darrere, el pati interior obert, la torre, el porxo blau de la plaça i la xemeneia.

Fonts (vegeu README.md):
  * planta: Catastro INSPIRE, parcel·les 1876601/1876602/1876603DG7017N i 2179002DG7027N (EPSG:25831);
  * alçades absolutes: LiDAR 1 m de l'ICGC 2021-2023 (ràfec 22 m, carener 26,8 m, nau del darrere 24/30 m,
    torre 32,3 m, xemeneia 51,4 m, pati 11,2 m);
  * cobertes: ortofoto de l'ICGC 2025;
  * façanes: fitxa 96447 de patrimonicultural.diba.cat i fotos de l'usuari (només com a referència visual;
    cap textura conté píxels de fotografies).

Les alçades són metres sobre el mar, com el terreny del joc: no cal `reseat_heroes.py` (que se la salta).

Ús (després de patrimoni_heroes.py; es pot tornar a executar, primer treu la fàbrica que hi havia):
  python blender/heroes/llobet_guri.py
  node blender/heroes/optimize_heroes.mjs
  npm run build:level
"""
import json, math, os, re, sys
import numpy as np, trimesh, mapbox_earcut
from PIL import Image, ImageDraw, ImageFont
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from shapely.geometry import LineString, Point, Polygon, box as sbox
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "../.."))
sys.path.insert(0, os.path.dirname(HERE))
from catastro_inspire import utm31_to_latlon  # noqa: E402

GLB = os.path.join(ROOT, "public/models/calella_heroes.glb")
JSON = os.path.join(ROOT, "public/models/calella_heroes.json")
lvl = json.load(open(os.path.join(ROOT, "public/models/calella_level.json")))
OLAT, OLON = lvl["origin"]["lat"], lvl["origin"]["lon"]
_t = lvl["terrain"]
_H = np.fromfile(os.path.join(ROOT, "public/models", _t["url"]), dtype="<i2").reshape(_t["nz"], _t["nx"]) / 100.0
# Terra del davant del Museu del Turisme: el del nivell hi fa un pendent d'un metre que no existeix. Mesurat amb Street View (±0,2 m).
# Han de coincidir amb MUSEU_HEIGHTS a src/world/terrainPatch.ts, que ho corregeix al joc.
for (_x, _z), _h in {(240, -390): 9.7, (250, -390): 8.6, (240, -380): 8.85, (250, -380): 8.45, (260, -380): 8.6}.items():
    _H[round((_z - _t["z0"]) / _t["cell"]), round((_x - _t["x0"]) / _t["cell"])] = _h

V = lambda *a: np.array(a, float)
unit = lambda v: v / np.linalg.norm(v)
right = lambda d: V(d[1], -d[0])          # normal exterior d'un anell antihorari

cross2 = lambda a, b: a[0] * b[1] - a[1] * b[0]


def game(e, n):
    la, lo = utm31_to_latlon(e, n)
    return math.radians(lo - OLON) * 6371000.0 * math.cos(math.radians(OLAT)), -math.radians(la - OLAT) * 6371000.0


def ground(p):
    x, z = game(*p)
    c, r = (x - _t["x0"]) / _t["cell"], (z - _t["z0"]) / _t["cell"]
    i, j = int(c), int(r); u, v = c - i, r - j
    return float((_H[j, i] * (1 - u) + _H[j, i + 1] * u) * (1 - v) + (_H[j + 1, i] * (1 - u) + _H[j + 1, i + 1] * u) * v)


def ground_tri(p):
    """Com `ground`, però sobre els mateixos triangles que la malla del joc: per a terres que hi han d'anar just a sobre."""
    x, z = game(*p)
    c, r = (x - _t["x0"]) / _t["cell"], (z - _t["z0"]) / _t["cell"]
    i, j = int(c), int(r); u, v = c - i, 1 - (r - j)
    s0, s1, n0, n1 = _H[j + 1, i], _H[j + 1, i + 1], _H[j, i], _H[j, i + 1]
    return float(s0 + u * (s1 - s0) + v * (n1 - s1) if u >= v else s0 + v * (n0 - s0) + u * (n1 - n0))


# ------------------------------------------------------------------ alçades (m sobre el mar) i planta
Z_PB, Z_EAVE, Z_RIDGE = 11.2, 22.0, 26.8
Z_NAU, Z_NAU_R, Z_TOWER, Z_PORXO = 24.0, 30.0, 32.3, 20.0
A, B = V(471791.92, 4607321.30), V(471843.06, 4607365.35)            # façana de la carretera, de mar a muntanya
SW1 = V(471732.50, 4607398.85)                                       # final de l'ala de Sant Pere (torre)
SW_IN0, SW_IN1 = V(471807.41, 4607334.64), V(471755.01, 4607403.21)  # paret del pati de l'ala de Sant Pere
NE1 = V(471782.26, 4607445.13)
NE_IN0, NE_IN1 = V(471828.66, 4607352.95), V(471767.27, 4607433.16)
RA, RB, RC, RD = V(471716.80, 4607392.96), V(471699.90, 4607415.39), V(471765.17, 4607467.24), V(471782.26, 4607445.13)
TOWER = [V(471728.12, 4607395.29), V(471732.50, 4607398.85), V(471729.37, 4607402.96), V(471725.01, 4607399.49)]
PORXO = [V(471731.49, 4607390.75), V(471736.02, 4607394.21), V(471732.50, 4607398.85), V(471728.12, 4607395.29)]
STACK = V(471743.0, 4607463.5)

# ------------------------------------------------------------------ materials
STONE = (214, 200, 172); STONE_D = (196, 180, 150); GRAN = (176, 175, 170)
WHITE = (240, 236, 226); TILE = (196, 122, 84); IRON = (44, 46, 52); BLUE = (40, 172, 214)
rnd = np.random.default_rng(11)


def noise_img(w, h, base, amp, blotch=5):
    a = np.ones((h, w, 3)) * np.array(base, float) + rnd.normal(0, amp, (h, w, 1))
    big = np.asarray(Image.fromarray(rnd.normal(0, blotch, (8, 8)).astype(np.float32), "F").resize((w, h), Image.BICUBIC, box=(1, 1, 7, 7)))
    return Image.fromarray(np.clip(a + big[..., None], 0, 255).astype(np.uint8))


def tex_ashlar():      # 4 × 4 m: plaques de pedra de 1,33 × 0,67 m
    im = noise_img(512, 512, STONE, 3); d = ImageDraw.Draw(im, "RGBA")
    for r in range(6):
        y0, y1 = r * 512 / 6, (r + 1) * 512 / 6
        for k in range(-1, 3):
            x0 = (k + .5 * (r % 2)) * 512 / 3
            v = int(rnd.integers(-9, 9)); c = (255, 250, 240, abs(v) * 3) if v > 0 else (110, 84, 50, -v * 3)
            for off in (0, 512) if k == -1 else (0,): d.rectangle([x0 + off, y0, x0 + off + 512 / 3, y1], fill=c)
            d.line([x0, y0, x0, y1], fill=(120, 100, 70, 90), width=2)
        d.line([0, y0, 512, y0], fill=(120, 100, 70, 110), width=2)
    return im


def tex_granite():     # 4 × 4 m: carreus de granit de cara rústega
    im = noise_img(512, 512, GRAN, 8); d = ImageDraw.Draw(im, "RGBA"); H = [0, 90, 170, 262, 340, 428, 512]
    for r in range(6):
        x = 0; cuts = [0]
        while cuts[-1] < 430: cuts.append(cuts[-1] + int(rnd.integers(80, 170)))
        cuts[-1] = 512
        for x0, x1 in zip(cuts, cuts[1:]):
            v = int(rnd.integers(-26, 26))
            d.rectangle([x0, H[r], x1, H[r + 1]], fill=(255, 255, 250, v * 3) if v > 0 else (60, 56, 50, -v * 3))
            for _ in range(5):
                a, b = rnd.integers(x0, x1), rnd.integers(H[r], H[r + 1])
                d.ellipse([a - 14, b - 8, a + 14, b + 8], fill=(255, 255, 255, 22) if rnd.random() < .5 else (50, 48, 44, 26))
            d.line([x0, H[r], x0, H[r + 1]], fill=(84, 80, 74, 170), width=3)
        d.line([0, H[r], 512, H[r]], fill=(84, 80, 74, 170), width=3)
    return im


def tex_tile():        # 3 × 3 m de teula àrab: canals de dalt a baix i solapaments
    im = noise_img(256, 256, TILE, 5); d = ImageDraw.Draw(im, "RGBA")
    for k in range(12):
        x = k * 256 / 12
        d.rectangle([x, 0, x + 6, 256], fill=(92, 44, 26, 105)); d.rectangle([x + 11, 0, x + 16, 256], fill=(255, 214, 176, 50))
        for r in range(7):
            v = int(rnd.integers(-16, 16)); y = r * 256 / 7
            d.rectangle([x + 6, y, x + 21, y + 256 / 7], fill=(255, 220, 180, v * 3) if v > 0 else (90, 40, 20, -v * 3))
    for r in range(7): d.line([0, r * 256 / 7, 256, r * 256 / 7], fill=(92, 44, 26, 80), width=2)
    return im


def tex_glass(cols, rows, frame, w=128, h=256, blind=0.0):   # finestra: vidre amb reflex del cel i fusteria
    im = Image.new("RGB", (w, h)); a = np.zeros((h, w, 3))
    t = np.linspace(0, 1, h)[:, None, None]
    a[:] = np.array((92, 108, 124)) * (1 - t) + np.array((40, 47, 56)) * t
    im = Image.fromarray(a.astype(np.uint8)); d = ImageDraw.Draw(im, "RGBA")
    d.polygon([(0, h * .55), (w, h * .2), (w, h * .38), (0, h * .73)], fill=(255, 255, 255, 20))
    if blind: d.rectangle([0, 0, w, h * blind], fill=(206, 200, 186, 235))
    for i in range(cols + 1): d.line([i * w / cols, 0, i * w / cols, h], fill=frame, width=12 if i in (0, cols) else 5)
    for j in range(rows + 1): d.line([0, j * h / rows, w, j * h / rows], fill=frame, width=12 if j in (0, rows) else 5)
    return im


def tex_shutter():     # porticons vermells darrere la reixa del semisoterrani
    im = Image.new("RGB", (128, 128), (150, 46, 38)); d = ImageDraw.Draw(im)
    for x in range(0, 128, 16): d.line([x, 0, x, 128], fill=(108, 30, 26), width=3)
    for x in range(8, 128, 16): d.line([x, 0, x, 128], fill=(38, 34, 34), width=3)
    for y in (4, 64, 124): d.line([0, y, 128, y], fill=(38, 34, 34), width=4)
    return im


def tex_sign():
    im = noise_img(1024, 96, STONE, 2, 2); d = ImageDraw.Draw(im)
    f = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 62) if os.path.exists("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf") else ImageFont.load_default(62)
    txt = "LLOBET - GURI S.A."; gap = 15
    x = (1024 - sum(d.textlength(c, f) + gap for c in txt) + gap) / 2
    for c in txt:
        d.text((x + 3, 51), c, font=f, fill=(170, 152, 122), anchor="lm"); d.text((x, 48), c, font=f, fill=(62, 54, 46), anchor="lm")
        x += d.textlength(c, f) + gap
    return im


def tex_label():
    im = Image.new("RGB", (512, 256), WHITE); d = ImageDraw.Draw(im)
    f = lambda s: ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", s) if os.path.exists("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf") else ImageFont.load_default(s)
    d.text((40, 70), "LA", font=f(84), fill=(34, 34, 38), anchor="lm"); d.text((40, 170), "FÀBRICA", font=f(84), fill=(34, 34, 38), anchor="lm")
    return im


def museu_font(size, bold=True):
    p = "/usr/share/fonts/opentype/inter/Inter-%s.otf" % ("Bold" if bold else "Light")                 # Inter (llicència OFL)
    if not os.path.exists(p): p = "/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf" % ("-Bold" if bold else "")
    return ImageFont.truetype(p, size) if os.path.exists(p) else ImageFont.load_default(size)


def tex_museu():       # plafó de 6 × 3,75 m, amb la composició del real; lletra semblant, no la mateixa
    im = Image.new("RGB", (1024, 640), (240, 112, 32)); d = ImageDraw.Draw(im); W = (255, 252, 246); x = 318; f = museu_font
    d.text((x, 226), "MUSEU", font=f(112), fill=W, anchor="ls"); d.text((x + d.textlength("MUSEU ", f(112)), 226), "del", font=f(104, False), fill=W, anchor="ls")
    d.text((x, 348), "TURISME", font=f(134), fill=W, anchor="ls"); d.rectangle([x - 46, 253, x + 8, 270], fill=W)
    d.text((x, 458), "CALELLA", font=f(112), fill=W, anchor="ls"); d.text((x, 526), "Costa Barcelona", font=f(60, False), fill=W, anchor="ls")
    return im


def tex_benvinguts():  # paret blanca de l'entrada: salutació i columnes de text menut taronja (il·legible a posta)
    im = Image.new("RGB", (1024, 448), (240, 238, 232)); d = ImageDraw.Draw(im); r = np.random.default_rng(6)
    for i, t in enumerate(("BENVINGUTS", "BIENVENIDOS", "WELCOME")): d.text((150, 92 + i * 62), t, font=museu_font(44), fill=(34, 34, 36), anchor="ls")
    for x in (560, 700):
        for k in range(17): d.rectangle([x, 60 + k * 18, x + int(r.integers(50, 104)), 67 + k * 18], fill=(236, 138, 92))
    return im


def tex_museu_porta(): # porta de vidre fosc amb adhesius
    im = Image.new("RGB", (512, 512), (24, 26, 30)); d = ImageDraw.Draw(im)
    d.polygon([(0, 330), (512, 190), (512, 250), (0, 400)], fill=(44, 48, 54)); d.rectangle([60, 14, 452, 30], fill=(120, 124, 124))
    for x in (4, 170, 340, 508): d.line([x, 0, x, 512], fill=(10, 10, 12), width=8)
    for y, c in ((150, (236, 226, 120)), (190, (220, 224, 226)), (232, (206, 90, 70)), (274, (226, 226, 222))): d.rectangle([40, y, 72, y + 30], fill=c)
    d.rectangle([330, 236, 346, 330], fill=(150, 154, 156)); return im


def tex_vorera():      # panot gris de la vorera
    im = noise_img(256, 256, (166, 164, 160), 5); d = ImageDraw.Draw(im)
    for k in range(0, 257, 32): d.line([k, 0, k, 256], fill=(140, 138, 134), width=1); d.line([0, k, 256, k], fill=(140, 138, 134), width=1)
    return im


# Entrada de l'escola El Far (Street View, febrer de 2025; només com a referència). u sobre la façana de Sant Pere, d cap al carrer.
# Han de coincidir amb SCHOOL a src/world/MurielCasalsSquare.ts, que hi fa caminar el jugador.
ESC_U0, ESC_U1, ESC_WALL_D, ESC_LAND_D, ESC_TREAD, ESC_STEPS = 21.4, 25.9, 6.03, 1.97, .30, 6
ESC_WALL_Z = (10.05, 14.27)


def tex_escola():
    """Mur blau de l'entrada: emblema rodó amb far, vela i ones, i el nom. Dibuix propi per codi, a partir de les mides del real."""
    S = 220; z0, z1 = ESC_WALL_Z; W, H = round(ESC_WALL_D * S), round((z1 - z0) * S); BG, FG = (42, 122, 198), (232, 230, 222)
    im = Image.new("RGB", (W, H), BG); d = ImageDraw.Draw(im)
    P = lambda dd, z: ((ESC_WALL_D - dd) * S, (z1 - z) * S)               # el carrer queda a l'esquerra
    cx, cy = P(4.87, 13.02); r = .98 * S
    disc = Image.new("L", (W, H), 0); ImageDraw.Draw(disc).ellipse([cx - r, cy - r, cx + r, cy + r], fill=255)
    art = Image.new("RGB", (W, H), BG); a = ImageDraw.Draw(art); q = lambda x, y: (cx + x * r, cy + y * r)
    lamp = (.28, -.52)
    for far, near in (((-1.1, -.78), (-1.1, -.22)), ((.95, -1.0), (1.1, -.35))): a.polygon([q(*lamp), q(*far), q(*near)], fill=FG)
    a.polygon([q(.08, -.62), q(.48, -.62), q(.52, .5), q(.04, .5)], fill=BG)                                        # marge blau al voltant de la torre
    a.polygon([q(.17, -.36), q(.39, -.36), q(.45, .5), q(.11, .5)], fill=FG)
    for k in range(5): a.rectangle([*q(.24, -.24 + k * .145), *q(.5, -.17 + k * .145)], fill=BG)
    a.rectangle([*q(.13, -.42), *q(.43, -.36)], fill=FG); a.rectangle([*q(.2, -.6), *q(.36, -.44)], fill=FG); a.polygon([q(.17, -.6), q(.28, -.74), q(.39, -.6)], fill=FG)
    a.polygon([q(-.36, -.34), q(-.36, .26), q(-.12, .26)], fill=FG); a.polygon([q(-.54, .32), q(-.04, .32), q(-.14, .46), q(-.44, .46)], fill=FG)
    for x, y, rr in ((-.72, .95, .62), (.78, .95, .62), (.04, 1.08, .62)):                                              # ones concèntriques
        for k in range(5):
            t = rr - k * .125; a.ellipse([*q(x - t, y - t), *q(x + t, y + t)], fill=FG if k % 2 == 0 else BG)
        a.arc([*q(x - rr - .03, y - rr - .03), *q(x + rr + .03, y + rr + .03)], 0, 360, fill=BG, width=round(.03 * r))
    im.paste(art, (0, 0), disc); d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=FG, width=round(.045 * S))
    f = ImageFont.truetype(os.path.join(HERE, "fonts/CaveatBrush-Regular.ttf"), round(.62 * S)); x, y = P(4.87, 11.66)
    ink = Image.new("L", (W, H), 0); ImageDraw.Draw(ink).text((W // 2, H // 2), "Escola El Far", font=f, fill=255, anchor="mm")
    ink = ink.crop(ink.getbbox()).resize((round(2.05 * S), round(.46 * S)), Image.LANCZOS); im.paste(FG, (round(x - ink.width / 2), round(y - ink.height / 2)), ink)   # lletra alta i estreta
    d.text(P(4.87, 11.27), "C A L E L L A", font=ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", round(.13 * S)), fill=FG, anchor="mm")
    return im.resize((1024, round(1024 * H / W)), Image.LANCZOS)


def tex_court():       # pista pintada del pati: bandes blaves, cercles rosa i taronja i línies blanques (disseny propi)
    im = noise_img(256, 384, (196, 194, 188), 3); d = ImageDraw.Draw(im); BL, PK, OR = (92, 166, 206), (206, 130, 180), (238, 142, 84)
    for y in (70, 190, 290): d.polygon([(0, y + 40), (256, y), (256, y + 44), (0, y + 84)], fill=BL)
    d.pieslice([48, -80, 208, 80], 0, 180, fill=PK); d.pieslice([48, 304, 208, 464], 180, 360, fill=PK); d.ellipse([88, 152, 168, 232], fill=PK)
    for x, y in ((40, 110), (216, 96), (44, 290), (206, 300)): d.ellipse([x - 26, y - 26, x + 26, y + 26], fill=OR)
    d.rectangle([8, 8, 247, 375], outline=(246, 246, 242), width=3); d.line([8, 192, 247, 192], fill=(246, 246, 242), width=3); d.ellipse([88, 152, 168, 232], outline=(246, 246, 242), width=3)
    return im


# nom → (imatge o color, metres per repetició de la textura; None = UV 0..1 per peça)
MATS = {
    "facana_pedra": (tex_ashlar(), 4.0), "facana_granit": (tex_granite(), 4.0),
    "facana_motllura": ((222, 209, 182), 0), "facana_plafo": (STONE_D, 0),
    "mur_blanc": (WHITE, 0), "mur_relleu": ((250, 247, 239), 0), "mur_plafo": ((226, 221, 209), 0), "formigo": ((186, 182, 172), 0),
    "teulada": (tex_tile(), 3.0), "terrat": ((178, 116, 88), 0),
    "vidre": (tex_glass(2, 3, (34, 36, 42)), None), "vidre_mig": (tex_glass(2, 3, (34, 36, 42), blind=.42), None),
    "vidre_ferro": (tex_glass(4, 5, (212, 208, 196)), None),
    "porticons": (tex_shutter(), None), "retol": (tex_sign(), None), "retol_seu": (tex_label(), None), "retol_museu": (tex_museu(), None), "benvinguts": (tex_benvinguts(), None), "museu_porta": (tex_museu_porta(), None), "vorera": (tex_vorera(), 1.6), "groc": ((226, 176, 44), 0), "malla_verda": ((92, 172, 104), 0), "formigo_encofrat": (noise_img(256, 256, (178, 172, 160), 5, 9), 3.0),
    "ombra": ((58, 54, 50), 0), "forja": (IRON, 0), "blau": (BLUE, 0), "cornisa_fosca": ((38, 38, 42), 0),
    "tanca_blanca": ((232, 232, 228), 0), "pista": (tex_court(), None), "sorra": ((206, 190, 152), 0), "taronja": ((238, 116, 34), 0), "mao": ((168, 100, 74), 0), "graons": ((192, 188, 178), 0),
    "escola": (tex_escola(), None), "escola_blau": ((42, 122, 198), 0), "acer": ((176, 180, 184), 0),
}
buf = {k: ([], [], []) for k in MATS}   # vèrtexs (e, n, z), triangles, uv


def emit(mat, P3, tris, uv=None):
    vs, fs, us = buf[mat]; k = len(vs)
    vs.extend(map(tuple, P3)); fs.extend((a + k, b + k, c + k) for a, b, c in tris)
    us.extend(map(tuple, uv if uv is not None else [(0, 0)] * len(P3)))


def quad(mat, a, b, c, d, uv=None):
    """Quadrilàter antihorari vist des de fora."""
    r = MATS[mat][1]
    if uv is None and r:
        t = unit(np.subtract(b, a)); s = unit(np.cross(np.cross(t, np.subtract(d, a)), t))
        uv = [(np.dot(np.subtract(p, a), t) / r, np.dot(np.subtract(p, a), s) / r) for p in (a, b, c, d)]
    elif uv is None: uv = [(0, 0), (1, 0), (1, 1), (0, 1)]
    emit(mat, (a, b, c, d), ((0, 1, 2), (0, 2, 3)), uv)


class Wall:
    """Pla de façana de P a Q (el carrer queda a la dreta): u d'esquerra a dreta, z alçada, d cap enfora."""

    def __init__(self, P, Q):
        self.P, self.L = np.asarray(P, float), float(np.linalg.norm(np.subtract(Q, P)))
        self.t = unit(np.subtract(Q, P)); self.n = right(self.t)

    def p(self, u, z, d=0.0):
        q = self.P + self.t * u + self.n * d
        return (q[0], q[1], z)

    def face(self, outline, mat, holes=(), d=0.0, uv01=False):
        poly = orient(outline if isinstance(outline, Polygon) else Polygon(outline))
        for h in holes: poly = poly.difference(h)
        for g in getattr(poly, "geoms", [poly]):
            if g.area < 1e-4: continue
            g = orient(g); rings = [np.array(r.coords)[:-1] for r in (g.exterior, *g.interiors)]
            pts = np.vstack(rings); ends = np.cumsum([len(r) for r in rings]).astype(np.uint32)
            tri = mapbox_earcut.triangulate_float64(pts, ends).reshape(-1, 3)
            tri = [t if cross2(pts[t[1]] - pts[t[0]], pts[t[2]] - pts[t[0]]) > 0 else t[::-1] for t in tri]
            r = MATS[mat][1]; x0, y0, x1, y1 = poly.bounds
            uv = [((u - x0) / (x1 - x0), (z - y0) / (y1 - y0)) if (uv01 or r is None) else ((u / r, z / r) if r else (0, 0)) for u, z in pts]
            emit(mat, [self.p(u, z, d) for u, z in pts], tri, uv)

    def wall(self, outline, mat, openings=(), reveal=None, d=0.0):
        """Paret amb obertures de veritat: [(polígon, fondària, material del fons)], amb els brancals."""
        self.face(outline, mat, [o[0] for o in openings], d=d)
        for poly, depth, fill in openings:
            if fill: self.face(poly, fill, d=-depth)
            ring = np.array(orient(poly).exterior.coords)
            for a, b in zip(ring[:-1], ring[1:]):
                quad(reveal or mat, self.p(*a), self.p(*b), self.p(*b, -depth), self.p(*a, -depth))

    def bar(self, u0, u1, z0, z1, d1, mat, d0=0.0, ends=True, bottom=True):
        """Motllura o pilastra: prisma adossat, sense la cara de darrere."""
        p = self.p
        quad(mat, p(u0, z0, d1), p(u1, z0, d1), p(u1, z1, d1), p(u0, z1, d1))
        quad(mat, p(u0, z1, d1), p(u1, z1, d1), p(u1, z1, d0), p(u0, z1, d0))
        if bottom: quad(mat, p(u0, z0, d0), p(u1, z0, d0), p(u1, z0, d1), p(u0, z0, d1))
        if ends:
            quad(mat, p(u0, z0, d0), p(u0, z0, d1), p(u0, z1, d1), p(u0, z1, d0))
            quad(mat, p(u1, z0, d1), p(u1, z0, d0), p(u1, z1, d0), p(u1, z1, d1))

    def frame(self, u0, u1, z0, z1, mat, w=.09, d=.06):
        self.bar(u0, u1, z0, z0 + w, d, mat); self.bar(u0, u1, z1 - w, z1, d, mat)
        self.bar(u0, u0 + w, z0 + w, z1 - w, d, mat); self.bar(u1 - w, u1, z0 + w, z1 - w, d, mat)


R = lambda u0, u1, z0, z1: sbox(u0, z0, u1, z1)


def seg_arch(u0, u1, z0, z1, rise, n=8):
    """Finestra d'arc escarser: z1 = clau de l'arc."""
    c, h = (u0 + u1) / 2, (u1 - u0) / 2
    return Polygon([(u0, z0), (u1, z0)] + [(c + h * s, z1 - rise * s * s) for s in np.linspace(1, -1, n + 1)])


def beam(a, b, w, h, mat):
    """Biga recta entre dos punts 3D (a, b = centre)."""
    a, b = np.array(a, float), np.array(b, float); t = unit(b - a)
    s = unit(np.cross(t, (0, 0, 1))) if abs(t[2]) < .99 else V(1, 0, 0)
    k = np.cross(s, t); s, k = s * w / 2, k * h / 2
    for p, q in ((s, k), (k, -s), (-s, -k), (-k, s)):
        quad(mat, a + p - q, b + p - q, b + p + q, a + p + q) if np.dot(np.cross(b - a, q), p) > 0 else quad(mat, a + p + q, b + p + q, b + p - q, a + p - q)


def prism(ring, z0, z1, mat, top=None, bottom=False):
    ring = [np.asarray(p, float) for p in orient(Polygon(ring)).exterior.coords][:-1]
    for a, b in zip(ring, ring[1:] + ring[:1]): quad(mat, (*a, z0), (*b, z0), (*b, z1), (*a, z1))
    flat(ring, z1, top or mat)
    if bottom: flat(ring, z0, mat, up=False)


def flat(ring, z, mat, up=True):
    pts = np.array(orient(Polygon(ring)).exterior.coords)[:-1]
    tri = mapbox_earcut.triangulate_float64(pts, np.array([len(pts)], np.uint32)).reshape(-1, 3)
    tri = [t if (cross2(pts[t[1]] - pts[t[0]], pts[t[2]] - pts[t[0]]) > 0) == up else t[::-1] for t in tri]
    r = MATS[mat][1] or 1; emit(mat, [(x, y, z) for x, y in pts], tri, [(x / r, y / r) for x, y in pts])


def gable(P0, P1, Q0, Q1, eave, ridge, ov=.35, mat="teulada", ends=None, under=True):
    """Teulada a dues aigües: P0→P1 un ràfec, Q0→Q1 l'altre (mateix sentit). `ends` = material dels timpans."""
    P0, P1, Q0, Q1 = (np.asarray(p, float) for p in (P0, P1, Q0, Q1))
    m0, m1 = (P0 + Q0) / 2, (P1 + Q1) / 2
    for a, b, o0, o1 in ((P0, P1, m0, m1), (Q1, Q0, m1, m0)):
        s = unit(a - o0); half = np.linalg.norm(a - o0); ze = eave - ov * (ridge - eave) / half
        a, b = a + s * ov, b + unit(b - o1) * ov
        up = np.cross(np.append(b - a, 0), (*(o0 - a), ridge - ze))[2] > 0
        L, S = np.linalg.norm(b - a), math.hypot(half + ov, ridge - ze); r = MATS[mat][1]
        c = [(*a, ze), (*b, ze), (*o1, ridge), (*o0, ridge)]; uv = [(0, 0), (L / r, 0), (L / r, S / r), (0, S / r)]
        if not up: c, uv = c[::-1], uv[::-1]
        emit(mat, c, ((0, 1, 2), (0, 2, 3)), uv)
        if under:   # tester inferior del ràfec
            k = .16; emit("facana_motllura", [(*a, ze - k), (*b, ze - k), (*b, ze), (*a, ze)], ((0, 1, 2), (0, 2, 3)) if up else ((0, 2, 1), (0, 3, 2)))
    if ends:
        for a, m, b in ((P0, m0, Q0), (Q1, m1, P1)):
            tri = [(*a, eave), (*b, eave), (*m, ridge)]; n = np.cross(np.subtract(tri[1], tri[0]), np.subtract(tri[2], tri[0]))
            if np.dot(n[:2], (P0 - P1) if a is P0 else (P1 - P0)) < 0: tri = tri[::-1]
            emit(ends, tri, ((0, 1, 2),))


# ------------------------------------------------------------------ façana de la carretera
BW, BE = 20.2, 19.2                                # amplada dels blocs amb frontó
PIL, TRI, SIN = .75, 3.7, 1.7                      # pilastra, finestra triple i finestra simple


def lights(u0, u1, n, m=.3):
    w = (u1 - u0 - m * (n - 1)) / n
    return [(u0 + i * (w + m), u0 + i * (w + m) + w) for i in range(n)]


def pilaster(w, u0, u1, z0, z1, d=.22):
    w.bar(u0, u1, z0, z1, d, "facana_pedra", bottom=False)
    w.bar(u0 - .07, u1 + .07, z0, z0 + .38, d + .09, "facana_motllura", bottom=False)      # base
    w.bar(u0 - .05, u1 + .05, z1 - .2, z1, d + .1, "facana_motllura")                       # capitell
    for k in range(3):                                                                   # estries sota el capitell
        c = u0 + (u1 - u0) * (k + 1) / 4; w.bar(c - .06, c + .06, z1 - .82, z1 - .28, d + .06, "facana_motllura")


def entablature(w, u0, u1, z=Z_EAVE, step=.95, ends=True):
    w.bar(u0, u1, z - 1.0, z - .72, .27, "facana_motllura", ends=ends)
    w.bar(u0, u1, z - .32, z, .78, "facana_motllura", ends=ends)
    n = max(1, round((u1 - u0) / step))
    for i in range(n):                                                                    # mènsules de la cornisa dentada
        c = u0 + (i + .5) * (u1 - u0) / n; w.bar(c - .15, c + .15, z - .56, z - .32, .62, "facana_motllura")


LOW, UP = (11.55, 15.6), (17.25, 20.7)


def front_bays(w, u0, width, base):
    """Bloc de cinc crugies (triple, simple, triple, simple, triple). Torna les obertures i dibuixa el relleu."""
    pier = (width - 3 * TRI - 2 * SIN - 4 * PIL) / 2; op = []; u = u0 + pier
    pilaster(w, u0 + .12, u0 + pier, Z_PB, 21.0); pilaster(w, u0 + width - pier, u0 + width - .12, Z_PB, 21.0)
    for k, bw in enumerate((TRI, SIN, TRI, SIN, TRI)):
        for a, b in lights(u, u + bw, 3 if bw == TRI else 1):
            op += [(R(a, b, *LOW), .5, "vidre_mig" if (k + round(a)) % 3 == 0 else "vidre"), (R(a, b, *UP), .5, "vidre")]
            if base and bw == TRI:                                       # semisoterrani, on el carrer ho deixa
                g = ground(w.p((a + b) / 2, 0, 1)[:2]); z0 = max(9.05, g + .35)
                if z0 < 9.75: op.append((R(a, b, z0, 10.45), .3, "porticons"))
        w.frame(u + .12, u + bw - .12, 15.95, 16.95, "facana_motllura")
        w.bar(u - .02, u + bw + .02, UP[0] - .18, UP[0], .16, "facana_motllura")
        if k < 4: pilaster(w, u + bw, u + bw + PIL, Z_PB, 21.0)
        u += bw + PIL
    return op


def pediment(w, u0, width):
    c, h, z0 = u0 + width / 2, width / 2, Z_EAVE; rise = Z_RIDGE - Z_EAVE; k = rise / h
    aw = 3.9; arch = [seg_arch(c - aw / 2 + a, c - aw / 2 + b, 22.75, 25.2, 0) for a, b in lights(0, aw, 3, .28)]
    curve = lambda poly: poly.intersection(seg_arch(c - aw / 2, c + aw / 2, 22.75, 25.25, 1.05, 14))
    op = [(curve(p), .45, "vidre") for p in arch]
    for s in (-1, 1): op += [(R(min(q), max(q), 22.9, 24.0), .4, "vidre") for q in ([c + s * 2.95, c + s * 3.5], [c + s * 3.75, c + s * 4.3])]
    w.wall([(u0, z0), (u0 + width, z0), (c, z0 + rise)], "facana_pedra", op)
    # guardapols de l'arc, amb dos pilarets
    pts = [(c + (aw / 2 + .12) * s, 25.45 - 1.05 * s * s) for s in np.linspace(-1, 1, 13)]
    for (a, za), (b, zb) in zip(pts, pts[1:]): slanted(w, a, za, b, zb, .3, .26)
    for s in (-1, 1):
        x = c + s * (aw / 2 + .32); w.bar(x - .2, x + .2, z0 + .05, 24.75, .3, "facana_pedra"); w.bar(x - .27, x + .27, 24.75, 24.98, .38, "facana_motllura")
    for s in (-1, 1):                                                    # cornises inclinades amb dentellons
        e = c + s * (h + .55), z0 + .32 - .55 * k; t = c, z0 + rise + .32
        a, b = (e, t) if s < 0 else (t, e)
        slanted(w, *a, *b, .34, .8)
        n = 13
        for i in range(1, n):
            f = i / n; x = c + s * h * (1 - f); z = z0 + rise * f
            w.bar(x - .14, x + .14, z - .42, z - .06, .55, "facana_motllura")


def slanted(w, u0, z0, u1, z1, thick, d, mat="facana_motllura"):
    """Motllura inclinada: (u, z) marca el cantell superior."""
    p = w.p
    quad(mat, p(u0, z0 - thick, d), p(u1, z1 - thick, d), p(u1, z1, d), p(u0, z0, d))
    quad(mat, p(u0, z0, d), p(u1, z1, d), p(u1, z1, -.1), p(u0, z0, -.1))
    quad(mat, p(u0, z0 - thick, 0), p(u1, z1 - thick, 0), p(u1, z1 - thick, d), p(u0, z0 - thick, d))


def front():
    w = Wall(A, B); L = w.L; u1, u2 = BW, L - BE
    low = min(ground(w.p(u, 0, d)[:2]) for u in (0, 10, 20, 34, 48, 60, L) for d in (0, 1)) - .6
    for u0, width, sw in ((0.0, BW, True), (u2, BE, False)):
        op = front_bays(w, u0, width, sw)
        base = [o for o in op if o[2] == "porticons"]; rest = [o for o in op if o[2] != "porticons"]
        w.wall(R(u0, u0 + width, Z_PB, Z_EAVE), "facana_pedra", rest)
        g = Wall(w.p(u0, 0, .32)[:2], w.p(u0 + width, 0, .32)[:2])       # sòcol de granit, una mica més sortit
        g.wall(R(0, width, low, Z_PB), "facana_granit", [(translate(o[0], -u0), .3, o[2]) for o in base])
        w.bar(u0 - .1, u0 + width + .1, Z_PB - .22, Z_PB + .06, .42, "facana_motllura")
        for uu, first in ((u0, True), (u0 + width, False)):              # gruix del sòcol
            a, b, c, d = w.p(uu, low, 0), w.p(uu, low, .32), w.p(uu, Z_PB, .32), w.p(uu, Z_PB, 0)
            quad("facana_granit", *((a, b, c, d) if first else (b, a, d, c)))
        pediment(w, u0, width)
    entablature(w, -.55, L + .3)
    # cos del rètol: cinc crugies de quatre llums sobre el porxo de columnes
    n = 5; bay = (u2 - u1) / n; op = []
    for i in range(n):
        a = u1 + i * bay
        for p, q in lights(a + PIL / 2, a + bay - PIL / 2, 4, .32): op.append((R(p, q, 17.3, 20.7), .5, "vidre"))
        if i: pilaster(w, a - PIL / 2, a + PIL / 2, 17.1, 21.0, .16)
    w.wall(R(u1, u2, 15.3, Z_EAVE), "facana_pedra", op)
    w.bar(u1, u2, 15.3, 15.5, .3, "facana_motllura", ends=False); w.bar(u1, u2, 16.95, 17.15, .24, "facana_motllura", ends=False)
    m = (u1 + u2) / 2; w.face(R(m - 7.6, m + 7.6, 15.55, 16.9), "retol", d=.04)
    # porxo: terra que segueix el carrer, sostre, fons amb les portes i quatre columnes hexagonals
    D = 9.0; fl = lambda u: max(ground(w.p(u, 0, 1.2)[:2]) + .12, 8.9)
    k = 6; us = np.linspace(u1, u2, k)
    for a, b in zip(us, us[1:]): quad("graons", w.p(a, fl(a), .3), w.p(b, fl(b), .3), w.p(b, fl(b), -D), w.p(a, fl(a), -D))
    quad("mur_plafo", w.p(u1, 15.3, 0), w.p(u1, 15.3, -D), w.p(u2, 15.3, -D), w.p(u2, 15.3, 0))
    back = Wall(w.p(u1, 0, -D)[:2], w.p(u2, 0, -D)[:2]); Lb = back.L
    back.wall(R(0, Lb, low, 15.3), "mur_blanc", [(R(i * bay + .7, (i + 1) * bay - .7, fl(u1 + (i + .5) * bay) + .1, 14.4), .35, "vidre_ferro") for i in range(n)])
    quad("mur_blanc", w.p(u1, low, 0), w.p(u1, low, -D), w.p(u1, 15.3, -D), w.p(u1, 15.3, 0))
    quad("mur_blanc", w.p(u2, low, -D), w.p(u2, low, 0), w.p(u2, 15.3, 0), w.p(u2, 15.3, -D))
    for i in range(1, n):
        u = u1 + i * bay; c = V(*w.p(u, 0, -.1)[:2]); z = fl(u)
        hexa = lambda r: [c + r * V(math.cos(math.pi / 3 * j), math.sin(math.pi / 3 * j)) for j in range(6)]
        prism(hexa(.56), z - .8, z + .45, "facana_granit"); prism(hexa(.36), z + .45, 14.9, "facana_granit")
        prism(hexa(.46), 14.72, 14.9, "facana_motllura"); prism(hexa(.56), 14.9, 15.32, "facana_motllura")
    for i in range(n):                                                   # murets de granit i reixes de forja
        a, b = u1 + i * bay + (.4 if i else 0), u1 + (i + 1) * bay - (.4 if i < n - 1 else 0); z = min(fl(a), fl(b))
        gate = i == 0; z1 = z + (.15 if gate else .75)
        if not gate: w.bar(a, b, z - 1.2, z1, .1, "facana_granit", d0=-.3)
        for zz in (z1 + .15, z + 2.35): beam(w.p(a, zz, -.1), w.p(b, zz, -.1), .06, .06, "forja")
        for u in np.arange(a + .1, b, .3): beam(w.p(u, z1, -.1), w.p(u, z + (2.75 if gate else 2.55), -.1), .035, .035, "forja")
    # cobertes: els blocs es fan amb les naus; aquí el cos central, encaixat a banda i banda
    q = lambda u, d: w.p(u, 0, d)[:2]
    gable(q(u1 - 6.3, 0), q(u2 + 6.3, 0), q(u1 - 6.3, -13.6), q(u2 + 6.3, -13.6), Z_EAVE, 25.0, ov=.7)
    # cos del darrere, cap al pati (dues plantes, coberta gairebé plana)
    r = [q(u1, -13.6), q(u1 + 1.5, -21.5), q(u2 - 6.5, -21.5), q(u2 - 6.5, -17.5), q(u2, -17.5), q(u2, -13.6)]
    ring = [V(*p) for p in r]
    for a, b in zip(ring[::-1], ring[::-1][1:]): stucco(a, b, 21.9, [LOW, UP])
    flat(ring, 21.9, "terrat")
    return w


def translate(poly, du):
    from shapely.affinity import translate as tr
    return tr(poly, du, 0)


# ------------------------------------------------------------------ parets arrebossades
def stucco(P, Q, top, rows, pitch=5.95, z0=None, cornice=True, skip=None, glass="vidre", low=None, doors=None):
    """Paret blanca amb grups de tres finestres rectangulars (façanes de Sant Pere i del pati).
    `doors`: {grup: alçada del llindar}, on les finestres baixes són passos oberts fins a terra."""
    w = Wall(P, Q); g = min(ground(w.p(u, 0, 1)[:2]) for u in np.linspace(0, w.L, 6))
    z0 = (g - .6) if z0 is None else z0; n = max(1, round(w.L / pitch)); s = w.L / n; op = []
    if w.L < 2: rows = []
    for i in range(n):
        half = min(2.05, s / 2 - .55)
        for za, zb in rows:
            for a, b in lights((i + .5) * s - half, (i + .5) * s + half, 3, .42):
                if doors and i in doors and za == rows[0][0]: op.append((R(a, b, doors[i], zb), 2.4, "ombra")); continue
                op.append((R(a, b, za, zb), .38, glass if (i * 7 + round(a * 3) + round(za)) % 5 else "vidre_mig"))
        if i and w.L > 8: w.bar(i * s - .42, i * s + .42, z0, top - .75, .12, "mur_relleu", bottom=False)
    w.wall(R(0, w.L, z0, top), "mur_blanc", op)
    if cornice and w.L > 3:
        w.bar(0, w.L, top - .75, top - .5, .2, "mur_relleu", ends=False); w.bar(0, w.L, top - .28, top, .48, "mur_relleu")
        if len(rows) == 2: w.bar(0, w.L, rows[1][0] - .22, rows[1][0] - .04, .16, "mur_relleu", ends=False)
    return w


def carrilet_side():
    """Costat de la rierada (davant El Carrilet): finestres d'arc escarser amb fusteria de ferro, dues plantes."""
    w = Wall(B, NE1); L = w.L; low = min(ground(w.p(u, 0, 1)[:2]) for u in np.linspace(0, L, 12)) - .6
    pier = 1.25; n = 28; s = (L - pier - .6) / n; op = []
    for i in range(n):
        c = pier + (i + .5) * s; g = ground(w.p(c, 0, 1)[:2])
        op.append((seg_arch(c - .88, c + .88, 17.0, 20.1, .32), .32, "vidre_ferro"))
        zs = max(12.35, g + .9)
        if zs < 14.3: op.append((seg_arch(c - .88, c + .88, zs, 15.4, .32), .32, "vidre_ferro"))
        if i % 3 == 0: u = pier + i * s; w.bar(u - .28, u + .28, low, 21.2, .12, "mur_relleu", bottom=False)
    w.wall(R(0, L, low, Z_EAVE), "mur_blanc", op)
    w.bar(0, L, 16.2, 16.42, .12, "mur_relleu", ends=False); w.bar(1.1, L, 21.2, 21.45, .18, "mur_relleu"); w.bar(1.1, L, 21.72, Z_EAVE, .45, "mur_relleu")
    w.bar(-.32, pier, low, Z_PB, .3, "facana_granit"); pilaster(w, .02, pier - .1, Z_PB, 21.0); entablature(w, -.78, pier, step=.7)


def sant_pere_side():
    """Costat de Sant Pere: cantonada de pedra de tres crugies, nau blanca, terrassa amb pèrgola i entrada del museu."""
    w = Wall(SW1, A); L = w.L; ret = 8.6                                   # u creix cap a la cantonada
    # 17 grups de finestres: el pas real és de 5,35 m (Street View); el cinquè és el pas obert de l'escola El Far
    stucco(SW1, w.p(L - ret, 0)[:2], Z_EAVE, [LOW, UP], pitch=5.24, doors={4: Z_PB + .02})
    s = Wall(w.p(L - ret, 0)[:2], A); low = min(ground(s.p(u, 0, 1)[:2]) for u in (0, 4, ret)) - .6
    pier, win = 1.15, 1.6; gap = (ret - 2 * pier - 3 * win) / 2; op, base = [], []
    pilaster(s, .1, pier, Z_PB, 21.0); pilaster(s, ret - pier, ret - .02, Z_PB, 21.0)
    for i in range(3):
        a = pier + i * (win + gap); b = a + win
        op += [(R(a, b, *LOW), .5, "vidre"), (R(a, b, *UP), .5, "vidre")]
        base.append((R(a + .1, b - .1, max(9.05, ground(s.p(a, 0, 1)[:2]) + .35), 10.45), .3, "porticons"))
        s.frame(a + .08, b - .08, 15.95, 16.95, "facana_motllura")
        if i < 2: pilaster(s, b + .03, b + gap - .03, Z_PB, 21.0)
    s.wall(R(0, ret, Z_PB, Z_EAVE), "facana_pedra", op); entablature(s, 0, ret + .78)
    g = Wall(s.p(0, 0, .32)[:2], s.p(ret + .32, 0, .32)[:2]); g.wall(R(0, g.L, low, Z_PB), "facana_granit", base)
    s.bar(0, ret + .42, Z_PB - .22, Z_PB + .06, .42, "facana_motllura")
    # terrassa: mur de formigó fins al nivell de la planta baixa i pèrgola blanca amb malla (LiDAR: 13,9 m)
    u0, u1, W = ESC_U1, L - ret - .4, TERRACE_W
    lowt = min(ground(w.p(u, 0, W + 1)[:2]) for u in np.linspace(u0, u1, 8)) - .6
    o = Wall(w.p(u0, 0, W)[:2], w.p(u1, 0, W)[:2])
    o.wall(R(0, MUS_R0 - u0, lowt, Z_PB + .25), "formigo"); o.wall(R(MUS_R0 - u0, o.L, MUS_ZB, Z_PB + .25), "formigo_encofrat")
    a, b = w.p(u0, 0)[:2], w.p(u0, 0, W)[:2]; quad("formigo", (*a, lowt), (*b, lowt), (*b, Z_PB + .25), (*a, Z_PB + .25))
    museum_entrance(w, u1, W)
    flat([w.p(u, 0, d)[:2] for u, d in ((u0, 0), (u0, W), (u1, W), (u1, 0))], Z_PB + .02, "formigo")
    np_ = 16; ps = np.linspace(.12, o.L - .5, np_)
    for i, u in enumerate(ps):
        beam(o.p(u, Z_PB + .2, -.12), o.p(u, 13.9, -.12), .14, .14, "tanca_blanca")
        beam(o.p(u, 13.85, -.12), o.p(u, 13.85, -W * .62), .1, .12, "tanca_blanca")
        if i % 2 == 0: beam(o.p(u, Z_PB, -W * .62), o.p(u, 13.85, -W * .62), .12, .12, "tanca_blanca")
    for z in (Z_PB + .35, 12.6, 13.85): beam(o.p(ps[0], z, -.12), o.p(ps[-1], z, -.12), .08, .1, "tanca_blanca")
    beam(o.p(ps[0], 13.85, -W * .62), o.p(ps[-1], 13.85, -W * .62), .1, .12, "tanca_blanca")
    for i in range(np_ - 7, np_ - 1, 2):                                       # diagonals i teles d'ombra verdes, prop del museu
        beam(o.p(ps[i], Z_PB + .4, -.12), o.p(ps[i + 1], 13.8, -.12), .1, .1, "tanca_blanca")
        c = [o.p(ps[i] + .1, 13.7, -.3), o.p(ps[i + 1] + 1.6, 13.75, -.3), o.p(ps[i + 1] + 1.4, 13.2, -W * .6), o.p(ps[i] + .3, 13.3, -W * .6)]
        quad("malla_verda", *c); quad("malla_verda", *c[::-1])
    for u in np.arange(ps[0], ps[-1], .5): beam(o.p(u, Z_PB + .35, -.12), o.p(u, 12.6, -.12), .025, .025, "tanca_blanca")
    # lames de la pèrgola, paral·leles a la façana
    for d in (.9, 1.75, 2.6, 4.4, 5.2): beam(w.p(u0 if d > 5 else ESC_U0 - .1, 13.95, d), w.p(u1 - .4, 13.95, d), .05, .14, "tanca_blanca")
    # el porxo del museu queda obert: s'hi pot entrar fins a la porta
    return [w.p(u, 0, d)[:2] for u, d in ((u0, 0), (u0, W), (MUS_R0, W), (MUS_R0, 4.4), (MUS_R1, 4.4), (MUS_R1, W), (MUS_WALL, W), (MUS_WALL, .62), (u1 + .1, .62), (u1 + .1, 0))]


# Museu del Turisme (Street View, febrer de 2025, i fotos de l'usuari; només com a referència). u sobre la façana de Sant Pere, d cap al carrer.
MUS_R0, MUS_R1, MUS_WALL, MUS_ZB = 82.7, 85.3, 85.58, 10.75     # racó de la porta blanca, paret de benvinguda i sota de la llosa


def museum_entrance(w, u1, W):
    """Porxo obert sota la terrassa: paret de benvinguda, porta de vidre amb marc groc, pilar rodó i plafó taronja al cap de la llosa."""
    P = lambda u, z, d: w.p(u, z, d); low = 7.7; dv, dr = .62, 4.4; g = ground(P((MUS_WALL + u1) / 2, 0, dv)[:2])
    side = lambda u, d0, d1: Wall(P(u, 0, d0)[:2], P(u, 0, d1)[:2])      # d0 > d1: mira cap a la carretera; d0 < d1, cap a la plaça
    a = side(MUS_R0, W, dr); a.face(R(0, a.L, low, MUS_ZB), "formigo_encofrat")
    b = Wall(P(MUS_R0, 0, dr)[:2], P(MUS_R1, 0, dr)[:2]); gr = ground(P(MUS_R0 + 1.4, 0, dr)[:2])
    b.face(R(0, b.L, low, MUS_ZB), "formigo_encofrat"); b.bar(.5, b.L - .06, gr - .2, MUS_ZB - .04, .05, "tanca_blanca"); b.bar(b.L - .42, b.L - .34, gr + .95, gr + 1.2, .11, "ombra")
    b.bar(1.5, 1.52, gr, MUS_ZB - .06, .06, "ombra")
    c = side(MUS_R1, dr, W); c.face(R(0, c.L, low, MUS_ZB), "formigo_encofrat"); w.bar(MUS_R1, MUS_WALL, low, MUS_ZB, W, "formigo_encofrat", d0=W - .02, ends=False)
    m = side(MUS_WALL, W, dv - .3); m.face(R(0, m.L, low, MUS_ZB), "tanca_blanca"); zt = MUS_ZB - .05; m.face(R(.15, 4.9, zt - 2.08, zt), "benvinguts", d=.012)
    m.bar(0, .12, low, MUS_ZB, .015, "formigo_encofrat")
    f = Wall(P(MUS_WALL, 0, dv)[:2], P(u1 + .1, 0, dv)[:2]); L = f.L; v0, v1 = .55, L - .32                       # marc groc i porta de vidre
    f.face(R(0, L, low, MUS_ZB), "groc"); f.bar(v0 - .06, v1 + .06, g - .2, MUS_ZB - .06, .03, "ombra"); f.face(R(v0, v1, g + .02, MUS_ZB - .1), "museu_porta", d=.04)
    q = side(u1 + .1, dv, 0); q.face(R(0, q.L, low, MUS_ZB), "groc")
    flat([P(u, 0, d)[:2] for u, d in ((MUS_R0, 0), (MUS_R0, W), (u1, W), (u1, 0))], MUS_ZB, "formigo_encofrat", up=False)    # sostre
    cx = P(u1 - .13, 0, 1.0)[:2]; r = .085; prism([(cx[0] + r * math.cos(t), cx[1] + r * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 13)[:-1]], low, MUS_ZB, "tanca_blanca")
    e = side(u1, W, 0); top = 14.5                                          # plafó: xapa fina amb el cantell d'acer
    e.bar(-.03, W - .1, MUS_ZB - .03, top, .16, "acer", d0=-.05); e.face(R(0, W - .13, MUS_ZB, top - .03), "retol_museu", d=.17)
    k = [e.p(W - .1, MUS_ZB - .03, -.05), e.p(-.03, MUS_ZB - .03, -.05), e.p(-.03, top, -.05), e.p(W - .1, top, -.05)]; quad("acer", *k)
    beam(e.p(.3, MUS_ZB + .7, -.12), e.p(.3, top - .1, -.12), .12, .12, "tanca_blanca"); beam(e.p(W * .6, Z_PB, -.12), e.p(W * .6, top - .1, -.12), .12, .12, "tanca_blanca")
    # vorera plana fins a la cantonada: el nivell hi tenia gespa
    A = w.L; zone = Polygon([(MUS_R0, W), (MUS_R0, dr), (MUS_R1, dr), (MUS_WALL, W), (MUS_WALL, dv), (u1 + .1, dv), (u1 + .1, .3), (A + 1, .3), (A + 1, 7.2), (MUS_R0 - 9, 7.2), (MUS_R0 - 9, W)])
    for x in np.arange(math.floor(MUS_R0) - 9, A + 1, 1.0):
        for y in np.arange(0, 8, 1.0):
            c = zone.intersection(sbox(x, y, x + 1, y + 1))
            for s in getattr(c, "geoms", [c]):
                if s.geom_type != "Polygon" or s.area < .005: continue
                pts = np.array(orient(s, -1).exterior.coords)[:-1]; tri = mapbox_earcut.triangulate_float64(pts, np.array([len(pts)], np.uint32)).reshape(-1, 3)
                p3 = [(*P(u, 0, d)[:2], ground_tri(P(u, 0, d)[:2]) + .06) for u, d in pts]
                up = lambda t: cross2(np.subtract(p3[t[1]], p3[t[0]])[:2], np.subtract(p3[t[2]], p3[t[0]])[:2]) > 0
                emit("vorera", p3, [t if up(t) else t[::-1] for t in tri], [(u / 1.6, d / 1.6) for u, d in pts])


def school_entrance():
    """Entrada de l'escola El Far: mur blau amb l'emblema, escala ampla cap al pas de la façana, passamans i cap de la pèrgola."""
    w = Wall(SW1, A); u0, u1, zt = ESC_U0, ESC_U1, Z_PB + .02; T = .24; z0, z1 = ESC_WALL_Z
    face = Wall(w.p(u0, 0, ESC_WALL_D)[:2], w.p(u0, 0)[:2]); back = Wall(w.p(u0 - T, 0)[:2], w.p(u0 - T, 0, ESC_WALL_D)[:2])
    face.face(R(0, face.L, z0, z1), "escola"); back.face(R(0, back.L, z0, z1), "mur_blanc")
    w.bar(u0 - T, u0, z0, z1, ESC_WALL_D, "mur_blanc", d0=0.0, ends=False, bottom=False)
    w.bar(u0 - T - .02, u0 + .02, z1, z1 + .05, ESC_WALL_D + .02, "tanca_blanca")
    # replà i graons: cada graó és un bloc que baixa fins a sota del terra
    low = min(ground(w.p(u, 0, 5)[:2]) for u in (u0, u1)) - .6; foot = ESC_LAND_D + ESC_TREAD * (ESC_STEPS - 1)
    rise = (zt - ground(w.p((u0 + u1) / 2, 0, foot + .2)[:2])) / ESC_STEPS
    print(f"escola El Far: {ESC_STEPS} graons de {rise * 100:.0f} cm")
    for k in range(ESC_STEPS):
        d0, d1 = (0, ESC_LAND_D) if k == 0 else (ESC_LAND_D + ESC_TREAD * (k - 1), ESC_LAND_D + ESC_TREAD * k)
        z = zt - rise * k; w.bar(u0, u1, low, z - .035, d1, "formigo", d0=d0, ends=False, bottom=False); w.bar(u0, u1, z - .04, z, d1 + .025, "graons", d0=d0, ends=False)
    for dz in (0, -.2):                                                     # dos passamans clavats al mur
        a, b = w.p(u0 + .09, 11.28 + dz, 3.64), w.p(u0 + .09, 12.21 + dz, 1.74); beam(a, b, .05, .05, "acer")
        for f in (.12, .88): c = np.array(a) + (np.array(b) - np.array(a)) * f; beam(tuple(c), w.p(u0, c[2], 3.64 - 1.9 * f), .03, .03, "acer")
    # cap de la pèrgola: pal d'acer blanc davant del mur, biga del carrer i travessers
    W = TERRACE_W - .12
    beam(w.p(u0 - .34, 10.0, W), w.p(u0 - .34, 14.45, W), .14, .14, "tanca_blanca"); beam(w.p(u1 + .05, 10.0, W), w.p(u1 + .05, 14.0, W), .16, .16, "tanca_blanca")
    beam(w.p(u0 - .4, 14.4, W), w.p(u1 + .2, 14.02, W), .12, .16, "tanca_blanca")
    for u in (22.9, 24.4): beam(w.p(u, 13.86, .05), w.p(u, 14.1, W), .08, .12, "tanca_blanca")
    # tanca de malla entre l'escala i la terrassa de l'escola, i bústia
    f = Wall(w.p(u1, 0, W)[:2], w.p(u1, 0, .15)[:2]); f.bar(0, f.L, zt, zt + .25, .06, "tanca_blanca", d0=-.06)
    for z in (zt + .3, 13.0): beam(f.p(0, z), f.p(f.L, z), .06, .08, "tanca_blanca")
    for u in np.arange(.15, f.L, .2): beam(f.p(u, zt + .3), f.p(u, 13.0), .02, .02, "tanca_blanca")
    w.bar(26.5, 26.95, 10.75, 11.1, TERRACE_W + .16, "mur_relleu", d0=TERRACE_W)
    return [w.p(u0 - T, 0)[:2], w.p(u0 - T, 0, ESC_WALL_D)[:2], w.p(u0, 0, ESC_WALL_D)[:2], w.p(u0, 0)[:2]]


def street_gap():
    """Amplada de la terrassa: la real és d'uns 6 m; es retalla si l'eix del carrer de Sant Pere hi queda massa a prop."""
    osm = open(os.path.join(ROOT, "blender/data/calella_osm.osm"), encoding="utf-8").read()
    nodes = {m[0]: (float(m[1]), float(m[2])) for m in re.findall(r'<node id="(\d+)"[^>]*?lat="([-\d.]+)" lon="([-\d.]+)"', osm)}
    w = LineString([game(*SW1), game(*A)]); best = 99
    for m in re.finditer(r'<way id="\d+"[^>]*>(.*?)</way>', osm, re.S):
        if re.search(r'k="highway" v="(primary|secondary|tertiary|residential|living_street|unclassified)"', m[1]):
            p = [(math.radians(nodes[r][1] - OLON) * 6371000 * math.cos(math.radians(OLAT)), -math.radians(nodes[r][0] - OLAT) * 6371000)
                 for r in re.findall(r'<nd ref="(\d+)"', m[1]) if r in nodes]
            if len(p) > 1:
                for q in LineString(p).segmentize(3).coords:
                    s = w.project(Point(q))
                    if 12 < s < w.length - 10: best = min(best, w.distance(Point(q)))
    print(f"eix del carrer més proper a {best:.1f} m de la façana"); return min(6.0, best - 5.2) if best < 90 else 6.0


# ------------------------------------------------------------------ naus, torre, porxo i xemeneia
def wings():
    into = lambda p, q, d: q + unit(q - p) * d
    # ala de Sant Pere: el carener entra dins la nau del darrere fins que la teulada d'aquesta el tapa
    w = Wall(A, B); a1, b1 = into(A, SW1, 7.0), into(SW_IN0, SW_IN1, 7.0)
    gable(A, a1, V(*w.p(BW, 0)[:2]), b1, Z_EAVE, Z_RIDGE)
    c0 = V(*w.p(w.L - BE, 0)[:2])
    gable(c0, into(NE_IN0, NE_IN1, 7.0), B, into(B, NE1, 7.0), Z_EAVE, Z_RIDGE)
    stucco(SW_IN1, SW_IN0, Z_EAVE, [LOW, UP]); stucco(NE_IN0, NE_IN1, Z_EAVE, [LOW, UP])
    # llanternó llarg de l'ala de Sant Pere: la part central de la teulada puja un graó (LiDAR i ortofoto)
    p = lambda f, k: (1 - k) * ((1 - f) * A + f * SW1) + k * ((1 - f) * SW_IN0 + f * SW_IN1)
    a, b, c, d = p(.42, .22), p(.96, .22), p(.42, .78), p(.96, .78)
    zb = Z_EAVE + (Z_RIDGE - Z_EAVE) * .40; ze = 25.75
    for s, e in ((b, a), (a, c), (c, d)): quad("mur_blanc", (*s, zb), (*e, zb), (*e, ze), (*s, ze))
    gable(a, b, c, d, ze, 27.0, ov=.25, ends="mur_blanc")


HIGH = (22.2, 23.0)


def rear():
    gable(RA, RD, RB, RC, Z_NAU, Z_NAU_R, ends="mur_blanc")
    for P, Q in ((RB, RA), (RA, TOWER[3]), (RD, RC), (RC, RB), (NE_IN1, RD)):
        w = Wall(P, Q); g = min(ground(w.p(u, 0, 1)[:2]) for u in np.linspace(0, w.L, 6)) - .6
        n = max(1, round(w.L / 5.1)); s = w.L / n; op = []
        for i in range(n):
            half = s / 2 - .5
            if i: w.bar(i * s - .3, i * s + .3, g, 23.2, .12, "mur_relleu", bottom=False)
            for a, b in lights(i * s + s / 2 - half, i * s + s / 2 + half, 3, .4):
                op += [(R(a, b, *HIGH), .3, "vidre"), (R(a, b, 17.6, 21.4), .1, "mur_plafo"), (R(a, b, 12.6, 16.2), .1, "mur_plafo")]
        w.wall(R(0, w.L, g, Z_NAU), "mur_blanc", op)
        w.bar(0, w.L, 21.75, 21.95, .14, "mur_relleu", ends=False); w.bar(0, w.L, 23.2, 23.4, .2, "mur_relleu"); w.bar(0, w.L, 23.7, Z_NAU, .5, "mur_relleu")
    # rellotge de sol de la paret de la plaça
    w = Wall(RA, TOWER[3]); w.face(R(3.6, 5.2, 16.35, 17.95), "graons", d=.05)
    # cossos interiors (LiDAR: ràfec 25,8 i carener 28,2) i annexos de la sala de calderes
    P1, P2, P3, P4 = V(471760.26, 4607405.83), V(471772.76, 4607415.74), V(471762.4, 4607429.28), V(471750.0, 4607419.4)
    stucco(P1, P2, 25.8, [LOW, UP, (21.9, 24.4)]); stucco(P2, P3, 25.8, [UP, (21.9, 24.4)]); stucco(P4, P1, 25.8, [UP, (21.9, 24.4)])
    gable(P1, P4 + (P4 - P1) * .2, P2, P3 + (P3 - P2) * .2, 25.8, 28.2, ends="mur_blanc")
    for ring, e, r in (([(471725.18, 4607459.67), (471732.45, 4607449.79), (471742.13, 4607457.31), (471734.76, 4607466.95)], 19.6, 21.7),
                       ([(471714.91, 4607436.43), (471719.2, 4607430.72), (471724.53, 4607434.95), (471720.32, 4607440.6)], 18.0, None),
                       ([(471737.27, 4607453.53), (471741.27, 4607448.24), (471747.79, 4607453.43), (471743.87, 4607458.66)], 19.4, None),
                       ([(471745.23, 4607464.3), (471751.33, 4607456.25), (471756.94, 4607460.71), (471750.11, 4607468.05)], 17.3, None)):
        ring = [V(*p) for p in ring]
        for a, b in zip(ring, ring[1:] + ring[:1]): stucco(a, b, e, [(13.2, 15.4)] if np.linalg.norm(b - a) > 5 else [], cornice=False)
        gable(ring[0], ring[1], ring[3], ring[2], e, r, ends="mur_blanc") if r else flat(ring, e, "terrat")


def courtyard():
    """Terra del pati (ortofoto): paviment, pista pintada i jardí de sorra davant del cos interior."""
    q = lambda f, k: (1 - k) * (SW_IN0 + (SW_IN1 - SW_IN0) * f) + k * (NE_IN0 + (NE_IN1 - NE_IN0) * f)

    def drape(mat, f0, f1, k0, k1, dz, n=10, m=4):                       # segueix el terreny, com els plafons del Festimatge
        P = [[(*q(f0 + (f1 - f0) * i / n, k0 + (k1 - k0) * j / m),) for j in range(m + 1)] for i in range(n + 1)]
        v = [(*p, ground(p) + dz) for r in P for p in r]; uv = [(j / m, i / n) for i in range(n + 1) for j in range(m + 1)]
        w = m + 1; emit(mat, v, [t for i in range(n) for j in range(m) for a in [i * w + j] for t in ((a, a + 1, a + w + 1), (a, a + w + 1, a + w))], uv)
    drape("formigo", 0, 1, 0, 1, .10, 20, 8); drape("pista", .17, .60, .06, .94, .15, 16, 8); drape("sorra", .62, .76, .04, .96, .15)
    for a, b in ((q(.61, .03), q(.61, .97)), (q(.61, .97), q(.61, .03))):
        z = ground(q(.61, .5)); f = Wall(a, b); f.bar(0, f.L, z - .5, z + 1.1, .08, "mur_blanc")
    print("pati:", [round(ground(q(f, .5)), 2) for f in np.linspace(0, 1, 11)])
    # cos baix que uneix el cos interior amb l'ala de Sant Pere (teulada vermella a l'ortofoto)
    r = [V(471753.5, 4607402.0), V(471760.3, 4607405.8), V(471750.0, 4607419.4), V(471743.0, 4607411.5)]
    stucco(r[0], r[1], 21.5, [LOW, UP]); flat(r, 21.5, "terrat")


def tower():
    z0 = min(ground(p) for p in TOWER) - .6
    for i, (P, Q) in enumerate(zip(TOWER, TOWER[1:] + TOWER[:1])):
        w = Wall(P, Q); L = w.L; op = []
        for a, b in lights(.85, L - .85, 3, .42):
            op += [(R(a, b, 28.6, 30.9), .32, "vidre"), (R(a, b, 24.7, 27.2), .32, "vidre")]
            if i == 3: op.append((R(a, b, 20.6, 22.4), .32, "vidre"))
        if i == 3: op += [(R(L - 2.2, L - 1.0, 16.6, 19.0), .35, "ombra"), (R(1.6, 2.8, 14.0, 16.0), .25, "porticons")]
        w.wall(R(0, L, z0, Z_TOWER), "mur_blanc", op)
        for a, b in ((0, .55), (L - .55, L)): w.bar(a, b, z0, 31.0, .1, "mur_relleu", bottom=False)
        w.bar(-.1, L + .1, 23.9, 24.1, .16, "mur_relleu"); w.bar(-.1, L + .1, 27.8, 28.0, .16, "mur_relleu")
        w.bar(-.35, L + .35, 31.05, 31.4, .42, "mur_relleu"); w.bar(-.1, L + .1, 32.1, Z_TOWER, .14, "mur_relleu")
    flat(TOWER, Z_TOWER - .25, "terrat")
    m = sum(TOWER) / 4; beam((*m, Z_TOWER - .3), (*m, 35.0), .07, .07, "forja")


def porch():
    """Entrada de la seu (La Fàbrica): porxo blau obert, cornisa fosca, cos blanc esglaonat i escala metàl·lica."""
    fl = max(ground(p) for p in PORXO) + .1; fl = max(fl, 11.3); zt = 16.3
    print(f"porxo: terra {ground(PORXO[0]):.1f}/{ground(PORXO[3]):.1f}, paviment {fl:.1f}")
    faces = {"front": Wall(PORXO[0], PORXO[1]), "side": Wall(PORXO[3], PORXO[0])}
    # obertures passants: el gruix es tanca amb brancals i no hi ha fons
    for k, w in faces.items():
        holes = [R(1.05, w.L - 1.05, fl - .3, 15.0)] if k == "front" else [R(a, b, fl - .3, 15.0) for a, b in lights(.5, w.L - 1.05, 3, .38)]
        w.face(R(0, w.L, fl - .3, zt), "blau", holes); back = Wall(w.p(w.L, 0, -.45)[:2], w.p(0, 0, -.45)[:2])
        back.face(R(0, w.L, fl - .3, zt), "mur_blanc", [R(w.L - h.bounds[2], w.L - h.bounds[0], h.bounds[1], h.bounds[3]) for h in holes])
        for h in holes:
            r = np.array(orient(h).exterior.coords)
            for a, b in zip(r[:-1], r[1:]): quad("mur_blanc", w.p(*a), w.p(*b), w.p(*b, -.45), w.p(*a, -.45))
        w.bar(-.12, w.L + .12, zt, zt + .28, .32, "cornisa_fosca")
        for a, b in ((0, 1.05), (w.L - 1.05, w.L)) if k == "front" else ((w.L - 1.05, w.L),): w.bar(a - .06, b + .06, fl - .3, fl + .55, .1, "blau")
    b = Wall(PORXO[3] + unit(PORXO[0] - PORXO[3]) * .06, PORXO[2] + unit(PORXO[0] - PORXO[3]) * .06)   # fons (torre) amb el rètol i la porta
    b.wall(R(0, b.L, fl - .3, zt), "mur_blanc", [(R(b.L - 2.3, b.L - .5, fl, fl + 2.7), .04, "vidre")]); b.face(R(.5, 2.9, fl + 1.3, fl + 2.5), "retol_seu", d=.03)
    side = Wall(PORXO[2] + unit(PORXO[3] - PORXO[2]) * .06, PORXO[1] + unit(PORXO[3] - PORXO[2]) * .06)
    side.wall(R(0, side.L, fl - .3, zt), "mur_blanc", [(R(1.2, 4.2, fl, fl + 2.9), .04, "vidre_ferro")])
    flat(PORXO, fl, "graons"); flat(PORXO, 15.6, "mur_blanc", up=False)
    # cos blanc: baixa cap a la plaça amb el capcer inclinat de les fotos
    ins = [p + unit(sum(PORXO) / 4 - p) * .25 for p in PORXO]
    f, bk = (18.1, Z_PORXO)
    zs = [f, f, bk, bk]
    for i in range(4):
        j = (i + 1) % 4; quad("mur_blanc", (*ins[i], zt + .25), (*ins[j], zt + .25), (*ins[j], zs[j]), (*ins[i], zs[i]))
    quad("terrat", *[(*p, z) for p, z in zip(ins, zs)]); flat([*(p + unit(p - sum(PORXO) / 4) * .1 for p in PORXO)], zt + .27, "cornisa_fosca")
    # la plataforma, els graons i el mur baix de la plaça els fa src/world/MurielCasalsSquare.ts, que també hi fa caminar el jugador
    # escala metàl·lica: replà a la porta alta de la torre, tram fins al replà mig i tram fins a terra
    t = Wall(TOWER[3], TOWER[0]); nau = Wall(RA, TOWER[3])
    top = 16.5; o = V(*t.p(1.6, 0, .75)[:2]); d1 = -nau.t; out = nau.n
    pA = o + out * -.2; pB = pA + d1 * 5.2; gz = ground(pB + out * 2 - d1 * 5)
    mid = (top + gz) / 2 + .2; pC = pB + out * 1.5; pD = pC - d1 * 5.4
    gz = ground(pD)
    def landing(c, z, a=1.5, b=1.5):
        prism([c + d1 * x * a / 2 + out * y * b / 2 for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))], z - .12, z, "forja", bottom=True)
    def flight(p, z, q, y):
        dr = unit(q - p); sd = right(dr) * .62; m = max(3, round(abs(z - y) / .2))
        for s in (-1, 1):
            beam((*(p + sd * s), z - .1), (*(q + sd * s), y - .1), .07, .26, "forja")
            for h in (1.0, .55): beam((*(p + sd * s), z + h), (*(q + sd * s), y + h), .045, .045, "forja")
            for i in range(m // 2 + 1):
                f_ = i / (m // 2); r = p + (q - p) * f_ + sd * s; zz = z + (y - z) * f_; beam((*r, zz), (*r, zz + 1.0), .03, .03, "forja")
        for i in range(m):
            f_ = (i + .5) / m; r = p + (q - p) * f_; zz = z + (y - z) * f_; beam((*(r - sd), zz), (*(r + sd), zz), .27, .04, "forja")
    landing(pA, top); landing((pB + pC) / 2 + d1 * .6, mid, 1.5, 3.0); flight(pA + d1 * .7, top, pB, mid); flight(pC, mid, pD, gz)
    for c in (pB + d1 * 1.2 - out * .5, pC + d1 * 1.2 + out * .5, pB - out * .5, pC + out * .5): beam((*c, ground(c) - .5), (*c, mid - .1), .12, .12, "forja")
    for c in (pA + out * .6 + d1 * .6, pA + out * .6 - d1 * .6): beam((*c, top), (*c, top + 1), .03, .03, "forja")
    beam((*(pA + out * .7 - d1 * .7), top + 1), (*(pA + out * .7 + d1 * .1), top + 1), .045, .045, "forja")


def chimney():
    g = ground(STACK) - 1; ring = lambda r, n=14: [STACK + r * V(math.cos(2 * math.pi * i / n), math.sin(2 * math.pi * i / n)) for i in range(n)]
    sq = lambda r: [STACK + V(x, y) * r for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    prism(sq(2.1), g, 15.6, "mao"); prism(sq(2.3), 15.6, 16.0, "facana_motllura")
    zs = [(16.0, 1.75), (26, 1.55), (38, 1.3), (49.4, 1.08)]
    for (z0, r0), (z1, r1) in zip(zs, zs[1:]):
        a, b = ring(r0), ring(r1)
        for i in range(14): j = (i + 1) % 14; quad("mao", (*a[i], z0), (*a[j], z0), (*b[j], z1), (*b[i], z1))
    prism(ring(1.3), 49.4, 49.9, "mao"); prism(ring(1.18), 49.9, 50.9, "mao"); prism(ring(1.36), 50.9, 51.4, "mao", top="ombra")


def add_meshes(sc, group, srgb=False):
    """Passa la geometria acumulada a `buf` a coordenades del joc i l'afegeix al GLB (una malla per material).
    `srgb`: els colors plans es donen en sRGB, com les textures, i es passen a lineal, que és el que espera el glTF."""
    total = 0
    for name, (vs, fs, us) in buf.items():
        if not fs: continue
        v = np.array(vs); xz = {}; pos = np.array([(*(xz.get((a, b)) or xz.setdefault((a, b), game(a, b))), z) for a, b, z in v])[:, [0, 2, 1]]
        src, r = MATS[name]; img = src if isinstance(src, Image.Image) else None
        m = trimesh.Trimesh(pos, np.array(fs), process=False)
        ok = m.area_faces > 1e-7; m.update_faces(ok)
        mat = trimesh.visual.material.PBRMaterial(name=f"Calella_Hero_{group}_{name}", baseColorTexture=img, metallicFactor=0.0, roughnessFactor=.45 if name.startswith("vidre") else .9,
                                                  baseColorFactor=None if img else [*(round(255 * (c / 255) ** 2.2) if srgb else c for c in src), 255])
        # les coordenades de textura grosses (UTM) perden els decimals amb Draco i esborren la textura: cada peça es torna a prop de zero.
        # Restar-hi un enter no la mou, perquè les textures es repeteixen.
        uv = np.array(us, float) if img else None
        if img:
            f = np.array(fs); n = len(uv); _, piece = connected_components(coo_matrix((np.ones(2 * len(f)), (f[:, [0, 1]].ravel(), f[:, [1, 2]].ravel())), (n, n)), directed=False)
            low = np.full((piece.max() + 1, 2), np.inf); np.minimum.at(low, piece, uv); low = np.floor(low)
            uv -= np.where(np.abs(low) > 8, low, 0)[piece]
        m.visual = trimesh.visual.TextureVisuals(uv=uv, material=mat)
        sc.add_geometry(m, node_name=f"Hero_{group}_{name}", geom_name=f"Hero_{group}_{name}"); total += len(m.faces)
    return total


def main():
    global TERRACE_W
    TERRACE_W = street_gap(); print(f"terrassa de {TERRACE_W:.1f} m")
    front(); terr = sant_pere_side(); blau = school_entrance(); carrilet_side(); wings(); rear(); courtyard(); tower(); porch(); chimney()
    sc = trimesh.load(GLB); foot = json.load(open(JSON))
    own = re.compile(r"^Hero_(Fabrica_|Heroi_FabricaEntrada_)")
    for node in [n for n in sc.graph.nodes_geometry if own.match(n)]: sc.graph.transforms.remove_node(node)
    for g in [g for g in sc.geometry if own.match(g)]: sc.geometry.pop(g)
    total = add_meshes(sc, "Fabrica")
    # planta sòlida: el conjunt sencer (el pati queda tancat i no s'hi pot entrar)
    rings = [[A, B, NE1, RC, RB, RA, TOWER[3], TOWER[0], PORXO[0], PORXO[1]], terr, blau, [V(*p) for p in ((471725.18, 4607459.67), (471732.45, 4607449.79), (471742.13, 4607457.31), (471734.76, 4607466.95))],
             [V(*p) for p in ((471714.91, 4607436.43), (471719.2, 4607430.72), (471724.53, 4607434.95), (471720.32, 4607440.6))],
             [V(*p) for p in ((471737.27, 4607453.53), (471741.27, 4607448.24), (471747.79, 4607453.43), (471743.87, 4607458.66))],
             [V(*p) for p in ((471745.23, 4607464.3), (471751.33, 4607456.25), (471756.94, 4607460.71), (471750.11, 4607468.05))]]
    solid = unary_union([Polygon([game(*p) for p in r]).buffer(.15, join_style=2) for r in rings])
    if solid.geom_type != "Polygon": solid = max(solid.geoms, key=lambda g: g.area)
    solid = Polygon(solid.exterior).simplify(.1); hide = solid.buffer(1.0, join_style=2).simplify(.3)
    stack = Point(game(*STACK)).buffer(2.4, quad_segs=2)
    r2 = lambda g: [[round(x, 2), round(z, 2)] for x, z in g.exterior.coords[:-1]]
    new = {"Fabrica": (hide, solid), "Fabrica_xemeneia": (stack.buffer(.5), stack)}                     # al mateix lloc de la llista
    for f in foot["footprints"]:
        if f["name"] in new: h, so = new.pop(f["name"]); f["polygon"], f["solid"] = r2(h), r2(so)
    foot["footprints"] += [{"name": k, "polygon": r2(h), "solid": r2(so)} for k, (h, so) in new.items()]
    sc.export(GLB); json.dump(foot, open(JSON, "w"), indent=1)
    print(f"Fàbrica: {total} triangles, planta {solid.area:.0f} m² (amb el pati). GLB {os.path.getsize(GLB) // 1024} KB")


if __name__ == "__main__":
    main()
