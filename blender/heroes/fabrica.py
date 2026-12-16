#!/usr/bin/env python3
"""Fàbrica Llobet-Guri (Calella): façana noucentista a la carretera, amb dos frontons i l'ala del rètol.
Ús: python3 fabrica.py --map OUT_DIR --geojson raw/calella_overture.geojson"""
import argparse, os
import numpy as np
from PIL import ImageDraw
from shapely.geometry import Polygon
import landmark_kit as K

HERE = os.path.dirname(os.path.abspath(__file__))
LON, LAT = 2.66095, 41.618061
PX = 20
CREAM = (226, 210, 178); CREAM_D = (200, 182, 148); GRANITE = (178, 178, 172); WIN = (62, 70, 76)
H_WING, H_BLOCK, H_PED, BW = 11.0, 14.0, 20.0, 18.0

def bays(d, x0, x1, Y, X, y0, y1, step=3.6, win=1.5, row2=None):
    n = max(1, int(round((x1 - x0) / step))); st = (x1 - x0) / n
    for i in range(n):
        cx = x0 + st * (i + 0.5)
        d.rectangle([X(cx - st / 2), Y(y1), X(cx - st / 2) + 10, Y(y0)], fill=CREAM_D)          # pilastra
        d.rectangle([X(cx - win / 2), Y(y1 - 0.6), X(cx + win / 2), Y(y0 + 0.6)], fill=WIN)
        d.line([X(cx), Y(y1 - 0.6), X(cx), Y(y0 + 0.6)], fill=CREAM, width=3)
        if row2: d.rectangle([X(cx - win / 2), Y(row2[1]), X(cx + win / 2), Y(row2[0])], fill=WIN)

def plinth(d, x0, x1, Y, X, h=3.0, seed=0):
    d.rectangle([X(x0), Y(h), X(x1), Y(0)], fill=GRANITE)
    for y in np.arange(0.5, h, 0.6): d.line([X(x0), Y(y), X(x1), Y(y)], fill=(150, 150, 146), width=2)
    for cx in np.arange(x0 + 1.8, x1, 3.6):
        d.rectangle([X(cx - 0.5), Y(1.8), X(cx + 0.5), Y(0.6)], fill=(150, 50, 40))
        for k in range(1, 4): d.line([X(cx - 0.5 + k * 0.25), Y(1.8), X(cx - 0.5 + k * 0.25), Y(0.6)], fill=(90, 30, 24), width=2)

def front_texture(L):
    W, H = int(L * PX), int(H_PED * PX); Y = lambda m: H - m * PX; X = lambda m: m * PX
    im = K.ashlar(W, H, PX, CREAM, seed=21, block=(1.2, 0.6), var=6, jv=-16); d = ImageDraw.Draw(im)
    for x0, x1 in ((0, BW), (L - BW, L)):           # blocs amb frontó
        plinth(d, x0, x1, Y, X)
        bays(d, x0, x1, Y, X, 3.2, 8.4, row2=(9.2, 12.8))
        d.rectangle([X(x0), Y(H_BLOCK + 0.1), X(x1), Y(H_BLOCK - 0.7)], fill=CREAM_D)       # cornisa
        cx = (x0 + x1) / 2                                                                   # finestral en arc al timpà
        K.arch_opening(d, X(cx), X(3.4), Y(H_BLOCK + 0.3), Y(H_BLOCK + 4.0), WIN, frame=CREAM_D, fw=6)
        for k in (-1, 0, 1): d.line([X(cx + k * 0.6), Y(H_BLOCK + 3.6), X(cx + k * 0.6), Y(H_BLOCK + 0.3)], fill=CREAM, width=3)
        for u in np.linspace(x0, x1, 40):                                                    # motllura inclinada
            v = H_BLOCK + (H_PED - H_BLOCK) * (1 - abs(u - cx) / (BW / 2))
            d.rectangle([X(u) - 4, Y(v) - 2, X(u) + 4, Y(v) + 12], fill=CREAM_D)
    # ala central: columnata i rètol
    x0, x1 = BW, L - BW
    d.rectangle([X(x0), Y(H_WING), X(x1), Y(0)], fill=CREAM)
    d.rectangle([X(x0), Y(5.4), X(x1), Y(0.4)], fill=(70, 66, 60))
    for cx in np.arange(x0 + 1.0, x1, 3.0):
        d.rectangle([X(cx - 0.3), Y(5.4), X(cx + 0.3), Y(0.4)], fill=(196, 194, 186))
    d.rectangle([X(x0), Y(0.4), X(x1), Y(0)], fill=GRANITE)
    d.rectangle([X(x0), Y(7.2), X(x1), Y(5.4)], fill=CREAM_D)
    d.text((X((x0 + x1) / 2), Y(6.3)), "LLOBET - GURI S.A.", font=K.font("DejaVuSans-Bold.ttf", 26), fill=(70, 64, 56), anchor="mm")
    bays(d, x0, x1, Y, X, 7.4, 10.6, step=2.4, win=1.2)
    d.rectangle([X(x0), Y(H_WING + 0.1), X(x1), Y(H_WING - 0.5)], fill=CREAM_D)
    return im

