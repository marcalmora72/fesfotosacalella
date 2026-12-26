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
from shapely.affinity import translate
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
from shapely.strtree import STRtree

from street_rules import side_sign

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

# On s'aparca de veritat, per carrer: blender/data/normes_carrers.json (street_rules.py)
CAR_SHARE = 0.55  # part de les places amb cotxe

# Aparcaments del mercat (zona blava tancada amb murets, transitable): noms d'OSM (amenity=parking)
LOT_NAMES = {"parking mercat 2", "parking del mercat"}
LOT_BAY_W, LOT_BAY_L, LOT_AISLE = 2.5, 5.0, 6.0
LOT_WALL_H, LOT_WALL_T = 0.55, 0.3
LOT_LAMP_EVERY = 5  # un fanal cada 5 places, a la mitjana entre dues fileres

# Places amb fanals de peu al voltant (a més dels dels carrers)
SQUARE_LAMP_NAMES = {"plaça de l'ajuntament"}
SQUARE_LAMP_SPACING = 10.0

# Murs de les escoles (OSM amenity=school amb barrier=wall)
SCHOOL_WALL_H, SCHOOL_WALL_T = 2.3, 0.35
WALL_MIN_HEIGHT_ABOVE_GROUND = 5.3  # un fanal de façana (bombeta a 4,7 m) necessita paret fins a aquí
BAY_W, BAY_L = 2.2, 5.0
BAY_STRAIGHTEN = 1.0      # m que es pot redreçar un carrer sinuós perquè hi càpiga una filera
MIN_PASS = 2.8           # pas lliure al costat d'una plaça arrimada a la façana
CAR_COLORS = ["Cotxe_Blanc", "Cotxe_Blanc", "Cotxe_Gris", "Cotxe_Gris", "Cotxe_Vermell", "Cotxe_Blau", "Cotxe_Negre", "Cotxe_Groc"]


