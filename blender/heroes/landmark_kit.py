"""Eines comunes per modelar edificis emblemàtics en low poly dins dels sectors .glb.
Les textures són dibuixades (les fotos només fan de referència)."""
import json, os, random
import numpy as np, trimesh
from PIL import Image, ImageDraw, ImageFont
from pyproj import Transformer
from shapely.geometry import shape, Point, Polygon
from shapely import transform as shp_transform

FONT_DIR = "/usr/share/fonts/truetype"

def font(name, size):
    for p in (f"{FONT_DIR}/freefont/{name}", f"{FONT_DIR}/dejavu/{name}"):
        try: return ImageFont.truetype(p, size)
        except Exception: pass
    return ImageFont.load_default()

# ------------------------------------------------------------------ mapa
class MapCtx:
    def __init__(self, map_dir, geojson):
        self.dir = map_dir
        m = json.load(open(os.path.join(map_dir, "manifest.json")))
        self.ox, self.oy = m["origin"]["utm_east"], m["origin"]["utm_north"]; self.ts = m["tile_size_m"]
        self.T = Transformer.from_crs(4326, 25831, always_xy=True)
        self.feats = [f for f in json.load(open(geojson))["features"] if "building" in f["properties"]]
        self.scenes = {}

    def ll(self, lon, lat):
        e, n = self.T.transform(lon, lat); return np.array([e - self.ox, n - self.oy])

    def to_local(self, g):
        def f(xy):
            e, n = self.T.transform(xy[:, 0], xy[:, 1]); return np.column_stack([e - self.ox, n - self.oy])
        return shp_transform(g, f)

    def building_at(self, lon, lat):
        p = Point(lon, lat)
        f = min(self.feats, key=lambda f: shape(f["geometry"]).distance(p))
        g = shape(f["geometry"])
        if g.geom_type == "MultiPolygon": g = max(g.geoms, key=lambda q: q.area)
        return Polygon(self.to_local(g).exterior), f["properties"]

    def tile_for(self, xy):
        col, row = int(np.floor(xy[0] / self.ts)), int(np.floor(xy[1] / self.ts))
        path = os.path.join(self.dir, "tiles", f"calella_{col}_{row}.glb")
        if path not in self.scenes: self.scenes[path] = trimesh.load(path)
        return path, self.scenes[path]

    def remove_inside(self, poly, buffer=0.05, mats=("Building", "Roof")):
        """Treu les cares de 'Building'/'Roof' dins el polígon, a tots els sectors que toca."""
        zone = poly.buffer(buffer)
        minx, miny, maxx, maxy = zone.bounds
        for x in (minx, maxx):
            for y in (miny, maxy):
                _, sc = self.tile_for((x, y))
                for mat in mats:
                    if mat not in sc.geometry: continue
                    m = sc.geometry[mat]; cc = m.triangles_center
                    inside = np.array([zone.contains(Point(a, -b)) for a, b in cc[:, [0, 2]]])
                    if inside.any():
                        m.update_faces(~inside); m.remove_unreferenced_vertices()

    def add(self, xy, name, mesh):
        _, sc = self.tile_for(xy)
        if name in sc.geometry: sc.delete_geometry(name)
        sc.add_geometry(mesh, node_name=name, geom_name=name)

    def save(self):
        for p, sc in self.scenes.items(): sc.export(p)
        return list(self.scenes)

# ------------------------------------------------------------------ geometria
def G(xy, y): return (float(xy[0]), float(y), -float(xy[1]))

def tex_mat(img): return trimesh.visual.material.PBRMaterial(baseColorTexture=img, metallicFactor=0.0, roughnessFactor=0.9)
def col_mat(rgb): return trimesh.visual.material.PBRMaterial(baseColorFactor=list(rgb) + [255], metallicFactor=0.0, roughnessFactor=0.9)

def _orient_out(V, F, center_xy):
    V = np.asarray(V, float); F = np.asarray(F)
    for i, f in enumerate(F):
        a, b, c = V[f]; n = np.cross(b - a, c - a); m = (a + b + c) / 3
        if np.dot(n[[0, 2]], m[[0, 2]] - np.array([center_xy[0], -center_xy[1]])) < 0: F[i] = f[::-1]
    return F

