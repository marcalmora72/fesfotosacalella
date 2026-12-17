"""
facade_atlas.py — Textures de façana estilitzades per tipologia (low-poly mediterrani).

Genera, sense cap imatge externa ni foto, un joc de textures petites que es repeteixen sobre les
parets dels volums del Catastro / OSM:

  * `<tipus>_<color>.png`     — pisos: 4 crugies (bays) d'amplada × 2 plantes d'alçada (256×256 px)
  * `<tipus>_<color>_pb.png`  — planta baixa: 4 crugies × 1 planta (256×128 px): portes, botigues…
  * `<tipus>_nit.png` / `<tipus>_pb_nit.png` — màscara emissiva: finestres i aparadors encesos de nit

Tipologies (assignades segons l'any de construcció, l'ús i les plantes del Catastro):

  antic       ≤ 1900 o ús agrari  Casa de cós del nucli antic / masia: arrebossat o pedra, finestres
                                   petites amb porticons de fusta, porta adovellada a la planta baixa.
  modernista  1901 – 1915          Balconeres altes amb baranes de forja, guardapols decorats, esgrafiat.
  noucentista 1916 – 1939          Façana sòbria i simètrica: pilastres, cornisa, finestres emmarcades.
  postguerra  1940 – 1959 i blocs baixos 1960 – 1985: persianes enrotllables, balcons senzills,
                                   botigues amb persiana metàl·lica.
  turistic    1960 – 1985 amb ≥ 4 plantes, hotels: balcons corredors blancs, vidres corredissos,
                                   tendals a ratlles a la planta baixa.
  contemporani ≥ 1986               Finestres grans amb alumini gris, baranes de vidre, sòcol de pedra.
  industrial  ús industrial         Maó o arrebossat, finestrals de quadrícula, portalons.

Colors: només els de docs/guia_estil_blender_claude.md (secció 2.2) i les seves variants
(crema #EFE5D1, ocre #E8D2AC, rosa #ECD6C6, blanc #F4F1EA, pedra #C9A472, maó #A8583E).

Les façanes exactes dels edificis emblemàtics NO s'inventen aquí: aquests volums només donen
caràcter genèric a la trama urbana. Vegeu docs/facanes.md.
"""

from __future__ import annotations

import math
import random
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image

FLOOR_H = 3.1  # ha de coincidir amb build_calella_level.FLOOR_H

# ---------------------------------------------------------------------------
# Paleta (sRGB 0..1)
# ---------------------------------------------------------------------------


def hx(h: str) -> np.ndarray:
    h = h.lstrip("#")
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], dtype=np.float32)


WALLS = {  # colors de paret (guia d'estil 2.2)
    "Crema": hx("#EFE5D1"),
    "Ocre": hx("#E8D2AC"),
    "Rosa": hx("#ECD6C6"),
    "Blanc": hx("#F4F1EA"),
    "Pedra": hx("#D9BD8F"),  # pedra/arrebossat del nucli antic (entre #C9A472 i la crema)
    "Mao": hx("#A8583E"),
}
C = {
    "vidre": hx("#3A4350"),
    "vidre_reflex": hx("#6F8296"),
    "fusta": hx("#6B4A30"),
    "fusta_clara": hx("#8A6542"),
    "persiana_verda": hx("#5E7F5A"),
    "persiana_verda_fosca": hx("#4B6A48"),
    "forja": hx("#2F3440"),
    "alumini": hx("#9AA0A6"),
    "alumini_fosc": hx("#6E747B"),
    "blanc": hx("#F4F1EA"),
    "pedra_clara": hx("#E3D5BC"),
    "pedra_fosca": hx("#B99C74"),
    "teula": hx("#B85A3A"),
    "blau_mar": hx("#2E6F8E"),
    "persiana_pvc": hx("#D8D2C4"),
    "llum": hx("#FDBA74"),
}

# ---------------------------------------------------------------------------
# Tipologies
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class Typology:
    key: str
    bay_w: float          # amplada d'una crugia (m); la textura en té 4
    colors: tuple[str, ...]


TYPOLOGIES: dict[str, Typology] = {
    "antic": Typology("antic", 3.4, ("Pedra", "Ocre")),
    "modernista": Typology("modernista", 3.6, ("Rosa", "Ocre")),
    "noucentista": Typology("noucentista", 3.8, ("Crema", "Rosa")),
    "postguerra": Typology("postguerra", 3.6, ("Crema", "Ocre")),
    "turistic": Typology("turistic", 4.2, ("Blanc",)),
    "contemporani": Typology("contemporani", 4.0, ("Blanc", "Crema")),
    "industrial": Typology("industrial", 4.5, ("Mao", "Crema")),
    # Equipaments: s'assignen pels recintes d'OSM (amenity=hospital / school), no per l'any
    "hospital": Typology("hospital", 4.2, ("Blanc",)),
    "escola": Typology("escola", 4.4, ("Crema", "Ocre")),
}

UP_W, UP_H = 512, 512   # pisos: 4 crugies × 2 plantes (~32 px/m: abans 16 px/m es veia pixelat de prop)
PB_W, PB_H = 512, 256   # planta baixa: 4 crugies × 1 planta


