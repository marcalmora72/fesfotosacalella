"""Costa del far: relleu real i N-II del mirador Companys fins al límit oest del mapa.

El relleu del nivell (graella de 10 m) hi té una muntanya inventada, fins a 40 m més alta que la real, i la
costa massa a mar. Aquest script en fa una capa a part, que el joc posa a sobre en carregar
(src/world/CoastTerrain.ts), sense regenerar la ciutat:

  public/data/coast.json   mides de la graella, eix de la carretera, vies, túnels, costa i pins
  public/data/coast.bin    alçades cada 2,5 m, marques de les cel·les (0 = no tocada, 1 = 10 m, 2 = 2,5 m, +4 = nucli) i classe de terra de cada triangle

Fonts, a blender/data/costa: model del terreny LiDAR de l'ICGC (2 m, i cada 10 m a l'oest de x = -1680),
ortofoto ICGC 2025 (només la classe de terra) i OpenStreetMap (traçats). Triga uns segons:
    python blender/build_coast.py
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
import shapely
from pyproj import Transformer
from scipy.ndimage import gaussian_filter, gaussian_filter1d, map_coordinates, distance_transform_edt
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import linemerge, unary_union

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "blender" / "data" / "costa"
MODELS = ROOT / "public" / "models"
OUT = ROOT / "public" / "data"

R, LAT0, LON0 = 6378137.0, 41.61375, 2.65833
COS0 = math.cos(math.radians(LAT0))
X0, X1, Z0, Z1 = -1900, -780, 500, 1160      # múltiples de 10 respecte de la graella del nivell
CELL, SUB = 10, 4                            # cel·la del nivell i parts per costat
F = CELL / SUB
VOID = 32767
SEABED = -3.0
EAST_X, SHORE_SLOPE = -876, 0.62

OSM = json.loads((SRC / "vies_osm.json").read_text(encoding="utf-8"))["vies"]
way = lambda i: [tuple(p) for p in OSM[i]["punts"]]

# --- Relleu del joc (amb els nodes que ja corregeix src/world/terrainPatch.ts) -----------------------------
LEVEL = json.loads((MODELS / "calella_level.json").read_text(encoding="utf-8"))
T, C = LEVEL["terrain"], LEVEL["collision"]
GAME = np.fromfile(MODELS / T["url"], "<i2").reshape(T["nz"], T["nx"]) / 100
patch_src = (ROOT / "src" / "world" / "terrainPatch.ts").read_text(encoding="utf-8")
for line in patch_src.split("REAL_HEIGHTS")[1].split("};")[0].splitlines():
    head, _, tail = line.strip().partition(": [")
    if head.isdigit():
        for k, v in enumerate(tail.rstrip("],").split(",")):
            GAME[int((int(head) - T["z0"]) / 10), int((-940 + 10 * k - T["x0"]) / 10)] = float(v)
# ... i amb el relleu real de Puig de Popa i Les Torretes (build_puig_de_popa.py, que s'ha d'executar abans)
popa = json.loads((OUT / "relleu_popa.json").read_text(encoding="utf-8"))
cm = np.array([np.nan if v is None else v for v in popa["cm"]], float).reshape(popa["nz"], popa["nx"]) / 100
r0, c0 = int((popa["z0"] - T["z0"]) / 10), int((popa["x0"] - T["x0"]) / 10)
part = GAME[r0:r0 + popa["nz"], c0:c0 + popa["nx"]]
part[:] = np.where(np.isnan(cm), part, cm)
BITS = np.unpackbits(np.fromfile(MODELS / C["url"], "u1"), bitorder="little")[: C["nx"] * C["nz"]].reshape(C["nz"], C["nx"])


def game_height(x, z):
    """Interpola sobre els triangles del nivell (diagonal sud-oest → nord-est)."""
    x, z = np.asarray(x, float), np.asarray(z, float)
    fx = (x - T["x0"]) / 10
    fz = (z - T["z0"]) / 10
    i = np.clip(np.floor(fx).astype(int), 0, T["nx"] - 2)
    r = np.clip(np.ceil(fz).astype(int), 1, T["nz"] - 1)      # fila sud de la cel·la
    u, v = fx - i, r - fz
    h00, h10, h01, h11 = GAME[r, i], GAME[r, i + 1], GAME[r - 1, i], GAME[r - 1, i + 1]
    return np.where(u >= v, h00 + u * (h10 - h00) + v * (h11 - h10), h00 + v * (h01 - h00) + u * (h11 - h01))


# --- Relleu real -------------------------------------------------------------------------------------------
raw = np.load(SRC / "relleu_2m.npz")
dem = raw["dem"].astype(float) / 10
dem[dem < -900] = np.nan
hole = np.isnan(dem)
near = distance_transform_edt(hole, return_distances=False, return_indices=True)
filled = dem[tuple(near)]
TO_UTM = Transformer.from_crs(4326, 25831, always_xy=True)


def utm(x, z):
    return TO_UTM.transform(LON0 + np.degrees(np.asarray(x, float) / (R * COS0)), LAT0 - np.degrees(np.asarray(z, float) / R))


def sample(grid, x, z, order=1, cval=np.nan):
    e, n = utm(x, z)
    return map_coordinates(grid, [(n - 4605880) / 2 - 0.5, (e - 469860) / 2 - 0.5], order=order, cval=cval)


west = json.loads((SRC / "relleu_oest.json").read_text(encoding="utf-8"))
WG = np.array([[SEABED if v is None else v for v in row] for row in west["alcades"]])


def real_height(x, z):
    """Alçada real; al mar i on no hi ha dades, nan."""
    x, z = np.asarray(x, float), np.asarray(z, float)
    # Les dades s'acaben a x = -874: la sorra s'estreny fins a la costa del nivell
    x, z = np.minimum(x, EAST_X), z + (SHORE_SLOPE + 0.8) * np.maximum(0, x - EAST_X)
    a = sample(np.where(hole, -5.0, dem), x, z)
    a = np.where(a < -0.3, np.nan, a)
    inland = sample(hole.astype(float), x, z) > 0.4
    a = np.where(np.isnan(a) & inland & (sample(filled, x, z) > 3), sample(filled, x, z), a)   # forats petits
    # A l'oest de les dades de 2 m, mostres cada 10 m (es prolonguen més enllà de la vora)
    b = map_coordinates(WG, [np.clip((z - west["z0"]) / 10, 0, WG.shape[0] - 1), np.clip((x - west["x0"]) / 10, 0, WG.shape[1] - 1)], order=1)
    b = b - 0.3 * np.maximum(0, z - (west["z0"] + 10 * (WG.shape[0] - 1)))
    b = np.where(b < 0.1, np.nan, b)
    return np.where((x < -1672) | (np.isnan(a) & (x < -1660)), b, a)


# --- Eixos -------------------------------------------------------------------------------------------------
def chain(*ids):
    pts = []
    for i in ids:
        p = way(i)
        if pts and math.dist(pts[-1], p[0]) > math.dist(pts[-1], p[-1]):
            p = p[::-1]
        pts += [q for q in p if not pts or q != pts[-1]]
    return LineString(pts)


def resample(line, step):
    n = max(2, round(line.length / step) + 1)
    return np.array([line.interpolate(d).coords[0] for d in np.linspace(0, line.length, n)])


land_lane = chain("210265864", "218621628", "218621630")
sea_lane = chain("1092960695", "218621631", "218621629", "210265865")
if sea_lane.coords[0][1] > sea_lane.coords[-1][1]:
    sea_lane = LineString(list(sea_lane.coords)[::-1])
END_X = -1850
mid, gap = [], []
for p in resample(land_lane, 2.0):
    q = sea_lane.interpolate(sea_lane.project(Point(p)))
    if p[1] < 545 or p[0] < END_X + 12:
        continue
    mid.append(((p[0] + q.x) / 2, (p[1] + q.y) / 2))
    gap.append(math.dist(p, (q.x, q.y)))
# Els dos últims punts del tram que ja existeix (CompanysViewpoint.ts), perquè hi lligui sense graó
mid = [(-934.4, 518.0), (-937.2, 532.0)] + mid + [(END_X, 966.5)]
gap = [4.0, 4.0] + gap + [gap[-1]]
line = LineString(mid)
axis = resample(line, 4.0)
s_mid = np.r_[0, np.cumsum([math.dist(a, b) for a, b in zip(mid, mid[1:])])]
s_axis = np.linspace(0, line.length, len(axis))
gap = gaussian_filter1d(np.interp(s_axis, s_mid, gap), 3)
for k in (0, 1):
    axis[:, k] = np.r_[axis[:4, k], gaussian_filter1d(axis[:, k], 2)[4:]]
first = int(np.argmin(np.hypot(axis[:, 0] + 937.2, axis[:, 1] - 532)))
axis, gap = axis[first:], gap[first:]
axis[0] = (-937.2, 532.0)
bridge = Polygon([(-1568, 860), (-1568, 890), (-1650, 912), (-1650, 880)])           # viaducte del torrent de la Cabra
y = real_height(axis[:, 0], axis[:, 1])
y[shapely.contains_xy(bridge, axis[:, 0], axis[:, 1])] = np.nan
ok = ~np.isnan(y)
s = np.arange(len(axis))
y = np.interp(s, s[ok], y[ok])
y = gaussian_filter1d(y, 4)
ramp = np.clip(s / 8, 0, 1)
y = 16.5 * (1 - ramp) + y * ramp
half = np.maximum(5.0, gap / 2 + 3.2)
half[:6] = np.linspace(5.0, half[6], 6)
ROAD = np.c_[axis, y, half]
road_line = LineString(axis)

rail_all = chain("169815619", "177968647", "177968646", "210265853", "210265852")
rail_west = rail_all.intersection(shapely.box(-1880, 0, -874, 2000))
TUNNELS = [(-931.0, 552.0), (-1331.0, 799.0), (-1429.0, 836.0), (-1579.0, 886.0)]
rp = resample(rail_west, 6.0)
rail_y = np.full(len(rp), 6.6)
rail_y = np.where(rp[:, 0] > -931, np.interp(rp[:, 0], [-931, -905, -874], [6.6, 6.7, 7.7]), rail_y)
open_rail = [LineString([p for p in rp if a >= p[0] >= b]) for a, b in ((-874, -931), (-1331, -1429), (-1579, -1880))]
access = LineString(way("210265869"))
walk = [LineString(way(i)) for i in ("1285548275", "512088132", "1023989525", "218621639", "1152694462", "1454928768", "1152694460", "218621635")]

# --- Camins a peu (els dibuixa src/world/CoastPath.ts) -------------------------------------------------------
# tipus, via d'OSM i mitja amplada (m). Amplades de l'asfalt i el passeig: ortofoto; les altres, PROVISIONALS.
loop = LineString([p for p in way("218621639") if -1330 < p[0] < -1228])     # la volta de l'aparcament; la resta és la vorera
join = lambda *ids: linemerge([LineString(way(i)) for i in ids])
lookout = join("1152694462", "1454928768")
upper = join("210265871", "1200782944", "210265869")
WAYS = [
    ("asfalt", lookout, 2.6), ("asfalt", LineString(way("210265878")), 2.2), ("asfalt", upper, 1.7),
    ("llosa", loop, 1.1),
    ("terra", LineString([(-914.0, 567.5), (-915.1, 583.0)]), 1.4),   # del final del Passeig de Garbí, que ja és al nivell
    ("terra", LineString(way("210265874")), 0.9),
    ("terra", LineString(way("1152694460")), 0.8),
    ("escales", LineString(way("1023989525")), 1.0), ("escales", LineString(way("1502879080")), 0.7),
    ("escales", LineString(way("218621635")), 0.8), ("escales", LineString(way("218621633")), 0.7),
]
CAR_PARK = Polygon(way("678020590")).buffer(1.5)
TURNING = unary_union([Point(-1529, 916).buffer(7.5), Polygon(way("702609088")).buffer(1.2)])
BOARDWALK = LineString(way("512088132"))
walk += [q for _, q, _ in WAYS] + [CAR_PARK, TURNING, BOARDWALK]

# --- On mana el relleu real --------------------------------------------------------------------------------
gx = np.arange(X0, X1 + 0.1, F)
gz = np.arange(Z0, Z1 + 0.1, F)
GX, GZ = np.meshgrid(gx, gz)
P = shapely.points(GX.ravel(), GZ.ravel())
south = Polygon([*[(x, z) for x, z in axis if z > 555], (-1905, 975), (-1905, 1200), (-780, 1200), (-780, 491), (-895, 562), (-912, 566), (-925, 566)]).buffer(0)
core = unary_union([road_line.buffer(28), south, access.buffer(10), upper.buffer(9), LineString([p for p in rp if p[0] > -935 and p[0] < -900]).buffer(9)])
core = core.difference(Polygon([(-900, 0), (-900, 563), (-780, 489), (-780, 0)]))
BLEND = 38.0
dist = shapely.distance(P, core).reshape(GX.shape)
w = 1 - np.clip(dist / BLEND, 0, 1)
# Més curt cap al mirador i el passeig, que ja són al seu lloc
short = 1 - np.clip(dist / 14.0, 0, 1)
east = np.clip((GX + 960) / 15, 0, 1)
shore = 1 - np.clip(dist / 8.0, 0, 1)
east2 = np.clip((GX + 900) / 15, 0, 1)
w = (w * (1 - east) + short * east) * (1 - east2) + shore * east2
w = w * w * (3 - 2 * w)
w *= np.clip((GZ - np.where(GX > -890, 500, 520)) / 10, 0, 1)
w *= np.clip((GX + 1895) / 30, 0, 1) * np.clip((-786 - GX) / 24, 0, 1)
far = Polygon([(-1003.2, 611), (-979, 611), (-979, 635.9), (-1003.2, 635.9)])
w *= np.clip((shapely.distance(P, far).reshape(GX.shape) - 3) / 9, 0, 1)
w[w < 0.004] = 0

old = game_height(GX, GZ)
new = real_height(GX, GZ)
sea = np.isnan(new)
sea_dist = distance_transform_edt(sea) * F
new = np.where(sea, np.maximum(SEABED, -0.35 - 0.09 * sea_dist), new)
new = np.where((np.abs(GX + 893) < 16) & (np.abs(GZ - 565) < 22), np.maximum(new, 3.6), new)   # pou de desguàs sota el passeig
H = old * (1 - w) + new * w

# Camins: el terra es fa pla d'un costat a l'altre, amb la cota mitjana de l'eix
def profile(q, step=1.0, soft=2.5):
    pts = resample(q, step)
    ys = map_coordinates(H, [(pts[:, 1] - Z0) / F, (pts[:, 0] - X0) / F], order=1)
    return np.c_[pts, gaussian_filter1d(ys, soft)]


def bench(shape_dist, ys, reach):
    """Pla fins a `reach` i 1,5 m de transició."""
    k = np.clip((reach + 1.5 - shape_dist) / 1.5, 0, 1) * (w > 0.05)
    return H * (1 - k) + ys * k


paths = []
fit = shapely.contains_xy(CAR_PARK, GX, GZ)
plane = np.linalg.lstsq(np.c_[GX[fit], GZ[fit], np.ones(fit.sum())], H[fit], rcond=None)[0]
H = bench(shapely.distance(CAR_PARK, P).reshape(GX.shape), plane[0] * GX + plane[1] * GZ + plane[2], 1.0)
H = bench(shapely.distance(TURNING, P).reshape(GX.shape), gaussian_filter(H, 2.0), 1.0)
for kind, q, wide in WAYS:
    path = profile(q, soft=2.5 if kind != "asfalt" else 5)
    along = shapely.line_locate_point(q, P).reshape(GX.shape)
    H = bench(shapely.distance(q, P).reshape(GX.shape), np.interp(along, np.linspace(0, q.length, len(path)), path[:, 2]), wide + 0.9)
    paths.append((kind, q, wide))

# Calçada: el terra queda una mica per sota de l'asfalt, i sota el pont no es toca
RP = P
ds = shapely.line_locate_point(road_line, RP).reshape(GX.shape)
dr = shapely.distance(road_line, RP).reshape(GX.shape)
s_len = np.r_[0, np.cumsum(np.hypot(*np.diff(axis, axis=0).T))]
ry, rh = np.interp(ds, s_len, ROAD[:, 2]), np.interp(ds, s_len, ROAD[:, 3])
on_bridge = shapely.contains_xy(bridge, GX, GZ)
flat = (dr < rh + np.where(GZ < 546, 3.4, 2.6)) & ~on_bridge & (GZ > 531)
H = np.where(flat, ry - 0.12, H)
H = np.where(on_bridge & (dr < rh + 3.4), np.minimum(H, ry - 0.5), H)   # als caps del viaducte, per sota del tauler
# Davant del mirador (CompanysViewpoint.ts), el peu del talús de muntanya
side = -937.2 + (GZ - 532) * -0.2
H = np.where((GZ > 521) & (GZ < 533) & (GX < side) & (GX > side - 8.2), 16.42, H)
# Via: caixa plana de 5 m fora dels túnels
for piece in open_rail:
    if piece.is_empty:
        continue
    dd = shapely.distance(piece, P).reshape(GX.shape)
    H = np.where((dd < 3.4) & (w > 0.35) & (dr > rh + 2.6), np.interp(GX, rp[::-1, 0], rail_y[::-1]) - 0.35, H)

# --- Cel·les: fines a prop del que es trepitja i de la costa, i com les del nivell a la resta ---------------------
nx, nz = (X1 - X0) // CELL, (Z1 - Z0) // CELL
cells = np.zeros((nz, nx), np.uint8)
shore = shapely.boundary(shapely.unary_union([shapely.box(x - F / 2, z - F / 2, x + F / 2, z + F / 2) for x, z in zip(GX[sea & (sea_dist < 12)], GZ[sea & (sea_dist < 12)])]))
fine = unary_union([road_line.buffer(15), access.buffer(8), *[q.buffer(9) for q in open_rail if not q.is_empty], *[q.buffer(9) for q in walk], shore.buffer(6)])
slope_z, slope_x = np.gradient(H, F)
steep = np.hypot(slope_x, slope_z)
for r in range(nz):
    for c in range(nx):
        block = np.s_[r * SUB:(r + 1) * SUB + 1, c * SUB:(c + 1) * SUB + 1]
        if w[block].max() == 0:
            continue
        box = shapely.box(X0 + c * CELL, Z0 + r * CELL, X0 + (c + 1) * CELL, Z0 + (r + 1) * CELL)
        cells[r, c] = 2 if fine.intersects(box) else 1

# Els nodes de les cel·les grans (i les vores que hi toquen) van sobre els triangles de 10 m
coarse_h = H[::SUB, ::SUB].copy()


def coarse_at(r, c, u, v):
    """r, c de la cel·la; u cap a l'est i v cap al nord, de 0 a 1."""
    h00, h10, h01, h11 = coarse_h[r + 1, c], coarse_h[r + 1, c + 1], coarse_h[r, c], coarse_h[r, c + 1]
    return h00 + u * (h10 - h00) + v * (h11 - h10) if u >= v else h00 + v * (h01 - h00) + u * (h11 - h01)


