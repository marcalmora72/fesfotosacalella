"""
street_furniture.py — Mobiliari dels carrers per al generador del nivell (build_calella_level.py).

  * FANALS: es col·loquen aquí, on es coneixen les calçades reals (amplada per tipus de via d'OSM)
    i les plantes dels edificis. Regla: el fanal de peu va sempre a la vorera, a 0,7 m de la vora
    de l'asfalt i mai dins de cap calçada (tampoc la d'una altra via que es creua). Si no hi ha
    lloc per a vorera, el fanal es penja de la façana amb un braç (com al nucli antic).
    Els fanals cartografiats a OSM (`highway=street_lamp`) es respecten, però si cauen dins
    l'asfalt o d'un edifici s'aparten fins a la vorera més propera.
    Sortida: llista `spots` de public/data/street_lamps.json (coordenades Three.js), que
    src/world/StreetLamps.ts dibuixa directament.
  * ZONA BLAVA (simulada): OSM no té dades d'aparcament al carrer a Calella, així que es
    marquen places en cordó (2,2 × 5 m) a la vora de l'asfalt dels carrers urbans amb façanes
    a tots dos costats, fora de cruïlles i corbes. Línies blaves, parquímetres cada ~12 places
    i cotxes aparcats a una part de les places.
"""

from __future__ import annotations

import math
import random

import shapely
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
from shapely.strtree import STRtree

LIT_HIGHWAYS = {
    "primary", "primary_link", "secondary", "tertiary", "unclassified", "residential",
    "living_street", "pedestrian", "service", "footway", "cycleway", "steps",
}
LAMP_SPACING = {
    "primary": 28, "primary_link": 28, "secondary": 28, "tertiary": 28, "unclassified": 30,
    "residential": 26, "living_street": 22, "pedestrian": 20, "service": 34, "footway": 30,
    "cycleway": 34, "steps": 18,
}
KERB_GAP = 0.7          # m de la vora de l'asfalt al peu del fanal
MIN_SIDEWALK = 1.3      # amplada mínima entre asfalt i façana per a un fanal de peu
LAMP_MIN_GAP = 11.0     # separació mínima entre fanals
POLE_BULB_Y = 4.17      # han de coincidir amb src/world/StreetLamps.ts
WALL_BULB_Y = 4.72
WALL_ARM_REACH = 0.72

PARKING_HIGHWAYS = {"primary", "secondary", "tertiary", "unclassified", "residential"}
BAY_W, BAY_L = 2.2, 5.0
CAR_COLORS = ["Cotxe_Blanc", "Cotxe_Blanc", "Cotxe_Gris", "Cotxe_Gris", "Cotxe_Vermell", "Cotxe_Blau", "Cotxe_Negre", "Cotxe_Groc"]


