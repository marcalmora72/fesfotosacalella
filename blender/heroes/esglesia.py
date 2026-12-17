#!/usr/bin/env python3
"""Església de Santa Maria i Sant Nicolau (Calella), low poly amb textures dibuixades.
Ús: python3 esglesia.py --map OUT_DIR --geojson raw/calella_overture.geojson"""
import argparse, os
import numpy as np, trimesh
from PIL import Image, ImageDraw
from shapely.geometry import Polygon
import landmark_kit as K

HERE = os.path.dirname(os.path.abspath(__file__))
LON, LAT = 2.658452, 41.613781
STONE = (206, 172, 124); STONE_D = (176, 140, 96); TILE = (168, 92, 60); GLASS = (62, 92, 150)
FW, F_EAVE, F_PEAK = 18.0, 16.0, 25.0          # façana
NAVE_W, NAVE_H, NAVE_R = 15.0, 17.0, 21.0       # nau central
CHAP_H = 10.0                                   # capelles laterals
PX = 30

def facade_profile(u):
    c = abs(u / FW - 0.5) * 2
    if c > 0.8: return F_EAVE
    return F_EAVE + (F_PEAK - F_EAVE) * np.sqrt(max(0.0, 1 - (c / 0.8) ** 2))

def facade_texture():
    W, H = int(FW * PX), int(F_PEAK * PX); Y = lambda m: H - m * PX
    im = K.ashlar(W, H, PX, STONE, seed=3, block=(1.0, 0.5)); d = ImageDraw.Draw(im)
    cx = W / 2
    # motllura de la corba superior
    pts = [(u * PX, Y(facade_profile(u)) + 12) for u in np.linspace(0, FW, 160)]
    d.line(pts, fill=STONE_D, width=14)
    # pilastres laterals
    for x0 in (0, W - 0.9 * PX): d.rectangle([x0, Y(F_EAVE), x0 + 0.9 * PX, H], fill=(214, 182, 136))
    d.rectangle([0, Y(F_EAVE + 0.2), W, Y(F_EAVE - 0.4)], fill=STONE_D)
    # rosassa
    r = 2.1 * PX; cy = Y(14.0)
    d.ellipse([cx - r - 12, cy - r - 12, cx + r + 12, cy + r + 12], fill=STONE_D)
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=GLASS)
    for k in range(8):
        a = k * np.pi / 4; d.line([cx, cy, cx + r * np.cos(a), cy + r * np.sin(a)], fill=STONE_D, width=4)
    d.ellipse([cx - r * .3, cy - r * .3, cx + r * .3, cy + r * .3], fill=STONE_D)
    # òcul superior
    d.ellipse([cx - 14, Y(20.5) - 14, cx + 14, Y(20.5) + 14], fill=(70, 60, 50))
    # portada: marc de pedra, porta i fornícula
    d.rectangle([cx - 2.6 * PX, Y(6.8), cx + 2.6 * PX, H], fill=(222, 196, 152))
    d.rectangle([cx - 1.5 * PX, Y(4.6), cx + 1.5 * PX, H], fill=(60, 40, 30))
    d.line([cx, Y(4.6), cx, H], fill=(35, 25, 20), width=3)
    for dx in (-2.2, 2.2): d.rectangle([cx + (dx - .25) * PX, Y(6.8), cx + (dx + .25) * PX, H], fill=(200, 176, 132))
    K.arch_opening(d, cx, 1.4 * PX, Y(7.4), Y(10.0), (150, 128, 96), frame=(222, 196, 152), fw=8)
    d.ellipse([cx - 10, Y(9.0) - 10, cx + 10, Y(9.0) + 10], fill=(236, 230, 220))     # imatge
    d.rectangle([cx - 8, Y(9.0), cx + 8, Y(7.6)], fill=(236, 230, 220))
    # finestretes laterals
    for dx in (-6.5, 6.5): d.rectangle([cx + (dx - .5) * PX, Y(9.5), cx + (dx + .5) * PX, Y(8.0)], fill=(50, 70, 60))
    d.rectangle([0, Y(0.6), W, H], fill=STONE_D)
    return im

