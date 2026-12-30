#!/usr/bin/env python3
"""
Puig de Popa i Les Torretes: relleu real del turó, carrers de la urbanització, pistes de terra i senders.

El relleu del nivell és inventat a ponent de x≈-1300 (el cim de Les Torretes hi era 16 m massa baix) i hi faltaven
tots els camins. Aquest script n'escriu dues capes que el joc posa en carregar, sense regenerar la ciutat:
  * public/data/relleu_popa.json: alçada nova dels nodes de la graella de 10 m → src/world/terrainPatch.ts
  * public/data/puig_de_popa.json: carrers i camins, mateix format que roundabouts.json → src/world/Roundabouts.ts

Fonts:
  * relleu: model d'elevacions LiDAR 2021-2023 de l'ICGC (CC BY 4.0), a 2 m → blender/data/popa/relleu_2m.npz
  * traçat: © OpenStreetMap contributors (ODbL) → blender/data/popa/vies_osm.json
PROVISIONAL: al nord de z=-130 no hi ha LiDAR baixat i el relleu nou s'esvaeix en 200 m; l'amplada dels senders.

Ús: python blender/build_puig_de_popa.py   (després de build_roundabouts.py i abans de build_coast.py, que hi enganxa la costa; `npm run build:level` ja el crida)
"""
import json
import math

import numpy as np
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union

import build_roundabouts as rb
from build_capaspre import old_asphalt

POPA = rb.DATA / "popa"
MODELS = rb.ROOT / "public" / "models"
OUT_ROADS = rb.ROOT / "public" / "data" / "puig_de_popa.json"
OUT_RELIEF = rb.ROOT / "public" / "data" / "relleu_popa.json"

# Metres locals (x a l'est, z al sud) → UTM 31N ETRS89. Error < 2 cm.
UTM = ((1.0011229, -0.0041092, 471533.2592), (-0.0041249, -0.9973237, 4606949.0564))

ROAD_CORE, ROAD_FADE = 8.0, 14.0   # a menys de ROAD_CORE m de l'eix, el node porta la cota de la calçada
BLEND = 25.0                       # transició cap al relleu que no es toca
NORTH_Z, NORTH_FADE = -125.0, 200.0
N2_CLEAR = 4.0                     # marge terra endins de la N-II: la franja del costat la refà build_coast.py
Z_TRACK, Z_PATH = 0.13, 0.11

# Zones (x, z) que no es toquen: el costat de mar de la N-II, el turó del far (l'edifici ja hi està assentat),
# la piscina i el mirador, i tot el que és a llevant del carrer del Puig de Popa.
SEA_SIDE = [(-940, 400), (-938, 480), (-955, 600), (-990, 660), (-1060, 688), (-1150, 704), (-1260, 760), (-1400, 800),
            (-1590, 880), (-1830, 960), (-2100, 1060), (-2100, 1300), (-500, 1300), (-500, 400)]
LIGHTHOUSE = (-991, 620, 42)
EAST = [(-835, -2000), (-500, -2000), (-500, 1300), (-835, 1300)]
# Vies que ja dibuixa build_roundabouts.py i que també manen sobre el relleu; primer, la N-II i la rotonda
TRUNK = ("28483084", "380395864", "380395870", "380395866", "380395863", "380395861", "380395869", "380395867", "1087082449",
         "1087082448", "1492309303")
UNDERPASS = "130877647"  # passa per sota de la N-II: no mana sobre el relleu


class Relief:
    def __init__(self):
        z = np.load(POPA / "relleu_2m.npz")
        self.h, self.e0, self.n0, self.step = z["h"] / 10.0, float(z["e0"]), float(z["n0"]), float(z["pas"])

    def at(self, x, z):
        """Alçada real (m) a la posició local; fora del que s'ha baixat, la de la vora."""
        x, z = np.asarray(x, float), np.asarray(z, float)
        (a, b, c), (d, e, f) = UTM
        i = np.clip((a * x + b * z + c - self.e0) / self.step, 0, self.h.shape[1] - 1.001)
        j = np.clip((d * x + e * z + f - self.n0) / self.step, 0, self.h.shape[0] - 1.001)
        i0, j0 = i.astype(int), j.astype(int)
        u, v = i - i0, j - j0
        h = self.h
        return (h[j0, i0] * (1 - u) + h[j0, i0 + 1] * u) * (1 - v) + (h[j0 + 1, i0] * (1 - u) + h[j0 + 1, i0 + 1] * u) * v


def line_xz(points):
    return LineString([(x, -y) for x, y in (rb.ll2xy(*p) for p in points)])


