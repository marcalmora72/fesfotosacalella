#!/usr/bin/env python3
"""
Poliment dels edificis singulars directament sobre public/models/calella_heroes.glb (coordenades del joc),
sense haver de tornar a baixar les dades d'Overture ni regenerar els sectors.

Fa (es pot executar diverses vegades: abans de tornar-ho a fer treu el que va afegir):
  1. Mercat Municipal: el frontó del darrere (sud-oest, cap a l'aparcament de Sant Jaume) perd l'arcada
     i porta una porta de servei diferent; l'arcada queda només al frontó que mira a la plaça
     (Pl. del Primer d'Octubre / C. Sant Joan), que és l'entrada principal.
  2. Treu la torre d'aigua del Mercat: quedava al mig del carrer de Sant Jaume.
  3. Can Salvador de la Plaça (Biblioteca): façanes arrebossades i pintades (fitxa de patrimoni de la
     Diputació) en lloc de carreus; a la façana de la plaça, portal d'arc rebaixat, finestra geminada
     gòtica i mènsules del matacà a la cantonada; balcons de forja amb volum al primer pis.
  4. Can Saleta (Hostal Vell, C. Sant Jaume 225): edifici nou segons la fitxa de patrimoni: planta
     rectangular, planta baixa + pis + golfes, teulada a dues aigües amb el carener paral·lel a la façana,
     cinc obertures per planta amb llindes de pedra, entrada centrada, balcons de forja al pis i el portal
     de carros d'arc rebaixat al costat de ponent.

Després d'executar-lo: `node blender/heroes/optimize_heroes.mjs` (textures a JPEG) i `npm run build:level`
(retalla els edificis genèrics per les plantes noves de calella_heroes.json).

Ús: python3 blender/heroes/polish_heroes.py
Fonts: plantes d'OpenStreetMap (blender/data/calella_osm.osm, ODbL); descripcions de
patrimonicultural.diba.cat (fitxes de Can Saleta i Can Salvador de la Plaça). Textures dibuixades per codi.
"""
import json, math, os, re
import numpy as np, trimesh
from PIL import Image, ImageDraw, ImageFont
from shapely.geometry import MultiPoint, Polygon

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "../.."))
GLB = os.path.join(ROOT, "public/models/calella_heroes.glb")
JSON = os.path.join(ROOT, "public/models/calella_heroes.json")
OSM = os.path.join(ROOT, "blender/data/calella_osm.osm")
TEX = os.path.join(HERE, "tex_polish")
EARTH_R = 6371000.0
SINK = 0.4
PX = 48                                  # píxels per metre de les textures

# colors (sRGB)
ARREB = (232, 214, 178); ARREB_D = (206, 186, 148)          # arrebossat pintat, to ocre clar
CREAM = (240, 228, 204)
STONE = (205, 190, 160); STONE_D = (160, 144, 116)
WOOD = (96, 66, 44); WOOD_D = (66, 46, 32); GREEN = (78, 104, 80); GREEN_D = (58, 80, 60)
GLASS = (58, 67, 80); IRON = (40, 42, 48); TILE = (150, 82, 56)

# ------------------------------------------------------------------ coordenades
lvl = json.load(open(os.path.join(ROOT, "public/models/calella_level.json")))
OLAT, OLON = lvl["origin"]["lat"], lvl["origin"]["lon"]
_t = lvl["terrain"]
_H = np.fromfile(os.path.join(ROOT, "public/models", _t["url"]), dtype="<i2").reshape(_t["nz"], _t["nx"]) / 100.0


def ll2g(lat, lon):
    x = math.radians(lon - OLON) * EARTH_R * math.cos(math.radians(OLAT))
    z = -math.radians(lat - OLAT) * EARTH_R
    return np.array([x, z])


def ground(x, z):
    c = int(np.clip((x - _t["x0"]) / _t["cell"], 0, _t["nx"] - 1))
    r = int(np.clip((z - _t["z0"]) / _t["cell"], 0, _t["nz"] - 1))
    return max(float(_H[r, c]), lvl.get("seaLevel", 0.0))


