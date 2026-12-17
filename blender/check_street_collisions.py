"""
Comprova que la màscara de col·lisions no talli cap carrer (parets invisibles).

Recorre tots els carrers transitables d'OpenStreetMap (blender/data/calella_osm.osm) sobre
public/models/calella_collision.bin + calella_heroes.json, amb la mateixa lògica que
CalellaLoader.isBlocked, i informa de:
  * trams de carrer fora de la xarxa caminable principal (carrers tancats del tot);
  * punts on tota la secció del carrer queda bloquejada (pas lliure < 1 m).

Ús (després de `npm run build:level`):
    python blender/check_street_collisions.py
Requereix numpy, scipy i shapely (els mateixos paquets que el generador del nivell).
Surt amb codi 1 si hi ha cap carrer tallat del tot.
"""
from __future__ import annotations

import json
import math
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
import shapely
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
MODELS = ROOT / "public" / "models"
WALK = {"residential", "living_street", "pedestrian", "footway", "path", "steps", "tertiary", "secondary",
        "primary", "unclassified", "service", "cycleway", "track", "tertiary_link", "secondary_link", "primary_link"}
HALF = {"primary": 6, "secondary": 5, "tertiary": 5, "residential": 3.5, "living_street": 3, "pedestrian": 4,
        "unclassified": 3.5, "service": 2.5, "footway": 1.5, "path": 1.2, "steps": 1.2, "cycleway": 1.5, "track": 2}

meta = json.loads((MODELS / "calella_level.json").read_text(encoding="utf-8"))
c = meta["collision"]
nx, nz, cell = c["nx"], c["nz"], c["cell"]
grid = np.unpackbits(np.frombuffer((MODELS / "calella_collision.bin").read_bytes(), np.uint8),
                     bitorder="little")[: nx * nz].reshape(nz, nx).astype(bool)

# Edificis singulars: dins de 'polygon' mana 'solid' (com a CalellaLoader.isBlocked)
xs = c["x0"] + (np.arange(nx) + 0.5) * cell
zs = c["z0"] + (np.arange(nz) + 0.5) * cell
heroes_path = MODELS / "calella_heroes.json"
heroes = json.loads(heroes_path.read_text(encoding="utf-8"))["footprints"] if heroes_path.exists() else []
for h in heroes:
    if not h.get("solid") or len(h["solid"]) < 3:
        continue
    hide, solid = shapely.Polygon(h["polygon"]), shapely.Polygon(h["solid"])
    x0, z0, x1, z1 = hide.bounds
    i0, i1 = np.searchsorted(xs, [x0, x1])
    j0, j1 = np.searchsorted(zs, [z0, z1])
    X, Z = np.meshgrid(xs[i0:i1], zs[j0:j1])
    inside = shapely.contains_xy(hide, X, Z)
    grid[j0:j1, i0:i1][inside] = shapely.contains_xy(solid, X, Z)[inside]


def cell_of(x: float, z: float) -> tuple[int, int] | None:
    i, j = math.floor((x - c["x0"]) / cell), math.floor((z - c["z0"]) / cell)
    return (j, i) if 0 <= i < nx and 0 <= j < nz else None


def blocked(x: float, z: float) -> bool:
    rc = cell_of(x, z)
    return True if rc is None else bool(grid[rc])


labels, _ = ndimage.label(~grid)
sizes = np.bincount(labels.ravel())
sizes[0] = 0
main_label = sizes.argmax()

o_lat, o_lon = meta["origin"]["lat"], meta["origin"]["lon"]
cos0 = math.cos(math.radians(o_lat))


def ll2xz(lat: float, lon: float) -> tuple[float, float]:
    return math.radians(lon - o_lon) * 6_378_137.0 * cos0, -math.radians(lat - o_lat) * 6_378_137.0


osm = ET.parse(ROOT / "blender" / "data" / "calella_osm.osm").getroot()
nodes = {n.get("id"): (float(n.get("lat")), float(n.get("lon"))) for n in osm.iter("node")}
cut, walls, samples = {}, [], 0
for w in osm.iter("way"):
    t = {k.get("k"): k.get("v") for k in w.iter("tag")}
    hw = t.get("highway")
    if hw not in WALK or t.get("tunnel") or t.get("bridge") or t.get("covered") == "yes" or t.get("indoor") == "yes" \
            or t.get("layer", "0").startswith("-") or t.get("access") in ("private", "no"):
        continue
    pts = [ll2xz(*nodes[r.get("ref")]) for r in w.iter("nd") if r.get("ref") in nodes]
    pts = [p for p in pts if cell_of(*p) is not None]
    name, half = t.get("name", f"({hw} {w.get('id')})"), HALF.get(hw, 2.0)
    for (ax, az), (bx, bz) in zip(pts, pts[1:]):
        seg = math.hypot(bx - ax, bz - az)
        if seg < 1e-6:
            continue
        px, pz = -(bz - az) / seg, (bx - ax) / seg
        for k in range(max(1, int(seg))):
            x, z = ax + (bx - ax) * k / max(1, int(seg)), az + (bz - az) * k / max(1, int(seg))
            lab = labels[cell_of(x, z)]
            if lab:
                samples += 1
                if lab != main_label:
                    cut.setdefault(name, []).append((round(x), round(z)))
                continue
            run = best = 0
            for o in np.arange(-half, half + 1e-6, 0.25):
                run = 0 if blocked(x + px * o, z + pz * o) else run + 1
                best = max(best, run)
            if best * 0.25 < 1.0:
                walls.append((name, round(x), round(z)))

print(f"Mostres de carrer: {samples}")
print(f"Carrers tallats del tot (fora de la xarxa principal): {sum(len(v) for v in cut.values())} m")
for name, v in sorted(cut.items(), key=lambda kv: -len(kv[1]))[:20]:
    print(f"   {name}: {len(v)} m, p. ex. x={v[0][0]} z={v[0][1]}")
print(f"Punts amb tota la secció bloquejada (pas < 1 m): {len(walls)}  (sovint és un edifici visible sobre l'eix d'OSM)")
for name, x, z in walls[:20]:
    print(f"   {name}: x={x} z={z}")
sys.exit(1 if cut else 0)
