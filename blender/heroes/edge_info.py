"""Ajuda: per a cada aresta d'un edifici, llargada, azimut de la normal exterior i si dona a l'exterior (no a un veí)."""
import math, numpy as np
from shapely.geometry import Point, Polygon, shape
from shapely.strtree import STRtree

def neighbours(ctx, poly, R=40):
    c = np.array(poly.centroid.coords[0]); out = []
    for f in ctx.feats:
        g = shape(f["geometry"])
        if g.geom_type == "MultiPolygon": g = max(g.geoms, key=lambda q: q.area)
        lo, la = g.centroid.x, g.centroid.y
        p = ctx.ll(lo, la)
        if np.hypot(*(p - c)) > R + 40: continue
        q = ctx.to_local(g)
        if q.equals(poly) or q.distance(poly) > 0.5 + R or q.symmetric_difference(poly).area < 1: continue
        out.append(q)
    return out

def edges(ctx, poly):
    pts = [np.array(p, float) for p in poly.exterior.coords][:-1]
    if not Polygon(pts).exterior.is_ccw: pts = pts[::-1]
    nb = neighbours(ctx, poly)
    res = []
    for i in range(len(pts)):
        a, b = pts[i], pts[(i + 1) % len(pts)]; L = np.linalg.norm(b - a)
        t = (b - a) / max(L, 1e-9); n = np.array([t[1], -t[0]])          # CCW → normal exterior a la dreta
        az = math.degrees(math.atan2(n[0], n[1])) % 360
        m = (a + b) / 2 + n * 1.5
        clear = not any(q.contains(Point(m)) for q in nb) and not poly.contains(Point(m))
        res.append(dict(i=i, a=a, b=b, L=L, az=az, clear=clear))
    return res
