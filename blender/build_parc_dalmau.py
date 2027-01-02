#!/usr/bin/env python3
"""
Interior del Parc Dalmau: relleu real, camins, escales, murs, arbres i mobiliari → public/data/parc_dalmau.json + .bin

El nivell de la ciutat té una malla de terreny de 10 m, massa grossa per a terrasses i escales. Aquest script fa una
peça a part, amb el relleu del LiDAR, i src/world/ParkInterior.ts la posa al seu lloc en carregar (i hi obre el forat).
No cal regenerar la ciutat. Triga uns 15 s:   python blender/build_parc_dalmau.py
Després cal tornar a fer el catàleg de natura: node blender/build_nature_catalog.mjs

Fonts:
  * relleu: LiDAR Territorial de l'ICGC 2021-2023 (CC BY 4.0), blender/data/parc_dalmau/relleu_icgc.npz (0,5 m, ± 0,05 m);
  * camins, espais i posició de cada arbre: «Pla director del parc Dalmau. Inventari» (Ajuntament de Calella, 2015),
    digitalitzat a blender/data/parc_dalmau/planol.json;
  * camins de fora del plànol i límit del parc: © OpenStreetMap contributors (ODbL);
  * aspecte de cada element: fotografies públiques, només com a referència visual.
  * lloc de la font dels Lleons: fitxa del Mapa de Patrimoni Cultural (Diputació de Barcelona, node 97367).
PROVISIONAL: mides del mobiliari (± 0,3 m) i bosc de fora del plànol (posició dels arbres).

Tot el que hi ha en `px` són píxels del plànol: així es pot comprovar o corregir mirant-lo.
"""
import json, math, random, struct
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates
from scipy.sparse import lil_matrix
from scipy.sparse.linalg import spsolve
from scipy.spatial import Delaunay
import shapely
import shapely.affinity
from shapely.geometry import LineString, MultiPolygon, Point, Polygon
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "blender/data/parc_dalmau"
PLAN = json.loads((SRC / "planol.json").read_text(encoding="utf-8"))
A, B, TX, TY = PLAN["georef"]
rng = random.Random(1925)

# Contorn de la peça (metres locals, x est, y nord): el límit del parc, tret del nord i l'oest, on el bosc continua.
RING = [(8, 210.5), (24, 211.5), (34.2, 215.2), (40.4, 222.2), (100, 254.9), (109.6, 260), (98, 281), (92, 293.5), (101, 303.2), (90, 318.6), (72.6, 309), (69.8, 312), (70.4, 318), (121.5, 363.2),
        (131.5, 374.2), (135, 381), (136, 400), (136, 502), (-121, 502), (-121, 300), (-98, 300), (-78, 312), (-57, 314.5), (-39, 288),
        (-22.3, 263.5), (-24, 252.5), (-20.6, 251), (1.2, 218.6)]
REGION = Polygon(RING)
# Vora que toca la paret de La Minerva: el terra no s'ha de fondre amb el del nivell, la tapa l'edifici
HARD_EDGE = LineString([(-22.3, 263.5), (-24, 252.5), (-20.6, 251), (1.2, 218.6), (8, 210.5)])
BLEND_M = 11.0          # distància en què el relleu del LiDAR es fon amb el del nivell
CELL, FINE = 1.0, 0.25  # graella d'alçades i de col·lisions
X0, Y0, NX, NY = -122.0, 209.0, 260, 295

xy = lambda u, v: (A * u + B * v + TX, B * u - A * v + TY)
px = lambda *pts: [xy(*p) for p in pts]

# ---------------------------------------------------------------- relleu
_d = np.load(SRC / "relleu_icgc.npz")
_lidar = _d["cm"] / 100.0
def lidar(x, y):
    return map_coordinates(_lidar, [(np.asarray(y) - float(_d["y0"])) / 0.5, (np.asarray(x) - float(_d["x0"])) / 0.5], order=1, mode="nearest")

_t = json.loads((ROOT / "public/models/calella_level.json").read_text())["terrain"]
_old = np.fromfile(ROOT / "public/models/calella_terrain.bin", "<i2").reshape(_t["nz"], _t["nx"]) / 100
def level_height(x, y):
    """La mateixa interpolació que src/world/terrainPatch.ts (diagonal sud-oest → nord-est)."""
    fx, fy = (np.asarray(x, float) - _t["x0"]) / 10, _t["nz"] - 1 - (-np.asarray(y, float) - _t["z0"]) / 10
    i, j = np.floor(fx).astype(int), np.floor(fy).astype(int)
    u, v = fx - i, fy - j
    at = lambda a, b: _old[_t["nz"] - 1 - b, a]
    h00, h10, h01, h11 = at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)
    return np.where(u >= v, h00 + u * (h10 - h00) + v * (h11 - h10), h00 + v * (h01 - h00) + u * (h11 - h01))

GX, GY = np.meshgrid(X0 + np.arange(NX) * CELL, Y0 + np.arange(NY) * CELL)
_lidar = gaussian_filter(_lidar, 0.9)      # treu el soroll del LiDAR (± 5 cm) sense esborrar els murs
H = lidar(GX, GY)

def blend_correction():
    """Correcció suau que val la diferència amb el nivell a la vora i s'apaga cap endins (Poisson apantallat)."""
    inside = shapely.contains_xy(REGION, GX.ravel(), GY.ravel()).reshape(GX.shape)
    diff = level_height(GX, GY) - H
    num = -np.ones(GX.shape, int)
    num[inside] = np.arange(inside.sum())
    n = int(inside.sum())
    m, rhs, k = lil_matrix((n, n)), np.zeros(n), 1 / BLEND_M**2
    for r, c in zip(*np.nonzero(inside)):
        i = num[r, c]
        diag = k
        for dr, dc in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            r2, c2 = r + dr, c + dc
            if 0 <= r2 < NY and 0 <= c2 < NX and num[r2, c2] >= 0:
                m[i, num[r2, c2]] = -1
                diag += 1
            elif HARD_EDGE.distance(Point(GX[r, c], GY[r, c])) > 1.6:
                diag += 1
                rhs[i] += diff[min(max(r2, 0), NY - 1), min(max(c2, 0), NX - 1)]
        m[i, i] = diag
    c = np.where(inside, 0.0, diff)
    c[inside] = spsolve(m.tocsr(), rhs)
    near_hard = shapely.distance(shapely.points(GX.ravel(), GY.ravel()), HARD_EDGE).reshape(GX.shape) < 4
    c[~inside & near_hard] = 0
    return c

H = H + blend_correction()

def h_at(x, y):
    return map_coordinates(H, [(np.asarray(y, float) - Y0) / CELL, (np.asarray(x, float) - X0) / CELL], order=1, mode="nearest")
h1 = lambda x, y: float(h_at([x], [y])[0])
r2 = lambda v: round(float(v), 2)

def burn(poly, z_of):
    """Posa l'alçada z_of(x, y) als nodes que toca el polígon."""
    global H
    hit = shapely.contains_xy(poly, GX.ravel(), GY.ravel()).reshape(GX.shape)
    for r, c in zip(*np.nonzero(hit)):
        H[r, c] = z_of(GX[r, c], GY[r, c])

# ---------------------------------------------------------------- escales
STAIRS, STAIR_ZONES = [], []
def stair(pts, w, style="mao", z=None, cheeks=True, landing=0.0):
    line = LineString(px(*pts))
    a, b = line.coords[0], line.coords[-1]
    z0, z1 = z if z else (h1(*a), h1(*b))
    n = max(2, int(line.length / 1.0))
    path = [line.interpolate(i / n, normalized=True) for i in range(n + 1)]
    STAIRS.append({"k": style, "w": w, "p": [[r2(p.x), r2(p.y), r2(z0 + (z1 - z0) * i / n)] for i, p in enumerate(path)], "m": int(cheeks)})
    zone = line.buffer(w / 2 + 0.6, cap_style="flat")
    burn(zone, lambda x, y: z0 + (z1 - z0) * line.project(Point(x, y), normalized=True))
    STAIR_ZONES.append((line, w, zone))

