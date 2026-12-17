#!/usr/bin/env python3
"""
Mercat Municipal de Calella, versió 2: forma i textures estilitzades a partir de fotos de Mapillary
(referència visual; la textura és dibuixada, no conté píxels de les fotos).

Fa:
  1. Textures: mercat2_frontal.png (frontó corbat, 18 x 12 m) i mercat2_lateral.png (tram de 4,2 m x 8,5 m).
  2. Substitueix l'edifici al sector: parets laterals texturitzades, dos frontons amb la silueta corbada,
     teulada a dues aigües.

Ús: python3 mercat_v2.py --map OUT_DIR --geojson raw/calella_overture.geojson
"""
import argparse, json, os, random
import numpy as np, trimesh
from PIL import Image, ImageDraw, ImageFont
from pyproj import Transformer
from shapely.geometry import shape, Point, Polygon
from shapely import transform as shp_transform

HERE = os.path.dirname(os.path.abspath(__file__))
LAT, LON = 41.6162682, 2.66043219
EAVE = 8.5        # alçada del ràfec lateral (m)
RIDGE = 10.8      # carener
PEAK = 12.2       # punt més alt del frontó
PX = 60           # píxels per metre

STUCCO = (242, 226, 186); MOLD = (250, 240, 214); SHADOW = (214, 196, 156)
OCHRE_W = (218, 150, 72); OCHRE_D = (180, 116, 52)
OCHRE = (196, 120, 72); BRICK_J = (160, 92, 56); TILE = (150, 82, 56); TILE_D = (118, 62, 42)
WOOD = (92, 70, 52); WOOD_D = (62, 46, 34); LETTER = (150, 170, 182)

# ------------------------------------------------------------------ silueta del frontó
def gable_profile(s):
    """s en [0,1] al llarg de la façana -> alçada (m) del contorn superior."""
    s = min(s, 1 - s) * 2          # simètric, 0 a la vora, 1 al centre
    if s < 0.08: return EAVE + 0.1
    if s < 0.62:                    # corba còncava que puja
        t = (s - 0.08) / 0.54
        return EAVE + 0.1 + 1.3 * t ** 1.8
    if s < 0.66: return EAVE + 1.4 + 0.9 * (s - 0.62) / 0.04   # graó
    t = (s - 0.66) / 0.34          # campana convexa
    return EAVE + 2.3 + (PEAK - EAVE - 2.3) * np.sin(t * np.pi / 2)

def silhouette(L, n=60):
    us = np.linspace(0, L, n)
    top = [(u, gable_profile(u / L)) for u in us]
    return [(0.0, 0.0), (L, 0.0)] + top[::-1]

