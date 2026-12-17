"""
Col·loca les parades del Carrilet al voral d'un carrer o carretera real (OpenStreetMap).

Per a cada parada es declara el carrer on és (nom OSM) i un punt d'ancoratge (la cruïlla o
el lloc que indica el plànol oficial). El script busca el punt més proper d'aquell carrer a
l'ancoratge, calcula la direcció de la calçada i desplaça la parada fins al voral del costat
indicat (mitja amplada de la calçada, la mateixa que fa servir build_calella_level.py, més
1,2 m de vorera). Escriu el resultat a src/data/carriletStops.generated.ts.

Ús:  python blender/build_carrilet_stops.py
"""

from __future__ import annotations

import json
import math
import os
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OSM = os.path.join(ROOT, "blender", "data", "calella_osm.osm")
LEVEL = os.path.join(ROOT, "public", "models", "calella_level.json")
OUT = os.path.join(ROOT, "src", "data", "carriletStops.generated.ts")

# Mateixes amplades que build_calella_level.py (ROAD_W)
ROAD_W = {
    "motorway": 14, "trunk": 12, "primary": 11, "primary_link": 7, "secondary": 9, "tertiary": 8,
    "unclassified": 6.5, "residential": 6.5, "service": 4.5, "living_street": 6, "pedestrian": 7,
}
# El Carrilet és un vehicle: només calçades per on pot circular
DRIVABLE = {"primary", "primary_link", "secondary", "tertiary", "unclassified", "residential", "service", "living_street"}
SIDEWALK_M = 1.2
EARTH_R = 6378137.0

# ---------------------------------------------------------------------------
# Parades: carrer (noms OSM acceptats), ancoratge (lat, lon) i costat de la calçada.
# side: "mar" / "muntanya" (sud-est / nord-oest a Calella) o "ancoratge" (costat on cau l'ancoratge);
# sideRef [lat, lon]: la parada va al voral del costat d'aquest punt (té prioritat sobre side).
# Les dades són a blender/carrilet_stops_src.json (cada parada hi diu d'on surt la seva posició).
# ---------------------------------------------------------------------------
STOPS: list[dict] = json.load(open(os.path.join(os.path.dirname(__file__), "carrilet_stops_src.json"), encoding="utf-8"))


def load_origin():
    with open(LEVEL, encoding="utf-8") as f:
        o = json.load(f)["origin"]
    return o["lat"], o["lon"]


LAT0, LON0 = load_origin()
COS0 = math.cos(math.radians(LAT0))


def ll2xz(lat, lon):
    """Mateixa projecció que CalellaLoader.latLonToLocal (+X est, -Z nord)."""
    return math.radians(lon - LON0) * EARTH_R * COS0, -math.radians(lat - LAT0) * EARTH_R


def xz2ll(x, z):
    return LAT0 + math.degrees(-z / EARTH_R), LON0 + math.degrees(x / (EARTH_R * COS0))


def load_ways():
    root = ET.parse(OSM).getroot()
    nodes = {n.get("id"): (float(n.get("lat")), float(n.get("lon"))) for n in root.iter("node")}
    ways = []
    for w in root.iter("way"):
        tags = {t.get("k"): t.get("v") for t in w.iter("tag")}
        if tags.get("highway") not in DRIVABLE or "name" not in tags:
            continue
        pts = [ll2xz(*nodes[nd.get("ref")]) for nd in w.iter("nd") if nd.get("ref") in nodes]
        if len(pts) >= 2:
            ways.append((tags, pts))
    return ways


def nearest_on_polyline(pts, px, pz):
    best = None
    for (ax, az), (bx, bz) in zip(pts, pts[1:]):
        dx, dz = bx - ax, bz - az
        L2 = dx * dx + dz * dz
        if L2 == 0:
            continue
        t = max(0.0, min(1.0, ((px - ax) * dx + (pz - az) * dz) / L2))
        qx, qz = ax + t * dx, az + t * dz
        d = math.hypot(px - qx, pz - qz)
        if best is None or d < best[0]:
            L = math.sqrt(L2)
            best = (d, qx, qz, dx / L, dz / L)
    return best


