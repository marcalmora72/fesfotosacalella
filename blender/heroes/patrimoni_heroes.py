#!/usr/bin/env python3
"""
Edificis de les localitzacions de patrimoni (public/data/locations.json) que encara es veien com un bloc
genèric. Cada un es fa a partir de:
  * la fitxa de l'Inventari del Patrimoni Arquitectònic de la Diputació (patrimonicultural.diba.cat):
    plantes, crugies, obertures, acabats i coronament;
  * la planta real del Catastro INSPIRE (blender/data/catastro, referència cadastral de la parcel·la);
  * els carrers d'OSM, per saber quines parets donen al carrer (hi va la façana) i quines són mitgeres.

Les fitxes no donen colors ni mides exactes: els colors i les alçades de cada planta són aproximats i estan
marcats com a provisionals a SPECS fins tenir fotos frontals.

Ús (després de polish_heroes.py; es pot executar diverses vegades, primer treu el que havia afegit):
  python blender/heroes/patrimoni_heroes.py
  node blender/heroes/optimize_heroes.mjs
  npm run build:level      # retalla els volums genèrics per les plantes noves de calella_heroes.json
"""
import json, math, os, re, sys
from pathlib import Path
import numpy as np, trimesh
from PIL import Image, ImageDraw
from shapely.geometry import LineString, MultiLineString, Point, Polygon
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "../.."))
sys.path.insert(0, os.path.dirname(HERE))
import catastro_inspire as CI  # noqa: E402

GLB = os.path.join(ROOT, "public/models/calella_heroes.glb")
JSON = os.path.join(ROOT, "public/models/calella_heroes.json")
OSM = os.path.join(ROOT, "blender/data/calella_osm.osm")
TEX = os.path.join(HERE, "tex_patrimoni")
EARTH_R = 6371000.0
SINK = 0.4
PX = 48

# colors (sRGB)
STONE = (205, 190, 160); STONE_D = (160, 144, 116)
WOOD = (96, 66, 44); WOOD_D = (66, 46, 32)
GLASS = (58, 67, 80); IRON = (40, 42, 48); TILE = (150, 82, 56)
BRICK = (170, 92, 64); BRICK_J = (214, 196, 170)
AZUL = (46, 92, 160)

# ------------------------------------------------------------------ coordenades i dades
lvl = json.load(open(os.path.join(ROOT, "public/models/calella_level.json")))
OLAT, OLON = lvl["origin"]["lat"], lvl["origin"]["lon"]
_t = lvl["terrain"]
_H = np.fromfile(os.path.join(ROOT, "public/models", _t["url"]), dtype="<i2").reshape(_t["nz"], _t["nx"]) / 100.0


def ll2g(lat, lon):
    return np.array([math.radians(lon - OLON) * EARTH_R * math.cos(math.radians(OLAT)),
                     -math.radians(lat - OLAT) * EARTH_R])


def ground(x, z):
    c = int(np.clip((x - _t["x0"]) / _t["cell"], 0, _t["nx"] - 1))
    r = int(np.clip((z - _t["z0"]) / _t["cell"], 0, _t["nz"] - 1))
    return max(float(_H[r, c]), lvl.get("seaLevel", 0.0))


_osm = open(OSM, encoding="utf-8").read()
_nodes = {m[0]: (float(m[1]), float(m[2])) for m in re.findall(r'<node id="(\d+)"[^>]*?lat="([-\d.]+)" lon="([-\d.]+)"', _osm)}
STREETS = []
for _m in re.finditer(r'<way id="\d+"[^>]*>(.*?)</way>', _osm, re.S):
    if '<tag k="highway"' in _m.group(1):
        _p = [ll2g(*_nodes[r]) for r in re.findall(r'<nd ref="(\d+)"', _m.group(1)) if r in _nodes]
        if len(_p) > 1: STREETS.append(LineString(_p))
STREETS = MultiLineString(STREETS)

_CAT = {}
for _p in CI.load_catastro_parts(Path(ROOT) / "blender/data/catastro"):
    _CAT.setdefault(_p.ref, []).append(_p)


def parcel(ref, min_floors=0):
    """Planta (unió de les parts del Catastro de la parcel·la amb prou plantes) en coordenades del joc,
    simplificada. `min_floors` deixa fora els cossos baixos del pati (garatges, coberts)."""
    U = unary_union([Polygon([ll2g(*c) for c in p.exterior]).buffer(0.05) for p in _CAT[ref] if p.floors >= min_floors])
    if U.geom_type != "Polygon": U = max(U.geoms, key=lambda g: g.area)
    U = Polygon(U.exterior).simplify(0.35)
    return U if U.exterior.is_ccw else Polygon(list(U.exterior.coords)[::-1])