# ------------------------------------------------------------------ textures
def noise(im, amp, seed):
    rnd = random.Random(seed); d = ImageDraw.Draw(im); w, h = im.size
    px = im.load()
    for _ in range(w * h // 6):
        x, y = rnd.randrange(w), rnd.randrange(h); c = rnd.randint(-amp, amp // 2)
        r, g, b = px[x, y][:3]; px[x, y] = (max(0, min(255, r + c)), max(0, min(255, g + c)), max(0, min(255, b + c)))

def arch(d, x0, x1, ybot, ytop, fill, frame=None, fw=6):
    r = (x1 - x0) / 2
    if frame:
        d.rectangle([x0 - fw, ytop + r, x1 + fw, ybot], fill=frame)
        d.pieslice([x0 - fw, ytop - fw, x1 + fw, ytop + 2 * r + fw], 180, 360, fill=frame)
    d.rectangle([x0, ytop + r, x1, ybot], fill=fill)
    d.pieslice([x0, ytop, x1, ytop + 2 * r], 180, 360, fill=fill)

def shutters(d, x0, x1, ybot, ytop):
    r = (x1 - x0) / 2
    arch(d, x0, x1, ybot, ytop, WOOD, frame=MOLD, fw=8)
    mid = (x0 + x1) / 2
    for y in range(int(ytop + r), int(ybot), 7): d.line([x0 + 3, y, x1 - 3, y], fill=WOOD_D, width=2)
    d.line([mid, ytop + 4, mid, ybot], fill=STUCCO, width=5)        # muntant central
    d.rectangle([x0, ybot - 6, x1, ybot + 4], fill=MOLD)              # ampit

def tiles_band(d, x0, x1, y0, y1):
    d.rectangle([x0, y0, x1, y1], fill=TILE)
    for x in range(int(x0), int(x1), 14): d.line([x, y0, x, y1], fill=TILE_D, width=4)
    d.line([x0, y1, x1, y1], fill=TILE_D, width=5)

def front_texture(L=18.0):
    W, H = int(L * PX), int(PEAK * PX)
    Y = lambda m: H - m * PX
    im = Image.new("RGB", (W, H), STUCCO); noise(im, 8, 1); d = ImageDraw.Draw(im)
    # motllura seguint la silueta
    pts = [(u * PX, Y(gable_profile(u / L)) + 10) for u in np.linspace(0, L, 120)]
    d.line(pts, fill=MOLD, width=18); d.line([(x, y + 10) for x, y in pts], fill=SHADOW, width=3)
    d.line([0, Y(EAVE) + 12, W, Y(EAVE) + 12], fill=MOLD, width=10)
    # placa amb la data
    cx = W / 2
    d.rectangle([cx - 1.0 * PX, Y(PEAK - 1.1), cx + 1.0 * PX, Y(PEAK - 2.0)], fill=MOLD, outline=SHADOW, width=3)
    try: fs = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf", 22)
    except Exception: fs = ImageFont.load_default()
    d.text((cx, Y(PEAK - 1.55)), "1927", font=fs, fill=(130, 120, 100), anchor="mm")
    # rètol «Mercat Municipal» en lletra inclinada
    try: f = ImageFont.truetype("/usr/share/fonts/truetype/freefont/FreeSerifBoldItalic.ttf", 64)
    except Exception: f = ImageFont.load_default()
    d.text((cx + 2, Y(EAVE + 0.9) + 2), "Mercat Municipal", font=f, fill=SHADOW, anchor="mm")
    d.text((cx, Y(EAVE + 0.9)), "Mercat Municipal", font=f, fill=LETTER, anchor="mm")
    # tres finestrals amb persianes
    shutters(d, cx - 0.95 * PX, cx + 0.95 * PX, Y(5.0), Y(EAVE - 0.2))
    for dx in (-2.2, 2.2):
        shutters(d, cx + (dx - 0.6) * PX, cx + (dx + 0.6) * PX, Y(5.0), Y(EAVE - 1.0))
    # porxo de teula i arcada a la planta baixa
    tiles_band(d, 0, W, Y(4.4), Y(3.6))
    d.rectangle([0, Y(3.6), W, Y(0)], fill=OCHRE_W)
    n = 5; bw = W / n
    for i in range(n):
        x0 = i * bw + 0.55 * PX; x1 = (i + 1) * bw - 0.55 * PX
        arch(d, x0, x1, Y(0.5), Y(3.2), (120, 84, 50) if i != 2 else (58, 48, 40), frame=OCHRE_D, fw=5)
    d.rectangle([0, Y(0.5), W, Y(0)], fill=(200, 196, 188))
    return im

def side_texture(B=4.2):
    W, H = int(B * PX), int(EAVE * PX)
    Y = lambda m: H - m * PX
    im = Image.new("RGB", (W, H), STUCCO); noise(im, 8, 2); d = ImageDraw.Draw(im)
    # part baixa: annex ocre arrebossat amb finestreta quadrada
    d.rectangle([0, Y(3.6), W, Y(0)], fill=OCHRE_W)
    d.rectangle([0, Y(0.5), W, Y(0)], fill=OCHRE_D)
    d.rectangle([W * 0.4, Y(2.5), W * 0.6, Y(1.7)], fill=(70, 52, 40), outline=MOLD, width=5)
    # teulada del porxo
    tiles_band(d, 0, W, Y(4.2), Y(3.6))
    # part alta: finestral alt cec en arc
    arch(d, W * 0.41, W * 0.59, Y(4.7), Y(7.7), (64, 72, 78), frame=MOLD, fw=6)
    d.line([W * 0.5, Y(7.0), W * 0.5, Y(4.7)], fill=MOLD, width=3)
    # ràfec de maó
    d.rectangle([0, Y(EAVE), W, Y(EAVE - 0.35)], fill=TILE_D)
    d.rectangle([0, Y(EAVE - 0.35), W, Y(EAVE - 0.55)], fill=MOLD)
    return im

# ------------------------------------------------------------------ geometria
def tex_mat(img):
    return trimesh.visual.material.PBRMaterial(baseColorTexture=img, metallicFactor=0.0, roughnessFactor=0.9)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--map", required=True); ap.add_argument("--geojson", required=True)
    a = ap.parse_args()

    front, side = front_texture(), side_texture()
    front.save(os.path.join(HERE, "mercat2_frontal.png")); side.save(os.path.join(HERE, "mercat2_lateral.png"))

    man = json.load(open(os.path.join(a.map, "manifest.json")))
    ox, oy = man["origin"]["utm_east"], man["origin"]["utm_north"]; ts = man["tile_size_m"]
    T = Transformer.from_crs(4326, 25831, always_xy=True)
    def to_local(xy):
        e, n = T.transform(xy[:, 0], xy[:, 1]); return np.column_stack([e - ox, n - oy])

    p = Point(LON, LAT)
    feats = [f for f in json.load(open(a.geojson))["features"] if "building" in f["properties"]]
    g = min((shape(f["geometry"]) for f in feats), key=lambda q: q.distance(p))
    poly = Polygon(shp_transform(g, to_local).exterior)
    rect = poly.minimum_rotated_rectangle
    c = np.array(rect.exterior.coords[:4])
    e01, e12 = c[1] - c[0], c[2] - c[1]
    if np.linalg.norm(e01) < np.linalg.norm(e12): c = np.roll(c, -1, axis=0)   # c0->c1 = costat llarg
    A, B, C, D = c                      # A-B llarg, B-C curt (frontó), C-D llarg, D-A curt (frontó)
    Llong, Lshort = np.linalg.norm(B - A), np.linalg.norm(C - B)
    print(f"Rectangle: {Llong:.1f} x {Lshort:.1f} m")

    col, row = int(np.floor(rect.centroid.x / ts)), int(np.floor(rect.centroid.y / ts))
    tile = os.path.join(a.map, "tiles", f"calella_{col}_{row}.glb")
    sc = trimesh.load(tile)
    zone = poly.buffer(0.05)
    for mat in ("Building", "Roof"):
        m = sc.geometry[mat]; cc = m.triangles_center
        inside = np.array([zone.contains(Point(x, -z)) for x, z in cc[:, [0, 2]]])
        m.update_faces(~inside); m.remove_unreferenced_vertices()
    for k in [k for k in sc.geometry if k.startswith("Mercat_")]: sc.delete_geometry(k)

    G = lambda P, y: (P[0], y, -P[1])           # (est, nord) + alçada -> glTF
    ctr = np.array([rect.centroid.x, rect.centroid.y])

    def outward(m):
        n = m.face_normals[0]; cpt = m.triangles_center[0]
        if np.dot(n[[0, 2]], cpt[[0, 2]] - np.array([ctr[0], -ctr[1]])) < 0:
            m.invert()
            uv = m.visual.uv.copy(); uv[:, 0] = uv[:, 0].max() - uv[:, 0]   # que no es vegi en mirall
            m.visual = trimesh.visual.TextureVisuals(uv=uv, material=m.visual.material)
        return m

    # parets llargues (tram repetit)
    V, F, UV = [], [], []
    for P0, P1 in ((A, B), (C, D)):
        L = np.linalg.norm(P1 - P0); k = len(V); u1 = L / 4.2
        V += [G(P0, 0), G(P1, 0), G(P1, EAVE), G(P0, EAVE)]
        UV += [(0, 0), (u1, 0), (u1, 1), (0, 1)]
        F += [(k, k + 1, k + 2), (k, k + 2, k + 3)]
    walls = []
    for i in range(2):
        sub = trimesh.Trimesh(np.array(V[i*4:(i+1)*4], float), np.array([[0, 1, 2], [0, 2, 3]]), process=False,
                              visual=trimesh.visual.TextureVisuals(uv=np.array(UV[i*4:(i+1)*4], float), material=tex_mat(side)))
        walls.append(outward(sub))
    long_walls = trimesh.util.concatenate(walls)

    # frontons amb silueta corbada
    sil = silhouette(Lshort)
    v2, f2 = trimesh.creation.triangulate_polygon(Polygon(sil), engine="earcut")
    gables = []
    for P0, P1 in ((B, C), (D, A)):
        d = (P1 - P0) / Lshort
        V3 = [G(P0 + d * u, y) for u, y in v2]
        UVg = np.column_stack([v2[:, 0] / Lshort, v2[:, 1] / PEAK])
        m = trimesh.Trimesh(np.array(V3, float), f2.copy(), process=False,
                            visual=trimesh.visual.TextureVisuals(uv=UVg, material=tex_mat(front)))
        gables.append(outward(m))
    gable_mesh = trimesh.util.concatenate(gables)

    # boles de remat del frontó (centre i espatlles)
    balls = []
    for P0, P1 in ((B, C), (D, A)):
        d = (P1 - P0) / Lshort
        for su in (0.02, 0.335, 0.5, 0.665, 0.98):
            hgt = gable_profile(su) + 0.3
            sp = trimesh.creation.icosphere(subdivisions=1, radius=0.35)
            sp.apply_translation(G(P0 + d * su * Lshort, hgt))
            balls.append(sp)
    balls = trimesh.util.concatenate(balls)
    balls.visual = trimesh.visual.TextureVisuals(material=trimesh.visual.material.PBRMaterial(
        baseColorFactor=[250, 240, 214, 255], metallicFactor=0.0, roughnessFactor=0.9))

    # teulada a dues aigües (carener al llarg del costat llarg), una mica reculada dels frontons
    mAD, mBC = (A + D) / 2, (B + C) / 2
    ax = (B - A) / Llong; inset = 0.25
    a0, b0 = A + ax * inset, B - ax * inset; d0, c0 = D + ax * inset, C - ax * inset
    r0, r1 = mAD + ax * inset, mBC - ax * inset
    RV = np.array([G(a0, EAVE), G(b0, EAVE), G(r1, RIDGE), G(r0, RIDGE),
                   G(d0, EAVE), G(c0, EAVE)], float)
    RF = np.array([[0, 1, 2], [0, 2, 3], [4, 3, 2], [4, 2, 5]])
    roof = trimesh.Trimesh(RV, RF, process=False)
    down = roof.face_normals[:, 1] < 0
    RF[down] = RF[down][:, ::-1]
    roof = trimesh.Trimesh(RV, RF, process=False)
    roof.visual = trimesh.visual.TextureVisuals(material=trimesh.visual.material.PBRMaterial(
        baseColorFactor=[150, 82, 56, 255], metallicFactor=0.0, roughnessFactor=0.9, doubleSided=True))

    for nm, m in (("Mercat_parets", long_walls), ("Mercat_frontons", gable_mesh), ("Mercat_teulada", roof), ("Mercat_boles", balls)):
        sc.add_geometry(m, node_name=nm, geom_name=nm)
    sc.export(tile)
    print("Desat:", tile)

if __name__ == "__main__":
    main()