def flat(pts, z=None, ring=None):
    poly = Polygon(ring or px(*pts))
    z = h1(poly.centroid.x, poly.centroid.y) if z is None else z
    burn(poly.buffer(0.3), lambda x, y: z)
    return z

# Pati de l'Ós: replà i dos braços que volten el mur de contenció
LANDING = [(742, 348), (742, 372), (722, 376), (716, 350)]
zl = flat(LANDING, 22.0)
stair([(771, 379), (742, 361)], 4.4, z=(h1(*xy(772, 380)), zl))
stair([(731, 351), (729, 322), (720, 292), (704, 270), (690, 252)], 2.8, z=(zl, h1(*xy(688, 249))))
stair([(720, 365), (694, 376), (668, 384), (646, 395), (626, 406)], 2.8, z=(zl, h1(*xy(622, 408))))
# Escenari i grades
Z_STAGE = 35.45
flat([(346, 232), (362, 206), (386, 190), (424, 192), (436, 226), (418, 246), (382, 268)], Z_STAGE)
stair([(414, 247), (396, 270)], 5.0, z=(Z_STAGE, 33.6))
stair([(373.5, 200), (363, 186)], 2.6, "gris", z=(Z_STAGE, 38.0), cheeks=False)
stair([(378, 337), (408, 350)], 4.0, z=(36.1, 33.3))
# La Miranda: terrasses blanques que baixen cap al passeig dels Plàtans
MIRANDA = Polygon(px((500, 487), (528, 497), (593, 449), (652, 520), (618, 562), (566, 588)))
LEVELS = [32.0, 29.6, 27.2, 24.8, 22.4, 20.0]
_smooth = gaussian_filter(H, 2.2)
_sm = lambda x, y: float(map_coordinates(_smooth, [[(y - Y0)], [(x - X0)]], order=1)[0])
burn(MIRANDA, lambda x, y: min(LEVELS, key=lambda l: abs(l - _sm(x, y))))
stair([(548, 496), (572, 510), (600, 527), (630, 546), (648, 558)], 2.6, "blanc")
# Terrasses de joc, plaça del Brollador, jardí de l'Estany i porta de Sant Jaume
stair([(803, 498), (820, 523)], 5.0, "mao")
stair([(803, 870), (813, 892)], 3.6, "mao")
stair([(852, 840), (863, 863)], 4.4, "mao")
stair([(884, 896), (897, 916)], 3.6, "mao")
stair([(790, 714), (810, 756)], 3.0, "mao")
# Del passadís de La Minerva al parc. Els graons els fa l'edifici de l'escola; aquí només hi ha la rampa del terra
MINERVA = LineString([(-14, 249.5), (-20, 262)])
burn(MINERVA.buffer(1.5, cap_style="flat"), lambda x, y: 9.95 + 5.05 * MINERVA.project(Point(x, y), normalized=True))

# ---------------------------------------------------------------- murs
WALLS = []
def wall(pts, k="mao", t=0.35, up=0.45, d=1.15, bal=False, solid=True, local=False, cap=None):
    """Mur que segueix el terreny: de sota del costat baix fins a `up` metres per sobre del costat alt."""
    line = LineString(pts if local else px(*pts))
    for zone_line, w, _ in STAIR_ZONES:     # les escales el travessen
        line = line.difference(zone_line.buffer(w / 2 + 0.15, cap_style="flat"))
    for part in getattr(line, "geoms", [line]):
        if part.length < 0.8:
            continue
        n = max(1, math.ceil(part.length / 1.6))
        out = []
        for i in range(n + 1):
            s = part.length * i / n
            p, q0, q1 = part.interpolate(s), part.interpolate(max(0, s - 0.4)), part.interpolate(min(part.length, s + 0.4))
            nx, ny = -(q1.y - q0.y), q1.x - q0.x
            l = math.hypot(nx, ny) or 1
            ha, hb = h1(p.x + nx / l * d, p.y + ny / l * d), h1(p.x - nx / l * d, p.y - ny / l * d)
            out.append([r2(p.x), r2(p.y), r2(min(ha, hb) - 0.5), r2(max(ha, hb) + up)])
        WALLS.append({"k": k, "t": t, "p": out, "b": int(bal), "c": 2 if cap == "clar" else int(k in ("mao", "pedra") if cap is None else cap)})
        if solid:
            SOLIDS.append(part.buffer(t / 2 + 0.12, cap_style="flat"))
SOLIDS = []

# Mur de contenció del Pati de l'Ós, amb balustrada
PATI_WALL = [(630, 412), (637, 392), (638, 366), (635, 338), (646, 314), (664, 294), (682, 272)]
# El LiDAR pren els contraforts per terreny: davant del mur el terra segueix el del peu, amb un pendent suau
_pw = LineString(px(*PATI_WALL))
_front = _pw.buffer(5, single_sided=True, cap_style="flat")
if not _front.contains(Point(xy(652, 366))):
    _front = _pw.buffer(-5, single_sided=True, cap_style="flat")
_foot = _front.difference(unary_union([z for _, _, z in STAIR_ZONES]).buffer(0.4))
_before = H.copy()
def _pati(x, y):
    q = _pw.interpolate(_pw.project(Point(x, y)))
    d = max(math.hypot(x - q.x, y - q.y), 0.3)
    k = 6 / d
    far = float(map_coordinates(_before, [[(q.y + (y - q.y) * k - Y0)], [(q.x + (x - q.x) * k - X0)]], order=1)[0])
    return min(float(_before[int(round(y - Y0)), int(round(x - X0))]), far + 0.12 * (6 - d))
burn(_foot, _pati)
# La malla dibuixada té el tall just a la paret: una filera de punts baixos al davant i una d'alts al darrere
_side = 1 if _pw.buffer(1, single_sided=True, cap_style="flat").intersects(_front.buffer(-1)) or _front.contains(_pw.offset_curve(1).interpolate(0.5, normalized=True)) else -1
CUTS = []
for _s in np.arange(0, _pw.length, 0.5):
    _q, _r = _pw.interpolate(_s), _pw.interpolate(min(_s + 0.1, _pw.length))
    _l = _q.distance(_r) or 1
    _nx, _ny = -(_r.y - _q.y) / _l * _side, (_r.x - _q.x) / _l * _side
    CUTS.append((_q.x + _nx * 0.2, _q.y + _ny * 0.2, h1(_q.x + _nx * 1.6, _q.y + _ny * 1.6)))
    CUTS.append((_q.x - _nx * 0.2, _q.y - _ny * 0.2, h1(_q.x - _nx * 1.5, _q.y - _ny * 1.5)))
# Costats de les escales amb murets: el mateix tall, perquè el terra no hi pugi en dents
for _st, (_ln, _w, _) in zip(STAIRS, STAIR_ZONES):
    if not _st["m"]:
        continue
    for _s in np.arange(0.4, _ln.length - 0.3, 0.6):
        _q, _r = _ln.interpolate(_s), _ln.interpolate(_s + 0.1)
        _nx, _ny = -(_r.y - _q.y) / 0.1, (_r.x - _q.x) / 0.1
        for _k in (1, -1):
            _e = Point(_q.x + _nx * _k * (_w / 2 + 0.36), _q.y + _ny * _k * (_w / 2 + 0.36))
            if all(l is _ln or l.distance(_e) > w / 2 + 0.7 for l, w, _ in STAIR_ZONES) and _pw.distance(_e) > 0.6:
                CUTS.append((_e.x, _e.y, h1(_q.x + _nx * _k * (_w / 2 + 1.7), _q.y + _ny * _k * (_w / 2 + 1.7))))
# Rampa de La Minerva: per sota dels graons de SchoolStairs.ts
for _s in np.arange(0.2, MINERVA.length, 0.8):
    _q = MINERVA.interpolate(_s)
    _z = 9.95 + 5.05 * _s / MINERVA.length
    for _o in (-1.35, -0.95, 0, 0.95, 1.35):
        CUTS.append((_q.x + 0.901 * _o, _q.y + 0.433 * _o, h1(_q.x + 0.901 * _o * 1.5, _q.y + 0.433 * _o * 1.5) if abs(_o) > 1 else _z - 0.7))
