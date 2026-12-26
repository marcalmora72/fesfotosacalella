"""
Passeig Manuel Puigvert: la balustrada antiga (cantó de mar) i les dues tanques de la via.

El generador del nivell en treu les col·lisions i escriu public/data/passeig_railings.json; el
dibuix el fa src/world/PasseigRailings.ts. Un sol traçat per a tots dos: el que es veu és el que atura.

Balustrada (Jeroni Martorell, 1925; BCIL): 27 pilastres amb fanal, 18 gerros, sis sortides i una
rotonda davant del carrer de Sant Joan, segons la fitxa 96403 dels Mapes de Patrimoni Cultural de la
Diputació de Barcelona. Traçat a mà sobre l'ortofoto de 10 cm de 2010 de l'ICGC (CC BY 4.0) i contrastat
amb la de 2025. El gerro que falta (n'hi ha 17) no s'ha pogut situar a l'ortofoto.

Tanques: vistes a peu de carrer el febrer de 2025. Al cantó dels carrers, barana de ferro verd damunt
d'un muret; al cantó del passeig, malla metàl·lica verda. PROVISIONAL: el tram de l'estació (x > 460).
"""

from __future__ import annotations

import json
import math

from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union

import estacio

# Coordenades del nivell: x a l'est, y al nord (m). L = pilastra amb fanal, V = amb gerro, "" = punt de corba.
# L'espai entre dos trams és una sortida cap a la platja.
BALUSTRADE = [
    [(121.37, -173.74, "L"), (130.18, -169.53, "V"), (139.54, -165.60, "L"), (148.57, -161.52, "L"), (157.21, -157.54, "V"), (166.93, -153.43, "L")],
    [(168.43, -158.47, "L"), (177.98, -154.62, "V"), (187.12, -150.83, "L"), (195.18, -147.28, "L")],
    [(197.53, -146.43, "L"), (205.29, -143.22, "V"), (214.96, -139.11, "L")],
    [(219.20, -137.05, "L"), (227.89, -132.94, "V"), (237.30, -128.99, "L"), (246.05, -124.75, "V"), (255.51, -120.66, "L")],
    [(260.13, -118.61, "L"), (268.84, -114.39, "V"), (278.15, -110.48, "L"), (286.93, -106.28, "V"), (296.52, -102.15, "L")],
    [(301.08, -100.07, "L"), (309.78, -95.96, "V"), (319.17, -91.85, "L"), (327.72, -87.90, "V"), (331.04, -86.51, ""), (334.19, -85.78, ""), (337.69, -85.56, "L"), (342.26, -85.62, ""), (347.18, -85.60, "V"), (351.68, -84.78, ""), (357.28, -82.94, "L")],
    [(363.16, -80.13, "L"), (367.52, -77.80, ""), (371.23, -74.92, "V"), (374.45, -71.31, ""), (377.80, -67.34, "L"), (381.32, -64.10, ""), (385.92, -61.30, "V"), (394.63, -57.51, "L"), (403.57, -53.20, "V"), (413.05, -49.16, "L")],
    [(417.24, -46.96, "L"), (426.50, -42.63, "V"), (436.01, -38.69, "L"), (437.69, -38.04, ""), (439.45, -38.17, ""), (441.01, -39.17, ""), (442.29, -40.83, ""), (443.23, -42.72, "L"), (451.80, -38.56, "V"), (461.60, -34.24, "V"), (470.52, -30.15, "L")],
]

X_MIN, X_MAX = -260.0, 1000.0  # el mateix tram on la via era ja infranquejable
STREET_FENCE_M = 2.4  # de l'eix de la via a la barana del cantó dels carrers
PASSEIG_FENCE_M = 4.6  # de l'eix de la via a la malla del cantó del passeig
LAMPS_FROM_FENCE_M = 0.7
LAMP_STEP_M = 22.0
STATION_X = 520.0  # d'aquí cap al nord-est hi ha més d'una via
BALUSTRADE_SOLID_M = 0.7