def main():
    ways = load_ways()
    out = []
    for s in STOPS:
        ax, az = ll2xz(s["anchor"][0], s["anchor"][1])
        if s.get("fixed"):
            # Carrer que no és a l'OSM del nivell: centre de calçada = ancoratge, direcció del plànol
            dx, dz = ll2xz(s["dirTo"][0], s["dirTo"][1])
            L = math.hypot(dx - ax, dz - az)
            best = ((0.0, ax, az, (dx - ax) / L, (dz - az) / L), {"name": s["name"], "highway": "residential"})
        else:
            best = None
        for tags, pts in ([] if s.get("fixed") else ways):
            if tags["name"] not in s["street"]:
                continue
            r = nearest_on_polyline(pts, ax, az)
            if r and (best is None or r[0] < best[0][0]):
                best = (r, tags)
        if best is None:
            raise SystemExit(f"{s['id']}: cap carrer transitable amb nom {s['street']}")
        (d, qx, qz, tx, tz), tags = best
        nx, nz = -tz, tx  # normal de la calçada
        side = s.get("side", "ancoratge")
        if "sideRef" in s:
            # Costat on cau un punt de referència (p. ex. l'edifici al qual dona servei la parada)
            rx, rz = ll2xz(s["sideRef"][0], s["sideRef"][1])
            sign = 1 if (rx - qx) * nx + (rz - qz) * nz >= 0 else -1
        elif side == "ancoratge":
            sign = 1 if (ax - qx) * nx + (az - qz) * nz >= 0 else -1
        else:
            # A Calella el mar és al sud-est: (x, z) = (+0.6, +0.8) aprox. en coordenades Three.js
            sea = (0.6, 0.8)
            towards_sea = nx * sea[0] + nz * sea[1] >= 0
            sign = 1 if towards_sea == (side == "mar") else -1
        off = ROAD_W[tags["highway"]] / 2 + SIDEWALK_M
        kx, kz = qx + nx * sign * off, qz + nz * sign * off
        lat, lon = xz2ll(kx, kz)
        # Yaw de la marquesina (convenció del joc: endavant = (-sin, -cos)): mira cap a la calçada
        fx, fz = -nx * sign, -nz * sign
        yaw = math.atan2(-fx, -fz)
        out.append({
            "id": s["id"],
            "name": s["name"],
            "description": s["description"],
            "street": tags["name"] if not s.get("fixed") else "",
            "highway": tags["highway"],
            "kerbLat": round(lat, 7),
            "kerbLon": round(lon, 7),
            "faceRoadYaw": round(yaw, 4),
            "roadDirX": round(tx, 4),
            "roadDirZ": round(tz, 4),
            "anchorDistM": round(d, 1),
        })
        print(f"{s['id']:24s} {tags['name']:40s} {tags['highway']:13s} a {d:5.1f} m de l'ancoratge -> {lat:.6f}, {lon:.6f}")

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        f.write("// Generat per blender/build_carrilet_stops.py a partir de blender/carrilet_stops_src.json i OSM.\n")
        f.write("// No editar a mà: canvia l'origen i torna a executar el script.\n\n")
        f.write("export interface CarriletKerbPlacement {\n  id: string;\n  name: string;\n  description: string;\n  /** Carrer OSM on s'ha enganxat (buit si la posició ve directament del plànol). */\n  street: string;\n  highway: string;\n")
        f.write("  kerbLat: number;\n  kerbLon: number;\n  /** Yaw (convenció PlayerController) mirant cap a la calçada. */\n")
        f.write("  faceRoadYaw: number;\n  roadDirX: number;\n  roadDirZ: number;\n  anchorDistM: number;\n}\n\n")
        f.write("export const CARRILET_KERB_PLACEMENTS: CarriletKerbPlacement[] = ")
        f.write(json.dumps(out, ensure_ascii=False, indent=2))
        f.write(";\n")
    print(f"Escrit {OUT}")


if __name__ == "__main__":
    main()