CUT_ZONE = unary_union([MINERVA.buffer(1.5, cap_style="flat")] + [_pw.buffer(0.45)] + [l.buffer(w / 2 + 0.75, cap_style="flat").difference(l.buffer(w / 2 + 0.1, cap_style="flat")) for (l, w, _), s in zip(STAIR_ZONES, STAIRS) if s["m"]])
SOLIDS.append(_pw.buffer(0.85 * _side, single_sided=True, cap_style="flat").difference(unary_union([z for _, _, z in STAIR_ZONES]).buffer(0.3)))
# Entrada del refugi: passadís enfonsat entre dos murs, amb la porta al fons (el plànol en dona el rectangle)
def frame(x, y, deg):
    """Punt a `f` metres cap on mira i `s` cap a l'esquerra (vist des de dins)."""
    c_, s_ = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    return lambda f, s: (x + c_ * f - s_ * s, y + s_ * f + c_ * s)
def sunk(at, half, length, z, back, clear):
    """Passadís horitzontal a cota z amb els costats tallats en vertical; darrere, el terreny puja fins a `back`."""
    outer = {(k, n): h1(*at(0.4 + n * 0.5, k * (half + 1.2))) for k in (1, -1) for n in range(int(length / 0.5) + 1)}
    strip = Polygon([at(0, half + 0.4), at(length, half + 0.4), at(length, -half - 0.4), at(0, -half - 0.4)])
    burn(strip, lambda x, y: z)
    behind = Polygon([at(-0.3, half + 1.4), at(-0.3, -half - 1.4), at(-3.5, -half - 1.4), at(-3.5, half + 1.4)])
    burn(behind, lambda x, y: max(h1(x, y), back))
    for (k, n), h in outer.items():
        f = 0.1 + n * 0.5
        if f < length - 0.2:
            CUTS.append((*at(f, k * (half + 0.08)), z - 0.05))
            CUTS.append((*at(f, k * (half + 0.3)), max(z, h)))
    for t in np.linspace(-1, 1, 9):
        CUTS.append((*at(0.05, t * (half + 0.08)), z - 0.05))
        CUTS.append((*at(-0.35, t * (half + 0.3)), back))
    return Polygon([at(-0.6, half + 0.5), at(length, half + 0.5), at(length, -half - 0.5), at(-0.6, -half - 0.5)])
SHELTER_R, SHELTER_Z, SHELTER_HALF, SHELTER_LEN = -95.7, 17.25, 1.05, 4.6
SHELTER = (90.1, 389.9)
_sh = frame(*SHELTER, SHELTER_R)
CUT_ZONE = unary_union([CUT_ZONE, sunk(_sh, SHELTER_HALF, SHELTER_LEN, SHELTER_Z, SHELTER_Z + 2.75, 0)])
for _k in (1, -1):
    SOLIDS.append(LineString([_sh(0, _k * (SHELTER_HALF + 0.15)), _sh(SHELTER_LEN, _k * (SHELTER_HALF + 0.15))]).buffer(0.25, cap_style="flat"))
SOLIDS.append(Polygon([_sh(0.15, SHELTER_HALF), _sh(0.15, -SHELTER_HALF), _sh(-2.5, -SHELTER_HALF), _sh(-2.5, SHELTER_HALF)]))
# Font dels Lleons: raconada al peu del Pla de l'Ós, amb els murs oberts cap a la plaça
LIONS, LIONS_R = xy(796, 285), -51.0
_li = frame(*LIONS, LIONS_R)
Z_LIONS = h1(*_li(3.2, 0))
flat(None, Z_LIONS, [_li(-0.2, 3.3), _li(3.4, 4.6), _li(5.6, 4.6), _li(5.6, -4.6), _li(3.4, -4.6), _li(-0.2, -3.3)])
LIONS_WALL = [_li(3.6, 4.9), _li(1.2, 3.9), _li(0.1, 3.1), _li(-0.2, 1.3), _li(-0.2, -1.3), _li(0.1, -3.1), _li(1.2, -3.9), _li(3.6, -4.9)]
_lw = LineString(LIONS_WALL)
_zl = {}
for _s in np.arange(0, _lw.length, 0.5):
    _q, _r = _lw.interpolate(_s), _lw.interpolate(min(_s + 0.1, _lw.length))
    _l = _q.distance(_r) or 1
    _nx, _ny = -(_r.y - _q.y) / _l, (_r.x - _q.x) / _l
    if Point(_q.x + _nx, _q.y + _ny).distance(Point(_li(3, 0))) > _q.distance(Point(_li(3, 0))):
        _nx, _ny = -_nx, -_ny
    CUTS.append((_q.x + _nx * 0.28, _q.y + _ny * 0.28, Z_LIONS - 0.05))
    CUTS.append((_q.x - _nx * 0.18, _q.y - _ny * 0.18, min(max(h1(_q.x - _nx * 1.3, _q.y - _ny * 1.3), Z_LIONS), Z_LIONS + 2.0)))
CUT_ZONE = CUT_ZONE.union(_lw.buffer(0.45))
wall(PATI_WALL, "pedra", 0.5, 0.05, 1.6, bal=True)
for _part in (LIONS_WALL[:4], LIONS_WALL[4:]):      # el tram de darrere de la font és recte i alt; els costats baixen
    _n = len(_part)
    _ends = [0.0, 0.55, 0.9, 1.0] if _part is LIONS_WALL[:4] or _part[0] == LIONS_WALL[0] else [1.0, 0.9, 0.55, 0.0]
    WALLS.append({"k": "pedra", "t": 0.4, "p": [[r2(x), r2(y), r2(Z_LIONS - 0.6), r2(Z_LIONS + 1.25 + 0.75 * e)] for (x, y), e in zip(_part, _ends)], "b": 0, "c": 1})
SOLIDS.append(_lw.buffer(0.35, cap_style="flat"))
# Estany de les Oques: caixa de parets entre el passeig (a dalt) i la plaça del Brollador (a baix). La planta surt del plànol
GEESE_R, GEESE_W, GEESE_D = -61.0, 2.45, 5.6
GEESE = xy(783.3, 742.4)
_ge = frame(*GEESE, GEESE_R)
Z_GEESE = h1(*_ge(1.2, 0))
GEESE_BOX = [_ge(0, GEESE_W), _ge(-GEESE_D, GEESE_W), _ge(-GEESE_D - 0.75, GEESE_W * 0.6), _ge(-GEESE_D - 1.0, 0), _ge(-GEESE_D - 0.75, -GEESE_W * 0.6), _ge(-GEESE_D, -GEESE_W), _ge(0, -GEESE_W)]
GEESE_POLY = Polygon(GEESE_BOX)
_gl = LineString(GEESE_BOX)
for _s in np.arange(0.2, _gl.length - 0.1, 0.5):
    _q, _r = _gl.interpolate(_s), _gl.interpolate(_s + 0.1)
    _l = _q.distance(_r) or 1
    _nx, _ny = -(_r.y - _q.y) / _l, (_r.x - _q.x) / _l
    if GEESE_POLY.contains(Point(_q.x + _nx * 0.3, _q.y + _ny * 0.3)):
        _nx, _ny = -_nx, -_ny
    _out = (_q.x + _nx * 0.3, _q.y + _ny * 0.3)
    CUTS.append((_q.x - _nx * 0.25, _q.y - _ny * 0.25, Z_GEESE - 0.1))
    CUTS.append((*_out, min(h1(_q.x + _nx * 1.3, _q.y + _ny * 1.3), Z_GEESE + 1.75)))