def smooth_profile(line, relief, window):
    """Cota de l'eix cada 2 m, amb la mitjana de `window` metres: la calçada no segueix cada clot del LiDAR."""
    n = max(2, round(line.length / 2) + 1)
    pts = [line.interpolate(d) for d in np.linspace(0, line.length, n)]
    h = relief.at([p.x for p in pts], [p.y for p in pts])
    k = max(1, round(window / 2) | 1)
    pad = np.pad(h, k // 2, mode="edge")
    return np.convolve(pad, np.ones(k) / k, mode="valid"), line.length / (n - 1)


def build_relief(ways, relief, clear):
    level = json.loads((MODELS / "calella_level.json").read_text(encoding="utf-8"))["terrain"]
    x0, z0, cell, nx, nz = (level[k] for k in ("x0", "z0", "cell", "nx", "nz"))
    old = np.fromfile(MODELS / level["url"], "<i2").reshape(nz, nx) / 100.0
    axes = []
    for rank, line in ways:
        prof, step = smooth_profile(line, relief, 12)
        axes.append((rank, line, prof, step))
    keep = unary_union([Polygon(SEA_SIDE).buffer(N2_CLEAR), Polygon(EAST), Point(*LIGHTHOUSE[:2]).buffer(LIGHTHOUSE[2])])
    out = {}
    for row in range(nz):
        z = z0 + row * cell
        if z > 960:
            break
        fade_n = 1.0 if z >= NORTH_Z else 1 - (NORTH_Z - z) / NORTH_FADE
        if fade_n <= 0:
            continue
        for col in range(nx):
            x = x0 + col * cell
            if x > -835:
                break
            p = Point(x, z)
            d = keep.distance(p)
            if d <= 0:
                continue
            t = min(1.0, d / BLEND)
            weight = t * t * (3 - 2 * t) * fade_n * fade_n * (3 - 2 * fade_n)
            zc = max(z, NORTH_Z)  # sense LiDAR al nord: s'hi allarga el desnivell de la vora
            real = float(relief.at(x, zc))
            if z >= NORTH_Z:
                near = min(((rank, line.distance(p), line, prof, step) for rank, line, prof, step in axes if line.distance(p) < ROAD_FADE),
                           key=lambda a: (a[1] > ROAD_CORE, a[0], a[1]), default=None)
                if near:
                    _, dist, line, prof, step = near
                    axis = prof[min(len(prof) - 1, round(line.project(p) / step))]
                    k = min(1.0, max(0.0, (ROAD_FADE - dist) / (ROAD_FADE - ROAD_CORE)))
                    real += (axis - real) * k
            base = old[round((zc - z0) / cell), col]
            delta = (real - base) * weight
            if abs(delta) >= 0.05:
                out[(row, col)] = old[row, col] + delta
    rows, cols = [k[0] for k in out], [k[1] for k in out]
    r0, r1, c0, c1 = min(rows), max(rows), min(cols), max(cols)
    heights = [round(out[(r, c)] * 100) if (r, c) in out else None for r in range(r0, r1 + 1) for c in range(c0, c1 + 1)]
    OUT_RELIEF.write_text(json.dumps({
        "generatedBy": "blender/build_puig_de_popa.py",
        "attribution": ["Model d'elevacions LiDAR 2021-2023 © ICGC (CC BY 4.0)"],
        "format": "alçada en cm dels nodes de la graella del relleu, files de nord a sud; null = no es toca",
        "x0": x0 + c0 * cell, "z0": z0 + r0 * cell, "nx": c1 - c0 + 1, "nz": r1 - r0 + 1, "cm": heights,
        # Eixos dels camins (x, z en dm) i mitja amplada: PathClearing.ts en treu els arbres que el nivell hi planta
        "eixos": [{"mig": w / 2, "xz": [round(c * 10) for q in ln.coords for c in q]} for ln, w in clear],
    }, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"{OUT_RELIEF.name}: {len(out)} nodes, {OUT_RELIEF.stat().st_size / 1024:.0f} KB")


def main():
    data = json.loads((POPA / "vies_osm.json").read_text(encoding="utf-8"))["vies"]
    drawn = json.loads((rb.DATA / "rotondes" / "vies_osm.json").read_text(encoding="utf-8"))["vies"]
    ways = [(0 if v["id"] in TRUNK else 1, line_xz(v["punts"])) for v in drawn if v["id"] != UNDERPASS]
    ways += [(2, line_xz(v["punts"])) for v in data if v["classe"] != "sender"]
    build_relief([(r, ln) for r, ln in ways if ln.bounds[0] < -835], Relief(),
                 [(line_xz(v["punts"]), v["amplada"]) for v in data])

    def ribbon(classes, extra=0.0):
        return unary_union([LineString([rb.ll2xy(*p) for p in v["punts"]]).buffer(v["amplada"] / 2 + extra, quad_segs=3)
                            for v in data if v["classe"] in classes])

    old = old_asphalt()
    centre = Point(*rb.ll2xy(rb.ROUNDABOUTS[0]["lat"], rb.ROUNDABOUTS[0]["lon"])).buffer(rb.ROUNDABOUTS[0]["r_calcada"])
    old = unary_union([old, centre])
    streets = ribbon({"carrer", "servei"}).buffer(2.5, quad_segs=3).buffer(-2.5, quad_segs=3)
    asphalt = unary_union([p for p in rb.polys(streets.difference(old.buffer(-1.0))) if p.area > 3])
    rb.drape("Asfalt", asphalt, rb.Z_ASPHALT)
    whole = unary_union([asphalt, old])
    kerb = whole.buffer(0.35, join_style="mitre").difference(whole).intersection(ribbon({"carrer"}).buffer(1.0))
    rb.drape("Vorada", kerb, rb.Z_KERB)
    paved = whole.buffer(0.3)
    tracks = ribbon({"pista"}).difference(paved)
    rb.drape("Cami_Terra", tracks, Z_TRACK)
    rb.drape("Cami_Sender", ribbon({"sender"}).difference(unary_union([paved, tracks])), Z_PATH)
    rb.drop_lamps(asphalt.buffer(-0.6))

    OUT_ROADS.write_text(json.dumps({
        "generatedBy": "blender/build_puig_de_popa.py",
        "attribution": ["© OpenStreetMap contributors (ODbL v1.0)", "Ortofoto © ICGC (CC BY 4.0)"],
        "format": "triangles [x, z, alçada sobre el terra] en cm, eixos de Three.js",
        "neteja": [],
        "capes": rb.layers,
    }, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{OUT_ROADS.name}: {OUT_ROADS.stat().st_size / 1024:.0f} KB,", {k: len(v) // 9 for k, v in rb.layers.items()})


if __name__ == "__main__":
    main()