for r in range(nz):
    for c in range(nx):
        if cells[r, c] == 2:
            continue
        for a in range(SUB + 1):
            for b in range(SUB + 1):
                if cells[r, c] == 1:
                    H[r * SUB + a, c * SUB + b] = coarse_at(r, c, b / SUB, 1 - a / SUB)
H = np.where(np.repeat(np.repeat(np.pad(cells, ((0, 1), (0, 1))) > 0, SUB, 0), SUB, 1)[: H.shape[0], : H.shape[1]] | (w > 0), H, old)
# A la vora del pegat, exactament les alçades del nivell
edge = np.ones(H.shape, bool)
for r in range(nz):
    for c in range(nx):
        if cells[r, c] == 0:
            edge[r * SUB:(r + 1) * SUB + 1, c * SUB:(c + 1) * SUB + 1] = False
H = np.where(edge, H, old)

# --- Classe de terra de cada triangle ---------------------------------------------------------------------------
GRASS, DRY, SAND, URBAN, ROCK, EARTH = range(6)
terra = raw["terra"]


tris = []
for r in range(nz):
    for c in range(nx):
        if cells[r, c] == 0:
            continue
        step = 1 if cells[r, c] == 2 else SUB
        for a in range(0, SUB, step):
            for b in range(0, SUB, step):
                i, j = c * SUB + b, r * SUB + a
                nw, ne, sw, se = [(gx[ii], H[jj, ii], gz[jj]) for jj, ii in ((j, i), (j, i + step), (j + step, i), (j + step, i + step))]
                tris += [(sw, se, ne), (sw, ne, nw)]
