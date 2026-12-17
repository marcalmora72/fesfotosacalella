#!/usr/bin/env python3
"""Ajuntament de Calella (edifici nou, cap oest de la plaça) i Ajuntament Vell (costat sud de la plaça).
Low poly amb façanes dibuixades a partir de fotos de referència.
Ús: python3 ajuntaments.py --map OUT_DIR --geojson raw/calella_overture.geojson"""
import argparse, os, json
import numpy as np
from PIL import ImageDraw
from shapely.geometry import Point, Polygon, shape
import landmark_kit as K

HERE = os.path.dirname(os.path.abspath(__file__))
PX = 40
PLACA = (2.657308, 41.613324)
NOU_XY = (852.0, -1087.0)       # coordenades locals (m) dins l'edifici
VELL_XY = (902.0, -1084.0)

def nou_texture(w=15.0, h=14.0):
    W, H = int(w * PX), int(h * PX); Y = lambda m: H - m * PX; X = lambda m: m * PX
    im = K.ashlar(W, H, PX, (228, 214, 186), seed=11, block=(1.2, 0.6), var=6, jv=-18); d = ImageDraw.Draw(im)
    # planta baixa: tres arcs
    for i in range(3):
        cx = X(w * (i + 0.5) / 3)
        K.arch_opening(d, cx, X(3.2), Y(0), Y(4.3), (96, 74, 52), frame=(214, 198, 168), fw=6)
        d.rectangle([cx - X(1.2), Y(2.6), cx + X(1.2), Y(0)], fill=(70, 56, 44))
    d.rectangle([0, Y(4.9), W, Y(4.6)], fill=(206, 190, 160))
    # primer pis: tres balconeres amb barana
    for i in range(3):
        cx = X(w * (i + 0.5) / 3)
        d.rectangle([cx - X(0.9), Y(8.0), cx + X(0.9), Y(5.1)], fill=(60, 52, 46))
        d.rectangle([cx - X(1.1), Y(6.2), cx + X(1.1), Y(5.1)], outline=(40, 40, 40), width=3)
        for x in np.arange(cx - X(1.1), cx + X(1.1), 9): d.line([x, Y(6.2), x, Y(5.1)], fill=(40, 40, 40), width=2)
    # segon pis: quatre finestres
    for i in range(4):
        cx = X(w * (i + 0.5) / 4)
        d.rectangle([cx - X(0.7), Y(10.6), cx + X(0.7), Y(8.8)], fill=(66, 58, 50), outline=(206, 190, 160), width=4)
    # àtic de vidre reculat
    d.rectangle([0, Y(h), W, Y(11.2)], fill=(84, 90, 92))
    for x in np.arange(0, W, X(1.25)): d.line([x, Y(h), x, Y(11.2)], fill=(200, 196, 186), width=4)
    d.rectangle([0, Y(h), W, Y(h - 0.3)], fill=(220, 214, 200))
    return im