def material_name(typ: str, color: str, ground_floor: bool) -> str:
    """Nom del material Blender/glTF (sense el prefix `Calella_`). Comença per `Facana_` perquè el
    joc el registri com a façana amb finestres que s'encenen de nit (CalellaLoader)."""
    return f"Facana_{typ}_{color}" + ("_PB" if ground_floor else "")


def classify(tags: dict, levels: int, rnd: random.Random) -> str:
    """Tipologia d'un volum segons les dades del Catastro (any, ús, plantes) o, si no n'hi ha, d'OSM."""
    text = (tags.get("name", "") + tags.get("tourism", "") + tags.get("building", "")).lower()
    use = tags.get("catastro:use", "")
    year = int(tags.get("catastro:year", 0) or 0)
    equip = tags.get("ffc:equipament", "")
    if equip in ("hospital", "escola"):
        return equip
    if use == "industrial" or tags.get("building") in ("industrial", "warehouse", "factory"):
        return "industrial"
    if "hotel" in text or tags.get("tourism") in ("hotel", "apartment"):
        return "turistic"
    if use == "agriculture":
        return "antic"  # masies i coberts agraris del terme
    if year:
        if year <= 1900:  # el Catastro dona 1900 a les cases antigues sense data coneguda
            return "antic"
        if year <= 1915:
            return "modernista"
        if year <= 1939:
            return "noucentista"
        if year <= 1959:
            return "postguerra"
        if year <= 1985:
            return "turistic" if levels >= 4 else "postguerra"
        return "contemporani"
    # Sense any (OSM o procedural fora del municipi)
    if levels >= 6:
        return "turistic"
    return rnd.choice(("postguerra", "contemporani", "contemporani") if levels <= 3 else ("postguerra", "turistic"))


def all_material_names() -> list[tuple[str, str, str, bool]]:
    """(nom_material, tipologia, color, és_planta_baixa)"""
    out = []
    for t in TYPOLOGIES.values():
        for c in t.colors:
            for pb in (False, True):
                out.append((material_name(t.key, c, pb), t.key, c, pb))
    return out


def _smooth_up(small: np.ndarray, w: int, h: int) -> np.ndarray:
    """Amplia un camp de soroll amb interpolació bilineal (repetible: la vora connecta amb l'altra)."""
    tiled = np.tile(small, (2, 2)).astype(np.float32)
    big = Image.fromarray(tiled, mode="F").resize((w * 2, h * 2), Image.Resampling.BILINEAR)
    arr = np.asarray(big, dtype=np.float32)
    oy, ox = h // 2, w // 2
    return arr[oy:oy + h, ox:ox + w, None]


# ---------------------------------------------------------------------------
# Llenç en metres (x cap a la dreta, y cap amunt des de la base del tile)
# ---------------------------------------------------------------------------