tris = np.array(tris)
normal = np.cross(tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0])
slope = np.hypot(normal[:, 0], normal[:, 2]) / np.maximum(np.abs(normal[:, 1]), 1e-6)
tx, th, tz = tris.mean(axis=1).T
seen = sample(terra, tx, tz, order=0, cval=255)
seen = np.where(tx > -1678, seen, 255)
pale = np.where(slope > 0.42, ROCK, np.where(th < 7.5, SAND, URBAN))
kind = np.select([seen == 0, seen == 4, seen == 1, seen == 2, seen == 3, seen == 5], [GRASS, GRASS, DRY, pale, URBAN, EARTH],
                 np.where((th < 4) & (slope < 0.3), SAND, np.where(slope > 0.6, ROCK, DRY)))
kind = np.where(th < 0.4, np.where(slope < 0.4, SAND, ROCK), kind)
kind = np.where((th < 3.2) & np.isin(kind, (GRASS, DRY)), SAND, kind)   # l'ortofoto es confon amb l'aigua
kind = np.where(slope > 0.95, ROCK, kind)
classes = kind.astype(np.uint8).tobytes()

# --- Paviment dels camins: retallat sobre els mateixos triangles del terreny ---------------------------------------
corridor = shapely.union_all([LineString(axis[max(0, k - 1):k + 2]).buffer(ROAD[k, 3] + (2.3 if axis[k, 0] > -1446 else 0.55), cap_style="flat") for k in range(1, len(axis) - 1)])
ribbon = lambda name: unary_union([q.buffer(wide, quad_segs=4) for kind, q, wide in WAYS if kind == name])
layers = {"asfalt": unary_union([ribbon("asfalt"), CAR_PARK, TURNING]).buffer(1).buffer(-1).difference(corridor)}
layers["llosa"] = ribbon("llosa").difference(unary_union([corridor, layers["asfalt"]]))
layers["terra"] = ribbon("terra").difference(unary_union([corridor, layers["asfalt"], layers["llosa"]]))
flat_tris = shapely.polygons(tris[:, :, [0, 2]])
tree = shapely.STRtree(flat_tris)
pavement = {}
for name, area in layers.items():
    out = []
    for piece in shapely.intersection(flat_tris[tree.query(area, predicate="intersects")], area):
        for poly in shapely.get_parts(piece):
            if poly.geom_type == "Polygon" and poly.area > 0.02:
                for t in shapely.get_parts(shapely.constrained_delaunay_triangles(poly)):
                    c = np.round(np.array(shapely.normalize(t).exterior.coords)[:3] * 10).astype(int)
                    if (c[1, 0] - c[0, 0]) * (c[2, 1] - c[0, 1]) - (c[1, 1] - c[0, 1]) * (c[2, 0] - c[0, 0]) > 0:
                        c = c[::-1]          # cara amunt
                    out += c.ravel().tolist()
    pavement[name] = out

