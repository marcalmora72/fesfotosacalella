#!/usr/bin/env python3
"""Far de Calella: casa del faroner blanca amb cantonades ocres i la torre rodona amb dues galeries i la llanterna.
Ús: python3 far.py --map OUT_DIR --geojson raw/calella_overture.geojson"""
import argparse, os
import numpy as np, trimesh
from PIL import ImageDraw
import landmark_kit as K

HERE = os.path.dirname(os.path.abspath(__file__))
LON, LAT = 2.646327, 41.60815
PX = 40
WHITE = (244, 242, 236); OCHRE = (206, 176, 128); TILE = (176, 92, 62)
H_HOUSE = 4.6

def house_texture(w=4.0, h=H_HOUSE):
    W, H = int(w * PX), int(h * PX); Y = lambda m: H - m * PX; X = lambda m: m * PX
    im = K.noisy(W, H, WHITE, 3, 31); d = ImageDraw.Draw(im)
    d.rectangle([0, Y(0.5), W, H], fill=OCHRE)                       # sòcol
    d.rectangle([0, Y(h), X(0.35), H], fill=OCHRE)                     # pilastra/carreus
    for y in np.arange(0.5, h, 0.5): d.line([0, Y(y), X(0.35), Y(y)], fill=(180, 150, 104), width=2)
    K.arch_opening(d, X(w / 2), X(1.0), Y(0.9), Y(3.2), (60, 66, 70), frame=OCHRE, fw=5)
    for k in (-1, 0, 1): d.line([X(w / 2 + k * 0.25), Y(3.0), X(w / 2 + k * 0.25), Y(0.9)], fill=(30, 30, 30), width=2)
    d.rectangle([0, Y(h), W, Y(h - 0.45)], fill=TILE)                 # ràfec de teula
    d.line([0, Y(h - 0.45), W, Y(h - 0.45)], fill=(130, 64, 42), width=3)
    return im

def cyl(center_xy, r, y0, y1, color, sections=16):
    m = trimesh.creation.cylinder(radius=r, height=y1 - y0, sections=sections)
    v = m.vertices.copy(); m.vertices[:] = v[:, [0, 2, 1]] * [1, 1, -1]      # Z amunt -> Y amunt
    if m.face_normals[np.argmax(m.triangles_center[:, 1])][1] < 0: m.invert()
    m.apply_translation(K.G(center_xy, (y0 + y1) / 2))
    m.visual = trimesh.visual.TextureVisuals(material=K.col_mat(color)); return m

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--map", required=True); ap.add_argument("--geojson", required=True)
    a = ap.parse_args()
    ctx = K.MapCtx(a.map, a.geojson)
    poly, _ = ctx.building_at(LON, LAT)
    ctx.remove_inside(poly)
    img = house_texture(); img.save(os.path.join(HERE, "far_casa.png"))
    parts = {"Far_casa": K.walls(poly.exterior.coords, 0, H_HOUSE, img=img, repeat=4.0),
             "Far_terrat": K.cap(poly, H_HOUSE, (110, 112, 116))}
    # vora de teula del terrat
    ring = poly.exterior; inner = poly.buffer(-0.6)
    if not inner.is_empty and inner.geom_type == "Polygon":
        edge = poly.difference(inner)
        parts["Far_rafec"] = K.cap(edge, H_HOUSE + 0.05, TILE)
    # torre: al mig de la façana que mira al mar (la més al sud)
    pts = np.array(poly.exterior.coords)
    edges = [(pts[i], pts[i + 1]) for i in range(len(pts) - 1) if np.linalg.norm(pts[i + 1] - pts[i]) > 4]
    s0, s1 = min(edges, key=lambda e: e[0][1] + e[1][1])
    mid = (s0 + s1) / 2; c = np.array(poly.centroid.coords[0])
    tc = mid + (c - mid) / np.linalg.norm(c - mid) * 0.8          # la torre sobresurt de la façana
    parts["Far_torre"] = K.merge([
        cyl(tc, 1.9, 0, 0.8, OCHRE), cyl(tc, 1.7, 0.8, 9.0, WHITE),
        cyl(tc, 2.2, 9.0, 9.4, (230, 226, 214)),                       # primera galeria
        cyl(tc, 1.35, 9.4, 11.2, WHITE),
        cyl(tc, 1.75, 11.2, 11.5, (230, 226, 214)),                    # segona galeria
    ])
    parts["Far_baranes"] = K.merge([cyl(tc, 2.15, 9.4, 10.3, (40, 44, 46)), cyl(tc, 1.7, 11.5, 12.3, (40, 44, 46))])
    parts["Far_llanterna"] = cyl(tc, 1.05, 11.5, 13.2, (70, 110, 120), sections=12)
    cupola = K.dome(tc, 1.15, 13.2, (54, 70, 66), segs=12, rings=4)
    vane = cyl(tc, 0.06, 14.3, 15.4, (40, 40, 40), sections=6)
    parts["Far_cupula"] = K.merge([cupola, vane])
    for nm, m in parts.items(): ctx.add(c, nm, m)
    print("Desat:", ctx.save())

if __name__ == "__main__":
    main()