burn(GEESE_POLY.buffer(-0.2), lambda x, y: Z_GEESE - 0.1)
CUT_ZONE = CUT_ZONE.union(_gl.buffer(0.5, cap_style="flat"))
SOLIDS.append(GEESE_POLY.buffer(0.25))
# Darrere de La Minerva el terreny del nivell queda més amunt: un mur aguanta el desnivell
_m = [(-20.4, 251.3, 13.7), (-23.7, 252.8, 14.8), (-22.9, 258.0, 16.2), (-22.0, 263.6, 17.5), (-25.2, 268.4, 19.4)]
WALLS.append({"k": "pedra", "t": 0.4, "p": [[x, y, r2(h1(x + 0.6, y) - 1.2), z] for x, y, z in _m], "b": 0, "c": 1})
SOLIDS.append(LineString([p[:2] for p in _m]).buffer(0.35, cap_style="flat"))
# Voltes de l'escenari, grada de dalt i mur entre els jocs i els pins
STAGE_WALL = [(349, 246), (345, 230), (358, 208), (384, 189), (408, 185), (426, 193)]
wall(STAGE_WALL, "vermell", 0.35, 0.25, 1.3, cap="clar")
wall([(436, 226), (446, 219)], "pedra", 0.4, 0.5)
wall([(268, 183), (300, 178), (330, 152), (358, 124)], "pedra", 0.4, 0.3)
# Terrasses de joc
wall([(742, 562), (788, 527), (830, 494), (905, 436)], "pedra", 0.4, 0.3, cap=False)
wall([(64.6, 355), (69.5, 364.9), (74.4, 374.6)], "pedra", 0.4, 0.3, local=True)
# Peu del talús a banda i banda del refugi: mur vermell amb un banc corregut
SHELTER_WALLS = [[(74.4, 374.6), (76.2, 376.8), (79.6, 380.3), (82.6, 382.5), (85.6, 384.8), _sh(SHELTER_LEN, SHELTER_HALF + 0.35)[:2]],
                 [_sh(SHELTER_LEN, -SHELTER_HALF - 0.35)[:2], (92.4, 382.2), (93.4, 379.6), (94.8, 377), (96.4, 374.6), (98.6, 372.4)]]
if Point(SHELTER_WALLS[0][-1]).distance(Point(85.6, 384.8)) > Point(SHELTER_WALLS[1][0]).distance(Point(85.6, 384.8)):
    SHELTER_WALLS[0][-1], SHELTER_WALLS[1][0] = SHELTER_WALLS[1][0], SHELTER_WALLS[0][-1]
for _w in SHELTER_WALLS:
    wall(_w, "vermell", 0.35, 0.2, local=True, cap="clar")
wall([*px((896, 434)), *px((935, 452), (962, 462))], "pedra", 0.4, 0.3, local=True)
wall([(775, 640), (850, 575), (930, 508), (970, 480)], "mao", 0.3, 0.5)
# Plaça del Brollador i de les oliveres
wall([(764, 893), (796, 879), (832, 860), (868, 846), (898, 826)], "mao", 0.35, 0.45)
wall([(772, 905), (782, 931), (800, 945), (824, 947), (848, 941), (900, 909), (938, 886)], "mao", 0.35, 0.55)
wall([(772, 760), (758, 800), (748, 838)], "mao", 0.3, 0.4)
# Jardí de l'Estany
wall([(812, 777), (828, 771)], "mao", 0.4, 0.9)
wall([(839, 762.5), (860, 745)], "mao", 0.4, 0.9)
# Entrada del passeig: murets clars a banda i banda
wall([(612, 968), (627, 938), (641, 912)], "mao", 0.35, 0.55)
wall([(684, 1000), (705, 956), (724, 914), (735, 868)], "mao", 0.3, 0.5)
# Peu del talús, al costat dels edificis de baix
wall([(530, 770), (556, 716), (580, 684), (604, 652), (612, 622)], "mao", 0.4, 0.5)
wall([(640, 500), (662, 484), (690, 455), (704, 432), (708, 412)], "mao", 0.35, 0.4)
wall([(560, 622), (592, 590), (622, 560)], "mao", 0.35, 0.3)
# Esplanada del pavelló: graó cap al carrer de Sant Jaume
wall([(545, 1049), (572, 1048), (590, 1030), (606, 1012)], "pedra", 0.35, 0.35)
# Terrasses de La Miranda: un mur a cada graó
for za, zb in zip(LEVELS, LEVELS[1:]):
    cut = (za + zb) / 2
    import matplotlib; matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    for seg in plt.contour(GX, GY, _smooth, [cut]).allsegs[0]:
        if len(seg) < 2:
            continue
        inside = LineString(seg).simplify(0.35).intersection(MIRANDA)
        for g in getattr(inside, "geoms", [inside]):
            if g.length > 3:
                wall(list(g.coords), "blanc", 0.3, 0.55, 1.1, local=True, cap=True)
wall([(500, 487), (522, 520), (545, 556), (566, 588)], "blanc", 0.3, 0.5)

# Grades de formigó amb seient de maó
TIERS = []
def tiers(pts, n=4, width=5.2, z_low=33.3, z_high=35.6):
    line = LineString(px(*pts))         # vora de dalt; les files baixen cap a l'esquerra del traçat
    for i in range(n):
        off = line.offset_curve((i + 0.5) * width / n)
        z = z_high - (z_high - z_low) * i / n
        TIERS.append({"w": r2(width / n), "z": r2(z), "p": [[r2(x), r2(y)] for x, y in off.simplify(0.08).coords]})
        burn(off.buffer(width / n / 2, cap_style="flat"), lambda x, y, z=z: z)
tiers([(389, 262), (379, 282), (376, 306), (380, 330)][::1], 4, 4.6)
tiers([(397, 352), (415, 385), (434, 424), (442, 460), (444, 482)], 4, 5.0, 33.0, 35.4)
tiers([(506, 229), (470, 226), (440, 233), (421, 243)], 3, 3.4, 34.2, 35.5)

# ---------------------------------------------------------------- tanques vegetals
HEDGES = []
def hedge(pts, w=0.7, h=1.0, solid=True, local=False):
    line = LineString(pts if local else px(*pts))
    for zone_line, sw, _ in STAIR_ZONES:
        line = line.difference(zone_line.buffer(sw / 2 + 0.4, cap_style="flat"))
    for part in getattr(line, "geoms", [line]):
        if part.length < 0.8:
            continue
        n = max(1, math.ceil(part.length / 2.0))
        pts_ = [part.interpolate(i / n, normalized=True) for i in range(n + 1)]
        HEDGES.append({"w": w, "h": h, "p": [[r2(p.x), r2(p.y), r2(h1(p.x, p.y))] for p in pts_]})
        if solid:
            SOLIDS.append(part.buffer(w / 2, cap_style="flat"))

hedge([(701, 500), (660, 532), (618, 565), (560, 612), (500, 664), (462, 710)], 0.8, 1.3)
hedge([(718, 632), (720, 690), (712, 730), (700, 772)], 0.7, 0.9)
hedge([(712, 684), (668, 692), (630, 712), (600, 736)], 0.7, 0.9)
hedge([(640, 652), (612, 688), (590, 720)], 0.7, 0.9)
hedge([(700, 512), (698, 545), (680, 580), (655, 596)], 0.7, 0.9)
hedge([(751, 545), (749, 575)], 0.7, 0.9)
hedge([(896, 446), (850, 480), (828, 497)], 0.6, 0.9)
hedge([(796, 520), (752, 552)], 0.6, 0.9)
hedge([(770, 646), (800, 624), (826, 604)], 0.9, 1.4)
hedge([(785, 690), (812, 668), (846, 644)], 0.8, 1.4)
hedge([(850, 647), (876, 676), (897, 704)], 0.8, 1.6)
hedge([(782, 694), (788, 710)], 0.8, 1.4)
hedge([(822, 762), (812, 738), (808, 728)], 0.7, 1.2)
hedge([(764, 888), (790, 876)], 0.6, 0.8)
hedge([_li(3.6, 5.8), _li(1.0, 4.9), _li(-0.9, 4.0), _li(-1.3, 1.5), _li(-1.3, -1.5), _li(-0.9, -4.0), _li(1.0, -4.9), _li(3.6, -5.8)], 1.0, 1.0, local=True)
hedge([(818, 283), (838, 270)], 0.7, 1.3)
hedge([(720, 412), (706, 398), (728, 380), (752, 370)], 0.6, 0.9, solid=False)