# ------------------------------------------------------------------ dibuix
class Canvas:
    def __init__(self, w_m, h_m, base, seed=0, noise=4.0):
        self.w_m, self.h_m = w_m, h_m
        self.im = Image.new("RGB", (max(8, int(w_m * PX)), max(8, int(h_m * PX))), base)
        rnd = np.random.default_rng(seed)
        a = np.asarray(self.im).astype(np.float32)
        n = rnd.normal(0, noise, a.shape[:2])[..., None]
        big = rnd.normal(0, 5.0, (max(2, a.shape[0] // 24), max(2, a.shape[1] // 24)))
        big = np.asarray(Image.fromarray(big.astype(np.float32), "F").resize((a.shape[1], a.shape[0]), Image.BILINEAR))[..., None]
        self.im = Image.fromarray(np.clip(a + n + big, 0, 255).astype(np.uint8))
        self.d = ImageDraw.Draw(self.im)

    def X(self, m): return m * PX
    def Y(self, m): return self.im.height - m * PX

    def rect(self, x0, y0, x1, y1, c, outline=None, width=1):
        self.d.rectangle([self.X(x0), self.Y(y1), self.X(x1), self.Y(y0)], fill=c, outline=outline, width=width)

    def hline(self, y, c, w=2, x0=0, x1=None):
        self.d.line([self.X(x0), self.Y(y), self.X(self.w_m if x1 is None else x1), self.Y(y)], fill=c, width=w)

    def poly(self, pts, c):
        self.d.polygon([(self.X(x), self.Y(y)) for x, y in pts], fill=c)

    def arch_pts(self, cx, w, y, rise, n=24):
        return [(cx + w / 2 * t, y + rise * math.sqrt(max(0, 1 - t * t))) for t in np.linspace(-1, 1, n)]

    # --- obertures -------------------------------------------------------------------------
    def opening(self, kind, cx, y0, y1, w, frame=STONE, fw=0.14, fill=GLASS, key=None):
        """Obertura amb marc: kind = flat (llinda plana), round (mig punt), seg (rebaixat), lobed (lobulat),
        mixt (mixtilini), conop (conopial). y1 = arrencada de l'arc (o llinda)."""
        top = self._top(kind, cx, y1, w + 2 * fw)
        self.poly([(cx - w / 2 - fw, y0 - fw)] + top + [(cx + w / 2 + fw, y0 - fw)], frame)
        top = self._top(kind, cx, y1, w)
        self.poly([(cx - w / 2, y0)] + top + [(cx + w / 2, y0)], fill)
        hi = tuple(min(255, int(v * 1.3)) for v in fill)
        self.rect(cx - w / 2, y1 - (y1 - y0) * .25, cx + w / 2, y1, hi)
        self.d.line([self.X(cx), self.Y(y0), self.X(cx), self.Y(y1 + .1)], fill=frame, width=3)
        if key:   # clau de pedra destacada
            ky = max(p[1] for p in self._top(kind, cx, y1, w + 2 * fw))
            self.poly([(cx - .16, ky + .08), (cx + .16, ky + .08), (cx + .1, ky - .3), (cx - .1, ky - .3)], key)

    def _top(self, kind, cx, y, w):
        if kind == "flat": return [(cx - w / 2, y), (cx + w / 2, y)]
        if kind == "round": return self.arch_pts(cx, w, y, w / 2)
        if kind == "seg": return self.arch_pts(cx, w, y, w * .18)
        if kind == "conop":
            return [(cx - w / 2, y), (cx - w * .3, y + w * .25), (cx, y + w * .55), (cx + w * .3, y + w * .25), (cx + w / 2, y)]
        if kind == "lobed":   # tres lòbuls
            pts = []
            for k, (c0, r) in enumerate(((-w / 3, w / 6), (0, w / 6), (w / 3, w / 6))):
                lift = w * .12 if k == 1 else 0
                for a in np.linspace(math.pi, 0, 8):
                    pts.append((cx + c0 + r * math.cos(a), y + lift + r * math.sin(a)))
            return pts
        if kind == "mixt":    # mixtilini: corbes i rectes alternes
            return [(cx - w / 2, y), (cx - w / 2 + w * .12, y + w * .12), (cx - w * .22, y + w * .12),
                    (cx - w * .12, y + w * .32), (cx + w * .12, y + w * .32), (cx + w * .22, y + w * .12),
                    (cx + w / 2 - w * .12, y + w * .12), (cx + w / 2, y)]
        raise ValueError(kind)

    def door(self, kind, cx, y1, w, frame=STONE, fw=.2, key=None):
        self.opening(kind, cx, 0.02, y1, w, frame=frame, fw=fw, fill=WOOD, key=key)
        self.d.line([self.X(cx), self.Y(0), self.X(cx), self.Y(y1)], fill=WOOD_D, width=3)

    def railing(self, x0, x1, y, h=1.0, c=IRON, floral=False):
        self.rect(x0, y + h - .06, x1, y + h, c)
        self.rect(x0, y, x1, y + .05, c)
        for x in np.arange(x0, x1 + 1e-3, .12):
            self.d.line([self.X(x), self.Y(y + h), self.X(x), self.Y(y)], fill=c, width=2)
        if floral:
            for x in np.arange(x0 + .25, x1, .5):
                self.d.ellipse([self.X(x - .12), self.Y(y + .62), self.X(x + .12), self.Y(y + .38)], outline=c, width=2)

    def slab(self, x0, x1, y, c=STONE_D):
        self.rect(x0, y - .16, x1, y, c)

    # --- acabats ---------------------------------------------------------------------------
    def sgraffito(self, y0, y1, joint, course=.42, blk=1.05):
        y, k = y0, 0
        while y < y1:
            self.hline(y, joint, 2)
            for x in np.arange((blk / 2 if k % 2 else 0), self.w_m, blk):
                self.d.line([self.X(x), self.Y(min(y + course, y1)), self.X(x), self.Y(y)], fill=joint, width=2)
            y += course; k += 1

    def bricks(self, y0, y1, joint=(196, 132, 104), course=.15, blk=.42):
        """Obra vista estilitzada (filades el doble de les reals: les de 7,5 cm feien moiré de lluny)."""
        rnd = np.random.default_rng(7)
        y, k = y0, 0
        while y < y1:
            for x in np.arange(-(blk / 2 if k % 2 else 0), self.w_m, blk):
                v = int(rnd.integers(-8, 8))
                self.rect(x + .01, y + .01, x + blk - .01, y + course - .01, tuple(int(np.clip(c + v, 0, 255)) for c in BRICK))
            self.hline(y, joint, 1)
            y += course; k += 1

    def quoins(self, x0, x1, y_top, c=STONE):
        y, k = 0.0, 0
        while y < y_top:
            for x, s in ((x0, 1), (x1, -1)):
                w = .6 if k % 2 == 0 else .38
                self.rect(min(x, x + s * w), y, max(x, x + s * w), y + .36, c)
            y += .4; k += 1

    def dentils(self, y, c=STONE, h=.22):
        self.rect(0, y, self.w_m, y + .12, c)
        for x in np.arange(.05, self.w_m, .26):
            self.rect(x, y - h, x + .13, y, c)

    def imbricated(self, y):
        """Ràfec d'imbricacions de maó i rajola (nucli antic): dues filades de dents."""
        self.rect(0, y - .5, self.w_m, y, (196, 120, 90))
        for row, (yy, off) in enumerate(((y - .5, 0), (y - .25, .09))):
            for x in np.arange(-off, self.w_m, .18):
                self.poly([(x, yy + .25), (x + .18, yy + .25), (x + .09, yy)], (170, 92, 64) if row else (226, 216, 196))

    def gothic_twin(self, cx, y0, w, h, hood=True, shield=True, imposts=(140, 128, 104)):
        """Finestral gòtic coronella: dos arcs conopials lobulats sota guardapols, escut entre tots dos."""
        fw = .18
        self.rect(cx - w / 2 - fw, y0 - .2, cx + w / 2 + fw, y0 + h, STONE)
        for s in (-1, 1):
            x = cx + s * w / 4
            self.opening("conop", x, y0, y0 + h - .75, w / 2 - .12, frame=STONE, fw=.06)
            for k in range(3):   # lòbuls de l'arquet
                self.d.ellipse([self.X(x - .14 + k * .14 - .06), self.Y(y0 + h - .62), self.X(x - .14 + k * .14 + .06), self.Y(y0 + h - .74)], fill=STONE)
        self.rect(cx - .04, y0, cx + .04, y0 + h - .7, STONE)                         # mainell
        self.rect(cx - w / 2 - fw - .1, y0 - .3, cx + w / 2 + fw + .1, y0 - .18, STONE_D)    # ampit
        if hood:
            self.rect(cx - w / 2 - .3, y0 + h, cx + w / 2 + .3, y0 + h + .12, STONE_D)
            for s in (-1, 1):
                self.rect(cx + s * (w / 2 + .3) - .06, y0 + h - .55, cx + s * (w / 2 + .3) + .06, y0 + h, STONE_D)
                self.rect(cx + s * (w / 2 + .3) - .1, y0 + h - .7, cx + s * (w / 2 + .3) + .1, y0 + h - .52, imposts)
        if shield:
            self.poly([(cx - .14, y0 + h - .05), (cx + .14, y0 + h - .05), (cx + .14, y0 + h - .3), (cx, y0 + h - .45), (cx - .14, y0 + h - .3)], STONE_D)

    def balustrade(self, y0, y1, c=STONE):
        self.rect(0, y1 - .14, self.w_m, y1, c); self.rect(0, y0, self.w_m, y0 + .12, c)
        for x in np.arange(.12, self.w_m, .26):
            self.d.ellipse([self.X(x - .07), self.Y(y1 - .14), self.X(x + .07), self.Y(y0 + .12)], fill=c)


# ------------------------------------------------------------------ geometria
def mat(name, img=None, color=None, double=False):
    return trimesh.visual.material.PBRMaterial(
        name=f"Calella_Hero_{name}", baseColorTexture=img, metallicFactor=0.0, roughnessFactor=0.9,
        baseColorFactor=list(color) + [255] if color else None, doubleSided=double)


def wall(P, Q, y0, y1, img, name, normal, off=0.03, u1=1.0):
    P, Q = np.asarray(P, float) + normal * off, np.asarray(Q, float) + normal * off
    V = np.array([[P[0], y0, P[1]], [Q[0], y0, Q[1]], [Q[0], y1, Q[1]], [P[0], y1, P[1]]])
    F = np.array([[0, 1, 2], [0, 2, 3]])
    if np.dot(trimesh.Trimesh(V, F, process=False).face_normals[0][[0, 2]], normal) < 0: F = F[:, ::-1]
    return trimesh.Trimesh(V, F, process=False, visual=trimesh.visual.TextureVisuals(
        uv=np.array([(0, 0), (u1, 0), (u1, 1), (0, 1)], float), material=mat(name, img)))


def box(center, size, yaw, color, name):
    m = trimesh.creation.box(extents=size)
    m.apply_transform(trimesh.transformations.rotation_matrix(yaw, [0, 1, 0])); m.apply_translation(center)
    m.visual = trimesh.visual.TextureVisuals(material=mat(name, color=color))
    return m


def flat_roof(poly, y, color, name):
    V2 = np.array(poly.exterior.coords)[:-1]
    import mapbox_earcut as earcut
    F = earcut.triangulate_float64(V2, np.array([len(V2)], dtype=np.uint32)).reshape(-1, 3)
    V = np.array([[x, y, z] for x, z in V2])
    m = trimesh.Trimesh(V, F, process=False)
    if m.face_normals[:, 1].mean() < 0: m = trimesh.Trimesh(V, F[:, ::-1], process=False)
    m.visual = trimesh.visual.TextureVisuals(material=mat(name, color=color, double=True))
    return m


def pitched_roof(poly, front, y_eave, rise, color, name, hip=False, ov=.45):
    """Teulada a dues aigües (carener paral·lel al costat `front`) o de quatre/tres vessants (hip),
    sobre el rectangle mínim de la planta."""
    R = np.array(poly.minimum_rotated_rectangle.exterior.coords)[:4]
    # costat del rectangle més paral·lel a la façana
    fd = (front[1] - front[0]) / np.linalg.norm(front[1] - front[0])
    k = max(range(4), key=lambda i: abs(np.dot((R[(i + 1) % 4] - R[i]) / np.linalg.norm(R[(i + 1) % 4] - R[i]), fd)))
    A, B, C, D = (R[(k + j) % 4] for j in range(4))
    t = (B - A) / np.linalg.norm(B - A); s = (D - A) / np.linalg.norm(D - A)
    A, B, C, D = A - t * ov - s * ov, B + t * ov - s * ov, C + t * ov + s * ov, D - t * ov + s * ov
    mAD, mBC = (A + D) / 2, (B + C) / 2
    inset = (np.linalg.norm(D - A) / 2) if hip else 0.0
    r0, r1 = mAD + t * inset, mBC - t * inset
    ye, yr = y_eave - .15, y_eave + rise
    V = np.array([[A[0], ye, A[1]], [B[0], ye, B[1]], [C[0], ye, C[1]], [D[0], ye, D[1]], [r0[0], yr, r0[1]], [r1[0], yr, r1[1]]])
    F = [[0, 1, 5], [0, 5, 4], [2, 3, 4], [2, 4, 5], [1, 2, 5], [3, 0, 4]]
    m = trimesh.Trimesh(V, np.array(F), process=False)
    F = np.array([f if n[1] > 0 else f[::-1] for f, n in zip(F, m.face_normals)])
    return trimesh.Trimesh(V, F, process=False, visual=trimesh.visual.TextureVisuals(material=mat(name, color=color, double=True)))


def balcony_slab(P, t, n, u0, u1, y, depth, name, rail=True):
    """Llosa de balcó amb barana de forja (volum), entre u0 i u1 metres al llarg de la façana."""
    yaw = -math.atan2(t[1], t[0])
    c = P + t * (u0 + u1) / 2 + n * depth / 2
    out = [box([c[0], y - .08, c[1]], [u1 - u0, .16, depth], yaw, STONE_D, f"{name}_llosa")]
    if rail:
        rc = P + t * (u0 + u1) / 2 + n * (depth - .03)
        out.append(box([rc[0], y + 1.0, rc[1]], [u1 - u0, .05, .05], yaw, IRON, f"{name}_forja"))
        for u in np.arange(u0 + .03, u1, .14):
            bc = P + t * u + n * (depth - .03)
            out.append(box([bc[0], y + .5, bc[1]], [.025, 1.0, .025], yaw, IRON, f"{name}_forja"))
        for u in (u0 + .03, u1 - .03):
            sc_ = P + t * u + n * depth / 2
            out.append(box([sc_[0], y + 1.0, sc_[1]], [.05, .05, depth], yaw, IRON, f"{name}_forja"))
    return out


def merge_by_material(parts):
    groups = {}
    for p in parts: groups.setdefault(p.visual.material.name, []).append(p)
    out = []
    for nm, ps in groups.items():
        m = trimesh.util.concatenate(ps); m.visual = trimesh.visual.TextureVisuals(material=ps[0].visual.material)
        out.append(m)
    return out


# ------------------------------------------------------------------ façanes de cada edifici
# Cada pintor rep el Canvas ja creat (amplada = llargada de la paret) i retorna una llista de balcons 3D
# [(u0, u1, y, fondària)]. `main` = la paret del carrer principal de la fitxa.

def paint_aleix(c, L, H, main, **kw):
    """Ca l'Aleix Serra (fitxa 96398): obra vista amb pilastres que remarquen el cos central; tres obertures
    simètriques d'arc ceràmic amb claus de pedra; plafó de rajola de Sant Antoni de Pàdua a l'entrada;
    balcó del pis amb barana de forja i rajola blava i blanca; semisoterrani, PB i pis; ràfec ample."""
    c.bricks(0, H)
    c.rect(0, 0, L, 1.0, STONE_D)                          # sòcol del semisoterrani
    if not main: return []
    for x in (L * .33 - .3, L * .67 - .1):                  # pilastres del cos central
        c.rect(x, 0, x + .4, H - .3, (184, 104, 74))
    xs = [L * .17, L * .5, L * .83]
    for k, x in enumerate(xs):
        c.rect(x - .4, .25, x + .4, .75, GLASS)              # respiralls del semisoterrani
        if k == 1:
            c.door("seg", x, 3.6, 1.3, frame=(190, 110, 80), fw=.18, key=STONE)
            # plafó de rajola policroma de Sant Antoni de Pàdua amb el Nen, sobre el portal
            px0, px1, py0, py1 = x - .45, x + .45, 3.95, 4.75
            for i, xx in enumerate(np.arange(px0, px1 - 1e-3, .15)):
                for j, yy in enumerate(np.arange(py0, py1 - 1e-3, .16)):
                    edge = i == 0 or j == 0 or xx + .15 > px1 - 1e-3 or yy + .16 > py1 - 1e-3
                    c.rect(xx, yy, xx + .15, yy + .16, AZUL if edge else (234, 226, 204), outline=(200, 196, 186))
            c.poly([(x - .17, 4.12), (x + .17, 4.12), (x + .1, 4.5), (x - .1, 4.5)], (122, 84, 56))   # hàbit
            c.d.ellipse([c.X(x - .07), c.Y(4.62), c.X(x + .07), c.Y(4.48)], fill=(226, 196, 160))
            c.d.ellipse([c.X(x + .04), c.Y(4.46), c.X(x + .16), c.Y(4.34)], fill=(232, 204, 170))  # el Nen
            c.d.ellipse([c.X(x - .11), c.Y(4.68), c.X(x + .11), c.Y(4.46)], outline=(214, 176, 70), width=2)
        else:
            c.opening("seg", x, 1.6, 3.4, 1.0, frame=(190, 110, 80), fw=.18, key=STONE)
        c.opening("seg", x, 5.15, 7.0, 1.0, frame=(190, 110, 80), fw=.18, key=STONE)
    # balcó corregut: rajola blava i blanca escacada a la llosa
    for i, x in enumerate(np.arange(L * .1, L * .9, .2)):
        c.rect(x, 4.85, x + .2, 5.05, AZUL if i % 2 else (238, 236, 230))
    c.railing(L * .1, L * .9, 5.05, floral=True)
    c.rect(0, H - .3, L, H, (200, 120, 90))
    return [(L * .1, L * .9, 5.05, .7)]


def paint_menuts(c, L, H, main, **kw):
    """Cal Menuts (fitxa 96517): PB amb portal de garatge; pis amb dues finestres d'arc lobulat sobre un balcó
    corregut de forja amb motius florals, decoració vegetal; coronament de sis arcs lobulats cecs sobre
    mènsules i cornisa amb balustrada d'obra. Arrebossat i pintat."""
    base = (226, 212, 186)
    c.rect(0, 0, L, .5, (196, 182, 156))
    if not main: return []
    c.door("flat", L * .5, 2.8, 2.6, frame=(206, 190, 160), fw=.2)   # portal de garatge (reforma)
    c.rect(0, 3.55, L, 3.75, (196, 160, 120))               # franja floral en relleu
    for x in np.arange(.2, L, .45):
        c.d.ellipse([c.X(x - .1), c.Y(3.72), c.X(x + .1), c.Y(3.58)], fill=(150, 120, 90))
    for x in (L * .3, L * .7):
        c.opening("lobed", x, 4.1, 6.0, 1.15, frame=(208, 186, 150), fw=.2)
        for k in range(5):                                   # decoració vegetal damunt l'arc
            a = math.pi * (k + .5) / 5
            c.d.ellipse([c.X(x + .9 * math.cos(a) - .09), c.Y(6.45 + .45 * math.sin(a) + .09),
                         c.X(x + .9 * math.cos(a) + .09), c.Y(6.45 + .45 * math.sin(a) - .09)], fill=(120, 132, 90))
    c.railing(L * .12, L * .88, 4.1, floral=True)
    # coronament: sis arcs lobulats cecs sobre mènsules, cornisa i balustrada
    for k in range(6):
        x = L * (k + .5) / 6
        c.opening("lobed", x, H - 1.9, H - 1.55, min(1.0, L / 7), frame=(208, 186, 150), fw=.1, fill=(204, 188, 160))
        c.rect(x - L / 12 - .05, H - 2.05, x - L / 12 + .08, H - 1.75, (180, 160, 128))
    c.rect(0, H - 1.0, L, H - .85, (208, 186, 150))
    c.balustrade(H - .85, H, c=(212, 196, 166))
    return [(L * .12, L * .88, 4.1, .6)]


def paint_pedemonte(c, L, H, main, **kw):
    """Can Pedemonte (C. Sant Josep 16, fitxa 96340): cantonera, PB + 2 pisos + golfes; obertures d'arc
    mixtilini; balcons correguts sobre mènsules amb barana de forja; esgrafiat que imita carreus; carreus
    falsos a la cantonada; golfes amb quatre porxets de mig punt; cornisa de dentells i ràfec amb cabirons."""
    c.sgraffito(.6, H - .6, (196, 178, 146))
    c.rect(0, 0, L, .6, (190, 174, 146))
    c.quoins(0, L, H - .6)
    balc = []
    n = max(2, int(round(L / 3.0)))
    xs = np.linspace(L / (2 * n), L - L / (2 * n), n)
    for k, x in enumerate(xs):
        if main and k == n // 2: c.door("mixt", x, 2.9, 1.5, frame=STONE, key=STONE_D)
        elif main: c.opening("mixt", x, 1.0, 2.8, 1.0)
        else: c.door("mixt", x, 2.8, 1.2)                    # portals de la façana de Jovara
        c.opening("mixt", x, 4.3, 6.3, .95)
        c.opening("mixt", x, 7.7, 9.4, .9)
    c.railing(L * .08, L * .92, 4.3); balc.append((L * .08, L * .92, 4.3, .65))
    if main:
        c.railing(xs[n // 2] - .8, xs[n // 2] + .8, 7.7); balc.append((xs[n // 2] - .8, xs[n // 2] + .8, 7.7, .55))
    for x in np.linspace(L * .2, L * .8, 4):                 # golfes: porxets de mig punt
        c.opening("round", x, H - 2.0, H - 1.3, .55, fw=.1)
    c.dentils(H - .55)
    return balc


def paint_dalmau(c, L, H, main, **kw):
    """Can Dalmau (fitxa 96399): cantonera amb xamfrà; PB i pis, coberta plana; PB d'arcs de mig punt i pis de
    llinda plana, tot motllurat; a ponent tres balconeres amb balcons sobre mènsules; cornisa de dentells i
    volada amb un petit frontó de balustrada; esgrafiat que imita carreus."""
    c.sgraffito(.6, H - 1.2, (196, 180, 150))
    c.rect(0, 0, L, .6, (188, 172, 144))
    balc = []
    n = max(1, int(round(L / 3.2)))
    xs = np.linspace(L / (2 * n), L - L / (2 * n), n)
    for x in xs:
        c.opening("round", x, .9, 2.9, 1.0, frame=(226, 214, 190), fw=.16)
        if main:
            c.opening("flat", x, 4.2, 6.6, .95, frame=(226, 214, 190), fw=.16, fill=GLASS)
            c.railing(x - .7, x + .7, 4.2); balc.append((x - .7, x + .7, 4.2, .55))
        else:
            c.opening("flat", x, 4.8, 6.6, .9, frame=(226, 214, 190), fw=.16)
    c.dentils(H - 1.25)
    c.rect(0, H - 1.1, L, H - .95, (226, 214, 190))
    c.balustrade(H - .95, H, c=(230, 220, 198))
    if main and L > 6:                                        # petit frontó amb balustrada
        c.rect(L / 2 - 1.6, H - .95, L / 2 + 1.6, H, (230, 220, 198))
    return balc


RENDER = (232, 222, 200); RENDER_D = (212, 200, 176)


def paint_galceran(c, L, H, main, **kw):
    """Can Galceran / Can Giol (fitxa 95564): cantonera de planta quadrada, PB + pis + golfes, teulada a dues
    aigües; eix central amb portal de mig punt dovellat, finestral coronella conopial amb arquets lobulats,
    guardapols i matacà al damunt, lleons rampants amb escut; finestra gòtica més petita a l'eix lateral;
    golfes amb finestres conopials; arrebossat de calç amb restes d'esgrafiat de carreus; carreus a les
    cantonades; ràfec d'imbricacions."""
    c.sgraffito(4.2, H - .5, (214, 204, 184), course=.45, blk=1.0)
    c.rect(0, 0, L, 4.2, RENDER)
    c.quoins(0, L, H - .5)
    c.imbricated(H)
    if not main:
        for x in np.linspace(L * .25, L * .75, 2):
            c.opening("flat", x, 1.2, 2.6, .8)
            c.opening("flat", x, 5.0, 6.6, .85)
        c.opening("conop", L * .5, 8.0, 8.7, .6, fw=.1)
        return []
    cx = L * .5
    c.door("round", cx, 2.5, 1.6, fw=.45)
    for k in range(13):
        a = math.pi * k / 12
        c.d.line([c.X(cx + .8 * math.cos(a)), c.Y(2.5 + .8 * math.sin(a)), c.X(cx + 1.25 * math.cos(a)), c.Y(2.5 + 1.25 * math.sin(a))], fill=STONE_D, width=2)
    c.gothic_twin(cx, 5.0, 1.7, 2.1)
    for s in (-1, 1):   # lleons rampants que sostenen l'escut
        c.poly([(cx + s * .22, 7.0), (cx + s * .45, 7.0), (cx + s * .4, 7.3), (cx + s * .28, 7.35)], (170, 152, 118))
    c.rect(cx - 1.2, 7.5, cx + 1.2, 7.9, STONE_D)       # matacà (volum a part)
    xl = L * .18 if L > 6 else L * .2
    c.gothic_twin(xl, 5.3, 1.0, 1.6, shield=False, imposts=(150, 136, 110))
    c.opening("flat", xl, 1.3, 2.7, .9)
    for x in (xl, L * .82):
        c.opening("conop", x, 8.0, 8.7, .6, fw=.1)
    return []


def paint_basart(c, L, H, main, **kw):
    """Can Basart (fitxa 96133): entre mitgeres, PB + 2 pisos, 3 crugies; dos eixos d'obertures de llinda plana
    de pedra amb balcons de forja (el de sobre l'entrada, el més destacat); esgrafiat geomètric de rombes entre
    les obertures dels pisos (s. XIX); la crugia de la dreta, d'un altre edifici, arrebossada i amb una sola
    finestra de pedra al primer pis; ràfec d'imbricacions; teulada a dues aigües."""
    c.rect(0, 0, L, 4.0, RENDER)
    c.imbricated(H)
    if not main: return []
    xr = L * .72                                           # crugia de la dreta: arrebossada
    for yy in np.arange(4.2, H - .6, .7):                  # esgrafiat de rombes
        for x in np.arange(.2, xr - .3, .7):
            c.poly([(x, yy + .35), (x + .35, yy + .7), (x + .7, yy + .35), (x + .35, yy)], (206, 194, 168))
    c.rect(xr, 4.0, L, H - .5, RENDER_D)
    balc = []
    for k, x in enumerate((L * .18, L * .48)):
        if k == 0: c.door("flat", x, 2.8, 1.3)
        else: c.opening("flat", x, 1.0, 2.7, 1.0)
        for y, w in ((4.4, 1.0 if k else 1.15), (7.6, .9)):
            c.opening("flat", x, y, y + 2.1, w)
            bw = 1.9 if (k == 0 and y < 5) else 1.4
            c.railing(x - bw / 2, x + bw / 2, y); balc.append((x - bw / 2, x + bw / 2, y, .7 if bw > 1.5 else .5))
    c.door("flat", L * .86, 2.7, 1.0, frame=RENDER_D)
    c.opening("flat", L * .86, 4.8, 6.4, .8)
    return balc


def paint_llort(c, L, H, main, **kw):
    """Can Llort (fitxa 95566): casa gòtica reformada al s. XX; en queda el finestral coronella del primer pis:
    dos arcs conopials amb arquets lobulats sota guardapols, impostes amb màscares i escut amb dos angelets.
    La resta (obertures, alçada, coberta) no surt a la fitxa: arrebossat llis, provisional."""
    c.rect(0, 0, L, .5, RENDER_D)
    if not main: return []
    c.door("flat", L * .25, 2.6, 1.1, frame=RENDER_D)
    c.opening("flat", L * .72, 1.2, 2.5, 1.0, frame=RENDER_D)
    c.gothic_twin(L * .55, 4.3, 1.8, 2.2)
    for s in (-1, 1):   # angelets que sostenen l'escut
        c.d.ellipse([c.X(L * .55 + s * .3 - .08), c.Y(6.35), c.X(L * .55 + s * .3 + .08), c.Y(6.2)], fill=(214, 204, 180))
    c.opening("flat", L * .16, 4.6, 6.1, .8, frame=RENDER_D)
    return []


def paint_rodona(c, L, H, main, **kw):
    """Can Rodona (fitxa 95736): casal del s. XVI reformat, cantonera, 3 crugies, PB + pis + golfes, dues aigües;
    portal d'arc rebaixat dovellat; al pis tres finestres gòtiques (les dels costats d'arc carpanell lobulat
    sobre mènsules amb caps, la central amb guardapols); golfes amb galeria de quatre obertures d'arc rebaixat i
    una finestra lobulada; arrebossat i pintat; ràfec d'imbricacions."""
    c.rect(0, 0, L, .5, RENDER_D)
    c.imbricated(H)
    if not main:
        for x in np.linspace(L * .25, L * .75, 2):
            c.opening("flat", x, 1.2, 2.6, .8); c.opening("flat", x, 4.8, 6.4, .85)
        return []
    xs = (L * .2, L * .5, L * .8)
    c.door("seg", xs[1], 2.6, 1.7, fw=.4)
    for k in range(11):
        t = -1 + 2 * k / 10
        c.d.line([c.X(xs[1] + 1.25 * t), c.Y(2.6 + .55 * math.sqrt(max(0, 1 - t * t))), c.X(xs[1] + 1.25 * t * .7), c.Y(2.6 + .2)], fill=STONE_D, width=2)
    for x in (xs[0], xs[2]):
        c.opening("flat", x, 1.1, 2.6, .9)
        c.opening("lobed", x, 4.5, 6.2, 1.1, fw=.2)
        for s in (-1, 1): c.rect(x + s * .7 - .1, 6.0, x + s * .7 + .1, 6.3, (150, 136, 110))   # mènsules amb caps
    c.opening("flat", xs[1], 4.5, 6.3, 1.0, fw=.2)
    c.rect(xs[1] - .85, 6.5, xs[1] + .85, 6.62, STONE_D)                                      # guardapols
    for s in (-1, 1): c.rect(xs[1] + s * .85 - .06, 6.0, xs[1] + s * .85 + .06, 6.62, STONE_D)
    for x in np.linspace(L * .14, L * .66, 4):                                               # galeria de les golfes
        c.opening("seg", x, H - 1.6, H - .85, .8, frame=RENDER_D, fw=.1)
    c.opening("lobed", L * .86, H - 1.6, H - .9, .7, fw=.1)
    return []


def paint_quadras(c, L, H, main, corner=None, **kw):
    """Can Quadras (fitxa 96248): historicista, cantonera, PB + 2 pisos, coberta plana; PB amb llindes planes
    d'arrebossat, pisos amb marcs de pedra, eixos simètrics; grans balcons al primer pis sobre mènsules
    decorades amb barana de forja; fris floral en relleu a nivell de forjat, garlandes sobre les finestres del
    primer pis i mènsules sota els ampits del segon; cornises motllurades; a la cantonada, capelleta neogòtica
    amb Sant Josep i el Nen (1952)."""
    c.rect(0, 0, L, .5, RENDER_D)
    for y in (4.2, 7.9):
        c.rect(0, y - .15, L, y + .1, STONE)
        for x in np.arange(.3, L, .55):
            c.d.ellipse([c.X(x - .1), c.Y(y + .05), c.X(x + .1), c.Y(y - .12)], fill=(200, 184, 150))
    c.rect(0, H - 1.0, L, H - .75, STONE); c.rect(0, H - .3, L, H, STONE)
    n = max(1, int(round(L / 3.0)))
    xs = np.linspace(L / (2 * n), L - L / (2 * n), n)
    balc = []
    for k, x in enumerate(xs):
        if main and k == n // 2: c.door("flat", x, 3.0, 1.4, frame=RENDER_D)
        else: c.opening("flat", x, 1.0, 3.0, 1.1, frame=RENDER_D, fw=.2)
        c.opening("flat", x, 4.5, 6.8, 1.0)
        for j in range(5):   # garlanda de fulles
            c.d.ellipse([c.X(x - .5 + j * .25 - .09), c.Y(7.25), c.X(x - .5 + j * .25 + .09), c.Y(7.05)], fill=(176, 166, 120))
        c.opening("flat", x, 8.4, 10.2, .9)
        for s in (-1, 1): c.rect(x + s * .35 - .07, 8.0, x + s * .35 + .07, 8.25, STONE_D)
        if main or k == n // 2:
            bw = 1.8 if main else 1.3
            c.railing(x - bw / 2, x + bw / 2, 4.5); balc.append((x - bw / 2, x + bw / 2, 4.5, .8 if main else .55))
    if corner is not None:   # capelleta neogòtica de cantonada amb Sant Josep i el Nen
        u = min(max(corner, .9), L - .9)
        c.opening("conop", u, 4.6, 6.4, .9, frame=(214, 200, 170), fw=.18, fill=(118, 102, 84))
        c.rect(u - .12, 4.7, u + .12, 5.9, (232, 224, 206)); c.d.ellipse([c.X(u - .1), c.Y(6.15), c.X(u + .1), c.Y(5.92)], fill=(232, 224, 206))
        c.rect(u + .14, 4.7, u + .28, 5.3, (232, 224, 206))
        c.poly([(u - .7, 6.9), (u + .7, 6.9), (u, 7.8)], (214, 200, 170))   # pinacle
    return balc


def paint_liro(c, L, H, main, **kw):
    """Can Liro, seu del Museu-Arxiu (fitxa 95975): casa pairal de dos cossos units al s. XVII; PB, pis i golfes;
    dues aigües amb el carener paral·lel a la façana; sis eixos simètrics d'obertures de llinda plana de pedra
    carejada, menys el portal de mig punt dovellat; ràfec d'imbricacions amb mènsules del matacà antic al
    dessota; arrebossat i pintat."""
    c.rect(0, 0, L, .5, RENDER_D)
    c.imbricated(H)
    if not main: return []
    xs = np.linspace(L / 12, L - L / 12, 6)
    for k, x in enumerate(xs):
        if k == 2:
            c.door("round", x, 2.4, 1.5, fw=.45)
            for j in range(13):
                a = math.pi * j / 12
                c.d.line([c.X(x + .75 * math.cos(a)), c.Y(2.4 + .75 * math.sin(a)), c.X(x + 1.2 * math.cos(a)), c.Y(2.4 + 1.2 * math.sin(a))], fill=STONE_D, width=2)
        else:
            c.opening("flat", x, 1.1, 2.6, .85)
        c.opening("flat", x, 4.6, 6.4, .9)
        c.opening("flat", x, H - 1.9, H - 1.0, .6, fw=.1)
    for x in np.linspace(L * .35, L * .65, 4):   # mènsules de l'antic matacà
        c.rect(x - .12, H - .85, x + .12, H - .5, STONE_D)
    return []


def paint_mainegre(c, L, H, main, **kw):
    """Can Mainegre (fitxa 96136): cantonera, 3 crugies, PB + pis, dues aigües; façana del Raval amb portal de
    mig punt dovellat i, al damunt, finestra de llinda de pedra amb una creu a la llinda; una altra finestra de
    pedra amb balcó de forja; ràfec d'imbricacions; façana de la Bruguera amb portal de carros d'arc rebaixat
    amb guardarodes i cornisa motllurada; arrebossat amb carreus a les cantonades."""
    c.rect(0, 0, L, .5, RENDER_D)
    c.quoins(0, L, H - .5)
    if main:
        c.imbricated(H)
        x = L * .35
        c.door("round", x, 2.3, 1.4, fw=.42)
        c.opening("flat", x, 4.4, 5.9, .85)
        c.rect(x - .04, 6.0, x + .04, 6.25, (120, 104, 84)); c.rect(x - .12, 6.09, x + .12, 6.16, (120, 104, 84))   # creu
        c.opening("flat", L * .75, 4.4, 6.1, .9); c.railing(L * .75 - .7, L * .75 + .7, 4.4)
        c.opening("flat", L * .75, 1.2, 2.5, .8, frame=RENDER_D)
        return [(L * .75 - .7, L * .75 + .7, 4.4, .55)]
    c.rect(0, H - .4, L, H, STONE)                                          # cornisa motllurada
    c.door("seg", L * .4, 2.6, 2.4, fw=.3)
    for s in (-1, 1): c.rect(L * .4 + s * 1.35 - .12, 0, L * .4 + s * 1.35 + .12, .5, STONE_D)   # guardarodes
    for x in (L * .3, L * .7): c.opening("flat", x, 4.4, 5.9, .8, frame=RENDER_D)
    return []


def paint_marre(c, L, H, main, **kw):
    """Can Marrè (fitxa 96400, Jeroni Martorell): noucentista, PB + 2 pisos, coberta de quatre vessants; PB amb
    dues balconeres i porta d'arc rebaixat de pedra amb clau i pilastres; primer pis amb quatre finestres de
    llinda amb frontons sobre pilastres i fris central, balcó corregut de balustrada; segon pis amb cinc
    finestres de mig punt amb clau; ràfec sobre mènsules; arrebossat i pintat."""
    c.rect(0, 0, L, .5, RENDER_D)
    if not main:
        for x in np.linspace(L * .3, L * .7, 2):
            c.opening("flat", x, 4.6, 6.2, .8, frame=RENDER_D); c.opening("round", x, 8.2, 9.4, .7)
        return []
    xs5 = np.linspace(L * .12, L * .88, 5)
    c.door("seg", xs5[2], 2.9, 1.4, fw=.25, key=STONE_D)
    for x in (xs5[1], xs5[3]):   # dues balconeres
        c.opening("flat", x, .5, 2.8, 1.0)
    for x in (xs5[0], xs5[1], xs5[3], xs5[4]):
        c.opening("flat", x, 4.6, 6.6, .95)
        c.poly([(x - .75, 6.75), (x + .75, 6.75), (x, 7.2)], STONE)          # frontó
        for s in (-1, 1): c.rect(x + s * .62 - .07, 4.5, x + s * .62 + .07, 6.75, STONE)
    c.rect(xs5[2] - .7, 5.2, xs5[2] + .7, 6.4, (214, 196, 160))              # fris central
    c.balustrade(4.0, 5.0, c=STONE)
    for x in xs5: c.opening("round", x, 8.0, 9.2, .8, key=STONE_D)
    for x in np.arange(.3, L, .7): c.rect(x - .1, H - .55, x + .1, H - .25, STONE_D)
    c.rect(0, H - .25, L, H, STONE)
    return []   # el balcó corregut és de balustrada (pintada), no de forja


# Escola Pia: colors i ritme de les fotos de l'usuari (Street View 2015-2025 i fotos del 2012-2023)
EP_OCHRE = (236, 198, 138); EP_OCHRE_D = (222, 182, 122); EP_RED = (196, 86, 52); EP_PLINTH = (214, 170, 112)
EP_BLIND = (214, 196, 160)
EP_BAY = 3.4       # separació de les finestres
EP_TILE = 3 * EP_BAY


def _ep_window(c, x, y0, y1, w=1.05, bars=False):
    c.rect(x - w / 2 - .2, y0 - .2, x + w / 2 + .2, y1 + .2, EP_RED)               # marc gruixut vermell
    c.rect(x - w / 2, y0, x + w / 2, y1, EP_BLIND)                                 # persiana enrotllable
    for k in range(1, int((y1 - y0) / .12)):
        c.hline(y0 + k * .12, (196, 176, 140), 1, x - w / 2, x + w / 2)
    if bars:
        c.rect(x - w / 2, y0, x + w / 2, y1, (70, 62, 54))
        for xx in np.arange(x - w / 2 + .08, x + w / 2, .14): c.rect(xx - .02, y0, xx + .02, y1, (150, 140, 120))
        for yy in (y0 + .4, y1 - .4): c.rect(x - w / 2, yy - .02, x + w / 2, yy + .02, (150, 140, 120))


def _ep_scallops(c, x0, x1, y, pitch=.9, depth=.5):
    """Fris d'arcuacions cegues vermelles (lambrequí) de la cornisa."""
    c.rect(x0, y, x1, y + .28, EP_RED)
    for k in range(int((x1 - x0) / pitch) + 1):
        cx = x0 + k * pitch + pitch / 2
        if cx > x1: break
        c.d.pieslice([c.X(cx - pitch / 2), c.Y(y + depth / 2), c.X(cx + pitch / 2), c.Y(y - depth / 2 - .02)], 0, 180, fill=EP_RED)
        c.d.ellipse([c.X(cx - pitch / 2 + .07), c.Y(y + depth / 2 - .07), c.X(cx + pitch / 2 - .07), c.Y(y - depth / 2 + .05)], fill=c._base)


def paint_escola(c, L, H, main, church=False, **kw):
    """Escola Pia de Calella (fitxa 96172; C. Sant Pere 120, la fitxa diu 12), segons la fitxa i les fotos de
    l'usuari: estuc ocre, lesenes cada tres eixos, sòcol més fosc, marcs gruixuts vermells, franges
    vermelles a l'altura dels ampits, tres plantes de finestres (les de baix amb reixa) i, sota la cornisa,
    un fris d'arcuacions cegues vermelles amb finestretes d'arc de mig punt a cada eix. L'església (cos
    central perpendicular) té la façana a Sant Pere: llis sense franges, rosassa de pedra de dotze pètals,
    rètol «Escola Pia Calella», portal de mig punt de pedra amb arquivoltes i columnetes i porta de fusta.
    El frontó triangular que sobresurt de la cornisa és geometria a part (vegeu `church_gable`)."""
    c._base = EP_OCHRE
    c.rect(0, 0, L, 1.2, EP_PLINTH)
    cx, half = L / 2, 5.0
    in_ch = (lambda x: church and abs(x - cx) < half + .2)
    for y in (4.75, 8.95):                                                         # franges dels ampits
        for x0, x1 in ([(0, cx - half), (cx + half, L)] if church else [(0, L)]):
            c.rect(x0, y - .08, x1, y + .1, EP_RED)
    for x in np.arange(0, L + .01, EP_TILE):                                       # lesenes
        if in_ch(x): continue
        c.rect(x - .32, 1.2, x + .32, H - .9, EP_OCHRE_D)
        c.d.line([c.X(x + .32), c.Y(1.2), c.X(x + .32), c.Y(H - .9)], fill=(206, 166, 110), width=2)
    for x in np.arange(EP_BAY / 2, L, EP_BAY):
        if in_ch(x) or in_ch(x - .6) or in_ch(x + .6): continue
        _ep_window(c, x, 1.7, 3.7, bars=True)
        _ep_window(c, x, 5.5, 7.6)
        _ep_window(c, x, 9.6, 11.4, w=.95)
        c.opening("round", x, 12.1, 12.55, .5, frame=EP_RED, fw=.06, fill=(44, 40, 38))   # finestreta del fris
    _ep_scallops(c, 0, L, H - .95)
    c.rect(0, H - .35, L, H, EP_RED)                                               # cornisa
    if church:
        c.rect(cx - half - .45, 1.2, cx - half + .2, H - .95, EP_OCHRE_D)          # lesenes de l'església
        c.rect(cx + half - .2, 1.2, cx + half + .45, H - .95, EP_OCHRE_D)
        for y in np.arange(1.6, H - 1.2, .55):                                     # carreuat pintat, molt suau
            c.hline(y, (228, 190, 132), 1, cx - half + .25, cx + half - .25)
        r, yc = 1.75, 9.6                                                          # rosassa
        c.d.ellipse([c.X(cx - r - .35), c.Y(yc + r + .35), c.X(cx + r + .35), c.Y(yc - r - .35)], fill=(196, 184, 160))
        c.d.ellipse([c.X(cx - r), c.Y(yc + r), c.X(cx + r), c.Y(yc - r)], fill=(70, 78, 92))
        for a in np.linspace(0, 2 * math.pi, 13)[:-1]:                             # dotze pètals
            px, py = cx + r * .62 * math.cos(a), yc + r * .62 * math.sin(a)
            c.d.ellipse([c.X(px - .36), c.Y(py + .36), c.X(px + .36), c.Y(py - .36)], outline=(196, 184, 160), width=4)
            c.d.line([c.X(cx + .3 * math.cos(a)), c.Y(yc + .3 * math.sin(a)), c.X(cx + r * math.cos(a)), c.Y(yc + r * math.sin(a))], fill=(196, 184, 160), width=3)
        c.d.ellipse([c.X(cx - .32), c.Y(yc + .32), c.X(cx + .32), c.Y(yc - .32)], fill=(196, 184, 160))
        try:                                                                       # rètol de lletres blaves i logo verd
            from PIL import ImageFont
            f = ImageFont.truetype("DejaVuSans-Bold.ttf", int(.62 * PX))
            c.d.text((c.X(cx - 3.3), c.Y(7.35)), "Escola Pia Calella", font=f, fill=(88, 108, 170))
        except OSError:
            c.rect(cx - 3.3, 6.75, cx + 3.6, 7.25, (88, 108, 170))
        c.poly([(cx - 4.05, 6.7), (cx - 3.85, 6.7), (cx - 3.75, 7.4), (cx - 3.55, 7.7), (cx - 3.85, 7.55), (cx - 4.05, 7.75), (cx - 4.15, 7.4)], (130, 196, 170))
        for k, (w, col) in enumerate(((3.6, (200, 190, 168)), (3.2, (176, 166, 146)), (2.8, (204, 194, 172)))):   # arquivoltes
            c.opening("round", cx, 0, 4.0, w, frame=col, fw=0, fill=col)
        c.opening("round", cx, 0, 4.0, 2.4, frame=(186, 176, 154), fw=0, fill=EP_OCHRE)            # timpà
        for sx in (-1, 1):                                                          # columnetes
            c.rect(cx + sx * 1.45 - .12, 0, cx + sx * 1.45 + .12, 3.9, (190, 180, 158))
            c.rect(cx + sx * 1.45 - .2, 3.85, cx + sx * 1.45 + .2, 4.1, (170, 160, 140))
        c.rect(cx - 1.25, 3.7, cx + 1.25, 4.0, (190, 180, 158))                    # llinda
        c.rect(cx - 1.05, 0, cx + 1.05, 3.7, (86, 56, 42))                         # porta de fusta
        c.d.line([c.X(cx), c.Y(0), c.X(cx), c.Y(3.7)], fill=(60, 40, 30), width=3)
    return []


def paint_escola_gable(c, W, h):
    """Frontó de l'església: arcuacions vermelles seguint els dos vessants, finestreta d'arc al vèrtex."""
    c._base = EP_OCHRE
    for t in np.linspace(0, 1, 40):
        for sx in (-1, 1):
            x = W / 2 + sx * (W / 2) * (1 - t); y = h * t
            c.d.pieslice([c.X(x - .4), c.Y(y - .15), c.X(x + .4), c.Y(y - .75)], 0, 180, fill=EP_RED)
    for sx in (-1, 1):
        c.d.line([c.X(W / 2 + sx * W / 2), c.Y(0), c.X(W / 2), c.Y(h)], fill=EP_RED, width=int(.35 * PX))
    c.opening("round", W / 2, h - 1.5, h - 1.0, .5, frame=EP_RED, fw=.06, fill=(44, 40, 38))


GREEN_TILE = (62, 124, 92)


# Colors presos de les fotos de Street View de l'usuari (2017 i 2023): estuc crema clar, pedra grisa de les
# cantonades i del sòcol, fusteria marró, ampits de ceràmica verda clara i ràfec marró.
CARRILET_STUCCO = (238, 230, 206); CARRILET_STONE = (196, 190, 174); CARRILET_WOOD = (104, 70, 48)
CARRILET_GREEN = (132, 196, 150); CARRILET_EAVE = (122, 82, 58)


def _carrilet_common(c, L, H, plinth=.95):
    c.rect(0, 0, L, plinth, CARRILET_STONE)                                        # sòcol de pedra
    c.quoins(0, L, H - .55, c=CARRILET_STONE)                                      # cantonades dentades
    c.rect(0, H - .45, L, H, CARRILET_EAVE)                                        # ràfec
    for x in np.arange(.06, L, .3): c.rect(x, H - .62, x + .15, H - .45, CARRILET_EAVE)


def _carrilet_window(c, cx, y0, y1, w, rail=False):
    c.opening("mixt", cx, y0, y1, w, frame=CARRILET_WOOD, fw=.1, fill=(64, 58, 54))
    for k in (1, 2): c.d.line([c.X(cx - w / 2), c.Y(y0 + (y1 - y0) * k / 3), c.X(cx + w / 2), c.Y(y0 + (y1 - y0) * k / 3)], fill=CARRILET_WOOD, width=2)
    if rail: c.railing(cx - w / 2, cx + w / 2, y0, h=.75)
    c.rect(cx - w / 2 - .2, y0 - .2, cx + w / 2 + .2, y0 - .06, CARRILET_GREEN)  # ampit de ceràmica verda


def _oculus(c, cx, cy, w=.42, h=.24):
    c.d.ellipse([c.X(cx - w / 2), c.Y(cy + h / 2), c.X(cx + w / 2), c.Y(cy - h / 2)], fill=(52, 46, 42))


def paint_biblioteca(c, L, H, main, **kw):
    """Antiga Biblioteca Popular Costa i Fornaguera, avui Escola Bressol El Carrilet (fitxa 96402, Jeroni
    Martorell, 1921-1923; biblioteca inaugurada el 1931), segons la fitxa i les fotos de l'usuari. Cos central
    de dues plantes: a la planta baixa, pòrtic de tres arcs de mig punt sobre columnes, amb reixes de forja
    a dins dels arcs, emmarcat de pedra esglaonat i una finestra estreta d'arc a cada costat; l'escut de
    Calella sobre l'arc central; al pis, tres finestres d'arc mixtilini de fusta amb ampit de ceràmica verda;
    dos òculs ovals sota el ràfec; cantonades dentades de pedra."""
    _carrilet_common(c, L, H)
    if not main:
        for x in np.arange(2.2, L - 1.4, 3.6):
            _carrilet_window(c, x, 1.5, 3.2, 1.2)
            if H > 7: _carrilet_window(c, x, 5.6, 7.3, 1.1)
        return []
    cx = L / 2
    xs = [cx - 3.1, cx, cx + 3.1]
    c.poly([(xs[0] - 1.9, .95), (xs[0] - 1.9, 3.9), (xs[0] - 1.4, 3.9), (xs[0] - 1.4, 4.35), (xs[2] + 1.4, 4.35),
            (xs[2] + 1.4, 3.9), (xs[2] + 1.9, 3.9), (xs[2] + 1.9, .95)], CARRILET_STONE)   # emmarcat esglaonat
    for x in xs:
        c.opening("round", x, .3, 2.55, 2.5, frame=CARRILET_STONE, fw=.18, fill=(118, 106, 88))    # porxo (ombra)
        c.rect(x - .55, .3, x + .55, 2.5, CARRILET_WOOD)                           # portes al fons del porxo
        c.railing(x - 1.15, x + 1.15, .3, h=1.55)                                  # reixa dins de l'arc
    for x in (xs[0] + 1.55, xs[1] + 1.55):                                         # columnes
        c.rect(x - .2, .3, x + .2, 2.55, (214, 208, 192)); c.rect(x - .3, 2.5, x + .3, 2.7, CARRILET_STONE)
    for x in (cx - 5.9, cx + 5.9):                                                 # finestres estretes del costat
        if 1.0 < x < L - 1.0:
            c.opening("round", x, 1.5, 3.0, .6, frame=CARRILET_STONE, fw=.1, fill=(64, 58, 54))
            c.rect(x - .45, 1.3, x + .45, 1.44, CARRILET_GREEN)
    c.poly([(cx - .45, 5.15), (cx + .45, 5.15), (cx + .45, 4.75), (cx, 4.45), (cx - .45, 4.75)], CARRILET_STONE)   # escut
    c.rect(cx - .28, 4.7, cx + .28, 5.05, (182, 170, 150))
    for x in (cx - 3.9, cx, cx + 3.9):
        _carrilet_window(c, x, 5.75, 7.55 + (.15 if x == cx else 0), 1.45)
    for x in (cx - 5.0, cx + 5.0): _oculus(c, x, H - 1.05)
    return []


def paint_biblioteca_ala(c, L, H, main, **kw):
    """Ales d'una planta de l'antic grup escolar (avui Escola Bressol El Carrilet), segons les fotos: al cap
    que dona a Sant Jaume, tres finestres grans d'arc mixtilini amb barana baixa de forja i ampit verd, i
    dos òculs ovals sota el ràfec; a la resta de parets, una finestra cada 3,6 m."""
    if not main or L < 4.5: return paint_biblioteca(c, L, H, False)
    _carrilet_common(c, L, H)
    for dx in (-2.6, 0, 2.6):
        _carrilet_window(c, L / 2 + dx, 1.3, 3.25, 1.55, rail=True)
    for dx in (-3.2, 3.2): _oculus(c, L / 2 + dx, H - 1.0)
    return []


SPECS = [
    # name, fitxa, coordenades de la fitxa, ref. cadastral, carrer principal, alçada a la cornisa,
    # coberta, color de base, pintor, notes del que és provisional
    dict(name="Heroi_AleixSerra", fitxa=96398, ll=(41.61478, 2.66203), ref="1972225DG7017S",
         street="Carrer De L'Església", H=8.4, roof="gable", rise=2.2, base=BRICK, paint=paint_aleix,
         prov="to del maó i del plafó de rajola"),
    dict(name="Heroi_CalMenuts", fitxa=96517, ll=(41.61319, 2.66084), ref="1870209DG7017S",
         street="Carrer de Jovara", H=9.6, roof="flat", base=(226, 212, 186), paint=paint_menuts,
         prov="colors; parcel·la triada pel veïnatge amb Can Gallostra (Jovara 158); sense el pavelló de mar"),
    dict(name="Heroi_CanPedemonte", fitxa=96340, ll=(41.61369, 2.66135), ref="1871319DG7017S",
         street="Carrer de Sant Josep", min_floors=3, H=12.4, roof="hip", rise=2.4, base=(228, 214, 186), paint=paint_pedemonte,
         prov="colors; sense el balcó de cantonada amb la columna salomònica"),
    dict(name="Heroi_CanDalmau", fitxa=96399, ll=(41.61413, 2.66313), ref="2071122DG7027S",
         street="Carrer de Jovara", H=9.2, roof="flat", base=(232, 220, 196), paint=paint_dalmau,
         prov="colors; sense el pavelló d'estiu ni la terrassa amb columnes del darrere"),
    # tanda 2: nucli antic
    dict(name="Heroi_CanGalceran", fitxa=95564, ll=(41.6133, 2.65669), ref="1470438DG7017S", min_floors=3,
         street="Plaça de l'Ajuntament", H=9.8, roof="gable", rise=2.2, base=RENDER, paint=paint_galceran,
         prov="colors i alçades de planta; el matacà va pintat"),
    dict(name="Heroi_CanBasart", fitxa=96133, ll=(41.61321, 2.65729), ref="1570002DG7017S", min_floors=2,
         street="Plaça de l'Ajuntament", H=10.6, roof="gable", rise=2.0, base=RENDER, paint=paint_basart,
         prov="colors; planta baixa (la fitxa només parla del portal)"),
    dict(name="Heroi_CanLlort", fitxa=95566, ll=(41.61267, 2.65796), ref="1570015DG7017S", min_floors=2,
         street="Carrer de Francesc Bartrina", H=7.6, roof="gable", rise=1.8, base=RENDER, paint=paint_llort,
         prov="tot menys el finestral: la fitxa només descriu la finestra gòtica"),
    dict(name="Heroi_CanRodona", fitxa=95736, ll=(41.61324, 2.65778), ref="1670101DG7017S", min_floors=3,
         street="Carrer de Francesc Bartrina", H=10.0, roof="gable", rise=2.2, base=RENDER, paint=paint_rodona,
         prov="colors i quina de les dues façanes és la principal"),
    dict(name="Heroi_CanQuadras", fitxa=96248, ll=(41.61344, 2.65832), ref="1670321DG7017S", min_floors=3,
         street="Carrer de l'Església", street2="Carrer del Romaní", H=11.6, roof="flat", base=(236, 226, 206),
         paint=paint_quadras, prov="colors; la capelleta va pintada a la façana, prop de la cantonada"),
    # tanda 3
    dict(name="Heroi_CanLiro", fitxa=95975, ll=(41.61285, 2.65729), ref="1570027DG7017S", min_floors=3,
         street="Carrer Escoles Pies", H=10.2, roof="gable", rise=2.4, base=RENDER, paint=paint_liro,
         prov="colors i alçades; posició del portal dins els sis eixos"),
    dict(name="Heroi_CanMainegre", fitxa=96136, ll=(41.61402, 2.65906), ref="1772601DG7017S",
         street="Carrer del Raval", H=7.8, roof="gable", rise=2.0, base=RENDER, paint=paint_mainegre,
         prov="colors; posició de les obertures modernes"),
    dict(name="Heroi_CanMarre", fitxa=96400, ll=(41.61451, 2.65825), ref="1672713DG7017S", min_floors=3,
         street="Carrer del Raval", H=12.0, roof="hip", rise=2.6, base=(236, 226, 204), paint=paint_marre,
         prov="colors; sense el pati amb la tanca ni l'ala del garatge"),
    # tanda 4 (desembre): Escola Pia i antiga Biblioteca Costa i Fornaguera / Escola Bressol El Carrilet
    dict(name="Heroi_EscolaPia", fitxa=96172, ll=(41.61676, 2.66189), ref="1974201DG7017S", min_floors=3,
         hull=True, all_facades=True, street_d=14.0, px=32, church_gable=True,
         street="Carrer Sant Pere", H=14.2, roof="hip", rise=1.6, base=EP_OCHRE, roof_color=(176, 92, 60), paint=paint_escola,
         tile=EP_TILE, church="west",
         prov="un sol volum al rectangle exterior del conjunt (sense els claustres, que no es veuen des del carrer, "
              "ni el cos baix de llevant); la façana de l'església va centrada a la de Sant Pere"),
    dict(name="Heroi_Biblioteca", fitxa=96402, ll=(41.61779, 2.66217), ref="1976601DG7017N", min_floors=2,
         street="Carrer de Sant Jaume", H=9.4, roof="hip", rise=2.2, base=CARRILET_STUCCO, roof_color=(178, 84, 52), ov=.8, paint=paint_biblioteca,
         prov="alçades (de les fotos, no mesurades); l'escut és simplificat"),
    dict(name="Heroi_BibliotecaAlaO", fitxa=96402, ll=(41.61779, 2.66217), ref="1976601DG7017N",
         pick=(41.617747, 2.662038), all_facades=True, tile=6.4, main_full=True,
         street="Carrer de Sant Jaume", H=5.2, roof="hip", rise=1.4, base=CARRILET_STUCCO, roof_color=(178, 84, 52), ov=.7, ridge_long=True, finial=True,
         paint=paint_biblioteca_ala,
         prov="les parets que no es veuen a les fotos (pati i darrere) i el cos baix amb pavelló del costat de llevant"),
    dict(name="Heroi_BibliotecaAlaE", fitxa=96402, ll=(41.61779, 2.66217), ref="1976601DG7017N",
         pick=(41.617902, 2.662295), all_facades=True, tile=6.4, main_full=True,
         street="Carrer de Sant Jaume", H=5.2, roof="hip", rise=1.4, base=CARRILET_STUCCO, roof_color=(178, 84, 52), ov=.7, ridge_long=True, finial=True,
         paint=paint_biblioteca_ala,
         prov="les parets que no es veuen a les fotos (pati i darrere) i el cos baix amb pavelló del costat de llevant"),
]


def street_line(name):
    out = []
    for m in re.finditer(r'<way id="\d+"[^>]*>(.*?)</way>', _osm, re.S):
        if f'<tag k="name" v="{name}"/>' in m.group(1) and '<tag k="highway"' in m.group(1):
            p = [ll2g(*_nodes[r]) for r in re.findall(r'<nd ref="(\d+)"', m.group(1)) if r in _nodes]
            if len(p) > 1: out.append(LineString(p))
    return MultiLineString(out)


def build(spec, sc, foot):
    global PX
    PX = spec.get("px", 48)   # conjunts molt llargs: menys píxels per metre perquè la textura no passi de ~2.200 px
    poly = parcel(spec["ref"], spec.get("min_floors", 0))
    if spec.get("hull"):      # conjunt al voltant de claustres: el rectangle exterior (els patis no es veuen del carrer)
        poly = poly.minimum_rotated_rectangle
        poly = poly if poly.exterior.is_ccw else Polygon(list(poly.exterior.coords)[::-1])
    # els cossos de la mateixa parcel·la que es fan després (ales) no compten: si no, el resultat depèn de l'execució anterior
    later = {s["name"] for s in SPECS[SPECS.index(spec) + 1:] if s["ref"] == spec["ref"]}
    others = [Polygon(f["solid"]) for f in foot["footprints"]
              if f["name"] != spec["name"] and f["name"] not in later and not f["name"].startswith(spec["name"] + "_mur")
              and len(f["solid"]) > 2]
    if others:   # no trepitjar cap altre edifici singular (evita cares superposades)
        cut = poly.difference(unary_union([o.buffer(.1) for o in others]))
        if cut.geom_type != "Polygon":
            if spec.get("pick"):   # cos concret d'una parcel·la amb diversos volums (p. ex. una ala)
                pk = Point(*ll2g(*spec["pick"]))
                cut = min(cut.geoms, key=lambda g: g.distance(pk))
            else:
                cut = max(cut.geoms, key=lambda g: g.area)
        poly = Polygon(cut.exterior).simplify(.2)
        poly = poly if poly.exterior.is_ccw else Polygon(list(poly.exterior.coords)[::-1])
    V2 = np.array(poly.exterior.coords)[:-1]
    ctr = np.array(poly.centroid.coords[0])
    gy = min(ground(*p) for p in V2) - SINK
    H = spec["H"]
    main_st = street_line(spec["street"])
    edges = []
    for i in range(len(V2)):
        P, Q = V2[i], V2[(i + 1) % len(V2)]
        L = float(np.linalg.norm(Q - P))
        if L < .3: continue
        t = (Q - P) / L
        n = np.array([t[1], -t[0]])
        if Polygon(V2).contains(Point(*((P + Q) / 2 + n * .2))): n = -n
        if t[0] * n[1] - t[1] * n[0] < 0: P, Q, t = Q, P, -t     # es llegeix d'esquerra a dreta des de fora
        mid = (P + Q) / 2
        # dona al carrer si n'és a prop i la paret hi mira (enfora s'hi acosta); si no, és mitgera
        d0, d3 = STREETS.distance(Point(*mid)), STREETS.distance(Point(*(mid + n * 3.0)))
        sd = spec.get("street_d", 6.5)   # recintes amb pati o tanca davant: la façana queda més enfora del carrer
        street = L > 2.0 and (spec.get("all_facades") or (d0 < sd and d3 < d0 - 0.5))
        main = street and main_st.distance(Point(*mid)) < sd + 1.5 and main_st.distance(Point(*(mid + n * 3.0))) < main_st.distance(Point(*mid)) - 0.5
        edges.append((P, Q, L, t, n, street, main))
    if not any(e[6] for e in edges):   # cap paret prou a prop del carrer de la fitxa: la més propera
        k = int(np.argmin([main_st.distance(Point(*((e[0] + e[1]) / 2))) for e in edges]))
        edges[k] = edges[k][:5] + (True, True)
    parts, balc = [], []
    for k, (P, Q, L, t, n, street, main) in enumerate(edges):
        if not street:   # mitgera: color llis, sense textura (no es veu des del carrer i pesa menys)
            m = wall(P, Q, gy, gy + H, None, f"{spec['name']}_mitgera", n)
            m.visual = trimesh.visual.TextureVisuals(material=mat(f"{spec['name']}_mitgera", color=spec.get("side", spec["base"])))
            parts.append(m)
            continue
        tile = spec.get("tile")
        ch = False
        if spec.get("church") == "west" and street:
            west = [e for e in edges if e[5] and e[4][0] < -.7]
            ch = bool(west) and (P is max(west, key=lambda e: e[2])[0])
        Lc = L if (not tile or ch or L < tile or (main and spec.get("main_full"))) else tile
        c = Canvas(Lc, H, spec["base"], seed=k * 7 + len(spec["name"]))
        kw = {}
        if main and spec.get("street2"):   # cantonada: l'extrem de la façana més a prop del segon carrer
            s2 = street_line(spec["street2"])
            kw["corner"] = 0.0 if s2.distance(Point(*P)) < s2.distance(Point(*Q)) else L
        if spec.get("church"): kw["church"] = ch
        bl = spec["paint"](c, Lc, H, main, **kw)
        os.makedirs(TEX, exist_ok=True)
        tag = "facana" if main else ("lateral" if street else "mitgera")
        nm = f"{spec['name']}_{tag}_{k}"
        c.im.save(os.path.join(TEX, nm + ".png"))
        parts.append(wall(P, Q, gy, gy + H, c.im, nm, n, u1=L / Lc))
        if street:
            for u0, u1, y, dpt in bl: balc += balcony_slab(P, t, n, u0, u1, gy + y, dpt, spec["name"])
    if spec["roof"] == "flat":
        parts.append(flat_roof(poly, gy + H - .9, (176, 150, 120), f"{spec['name']}_terrat"))
    else:
        front = max(edges, key=lambda e: (e[6], e[2]))
        fdir = (front[0], front[1])
        if spec.get("ridge_long"):   # ala llarga: el carener va de llarg encara que la façana sigui el cap curt
            R = np.array(poly.minimum_rotated_rectangle.exterior.coords)[:3]
            fdir = (R[0], R[1]) if np.linalg.norm(R[1] - R[0]) >= np.linalg.norm(R[2] - R[1]) else (R[1], R[2])
        roof = pitched_roof(poly, fdir, gy + H, spec["rise"], spec.get("roof_color", TILE), f"{spec['name']}_teulada",
                            hip=spec["roof"] == "hip", ov=spec.get("ov", .45))
        parts.append(roof)
        if spec.get("finial"):       # pinacle de terracota a l'extrem del carener que mira al carrer
            fm = (front[0] + front[1]) / 2
            top = min(roof.vertices[4:6], key=lambda v: np.hypot(v[0] - fm[0], v[2] - fm[1]))
            for h0, h1, r in ((0, .3, .2), (.3, .75, .3), (.75, .95, .12), (.95, 1.25, .07)):
                cyl = trimesh.creation.cylinder(radius=r, height=h1 - h0, sections=10)
                cyl.apply_transform(trimesh.transformations.rotation_matrix(-math.pi / 2, [1, 0, 0]))
                cyl.apply_translation([top[0], top[1] + (h0 + h1) / 2 - .05, top[2]])
                cyl.visual = trimesh.visual.TextureVisuals(material=mat(f"{spec['name']}_pinacle", color=(176, 88, 58)))
                parts.append(cyl)
    if spec.get("church_gable"):   # frontó de l'església sobre la cornisa i teulada de la nau cap endins
        ce = next(e for e in edges if e[6])
        P, Q, L, t, n = ce[0], ce[1], ce[2], ce[3], ce[4]
        W, gh, depth = 10.4, 3.0, spec.get("nave_depth", 22.0)
        A, B = P + t * (L / 2 - W / 2) + n * .03, P + t * (L / 2 + W / 2) + n * .03
        Cm = (A + B) / 2
        y0 = gy + H
        cg = Canvas(W, gh, EP_OCHRE, seed=3)
        paint_escola_gable(cg, W, gh)
        cg.im.save(os.path.join(TEX, f"{spec['name']}_fronto.png"))
        V = np.array([[A[0], y0, A[1]], [B[0], y0, B[1]], [Cm[0], y0 + gh, Cm[1]]])
        F = np.array([[0, 1, 2]])
        if np.dot(trimesh.Trimesh(V, F, process=False).face_normals[0][[0, 2]], n) < 0: F = F[:, ::-1]
        parts.append(trimesh.Trimesh(V, F, process=False, visual=trimesh.visual.TextureVisuals(
            uv=np.array([(0, 0), (1, 0), (.5, 1)], float), material=mat(f"{spec['name']}_fronto", cg.im))))
        ov = .35   # teulada de dues aigües de la nau, del frontó cap a dins
        A2, B2 = A - t * ov - n * .03, B + t * ov - n * .03
        Rr0, Rr1 = Cm - n * .03, Cm - n * depth
        V = np.array([[A2[0], y0 - .1, A2[1]], [B2[0], y0 - .1, B2[1]], [(A2 - n * depth)[0], y0 - .1, (A2 - n * depth)[1]],
                      [(B2 - n * depth)[0], y0 - .1, (B2 - n * depth)[1]], [Rr0[0], y0 + gh - .05, Rr0[1]], [Rr1[0], y0 + gh - .05, Rr1[1]]])
        F = [[0, 4, 5], [0, 5, 2], [1, 3, 5], [1, 5, 4]]
        m_ = trimesh.Trimesh(V, np.array(F), process=False)
        F = np.array([f if nn[1] > 0 else f[::-1] for f, nn in zip(F, m_.face_normals)])
        parts.append(trimesh.Trimesh(V, F, process=False, visual=trimesh.visual.TextureVisuals(material=mat(f"{spec['name']}_teula_nau", color=(176, 92, 60), double=True))))
        cb = Cm + n * .12                                                         # xemeneia / remat del vèrtex
        parts.append(box([cb[0], y0 + gh + .35, cb[1]], [.6, .7, .45], -math.atan2(t[1], t[0]), EP_RED, f"{spec['name']}_remat"))
    for i, p in enumerate(parts): sc.add_geometry(p, node_name=f"Hero_{spec['name']}_{i}", geom_name=f"Hero_{spec['name']}_{i}")
    for i, p in enumerate(merge_by_material(balc)):
        sc.add_geometry(p, node_name=f"Hero_{spec['name']}_balcons_{i}", geom_name=f"Hero_{spec['name']}_balcons_{i}")
    foot["footprints"] = [f for f in foot["footprints"] if f["name"] != spec["name"]]
    foot["footprints"].append({
        "name": spec["name"],
        "polygon": [[round(x, 2), round(z, 2)] for x, z in poly.buffer(.6, join_style=2).exterior.coords[:-1]],
        "solid": [[round(x, 2), round(z, 2)] for x, z in V2]})
    nmain = sum(e[6] for e in edges); nst = sum(e[5] for e in edges)
    PX = 48
    print(f"{spec['name']}: {poly.area:.0f} m², {len(edges)} parets ({nmain} façana principal, {nst} al carrer), "
          f"H {H} m, terra {gy + SINK:.1f} m · provisional: {spec['prov']}")


# ------------------------------------------------------------------ recinte de l'Escola Pia (tota l'illa)
# Límit de l'illa: el mur de l'escola d'OSM (way 297841669, amenity=school + barrier=wall), tirat enrere de
# la calçada igual que feia build_calella_level.py. Cada costat segons les fotos de l'usuari:
#   Sant Pere   muret arrebossat baix, pilars de maó cada 3,5 m i tanca de reixa; portal metàl·lic al xamfrà
#               de Sant Antoni (foto 11)
#   Sant Jaume  mur alt negre amb mural (versió pròpia i simplificada: l'original és obra d'un artista)
#   les Ànimes  mur alt de pedra (paredat) amb fanal de braç
#   Sant Antoni mur alt arrebossat amb una porta de servei
ROAD_W = {"motorway": 14, "trunk": 12, "primary": 11, "primary_link": 7, "secondary": 9, "tertiary": 8,
          "unclassified": 6.5, "residential": 6.5, "service": 4.5, "living_street": 6, "pedestrian": 7,
          "footway": 2.6, "cycleway": 2.4, "path": 1.8, "track": 3.0, "steps": 2.4}
EP_WALL_WAY = "297841669"
EP_SIDES = {"Carrer Sant Pere": "tanca", "Carrer de Sant Jaume": "mural", "Carrer de les Animes": "pedra",
            "Carrer de Sant Antoni": "arrebossat"}
EP_SIDE_H = {"tanca": 1.3, "mural": 5.4, "pedra": 4.8, "arrebossat": 4.0}


def ground_i(x, z):
    """Terreny interpolat (els murs llargs seguirien els esglaons de la graella de 10 m)."""
    fx, fz = (x - _t["x0"]) / _t["cell"], (z - _t["z0"]) / _t["cell"]
    c0, r0 = int(np.clip(math.floor(fx), 0, _t["nx"] - 2)), int(np.clip(math.floor(fz), 0, _t["nz"] - 2))
    u, v = np.clip(fx - c0, 0, 1), np.clip(fz - r0, 0, 1)
    h = (_H[r0, c0] * (1 - u) * (1 - v) + _H[r0, c0 + 1] * u * (1 - v) + _H[r0 + 1, c0] * (1 - u) * v + _H[r0 + 1, c0 + 1] * u * v)
    return max(float(h), lvl.get("seaLevel", 0.0))


def ep_island_ring():
    m = re.search(r'<way id="%s"[^>]*>(.*?)</way>' % EP_WALL_WAY, _osm, re.S)
    WP = Polygon([ll2g(*_nodes[r]) for r in re.findall(r'<nd ref="(\d+)"', m.group(1))]).buffer(0)
    roads = []
    for mm in re.finditer(r'<way id="(\d+)"[^>]*>(.*?)</way>', _osm, re.S):
        hw = re.search(r'<tag k="highway" v="([^"]+)"', mm.group(2))
        if not hw or hw.group(1) not in ROAD_W: continue
        pts = [ll2g(*_nodes[r]) for r in re.findall(r'<nd ref="(\d+)"', mm.group(2)) if r in _nodes]
        if len(pts) < 2: continue
        ln = LineString(pts)
        if ln.distance(WP) > 30: continue
        roads.append(ln.buffer(ROAD_W[hw.group(1)] / 2, cap_style="flat", join_style="round", quad_segs=2))
    yard = WP.difference(unary_union(roads).buffer(1.5))
    if yard.geom_type != "Polygon": yard = max(yard.geoms, key=lambda g: g.area)
    yard = Polygon(yard.exterior).simplify(.3)
    return yard if yard.exterior.is_ccw else Polygon(list(yard.exterior.coords)[::-1])


def wall_follow(P, Q, h, img, name, n, tex_w, top_flat=False, off=0.0):
    """Cara de mur que segueix el terreny (trams de ≤3 m): de 0,5 m sota terra fins a h sobre terra.
    La textura es repeteix cada `tex_w` metres al llarg del mur i cobreix exactament l'alçada h."""
    P, Q = np.asarray(P, float) + n * off, np.asarray(Q, float) + n * off
    L = float(np.linalg.norm(Q - P)); k = max(1, int(math.ceil(L / 3.0)))
    V, UV, F = [], [], []
    for i in range(k + 1):
        q = P + (Q - P) * i / k; g = ground_i(*q); u = L * i / k / tex_w
        V += [[q[0], g - .5, q[1]], [q[0], g + h, q[1]]]
        UV += [(u, -.5 / h), (u, 1.0)]
        if i: F += [[2 * i - 2, 2 * i, 2 * i + 1], [2 * i - 2, 2 * i + 1, 2 * i - 1]]
    V, F = np.array(V), np.array(F)
    if np.dot(trimesh.Trimesh(V, F, process=False).face_normals[0][[0, 2]], n) < 0: F = F[:, ::-1]
    return trimesh.Trimesh(V, F, process=False, visual=trimesh.visual.TextureVisuals(uv=np.array(UV), material=mat(name, img)))


def wall_cap(P, Q, h, thick, color, name):
    """Coronament i gruix del mur (caixa per trams, seguint el terreny)."""
    out = []
    L = float(np.linalg.norm(Q - P)); k = max(1, int(math.ceil(L / 3.0))); t = (Q - P) / L
    yaw = -math.atan2(t[1], t[0])
    for i in range(k):
        a, b = P + (Q - P) * i / k, P + (Q - P) * (i + 1) / k; c = (a + b) / 2
        g0, g1 = ground_i(*a), ground_i(*b)
        out.append(box([c[0], max(g0, g1) + h + .05, c[1]], [L / k + .02, .1, thick + .08], yaw, color, name))
    return out


def tex_mural(w, h, seed):
    """Mural propi: fons blau nit amb estels, arcs de Sant Martí i còdols de colors (inspirat en l'ambient del
    mural real de l'escola, sense copiar-lo)."""
    c = Canvas(w, h, (24, 30, 52), seed=seed, noise=2.0)
    rnd = np.random.default_rng(seed)
    for _ in range(int(w * h * 1.5)):
        x, y = rnd.uniform(0, w), rnd.uniform(0, h); r = rnd.uniform(.02, .05)
        c.d.ellipse([c.X(x - r), c.Y(y + r), c.X(x + r), c.Y(y - r)], fill=(230, 230, 240))
    c.rect(0, 0, w, 1.0, (232, 200, 120)); c.rect(0, .6, w, .9, (220, 120, 70))       # franja de terra
    bows = [(206, 64, 64), (236, 140, 60), (244, 214, 80), (96, 176, 90), (70, 130, 200), (130, 90, 170)]
    for k in range(2):
        cx, R = w * (.3 + .45 * k), h * (.62 + .1 * k)
        for i, col in enumerate(bows):
            r = R - i * .16
            c.d.arc([c.X(cx - r), c.Y(.8 + r), c.X(cx + r), c.Y(.8 - r)], 180, 360, fill=col, width=int(.16 * PX))
    pal = [(70, 140, 210), (96, 186, 96), (236, 130, 150), (240, 200, 90), (200, 200, 210), (40, 110, 180)]
    for _ in range(int(w / 2.2)):
        x, y = rnd.uniform(.5, w - .5), rnd.uniform(1.4, h - 1.0); r = rnd.uniform(.35, .8)
        pts = [(x + r * rnd.uniform(.7, 1.1) * math.cos(a), y + r * rnd.uniform(.6, 1.0) * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 7)[:-1]]
        c.poly(pts, tuple(int(v) for v in pal[rnd.integers(len(pal))]))
    return c


def tex_pedra(w, h, seed):
    """Paredat de pedra (carrer de les Ànimes)."""
    c = Canvas(w, h, (150, 118, 84), seed=seed, noise=3.0)
    rnd = np.random.default_rng(seed)
    y = 0.0
    while y < h:
        x, hh = -rnd.uniform(0, .3), rnd.uniform(.18, .32)
        while x < w:
            ww = rnd.uniform(.25, .55); v = rnd.integers(-22, 22)
            col = (int(np.clip(176 + v, 0, 255)), int(np.clip(140 + v * .9, 0, 255)), int(np.clip(98 + v * .7, 0, 255)))
            c.rect(x + .025, y + .025, x + ww - .025, y + hh - .025, col)
            x += ww
        y += hh
    c.rect(0, h - .25, w, h, (150, 136, 116))
    return c


def tex_arrebossat(w, h, seed, base=(176, 160, 136)):
    c = Canvas(w, h, base, seed=seed, noise=7.0)
    rnd = np.random.default_rng(seed)
    for _ in range(int(w)):   # taques i escorrialles
        x = rnd.uniform(0, w); c.rect(x, rnd.uniform(0, h * .5), x + rnd.uniform(.05, .4), h - .25, tuple(v - 10 for v in base))
    c.rect(0, h - .25, w, h, tuple(v - 18 for v in base))
    return c


def build_recinte_escola_pia(sc, foot):
    ring = ep_island_ring()
    V = np.array(ring.exterior.coords)[:-1]
    lines = {nm: street_line(nm) for nm in EP_SIDES}
    parts, merges, solids = [], [], []
    os.makedirs(TEX, exist_ok=True)
    texs = {}
    for kind, (w, fn) in {"mural": (26.0, tex_mural), "pedra": (6.0, tex_pedra), "arrebossat": (8.0, tex_arrebossat),
                          "tanca": (6.0, lambda w, h, s: tex_arrebossat(w, h, s, base=(150, 136, 118)))}.items():
        c = fn(w, EP_SIDE_H[kind], 11 + len(kind)); c.im.save(os.path.join(TEX, f"Heroi_EscolaPia_recinte_{kind}.png"))
        texs[kind] = (c.im, w)
    n_mur = 0
    for i in range(len(V)):
        P, Q = V[i], V[(i + 1) % len(V)]
        L = float(np.linalg.norm(Q - P))
        if L < .4: continue
        t = (Q - P) / L; n = np.array([t[1], -t[0]])
        if ring.contains(Point(*((P + Q) / 2 + n * .3))): n = -n
        mid = (P + Q) / 2
        side = min(EP_SIDES, key=lambda nm: lines[nm].distance(Point(*mid)))
        kind = EP_SIDES[side]
        h = EP_SIDE_H[kind]
        thick = .3 if kind == "tanca" else .45
        if kind == "tanca" and L < 7.0 and lines["Carrer de Sant Antoni"].distance(Point(*mid)) < 12:
            # xamfrà de Sant Antoni: portal metàl·lic gris de dues fulles (foto 11)
            yaw = -math.atan2(t[1], t[0]); g = ground_i(*mid)
            merges.append(box([mid[0], g + 1.4, mid[1]], [L - .5, 2.8, .12], yaw, (168, 172, 176), "Heroi_EscolaPia_recinte_portal"))
            for e in (P, Q):
                merges.append(box([e[0], ground_i(*e) + 1.5, e[1]], [.5, 3.0, .5], yaw, (196, 120, 72), "Heroi_EscolaPia_recinte_mao"))
            solids.append(LineString([P, Q]).buffer(.55, cap_style="flat"))
            continue
        for sgn in (1, -1):   # cares de fora i de dins (dins, color llis)
            img, tw = texs[kind]
            if sgn == 1:
                parts.append(wall_follow(P - t * 0, Q, h, img, f"Heroi_EscolaPia_recinte_{kind}", n, tw, off=thick / 2))
            else:
                m_ = wall_follow(P, Q, h, None, "Heroi_EscolaPia_recinte_dins", -n, tw, off=thick / 2)
                m_.visual = trimesh.visual.TextureVisuals(material=mat("Heroi_EscolaPia_recinte_dins", color=(190, 176, 150)))
                parts.append(m_)
        merges += wall_cap(P, Q, h, thick, (120, 110, 100) if kind != "mural" else (30, 32, 40), "Heroi_EscolaPia_recinte_coronament")
        if kind == "tanca":   # pilars de maó i reixa
            yaw = -math.atan2(t[1], t[0])
            nseg = max(1, int(round(L / 3.5)))
            for k in range(nseg + 1):
                q = P + (Q - P) * k / nseg; g = ground_i(*q)
                merges.append(box([q[0], g + 1.3, q[1]], [.48, 2.6, .48], yaw, (198, 122, 70), "Heroi_EscolaPia_recinte_mao"))
                merges.append(box([q[0], g + 2.64, q[1]], [.56, .08, .56], yaw, (150, 140, 128), "Heroi_EscolaPia_recinte_coronament"))
                if k == nseg: break
                a, b = q, P + (Q - P) * (k + 1) / nseg; seg = float(np.linalg.norm(b - a))
                g0, g1 = g, ground_i(*b); gm = max(g0, g1)
                for yy in (h + .12, h + 1.15):
                    c_ = (a + b) / 2
                    merges.append(box([c_[0], gm + yy, c_[1]], [seg - .5, .05, .05], yaw, (110, 116, 112), "Heroi_EscolaPia_recinte_reixa"))
                for u in np.arange(.35, seg - .3, .2):
                    c_ = a + (b - a) * u / seg
                    merges.append(box([c_[0], gm + h + .64, c_[1]], [.025, 1.05, .025], yaw, (110, 116, 112), "Heroi_EscolaPia_recinte_reixa"))
        if kind == "tanca" and L > 20:        # portal metàl·lic a l'extrem de Sant Antoni (foto 11)
            sa = lines["Carrer de Sant Antoni"]
            e, sgn_ = (P, 1) if sa.distance(Point(*P)) < sa.distance(Point(*Q)) else (Q, -1)
            q = e + t * sgn_ * 3.2 + n * (thick / 2 + .08); g = ground_i(*q)
            merges.append(box([q[0], g + 1.4, q[1]], [4.4, 2.8, .1], -math.atan2(t[1], t[0]), (168, 172, 176), "Heroi_EscolaPia_recinte_portal"))
        if kind == "arrebossat" and L > 20:   # porta de servei
            q = P + t * (L * .55); g = ground_i(*q)
            merges.append(box([(q + n * (thick / 2 + .03))[0], g + 1.1, (q + n * (thick / 2 + .03))[1]], [1.2, 2.2, .06],
                              -math.atan2(t[1], t[0]), (96, 104, 112), "Heroi_EscolaPia_recinte_porta"))
        if kind == "pedra" and L > 20:        # fanal de braç
            q = P + t * (L * .4) + n * (thick / 2 + .35); g = ground_i(*q)
            merges.append(box([q[0], g + h - .3, q[1]], [.28, .42, .28], 0, (40, 42, 46), "Heroi_EscolaPia_recinte_fanal"))
        solids.append(LineString([P, Q]).buffer(.55, cap_style="flat"))
        n_mur += 1
    for i, p in enumerate(parts):
        sc.add_geometry(p, node_name=f"Hero_Heroi_EscolaPia_recinte_{i}", geom_name=f"Hero_Heroi_EscolaPia_recinte_{i}")
    for i, p in enumerate(merge_by_material(merges)):
        sc.add_geometry(p, node_name=f"Hero_Heroi_EscolaPia_recinte_m{i}", geom_name=f"Hero_Heroi_EscolaPia_recinte_m{i}")
    # col·lisions: un footprint per tram (polígon d'amagar = tram + 0,6 m; sòlid = franja d'1,1 m)
    foot["footprints"] = [f for f in foot["footprints"] if not f["name"].startswith("Heroi_EscolaPia_mur")]
    for k, sp in enumerate(solids):
        foot["footprints"].append({
            "name": f"Heroi_EscolaPia_mur_{k}",
            "polygon": [[round(x, 2), round(z, 2)] for x, z in sp.buffer(.6, join_style=2).exterior.coords[:-1]],
            "solid": [[round(x, 2), round(z, 2)] for x, z in sp.exterior.coords[:-1]]})
    print(f"Recinte de l'Escola Pia: {n_mur} trams de mur ({ring.exterior.length:.0f} m de perímetre), {len(solids)} sòlids")


if __name__ == "__main__":
    sc = trimesh.load(GLB)
    foot = json.load(open(JSON))
    only = set(sys.argv[1:])            # opcional: només aquests edificis
    todo = [s for s in SPECS if (s["name"] in only) or (not only and not s.get("skip"))]
    own = re.compile(r"^Hero_(%s)_" % "|".join(s["name"] for s in todo))
    for node in list(sc.graph.nodes_geometry):
        if own.match(node): sc.graph.transforms.remove_node(node)
    for g in [g for g in sc.geometry if own.match(g)]: sc.geometry.pop(g, None)
    for s in todo: build(s, sc, foot)
    if any(s["name"] == "Heroi_EscolaPia" for s in todo): build_recinte_escola_pia(sc, foot)
    sc.export(GLB)
    json.dump(foot, open(JSON, "w"), indent=1)
    print("Desat:", GLB, os.path.getsize(GLB) // 1024, "KB")