def walls(ring_xy, y0, y1, img=None, color=None, repeat=None, v_span=None, center=None):
    """Parets verticals d'un anell 2D (x est, y nord). UV: u = metres/repeat (o 0..1 per paret), v = alçada/v_span."""
    pts = [np.array(p, float) for p in ring_xy]
    if np.allclose(pts[0], pts[-1]): pts = pts[:-1]
    center = np.mean(pts, axis=0) if center is None else center
    V, F, UV = [], [], []; v_span = v_span or (y1 - y0)
    for i in range(len(pts)):
        P0, P1 = pts[i], pts[(i + 1) % len(pts)]
        L = float(np.linalg.norm(P1 - P0))
        if L < 1e-3: continue
        u1 = L / repeat if repeat else 1.0
        k = len(V)
        V += [G(P0, y0), G(P1, y0), G(P1, y1), G(P0, y1)]
        UV += [(0, 0), (u1, 0), (u1, (y1 - y0) / v_span), (0, (y1 - y0) / v_span)]
        F += [(k, k + 1, k + 2), (k, k + 2, k + 3)]
    F = _orient_out(V, F, center)
    # si la cara s'ha girat, invertim u perquè la textura no surti en mirall
    UV = np.array(UV, float)
    for i in range(0, len(F), 2):
        if F[i][0] != i // 2 * 4 or F[i][1] != i // 2 * 4 + 1:
            q = slice(i // 2 * 4, i // 2 * 4 + 4); UV[q, 0] = UV[q, 0].max() - UV[q, 0]
    m = trimesh.Trimesh(np.array(V, float), F, process=False)
    m.visual = trimesh.visual.TextureVisuals(uv=UV, material=tex_mat(img)) if img is not None else \
        trimesh.visual.TextureVisuals(material=col_mat(color))
    return m

def cap(poly, y, color, up=True):
    v2, f2 = trimesh.creation.triangulate_polygon(poly, engine="earcut")
    V = np.column_stack([v2[:, 0], np.full(len(v2), y), -v2[:, 1]])
    m = trimesh.Trimesh(V, f2, process=False)
    if (m.face_normals[:, 1].mean() < 0) == up: m.invert()
    m.visual = trimesh.visual.TextureVisuals(material=col_mat(color)); return m

def facade_plane(origin, along, width, outline, img, peak, normal_hint):
    """Pla vertical amb silueta 'outline' [(u, v) en metres, u 0..width]. UV = (u/width, v/peak)."""
    v2, f2 = trimesh.creation.triangulate_polygon(Polygon(outline), engine="earcut")
    V = np.array([G(origin + along * u, v) for u, v in v2]); UV = np.column_stack([v2[:, 0] / width, v2[:, 1] / peak])
    m = trimesh.Trimesh(V, f2.copy(), process=False)
    n = m.face_normals[0]
    if np.dot(n[[0, 2]], [normal_hint[0], -normal_hint[1]]) < 0:
        m.invert(); UV[:, 0] = 1 - UV[:, 0]
    m.visual = trimesh.visual.TextureVisuals(uv=UV, material=tex_mat(img)); return m

def gable_roof(A, B, C, D, eave, ridge, color):
    """A-B i D-C costats llargs; carener al mig de A-D / B-C."""
    mAD, mBC = (A + D) / 2, (B + C) / 2
    V = np.array([G(A, eave), G(B, eave), G(mBC, ridge), G(mAD, ridge), G(D, eave), G(C, eave),], float)
    F = np.array([[0, 1, 2], [0, 2, 3], [4, 3, 2], [4, 2, 5], [0, 3, 4], [1, 5, 2]])
    m = trimesh.Trimesh(V, F, process=False)
    n = m.face_normals
    for i in range(4):
        if n[i, 1] < 0: F[i] = F[i][::-1]
    m = trimesh.Trimesh(V, F, process=False)
    m.visual = trimesh.visual.TextureVisuals(material=trimesh.visual.material.PBRMaterial(
        baseColorFactor=list(color) + [255], metallicFactor=0.0, roughnessFactor=0.9, doubleSided=True))
    return m

def regular_poly(center, r, n, rot=0.0):
    return [center + r * np.array([np.cos(rot + 2 * np.pi * i / n), np.sin(rot + 2 * np.pi * i / n)]) for i in range(n)]

def pyramid(center, r, n, y0, y1, color, rot=0.0):
    ring = regular_poly(center, r, n, rot)
    V = [G(p, y0) for p in ring] + [G(center, y1)]
    F = [[i, (i + 1) % n, n] for i in range(n)]
    m = trimesh.Trimesh(np.array(V, float), np.array(F), process=False)
    if m.face_normals[:, 1].mean() < 0: m.invert()
    m.visual = trimesh.visual.TextureVisuals(material=col_mat(color)); return m

def dome(center, r, y0, color, segs=10, rings=4):
    s = trimesh.creation.uv_sphere(radius=r, count=[rings * 2 + 1, segs])
    s.vertices[:, 1] = np.maximum(s.vertices[:, 1], 0) if False else s.vertices[:, 1]
    # uv_sphere té l'eix Z amunt: el passem a Y i en treiem la meitat inferior
    v = s.vertices.copy(); s.vertices[:] = v[:, [0, 2, 1]] * [1, 1, -1]
    keep = s.triangles_center[:, 1] > -1e-6
    s.update_faces(keep); s.remove_unreferenced_vertices()
    s.apply_translation(G(center, y0))
    s.visual = trimesh.visual.TextureVisuals(material=col_mat(color)); return s

def merge(meshes): return trimesh.util.concatenate([m for m in meshes if m is not None])

# ------------------------------------------------------------------ textures
def noisy(w, h, base, amp, seed):
    rnd = np.random.default_rng(seed)
    a = np.ones((h, w, 3)) * np.array(base, float)
    a += rnd.normal(0, amp, (h, w, 1))
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))

