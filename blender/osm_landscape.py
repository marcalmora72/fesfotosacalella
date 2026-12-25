"""
Paisatge i equipaments a partir d'OpenStreetMap (© OpenStreetMap contributors, ODbL).

El crida blender/build_calella_level.py. Afegeix al nivell:
  * la platja amb el límit real de terra d'OSM (relacions natural=beach) i la franja del
    Passeig Manuel Puigvert entre la via i la sorra;
  * els arbres reals (nodes natural=tree i natural=tree_row) amb espècie: les típiques de
    Calella segons el Catàleg d'Arbres d'Interès Local (tree_species.py) i un arbre genèric
    per a la resta;
  * pistes i camps d'esport (leisure=pitch) amb línies, cistelles i porteries;
  * parcs infantils (leisure=playground) amb terra de cautxú i gronxadors/tobogans;
  * aparcaments en superfície (amenity=parking) i patis d'escola (amenity=school/kindergarten);
  * murs, tanques i portes (barrier=wall/fence/gate), amb obertures on passa un camí;
  * escales (highway=steps) amb graons;
  * entrades del Parc Dalmau (mur amb escales i porta de ferro al c. de Sant Joan, portalada)
    i boques dels passos soterrats sota la via.

No crea cap carrer nou: els carrers i camins (també els passadissos dels aparcaments i els
passos soterrats) ja els dibuixa el generador des d'OSM. Aquí només hi ha geometria de
paisatge i les parets sòlides que han d'entrar a la màscara de col·lisions.
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
from shapely.geometry import LineString, MultiPolygon, Point, Polygon
from shapely.ops import linemerge, unary_union

import tree_species
from street_furniture import LOT_NAMES

PARK_WALL_JSON = Path(__file__).resolve().parent.parent / "src" / "data" / "park_wall.json"

# Colors nous (sRGB, rugositat, textura de façana, metall) — s'afegeixen a PALETTE
# Tanques d'OSM que ja porta el model propi: la jardinera del monument a la Sardana (src/world/SardanaMonument.ts)
OWN_MODEL_FENCES = {"1152780448"}

PALETTE_EXTRA = {
    "Sauló_Passeig": ((0.80, 0.68, 0.48), 1.0, False, 0),  # terra daurat i compactat del Passeig Manuel Puigvert
    "Sauló": ((0.847, 0.792, 0.678), 1.0, False, 0),  # #D8CAAD terra del passeig sota els plàtans
    "Pista_Verda": ((0.235, 0.478, 0.373), 0.8, False, 0),  # #3C7A5F pista de bàsquet/poliesportiva
    "Pista_Terracota": ((0.682, 0.345, 0.255), 0.85, False, 0),  # #AE5841 pista de futbol sala
    "Gespa_Artificial": ((0.302, 0.553, 0.239), 0.9, False, 0),  # #4D8D3D camp de futbol
    "Pintura_Blanca": ((0.95, 0.95, 0.93), 0.6, False, 0),  # línies de pista i aparcament
    "Cautxu": ((0.776, 0.361, 0.267), 0.95, False, 0),  # #C65C44 terra dels parcs infantils
    "Joc_Groc": ((0.91, 0.725, 0.192), 0.6, False, 0),  # #E8B931 jocs infantils
    "Mur_Pedra": ((0.741, 0.682, 0.592), 0.95, False, 0),  # #BDAE97 murs de pedra i arrebossat
    "Pati_Escola": ((0.804, 0.761, 0.678), 0.9, False, 0),  # #CDC2AD patis
    "Formigo": ((0.71, 0.70, 0.67), 0.9, False, 0),  # #B5B3AB boques dels passos soterrats
}
PALETTE_EXTRA.update(tree_species.PALETTE_EXTRA)

WALL_H = 2.0       # alçada per defecte dels murs d'OSM sense height
FENCE_H = 1.6      # tanques
GAP_HALF = 1.6     # obertura a cada costat d'un camí que travessa un mur o tanca
WALKABLE = {"residential", "living_street", "pedestrian", "footway", "path", "steps", "tertiary", "secondary",
            "primary", "unclassified", "service", "cycleway", "track", "tertiary_link", "secondary_link",
            "primary_link"}


def _polys(g):
    if g is None or g.is_empty:
        return []
    if isinstance(g, Polygon):
        return [g]
    if isinstance(g, MultiPolygon):
        return list(g.geoms)
    return [p for p in getattr(g, "geoms", []) if isinstance(p, Polygon)]


def _lines(g):
    if g is None or g.is_empty:
        return []
    if g.geom_type == "LineString":
        return [g]
    return [l for l in getattr(g, "geoms", []) if l.geom_type == "LineString"]


class OsmLandscape:
    """Recull de geometria OSM de paisatge. `prims` són les primitives del generador."""

    def __init__(self, osm, ways, ll2xy, prims: dict, rng):
        self.osm = osm
        self.ways = ways
        self.ll2xy = ll2xy
        self.p = prims
        self.rng = rng
        self.node_xy = {}
        self.node_tags = {}
        for n in osm.findall("node"):
            tags = {t.get("k"): t.get("v") for t in n.findall("tag")}
            if tags:
                self.node_tags[n.get("id")] = tags
                self.node_xy[n.get("id")] = ll2xy(float(n.get("lat")), float(n.get("lon")))
        self.way_refs = {w.get("id"): [nd.get("ref") for nd in w.findall("nd")] for w in osm.findall("way")}
        self.solids: list[Polygon] = []
        self.parking_union: list[Polygon] = []   # parets que bloquegen el pas (màscara de col·lisions)
        self.stats: dict[str, int] = {}
        walk = [LineString(pts) for tags, pts in ways.values() if tags.get("highway") in WALKABLE and len(pts) > 1]
        self.walk_lines = unary_union(walk)

    # ------------------------------------------------------------------
    # Platja i franja del passeig
    # ------------------------------------------------------------------
    def beach_land_edge(self) -> LineString | None:
        """Límit de terra de les platges (membres outer de natural=beach que no són costa)."""
        lines = []
        for r in self.osm.findall("relation"):
            tags = {t.get("k"): t.get("v") for t in r.findall("tag")}
            if tags.get("natural") != "beach":
                continue
            for m in r.findall("member"):
                ref = m.get("ref")
                if m.get("type") != "way" or m.get("role") != "outer" or ref not in self.ways:
                    continue
                wt, pts = self.ways[ref]
                if wt.get("natural") == "coastline" or len(pts) < 3:
                    continue
                lines.append(LineString(pts))
        if not lines:
            return None
        merged = linemerge(unary_union(lines))
        return max(_lines(merged), key=lambda l: l.length) if merged.geom_type != "LineString" else merged

    def split_beach(self, beach, corridor):
        """Retalla la sorra pel límit real d'OSM. Torna (platja, franja del passeig, límit)."""
        edge = self.beach_land_edge()
        if edge is None:
            return beach, Polygon(), None
        # Costat de terra del límit = el costat on queda la via
        left = edge.buffer(600, single_sided=True)
        right = edge.buffer(-600, single_sided=True)
        land_side = left if left.intersection(corridor).area > right.intersection(corridor).area else right
        new_beach = beach.difference(land_side).buffer(0)
        strip = beach.intersection(land_side).buffer(-0.05).buffer(0.05)
        self.stats["platja_m2"] = int(new_beach.area)
        self.stats["passeig_franja_m2"] = int(strip.area)
        return new_beach, strip, edge

    # ------------------------------------------------------------------
    # Arbres
    # ------------------------------------------------------------------
    def osm_trees(self, passeig_zone, plaza_trees_zone=None):
        """Arbres d'OSM: (x, y, espècie, escala). Les fileres no dupliquen arbres solts."""
        out = []
        pts = []
        for nid, tags in self.node_tags.items():
            if tags.get("natural") != "tree":
                continue
            x, y = self.node_xy[nid]
            sp = tree_species.species_for(tags, x, y, passeig_zone)
            out.append((x, y, sp, self.rng.uniform(0.9, 1.15)))
            pts.append(Point(x, y))
        solo = unary_union(pts).buffer(4.5) if pts else Polygon()
        rows = 0
        for tags, wpts in self.ways.values():
            if tags.get("natural") != "tree_row" or len(wpts) < 2:
                continue
            line = LineString(wpts)
            for d in np.arange(3, line.length, 8.5):
                p = line.interpolate(d)
                if solo.contains(p):
                    continue
                out.append((p.x, p.y, tree_species.species_for(tags, p.x, p.y, passeig_zone), self.rng.uniform(0.85, 1.05)))
                rows += 1
        self.stats["arbres_osm"] = len(pts)
        self.stats["arbres_fileres"] = rows
        return out

    def square_trees(self, square: Polygon, blocked, species: str, spacing=7.5, max_n=8):
        """Arbres en una plaça sense arbres a OSM: a la vora, lluny de façanes i portes."""
        zone = square.buffer(-2.2).difference(blocked)
        if zone.is_empty:
            return []
        ring = square.exterior
        cand = []
        for d in np.arange(0, ring.length, 1.5):
            p = ring.interpolate(d)
            c = square.centroid
            # punt cap a dins a 3,2 m de la vora
            vx, vy = c.x - p.x, c.y - p.y
            n = math.hypot(vx, vy) or 1
            q = Point(p.x + vx / n * 3.2, p.y + vy / n * 3.2)
            if zone.contains(q):
                cand.append(q)
        placed = []
        for q in cand:
            if all(q.distance(o) >= spacing for o in placed):
                placed.append(q)
            if len(placed) >= max_n:
                break
        self.stats["arbres_placa_esglesia"] = len(placed)
        return [(q.x, q.y, species, self.rng.uniform(0.9, 1.05)) for q in placed]

    # ------------------------------------------------------------------
    # Equipaments
    # ------------------------------------------------------------------
    def _way_polys(self, match):
        for wid, (tags, pts) in self.ways.items():
            if match(tags) and len(pts) >= 4 and pts[0] == pts[-1]:
                p = Polygon(pts)
                if not p.is_valid:
                    p = p.buffer(0)
                if p.area > 4:
                    yield wid, tags, p

    def no_tree_zone(self):
        """Pistes, parcs infantils i aparcaments: no s'hi han de sembrar arbres procedurals."""
        polys = [poly for _, t, poly in self._way_polys(
            lambda t: t.get("leisure") in ("pitch", "playground", "track") or t.get("amenity") == "parking")]
        return unary_union([q.buffer(2.0) for q in polys]) if polys else Polygon()

    def equipment_union(self):
        """Pistes i parcs infantils (inclosos els de node): no s'hi ha de superposar cap altre terra."""
        polys = [poly for _, _, poly in self._way_polys(lambda t: t.get("leisure") in ("pitch", "playground"))]
        polys += [Point(self.node_xy[n]).buffer(5.5, quad_segs=2) for n, t in self.node_tags.items() if t.get("leisure") == "playground"]
        return unary_union(polys).buffer(0.3) if polys else Polygon()

    def surfaces(self, buildings_union):
        """Aparcaments i patis: només el paviment (els carrers interiors ja hi són)."""
        drape = self.p["drape_polygon"]
        n_park = n_school = 0
        # Dues capes superposades amb triangulacions diferents es travessen on el terreny fa
        # plec: cada terra es retalla per les pistes i els parcs infantils que té a sobre.
        buildings_union = unary_union([buildings_union, self.equipment_union()])
        for _, tags, poly in self._way_polys(lambda t: t.get("amenity") == "parking"):
            if tags.get("parking") not in (None, "surface") or tags.get("building"):
                continue
            if tags.get("name", "").lower() in LOT_NAMES:
                continue  # zona blava tancada del mercat: la dibuixa street_furniture.ParkingLot (asfalt en graella)
            drape("Asfalt", poly.difference(buildings_union).buffer(-0.2), 0.085)
            self.parking_union.append(poly)
            n_park += 1
        for _, tags, poly in self._way_polys(lambda t: t.get("amenity") in ("school", "kindergarten")):
            if tags.get("building"):
                continue
            drape("Pati_Escola", poly.difference(buildings_union.buffer(0.3)).difference(unary_union(self.parking_union)).buffer(-0.3), 0.06)
            n_school += 1
        self.stats["aparcaments"] = n_park
        self.stats["patis_escola"] = n_school

    def pitches(self):
        """Pistes i camps d'esport: paviment, línies, cistelles i porteries."""
        p = self.p
        n = 0
        for _, tags, poly in self._way_polys(lambda t: t.get("leisure") == "pitch"):
            sport = tags.get("sport", "multi")
            surface = tags.get("surface", "")
            if "boules" in sport:
                p["drape_polygon"]("Sorra", poly.buffer(-0.2), 0.12)
                n += 1
                continue
            big = poly.area > 3500
            if surface in ("sand",):
                mat = "Sorra"
            elif surface in ("unpaved", "dirt", "ground", "gravel"):
                mat = "Cami_Terra"
            elif big or surface in ("grass", "artificial_turf"):
                mat = "Gespa_Artificial"
            elif "soccer" in sport and "basketball" not in sport:
                mat = "Pista_Terracota"
            else:
                mat = "Pista_Verda"
            p["drape_polygon"](mat, poly.buffer(-0.1), 0.12)
            rect = poly.minimum_rotated_rectangle
            if not isinstance(rect, Polygon):
                continue
            c = list(rect.exterior.coords)[:4]
            e0 = (c[1][0] - c[0][0], c[1][1] - c[0][1])
            e1 = (c[2][0] - c[1][0], c[2][1] - c[1][1])
            l0, l1 = math.hypot(*e0), math.hypot(*e1)
            # eix llarg
            if l0 >= l1:
                ax, length, width = (e0[0] / l0, e0[1] / l0), l0, l1
            else:
                ax, length, width = (e1[0] / l1, e1[1] / l1), l1, l0
            cx, cy = rect.centroid.x, rect.centroid.y
            ang = math.atan2(ax[1], ax[0])
            # Línies: perímetre (inset 0,8 m), línia central i cercle central
            inner = rect.buffer(-0.8, join_style=2)
            if isinstance(inner, Polygon) and not inner.is_empty and mat != "Sorra":
                p["drape_polygon"]("Pintura_Blanca", inner.exterior.buffer(0.06, cap_style=2, join_style=2), 0.15)
                nx_, ny_ = -ax[1], ax[0]
                half_w = width / 2 - 0.8
                mid = LineString([(cx - nx_ * half_w, cy - ny_ * half_w), (cx + nx_ * half_w, cy + ny_ * half_w)])
                p["drape_polygon"]("Pintura_Blanca", mid.buffer(0.06, cap_style=2), 0.15)
                r = min(1.8, width * 0.12)
                p["drape_polygon"]("Pintura_Blanca", Point(cx, cy).buffer(r).exterior.buffer(0.06), 0.15)
            ends = [(cx + ax[0] * (length / 2 - 0.9) * s, cy + ax[1] * (length / 2 - 0.9) * s, s) for s in (-1, 1)]
            if "basketball" in sport or sport == "multi":
                for ex, ey, s in ends:
                    self._hoop(ex, ey, ang + (0 if s < 0 else math.pi))
            if "soccer" in sport or sport == "multi":
                gw = 7.3 if big and width > 30 else 3.0
                gh = 2.44 if gw > 5 else 2.0
                for ex, ey, s in ends:
                    self._goal(ex, ey, ang, gw, gh)
            n += 1
        self.stats["pistes"] = n

    def _hoop(self, x, y, facing):
        """Cistella: pal, tauler i cèrcol mirant cap al centre de la pista."""
        p = self.p
        g = p["ground"](x, y)
        fx, fy = math.cos(facing), math.sin(facing)
        bx, by = x - fx * 0.6, y - fy * 0.6  # el pal queda darrere la línia de fons
        p["cylinder"]("Metall_Fosc", bx, by, g, g + 3.4, 0.08, sides=6, top_mat=False)
        p["box"]("Metall_Fosc", bx + fx * 0.6, by + fy * 0.6, g + 3.3, 1.2, 0.08, 0.08, rot=facing)
        p["box"]("Pintura_Blanca", bx + fx * 1.2, by + fy * 1.2, g + 2.9, 0.06, 1.8, 1.05, rot=facing)
        cx, cy = bx + fx * 1.55, by + fy * 1.55
        p["cylinder"]("Pista_Terracota", cx, cy, g + 3.03, g + 3.07, 0.23, sides=8, top_mat=False)

    def _goal(self, x, y, ang, w, h):
        p = self.p
        g = p["ground"](x, y)
        nx_, ny_ = -math.sin(ang), math.cos(ang)
        for s in (-1, 1):
            p["cylinder"]("Pintura_Blanca", x + nx_ * w / 2 * s, y + ny_ * w / 2 * s, g, g + h, 0.06, sides=5, top_mat=False)
        p["box"]("Pintura_Blanca", x, y, g + h - 0.06, 0.1, w + 0.1, 0.1, rot=ang)

    def playgrounds(self):
        """Parcs infantils: terra de cautxú i alguns jocs."""
        p = self.p
        items = [poly for _, _, poly in self._way_polys(lambda t: t.get("leisure") == "playground")]
        for nid, tags in self.node_tags.items():
            if tags.get("leisure") == "playground":
                x, y = self.node_xy[nid]
                pt = Point(x, y)
                if not any(poly.buffer(3).contains(pt) for poly in items):
                    items.append(pt.buffer(5.5, quad_segs=2))
        for poly in items:
            p["drape_polygon"]("Cautxu", poly.buffer(-0.15), 0.11)
            rect = poly.minimum_rotated_rectangle
            c = list(rect.exterior.coords)
            ang = math.atan2(c[1][1] - c[0][1], c[1][0] - c[0][0])
            cx, cy = poly.representative_point().x, poly.representative_point().y
            ca, sa = math.cos(ang), math.sin(ang)
            spots = [(0, 0)]
            if poly.area > 120:
                spots += [(4.0, 0), (-4.0, 0)]
            if poly.area > 350:
                spots += [(0, 4.0), (0, -4.0)]
            kinds = ["gronxador", "tobogan", "molla", "tobogan", "gronxador"]
            for k, (dx, dy) in enumerate(spots):
                x, y = cx + dx * ca - dy * sa, cy + dx * sa + dy * ca
                if not poly.buffer(-1.0).contains(Point(x, y)):
                    continue
                getattr(self, "_" + kinds[k])(x, y, ang)
        self.stats["parcs_infantils"] = len(items)

    def _gronxador(self, x, y, ang):
        p = self.p
        g = p["ground"](x, y)
        ca, sa = math.cos(ang), math.sin(ang)
        for s in (-1, 1):
            ex, ey = x + ca * 1.4 * s, y + sa * 1.4 * s
            for t in (-1, 1):
                p["cylinder"]("Pintura_Blava", ex - sa * 0.6 * t, ey + ca * 0.6 * t, g, g + 2.2, 0.05, 0.05, sides=4, top_mat=False)
        p["box"]("Pintura_Blava", x, y, g + 2.15, 3.0, 0.1, 0.1, rot=ang)
        for s in (-0.6, 0.6):
            p["box"]("Joc_Groc", x + ca * s, y + sa * s, g + 0.45, 0.45, 0.22, 0.05, rot=ang)
            p["box"]("Metall_Fosc", x + ca * s, y + sa * s, g + 0.5, 0.03, 0.03, 1.65, rot=ang)

    def _tobogan(self, x, y, ang):
        p = self.p
        g = p["ground"](x, y)
        ca, sa = math.cos(ang), math.sin(ang)
        p["box"]("Joc_Groc", x, y, g, 1.2, 1.2, 1.5, rot=ang)
        p["box"]("Pintura_Blava", x, y, g + 1.5, 1.3, 1.3, 0.1, rot=ang)
        # rampa
        a = (x + ca * 0.6 - sa * 0.35, y + sa * 0.6 + ca * 0.35)
        b = (x + ca * 0.6 + sa * 0.35, y + sa * 0.6 - ca * 0.35)
        a2 = (a[0] + ca * 2.4, a[1] + sa * 2.4)
        b2 = (b[0] + ca * 2.4, b[1] + sa * 2.4)
        p["add_face"]("Pista_Terracota", [(b[0], b[1], g + 1.5), (a[0], a[1], g + 1.5), (a2[0], a2[1], g + 0.15), (b2[0], b2[1], g + 0.15)])
        p["add_face"]("Pista_Terracota", [(a[0], a[1], g + 1.5), (b[0], b[1], g + 1.5), (b2[0], b2[1], g + 0.15), (a2[0], a2[1], g + 0.15)])

    def _molla(self, x, y, ang):
        p = self.p
        g = p["ground"](x, y)
        p["cylinder"]("Metall_Fosc", x, y, g, g + 0.45, 0.12, sides=6, top_mat=False)
        p["blob"]("Joc_Groc", x, y, g + 0.7, 0.45, 0.25, 0.3)

    # ------------------------------------------------------------------
    # Murs, tanques i portes
    # ------------------------------------------------------------------
    def park_wall_runs(self):
        """Trams del mur del Parc Dalmau al carrer de Sant Jaume (src/data/park_wall.json)."""
        data = json.loads(PARK_WALL_JSON.read_text(encoding="utf-8"))
        return [LineString([self.ll2xy(*r["from"]), self.ll2xy(*r["to"])]) for r in data["runs"]]

    def park_wall_zone(self):
        """Franja del mur real: aquí el generador no hi posa ni tanques ni portes provisionals."""
        runs = self.park_wall_runs()
        return LineString([c for r in runs for c in r.coords]).buffer(5.0)

    def park_wall_pavement(self, roads):
        """Vorera entre la calçada i el mur del Parc Dalmau: al carrer real hi arriba."""
        parts = []
        runs = self.park_wall_runs()
        gate = LineString([runs[1].coords[-1], runs[2].coords[0]])  # la porta de vianants també
        for r in [*runs, gate]:
            (x0, y0), (x1, y1) = r.coords
            nx_, ny_ = (y1 - y0) / r.length * 9.0, -(x1 - x0) / r.length * 9.0  # cap al carrer
            parts.append(Polygon([(x0, y0), (x1, y1), (x1 + nx_, y1 + ny_), (x0 + nx_, y0 + ny_)]))
        strip = unary_union(parts).difference(roads)
        # només el que queda entre el mur i la calçada, no els retalls de l'altra banda
        return unary_union([g for g in _polys(strip) if any(g.distance(r) < 0.1 for r in runs)])

    def barriers(self, keep_open=None):
        """Murs i tanques d'OSM. Obre pas on hi ha una porta o un camí que el travessa."""
        p = self.p
        gates = []
        for nid, tags in self.node_tags.items():
            if tags.get("barrier") in ("gate", "lift_gate", "entrance") or tags.get("entrance"):
                gates.append(Point(self.node_xy[nid]))
        gap = unary_union([g.buffer(GAP_HALF) for g in gates]) if gates else Polygon()
        n_wall = n_fence = 0
        real_wall = self.park_wall_zone()
        for wid, (tags, pts) in self.ways.items():
            kind = tags.get("barrier")
            if kind not in ("wall", "fence", "retaining_wall") or len(pts) < 2:
                continue
            if real_wall.contains(LineString(pts)):
                continue  # el mur real del Parc Dalmau (src/world/ParkWall.ts)
            if str(wid) in OWN_MODEL_FENCES:
                continue
            if tags.get("amenity") == "school":
                continue  # mur perimetral d'escola: street_furniture.school_wall_lines el tira enrere de la calçada
            line = LineString(pts)
            cross = line.intersection(self.walk_lines)
            cut = gap
            if not cross.is_empty:
                cut = unary_union([cut, cross.buffer(GAP_HALF)])
            if keep_open is not None and not keep_open.is_empty:
                cut = unary_union([cut, keep_open])
            parts = _lines(line.difference(cut)) if not cut.is_empty else [line]
            try:
                h = float(tags.get("height", "").replace("m", "").strip())
            except ValueError:
                h = WALL_H if kind != "fence" else FENCE_H
            for part in parts:
                if part.length < 0.6:
                    continue
                if kind == "fence":
                    self._fence(part, h)
                    n_fence += 1
                else:
                    p["ribbon"]("Mur_Pedra", part, 0.18, -0.4, height=h + 0.4, step=3.0)
                    self.solids.append(part.buffer(0.45, cap_style=2))
                    n_wall += 1
        self.stats["murs"] = n_wall
        self.stats["tanques"] = n_fence

    def _fence(self, line: LineString, h: float):
        p = self.p
        for d in list(np.arange(0, line.length, 2.5)) + [line.length]:
            q = line.interpolate(d)
            g = p["ground"](q.x, q.y)
            p["cylinder"]("Metall_Fosc", q.x, q.y, g, g + h, 0.045, sides=4, top_mat=False)
        p["ribbon"]("Metall_Fosc", line, 0.03, h - 0.05, height=0.05, step=2.5)
        p["ribbon"]("Metall_Fosc", line, 0.03, h * 0.5, height=0.04, step=2.5)
        # malla: banda semitransparent no n'hi ha a la paleta; dues barres fan prou de tanca low-poly
        self.solids.append(line.buffer(0.35, cap_style=2))

    def gate(self, x, y, ang, width=2.6, pillar_h=2.6, arch=True, leaves=True, mat="Mur_Pedra"):
        """Portalada: dos pilars, llinda i fulles de ferro obertes cap endins."""
        p = self.p
        g = p["ground"](x, y)
        ca, sa = math.cos(ang), math.sin(ang)  # ang = direcció del mur
        for s in (-1, 1):
            px_, py_ = x + ca * (width / 2 + 0.3) * s, y + sa * (width / 2 + 0.3) * s
            p["box"](mat, px_, py_, g - 0.3, 0.6, 0.6, pillar_h + 0.3, rot=ang)
            p["box"](mat, px_, py_, g + pillar_h, 0.75, 0.75, 0.15, rot=ang)
        if arch:
            p["box"]("Metall_Fosc", x, y, g + pillar_h - 0.25, width, 0.08, 0.12, rot=ang)
            p["box"]("Metall_Fosc", x, y, g + pillar_h + 0.15, width * 0.5, 0.06, 0.35, rot=ang)
        if leaves:
            # fulles de ferro obertes 75° cap a un costat del mur
            nx_, ny_ = -sa, ca
            lw = width / 2
            co, so = math.cos(math.radians(75)), math.sin(math.radians(75))
            for s in (-1, 1):
                hx, hy = x + ca * lw * s, y + sa * lw * s  # frontissa
                dx, dy = -s * ca * co + nx_ * so, -s * sa * co + ny_ * so
                for k in range(6):
                    t = (k + 0.5) / 6
                    p["cylinder"]("Metall_Fosc", hx + dx * lw * t, hy + dy * lw * t, g + 0.05, g + 1.9, 0.02, sides=4, top_mat=False)
                rot = math.atan2(dy, dx)
                cx, cy = hx + dx * lw / 2, hy + dy * lw / 2
                p["box"]("Metall_Fosc", cx, cy, g + 1.85, lw, 0.05, 0.08, rot=rot)
                p["box"]("Metall_Fosc", cx, cy, g + 0.1, lw, 0.05, 0.08, rot=rot)

    def steps(self, road_w):
        """Graons a les escales d'OSM (el paviment de sota ja hi és)."""
        p = self.p
        n = 0
        for tags, pts in self.ways.values():
            if tags.get("highway") != "steps" or len(pts) < 2 or tags.get("tunnel"):
                continue
            line = LineString(pts)
            if line.length < 1.0:
                continue
            half = road_w.get("steps", 2.4) / 2
            zs = [p["ground"](*line.interpolate(d).coords[0]) for d in np.linspace(0, line.length, 6)]
            rise = max(zs) - min(zs)
            k = max(2, min(40, int(round(max(rise, 0.6) / 0.17))))
            step_len = line.length / k
            for i in range(k):
                d0 = i * step_len
                q = line.interpolate(d0 + step_len / 2)
                a = line.interpolate(max(d0, 0))
                b = line.interpolate(min(d0 + step_len, line.length))
                ang = math.atan2(b.y - a.y, b.x - a.x)
                z = p["ground"](q.x, q.y)
                p["box"]("Vorada", q.x, q.y, z - 0.35, step_len + 0.02, half * 2, 0.5, rot=ang)
            n += 1
        self.stats["escales"] = n

    # ------------------------------------------------------------------
    # Parc Dalmau i passos soterrats
    # ------------------------------------------------------------------
    def parc_dalmau_entrances(self, park: Polygon):
        """Entrades del Parc Dalmau amb murs i portes.

        * Carrer de Sant Joan: el carrer acaba contra un mur; s'hi puja per unes escales (OSM
          way 1092807230) fins a una porta de ferro (node 11771069269).
        * Portalada (node 11780206299 amb la tanca 1268341093), si no la fa el mur real.
        * La resta de camins que entren al parc: pilars i trams curts de mur a banda i banda.
        """
        if park is None or park.is_empty:
            return Polygon()
        p = self.p
        edge = park.exterior if isinstance(park, Polygon) else max(_polys(park), key=lambda q: q.area).exterior
        opened = []
        # Al carrer de Sant Jaume el mur i les dues entrades són els reals (src/world/ParkWall.ts)
        real_wall = self.park_wall_zone()

        def wall_dir(pt: Point):
            d = edge.project(pt)
            a = edge.interpolate(max(d - 2, 0))
            b = edge.interpolate(min(d + 2, edge.length))
            return math.atan2(b.y - a.y, b.x - a.x)

        def wall_wings(pt: Point, half_gap: float, wing: float, h: float):
            d = edge.project(pt)
            for s in (-1, 1):
                d0 = d + s * half_gap
                d1 = d + s * (half_gap + wing)
                seg = LineString([edge.interpolate(min(max(t, 0), edge.length)).coords[0] for t in np.linspace(d0, d1, 5)])
                if seg.length < 0.5:
                    continue
                p["ribbon"]("Mur_Pedra", seg, 0.25, -0.5, height=h + 0.5, step=2.0)
                p["ribbon"]("Vorada", seg, 0.32, h, height=0.12, step=2.0)
                self.solids.append(seg.buffer(0.5, cap_style=2))

        # 1) Carrer de Sant Joan: mur, escales i porta de ferro
        sj_gate = self.node_xy.get("11771069269")
        if sj_gate:
            gp = Point(sj_gate)
            ang = wall_dir(gp)
            wall_wings(gp, 1.6, 9.0, 2.8)
            self.gate(gp.x, gp.y, ang, width=2.6, pillar_h=2.9, arch=True, leaves=True)
            opened.append(gp.buffer(1.6))
            self.stats["dalmau_porta_sant_joan"] = 1
        # 2) Portalada
        port = self.node_xy.get("11780206299")
        if port and not real_wall.contains(Point(port)):
            pp = Point(port)
            ang = wall_dir(pp)
            wall_wings(pp, 2.0, 4.0, 2.4)
            self.gate(pp.x, pp.y, ang, width=3.4, pillar_h=3.4, arch=True, leaves=True)
            opened.append(pp.buffer(2.0))
            self.stats["dalmau_portalada"] = 1
        # 3) Altres entrades: camins que travessen el límit del parc
        done = unary_union(opened) if opened else Polygon()
        n = 0
        for tags, pts in self.ways.values():
            hw = tags.get("highway")
            if hw not in WALKABLE or len(pts) < 2 or tags.get("tunnel"):
                continue
            x = LineString(pts).intersection(edge)
            for q in ([x] if x.geom_type == "Point" else [g for g in getattr(x, "geoms", []) if g.geom_type == "Point"]):
                if done.buffer(6).contains(q) or real_wall.contains(q):
                    continue
                half = 2.4 if hw in ("footway", "path", "steps", "cycleway") else 3.6
                ang = wall_dir(q)
                wall_wings(q, half, 3.5, 1.4)
                for s in (-1, 1):
                    px_, py_ = q.x + math.cos(ang) * (half + 0.25) * s, q.y + math.sin(ang) * (half + 0.25) * s
                    g = p["ground"](px_, py_)
                    p["box"]("Mur_Pedra", px_, py_, g - 0.3, 0.55, 0.55, 2.1, rot=ang)
                done = unary_union([done, q.buffer(half)])
                n += 1
        self.stats["dalmau_altres_entrades"] = n
        return done

    def underpass_portals(self, rail_crossings):
        """Boques de formigó als passos soterrats sota la via (es creuen a nivell al joc)."""
        p = self.p
        n = 0
        for strip, desc in rail_crossings:
            if "soterrat" not in desc:
                continue
            rect = strip.minimum_rotated_rectangle
            c = list(rect.exterior.coords)[:4]
            e = [(c[(i + 1) % 4][0] - c[i][0], c[(i + 1) % 4][1] - c[i][1]) for i in range(4)]
            # costats curts = boques
            i_short = 0 if math.hypot(*e[0]) < math.hypot(*e[1]) else 1
            for i in (i_short, i_short + 2):
                a, b = c[i], c[(i + 1) % 4]
                mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
                ang = math.atan2(b[1] - a[1], b[0] - a[0])
                w = math.hypot(b[0] - a[0], b[1] - a[1])
                g = p["ground"](mx, my)
                ca, sa = math.cos(ang), math.sin(ang)
                for s in (-1, 1):
                    p["box"]("Formigo", mx + ca * (w / 2 + 0.35) * s, my + sa * (w / 2 + 0.35) * s, g - 0.3, 0.7, 0.9, 3.0, rot=ang)
                p["box"]("Formigo", mx, my, g + 2.55, w + 1.4, 0.9, 0.5, rot=ang)
            n += 1
        self.stats["boques_soterrades"] = n
