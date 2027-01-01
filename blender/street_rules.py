"""
street_rules.py — Les normes dels carrers: on hi ha cotxes, arbres, fanals i voreres.

Llegeix blender/data/normes_carrers.json, l'única llista de normes de l'usuari, i la resol sobre els
carrers d'OpenStreetMap. El que hi diu mana sobre tot el que el generador posa al carrer; els carrers
que no hi surten segueixen el repartiment simulat de street_furniture.py, tret dels «barris» ja repassats:
allà un carrer sense norma no té cotxes.

Els noms es comparen sense accents ni articles: OSM escriu «Carrer de Sant Jaume» i «Carrer Sant
Jaume» segons el tram, i una norma ha de valer per a tots dos.
"""

from __future__ import annotations

import json
import math
import re
import unicodedata
from pathlib import Path

import shapely
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import linemerge, substring, unary_union

RULES_JSON = Path(__file__).resolve().parent / "data" / "normes_carrers.json"

# Cap on mira cada costat (x = est, y = nord). La costa de Calella va d'oest-sud-oest a est-nord-est.
SIDES = {"mar": (0.40, -0.92), "muntanya": (-0.40, 0.92), "llevant": (0.92, 0.40), "garbí": (-0.92, -0.40)}
VALUES = {
    "cotxes": {"cap", "totes dues", *SIDES},
    "arbres": {"cap", "totes dues"},
    "fanals": {"façana"},
    "voreres": {"totes dues"},
    "zona": {"blava", "verda"},   # color de les línies de les places; si no es diu, blava
    "sentit": {*SIDES},   # cap on miren els cotxes, a tot el carrer; ho aplica el joc (build_car_directions.py)
}
KEYS = {"carrer", "vies", "entre", "especie", "separacio_m", "calcada_m", "origen", *VALUES}

STREET_REACH = 7.0   # m de l'eix on encara és «el carrer» per a arbres i fanals

# Voreres: amplada de la calçada segons l'espai entre façanes
WALL_REACH = 5.5     # façanes més lluny que això no són la vora del carrer (places, solars)
OPEN_HALF = 4.0      # mig carrer on no hi ha façana
SIDEWALK_W = 1.3     # vorera que es vol a cada costat
SIDEWALK_MIN = 0.7
LANE_MIN, LANE_MAX = 2.8, 5.2


def street_key(name: str) -> str:
    """«Carrer de l'Església» i «Carrer De L'Esglesia» → «carrer esglesia»."""
    plain = unicodedata.normalize("NFD", name or "").encode("ascii", "ignore").decode().lower()
    words = re.split(r"[^a-z0-9]+", plain)
    return " ".join(w for w in words if w and w not in {"de", "del", "la", "les", "el", "els", "l", "d"})


def side_sign(side: str, nx: float, ny: float) -> int:
    """+1 si la normal (nx, ny) mira cap al costat demanat, -1 si mira cap a l'altre i 0 si el carrer
    hi va de punta (allà «mar» o «muntanya» no volen dir cap vorera). «totes dues» sempre val."""
    if side == "totes dues":
        return 1
    vx, vy = SIDES[side]
    dot = nx * vx + ny * vy
    return 0 if abs(dot) < 0.25 else (1 if dot > 0 else -1)


def _parts(geom):
    return [g for g in getattr(geom, "geoms", [geom]) if not g.is_empty]


