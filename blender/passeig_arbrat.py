"""
Passeig Manuel Puigvert, entre el Turisme i l'estació: terra de sauló, quatre fileres de plàtans,
bancs i parterre del costat de la via.

Les posicions (blender/data/passeig_arbrat.json) surten de l'ortofoto de 10 cm de 2010 de l'ICGC
(CC BY 4.0). A OpenStreetMap les fileres són uns 3 m massa a mar i només hi ha la meitat nord-est.
Materials i peces: vista de 360° a peu de passeig (Google Maps, abril de 2018), només com a referència.

Terra, arbres i fanals els fa el generador del nivell; escocells, gelosies, bancs, vorada i arbustos
els dibuixa src/world/PasseigGarden.ts a partir de public/data/passeig_garden.json.
"""

from __future__ import annotations

import json
import math
from pathlib import Path

from shapely.geometry import LineString, Point, Polygon

DATA = Path(__file__).resolve().parent / "data" / "passeig_arbrat.json"
DEPTH_M = 60.0  # de la malla de la via cap a mar: tot el passeig i de sobres
END_MARGIN_M = 12.0
GATE_CLEAR_M = 1.5  # el parterre s'atura abans dels passos de la via
LAMP_SNAP_M = 6.0
LAMP_CLEAR_M = 1.6  # d'un fanal al tronc o al banc més proper
EDGE_M = 0.25  # separació entre la malla i les plantes


def _load() -> list[dict]:
    return json.loads(DATA.read_text(encoding="utf-8"))["rows"]


class PasseigGarden:
    def __init__(self, fence: LineString, gates: Polygon, equipment: Polygon):
        self.rows = _load()
        self.lines = {r["id"]: LineString(r["line"]) for r in self.rows}
        front = self.lines["A"]
        a = max(0.0, fence.project(Point(front.coords[0])) - END_MARGIN_M)
        b = min(fence.length, fence.project(Point(front.coords[-1])) + END_MARGIN_M)
        land = _between(fence, a, b)
        # Zona del passeig: de la malla cap a mar (normal a la dreta, la via va del sud-oest al nord-est)
        self.zone = Polygon(land + _shift(land, DEPTH_M)[::-1]).buffer(0)
        # Parterre: entre la malla i la primera filera, que en fa de vorada
        blocked = gates.buffer(GATE_CLEAR_M).union(equipment)
        self.bed = Polygon(
            _between(fence, fence.project(Point(front.coords[0])), fence.project(Point(front.coords[-1]))) + list(front.coords)[::-1]
        ).buffer(0).difference(blocked)
        self.blocked = blocked
        for r in self.rows:
            r["trees"] = [t for t in r["trees"] if not blocked.contains(Point(t))]
            r["benches"] = [t for t in r["benches"] if not blocked.contains(Point(t[:2]))]

    def trees(self, rng) -> list[tuple[float, float, str, float]]:
        return [(x, y, "platan_passeig", rng.uniform(0.92, 1.08)) for r in self.rows for x, y in r["trees"]]

    def snap(self, x: float, y: float, taken: list[tuple[float, float]]) -> tuple[float, float]:
        if not self.zone.contains(Point(x, y)):
            return x, y
        spots = [[(*t, 0) for t in r["trees"]] + [tuple(b) for b in r["benches"]] for r in self.rows]
        return snap_to_rows([self.lines[r["id"]] for r in self.rows], spots, self.blocked, x, y, taken)

    def write(self, path: Path) -> None:
        j = lambda pts: [[round(x, 2), round(-y, 2)] for x, y in pts]
        rows = []
        for r in self.rows:
            line = self.lines[r["id"]]
            strips = [g for g in _lines(line.difference(self.blocked)) if g.length > 2]
            rows.append({
                "id": r["id"],
                "strips": [j(g.coords) for g in strips],
                "trees": j(r["trees"]),
                "benches": [[round(x, 2), round(-y, 2), round(_yaw(line, x, y), 3), n] for x, y, n in r["benches"]],
            })
        beds = [j(g.exterior.coords) for g in getattr(self.bed.buffer(-EDGE_M), "geoms", [self.bed.buffer(-EDGE_M)]) if g.area > 3]
        path.write_text(json.dumps({
            "note": "Generat per blender/passeig_arbrat.py, en metres del joc (x, z)",
            "attribution": "Traçat sobre l'ortofoto 10 cm 2010 © ICGC (CC BY 4.0)",
            "zone": j(self.zone.exterior.coords),
            "rows": rows,
            "beds": beds,
        }, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def snap_to_rows(lines, spots, blocked, x: float, y: float, taken: list[tuple[float, float]]) -> tuple[float, float]:
    """Fanals i papereres d'OSM: a la filera més propera, entre dos arbres i lluny dels bancs."""
    p = Point(x, y)
    i = min(range(len(lines)), key=lambda k: lines[k].distance(p))
    line = lines[i]
    if line.distance(p) > LAMP_SNAP_M:
        return x, y
    busy = [s[:2] for s in spots[i]] + taken
    d0 = line.project(p)
    for k in range(60):
        for d in (d0 + k * 0.25, d0 - k * 0.25):
            if not 0 <= d <= line.length:
                continue
            q = line.interpolate(d)
            if all(math.hypot(q.x - u, q.y - v) >= LAMP_CLEAR_M for u, v in busy) and not (blocked and blocked.contains(q)):
                taken.append((q.x, q.y))
                return q.x, q.y
    return x, y


def _between(line: LineString, a: float, b: float) -> list[tuple[float, float]]:
    n = max(2, int(abs(b - a) / 3.0))
    return [(p.x, p.y) for p in (line.interpolate(a + (b - a) * i / n) for i in range(n + 1))]


def _shift(pts: list[tuple[float, float]], off: float) -> list[tuple[float, float]]:
    (ax, ay), (bx, by) = pts[0], pts[-1]
    n = math.hypot(bx - ax, by - ay)
    return [(x + (by - ay) / n * off, y - (bx - ax) / n * off) for x, y in pts]


def _yaw(line: LineString, x: float, y: float) -> float:
    """Gir del joc (rotation.y): el +Z del banc mira cap a mar."""
    d = line.project(Point(x, y))
    a, b = line.interpolate(max(0, d - 2)), line.interpolate(min(line.length, d + 2))
    return math.atan2(b.y - a.y, b.x - a.x)


def _lines(g) -> list[LineString]:
    return [x for x in getattr(g, "geoms", [g]) if x.geom_type == "LineString" and not x.is_empty]