# El Laberint: triangle de tanques retallades, amb passos
TRI = [(739, 880), (775, 948), (688, 990)]
cen = (sum(p[0] for p in TRI) / 3, sum(p[1] for p in TRI) / 3)
def tri_ring(scale, gaps):
    c = [(cen[0] + (u - cen[0]) * scale, cen[1] + (v - cen[1]) * scale) for u, v in TRI]
    for i in range(3):
        (u0, v0), (u1, v1) = c[i], c[(i + 1) % 3]
        g = gaps.get(i)
        at = lambda t: (u0 + (u1 - u0) * t, v0 + (v1 - v0) * t)
        for a, b in ([(0, 1)] if g is None else [(0, g[0]), (g[1], 1)]):
            hedge([at(a), at(b)], 0.7, 1.15)
tri_ring(1.0, {0: (0.62, 0.72), 2: (0.3, 0.38)})
tri_ring(0.68, {1: (0.4, 0.52)})
tri_ring(0.36, {2: (0.35, 0.65)})

# ---------------------------------------------------------------- mobiliari i peces singulars
ITEMS = []
def item(k, u, v, r=0.0, size=None, z=None, **extra):
    """`r`: cap on mira, en graus (0 = est, 90 = nord). `size` = (fons, ample) del que atura el jugador."""
    x, y = xy(u, v)
    ITEMS.append({"k": k, "x": r2(x), "y": r2(y), "z": r2(h1(x, y) if z is None else z), "r": r, **extra})
    if size:
        a = math.radians(r)
        dx, dy, sx, sy = math.cos(a), math.sin(a), size[0] / 2, size[1] / 2
        SOLIDS.append(Polygon([(x + dx * i * sx - dy * j * sy, y + dy * i * sx + dx * j * sy) for i, j in ((1, 1), (-1, 1), (-1, -1), (1, -1))]))
def face(u0, v0, u1, v1):
    (x0, y0), (x1, y1) = px((u0, v0), (u1, v1))
    return round(math.degrees(math.atan2(y1 - y0, x1 - x0)), 1)

# Passeig dels Plàtans: bancs de pedra entre els arbres i fanals
WEST = [(648, 945), (676, 880), (697, 822), (713, 757), (724, 684), (714, 604), (715, 530), (722, 455)]
EAST = [(684, 940), (712, 872), (733, 797), (751, 738), (757, 652), (744, 568), (740, 498), (752, 430)]
for i, ((u, v), (s, t)) in enumerate(zip(WEST, EAST)):
    item("banc", u - 5, v + 9, face(u, v, s, t), (0.6, 1.9))
    item("banc", s + 5, t + 9, face(s, t, u, v), (0.6, 1.9))
    if i % 2 == 0:
        item("fanal", u - 5, v - 8, face(u, v, s, t), (0.3, 0.3))
    else:
        item("fanal", s + 5, t - 8, face(s, t, u, v), (0.3, 0.3))
for i in range(7):
    item("pilona", 620 + i * 10.5, 974 + i * 5.4, 0, (0.25, 0.25))
item("retol", 610, 972, face(650, 940, 640, 1000), (0.3, 1.0))
item("retol", 882, 890, face(882, 890, 897, 916), (0.3, 1.0))
item("retol", 962, 452, face(962, 452, 990, 470), (0.3, 1.0))

def put(k, at, f, s, r=0.0, size=None, z=None, **extra):
    """Com `item`, amb la posició en el marc local d'una peça."""
    x, y = at(f, s)
    ITEMS.append({"k": k, "x": r2(x), "y": r2(y), "z": r2(h1(x, y) if z is None else z), "r": r2(r), **extra})
    if size:
        SOLIDS.append(shapely.affinity.rotate(shapely.geometry.box(x - size[0] / 2, y - size[1] / 2, x + size[0] / 2, y + size[1] / 2), r, origin=(x, y)))
def ledge(pts, w=0.42, h=0.45, off=0.36, side=1, k="vermell"):
    """Banc corregut arrambat a un mur: `side` és el costat on és el banc."""
    line = LineString(pts).offset_curve(off * side)
    n = max(1, round(line.length / 1.5))
    p = [line.interpolate(i / n, normalized=True) for i in range(n + 1)]
    ITEMS.append({"k": "pedris", "x": 0, "y": 0, "z": 0, "r": 0, "w": w, "s": h, "var": int(k == "vermell"), "p": [[r2(q.x), r2(q.y), r2(h1(q.x, q.y))] for q in p]})
    SOLIDS.append(line.buffer(w / 2, cap_style="flat"))
def rail(pts, local=False, k="barana", up=0.0):
    """Barana de quatre llistons de fusta (o tanca d'estaques de castanyer, si k és "castanyer")."""
    line = LineString(pts if local else px(*pts))
    for zone_line, w, _ in STAIR_ZONES:
        line = line.difference(zone_line.buffer(w / 2 + 0.1, cap_style="flat"))
    for part in getattr(line, "geoms", [line]):
        n = max(1, round(part.length / 1.8))
        ITEMS.append({"k": k, "x": 0, "y": 0, "z": 0, "r": 0, "p": [[r2(q.x), r2(q.y), r2(h1(q.x, q.y) + up)] for q in (part.interpolate(i / n, normalized=True) for i in range(n + 1))]})
        SOLIDS.append(part.buffer(0.15, cap_style="flat"))

put("font_lleons", _li, 0.1, 0, LIONS_R, (0.9, 2.9), Z_LIONS)
for _s in (-2.35, 2.35):
    put("jardinera", _li, 0.75, _s, LIONS_R, (0.8, 1.2), Z_LIONS)
for _s in (-1.0, 1.0):
    put("escocell", _li, 4.3, _s * 3.0, 0, (1.3, 1.3), Z_LIONS)
    ledge([_li(1.0, _s * 3.75), _li(3.5, _s * 4.8)], side=1 if _s < 0 else -1, k="pedra", off=0.42)
# Banc del gerro i columna blanca, al sud-oest de la font
_end = min((_li(3.6, 4.9), _li(3.6, -4.9)))
_be = lambda d, f: (_end[0] - math.cos(math.radians(LIONS_R + 90)) * d + math.cos(math.radians(LIONS_R)) * f, _end[1] - math.sin(math.radians(LIONS_R + 90)) * d + math.sin(math.radians(LIONS_R)) * f)
put("banc_gerro", _be, 2.75, 0.1, LIONS_R, (1.4, 5.0), h1(*_be(2.75, 1.4)))
put("columna", _be, 6.4, -0.2, LIONS_R, (0.5, 0.5))
item("pergola", 739, 980, face(690, 1007, 786, 954), None, l=26.0, w=3.1)
for i in range(9):      # pilars de la pèrgola
    t = -12.6 + i * 3.15
    a = math.radians(face(690, 1007, 786, 954))
    cx, cy = xy(739, 980)
    for s in (-1.45, 1.45):
        SOLIDS.append(Point(cx + math.cos(a) * t - math.sin(a) * s, cy + math.sin(a) * t + math.cos(a) * s).buffer(0.26))
item("monolit", 868, 900, face(868, 900, 850, 880), (0.5, 0.9))
item("brollador", 782, 832, 0, None)
SOLIDS.append(Point(xy(782, 832)).buffer(2.95))
item("noia", 760, 855, face(760, 855, 782, 832), (0.7, 1.9))
for u, v in ((806, 806), (812, 856), (758, 806)):
    item("banc", u, v, face(u, v, 782, 832), (0.6, 1.9))