def tower_texture(w_m, h_m):
    W, H = int(w_m * PX), int(h_m * PX); Y = lambda m: H - m * PX
    im = K.ashlar(W, H, PX, (212, 180, 132), seed=5, block=(0.8, 0.45)); d = ImageDraw.Draw(im)
    for y in (9.5, 18.5, h_m - 0.6):
        d.rectangle([0, Y(y + 0.5), W, Y(y)], fill=STONE_D)
    K.arch_opening(d, W / 2, 0.6 * PX, Y(14.5), Y(16.8), (50, 42, 36))
    d.rectangle([W / 2 - 6, Y(22.5), W / 2 + 6, Y(21.0)], fill=(50, 42, 36))
    return im

def belfry_texture(face_w, h_m):
    W, H = int(face_w * PX), int(h_m * PX); Y = lambda m: H - m * PX
    im = K.ashlar(W, H, PX, (216, 186, 140), seed=6, block=(0.7, 0.4)); d = ImageDraw.Draw(im)
    K.arch_opening(d, W / 2, 0.9 * PX, Y(1.0), Y(h_m - 1.2), (40, 34, 30), frame=(226, 200, 156), fw=5)
    d.rectangle([0, Y(h_m), W, Y(h_m - 0.4)], fill=STONE_D)
    return im

def lantern_texture(face_w, h_m):
    W, H = int(face_w * PX), int(h_m * PX); Y = lambda m: H - m * PX
    im = K.noisy(W, H, (222, 196, 150), 5, 7); d = ImageDraw.Draw(im)
    K.arch_opening(d, W / 2, 0.55 * PX, Y(0.6), Y(h_m - 0.7), (40, 34, 30), frame=(236, 214, 170), fw=4)
    return im