class Canvas:
    def __init__(self, w_px: int, h_px: int, w_m: float, h_m: float, wall: np.ndarray, seed: str):
        self.w, self.h = w_px, h_px
        self.sx, self.sy = w_px / w_m, h_px / h_m
        self.img = np.empty((h_px, w_px, 3), dtype=np.float32)
        self.img[:] = wall
        self.glow = np.zeros((h_px, w_px, 3), dtype=np.float32)
        self.wall = wall
        self.rnd = random.Random(seed)

    def _px(self, x0, y0, x1, y1):
        c0 = int(round(min(x0, x1) * self.sx))
        c1 = int(round(max(x0, x1) * self.sx))
        r0 = self.h - int(round(max(y0, y1) * self.sy))
        r1 = self.h - int(round(min(y0, y1) * self.sy))
        return max(r0, 0), min(r1, self.h), max(c0, 0), min(c1, self.w)

    def rect(self, x0, y0, x1, y1, col):
        r0, r1, c0, c1 = self._px(x0, y0, x1, y1)
        if r1 > r0 and c1 > c0:
            self.img[r0:r1, c0:c1] = col

    def shade(self, x0, y0, x1, y1, k):
        """Enfosqueix (k < 1) o aclareix (k > 1) una zona: ombres sota balcons, relleus."""
        r0, r1, c0, c1 = self._px(x0, y0, x1, y1)
        if r1 > r0 and c1 > c0:
            self.img[r0:r1, c0:c1] = np.clip(self.img[r0:r1, c0:c1] * k, 0, 1)

    def hlines(self, x0, y0, x1, y1, step_m, col, thick_px=1):
        r0, r1, c0, c1 = self._px(x0, y0, x1, y1)
        step = max(2, int(round(step_m * self.sy)))
        for r in range(r0 + step // 2, r1, step):
            self.img[r:r + thick_px, c0:c1] = col

    def vlines(self, x0, y0, x1, y1, step_m, col, thick_px=1):
        r0, r1, c0, c1 = self._px(x0, y0, x1, y1)
        step = max(2, int(round(step_m * self.sx)))
        for c in range(c0 + step // 2, c1, step):
            self.img[r0:r1, c:c + thick_px] = col

    def arch(self, x0, y_spring, x1, rise, col):
        """Arc rebaixat (segment) sobre una obertura: es pinta per columnes de píxels."""
        c0, c1 = int(round(x0 * self.sx)), int(round(x1 * self.sx))
        for c in range(max(c0, 0), min(c1, self.w)):
            t = (c + 0.5 - c0) / max(c1 - c0, 1) * 2 - 1
            ytop = y_spring + rise * math.sqrt(max(0.0, 1 - t * t))
            ra = self.h - int(round(ytop * self.sy))
            rb = self.h - int(round(y_spring * self.sy))
            self.img[max(ra, 0):max(rb, 0), c] = col

    def window(self, x0, y0, x1, y1, lit: float, frame=None, frame_w=0.12, mullion=True, warm=1.0):
        """Vidre amb reflex de cel, marc opcional i màscara emissiva si `lit` > 0."""
        if frame is not None:
            self.rect(x0 - frame_w, y0 - frame_w, x1 + frame_w, y1 + frame_w, frame)
        self.rect(x0, y0, x1, y1, C["vidre"])
        # reflex diagonal suau del cel a la part alta del vidre
        self.rect(x0, y1 - (y1 - y0) * 0.28, x1, y1, (C["vidre"] * 0.55 + C["vidre_reflex"] * 0.45))
        if mullion:
            mx = (x0 + x1) / 2
            self.rect(mx - 0.035, y0, mx + 0.035, y1, frame if frame is not None else C["blanc"] * 0.9)
        if lit > 0:
            r0, r1, c0, c1 = self._px(x0, y0, x1, y1)
            warm_col = C["llum"] * np.array([1.0, 0.92 + 0.08 * warm, 0.85 + 0.15 * warm], dtype=np.float32)
            self.glow[r0:r1, c0:c1] = warm_col * lit
            if mullion:
                mr0, mr1, mc0, mc1 = self._px(mx - 0.035, y0, mx + 0.035, y1)
                self.glow[mr0:mr1, mc0:mc1] = 0

    def lit(self, p_on=0.45) -> float:
        """Probabilitat que una finestra estigui encesa i intensitat (varia per casa)."""
        return self.rnd.choice((1.0, 0.8, 0.6)) if self.rnd.random() < p_on else 0.0

    def noise(self, amount=0.025, blotch=0.0):
        rng = np.random.default_rng(self.rnd.randrange(1 << 30))
        # gra fi a 1/4 de resolució ampliat de manera suau (sense «píxels de lego» de prop)
        n = _smooth_up(rng.normal(0, amount, (self.h // 4, self.w // 4)), self.w, self.h)
        if blotch:
            # taques grans i suaus (arrebossat envellit / pedra)
            n = n + _smooth_up(rng.normal(0, blotch, (max(self.h // 16, 2), max(self.w // 16, 2))), self.w, self.h)
        wall_mask = np.all(np.abs(self.img - self.wall) < 1e-4, axis=2, keepdims=True)
        self.img = np.where(wall_mask, np.clip(self.img * (1 + n), 0, 1), self.img)

    def stones(self, y0, y1, course=0.32, col_k=0.93):
        """Filades de pedra del sòcol (ratlles horitzontals i junts verticals desplaçats)."""
        y = y0
        row = 0
        while y < y1:
            self.shade(0, y, self.w / self.sx, y + 0.03, col_k)
            off = 0.0 if row % 2 == 0 else 0.35
            x = off
            while x < self.w / self.sx:
                self.shade(x, y, x + 0.03, min(y + course, y1), col_k)
                x += 0.7
            y += course
            row += 1


# ---------------------------------------------------------------------------
# Dibuix de cada tipologia
# ---------------------------------------------------------------------------
F = FLOOR_H


def shutters(cv: Canvas, x0, y0, x1, y1, col, louvre=True):
    """Porticons de llibret oberts a banda i banda de la finestra."""
    w = (x1 - x0) * 0.48
    for a, b in ((x0 - w - 0.04, x0 - 0.04), (x1 + 0.04, x1 + w + 0.04)):
        cv.rect(a, y0, b, y1, col)
        if louvre:
            cv.hlines(a, y0, b, y1, 0.12, col * 0.82)


def iron_balcony(cv: Canvas, x0, x1, y_floor, depth_shadow=True, h=1.0):
    cv.rect(x0, y_floor - 0.14, x1, y_floor + 0.02, C["pedra_clara"])  # llosa
    if depth_shadow:
        cv.shade(x0 + 0.1, y_floor - 0.34, x1 - 0.1, y_floor - 0.14, 0.86)
    cv.rect(x0, y_floor + h - 0.05, x1, y_floor + h, C["forja"])        # passamà
    cv.vlines(x0, y_floor + 0.02, x1, y_floor + h, 0.13, C["forja"])     # barrots


def draw_antic(cv: Canvas, bw: float, upper: bool):
    if upper:
        cv.noise(0.03, 0.05)
        for fl in range(2):
            yb = fl * F
            for b in range(4):
                cx = b * bw + bw / 2
                if (b + fl) % 3 == 1:
                    # balconera amb balcó petit de forja
                    x0, x1 = cx - 0.45, cx + 0.45
                    cv.rect(x0 - 0.12, yb + 0.05, x1 + 0.12, yb + 2.35, C["pedra_clara"])
                    cv.rect(x0, yb + 0.05, x1, yb + 2.2, C["fusta"])
                    cv.window(x0 + 0.12, yb + 1.1, x1 - 0.12, yb + 2.05, cv.lit(0.35))
                    shutters(cv, x0, yb + 0.05, x1, yb + 2.2, C["persiana_verda"])
                    iron_balcony(cv, x0 - 0.3, x1 + 0.3, yb + 0.05)
                else:
                    x0, x1 = cx - 0.4, cx + 0.4
                    cv.window(x0, yb + 1.0, x1, yb + 2.1, cv.lit(0.4), frame=C["pedra_clara"], frame_w=0.14)
                    shutters(cv, x0 - 0.14, yb + 0.86, x1 + 0.14, yb + 2.24, C["fusta_clara"])
                    cv.rect(x0 - 0.22, yb + 0.82, x1 + 0.22, yb + 0.92, C["pedra_clara"])  # ampit
    else:
        cv.noise(0.03, 0.05)
        cv.rect(0, 0, 4 * bw, 0.55, C["pedra_fosca"])  # sòcol
        cv.stones(0, 0.55, 0.27, 0.9)
        for m in range(2):
            ox = m * 2 * bw
            # porta adovellada
            dx = ox + bw * 0.55
            cv.rect(dx - 0.95, 0, dx + 0.95, 2.25, C["pedra_clara"])
            cv.arch(dx - 0.95, 2.25, dx + 0.95, 0.55, C["pedra_clara"])
            cv.rect(dx - 0.7, 0, dx + 0.7, 2.25, C["fusta"])
            cv.arch(dx - 0.7, 2.25, dx + 0.7, 0.4, C["fusta"])
            cv.vlines(dx - 0.7, 0, dx + 0.7, 2.25, 0.23, C["fusta"] * 0.8)
            # dovelles
            for k in range(-3, 4):
                ang = math.pi / 2 + k * 0.38
                px_ = dx + math.cos(ang) * 0.83
                py_ = 2.25 + math.sin(ang) * 0.48
                cv.shade(px_ - 0.02, py_ - 0.12, px_ + 0.02, py_ + 0.12, 0.85)
            # finestra petita amb reixa
            wx = ox + bw * 1.45
            cv.window(wx - 0.35, 1.2, wx + 0.35, 2.0, cv.lit(0.5), frame=C["pedra_clara"], frame_w=0.12, mullion=False)
            cv.vlines(wx - 0.35, 1.2, wx + 0.35, 2.0, 0.14, C["forja"])
            if m == 1:  # testos de geranis a l'ampit
                for k in (-0.22, 0.05, 0.3):
                    cv.rect(wx + k - 0.07, 1.06, wx + k + 0.07, 1.2, C["teula"])
                    cv.rect(wx + k - 0.09, 1.2, wx + k + 0.09, 1.32, hx("#4A7C44"))


def draw_modernista(cv: Canvas, bw: float, upper: bool):
    cv.noise(0.02, 0.02)
    if upper:
        for fl in range(2):
            yb = fl * F
            # faixa d'esgrafiat entre plantes
            cv.rect(0, yb + 2.72, 4 * bw, yb + 3.02, cv.wall * 0.93)
            for k in range(int(4 * bw / 0.3)):
                x = k * 0.3 + 0.15
                cv.rect(x - 0.05, yb + 2.82, x + 0.05, yb + 2.92, cv.wall * 1.04 if k % 2 else C["pedra_fosca"])
            for b in range(4):
                cx = b * bw + bw / 2
                x0, x1 = cx - 0.52, cx + 0.52
                # guardapols corbat i trencaaigües decorat
                cv.arch(x0 - 0.2, yb + 2.38, x1 + 0.2, 0.28, C["pedra_clara"])
                cv.rect(cx - 0.1, yb + 2.5, cx + 0.1, yb + 2.7, C["teula"] * 1.1)  # trencadís
                cv.rect(x0 - 0.12, yb + 0.05, x1 + 0.12, yb + 2.38, C["pedra_clara"])
                cv.window(x0, yb + 0.05, x1, yb + 2.3, cv.lit(0.45), frame=None)
                # porticons verds: un mig tancat a cada casa
                if (b + fl) % 2 == 0:
                    cv.rect(x0, yb + 0.05, cx, yb + 2.3, C["persiana_verda"])
                    cv.hlines(x0, yb + 0.05, cx, yb + 2.3, 0.1, C["persiana_verda_fosca"])
                iron_balcony(cv, x0 - 0.35, x1 + 0.35, yb + 0.05)
                # volutes de forja (punts) al passamà
                for k in range(3):
                    vx = x0 - 0.2 + k * (x1 - x0 + 0.4) / 2
                    cv.rect(vx - 0.06, yb + 0.6, vx + 0.06, yb + 0.85, C["forja"])
    else:
        cv.rect(0, 0, 4 * bw, 0.45, C["pedra_clara"])
        for m in range(4):
            cx = m * bw + bw / 2
            x0, x1 = cx - 0.75, cx + 0.75
            cv.rect(x0 - 0.15, 0, x1 + 0.15, 2.6, C["pedra_clara"])
            cv.arch(x0 - 0.15, 2.6, x1 + 0.15, 0.3, C["pedra_clara"])
            if m % 2 == 0:  # aparador de fusta
                cv.rect(x0, 0, x1, 2.6, C["fusta"])
                cv.window(x0 + 0.12, 0.6, x1 - 0.12, 2.45, cv.lit(0.7), frame=None)
                cv.arch(x0, 2.6, x1, 0.22, C["vidre"] * 1.2)
            else:  # porta d'escala amb fanal (vidre) a dalt
                cv.rect(x0 + 0.1, 0, x1 - 0.1, 2.2, C["fusta"])
                cv.vlines(x0 + 0.1, 0.1, x1 - 0.1, 2.1, 0.35, C["fusta"] * 0.8)
                cv.window(x0 + 0.1, 2.25, x1 - 0.1, 2.6, cv.lit(0.5), mullion=False)


def draw_noucentista(cv: Canvas, bw: float, upper: bool):
    cv.noise(0.015, 0.01)
    if upper:
        for b in range(5):  # pilastres
            x = b * bw
            cv.shade(x - 0.22, 0, x + 0.22, 2 * F, 0.95)
        for fl in range(2):
            yb = fl * F
            cv.rect(0, yb + 2.85, 4 * bw, yb + 3.0, C["pedra_clara"])     # cornisa d'imposta
            cv.shade(0, yb + 2.75, 4 * bw, yb + 2.85, 0.9)
            for b in range(4):
                cx = b * bw + bw / 2
                if fl == 0:
                    x0, x1 = cx - 0.5, cx + 0.5
                    cv.rect(x0 - 0.16, yb + 0.05, x1 + 0.16, yb + 2.45, C["pedra_clara"])
                    cv.rect(x0 - 0.3, yb + 2.45, x1 + 0.3, yb + 2.6, C["pedra_clara"])  # frontó recte
                    cv.window(x0, yb + 0.05, x1, yb + 2.3, cv.lit(0.45))
                    # persiana de llibret enrotllada a mitja alçada
                    cv.rect(x0, yb + 1.6, x1, yb + 2.3, C["persiana_verda"])
                    cv.hlines(x0, yb + 1.6, x1, yb + 2.3, 0.08, C["persiana_verda_fosca"])
                    iron_balcony(cv, x0 - 0.25, x1 + 0.25, yb + 0.05, h=0.95)
                else:
                    x0, x1 = cx - 0.45, cx + 0.45
                    cv.window(x0, yb + 0.95, x1, yb + 2.3, cv.lit(0.4), frame=C["pedra_clara"], frame_w=0.15)
                    cv.rect(x0 - 0.25, yb + 0.8, x1 + 0.25, yb + 0.95, C["pedra_clara"])
                    cv.rect(x0, yb + 1.8, x1, yb + 2.3, C["persiana_verda"])
                    cv.hlines(x0, yb + 1.8, x1, yb + 2.3, 0.08, C["persiana_verda_fosca"])
    else:
        # sòcol encoixinat (carreus horitzontals)
        cv.hlines(0, 0, 4 * bw, 3.0, 0.45, cv.wall * 0.88, thick_px=2)
        for m in range(4):
            cx = m * bw + bw / 2
            x0, x1 = cx - 0.65, cx + 0.65
            cv.rect(x0 - 0.12, 0, x1 + 0.12, 2.5, cv.wall * 0.95)
            cv.arch(x0 - 0.12, 2.5, x1 + 0.12, 0.45, cv.wall * 0.95)
            if m == 1:
                cv.rect(x0, 0, x1, 2.5, C["fusta"])
                cv.arch(x0, 2.5, x1, 0.38, C["vidre"])
                cv.vlines(x0, 0.1, x1, 2.4, 0.32, C["fusta"] * 0.8)
            else:
                cv.window(x0, 0.7, x1, 2.5, cv.lit(0.6), mullion=True, frame=None)
                cv.arch(x0, 2.5, x1, 0.38, C["vidre"])
                cv.vlines(x0, 0.7, x1, 2.5, 0.16, C["forja"])  # reixa
                cv.rect(x0, 0.0, x1, 0.7, cv.wall * 0.9)


def draw_postguerra(cv: Canvas, bw: float, upper: bool):
    cv.noise(0.02, 0.015)
    if upper:
        for fl in range(2):
            yb = fl * F
            for b in range(4):
                cx = b * bw + bw / 2
                balc = b in (1, 2)
                if balc:
                    x0, x1 = cx - 0.5, cx + 0.5
                    cv.window(x0, yb + 0.05, x1, yb + 2.2, cv.lit(0.45), frame=C["blanc"], frame_w=0.06)
                    down = 0.35 + 0.5 * ((b * 3 + fl) % 3) / 2
                    cv.rect(x0, yb + 2.2 - down * 2.15, x1, yb + 2.2, C["persiana_pvc"])  # persiana enrotllable
                    cv.hlines(x0, yb + 2.2 - down * 2.15, x1, yb + 2.2, 0.06, C["persiana_pvc"] * 0.85)
                    cv.rect(x0 - 0.06, yb + 2.2, x1 + 0.06, yb + 2.42, C["persiana_pvc"] * 0.92)  # caixa
                    cv.rect(x0 - 0.45, yb - 0.12, x1 + 0.45, yb + 0.05, cv.wall * 0.9)
                    cv.shade(x0 - 0.35, yb - 0.32, x1 + 0.35, yb - 0.12, 0.86)
                    cv.rect(x0 - 0.45, yb + 0.95, x1 + 0.45, yb + 1.0, C["forja"])
                    cv.vlines(x0 - 0.45, yb + 0.05, x1 + 0.45, yb + 0.95, 0.24, C["forja"])
                else:
                    x0, x1 = cx - 0.55, cx + 0.55
                    cv.window(x0, yb + 0.95, x1, yb + 2.2, cv.lit(0.4), frame=C["blanc"], frame_w=0.06)
                    cv.rect(x0, yb + 1.55, x1, yb + 2.2, C["persiana_pvc"])
                    cv.hlines(x0, yb + 1.55, x1, yb + 2.2, 0.06, C["persiana_pvc"] * 0.85)
                    cv.rect(x0 - 0.1, yb + 0.85, x1 + 0.1, yb + 0.95, C["pedra_clara"])
    else:
        cv.rect(0, 0, 4 * bw, 0.4, C["pedra_fosca"])
        # botiga amb persiana metàl·lica mig pujada
        x0, x1 = 0.35, 2 * bw - 0.35
        cv.window(x0, 0.0, x1, 2.6, cv.lit(0.8), frame=C["alumini_fosc"], frame_w=0.08)
        cv.rect(x0, 1.7, x1, 2.6, C["alumini"])
        cv.hlines(x0, 1.7, x1, 2.6, 0.07, C["alumini_fosc"])
        cv.rect(x0 - 0.1, 2.68, x1 + 0.1, 3.0, C["blau_mar"])  # rètol
        cv.rect(x0 + 0.5, 2.78, x1 - 0.5, 2.9, C["blanc"] * 0.95)
        # porta d'escala
        dx = 2 * bw + bw * 0.6
        cv.rect(dx - 0.6, 0, dx + 0.6, 2.4, C["alumini_fosc"])
        cv.window(dx - 0.5, 0.15, dx + 0.5, 2.3, cv.lit(0.35), mullion=True)
        # botiga tancada amb persiana baixada
        sx0, sx1 = 3 * bw + 0.2, 4 * bw - 0.3
        cv.rect(sx0, 0, sx1, 2.6, C["alumini"])
        cv.hlines(sx0, 0, sx1, 2.6, 0.07, C["alumini_fosc"])


def draw_turistic(cv: Canvas, bw: float, upper: bool):
    cv.noise(0.012)
    if upper:
        for fl in range(2):
            yb = fl * F
            cv.rect(0, yb + 0.05, 4 * bw, yb + 2.45, cv.wall * 0.9)  # fons de terrassa (ombra)
            for b in range(4):
                bx0 = b * bw
                # separador de terrassa (blau mar com els hotels dels 60)
                cv.rect(bx0, yb + 0.05, bx0 + 0.18, yb + 2.45, C["blau_mar"] if b % 2 == 0 else cv.wall)
                cv.window(bx0 + 0.45, yb + 0.15, bx0 + bw - 0.4, yb + 2.3, cv.lit(0.5), frame=C["alumini"], frame_w=0.05)
                if (b + fl) % 3 == 0:  # cortina/tendal de tela a la terrassa
                    cv.rect(bx0 + 0.45, yb + 1.5, bx0 + bw - 0.4, yb + 2.3, C["teula"] * 1.15)
                    cv.vlines(bx0 + 0.45, yb + 1.5, bx0 + bw - 0.4, yb + 2.3, 0.3, C["blanc"] * 0.95, thick_px=2)
            # llosa corredissa contínua i barana blanca
            cv.shade(0, yb + 2.45, 4 * bw, yb + 2.7, 0.82)
            cv.rect(0, yb - 0.18, 4 * bw, yb + 0.05, cv.wall)
            cv.rect(0, yb + 0.05, 4 * bw, yb + 0.95, C["blanc"] * 0.97)                # ampit massís
            cv.shade(0, yb + 0.05, 4 * bw, yb + 0.12, 0.88)
            cv.rect(0, yb + 2.7, 4 * bw, yb + 2.95, cv.wall)
    else:
        cv.rect(0, 0, 4 * bw, 3.1, cv.wall)
        for m in range(2):
            ox = m * 2 * bw
            cv.window(ox + 0.3, 0.0, ox + 2 * bw - 0.3, 2.4, cv.lit(0.85), frame=C["alumini_fosc"], frame_w=0.07)
            # tendal a ratlles
            stripe = C["teula"] if m == 0 else C["blau_mar"]
            for k in range(int((2 * bw - 0.2) / 0.32)):
                x = ox + 0.1 + k * 0.32
                cv.rect(x, 2.45, x + 0.32, 3.0, stripe if k % 2 == 0 else C["blanc"])
            cv.shade(ox + 0.1, 2.25, ox + 2 * bw - 0.1, 2.45, 0.75)  # ombra del tendal


def draw_contemporani(cv: Canvas, bw: float, upper: bool):
    cv.noise(0.01)
    if upper:
        for fl in range(2):
            yb = fl * F
            for b in range(4):
                bx0 = b * bw
                if b % 2 == 0:  # balconera amb barana de vidre
                    x0, x1 = bx0 + 0.6, bx0 + bw - 0.6
                    cv.window(x0, yb + 0.05, x1, yb + 2.4, cv.lit(0.5), frame=C["alumini_fosc"], frame_w=0.07)
                    cv.rect(x0 - 0.5, yb - 0.15, x1 + 0.5, yb + 0.05, C["alumini"])
                    cv.shade(x0 - 0.4, yb - 0.4, x1 + 0.4, yb - 0.15, 0.88)
                    # vidre de la barana: aclareix el que hi ha darrere
                    r0, r1, c0, c1 = cv._px(x0 - 0.5, yb + 0.05, x1 + 0.5, yb + 1.05)
                    cv.img[r0:r1, c0:c1] = cv.img[r0:r1, c0:c1] * 0.6 + hx("#B9D3DC") * 0.4
                    cv.rect(x0 - 0.5, yb + 1.0, x1 + 0.5, yb + 1.06, C["alumini_fosc"])
                else:  # finestra apaïsada
                    x0, x1 = bx0 + 0.4, bx0 + bw - 0.4
                    cv.window(x0, yb + 1.0, x1, yb + 2.3, cv.lit(0.45), frame=C["alumini_fosc"], frame_w=0.07)
            cv.shade(0, yb + 2.85, 4 * bw, yb + 2.95, 0.93)  # junta de forjat
    else:
        cv.rect(0, 0, 4 * bw, 1.0, hx("#CFC6B6"))  # sòcol de pedra artificial
        cv.vlines(0, 0, 4 * bw, 1.0, 0.6, hx("#BDB3A2"))
        # vestíbul de vidre
        cv.window(0.5, 0, 2 * bw - 0.5, 2.6, cv.lit(0.7), frame=C["alumini_fosc"], frame_w=0.08)
        # porta de garatge
        gx0, gx1 = 2 * bw + 0.5, 4 * bw - 0.6
        cv.rect(gx0 - 0.1, 0, gx1 + 0.1, 2.5, C["alumini_fosc"])
        cv.rect(gx0, 0, gx1, 2.4, hx("#A9A9A2"))
        cv.hlines(gx0, 0, gx1, 2.4, 0.3, hx("#8E8E87"), thick_px=2)


def draw_industrial(cv: Canvas, bw: float, upper: bool):
    cv.noise(0.03, 0.03)
    brick = cv.wall[0] < 0.8
    if brick:
        cv.hlines(0, 0, 4 * bw, (2 if upper else 1) * F, 0.18, cv.wall * 0.88)
    if upper:
        for b in range(5):
            x = b * bw
            cv.rect(x - 0.3, 0, x + 0.3, 2 * F, cv.wall * (0.9 if brick else 0.95))  # pilastres
        for fl in range(2):
            yb = fl * F
            for b in range(4):
                cx = b * bw + bw / 2
                x0, x1 = cx - 1.2, cx + 1.2
                cv.window(x0, yb + 0.7, x1, yb + 2.6, cv.lit(0.25), frame=C["pedra_clara"], frame_w=0.15, mullion=False)
                cv.arch(x0 - 0.15, yb + 2.6, x1 + 0.15, 0.3, C["pedra_clara"])
                cv.arch(x0, yb + 2.6, x1, 0.22, C["vidre"])
                cv.vlines(x0, yb + 0.7, x1, yb + 2.6, 0.4, hx("#3F4A3C"))   # fusteria de quadrícula
                cv.hlines(x0, yb + 0.7, x1, yb + 2.6, 0.48, hx("#3F4A3C"))
    else:
        cv.rect(0, 0, 4 * bw, 0.6, C["pedra_fosca"])
        for m in range(2):
            cx = m * 2 * bw + bw
            cv.rect(cx - 1.7, 0, cx + 1.7, 2.9, C["pedra_clara"])
            cv.rect(cx - 1.5, 0, cx + 1.5, 2.75, hx("#4E6B50"))   # portaló de ferro verd
            cv.vlines(cx - 1.5, 0, cx + 1.5, 2.75, 0.25, hx("#3F5A42"))
            cv.rect(cx - 0.02, 0, cx + 0.02, 2.75, hx("#2F3F31"))


def draw_hospital(cv: Canvas, bw: float, upper: bool):
    """Hospital: arrebossat blanc, finestres apaïsades seguides amb lames, faixes verd clar entre
    plantes i, a peu de carrer, vestíbul de vidre amb marquesina i el rètol blau de la H."""
    verd = hx("#8DBFA8")
    cv.noise(0.008)
    if upper:
        for fl in range(2):
            yb = fl * F
            cv.rect(0, yb + 0.05, 4 * bw, yb + 0.45, verd)                       # faixa de forjat
            cv.shade(0, yb + 0.45, 4 * bw, yb + 0.55, 0.92)
            for b in range(4):
                x0, x1 = b * bw + 0.35, (b + 1) * bw - 0.35
                cv.window(x0, yb + 0.95, x1, yb + 2.45, cv.lit(0.6), frame=C["alumini"], frame_w=0.08)
                cv.hlines(x0, yb + 1.9, x1, yb + 2.45, 0.11, C["alumini"])       # lames parasol
                cv.vlines(x0, yb + 0.95, x1, yb + 1.9, (x1 - x0) / 3, C["alumini"], thick_px=2)
    else:
        cv.rect(0, 0, 4 * bw, 0.5, hx("#C9CFCB"))                                 # sòcol
        # vestíbul de vidre de dues crugies
        cv.window(0.4, 0, 2 * bw - 0.4, 2.55, cv.lit(0.9), frame=C["alumini_fosc"], frame_w=0.08)
        cv.vlines(0.4, 0, 2 * bw - 0.4, 2.55, 1.2, C["alumini_fosc"], thick_px=2)
        cv.rect(0.1, 2.6, 2 * bw - 0.1, 2.85, verd)                               # marquesina
        cv.shade(0.2, 2.35, 2 * bw - 0.2, 2.6, 0.85)
        # rètol de la H (blau dels hospitals) i finestres de consultes
        hx0 = 2 * bw + 0.5
        cv.rect(hx0, 1.2, hx0 + 0.9, 2.1, hx("#1F5FA8"))
        cv.rect(hx0 + 0.2, 1.35, hx0 + 0.32, 1.95, C["blanc"])
        cv.rect(hx0 + 0.58, 1.35, hx0 + 0.7, 1.95, C["blanc"])
        cv.rect(hx0 + 0.2, 1.6, hx0 + 0.7, 1.72, C["blanc"])
        for b in (2, 3):
            x0, x1 = b * bw + (1.7 if b == 2 else 0.4), (b + 1) * bw - 0.4
            cv.window(x0, 0.9, x1, 2.4, cv.lit(0.5), frame=C["alumini"], frame_w=0.08)


def draw_escola(cv: Canvas, bw: float, upper: bool):
    """Escola pública: finestrals grans de les aules amb fusteria blava i persiana enrotllable,
    sòcol de color i portes de pati; sense balcons ni rètols de botiga."""
    blau = hx("#3E78A8")
    cv.noise(0.015, 0.01)
    if upper:
        for fl in range(2):
            yb = fl * F
            for b in range(4):
                x0, x1 = b * bw + 0.45, (b + 1) * bw - 0.45
                cv.window(x0, yb + 0.85, x1, yb + 2.55, cv.lit(0.35), frame=blau, frame_w=0.07)
                cv.rect(x0, yb + 2.25, x1, yb + 2.55, C["persiana_pvc"])          # persiana mig pujada
                cv.hlines(x0, yb + 2.25, x1, yb + 2.55, 0.08, C["persiana_pvc"] * 0.85)
                cv.rect(x0 - 0.1, yb + 0.72, x1 + 0.1, yb + 0.85, C["pedra_clara"])  # ampit
            cv.shade(0, yb + 2.95, 4 * bw, yb + 3.05, 0.92)
    else:
        cv.rect(0, 0, 4 * bw, 0.9, hx("#C8836A"))                                  # sòcol color teula
        for b in range(4):
            x0, x1 = b * bw + 0.45, (b + 1) * bw - 0.45
            if b == 1:   # porta d'entrada del pati, de ferro blau
                cv.rect(x0 - 0.1, 0, x1 + 0.1, 2.6, C["pedra_clara"])
                cv.rect(x0, 0, x1, 2.5, blau)
                cv.vlines(x0, 0, x1, 2.5, 0.18, blau * 0.75)
            else:
                cv.window(x0, 1.0, x1, 2.5, cv.lit(0.3), frame=blau, frame_w=0.07)
                cv.vlines(x0, 1.0, x1, 2.5, 0.14, C["forja"])                    # reixa


DRAW = {
    "antic": draw_antic,
    "modernista": draw_modernista,
    "noucentista": draw_noucentista,
    "postguerra": draw_postguerra,
    "turistic": draw_turistic,
    "contemporani": draw_contemporani,
    "industrial": draw_industrial,
    "hospital": draw_hospital,
    "escola": draw_escola,
}


def _save_png(arr: np.ndarray, path: Path, colors: int = 32) -> None:
    img = Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8), "RGB")
    # Paleta indexada: les textures són de colors plans i així pesen molt poc al GLB.
    img.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).save(path, optimize=True)


def build_textures(out_dir: Path) -> dict[str, tuple[Path, Path]]:
    """Genera totes les textures i retorna {nom_material: (textura_color, textura_nit)}."""
    out_dir.mkdir(parents=True, exist_ok=True)
    result: dict[str, tuple[Path, Path]] = {}
    for t in TYPOLOGIES.values():
        for pb in (False, True):
            w_px, h_px = (PB_W, PB_H) if pb else (UP_W, UP_H)
            h_m = F if pb else 2 * F
            glow_path = out_dir / f"facana_{t.key}{'_pb' if pb else ''}_nit.png"
            glow_saved = False
            for color in t.colors:
                # mateixa llavor per a tots els colors: les finestres enceses coincideixen amb la màscara
                cv = Canvas(w_px, h_px, 4 * t.bay_w, h_m, WALLS[color], seed=f"{t.key}-{pb}")
                DRAW[t.key](cv, t.bay_w, upper=not pb)
                if pb:
                    # Planta baixa: als carrers estrets es veu de molt a prop i amb el blanc de la paret
                    # al costat del vidre fosc quedava massa brillant i contrastada. Es comprimeix el
                    # contrast (blancs una mica bruts, vidres menys negres) i es treu saturació.
                    g = cv.img.mean(axis=2, keepdims=True)
                    cv.img = np.clip((g + (cv.img - g) * 0.8) * 0.82 + 0.08, 0, 1)
                path = out_dir / f"facana_{t.key}_{color.lower()}{'_pb' if pb else ''}.png"
                _save_png(cv.img, path)
                if not glow_saved:
                    _save_png(cv.glow, glow_path, colors=16)
                    glow_saved = True
                result[material_name(t.key, color, pb)] = (path, glow_path)
    return result


if __name__ == "__main__":
    # Previsualització: `python blender/facade_atlas.py` → blender/export/facanes/ + full de mostra
    out = Path(__file__).resolve().parent / "export" / "facanes"
    res = build_textures(out)
    print(f"{len(res)} materials de façana a {out}")