# --- Per on es passa, a la graella d'1 m de les col·lisions --------------------------------------------------------
KEEP, OPEN, BLOCK = 0, 1, 2
cx, cz = np.meshgrid(np.arange(X0, X1) + 0.5, np.arange(Z0, Z1) + 0.5)
q = [(cz - Z0) / F, (cx - X0) / F]
h1 = map_coordinates(H, q, order=1)
w1 = map_coordinates(w, q, order=1)
sz, sx = np.gradient(gaussian_filter(h1, 0.8))
s1 = np.hypot(sx, sz)
flags = np.zeros(cx.shape, np.uint8)
inside = np.repeat(np.repeat(cells > 0, CELL, 0), CELL, 1) & (w1 > 0.02)
was = BITS[int(Z0 - C["z0"]):int(Z1 - C["z0"]), int(X0 - C["x0"]):int(X1 - C["x0"])]
CP = shapely.points(cx.ravel(), cz.ravel())
coast_old = LineString(LEVEL["coastline"])
near_old_sea = shapely.distance(coast_old, CP).reshape(cx.shape) < 6
in_old_sea = shapely.contains_xy(Polygon([*LEVEL["coastline"], (3000, 3000), (-3000, 3000)]).buffer(0), cx, cz)
near_rail = shapely.distance(LineString([(p[0], p[2]) for p in LEVEL["railPath"]]), CP).reshape(cx.shape) < 6
flags[inside & (h1 > 0.12) & (was == 1) & (near_old_sea | in_old_sea) & ~near_rail] = OPEN
flags[inside & ((h1 < 0.12) | (s1 > 1.15)) & (w1 > 0.2)] = BLOCK
for piece in open_rail:
    if not piece.is_empty and piece.coords[0][0] < -900:
        flags[inside & (shapely.distance(piece, CP).reshape(cx.shape) < 3)] = BLOCK