def vell_texture(w=18.0, h=10.0):
    W, H = int(w * PX), int(h * PX); Y = lambda m: H - m * PX; X = lambda m: m * PX
    im = K.noisy(W, H, (244, 242, 236), 3, 12); d = ImageDraw.Draw(im)
    STONE = (200, 194, 180)
    d.rectangle([0, Y(0.5), W, H], fill=(214, 210, 200))
    # planta baixa
    d.rectangle([X(0.12 * w) - X(1), Y(2.9), X(0.12 * w) + X(1), Y(0.9)], fill=(70, 60, 54), outline=(250, 250, 248), width=6)
    cx = X(0.42 * w); d.rectangle([cx - X(1.2), Y(3.6), cx + X(1.2), Y(0)], fill=STONE)
    d.rectangle([cx - X(0.9), Y(3.2), cx + X(0.9), Y(0)], fill=(76, 70, 64))                     # entrada vidre
    cx = X(0.72 * w); d.rectangle([cx - X(1.15), Y(3.8), cx + X(1.15), Y(0)], fill=STONE)
    d.rectangle([cx - X(0.85), Y(3.4), cx + X(0.85), Y(0)], fill=(196, 30, 34))                    # porta vermella
    d.line([cx, Y(3.4), cx, Y(0)], fill=(140, 20, 24), width=3)
    for yy in (0.8, 1.9, 2.8): d.rectangle([cx - X(0.7), Y(yy + 0.5), cx - X(0.1), Y(yy)], outline=(150, 22, 26), width=2); \
        d.rectangle([cx + X(0.1), Y(yy + 0.5), cx + X(0.7), Y(yy)], outline=(150, 22, 26), width=2)
    # placa «Ajuntament Vell» entre l'entrada de vidre i la porta vermella (abans quedava tallada a la vora)
    px0, px1 = X(0.53 * w), X(0.62 * w)
    d.rectangle([px0 - 3, Y(2.75) - 3, px1 + 3, Y(2.15) + 3], fill=(190, 182, 166))
    d.rectangle([px0, Y(2.75), px1, Y(2.15)], fill=(236, 232, 222))
    d.text(((px0 + px1) / 2, Y(2.58)), "AJUNTAMENT", font=K.font("DejaVuSerif.ttf", 11), fill=(90, 80, 66), anchor="mm")
    d.text(((px0 + px1) / 2, Y(2.33)), "VELL", font=K.font("DejaVuSerif.ttf", 11), fill=(90, 80, 66), anchor="mm")
    # cornisa entre plantes
    d.rectangle([0, Y(4.3), W, Y(4.05)], fill=(230, 228, 220))
    # primer pis: balconeres amb balcó de ferro
    wins = [0.12, 0.3, 0.52, 0.74, 0.9]
    for fx in wins:
        cx = X(fx * w)
        d.rectangle([cx - X(0.55), Y(7.4), cx + X(0.55), Y(4.6)], fill=(70, 72, 76), outline=(236, 232, 222), width=5)
        d.rectangle([cx - X(0.8), Y(7.75), cx + X(0.8), Y(7.45)], fill=(236, 232, 222))
    for x0, x1 in ((0.04, 0.38), (0.44, 0.6), (0.66, 0.98)):
        d.rectangle([X(x0 * w), Y(4.7), X(x1 * w), Y(4.45)], fill=(180, 176, 168))
        d.rectangle([X(x0 * w), Y(5.7), X(x1 * w), Y(4.7)], outline=(36, 36, 38), width=3)
        for x in np.arange(X(x0 * w), X(x1 * w), 8): d.line([x, Y(5.7), x, Y(4.7)], fill=(36, 36, 38), width=2)
    # cornisa i ampit amb balustres i placa
    d.rectangle([0, Y(8.35), W, Y(8.0)], fill=(226, 222, 212))
    for x0, x1 in ((0.15, 0.32), (0.68, 0.85)):
        for x in np.arange(X(x0 * w), X(x1 * w), 10): d.rectangle([x, Y(9.4), x + 5, Y(8.6)], fill=(210, 206, 196))
    d.rectangle([X(0.4 * w), Y(9.9), X(0.6 * w), Y(8.5)], fill=(248, 246, 240), outline=(220, 216, 206), width=3)
    d.text((X(0.5 * w), Y(9.0)), "AJUNTAMENT", font=K.font("DejaVuSerif.ttf", 15), fill=(150, 146, 136), anchor="mm")
    return im

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--map", required=True); ap.add_argument("--geojson", required=True)
    a = ap.parse_args()
    ctx = K.MapCtx(a.map, a.geojson)
    # plaça (àrea de vianants) per saber quines parets hi donen
    gj = json.load(open(a.geojson))
    p = Point(*PLACA)
    plaza = min((shape(f["geometry"]) for f in gj["features"] if f["properties"].get("area") == "yes"), key=lambda g: g.distance(p))
    plaza = ctx.to_local(plaza)
    front = lambda a_, b_: plaza.distance(Point((a_ + b_) / 2)) < 3.5 and np.linalg.norm(b_ - a_) > 2

    def pick(xy):
        pt = Point(xy)
        polys = [(Polygon(ctx.to_local(shape(f["geometry"])).exterior), f) for f in ctx.feats
                 if shape(f["geometry"]).geom_type == "Polygon"]
        return min(polys, key=lambda t: t[0].distance(pt))[0]

    nou, vell = pick(NOU_XY), pick(VELL_XY)
    for nm, poly, img, h, col in (("Ajuntament", nou, nou_texture(), 14.0, (226, 212, 186)),
                                  ("Ajuntament_Vell", vell, vell_texture(), 10.0, (240, 238, 232))):
        img.save(os.path.join(HERE, nm.lower() + "_facana.png"))
        ctx.remove_inside(poly)
        ms = K.facade_block(poly, h, front, img, side_color=col, roof_color=(150, 140, 130))
        for i, m in enumerate(ms): ctx.add(poly.centroid.coords[0], f"{nm}_{i}", m)
        print(nm, round(poly.area), "m²")
    print("Desat:", ctx.save())

if __name__ == "__main__":
    main()