class StreetRules:
    def __init__(self, ways, ll2xy, path: Path = RULES_JSON):
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        self.by_way: dict[str, list[dict]] = {}
        names: dict[str, list[str]] = {}
        for wid, (tags, pts) in ways.items():
            if tags.get("highway") and tags.get("name") and len(pts) >= 2 and tags.get("area") != "yes":
                names.setdefault(street_key(tags["name"]), []).append(wid)
        self.lines = {wid: LineString(ways[wid][1]) for ids in names.values() for wid in ids}
        self.rules = []
        for raw in data["carrers"]:
            self._check(raw)
            ids = names.get(street_key(raw["carrer"]), [])
            if raw.get("vies"):
                ids = [w for w in ids if w in raw["vies"]]
            if not ids:
                raise ValueError(f"normes_carrers.json: no trobo cap carrer «{raw['carrer']}»")
            rule = {**raw, "ways": ids, "zone": self._span(raw, ids, names)}
            self.rules.append(rule)
            for w in ids:
                self.by_way.setdefault(w, []).append(rule)
        self.no_cars = [(ll2xy(la, lo), z["radi_m"]) for z in data["sense_cotxes_a_prop"] for la, lo in z["punts"]]
        # Barris on els carrers que no surten a la llista tampoc tenen cotxes
        self.districts = []
        for z in data.get("barris", []):
            if z["cotxes"] != "cap":
                raise ValueError(f"normes_carrers.json, «{z['barri']}»: en un barri, cotxes només pot ser «cap»")
            self.districts.append((z["barri"], Polygon([ll2xy(la, lo) for la, lo in z["limit"]])))

    @staticmethod
    def _check(raw):
        unknown = set(raw) - KEYS
        if unknown:
            raise ValueError(f"normes_carrers.json, «{raw.get('carrer')}»: camps desconeguts {sorted(unknown)}")
        for key, allowed in VALUES.items():
            if key in raw and raw[key] not in allowed:
                raise ValueError(f"normes_carrers.json, «{raw['carrer']}»: {key} ha de ser un de {sorted(allowed)}")

    def _span(self, raw, ids, names):
        """Zona del tram «entre» dos carrers; None si la norma val per a tot el carrer."""
        if "entre" not in raw:
            return None
        a, b = (unary_union([self.lines[w] for w in names.get(street_key(n), [])]) for n in raw["entre"])
        zones = []
        # OSM talla els carrers en trossos: s'ajunten perquè el tram pugui anar d'un tros a l'altre
        for ln in _parts(linemerge([self.lines[w] for w in ids]) if len(ids) > 1 else self.lines[ids[0]]):
            ia, ib = ln.intersection(a), ln.intersection(b)
            if ia.is_empty or ib.is_empty:
                continue
            t0, t1 = sorted((ln.project(ia.centroid), ln.project(ib.centroid)))
            zones.append(substring(ln, t0, t1).buffer(14.0, cap_style="flat"))
        if not zones:
            raise ValueError(f"normes_carrers.json: «{raw['carrer']}» no creua {raw['entre']}")
        return unary_union(zones)

    def value(self, key: str, wid: str, x: float, y: float):
        """Què diu la llista per a aquest punt del carrer; None si no en diu res."""
        for rule in self.by_way.get(wid, ()):
            if key in rule and (rule["zone"] is None or shapely.contains_xy(rule["zone"], x, y)):
                return rule[key]
        if key == "cotxes" and any(shapely.contains_xy(zone, x, y) for _, zone in self.districts):
            return "cap"
        return None

    def road_width(self, wid: str, usual: float) -> float:
        """Amplada de la calçada d'una via: la de la llista (calcada_m) o, si no hi és, la del seu tipus."""
        return next((r["calcada_m"] for r in self.by_way.get(wid, ()) if "calcada_m" in r), usual)

    def wants_cars(self, wid: str) -> bool:
        return any(r.get("cotxes", "cap") != "cap" for r in self.by_way.get(wid, ()))

    def with_key(self, key: str, value: str | None = None):
        return [r for r in self.rules if key in r and (value is None or r[key] == value)]

    def ways_with(self, key: str, value: str | None = None) -> set[str]:
        return {w for r in self.with_key(key, value) for w in r["ways"]}

    def car_free_point(self, x: float, y: float) -> bool:
        return any((x - px) ** 2 + (y - py) ** 2 <= r * r for (px, py), r in self.no_cars)

    def street_space(self, rules, buildings):
        """L'espai del carrer, fins a STREET_REACH m de l'eix. Hi compten les façanes (un arbre que hi cau
        a dins treu la capçada al carrer), però no els patis de darrere les cases."""
        zones = []
        for rule in rules:
            for w in rule["ways"]:
                axis = self.lines[w]
                band = axis.buffer(STREET_REACH)
                if rule["zone"] is not None:
                    band = band.intersection(rule["zone"])
                yards = [p for p in _parts(band.difference(buildings)) if p.distance(axis) >= 0.5]
                zones.append(band.difference(unary_union(yards)) if yards else band)
        return unary_union(zones) if zones else Polygon()

    # -- arbres ------------------------------------------------------------------
    def tree_rows(self, road_w, ways, blocked, free):
        """Fileres noves: (x, y, espècie). `blocked` són calçades i edificis; `free(x, y)`, la resta."""
        out = []
        for rule in self.with_key("arbres", "totes dues"):
            for w in rule["ways"]:
                line = self.lines[w]
                off = road_w[ways[w][0]["highway"]] / 2 + 1.1
                d = rule["separacio_m"] / 2
                while d < line.length:
                    p, q = line.interpolate(d), line.interpolate(min(d + 0.5, line.length))
                    r = line.interpolate(max(d - 0.5, 0))
                    n = math.hypot(q.x - r.x, q.y - r.y)
                    nx, ny = -(q.y - r.y) / n, (q.x - r.x) / n
                    for s in (1, -1):
                        x, y = p.x + nx * off * s, p.y + ny * off * s
                        near = any((x - t[0]) ** 2 + (y - t[1]) ** 2 < 36 for t in out)
                        if not near and blocked.distance(Point(x, y)) > 0.7 and free(x, y):
                            out.append((x, y, rule["especie"]))
                    d += rule["separacio_m"]
        return out

    # -- voreres -----------------------------------------------------------------
    def sidewalks(self, obstacles):
        """Calçada i voreres dels carrers amb vorera, mesurades entre façanes.

        Torna {via: calçada} i la unió de voreres, encara sense retallar per les cruïlles."""
        tree = shapely.STRtree(obstacles)
        lanes, walks = {}, []
        for w in sorted(self.ways_with("voreres")):
            left, right, left_wall, right_wall = [], [], [], []
            for p, nx, ny in _stations(self.lines[w], 1.0):
                dl = _wall(tree, obstacles, p, nx, ny)
                dr = _wall(tree, obstacles, p, -nx, -ny)
                total = dl + dr
                lane = min(max(total - 2 * SIDEWALK_W, LANE_MIN), LANE_MAX)
                lane = max(min(lane, total - 2 * SIDEWALK_MIN), 2.0)
                walk = (total - lane) / 2
                left.append(dl - walk)
                right.append(dr - walk)
                left_wall.append(dl)
                right_wall.append(dr)
            left, right = _smooth(left), _smooth(right)
            st = _stations(self.lines[w], 1.0)

            def edge(offsets, sign):
                return [(p[0] + nx * o * sign, p[1] + ny * o * sign) for (p, nx, ny), o in zip(st, offsets)]

            def band(a, b):
                quads = [Polygon([a[i], a[i + 1], b[i + 1], b[i]]).buffer(0) for i in range(len(a) - 1)]
                return unary_union([q for q in quads if q.area > 0]).buffer(0.02)

            le, re_ = edge(left, 1), edge(right, -1)
            lanes[w] = band(le, re_)
            # Fins una mica dins la façana, perquè no hi quedi cap escletxa
            walks.append(band(le, edge([max(o + 0.3, l) for o, l in zip(left_wall, left)], 1)))
            walks.append(band(re_, edge([max(o + 0.3, l) for o, l in zip(right_wall, right)], -1)))
        return lanes, (unary_union(walks) if walks else Polygon())


def _stations(line, step):
    out = []
    n = max(1, int(line.length / step))
    for k in range(n + 1):
        d = line.length * k / n
        p, q = line.interpolate(d), line.interpolate(min(d + 1.5, line.length))
        r = line.interpolate(max(d - 1.5, 0))
        m = math.hypot(q.x - r.x, q.y - r.y)
        out.append(((p.x, p.y), -(q.y - r.y) / m, (q.x - r.x) / m))
    return out


def _wall(tree, obstacles, p, nx, ny):
    ray = LineString([p, (p[0] + nx * WALL_REACH, p[1] + ny * WALL_REACH)])
    hits = [ray.intersection(obstacles[i]).distance(Point(p)) for i in tree.query(ray, predicate="intersects")]
    return min(hits) if hits else OPEN_HALF


def _smooth(values, half=6):
    """Mediana i mitjana mòbils: la vorada no ha de seguir cada entrant de façana."""
    def windows(v):
        return [v[max(0, i - half):i + half + 1] for i in range(len(v))]
    med = [sorted(w)[len(w) // 2] for w in windows(values)]
    return [sum(w) / len(w) for w in windows(med)]