item("estany", 843, 703, 0, None)
SOLIDS.append(Point(xy(843, 703)).buffer(2.9))
# Quatre parterres de gespa amb vora de maó, com al plànol, i la façana amb plafons de rajola al fons
BEDS = [[(829, 677.5), (839, 669), (849.5, 662.5), (854, 670), (864.5, 683), (863, 685.5), (857, 685), (851, 679), (842, 676.5), (833, 681)],
        [(804, 700), (809, 689), (819, 686), (826.5, 688), (825, 697), (820, 705), (821, 713), (816, 715.5), (810, 712)],
        [(870, 691), (878, 694), (882, 703), (878, 712), (868, 715.5), (865.5, 712), (871, 703)],
        [(819, 725), (826, 723.5), (838, 726), (850, 723), (852, 727), (846, 739), (832, 744.5), (826, 739)]]
for b in BEDS:
    ring = px(*b)
    ITEMS.append({"k": "parterre", "x": 0, "y": 0, "z": 0, "r": 0, "p": [[r2(x), r2(y), r2(h1(x, y))] for x, y in ring]})
    SOLIDS.append(Polygon(ring))
_ga = face(877, 726.5, 843, 703)
item("facana_rajoles", 877, 726.5, _ga, (0.5, 6.6))
_gf = frame(*xy(877, 726.5), _ga)
for _s in (-1, 1):
    put("banc", _gf, 3.2, _s * 4.4, _ga + 180 - _s * 20, (0.6, 1.8), var=1)
    put("fanal", _gf, 3.4, _s * 5.6, _ga, (0.3, 0.3), var=1)
put("paperera", _gf, 9.5, 5.0, 0, (0.5, 0.5))
item("estany_oques", 783.3, 742.4, GEESE_R, None, z=Z_GEESE)
item("font_jordi", 768.5, 708.5, 165.0, (0.9, 0.9))
item("fanal", 862, 800, 180, (0.3, 0.3))
item("bust", 863, 291, face(863, 291, 830, 296), (0.7, 0.7), var=0)
item("dalmau", 787, 914, face(787, 914, 855, 878), (1.3, 1.3))
put("capelleta", _li, 4.4, 6.0, LIONS_R, (0.9, 0.9))
item("torxa", 762, 630, face(762, 630, 790, 690), (1.1, 1.1))
item("serveis", 588, 662, face(588, 662, 640, 690), (4.2, 15.0))
item("casa", 640, 588, face(640, 588, 668, 610), (4.0, 7.0))
item("torre", 640, 520, 0, (3.6, 3.6))
for u, v in ((666, 566), (690, 566)):
    item("picnic", u, v, 40, (1.6, 1.8))

# Espais de joc: la terrassa de baix (1 a 5 anys) i la de dalt (6 a 12), units pel tobogan tubular
item("multijoc", 838, 452, face(838, 452, 850, 520), (5.2, 9.0))
top, bottom = xy(853, 466), xy(872, 503)
ITEMS.append({"k": "tub", "x": r2(top[0]), "y": r2(top[1]), "z": r2(h1(*xy(850, 460)) + 2.3), "r": 0, "to": [r2(bottom[0]), r2(bottom[1]), r2(h1(*bottom) + 0.35)]})
SOLIDS.append(LineString([top, bottom]).buffer(0.6))
item("casetajoc", 868, 528, face(868, 528, 850, 500), (2.6, 3.4))
item("gronxador", 806, 578, face(806, 578, 826, 600), None)
item("molla", 838, 552, 30, (0.4, 0.9), c=0)
item("molla", 828, 562, 80, (0.4, 0.9), c=1)
item("balanci", 896, 505, 20, (0.6, 2.6))
item("cistella", 794, 480, face(794, 480, 810, 500), None)
item("castell", 292, 84, face(292, 84, 300, 118), (4.4, 9.4))
item("gronxador", 214, 122, 60, None, var=1)
item("dinosaure", 250, 118, face(250, 118, 290, 140), (2.4, 5.0))
item("molla", 236, 144, 10, (0.4, 0.9), c=2)
item("font", 300, 128, 200, (0.5, 0.5))
for u, v, r in ((880, 560, 130), (840, 590, 130), (800, 610, 130), (788, 440, 330), (900, 470, 140), (330, 118, 230), (200, 150, 30)):
    item("banc", u, v, r, (0.6, 1.9))
def pickets(pts):
    line = LineString(px(*pts))
    n = max(1, round(line.length / 2.0))
    ITEMS.append({"k": "estacada", "x": 0, "y": 0, "z": 0, "r": 0, "p": [[r2(p.x), r2(p.y), r2(h1(p.x, p.y))] for p in (line.interpolate(i / n, normalized=True) for i in range(n + 1))]})
    SOLIDS.append(line.buffer(0.15, cap_style="flat"))
pickets([(767, 492), (790, 428), (825, 398)])
pickets([(768, 600), (752, 568)])
pickets([(790, 600), (930, 484)])
pickets([(168, 128), (182, 106), (236, 62), (292, 28), (322, 28), (345, 60), (352, 82), (340, 98), (296, 130)])
pickets([(284, 139), (244, 174), (226, 176), (200, 156), (176, 146)])

# Pati de l'Ós
item("porxo", 387, 224, face(370, 209, 402, 236), None)
_c = xy(387, 224); _a = math.radians(face(370, 209, 402, 236))
_loc = lambda f, s: (_c[0] + math.cos(_a) * f - math.sin(_a) * s, _c[1] + math.sin(_a) * f + math.cos(_a) * s)
for s in (-4.5, -2.7, -0.9, 0.9, 2.7, 4.5):
    SOLIDS.append(Point(_loc(-0.6, s)).buffer(0.3))
rail([(347, 226), (358, 205), (384, 186), (408, 182), (428, 191)])
item("escultura", 332, 346, face(332, 346, 350, 330), (1.4, 1.4), var=1)
item("escultura", 342, 363, face(342, 363, 330, 385), (1.4, 1.4), var=0)
for u, v in ((352, 262), (372, 152), (620, 330)):
    item("paperera", u, v, 0, (0.5, 0.5))
for u, v in ((646, 344), (646, 370)):
    item("contrafort", u, v, 0.0, (3.4, 1.3), top=r2(h1(*xy(626, v)) - 0.6))
for u, v, r in ((470, 420, 40), (520, 330, 200), (560, 410, 60), (600, 300, 250), (500, 280, 270)):
    item("banc", u, v, r, (0.6, 1.9))
for u, v in ((430, 330), (560, 360), (610, 260), (470, 470), (330, 300), (250, 400), (720, 230), (800, 330), (850, 262)):
    item("fanal", u, v, 0, (0.3, 0.3))
for u, v in ((330, 170), (360, 160), (400, 160), (350, 190)):
    item("picnic", u, v, 30, (1.6, 1.8))
item("retol", 746, 388, face(746, 388, 775, 395), (0.3, 1.0))
# La Pedrera: estany al fons de l'antiga pedrera
POND = Polygon(px((106, 372), (76, 373), (56, 384), (46, 404), (50, 428), (66, 442), (111, 444), (102, 410)))
flat(None, 38.2, list(POND.buffer(0.6, join_style="mitre").exterior.coords))
ITEMS.append({"k": "bassa", "x": 0, "y": 0, "z": 38.75, "r": 0, "p": [[r2(x), r2(y)] for x, y in POND.exterior.coords[:-1]], "i": [r2(v) for v in xy(84, 408)]})
SOLIDS.append(POND)
# Obra del 2025: mur clar al fons, tanca de castanyer i passera de fusta amb tres graons
_back = LineString(px((112, 369), (75, 370), (53, 381.5), (42.5, 403), (46.5, 430), (64.5, 446), (113, 448)))
for _s in np.arange(0, _back.length, 0.7):
    _q, _r = _back.interpolate(_s), _back.interpolate(min(_s + 0.1, _back.length))
    _l = _q.distance(_r) or 1
    _nx, _ny = -(_r.y - _q.y) / _l, (_r.x - _q.x) / _l
    if Point(_q.x + _nx, _q.y + _ny).distance(POND) > Point(_q.x - _nx, _q.y - _ny).distance(POND):
        _nx, _ny = -_nx, -_ny
    CUTS.append((_q.x + _nx * 0.25, _q.y + _ny * 0.25, 38.2))
    CUTS.append((_q.x - _nx * 0.2, _q.y - _ny * 0.2, min(max(h1(_q.x - _nx * 1.2, _q.y - _ny * 1.2), 38.4), 39.8)))