def side_texture():
    w, h = 7.2, H_WING; W, H = int(w * PX), int(h * PX); Y = lambda m: H - m * PX; X = lambda m: m * PX
    im = K.ashlar(W, H, PX, CREAM, seed=22, block=(1.2, 0.6), var=6, jv=-16); d = ImageDraw.Draw(im)
    plinth(d, 0, w, Y, X); bays(d, 0, w, Y, X, 3.2, 10.2)
    d.rectangle([0, Y(h), W, Y(h - 0.5)], fill=CREAM_D)
    return im

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--map", required=True); ap.add_argument("--geojson", required=True)
    a = ap.parse_args()
    ctx = K.MapCtx(a.map, a.geojson)
    poly, _ = ctx.building_at(LON, LAT)
    pts = np.array(poly.exterior.coords)
    # façana principal: l'aresta llarga que dona a la carretera (la més al sud-est, ~72 m)
    edges = [(pts[i], pts[i + 1]) for i in range(len(pts) - 1)]
    cand = [e for e in edges if 60 < np.linalg.norm(e[1] - e[0]) < 85]
    F0, F1 = min(cand, key=lambda e: (e[0][1] + e[1][1]) - 0.3 * (e[0][0] + e[1][0]))
    L = float(np.linalg.norm(F1 - F0)); ax = (F1 - F0) / L
    inward = np.array([-ax[1], ax[0]])
    from shapely.geometry import Point
    if not poly.contains(Point((F0 + F1) / 2 + inward * 2)): inward = -inward
    print(f"Fàbrica: façana principal {L:.1f} m")

    ctx.remove_inside(poly)
    side = side_texture()
    parts = {"Fabrica_parets": K.walls(poly.exterior.coords, 0, H_WING, img=side, repeat=7.2),
             "Fabrica_terrat": K.cap(poly, H_WING, (150, 146, 140))}
    # blocs dels extrems amb teulada a dues aigües
    for i, s0 in enumerate((0.0, L - BW)):
        A = F0 + ax * s0; D = A + ax * BW; B = A + inward * BW; C = D + inward * BW
        blk = Polygon([A, D, C, B])
        parts[f"Fabrica_bloc{i}"] = K.walls(list(blk.exterior.coords), 0, H_BLOCK, img=side, repeat=7.2, v_span=H_WING)
        parts[f"Fabrica_teulada{i}"] = K.gable_roof(A, B, C, D, H_BLOCK, H_PED - 0.6, (172, 96, 64))
    # façana amb silueta (frontons)
    outline = [(0, 0), (L, 0), (L, H_BLOCK), (L - BW / 2, H_PED), (L - BW, H_BLOCK), (L - BW, H_WING),
               (BW, H_WING), (BW, H_BLOCK), (BW / 2, H_PED), (0, H_BLOCK)]
    fimg = front_texture(L); fimg.save(os.path.join(HERE, "fabrica_facana.png"))
    parts["Fabrica_facana"] = K.facade_plane(F0 - inward * 0.15, ax, L, outline, fimg, H_PED, -inward)
    c = poly.centroid.coords[0]
    for nm, m in parts.items(): ctx.add(c, nm, m)
    print("Desat:", ctx.save())

if __name__ == "__main__":
    main()