_osm = open(OSM, encoding="utf-8").read()
_nodes = {m[0]: (float(m[1]), float(m[2])) for m in re.findall(r'<node id="(\d+)"[^>]*?lat="([-\d.]+)" lon="([-\d.]+)"', _osm)}


def way_ring(wid):
    m = re.search(r'<way id="%s"[^>]*>(.*?)</way>' % wid, _osm, re.S)
    pts = [ll2g(*_nodes[r]) for r in re.findall(r'<nd ref="(\d+)"', m.group(1))]
    return pts[:-1] if np.allclose(pts[0], pts[-1]) else pts


def street_points(name):
    out = []
    for m in re.finditer(r'<way id="\d+"[^>]*>(.*?)</way>', _osm, re.S):
        if f'<tag k="name" v="{name}"/>' in m.group(1) and '<tag k="highway"' in m.group(1):
            out += [ll2g(*_nodes[r]) for r in re.findall(r'<nd ref="(\d+)"', m.group(1)) if r in _nodes]
    return np.array(out)


# ------------------------------------------------------------------ dibuix
class Canvas:
    def __init__(self, w_m, h_m, base, seed=0):
        self.w_m, self.h_m = w_m, h_m
        self.im = Image.new("RGB", (max(8, int(w_m * PX)), max(8, int(h_m * PX))), base)
        rnd = np.random.default_rng(seed)
        a = np.asarray(self.im).astype(np.float32)
        n = rnd.normal(0, 4.0, a.shape[:2])[..., None]
        big = rnd.normal(0, 6.0, (max(2, a.shape[0] // 24), max(2, a.shape[1] // 24)))
        big = np.asarray(Image.fromarray(big.astype(np.float32), "F").resize((a.shape[1], a.shape[0]), Image.BILINEAR))[..., None]
        self.im = Image.fromarray(np.clip(a + n + big, 0, 255).astype(np.uint8))
        self.d = ImageDraw.Draw(self.im)

    def X(self, m): return m * PX
    def Y(self, m): return self.im.height - m * PX

    def rect(self, x0, y0, x1, y1, c, outline=None, width=1):
        self.d.rectangle([self.X(x0), self.Y(y1), self.X(x1), self.Y(y0)], fill=c, outline=outline, width=width)

    def seg_arch(self, cx, w, y_spring, rise, c):
        """Arc rebaixat (segment de cercle) entre cx-w/2 i cx+w/2."""
        pts = [(self.X(cx + w / 2 * t), self.Y(y_spring + rise * math.sqrt(max(0, 1 - t * t)))) for t in np.linspace(-1, 1, 24)]
        self.d.polygon(pts + [(self.X(cx + w / 2), self.Y(y_spring)), (self.X(cx - w / 2), self.Y(y_spring))], fill=c)

    def window(self, cx, y0, y1, w, frame=STONE, fw=0.16, fill=GLASS, shutters=GREEN):
        self.rect(cx - w / 2 - fw, y0 - fw, cx + w / 2 + fw, y1 + fw, frame)
        self.rect(cx - w / 2, y0, cx + w / 2, y1, fill)
        self.rect(cx - w / 2, y1 - (y1 - y0) * .3, cx + w / 2, y1, tuple(int(v * 1.25) for v in fill))
        self.d.line([self.X(cx), self.Y(y1), self.X(cx), self.Y(y0)], fill=frame, width=3)
        if shutters:   # porticons de llibret oberts
            for a, b in ((cx - w / 2 - fw - w * .46, cx - w / 2 - fw), (cx + w / 2 + fw, cx + w / 2 + fw + w * .46)):
                self.rect(a, y0, b, y1, shutters)
                for y in np.arange(y0 + .1, y1, .12):
                    self.d.line([self.X(a), self.Y(y), self.X(b), self.Y(y)], fill=GREEN_D, width=1)

    def door(self, cx, y1, w, fill=WOOD, frame=STONE, fw=0.22, arch_rise=0.0):
        if arch_rise:
            self.seg_arch(cx, w + 2 * fw, y1, arch_rise + fw, frame)
            self.seg_arch(cx, w, y1, arch_rise, fill)
        self.rect(cx - w / 2 - fw, 0, cx + w / 2 + fw, y1, frame)
        self.rect(cx - w / 2, 0, cx + w / 2, y1, fill)
        self.d.line([self.X(cx), self.Y(y1 + arch_rise), self.X(cx), self.Y(0)], fill=WOOD_D, width=3)
        for x in (cx - w / 4, cx + w / 4):
            self.d.line([self.X(x), self.Y(y1 - .1), self.X(x), self.Y(.1)], fill=WOOD_D, width=1)

    def dovelles(self, cx, w, y_spring, rise, n=11, c=STONE_D):
        for k in range(n + 1):
            t = -1 + 2 * k / n
            ang = math.atan2(rise * t, 1)
            x = cx + w / 2 * t; y = y_spring + rise * math.sqrt(max(0, 1 - t * t))
            self.d.line([self.X(x), self.Y(y), self.X(x + .35 * math.sin(ang)), self.Y(y + .35 * math.cos(ang))], fill=c, width=2)

    def railing(self, cx, y, w, h=1.0):
        """Barana de forja pintada (el volum de la llosa i el passamà van a part, en 3D)."""
        self.rect(cx - w / 2, y + h - .05, cx + w / 2, y + h, IRON)
        for x in np.arange(cx - w / 2, cx + w / 2 + 1e-3, .12):
            self.d.line([self.X(x), self.Y(y + h), self.X(x), self.Y(y)], fill=IRON, width=2)

    def quoins(self, x0, x1, y_top, c=STONE):
        """Cantonades de carreus alternats."""
        y, k = 0.0, 0
        while y < y_top:
            for x, s in ((x0, 1), (x1, -1)):
                w = .7 if k % 2 == 0 else .45
                self.rect(min(x, x + s * w), y, max(x, x + s * w), y + .38, c)
            y += .42; k += 1

    def save(self, name):
        os.makedirs(TEX, exist_ok=True)
        p = os.path.join(TEX, name + ".png"); self.im.save(p); return self.im


# ------------------------------------------------------------------ geometria
def mat(name, img=None, color=None, double=False):
    return trimesh.visual.material.PBRMaterial(
        name=f"Calella_Hero_{name}", baseColorTexture=img, metallicFactor=0.0, roughnessFactor=0.9,
        baseColorFactor=list(color) + [255] if color else None, doubleSided=double)


def quad(a, b, y0, y1, img, name, off=0.03, u1=1.0, normal=None):
    """Paret texturitzada sobre a→b (x, z del joc), cap a fora segons 'normal' (x, z)."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    t = (b - a) / np.linalg.norm(b - a)
    n = np.asarray(normal, float) if normal is not None else np.array([t[1], -t[0]])
    a2, b2 = a + n * off, b + n * off
    V = np.array([[a2[0], y0, a2[1]], [b2[0], y0, b2[1]], [b2[0], y1, b2[1]], [a2[0], y1, a2[1]]])
    F = np.array([[0, 1, 2], [0, 2, 3]])
    m = trimesh.Trimesh(V, F, process=False)
    if np.dot(m.face_normals[0][[0, 2]], n) < 0: F = F[:, ::-1]
    m = trimesh.Trimesh(V, F, process=False,
                        visual=trimesh.visual.TextureVisuals(uv=np.array([(0, 0), (u1, 0), (u1, 1), (0, 1)], float), material=mat(name, img)))
    return m


def gable_tri(a, b, y0, y_eave, y_peak, img, name, normal):
    """Testera a dues aigües: rectangle fins al ràfec + triangle fins al carener."""
    a, b = np.asarray(a, float), np.asarray(b, float); m_ = (a + b) / 2
    V = np.array([[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y_eave, b[1]], [m_[0], y_peak, m_[1]], [a[0], y_eave, a[1]]])
    V[:, [0, 2]] += np.asarray(normal) * 0.03
    F = np.array([[0, 1, 2], [0, 2, 3], [0, 3, 4]])
    if np.dot(trimesh.Trimesh(V, F, process=False).face_normals[0][[0, 2]], normal) < 0: F = F[:, ::-1]
    hh = y_peak - y0
    UV = np.array([(0, 0), (1, 0), (1, (y_eave - y0) / hh), (.5, 1), (0, (y_eave - y0) / hh)])
    return trimesh.Trimesh(V, F, process=False, visual=trimesh.visual.TextureVisuals(uv=UV, material=mat(name, img)))


def box(center, size, yaw, color, name):
    m = trimesh.creation.box(extents=size)
    R = trimesh.transformations.rotation_matrix(yaw, [0, 1, 0])
    m.apply_transform(R); m.apply_translation(center)
    m.visual = trimesh.visual.TextureVisuals(material=mat(name, color=color))
    return m


def balcony_3d(a, t, n, u, y, w, depth=.6, tag="balco"):
    """Llosa de pedra + passamà i muntants de forja d'un balcó (cap a fora de la façana)."""
    yaw = -math.atan2(t[1], t[0])
    base = a + t * u
    parts = [box([*(base + n * depth / 2)][:1] + [y - .07] + [(base + n * depth / 2)[1]], [w + .3, .14, depth], yaw, STONE, f"{tag}_llosa")]
    rail_c = base + n * (depth - .03)
    parts.append(box([rail_c[0], y + 1.0, rail_c[1]], [w + .2, .05, .05], yaw, IRON, f"{tag}_forja"))
    for s in (-1, 1):   # costats
        sc = base + t * s * (w / 2 + .1) + n * depth / 2
        parts.append(box([sc[0], y + 1.0, sc[1]], [.05, .05, depth], yaw, IRON, f"{tag}_forja"))
    for k in np.linspace(-w / 2 - .1, w / 2 + .1, max(3, int((w + .2) / .25) + 1)):   # barrots
        bc = rail_c + t * k
        parts.append(box([bc[0], y + .5, bc[1]], [.025, 1.0, .025], yaw, IRON, f"{tag}_forja"))
    for s in (-1, 1):
        for k in np.linspace(.08, depth - .05, 3):
            bc = base + t * s * (w / 2 + .1) + n * k
            parts.append(box([bc[0], y + .5, bc[1]], [.025, 1.0, .025], yaw, IRON, f"{tag}_forja"))
    return parts


def merge_by_material(parts):
    """Ajunta les peces que comparteixen color (menys nodes i crides de dibuix)."""
    groups = {}
    for p in parts: groups.setdefault(p.visual.material.name, []).append(p)
    out = []
    for nm, ps in groups.items():
        m = trimesh.util.concatenate(ps)
        m.visual = trimesh.visual.TextureVisuals(material=ps[0].visual.material)
        out.append(m)
    return out


def rect_axes(ring):
    """Rectangle mínim: A-B costat llarg."""
    c = np.array(Polygon(ring).minimum_rotated_rectangle.exterior.coords)[:4]
    if np.linalg.norm(c[1] - c[0]) < np.linalg.norm(c[2] - c[1]): c = np.roll(c, -1, axis=0)
    return c


# ------------------------------------------------------------------ escena
sc = trimesh.load(GLB)
foot = json.load(open(JSON))
OWN = re.compile(r"^Hero_(Heroi_CanSaleta|Heroi_CanSalvador_balcons)")


def drop_nodes(pred):
    for node in list(sc.graph.nodes_geometry):
        if pred(node): sc.graph.transforms.remove_node(node)
    for g in [g for g in sc.geometry if pred(g)]: sc.geometry.pop(g, None)


def world_mesh(node):
    T, gname = sc.graph[node]
    m = sc.geometry[gname].copy(); m.apply_transform(T); return m


def add(name, m):
    sc.add_geometry(m, node_name=f"Hero_{name}", geom_name=f"Hero_{name}")


drop_nodes(lambda n: bool(OWN.match(n)))

# ---- 1. Mercat: frontó del darrere sense arcs ---------------------------------------------------
import importlib.util
_spec = importlib.util.spec_from_file_location("mercat_v2", os.path.join(HERE, "mercat_v2.py"))
MV = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(MV)


def mercat_rear_texture(L=18.0):
    W, H = int(L * MV.PX), int(MV.PEAK * MV.PX)
    Y = lambda m: H - m * MV.PX
    im = Image.new("RGB", (W, H), MV.STUCCO); MV.noise(im, 8, 5); d = ImageDraw.Draw(im)
    pts = [(u * MV.PX, Y(MV.gable_profile(u / L)) + 10) for u in np.linspace(0, L, 120)]
    d.line(pts, fill=MV.MOLD, width=18); d.line([(x, y + 10) for x, y in pts], fill=MV.SHADOW, width=3)
    d.line([0, Y(MV.EAVE) + 12, W, Y(MV.EAVE) + 12], fill=MV.MOLD, width=10)
    cx = W / 2
    MV.shutters(d, cx - .95 * MV.PX, cx + .95 * MV.PX, Y(5.0), Y(MV.EAVE - .2))
    for dx in (-2.2, 2.2): MV.shutters(d, cx + (dx - .6) * MV.PX, cx + (dx + .6) * MV.PX, Y(5.0), Y(MV.EAVE - 1.0))
    # planta baixa llisa (sense arcada ni porxo): sòcol, porta de servei metàl·lica i finestres amb reixa
    d.rectangle([0, Y(4.0), W, Y(0)], fill=MV.OCHRE_W)
    d.rectangle([0, Y(4.15), W, Y(4.0)], fill=MV.MOLD)
    d.rectangle([0, Y(.6), W, Y(0)], fill=MV.OCHRE_D)
    dw = 3.2 * MV.PX
    d.rectangle([cx - dw / 2 - 14, Y(3.2) - 14, cx + dw / 2 + 14, Y(0)], fill=MV.MOLD)
    d.rectangle([cx - dw / 2, Y(3.2), cx + dw / 2, Y(0)], fill=GREEN)
    for y in range(int(Y(3.2)) + 8, int(Y(0)), 12): d.line([cx - dw / 2, y, cx + dw / 2, y], fill=GREEN_D, width=3)
    for dx in (-5.8, -3.6, 3.6, 5.8):
        x0, x1 = cx + (dx - .45) * MV.PX, cx + (dx + .45) * MV.PX
        d.rectangle([x0 - 8, Y(2.9) - 8, x1 + 8, Y(1.7) + 8], fill=MV.MOLD)
        d.rectangle([x0, Y(2.9), x1, Y(1.7)], fill=(70, 52, 40))
        for x in np.linspace(x0 + 8, x1 - 8, 4): d.line([x, Y(2.9), x, Y(1.7)], fill=(30, 30, 30), width=3)
    return im


fr = [n for n in sc.graph.nodes_geometry if n == "Hero_Mercat_frontons"]
if fr:
    mf = world_mesh(fr[0]); drop_nodes(lambda n: n == "Hero_Mercat_frontons")
    plaza = ll2g(41.61619, 2.66060)                              # Pl. del Primer d'Octubre
    ctr = mf.vertices[:, [0, 2]].mean(axis=0)
    axis = mf.vertices[:, [0, 2]] - ctr
    side = np.sign(axis @ (plaza - ctr))
    fside = side[mf.faces].mean(axis=1) > 0
    for nm, sel, img in (("Mercat_fronto_plaça", fside, None), ("Mercat_fronto_darrere", ~fside, mercat_rear_texture())):
        sub = mf.submesh([np.where(sel)[0]], append=True)
        m0 = mf.visual.material
        sub.visual = trimesh.visual.TextureVisuals(uv=sub.visual.uv, material=mat(nm, img if img is not None else m0.baseColorTexture))
        add(nm, sub)
    print("Mercat: arcada només al frontó de la plaça; darrere amb porta de servei")

# ---- 2. Torre d'aigua del Mercat al mig del carrer ----------------------------------------------
drop_nodes(lambda n: "TorreMercat" in n)
foot["footprints"] = [f for f in foot["footprints"] if f["name"] != "Heroi_TorreMercat"]

# ---- 3. Can Salvador de la Plaça ----------------------------------------------------------------
H_SAL = 11.5


def salvador_face(L, main):
    c = Canvas(L, H_SAL, ARREB, seed=31 if main else 32)
    c.rect(0, 0, L, .7, STONE_D)                                         # sòcol de pedra
    c.quoins(0, L, H_SAL - .4)
    c.rect(0, 4.05, L, 4.25, ARREB_D); c.rect(0, H_SAL - .45, L, H_SAL, STONE)
    balc = []
    if main:
        cx = L * .5
        c.seg_arch(cx, 3.0, 2.6, .55, STONE); c.door(cx, 2.6, 2.2, fw=0, arch_rise=.38)   # portal adovellat
        c.dovelles(cx, 2.9, 2.6, .6)
        for x in (L * .2, L * .8): c.window(x, 1.4, 2.5, .8, shutters=None)
        # primer pis: finestra geminada gòtica al centre i balconeres als costats
        c.rect(cx - 1.25, 4.9, cx + 1.25, 7.0, STONE)
        for dx in (-.55, .55):
            c.rect(cx + dx - .4, 5.05, cx + dx + .4, 6.4, GLASS); c.seg_arch(cx + dx, .8, 6.4, .4, GLASS)
        c.rect(cx - .07, 5.05, cx + .07, 6.75, STONE_D)                  # mainell
        for x in (L * .2, L * .8):
            c.window(x, 4.3, 6.8, 1.0); c.railing(x, 4.3, 1.4); balc.append((x, 4.3, 1.4))
        for x in (L * .2, L * .5, L * .8): c.window(x, 8.3, 9.9, .9)
        for k in range(4):                                               # mènsules del matacà
            c.rect(L - 1.9 + k * .45, H_SAL - 1.2, L - 1.6 + k * .45, H_SAL - .45, STONE_D)
    else:
        n = max(2, int(L / 4.2))
        for k, x in enumerate(np.linspace(L / (2 * n), L - L / (2 * n), n)):
            c.window(x, 1.3, 2.6, .8, shutters=None)
            c.window(x, 4.3, 6.8, 1.0)
            if k % 2 == 0: c.railing(x, 4.3, 1.4); balc.append((x, 4.3, 1.4))
            c.window(x, 8.3, 9.8, .85)
    return c, balc


salv_nodes = [n for n in sc.graph.nodes_geometry if n.startswith("Hero_Heroi_CanSalvador_")]
if salv_nodes:
    parts = []
    by = {}
    for n in salv_nodes: by[n] = world_mesh(n)
    base_y = min(m.vertices[:, 1].min() for m in by.values())
    # parets llises del cos (tram repetit): arrebossat amb finestres, sense carreus
    side = Canvas(4.0, H_SAL, ARREB, seed=33); side.rect(0, 0, 4, .7, STONE_D)
    side.rect(0, 4.05, 4, 4.25, ARREB_D); side.rect(0, H_SAL - .45, 4, H_SAL, STONE)
    side.window(2, 4.6, 6.4, .9); side.window(2, 8.3, 9.7, .8)
    for n, m in by.items():
        mm = sc.geometry[sc.graph[n][1]].visual.material
        if n.endswith("_0"):
            mm.baseColorTexture = side.save("salvador_lateral")
            continue
        if not (n.endswith("_2") or n.endswith("_3")): continue
        uv = m.visual.uv; V = m.vertices
        a = V[np.argmin(np.abs(uv[:, 0]) + np.abs(uv[:, 1]))][[0, 2]]
        b = V[np.argmin(np.abs(uv[:, 0] - 1) + np.abs(uv[:, 1]))][[0, 2]]
        L = float(np.linalg.norm(b - a)); t = (b - a) / L
        nrm = m.face_normals[0][[0, 2]]; nrm = nrm / np.linalg.norm(nrm)
        # _3 és la façana que dona a la plaça de l'Ajuntament (la que es veu des de la plaça): hi va el
        # portal, la finestra geminada i les mènsules; l'altra (_2) queda amagada darrere d'un veí.
        main = n.endswith("_3")
        cv, balc = salvador_face(L, main)
        mm.baseColorTexture = cv.save("salvador_facana_plaça" if main else "salvador_facana_sud")
        for u, y, w in balc: parts += balcony_3d(a, t, nrm, u, base_y + y, w, tag="Biblio")
    for i, p in enumerate(merge_by_material(parts)):
        add(f"Heroi_CanSalvador_balcons_{i}", p)
    print(f"Can Salvador: façanes arrebossades, {len([p for p in parts if 'llosa' in p.visual.material.name])} balcons de forja")

# ---- 4. Can Saleta -------------------------------------------------------------------------------
ring = way_ring(298586692)                        # «Espai Can Saleta» (OSM)
A, B, C, D = rect_axes(ring)                      # A-B i C-D llargs (façana i darrere), B-C i D-A testeres
sj = street_points("Carrer de Sant Jaume")
dist = lambda P, Q: np.min(np.linalg.norm(sj - (P + Q) / 2, axis=1))
if dist(C, D) < dist(A, B): A, B, C, D = C, D, A, B       # A-B = façana a Sant Jaume
ctr = (A + B + C + D) / 4
gy = min(ground(*p) for p in (A, B, C, D)) - SINK
PB, P1, EAVE, RIDGE = 4.2, 7.9, 10.1, 12.6
Lf, Lw = float(np.linalg.norm(B - A)), float(np.linalg.norm(C - B))
tf = (B - A) / Lf
outn = lambda P, Q: (lambda n: n if np.dot(n, (P + Q) / 2 - ctr) > 0 else -n)(np.array([(Q - P)[1], -(Q - P)[0]]) / np.linalg.norm(Q - P))
nf = outn(A, B)
# la façana es llegeix d'esquerra a dreta des del carrer: si cal, s'inverteix A-B
if tf[0] * nf[1] - tf[1] * nf[0] < 0: A, B, C, D = B, A, D, C; tf = -tf
cw = ARREB


def saleta_front(L):
    c = Canvas(L, EAVE, CREAM, seed=41); c.rect(0, 0, L, .6, STONE_D)
    c.rect(0, PB - .15, L, PB, ARREB_D); c.rect(0, EAVE - .4, L, EAVE, STONE)
    xs = np.linspace(L * .1, L * .9, 5)
    for k, x in enumerate(xs):
        if k == 2: c.door(x, 2.9, 1.5, fw=.25)                          # entrada principal centrada
        else: c.window(x, 1.1, 2.7, .95, shutters=None); [c.d.line([c.X(xx), c.Y(2.7), c.X(xx), c.Y(1.1)], fill=IRON, width=2) for xx in np.linspace(x - .4, x + .4, 5)]
        c.rect(x - .75, 2.9 if k == 2 else 2.7, x + .75, (2.9 if k == 2 else 2.7) + .35, STONE)   # llinda plana
        c.window(x, PB + .2, PB + 2.6, 1.0); c.railing(x, PB + .2, 1.3)
        c.rect(x - .7, PB + 2.6, x + .7, PB + 2.95, STONE)
        c.window(x, P1 + .5, P1 + 1.4, .7, shutters=None)                # golfes
    return c, xs


def saleta_back(L):
    c = Canvas(L, EAVE, CREAM, seed=42); c.rect(0, 0, L, .6, STONE_D); c.rect(0, EAVE - .4, L, EAVE, STONE)
    for x in np.linspace(L * .12, L * .88, 4):
        c.window(x, 1.2, 2.6, .9, shutters=None); c.window(x, PB + .5, PB + 2.3, .9); c.window(x, P1 + .5, P1 + 1.3, .6, shutters=None)
    return c


def saleta_gable(L, carros):
    c = Canvas(L, RIDGE, CREAM, seed=43 + carros); c.rect(0, 0, L, .6, STONE_D)
    if carros:   # portal de carros amb arc rebaixat i escut a la clau
        cx = L / 2
        c.seg_arch(cx, 3.6, 2.6, .7, STONE); c.door(cx, 2.6, 3.0, fw=0, arch_rise=.5); c.dovelles(cx, 3.4, 2.6, .7, 13)
        c.rect(cx - .25, 3.15, cx + .25, 3.6, STONE_D)
    else:
        c.window(L / 2, 1.2, 2.6, .9, shutters=None)
    c.window(L / 2, PB + .5, PB + 2.3, .9); c.window(L / 2, EAVE + .3, EAVE + 1.2, .6, shutters=None)
    return c


front, xs = saleta_front(Lf)
parts = [quad(A, B, gy, gy + EAVE, front.save("saleta_facana"), "Heroi_CanSaleta_facana", normal=nf),
         quad(C, D, gy, gy + EAVE, saleta_back(Lf).save("saleta_darrere"), "Heroi_CanSaleta_darrere", normal=outn(C, D))]
# testeres: la de ponent porta el portal de carros
for P, Q in ((B, C), (D, A)):
    west = ((P + Q) / 2)[0] < ctr[0]
    parts.append(gable_tri(P, Q, gy, gy + EAVE, gy + RIDGE, saleta_gable(Lw, west).save("saleta_testera_" + ("ponent" if west else "llevant")),
                           "Heroi_CanSaleta_testera_" + ("ponent" if west else "llevant"), outn(P, Q)))
# teulada a dues aigües, carener paral·lel a la façana, amb una mica de volada
ov = .45
tl = tf * ov; nl = nf * ov
a0, b0, c0, d0 = A - tl + nl, B + tl + nl, C + tl - nl, D - tl - nl
mBC, mDA = (B + C) / 2 + tl, (A + D) / 2 - tl
ye = gy + EAVE - .25
RV = np.array([[*a0[:1], ye, a0[1]], [b0[0], ye, b0[1]], [mBC[0], gy + RIDGE, mBC[1]], [mDA[0], gy + RIDGE, mDA[1]],
               [c0[0], ye, c0[1]], [d0[0], ye, d0[1]]], float)
RF = np.array([[0, 1, 2], [0, 2, 3], [4, 5, 3], [4, 3, 2]])
roof = trimesh.Trimesh(RV, RF, process=False)
RF[roof.face_normals[:, 1] < 0] = RF[roof.face_normals[:, 1] < 0][:, ::-1]
roof = trimesh.Trimesh(RV, RF, process=False, visual=trimesh.visual.TextureVisuals(material=mat("Heroi_CanSaleta_teulada", color=TILE, double=True)))
parts.append(roof)
# balcons de forja amb volum al primer pis
bal = []
for x in xs: bal += balcony_3d(A, tf, nf, x, gy + PB + .2, 1.3, tag="Saleta")
for i, p in enumerate(parts): add(f"Heroi_CanSaleta_{i}", p)
for i, p in enumerate(merge_by_material(bal)): add(f"Heroi_CanSaleta_balcons_{i}", p)
poly = Polygon([A, B, C, D])
foot["footprints"] = [f for f in foot["footprints"] if f["name"] != "Heroi_CanSaleta"]
foot["footprints"].append({
    "name": "Heroi_CanSaleta",
    "polygon": [[round(x, 2), round(z, 2)] for x, z in poly.buffer(1.0, join_style=2).exterior.coords[:-1]],
    "solid": [[round(x, 2), round(z, 2)] for x, z in poly.exterior.coords[:-1]],
})
print(f"Can Saleta: {Lf:.1f} x {Lw:.1f} m, terra {gy + SINK:.1f} m, façana cap a Sant Jaume")

sc.export(GLB)
json.dump(foot, open(JSON, "w"), indent=1)
print("Desat:", GLB, os.path.getsize(GLB) // 1024, "KB")