CUT_ZONE = CUT_ZONE.union(_back.buffer(0.45))
WALLS.append({"k": "clar", "t": 0.3, "p": [[r2(q.x), r2(q.y), 37.6, 39.95] for q in (_back.interpolate(i / 22, normalized=True) for i in range(23))], "b": 0, "c": 0})
SOLIDS.append(_back.buffer(0.3))
_pa = frame(*xy(112, 408), 0)
rail([_pa(0, 9.2), _pa(0, 1.2)], True, "castanyer"); rail([_pa(0, -1.2), _pa(0, -9.2)], True, "castanyer")
put("passera", _pa, 0, 0, 0, None)
SOLIDS.append(Polygon([_pa(0.3, 1.2), _pa(0.3, -1.2), _pa(-0.5, -1.2), _pa(-0.5, 1.2)]))
for i in range(16):
    a = math.radians(100 + i * 11)
    item("roca", 84 + 47 * math.cos(a) + rng.uniform(-3, 3), 408 - 44 * math.sin(a) + rng.uniform(-3, 3), rng.uniform(0, 360), None, s=r2(rng.uniform(0.9, 1.9)))
item("banc", 160, 380, 270, (0.6, 1.9)); item("banc", 240, 420, 90, (0.6, 1.9))
# Porta de l'avinguda del Parc i pilars
item("pilar", 978, 452, 0, (0.7, 0.7)); item("pilar", 1000, 474, 0, (0.7, 0.7))

# Làpida del Pati de l'Ós: al mur de contenció, de cara a les escales
_p = xy(637.6, 380)
SHELTER_OUT = {"x": SHELTER[0], "y": SHELTER[1], "z": SHELTER_Z, "r": SHELTER_R, "half": SHELTER_HALF, "len": SHELTER_LEN,
               "boards": [[r2(x), r2(y), r2(h1(x, y)), r] for x, y, r in ((90.9, 382.3, -112), (86.4, 380.6, -75))]}
for x, y, _, r in SHELTER_OUT["boards"]:
    SOLIDS.append(Point(x, y).buffer(0.35))
for _i, _w in enumerate(SHELTER_WALLS):
    ledge(_w[1:-1] + [LineString(_w).interpolate(LineString(_w).length - 0.5).coords[0]] if _i == 0 else [LineString(_w).interpolate(0.5).coords[0]] + _w[1:], side=-1)
SLAB = {"x": r2(_p[0] + 0.27), "y": r2(_p[1]), "z": r2(h1(_p[0] + 1.8, _p[1]))}

# ---------------------------------------------------------------- terra pintat
def rings(geom, tol=0.12):
    geom = geom.intersection(REGION.buffer(1)).simplify(tol)
    out = []
    for g in getattr(geom, "geoms", [geom]):
        if g.geom_type == "Polygon" and g.area > 0.5:
            out.append([[r2(c) for p in r.coords[:-1] for c in p] for r in (g.exterior, *g.interiors)])
    return out
plan_poly = lambda k: unary_union([Polygon(p["ext"], p["forats"]).buffer(0) for p in PLAN["superficies"][k]])

osm = ET.parse(ROOT / "blender/data/calella_osm.osm").getroot()
_ll = lambda n: (math.radians(float(n.get("lon")) - 2.65833) * 6378137 * math.cos(math.radians(41.61375)), math.radians(float(n.get("lat")) - 41.61375) * 6378137)
nodes = {n.get("id"): _ll(n) for n in osm.iter("node")}
ways = []
for w in osm.iter("way"):
    if any(t.get("k") == "highway" and t.get("v") in ("path", "footway", "track") for t in w.iter("tag")):
        pts = [nodes[n.get("ref")] for n in w.iter("nd") if n.get("ref") in nodes]
        if len(pts) > 1 and LineString(pts).intersects(REGION):
            ways.append(LineString(pts))
PLAN_AREA = Polygon(px((0, 0), (1000, 0), (1000, 760), (500, 760), (0, 760)))
wild = unary_union([w.difference(PLAN_AREA.buffer(-3)) for w in ways]).buffer(1.1)
SAULO = unary_union([plan_poly("cami"), wild, LineString([(-20, 261), (-18.5, 278), (-19.7, 294)]).buffer(1.2)]).buffer(0)
HARD = unary_union([Polygon(px((612, 968), (693, 1003), (700, 1035), (560, 1100), (490, 1130), (470, 990), (600, 912), (640, 905))),
                    Polygon(px(*LANDING)), Polygon(px((346, 232), (362, 206), (386, 190), (424, 192), (436, 226), (418, 246), (382, 268))),
                    Polygon(px((362, 345), (388, 332), (402, 352), (378, 364))), Polygon(px((900, 905), (945, 888), (840, 950), (825, 948))),
                    Polygon([_li(-0.2, 3.2), _li(3.4, 4.7), _li(5.6, 4.7), _li(5.6, -4.7), _li(3.4, -4.7), _li(-0.2, -3.2)]),
                    Polygon([(-24, 252.5), (-20.6, 251), (1.2, 218.6), (8, 210.5), (30, 214), (22, 246), (-12, 262)])])
PLAY = [Polygon(px((762, 490), (842, 432), (826, 414), (841, 405), (868, 428), (780, 501))), Polygon(px((775, 585), (912, 470), (922, 482), (784, 598))),
        Polygon(px((170, 128), (186, 106), (240, 62), (296, 27), (338, 40), (354, 80), (340, 100), (292, 134), (244, 174), (224, 176)))]
FOREST = REGION.difference(SAULO).difference(HARD)
PAINT = [["sauló", rings(SAULO)], ["dur", rings(HARD)], ["joc", rings(unary_union(PLAY[:2]))], ["sorra", rings(PLAY[2])],
         ["vivaces", rings(plan_poly("vivaces"))], ["verd", rings(unary_union([plan_poly("entapissant"), plan_poly("arbust")]).difference(GEESE_POLY.buffer(0.3)))],
         ["maó", rings(MIRANDA.intersection(REGION))]]

# ---------------------------------------------------------------- arbres
# espècie: (alçada de la base de la capçada, alçada de la capçada, radi), per a escala 1
SHAPES = {"pi": (6.2, 2.9, 3.6), "platan": (4.0, 5.2, 3.2), "xiprer": (0.7, 8.2, 1.0), "alzina": (2.3, 4.5, 3.3), "tipuana": (3.4, 3.2, 3.0),
          "lledoner": (3.0, 4.6, 2.9), "olivera": (1.6, 2.6, 1.9), "arbre_amor": (2.2, 3.8, 2.4), "llorer": (0.9, 3.0, 1.5)}
TREES = []
solid_u = unary_union(SOLIDS + [z for _, _, z in STAIR_ZONES])
def tree(k, x, y, s, name=None):
    z = h1(x, y)
    b, c, r = SHAPES[k]
    TREES.append([k, r2(x), r2(y), r2(z), r2(z + b * s), r2(z + (b + c) * s), r2(r * s)])
    SOLIDS.append(Point(x, y).buffer(0.3))
HOLE = unary_union([Polygon(px((620, 700), (700, 660), (705, 780), (650, 790)))])
for k, x, y in PLAN["arbres"]:
    p = Point(x, y)
    if not REGION.buffer(-1).contains(p) or solid_u.distance(p) < 0.35:
        continue
    if k == "altre":        # el plànol no en diu l'espècie: es dedueix de les fotografies de cada racó
        u, v = (x - TX) / A, (TY - y) / A
        k = "olivera" if v > 830 and u > 745 else "llorer" if v > 850 else "lledoner" if u < 720 and v > 600 else "alzina" if v < 440 else "llorer"
    tree(k, x, y, rng.uniform(0.85, 1.15) * (1.12 if k == "pi" else 1))