def _line_dir(a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    n = math.hypot(dx, dy) or 1.0
    return dx / n, dy / n, n


class StreetFurniture:
    def __init__(self, ways, osm_root, ll2xy, road_w, asphalt_geoms, paved_geoms, obstacles, corridor, land, ground, rules,
                 mount_walls=None, bounds=None):
        self.ways = ways
        self.road_w = road_w
        self.ground = ground
        self.rules = rules  # normes per carrer (street_rules.StreetRules)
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
        self.ll2xy = ll2xy
        # Façanes on es pot penjar un fanal: edificis realment dibuixats i prou alts (planta, cota del ràfec).
        # Sense aquesta llista (compatibilitat) es fan servir tots els obstacles.
        self.mount = mount_walls if mount_walls is not None else [(o, math.inf) for o in obstacles]
        self.mount_tree = STRtree([m[0] for m in self.mount])
        self.bounds = bounds  # (minx, miny, maxx, maxy) del terreny: cap fanal fora del mapa
        self.no_lamp_zones = Polygon()  # aparcaments tancats: hi van els seus propis fanals
        self.no_pole_zones = Polygon()  # carrers on els fanals només poden anar a la façana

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

    def in_map(self, x, y):
        if self.bounds is not None:
            minx, miny, maxx, maxy = self.bounds
            if not (minx + 5 < x < maxx - 5 and miny + 5 < y < maxy - 5):
                return False
        # a terra (o arran d'una façana, per als fanals de paret)
        return bool(shapely.contains_xy(self.land, x, y)) or self.blocked(x, y, 0.6)

    def _add_lamp(self, kind, x, y, yaw, bx, by, osm=False):
        if not self.in_map(x, y):
            return False  # fora del terreny: es veia surant al buit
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
        return True

    def sidewalk_ok(self, x, y):
        return (
            not self.on_carriageway(x, y, 0.45)
            and not self.blocked(x, y, 0.35)
            and not shapely.contains_xy(self.corridor, x, y)
            and shapely.contains_xy(self.land, x, y)
            and not shapely.contains_xy(self.no_lamp_zones, x, y)
            and not shapely.contains_xy(self.no_pole_zones, x, y)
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
            half = self.rules.road_width(wid, self.road_w.get(hw, 6.0)) / 2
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
            return self._wall_lamp(cx, cy, nx, ny, wall)
        off = (half * 0.9 if pedestrian else edge + KERB_GAP)
        if not math.isinf(wall):
            off = min(off, wall - 0.9) if pedestrian else off
        px, py = cx + nx * off, cy + ny * off
        if shapely.contains_xy(self.no_pole_zones, px, py):
            return False if math.isinf(wall) else self._wall_lamp(cx, cy, nx, ny, wall)
        if not self.sidewalk_ok(px, py) or self.too_close(px, py):
            return False
        return self._add_lamp("pole", px, py, math.atan2(nx, -ny), px, py)

    def _wall_lamp(self, cx, cy, nx, ny, wall):
        wx, wy = cx + nx * (wall - 0.3), cy + ny * (wall - 0.3)
        if self.too_close(wx, wy) or not self.mount_ok(wx, wy, nx, ny):
            return False
        bx, by = wx - nx * WALL_ARM_REACH, wy - ny * WALL_ARM_REACH
        yaw = math.atan2(-nx, ny)  # el braç (+Z local) apunta cap a l'eix: (-nx, -ny) Blender → (-nx, +ny) Three
        return self._add_lamp("wall", wx, wy, yaw, bx, by)

    def mount_ok(self, wx, wy, nx, ny):
        """El braç del fanal ha de quedar enganxat a una façana dibuixada: la paret ha de continuar
        0,7 m a banda i banda del suport (no una cantonada a l'aire) i ser més alta que la bombeta."""
        tx, ty = -ny, nx
        need = self.ground(wx, wy) + WALL_MIN_HEIGHT_ABOVE_GROUND
        for sft in (-0.7, 0.0, 0.7):
            px, py = wx + nx * 0.6 + tx * sft, wy + ny * 0.6 + ty * sft
            ok = False
            for i in self.mount_tree.query(Point(px, py)):
                poly, top = self.mount[i]
                if top >= need and shapely.contains_xy(poly, px, py):
                    ok = True
                    break
            if not ok:
                return False
        return True

    # -- places amb fanals al voltant -------------------------------------------
    def place_square_lamps(self, square_polys):
        """Fanals de peu al voltant de les places indicades (p. ex. la de l'Ajuntament), a 1,6 m de les façanes."""
        added = 0
        free_obst = unary_union(self.obstacles).buffer(1.6) if self.obstacles else Polygon()
        for sq in square_polys:
            inner = sq.difference(free_obst).buffer(-0.2)
            parts = inner.geoms if hasattr(inner, "geoms") else [inner]
            for part in parts:
                if part.is_empty or part.area < 40:
                    continue
                ring = part.exterior
                d = SQUARE_LAMP_SPACING * 0.5
                while d < ring.length:
                    p = ring.interpolate(d)
                    d += SQUARE_LAMP_SPACING
                    if self.blocked(p.x, p.y, 0.4) or shapely.contains_xy(self.no_pole_zones, p.x, p.y) or self.too_close(p.x, p.y, SQUARE_LAMP_SPACING * 0.8):
                        continue
                    c = part.centroid
                    if self._add_lamp("pole", p.x, p.y, math.atan2(c.x - p.x, -(c.y - p.y)), p.x, p.y):
                        added += 1
        return added

    # -- zona blava --------------------------------------------------------------
    def place_parking(self):
        for wid, (tags, pts) in self.ways.items():
            hw = tags.get("highway")
            if hw not in PARKING_HIGHWAYS or tags.get("area") == "yes" or len(pts) < 2:
                continue
            if tags.get("bridge") == "yes" or tags.get("tunnel") == "yes" or tags.get("access") in ("no", "private"):
                continue
            half = self.rules.road_width(wid, self.road_w[hw]) / 2
            sides = (1, -1) if self.road_w[hw] >= 9 else ((-1,) if tags.get("oneway") == "yes" else (1,))
            before = len(self.bays)
            self._bay_rows(wid, pts, half, sides)
            if len(self.bays) == before and self.rules.wants_cars(wid):
                # Carrer que OSM dibuixa amb molts trams curts, on no hi cap cap filera: es prova redreçat
                self._bay_rows(wid, list(LineString(pts).simplify(BAY_STRAIGHTEN).coords), half, sides)

    def _bay_rows(self, wid, pts, half, sides):
        for a, b in zip(pts[:-1], pts[1:]):
            ux, uy, L = _line_dir(a, b)
            if L < BAY_L + 8:
                continue
            for s in (1, -1):
                self._bay_run(a, ux, uy, L, -uy * s, ux * s, half, wid, s in sides)

    def _bay_allowed(self, wid, cx, cy, nx, ny, usual):
        """Primer mana la llista de normes; si no en diu res, el costat de sempre i amb façanes a la vora."""
        rule = self.rules.value("cotxes", wid, cx, cy)
        if rule == "cap" or self.rules.car_free_point(cx, cy):
            return False
        if rule is not None:
            return side_sign(rule, nx, ny) > 0
        return usual and self.wall_distance(cx, cy, nx, ny, 14.0) < 14.0

    def _bay_offset(self, wid, px, py, nx, ny, off):
        """Si la llista mana en una vorera on la façana o la vorada d'una plaça és massa a prop de l'eix
        d'OSM, la plaça d'aparcament s'hi arrima fins on hi cap, sempre que a l'altra banda quedi pas.
        Torna la distància a l'eix i si ha quedat arrimada a una façana."""
        rule = self.rules.value("cotxes", wid, px, py)
        if rule in (None, "cap") or side_sign(rule, nx, ny) <= 0:
            return off, False
        spots = [(px + ny * e, py - nx * e) for e in (-BAY_L / 2, 0, BAY_L / 2)]
        wall = min(self.wall_distance(x, y, nx, ny, 8.0) for x, y in spots) - 0.35
        kerb = min(self._asphalt_edge(x, y, nx, ny, off + BAY_W / 2 + 0.15) for x, y in spots) - 0.15
        fit = min(off, wall - BAY_W / 2, kerb - BAY_W / 2)
        if self.wall_distance(px, py, -nx, -ny, 8.0) + fit - BAY_W / 2 < MIN_PASS:
            return off, False
        return fit, fit < off and wall <= kerb

    def _asphalt_edge(self, x, y, nx, ny, max_d):
        """Distància de l'eix a la vora de l'asfalt en una direcció (com a molt, max_d)."""
        if not shapely.contains_xy(self.asphalt, x, y):
            return max_d
        ray = LineString([(x, y), (x + nx * max_d, y + ny * max_d)]).intersection(self.asphalt)
        near = min(getattr(ray, "geoms", [ray]), key=lambda g: g.distance(Point(x, y)))
        return max(math.hypot(c[0] - x, c[1] - y) for c in near.coords)

    def _bay_run(self, a, ux, uy, L, nx, ny, half, wid, usual):
        off = half - BAY_W / 2 - 0.15
        start, end = 4.0, L - 4.0
        n = int((end - start) // BAY_L)
        run = []
        for k in range(n):
            t = start + (k + 0.5) * BAY_L
            o, tight = self._bay_offset(wid, a[0] + ux * t, a[1] + uy * t, nx, ny, off)
            cx, cy = a[0] + ux * t + nx * o, a[1] + uy * t + ny * o
            ang = math.atan2(uy, ux)
            rect = Polygon([(cx + ux * dx + nx * dy, cy + uy * dx + ny * dy) for dx, dy in
                            ((-BAY_L / 2, -BAY_W / 2), (BAY_L / 2, -BAY_W / 2), (BAY_L / 2, BAY_W / 2), (-BAY_L / 2, BAY_W / 2))])
            ok = (self.asphalt.contains(rect.buffer(-0.1)) and not self.blocked(cx, cy, BAY_W / 2 + 0.2)
                  and not rect.intersects(self.no_lamp_zones))  # dins dels aparcaments tancats ja hi ha places
            if ok:  # fora de cruïlles: cap altre eix de carrer a menys de 7 m
                for i in self.axis_tree.query(Point(cx, cy).buffer(7.0), predicate="intersects"):
                    if self.axes[i][0] != wid:
                        ok = False
                        break
            ok = ok and self._bay_allowed(wid, cx, cy, nx, ny, usual)
            if ok:
                run.append((cx, cy, ang, rect, (nx, ny), tight))
        for idx, (cx, cy, ang, rect, nrm, tight) in enumerate(run):
            # Cada plaça decideix el seu cotxe a partir d'on és: canviar un carrer no mou els dels altres
            rng = random.Random(f"cotxe {cx:.0f} {cy:.0f}")
            car = rng.choice(CAR_COLORS) if rng.random() < CAR_SHARE else None
            meter = idx % 12 == 5
            self.bays.append({"x": cx, "y": cy, "ang": ang, "rect": rect, "n": nrm, "car": car, "meter": meter, "half": half, "tight": tight,
                              "zone": self.rules.value("zona", wid, cx, cy) or "blava"})


ZONE_PAINT = {"blava": "Pintura_Blava", "verda": "Pintura_Verda"}


def build_parking_geometry(bays, add_face, box, ground):
    """Línies blaves o verdes, cotxes aparcats i parquímetres. Retorna els polígons que bloquegen."""
    solids = []
    LW = 0.12  # amplada de la línia pintada

    def quad(paint_mat, p0, p1, w, z):
        dx, dy = p1[0] - p0[0], p1[1] - p0[1]
        n = math.hypot(dx, dy) or 1
        ox, oy = -dy / n * w / 2, dx / n * w / 2
        add_face(paint_mat, [(p0[0] - ox, p0[1] - oy, z), (p1[0] - ox, p1[1] - oy, z), (p1[0] + ox, p1[1] + oy, z), (p0[0] + ox, p0[1] + oy, z)])

    for b in bays:
        paint = ZONE_PAINT[b.get("zone", "blava")]
        r = list(b["rect"].exterior.coords)[:4]  # (-L,-W) (L,-W) (L,W) (-L,W) en eixos locals
        z = ground(b["x"], b["y"]) + 0.125
        # Vora exterior (cap al centre de la calçada) i separadors transversals
        nx, ny = b["n"]
        quad(paint, r[0], r[1], LW, z)  # vora cap al centre de la calçada (costat -n)
        quad(paint, r[0], r[3], LW, z)
        quad(paint, r[1], r[2], LW, z)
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
            solid = b["rect"].buffer(-0.35)
            if b.get("tight"):  # entre el cotxe i la façana no s'hi passa: que no hi quedi cap racó aïllat
                solid = unary_union([solid, translate(b["rect"], nx * 1.0, ny * 1.0)]).convex_hull
            solids.append(solid)
        if b["meter"]:
            mx, my = b["x"] + nx * (BAY_W / 2 + 0.75), b["y"] + ny * (BAY_W / 2 + 0.75)
            g = ground(mx, my)
            box("Metall_Fosc", mx, my, g, 0.28, 0.22, 1.15, rot=b["ang"])
            box(paint, mx, my, g + 1.15, 0.34, 0.28, 0.32, rot=b["ang"])
    return solids


# =============================================================================
# Aparcaments tancats (zona blava del mercat) i murs d'escola
# =============================================================================

def osm_lot_polygons(ways, names=LOT_NAMES):
    """Polígons dels aparcaments d'OSM (amenity=parking) amb els noms donats."""
    out = []
    for wid, (tags, pts) in ways.items():
        if tags.get("amenity") == "parking" and tags.get("name", "").lower() in names and len(pts) >= 4 and pts[0] == pts[-1]:
            p = Polygon(pts).buffer(0)
            if not p.is_empty:
                out.append((wid, tags.get("name"), p))
    return out


def osm_square_polygons(ways, names=SQUARE_LAMP_NAMES):
    out = []
    for wid, (tags, pts) in ways.items():
        if tags.get("name", "").lower() in names and len(pts) >= 4 and pts[0] == pts[-1]:
            out.append(Polygon(pts).buffer(0))
    return out


def LinearRingIsCCW(ring):
    return shapely.is_ccw(ring)


def _rect(cx, cy, ux, uy, half_l, half_w):
    vx, vy = -uy, ux
    return Polygon([(cx + ux * a + vx * b, cy + uy * a + vy * b) for a, b in
                    ((-half_l, -half_w), (half_l, -half_w), (half_l, half_w), (-half_l, half_w))])


class ParkingLot:
    """Aparcament en superfície envoltat de murets, amb places en bateria, cotxes i fanals a la mitjana.

    La graella de places s'orienta segons el carril d'OSM (service=parking_aisle) més llarg de dins,
    i el carril queda sempre lliure perquè s'hi pugui circular amb la bici o el patinet. Els murets
    s'obren on hi entra un carrer o un carril (accés de cotxes) i on hi arriba una vorera (vianants).
    """

    def __init__(self, furn: StreetFurniture, poly: Polygon, name: str, buildings_union):
        self.furn, self.name = furn, name
        self.poly = poly.difference(buildings_union.buffer(0.3)) if not buildings_union.is_empty else poly
        if self.poly.geom_type == "MultiPolygon":
            self.poly = max(self.poly.geoms, key=lambda g: g.area)
        self.bays: list[dict] = []
        self.walls: list[LineString] = []
        self.lamps: list[tuple[float, float]] = []
        self.aisles = []
        self.entries = []  # (x, y, amplada) on el muret s'obre
        self.dbg = {}
        shapely.prepare(self.poly)

    def plan(self, rng):
        furn = self.furn
        aisle_lines, street_buf, crossing = [], [], []
        for wid, (tags, pts) in furn.ways.items():
            hw = tags.get("highway")
            if not hw or len(pts) < 2 or tags.get("area") == "yes":
                continue
            ln = LineString(pts)
            if not ln.intersects(self.poly.buffer(2.0)):
                continue
            if tags.get("service") == "parking_aisle":
                aisle_lines.append(ln)
            elif hw in furn.road_w and hw not in ("path", "track"):
                street_buf.append(ln.buffer(furn.rules.road_width(wid, furn.road_w[hw]) / 2 + 0.3, cap_style="flat"))
            # accés: on el carril, el carrer o la vorera creua el contorn de l'aparcament
            w = 6.5 if (tags.get("service") == "parking_aisle" or hw in PARKING_HIGHWAYS or hw == "service") else 2.6
            crossing.append((ln, w))
        streets = unary_union(street_buf) if street_buf else Polygon()
        # Superfície útil: sense els carrers que la voregen (el muret va a la vora del carrer, no a dins)
        area = self.poly.difference(streets) if not streets.is_empty else self.poly
        if area.geom_type == "MultiPolygon":
            area = max(area.geoms, key=lambda g: g.area)
        self.area = area
        for ln, w in crossing:  # el muret va pel contorn de la superfície útil: les obertures també
            for ring in (self.poly.exterior, area.exterior):
                cross = ln.intersection(ring)
                for g in getattr(cross, "geoms", [cross]):
                    if g.geom_type == "Point":
                        self.entries.append((g.x, g.y, w))
                    elif g.geom_type == "LineString":  # la via ressegueix el contorn: tot obert
                        for c in g.coords:
                            self.entries.append((c[0], c[1], w))
        self.aisles = [a for a in aisle_lines]
        aisle_free = unary_union([a.buffer(LOT_AISLE / 2, cap_style="flat") for a in aisle_lines]) if aisle_lines else Polygon()

        # Places en bateria a banda i banda de cada carril d'OSM; després, fileres arran dels murets
        # (mirant cap a dins) on encara hi ha lloc. El fanal va al darrere de cada filera (la mitjana).
        inner = area.buffer(-(LOT_WALL_T + 0.35))
        shapely.prepare(inner)
        taken = []  # rectangles ja ocupats

        def try_row(line, side, front, lamps=True):
            """Fila de places perpendiculars a `line`, al costat `side`, començant a `front` m de l'eix."""
            placed = []
            d = 1.5 + LOT_BAY_W / 2
            while d < line.length - 1.5 - LOT_BAY_W / 2:
                p = line.interpolate(d)
                q = line.interpolate(min(line.length, d + 0.5))
                r = line.interpolate(max(0.0, d - 0.5))
                tx, ty, _ = _line_dir((r.x, r.y), (q.x, q.y))
                nx, ny = -ty * side, tx * side
                cx, cy = p.x + nx * (front + LOT_BAY_L / 2), p.y + ny * (front + LOT_BAY_L / 2)
                rect = _rect(cx, cy, nx, ny, LOT_BAY_L / 2, LOT_BAY_W / 2)
                d += LOT_BAY_W
                if not inner.contains(rect):
                    self.dbg["fora"] = self.dbg.get("fora", 0) + 1
                    continue
                if rect.buffer(-0.05).intersects(aisle_free):
                    self.dbg["carril"] = self.dbg.get("carril", 0) + 1
                    continue
                if any(rect.buffer(-0.05).intersects(t) for t in taken) or furn.blocked(cx, cy, 1.0):
                    self.dbg["ocupat"] = self.dbg.get("ocupat", 0) + 1
                    continue
                taken.append(rect)
                placed.append((cx, cy, nx, ny, rect, (p.x, p.y)))
            for k, (cx, cy, nx, ny, rect, base) in enumerate(placed):
                car = CAR_COLORS[rng.randrange(len(CAR_COLORS))] if rng.random() < 0.65 else None
                self.bays.append({"x": cx, "y": cy, "ang": math.atan2(ny, nx), "rect": rect, "n": (nx, ny), "car": car,
                                  "meter": False, "half": 0, "lot": True})
                if lamps and k % LOT_LAMP_EVERY == 2:
                    lx = base[0] + nx * (front + LOT_BAY_L + 0.45)
                    ly = base[1] + ny * (front + LOT_BAY_L + 0.45)
                    if inner.contains(Point(lx, ly)) and not aisle_free.contains(Point(lx, ly)):
                        self.lamps.append((lx, ly))
            return placed

        for a in aisle_lines:
            seg = a.intersection(self.poly)
            for g in getattr(seg, "geoms", [seg]):
                if g.geom_type != "LineString" or g.length < 6:
                    continue
                for side in (1, -1):
                    try_row(g, side, LOT_AISLE / 2)
        # Fileres arran del muret (cap a dins), on queda lloc
        ring_in = area.buffer(-(LOT_WALL_T + 0.4)).exterior if area.buffer(-(LOT_WALL_T + 0.4)).geom_type == "Polygon" else None
        if ring_in is not None:
            ccw = LinearRingIsCCW(ring_in)
            for p0, p1 in zip(ring_in.coords[:-1], ring_in.coords[1:]):
                seg = LineString([p0, p1])
                if seg.length < 8:
                    continue
                try_row(seg, 1 if ccw else -1, 0.05, lamps=False)
        # Murets: contorn de la superfície útil, amb obertures als accessos
        gaps = unary_union([Point(x, y).buffer(w / 2 + 0.5) for x, y, w in self.entries]) if self.entries else Polygon()
        ring = area.exterior
        wall_lines = ring.difference(gaps) if not gaps.is_empty else ring
        wall_lines = wall_lines.difference(furn_buildings_buffer(furn))
        for g in getattr(wall_lines, "geoms", [wall_lines]):
            if g.geom_type == "LineString" and g.length > 1.0:
                self.walls.append(g)
        return self


def furn_buildings_buffer(furn):
    if not hasattr(furn, "_bld_buf"):
        furn._bld_buf = unary_union(furn.obstacles).buffer(0.4) if furn.obstacles else Polygon()
    return furn._bld_buf


def lot_lamps_to_furniture(furn: StreetFurniture, lots):
    n = 0
    for lot in lots:
        for x, y in lot.lamps:
            if furn._add_lamp("pole", x, y, 0.0, x, y):
                n += 1
    return n


def build_wall_geometry(lines, ribbon, height, thick, mat="Facana_Blanc", cap_mat="Vorada", sink=0.25, step=2.0):
    """Mur continu al llarg de les línies; retorna els polígons que bloquegen (1 m d'ample com a mínim,
    perquè la màscara de col·lisions d'1 m el registri)."""
    solids = []
    for ln in lines:
        if ln.length < 0.5:
            continue
        ribbon(mat, ln, thick / 2, -sink, height=height + sink, step=step)
        ribbon(cap_mat, ln, thick / 2 + 0.05, height, height=0.06, step=step)
        solids.append(ln.buffer(max(0.55, thick / 2 + 0.2), cap_style="flat"))
    return solids


def school_wall_lines(ways, roads_union, buildings_union):
    """Murs perimetrals de les escoles que OSM marca amb barrier=wall (Escola Pia: carrers de Sant Pere,
    les Ànimes i Sant Antoni). El mur es tira 1,5 m enrere de la calçada (vorera) i se salta els
    trams on l'edifici de l'escola ja fa de tanca."""
    lines = []
    for wid, (tags, pts) in ways.items():
        if tags.get("amenity") != "school" or tags.get("barrier") != "wall" or len(pts) < 4:
            continue
        p = Polygon(pts).buffer(0)
        yard = p.difference(roads_union.buffer(1.5)) if not roads_union.is_empty else p
        if yard.geom_type == "MultiPolygon":
            yard = max(yard.geoms, key=lambda g: g.area)
        ring = yard.exterior.simplify(0.2)
        wl = ring.difference(buildings_union.buffer(0.25)) if not buildings_union.is_empty else ring
        for g in getattr(wl, "geoms", [wl]):
            if g.geom_type == "LineString" and g.length > 1.0:
                lines.append(g)
    return lines