def _line_dir(a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    n = math.hypot(dx, dy) or 1.0
    return dx / n, dy / n, n


class StreetFurniture:
    def __init__(self, ways, osm_root, ll2xy, road_w, asphalt_geoms, paved_geoms, obstacles, corridor, land, ground, seed=1918):
        self.ways = ways
        self.road_w = road_w
        self.ground = ground
        self.rng = random.Random(seed)
        self.asphalt = unary_union(asphalt_geoms) if asphalt_geoms else Polygon()
        self.paved = unary_union(paved_geoms) if paved_geoms else Polygon()
        self.obstacles = obstacles  # llista de polígons (edificis, edificis singulars)
        self.obst_tree = STRtree(obstacles)
        self.corridor = corridor
        self.land = land
        shapely.prepare(self.asphalt)
        shapely.prepare(corridor)
        shapely.prepare(land)
        self.osm_lamps = []
        for n in osm_root.findall("node"):
            for t in n.findall("tag"):
                if t.get("k") == "highway" and t.get("v") == "street_lamp":
                    self.osm_lamps.append((int(n.get("id")), ll2xy(float(n.get("lat")), float(n.get("lon")))))
                    break
        # Eixos de carrer per evitar cruïlles
        self.axes = []
        for wid, (tags, pts) in ways.items():
            hw = tags.get("highway")
            if hw in road_w and len(pts) >= 2 and tags.get("area") != "yes":
                self.axes.append((wid, hw, LineString(pts)))
        self.axis_tree = STRtree([a[2] for a in self.axes])
        self.lamps: list[dict] = []
        self.bays: list[dict] = []
        self._lamp_pts: list[tuple[float, float]] = []

    # -- utilitats ---------------------------------------------------------------
    def blocked(self, x, y, r=0.35):
        p = Point(x, y).buffer(r, quad_segs=2) if r > 0 else Point(x, y)
        for i in self.obst_tree.query(p, predicate="intersects"):
            return True
        return False

    def on_carriageway(self, x, y, margin=0.3):
        return self.asphalt.distance(Point(x, y)) < margin if margin > 0 else shapely.contains_xy(self.asphalt, x, y)

    def wall_distance(self, x, y, nx, ny, max_d):
        ray = LineString([(x, y), (x + nx * max_d, y + ny * max_d)])
        best = math.inf
        for i in self.obst_tree.query(ray, predicate="intersects"):
            inter = ray.intersection(self.obstacles[i].boundary)
            for g in getattr(inter, "geoms", [inter]):
                if g.is_empty:
                    continue
                for c in g.coords:
                    best = min(best, math.hypot(c[0] - x, c[1] - y))
        return best

    def too_close(self, x, y, gap=LAMP_MIN_GAP):
        g2 = gap * gap
        return any((px - x) ** 2 + (py - y) ** 2 < g2 for px, py in self._near(x, y))

    def _near(self, x, y):
        key = (int(x // 20), int(y // 20))
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                yield from self._grid.get((key[0] + dx, key[1] + dy), ())

    def _remember(self, x, y):
        self._grid.setdefault((int(x // 20), int(y // 20)), []).append((x, y))

    def _add_lamp(self, kind, x, y, yaw, bx, by, osm=False):
        g = self.ground(x, y)
        bulb_y = g + (POLE_BULB_Y if kind == "pole" else WALL_BULB_Y)
        # Coordenades Three.js: x = X, y = Z, z = -Y. yaw al voltant de +Y de Three.
        self.lamps.append({
            "k": "p" if kind == "pole" else "w",
            "x": round(x, 2), "y": round(g, 2), "z": round(-y, 2), "yaw": round(yaw, 3),
            "b": [round(bx, 2), round(bulb_y, 2), round(-by, 2)],
            "osm": osm,
        })
        self._remember(x, y)

    def sidewalk_ok(self, x, y):
        return (
            not self.on_carriageway(x, y, 0.45)
            and not self.blocked(x, y, 0.35)
            and not shapely.contains_xy(self.corridor, x, y)
            and shapely.contains_xy(self.land, x, y)
        )

    # -- fanals ----------------------------------------------------------------
    def place_lamps(self, existing=()):
        self._grid: dict = {}
        for x, y in existing:
            self._remember(x, y)
        moved = 0
        # 1. Fanals d'OSM
        for lid, (x, y) in self.osm_lamps:
            if not self.sidewalk_ok(x, y):
                fixed = self._nearest_sidewalk(x, y, 9.0)
                if fixed is None:
                    continue
                x, y = fixed
                moved += 1
            if self.too_close(x, y, 3.0):
                continue
            self._add_lamp("pole", x, y, (lid % 4) * math.pi / 2, x, y, osm=True)
        # 2. Fanals generats al llarg dels carrers
        for wid, (tags, pts) in self.ways.items():
            hw = tags.get("highway")
            if hw not in LIT_HIGHWAYS or tags.get("area") == "yes" or len(pts) < 2:
                continue
            if hw == "service" and tags.get("service") in {"parking_aisle", "driveway", "private"}:
                continue
            if tags.get("tunnel") == "yes" or tags.get("indoor") == "yes":
                continue
            half = self.road_w.get(hw, 6.0) / 2
            spacing = LAMP_SPACING.get(hw, 30)
            line = LineString(pts)
            side = 1
            d = spacing * 0.5
            while d < line.length:
                p = line.interpolate(d)
                q = line.interpolate(min(d + 0.5, line.length))
                r = line.interpolate(max(d - 0.5, 0))
                tx, ty, _ = _line_dir((r.x, r.y), (q.x, q.y))
                nx, ny = -ty, tx
                for s in (side, -side):
                    if self._lamp_beside(p.x, p.y, nx * s, ny * s, half, hw):
                        break
                side = -side
                d += spacing
        return moved

    def _nearest_sidewalk(self, x, y, max_r):
        for r in [0.5 * k for k in range(1, int(max_r * 2) + 1)]:
            for k in range(16):
                a = k / 16 * 2 * math.pi
                px, py = x + math.cos(a) * r, y + math.sin(a) * r
                if self.sidewalk_ok(px, py):
                    # una mica més enllà de la vora perquè no toqui el bordó
                    return px + math.cos(a) * 0.2, py + math.sin(a) * 0.2
        return None

    def _lamp_beside(self, cx, cy, nx, ny, half, hw):
        if self.blocked(cx, cy, 0.0):
            return False
        pedestrian = hw in {"pedestrian", "footway", "steps", "cycleway", "living_street"}
        edge = 0.0 if pedestrian else half  # on acaba la calçada
        wall = self.wall_distance(cx, cy, nx, ny, edge + 9.0)
        if wall < 1.0:
            return False
        # Vorera insuficient → fanal de façana
        if wall - edge < MIN_SIDEWALK + KERB_GAP or (pedestrian and wall < 5.5):
            wx, wy = cx + nx * (wall - 0.3), cy + ny * (wall - 0.3)
            if self.too_close(wx, wy):
                return False
            bx, by = wx - nx * WALL_ARM_REACH, wy - ny * WALL_ARM_REACH
            yaw = math.atan2(-nx, ny)  # el braç (+Z local) apunta cap a l'eix: (-nx, -ny) Blender → (-nx, +ny) Three
            self._add_lamp("wall", wx, wy, yaw, bx, by)
            return True
        off = (half * 0.9 if pedestrian else edge + KERB_GAP)
        if not math.isinf(wall):
            off = min(off, wall - 0.9) if pedestrian else off
        px, py = cx + nx * off, cy + ny * off
        if not self.sidewalk_ok(px, py) or self.too_close(px, py):
            return False
        self._add_lamp("pole", px, py, math.atan2(nx, -ny), px, py)
        return True

    # -- zona blava --------------------------------------------------------------
    def place_parking(self):
        for wid, (tags, pts) in self.ways.items():
            hw = tags.get("highway")
            if hw not in PARKING_HIGHWAYS or tags.get("area") == "yes" or len(pts) < 2:
                continue
            if tags.get("bridge") == "yes" or tags.get("tunnel") == "yes" or tags.get("access") in ("no", "private"):
                continue
            half = self.road_w[hw] / 2
            sides = (1, -1) if self.road_w[hw] >= 9 else ((-1,) if tags.get("oneway") == "yes" else (1,))
            for a, b in zip(pts[:-1], pts[1:]):
                ux, uy, L = _line_dir(a, b)
                if L < BAY_L + 8:
                    continue
                nx, ny = -uy, ux
                for s in sides:
                    self._bay_run(a, ux, uy, L, nx * s, ny * s, half, wid)

    def _bay_run(self, a, ux, uy, L, nx, ny, half, wid):
        off = half - BAY_W / 2 - 0.15
        start, end = 4.0, L - 4.0
        n = int((end - start) // BAY_L)
        run = []
        for k in range(n):
            t = start + (k + 0.5) * BAY_L
            cx, cy = a[0] + ux * t + nx * off, a[1] + uy * t + ny * off
            ang = math.atan2(uy, ux)
            rect = Polygon([(cx + ux * dx + nx * dy, cy + uy * dx + ny * dy) for dx, dy in
                            ((-BAY_L / 2, -BAY_W / 2), (BAY_L / 2, -BAY_W / 2), (BAY_L / 2, BAY_W / 2), (-BAY_L / 2, BAY_W / 2))])
            ok = self.asphalt.contains(rect.buffer(-0.1)) and not self.blocked(cx, cy, BAY_W / 2 + 0.2)
            if ok:  # fora de cruïlles: cap altre eix de carrer a menys de 7 m
                for i in self.axis_tree.query(Point(cx, cy).buffer(7.0), predicate="intersects"):
                    if self.axes[i][0] != wid:
                        ok = False
                        break
            if ok:
                # Hi ha d'haver façanes a la vora: carrer urbà
                ok = self.wall_distance(cx, cy, nx, ny, 14.0) < 14.0
            if ok:
                run.append((cx, cy, ang, rect, (nx, ny)))
        for idx, (cx, cy, ang, rect, nrm) in enumerate(run):
            car = CAR_COLORS[self.rng.randrange(len(CAR_COLORS))] if self.rng.random() < 0.55 else None
            meter = idx % 12 == 5
            self.bays.append({"x": cx, "y": cy, "ang": ang, "rect": rect, "n": nrm, "car": car, "meter": meter, "half": half})


def build_parking_geometry(bays, add_face, box, ground, paint_mat="Pintura_Blava"):
    """Línies blaves, cotxes aparcats i parquímetres. Retorna els polígons que bloquegen."""
    solids = []
    LW = 0.12  # amplada de la línia pintada

    def quad(p0, p1, w, z):
        dx, dy = p1[0] - p0[0], p1[1] - p0[1]
        n = math.hypot(dx, dy) or 1
        ox, oy = -dy / n * w / 2, dx / n * w / 2
        add_face(paint_mat, [(p0[0] - ox, p0[1] - oy, z), (p1[0] - ox, p1[1] - oy, z), (p1[0] + ox, p1[1] + oy, z), (p0[0] + ox, p0[1] + oy, z)])

    for b in bays:
        r = list(b["rect"].exterior.coords)[:4]  # (-L,-W) (L,-W) (L,W) (-L,W) en eixos locals
        z = ground(b["x"], b["y"]) + 0.125
        # Vora exterior (cap al centre de la calçada) i separadors transversals
        nx, ny = b["n"]
        quad(r[0], r[1], LW, z)  # vora cap al centre de la calçada (costat -n)
        quad(r[0], r[3], LW, z)
        quad(r[1], r[2], LW, z)
        if b["car"]:
            g = ground(b["x"], b["y"])
            ang = b["ang"] + (math.pi if (hash((round(b["x"]), round(b["y"]))) & 1) else 0.0)
            ca, sa = math.cos(ang), math.sin(ang)
            box(b["car"], b["x"], b["y"], g + 0.3, 4.15, 1.72, 0.62, rot=ang)                        # carrosseria
            cx_, cy_ = b["x"] - ca * 0.2, b["y"] - sa * 0.2
            box("Vidre_Fosc", cx_, cy_, g + 0.92, 2.0, 1.48, 0.46, rot=ang, top_mat=False)            # vidres
            box(b["car"], cx_, cy_, g + 1.38, 1.9, 1.42, 0.07, rot=ang)                               # sostre
            for fx in (-1.3, 1.3):  # rodes (dues caixes travesseres)
                box("Metall_Fosc", b["x"] + ca * fx, b["y"] + sa * fx, g, 0.64, 1.78, 0.42, rot=ang)
            solids.append(b["rect"].buffer(-0.35))
        if b["meter"]:
            mx, my = b["x"] + nx * (BAY_W / 2 + 0.75), b["y"] + ny * (BAY_W / 2 + 0.75)
            g = ground(mx, my)
            box("Metall_Fosc", mx, my, g, 0.28, 0.22, 1.15, rot=b["ang"])
            box(paint_mat, mx, my, g + 1.15, 0.34, 0.28, 0.32, rot=b["ang"])
    return solids