def drum_texture(face_w, h_m):
    W, H = int(face_w * PX), int(h_m * PX); Y = lambda m: H - m * PX
    im = K.noisy(W, H, (236, 226, 206), 5, 8); d = ImageDraw.Draw(im)
    for y in np.arange(0.6, h_m, 1.2): d.rectangle([0, Y(y + 0.25), W, Y(y)], fill=(178, 104, 70))
    d.ellipse([W / 2 - 16, Y(h_m * .6) - 16, W / 2 + 16, Y(h_m * .6) + 16], fill=(60, 60, 70), outline=(240, 230, 210), width=4)
    return im

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--map", required=True); ap.add_argument("--geojson", required=True)
    a = ap.parse_args()
    ctx = K.MapCtx(a.map, a.geojson)
    poly, tags = ctx.building_at(LON, LAT)
    rect = np.array(poly.minimum_rotated_rectangle.exterior.coords[:4])
    edges = [(rect[i], rect[(i + 1) % 4]) for i in range(4)]
    # costat curt més a l'oest = façana
    shorts = sorted(edges, key=lambda e: np.linalg.norm(e[1] - e[0]))[:2]
    front = min(shorts, key=lambda e: (e[0][0] + e[1][0]))
    back = max(shorts, key=lambda e: (e[0][0] + e[1][0]))
    Fc, Bc = (front[0] + front[1]) / 2, (back[0] + back[1]) / 2
    L = float(np.linalg.norm(Bc - Fc)); ax = (Bc - Fc) / L
    lf = np.array([-ax[1], ax[0]])                       # esquerra mirant la façana des de fora (~nord)
    Wd = float(np.linalg.norm(front[1] - front[0]))
    P = lambda s, t: Fc + ax * s + lf * t
    print(f"Església: {L:.1f} x {Wd:.1f} m")

    ctx.remove_inside(poly)
    stone = K.ashlar(300, 300, PX, STONE, seed=1, block=(1.0, 0.5))
    parts = {}

    # capelles laterals (tota la planta)
    parts["Esglesia_capelles"] = ([K.walls(poly.exterior.coords, 0, CHAP_H, img=stone, repeat=10, v_span=10),
                                         K.cap(poly, CHAP_H, TILE)])
    # nau central
    nave = [P(0, -NAVE_W / 2), P(L - 6, -NAVE_W / 2), P(L - 6, NAVE_W / 2), P(0, NAVE_W / 2)]
    parts["Esglesia_nau"] = ([
        K.walls(nave + [nave[0]], CHAP_H, NAVE_H, img=stone, repeat=10, v_span=10),
        K.gable_roof(nave[0], nave[1], nave[2], nave[3], NAVE_H, NAVE_R, TILE)])
    # façana amb silueta corbada (una mica avançada)
    us = np.linspace(0, FW, 80)
    outline = [(0, 0), (FW, 0)] + [(u, facade_profile(u)) for u in us[::-1]]
    fimg = facade_texture(); fimg.save(os.path.join(HERE, "esglesia_facana.png"))
    origin = P(-0.4, -FW / 2 + 1.0)
    parts["Esglesia_facana"] = K.facade_plane(origin, lf, FW, outline, fimg, F_PEAK, -ax)
    # boles de remat
    balls = []
    for u in (0.1 * FW, 0.9 * FW):
        b = trimesh.creation.icosphere(1, radius=0.45); b.apply_translation(K.G(origin + lf * u - ax * 0.2, F_EAVE + 0.9)); balls.append(b)
    b = K.merge(balls); b.visual = trimesh.visual.TextureVisuals(material=K.col_mat(STONE)); parts["Esglesia_boles"] = b

    # campanar a l'esquerra de la façana
    tw = 6.4; ts0, tt0 = -1.0, FW / 2 + 1.0
    sq = [P(ts0, tt0), P(ts0 + tw, tt0), P(ts0 + tw, tt0 + tw), P(ts0, tt0 + tw)]
    tc = P(ts0 + tw / 2, tt0 + tw / 2)
    SH = 27.0
    timg = tower_texture(tw, SH)
    oct_r = 3.3; face = 2 * oct_r * np.sin(np.pi / 8)
    rot = np.arctan2(ax[1], ax[0]) + np.pi / 8
    ring8 = K.regular_poly(tc, oct_r, 8, rot)
    lr = 1.9; lface = 2 * lr * np.sin(np.pi / 8); lring = K.regular_poly(tc, lr, 8, rot)
    parts["Esglesia_campanar"] = ([
        K.walls(sq + [sq[0]], 0, SH, img=timg, center=tc),
        K.cap(Polygon(sq), SH, (196, 164, 118)),
        K.walls(ring8 + [ring8[0]], SH, SH + 7.0, img=belfry_texture(face, 7.0), center=tc),
        K.walls(K.regular_poly(tc, oct_r + 0.4, 8, rot) + [K.regular_poly(tc, oct_r + 0.4, 8, rot)[0]], SH + 7.0, SH + 8.0,
                color=(226, 204, 160), center=tc),
        K.cap(Polygon(K.regular_poly(tc, oct_r + 0.4, 8, rot)), SH + 8.0, (200, 170, 124)),
        K.walls(lring + [lring[0]], SH + 8.0, SH + 11.5, img=lantern_texture(lface, 3.5), center=tc),
        K.dome(tc, lr + 0.1, SH + 11.5, (178, 70, 50)),
    ])
    fin = trimesh.creation.icosphere(1, radius=0.3); fin.apply_translation(K.G(tc, SH + 11.5 + lr + 0.3))
    fin.visual = trimesh.visual.TextureVisuals(material=K.col_mat((200, 160, 80))); parts["Esglesia_remat"] = fin

    # cimbori octogonal sobre el creuer
    dc = P(L - 15, 0); dr = 6.0; dface = 2 * dr * np.sin(np.pi / 8); dring = K.regular_poly(dc, dr, 8, rot)
    parts["Esglesia_cimbori"] = ([
        K.walls(dring + [dring[0]], NAVE_H - 2, NAVE_H + 5, img=drum_texture(dface, 7.0), center=dc),
        K.pyramid(dc, dr + 0.4, 8, NAVE_H + 5, NAVE_H + 8.5, TILE, rot)])

    for nm, m in parts.items():
        ms = m if isinstance(m, (list, tuple)) else [m]
        for i, mm in enumerate(ms): ctx.add(poly.centroid.coords[0], f"{nm}_{i}" if len(ms) > 1 else nm, mm)
    print("Desat:", ctx.save())

if __name__ == "__main__":
    main()
