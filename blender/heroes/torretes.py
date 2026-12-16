#!/usr/bin/env python3
"""Les Torretes (antigues torres de telegrafia òptica, Capaspre): dues torres de pedra en ruïna.
Ús: python3 torretes.py --map OUT_DIR --geojson raw/calella_overture.geojson"""
import argparse, os
import numpy as np
from PIL import ImageDraw
from shapely.geometry import Polygon
import landmark_kit as K

HERE = os.path.dirname(os.path.abspath(__file__))
TOWERS = [((2.641786, 41.607886), 9.5, 0), ((2.641968, 41.607726), 7.5, 1)]   # (lon, lat aprox.), alçada, llavor
STONE = (186, 166, 136); BRICK = (150, 72, 52)
PX = 40

def tower_texture(w, h, seed):
    W, H = int(w * PX), int(h * PX); Y = lambda m: H - m * PX; X = lambda m: m * PX
    im = K.rubble(W, H, PX, STONE, seed=seed); d = ImageDraw.Draw(im)
    for yb in (h * 0.62, h * 0.64):
        d.rectangle([0, Y(yb + 0.12), W, Y(yb)], fill=BRICK)
    # arrebossat que queda en alguns trams
    d.rectangle([X(w * 0.15), Y(h * 0.95), X(w * 0.55), Y(h * 0.7)], fill=(206, 196, 176))
    # forats de finestra i mènsules
    d.rectangle([X(w * 0.45), Y(h * 0.85), X(w * 0.62), Y(h * 0.7)], fill=(46, 40, 34))
    for k in range(4): d.rectangle([X(w * (0.15 + k * 0.22)), Y(h * 0.5), X(w * (0.15 + k * 0.22)) + 8, Y(h * 0.5) + 8], fill=(60, 52, 44))
    d.rectangle([X(w * 0.4), Y(h * 0.3), X(w * 0.5), Y(h * 0.2)], fill=(46, 40, 34))
    return im

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--map", required=True); ap.add_argument("--geojson", required=True)
    a = ap.parse_args()
    ctx = K.MapCtx(a.map, a.geojson)
    done = []
    for i, ((lon, lat), h, seed) in enumerate(TOWERS):
        poly, _ = ctx.building_at(lon, lat)
        if any(poly.equals(p) for p in done): continue
        done.append(poly)
        ctx.remove_inside(poly)
        w = float(np.sqrt(poly.area))
        img = tower_texture(w, h, seed); img.save(os.path.join(HERE, f"torreta{i}.png"))
        # base lleugerament atalussada (més ampla) + cos de la torre
        base = poly.buffer(0.5, join_style=2)
        parts = [K.walls(base.exterior.coords, 0, 1.4, img=img, v_span=h),
                 K.cap(base, 1.4, STONE),
                 K.walls(poly.exterior.coords, 1.4, h, img=img),
                 K.cap(poly, h - 0.2, (120, 108, 90))]
        # ruïna: un tros de paret que sobresurt en una cantonada
        pts = np.array(poly.exterior.coords)[:-1]
        c0, c1 = pts[0], pts[1]; d01 = (c1 - c0) / np.linalg.norm(c1 - c0)
        frag = Polygon([c0, c0 + d01 * 2.2, c0 + d01 * 2.2 + (pts[-1] - c0) / np.linalg.norm(pts[-1] - c0) * 0.6,
                        c0 + (pts[-1] - c0) / np.linalg.norm(pts[-1] - c0) * 0.6])
        parts += [K.walls(frag.exterior.coords, h, h + 1.6, img=img, v_span=h), K.cap(frag, h + 1.6, STONE)]
        for j, m in enumerate(parts): ctx.add(poly.centroid.coords[0], f"Torreta{i}_{j}", m)
        print(f"Torreta {i}: {poly.area:.0f} m², {h} m")
    print("Desat:", ctx.save())

if __name__ == "__main__":
    main()