def ashlar(w, h, px, base, seed=0, block=(0.9, 0.45), joint=(0, 0, 0), jv=-28, var=14):
    """Carreus de pedra: blocs amb variació de to i junta."""
    im = noisy(w, h, base, 6, seed); d = ImageDraw.Draw(im); rnd = random.Random(seed)
    bw, bh = int(block[0] * px), int(block[1] * px)
    for r, y in enumerate(range(h, -bh, -bh)):
        off = (r % 2) * bw // 2
        for x in range(-off, w, bw):
            c = tuple(int(max(0, min(255, v + rnd.randint(-var, var)))) for v in base)
            d.rectangle([x + 1, y - bh + 1, x + bw - 1, y - 1], fill=c)
        d.line([0, y, w, y], fill=tuple(max(0, v + jv) for v in base), width=1)
    for _ in range(w * h // 8):
        x, y = rnd.randrange(w), rnd.randrange(h); px_ = im.getpixel((x, y))
        im.putpixel((x, y), tuple(max(0, min(255, v + rnd.randint(-8, 8))) for v in px_))
    return im

def rubble(w, h, px, base, seed=0):
    """Paredat (pedra irregular)."""
    im = noisy(w, h, base, 8, seed); d = ImageDraw.Draw(im); rnd = random.Random(seed)
    for _ in range(int(w * h / (px * px) * 9)):
        x, y = rnd.randrange(w), rnd.randrange(h); s = rnd.randint(int(px * .12), int(px * .3))
        c = tuple(int(max(0, min(255, v + rnd.randint(-22, 14)))) for v in base)
        d.ellipse([x, y, x + s * 1.5, y + s], fill=c, outline=tuple(max(0, v - 30) for v in base))
    return im

def arch_opening(d, cx, w, ybot, ytop, fill, frame=None, fw=4):
    x0, x1 = cx - w / 2, cx + w / 2; r = w / 2
    if frame:
        d.rectangle([x0 - fw, ytop + r, x1 + fw, ybot], fill=frame)
        d.pieslice([x0 - fw, ytop - fw, x1 + fw, ytop + 2 * r + fw], 180, 360, fill=frame)
    d.rectangle([x0, ytop + r, x1, ybot], fill=fill)
    d.pieslice([x0, ytop, x1, ytop + 2 * r], 180, 360, fill=fill)

def facade_block(poly, height, is_front, front_img, side_img=None, side_color=(230, 222, 205), side_repeat=6.0,
                 roof_color=(150, 140, 130), side_vspan=None):
    """Bloc extrudit: les arestes on is_front(P0, P1) és cert porten front_img estirada al llarg de totes elles
    (en ordre), la resta side_img repetida o color pla. Retorna llista de malles."""
    pts = [np.array(p, float) for p in poly.exterior.coords][:-1]
    ctr = np.array(poly.centroid.coords[0])
    if Polygon(pts).exterior.is_ccw is False: pts = pts[::-1]
    n = len(pts); edges = [(pts[i], pts[(i + 1) % n]) for i in range(n)]
    fr = [is_front(a, b) for a, b in edges]
    # comença la cadena on comença un tram frontal
    if any(fr) and not all(fr):
        k = next(i for i in range(n) if fr[i] and not fr[i - 1]); edges = edges[k:] + edges[:k]; fr = fr[k:] + fr[:k]
    total = sum(np.linalg.norm(b - a) for (a, b), f in zip(edges, fr) if f)
    # recorregut CCW: vist des de fora va d'esquerra a dreta
    V, F, UV, sideV, sideF, sideUV = [], [], [], [], [], []
    acc = 0.0
    for (a, b), f in zip(edges, fr):
        L = float(np.linalg.norm(b - a))
        q = [G(a, 0), G(b, 0), G(b, height), G(a, height)]
        if f:
            u0, u1 = acc / total, (acc + L) / total; acc += L
            k = len(V); V += q; UV += [(u0, 0), (u1, 0), (u1, 1), (u0, 1)]; F += [(k, k + 1, k + 2), (k, k + 2, k + 3)]
        else:
            k = len(sideV); u1 = L / side_repeat; vs = height / (side_vspan or height)
            sideV += q; sideUV += [(0, 0), (u1, 0), (u1, vs), (0, vs)]; sideF += [(k, k + 1, k + 2), (k, k + 2, k + 3)]
    out = []
    if V:
        m = trimesh.Trimesh(np.array(V, float), np.array(F), process=False)
        m.visual = trimesh.visual.TextureVisuals(uv=np.array(UV), material=tex_mat(front_img)); out.append(m)
    if sideV:
        m = trimesh.Trimesh(np.array(sideV, float), np.array(sideF), process=False)
        m.visual = trimesh.visual.TextureVisuals(uv=np.array(sideUV), material=tex_mat(side_img)) if side_img is not None \
            else trimesh.visual.TextureVisuals(material=col_mat(side_color))
        out.append(m)
    out.append(cap(poly, height, roof_color))
    return out