class RailFences:
    """Línies de les dues tanques, passos oberts i franja de la via que no es pot trepitjar."""

    def __init__(self, rail_center: LineString, corridor: Polygon, crossings: list[Polygon], x_min=X_MIN, x_max=X_MAX):
        self.street, self.passeig = [], []
        lamps = []
        d = 0.0
        while d <= rail_center.length:
            p, nx, ny = _frame(rail_center, d)
            if x_min < p.x < x_max:
                # A l'estació el recinte és més ample que una via: la tanca en segueix la vora
                land = max(STREET_FENCE_M, _reach(corridor, p, -nx, -ny))
                sea = max(PASSEIG_FENCE_M, _reach(corridor, p, nx, ny))
                self.street.append((p.x - nx * land, p.y - ny * land))
                self.passeig.append((p.x + nx * sea, p.y + ny * sea))
                lamps.append((p.x + nx * (sea + LAMPS_FROM_FENCE_M), p.y + ny * (sea + LAMPS_FROM_FENCE_M)))
            d += 3.0
        self.street = LineString(self.street).simplify(0.08)
        self.passeig = LineString(self.passeig).simplify(0.08)
        band = Polygon(list(self.street.coords) + list(self.passeig.coords)[::-1]).buffer(0)
        # Els passos d'OSM acaben a la vora del corredor: s'allarguen fins a creuar les dues tanques
        gates = []
        for strip in crossings:
            _, nx, ny = _frame(rail_center, rail_center.project(strip.centroid))
            moved = [Polygon([(x + nx * k, y + ny * k) for x, y in g.exterior.coords])
                     for g in getattr(strip, "geoms", [strip]) for k in (-3.0, 0.0, 3.0)]
            gates.append(unary_union(moved).convex_hull)
        self.gates = unary_union(gates) if gates else Polygon()
        self.solid = band.difference(self.gates)
        self.bed = Polygon(
            [(x, y) for x, y in _offset(rail_center, 2.0)] + [(x, y) for x, y in _offset(rail_center, PASSEIG_FENCE_M)][::-1]
        ).buffer(0).difference(corridor.buffer(-0.5)).difference(self.gates)
        self.ballast = band.difference(self.gates).difference(self.bed)
        line = LineString(lamps)
        self.lamps = []
        d = 10.0
        while d < line.length:
            p = line.interpolate(d)
            if not self.gates.buffer(0.6).contains(p):
                self.lamps.append((p.x, p.y))
            d += LAMP_STEP_M

    def runs(self, line: LineString) -> list:
        """Trams de tanca entre passos, en metres del joc (x, z)."""
        return [[[round(x, 2), round(-y, 2)] for x, y in g.coords] for g in _lines(line.difference(self.gates)) if g.length > 1.0]

    def write(self, path) -> None:
        path.write_text(json.dumps({
            "note": "Generat per blender/passeig_puigvert.py, en metres del joc (x, z)",
            "attribution": "Traçat de la balustrada: ortofoto 10 cm 2010 © ICGC (CC BY 4.0). Via i passos: © OpenStreetMap contributors (ODbL)",
            "balustrade": [[[x, round(-y, 2), k] for x, y, k in run] for run in BALUSTRADE],
            "street": self.runs(self.street.difference(estacio.access_opening())),
            "passeig": self.runs(self.passeig),
        }, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def balustrade_solids() -> list[Polygon]:
    return [LineString([p[:2] for p in run]).buffer(BALUSTRADE_SOLID_M, cap_style="square") for run in BALUSTRADE]


def _frame(line: LineString, d: float):
    """Punt de la línia i normal cap a mar (la línia va del sud-oest al nord-est)."""
    p, a, b = line.interpolate(d), line.interpolate(max(d - 4.0, 0)), line.interpolate(min(d + 4.0, line.length))
    n = math.hypot(b.x - a.x, b.y - a.y) or 1.0
    return p, (b.y - a.y) / n, -(b.x - a.x) / n


def _offset(line: LineString, off: float):
    d = 0.0
    while d <= line.length:
        p, nx, ny = _frame(line, d)
        if X_MIN < p.x < STATION_X:
            yield p.x + nx * off, p.y + ny * off
        d += 3.0


def _reach(area: Polygon, p: Point, dx: float, dy: float) -> float:
    ray = LineString([(p.x, p.y), (p.x + dx * 40, p.y + dy * 40)]).intersection(area)
    first = _lines(ray)
    return first[0].length if first else 0.0


def _lines(g) -> list[LineString]:
    return [x for x in getattr(g, "geoms", [g]) if x.geom_type == "LineString" and not x.is_empty]