for k, x, y, s in (("pi", 30.5, 327.3, 1.5), ("alzina", 61.7, 395.3, 1.9), ("arbre_amor", 33.7, 331.4, 1.2), ("arbre_amor", 39.1, 334.1, 1.2)):   # Catàleg AIL 2018
    TREES[:] = [t for t in TREES if math.hypot(t[1] - x, t[2] - y) > 3]
    tree(k, x, y, s)
forest_in = FOREST.buffer(-1.4).difference(solid_u.buffer(1.0)).difference(Polygon([(-24, 250), (56, 300), (60, 262), (8, 205)]))
minx, miny, maxx, maxy = forest_in.bounds
spots = [(t[1], t[2]) for t in TREES]
tries = 0
WILD_TREES = 270
while tries < 20000 and WILD_TREES:
    tries += 1
    x, y = rng.uniform(minx, maxx), rng.uniform(miny, maxy)
    if not forest_in.contains(Point(x, y)) or any((a - x) ** 2 + (b - y) ** 2 < 5.4**2 for a, b in spots):
        continue
    gx, gy = h1(x + 1.5, y) - h1(x - 1.5, y), h1(x, y + 1.5) - h1(x, y - 1.5)
    if math.hypot(gx, gy) / 3 > 1.25:
        continue
    spots.append((x, y))
    tree("pi" if rng.random() < 0.64 else "alzina", x, y, rng.uniform(0.8, 1.25))
    WILD_TREES -= 1

# ---------------------------------------------------------------- malla del terra
def tin(max_error=0.11, max_points=15000):
    edge = [REGION.exterior.interpolate(d) for d in np.arange(0, REGION.exterior.length, 2.0)] + [Point(p) for p in RING]
    pts = [(p.x, p.y) for p in edge]
    pts += [(x, y) for x in np.arange(-120, 137, 14.0) for y in np.arange(212, 503, 14.0) if REGION.buffer(-2).contains(Point(x, y))]
    inner = shapely.contains_xy(REGION.buffer(-0.6), GX.ravel(), GY.ravel())
    cuts = np.array(CUTS)
    inner &= ~shapely.contains_xy(CUT_ZONE, GX.ravel(), GY.ravel())
    qx, qy, qz = GX.ravel()[inner], GY.ravel()[inner], H.ravel()[inner]
    pts = np.vstack([cuts[:, :2], pts])
    def heights(p):
        z = h_at(p[:, 0], p[:, 1])
        z[:len(cuts)] = cuts[:, 2]
        return z
    while True:
        z = heights(pts)
        d = Delaunay(pts)
        s = d.find_simplex(np.c_[qx, qy])
        tr = d.transform[s]
        bc = np.einsum("ijk,ik->ij", tr[:, :2], np.c_[qx, qy] - tr[:, 2])
        w = np.c_[bc, 1 - bc.sum(1)]
        err = np.abs((z[d.simplices[s]] * w).sum(1) - qz)
        err[s < 0] = 0
        bad = np.argsort(-err)
        bad = bad[err[bad] > max(max_error, err.max() * 0.4)]
        if err.max() <= max_error or len(pts) > max_points:
            break
        seen, add = set(), []
        for i in bad:                 # un punt per triangle i volta
            if s[i] in seen:
                continue
            seen.add(s[i])
            add.append((qx[i], qy[i]))
        pts = np.vstack([pts, add])
    # La boca del refugi queda oberta: sense triangles entre el terra del passadís i el talús de sobre
    mouth = Polygon([_sh(0.12, SHELTER_HALF + 0.12), _sh(0.12, -SHELTER_HALF - 0.12), _sh(-0.36, -SHELTER_HALF - 0.12), _sh(-0.36, SHELTER_HALF + 0.12)])
    keep = [t for t in d.simplices if REGION.buffer(0.02).contains(Point(pts[t].mean(0))) and not mouth.contains(Point(pts[t].mean(0)))]
    print(f"   terra: {len(pts)} punts, {len(keep)} triangles, error màxim {err.max():.2f} m")
    # Sota els graons el terra dibuixat baixa una mica: si no, treu el cap per cada esglaó
    z = heights(pts)
    for line, w, _ in STAIR_ZONES:
        z[shapely.contains_xy(line.buffer(w / 2 + 0.2, cap_style="flat"), pts[:, 0], pts[:, 1])] -= 0.3
    return pts, z, np.array(keep)
P, PZ, TRIS = tin()
# totes les cares mirant amunt
cross = (P[TRIS[:, 1], 0] - P[TRIS[:, 0], 0]) * (P[TRIS[:, 2], 1] - P[TRIS[:, 0], 1]) - (P[TRIS[:, 1], 1] - P[TRIS[:, 0], 1]) * (P[TRIS[:, 2], 0] - P[TRIS[:, 0], 0])
TRIS[cross < 0] = TRIS[cross < 0][:, [0, 2, 1]]

# ---------------------------------------------------------------- col·lisions i sortida
nxf, nyf = int(NX / FINE), int(NY / FINE)
im = Image.new("1", (nxf, nyf), 0)
dr = ImageDraw.Draw(im)
cellpt = lambda p: ((p[0] - X0) / FINE - 0.5, (p[1] - Y0) / FINE - 0.5)
for g in SOLIDS:
    for q in getattr(g, "geoms", [g]):
        if q.geom_type == "Polygon" and not q.is_empty:
            dr.polygon([cellpt(p) for p in q.exterior.coords], fill=1)
bits = np.packbits(np.array(im, bool).ravel(), bitorder="little")
heights = np.round(H * 100).astype("<i2")
# Des de la cantonada de la graella: en centímetres, 16 bits només arriben a 327 m
pos = np.c_[np.round((P[:, 0] - X0) * 100), np.round(PZ * 100), np.round((Y0 - P[:, 1]) * 100)].astype("<i2")
blob = b"".join([heights.tobytes(), pos.tobytes(), TRIS.astype("<u2").tobytes(), bits.tobytes()])
(ROOT / "public/data/parc_dalmau.bin").write_bytes(blob)
out = {
    "_font": "Generat per blender/build_parc_dalmau.py. Relleu: LiDAR 2021-2023 © ICGC (CC BY 4.0). Plànol: Pla director del parc Dalmau, Ajuntament de Calella (2015). Camins: © OpenStreetMap contributors (ODbL). No editar a mà.",
    "_coordenades": "Metres locals: x est, y nord (z de Three.js = -y).",
    "ring": [[r2(x), r2(y)] for x, y in RING],
    "grid": {"x0": X0, "y0": Y0, "cell": CELL, "nx": NX, "ny": NY, "fine": FINE},
    "counts": {"points": len(P), "triangles": len(TRIS)},
    "paint": PAINT, "stairs": STAIRS, "walls": WALLS, "tiers": TIERS, "hedges": HEDGES, "items": ITEMS, "trees": TREES, "slab": SLAB, "shelter": SHELTER_OUT,
    "paths": [[[r2(x), r2(y)] for x, y in g.simplify(0.5).coords] for w in ways for g in getattr(w.intersection(REGION), "geoms", [w.intersection(REGION)]) if g.geom_type == "LineString" and g.length > 1],
}
f = ROOT / "public/data/parc_dalmau.json"
f.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(f"   {len(TREES)} arbres, {len(STAIRS)} escales, {len(WALLS)} murs, {len(HEDGES)} tanques, {len(ITEMS)} peces; json {f.stat().st_size / 1024:.0f} kB, bin {len(blob) / 1024:.0f} kB")
for s in STAIRS:
    L = LineString([p[:2] for p in s["p"]]).length
    print(f"   escala {s['k']}: {s['p'][0][2]:.1f} → {s['p'][-1][2]:.1f} m, {L:.1f} m, pendent {abs(s['p'][-1][2] - s['p'][0][2]) / L:.2f}")
print("   làpida", SLAB)