rd = shapely.distance(road_line, CP).reshape(cx.shape)
rs = shapely.line_locate_point(road_line, CP).reshape(cx.shape)
# Calçada i, on n'hi ha, vorera (vegeu PATH_* a CoastRoad.ts)
flags[(rd < np.interp(rs, s_len, ROAD[:, 3]) + np.where(cx > -1448, 2.6, 0.6)) & (cz > 531)] = OPEN

for kind, q, wide in WAYS:
    flags[(shapely.distance(q, CP).reshape(cx.shape) < wide + 0.4) & (cells[((cz - Z0) // CELL).astype(int), ((cx - X0) // CELL).astype(int)] > 0)] = OPEN
for area in (CAR_PARK, TURNING, BOARDWALK.buffer(1.6)):
    flags[shapely.contains_xy(area, cx, cz)] = OPEN

# --- Costa real, per a les onades, el so del mar i el plànol -----------------------------------------------------
land = (h1 > 0.05) & (cx > X0 + 25)
labels = shapely.unary_union([shapely.box(X0 + a, Z0 + r, X0 + b, Z0 + r + 1) for r in range(land.shape[0]) for a, b in
                              [(m, n) for m, n in zip(*(np.flatnonzero(np.diff(np.r_[0, land[r], 0]) == k) for k in (1, -1)))]])
main = max(labels.geoms, key=lambda g: g.area) if labels.geom_type != "Polygon" else labels
ring = np.array(main.exterior.coords)
COAST_END_Z = coast_old.intersection(shapely.LineString([(-781, 400), (-781, 700)])).y
i0 = int(np.argmin(np.hypot(ring[:, 0] + 1874, ring[:, 1] - ring[ring[:, 0] < -1868][:, 1].max())))
i1 = int(np.argmin(np.hypot(ring[:, 0] + 781, ring[:, 1] - COAST_END_Z)))
ring = np.roll(ring[:-1], -i0, axis=0)
i1 = int(np.argmin(np.hypot(ring[:, 0] + 781, ring[:, 1] - COAST_END_Z)))
a, b = ring[: i1 + 1], ring[i1:][::-1]
coast = LineString(a if a[:, 1].mean() > b[:, 1].mean() else b).simplify(1.2)
coast = np.array(coast.coords)
coast = np.c_[gaussian_filter1d(coast[:, 0], 0.7), gaussian_filter1d(coast[:, 1], 0.7)]
old_coast = [tuple(p) for p in LEVEL["coastline"]]
coastline = [p for p in old_coast if p[0] < X0 - 20] + [tuple(p) for p in coast] + [p for p in old_coast if p[0] > -781]

# --- Pins: taques fosques de l'ortofoto ------------------------------------------------------------------------
rng = np.random.default_rng(1859)
trees = []
tree_mask = sample((terra == 4).astype(float), GX, GZ, cval=0) > 0.5
cand = np.flatnonzero((tree_mask & (w > 0.25) & (H > 3) & (dr > rh + 5) & (steep < 0.9)).ravel())
rng.shuffle(cand)
clear = unary_union([*[q.buffer(4) for q in walk], LineString(way("210265870")).buffer(4), LineString(way("1454928767")).buffer(4), access.buffer(5), *[q.buffer(5) for q in open_rail if not q.is_empty]])
for k in cand:
    x, z = GX.ravel()[k] + rng.uniform(-1, 1), GZ.ravel()[k] + rng.uniform(-1, 1)
    if any((x - t[0]) ** 2 + (z - t[1]) ** 2 < 36 for t in trees) or clear.contains(Point(x, z)):
        continue
    trees.append((round(x, 1), round(z, 1), round(rng.uniform(0.75, 1.25), 2)))
    if len(trees) >= 260:
        break

# --- Escriptura ------------------------------------------------------------------------------------------------
heights = np.round(H * 100).astype("<i2")
packed = np.packbits(np.stack([flags & 1, flags >> 1], -1).ravel(), bitorder="little").tobytes()
# Bit 4: nucli, on l'alçada és del tot la real (la resta de cel·les fan la transició cap al nivell)
core_cells = np.array([[cells[r, c] > 0 and w[r * SUB:(r + 1) * SUB + 1, c * SUB:(c + 1) * SUB + 1].min() > 0.999 for c in range(nx)] for r in range(nz)])
marks = (cells + 4 * core_cells).astype(np.uint8)
blob = heights.tobytes() + marks.tobytes() + classes + packed
(OUT / "coast.bin").write_bytes(blob)
r1 = lambda a: [[round(float(v), 2) for v in p] for p in a]
json.dump({
    "atribucio": ["Institut Cartogràfic i Geològic de Catalunya (ICGC), CC BY 4.0", "© OpenStreetMap contributors (ODbL v1.0)"],
    "graella": {"x0": X0, "z0": Z0, "nx": nx, "nz": nz, "pas": CELL, "parts": SUB, "triangles": len(classes)},
    "carretera": r1(ROAD),
    "viaducte": [round(float(v), 1) for v in (s_len[shapely.contains_xy(bridge, axis[:, 0], axis[:, 1])].min(), s_len[shapely.contains_xy(bridge, axis[:, 0], axis[:, 1])].max())],
    "via": r1(np.c_[rp[:, 0], rail_y, rp[:, 1]][::-1]),
    "tunels": TUNNELS,
    "costa": r1(coastline),
    "camins": [{"tipus": kind, "mig": wide, "punts": r1(profile(q, 2.0, 0.6))} for kind, q, wide in
               [*WAYS, ("passera", BOARDWALK, 1.2), ("pont", LineString(way("210265870")), 1.0), ("pont_viaducte", LineString(way("1454928767")), 1.0)]],
    "paviment": pavement,
    "pins": trees,
}, (OUT / "coast.json").open("w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print(f"cel·les fines {int((cells == 2).sum())}, grans {int((cells == 1).sum())}, triangles {len(classes)}, {len(blob) // 1024} kB, pins {len(trees)}")
print("carretera", len(ROAD), "punts", round(s_len[-1]), "m, cotes", ROAD[:, 2].min().round(1), "a", ROAD[:, 2].max().round(1), "pendent màx.", np.abs(np.diff(ROAD[:, 2]) / 4).max().round(3), "mitja amplada", half.min().round(1), half.max().round(1))
print("costa", len(coastline))
if __name__ == "__main__" and "--imatge" in __import__("sys").argv:
    from PIL import Image
    hs = np.clip((h1 + 3) * 5, 0, 255)
    img = np.stack([hs, hs, hs], -1).astype("u1")
    img[flags == BLOCK] = img[flags == BLOCK] // 2 + np.array([110, 0, 0], "u1")
    img[flags == OPEN] = img[flags == OPEN] // 2 + np.array([0, 100, 0], "u1")
    cc = np.repeat(np.repeat(cells, CELL, 0), CELL, 1)
    img[cc == 0] = (30, 30, 60)
    for x, z in coastline:
        if X0 < x < X1 and Z0 < z < Z1:
            img[int(z - Z0), int(x - X0)] = (0, 255, 255)
    Image.fromarray(img).save("/tmp/w/costa.png")
