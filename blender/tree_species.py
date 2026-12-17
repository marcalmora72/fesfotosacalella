"""
Espècies d'arbres del nivell i la seva forma low-poly.

Fonts:
  * OpenStreetMap: posició dels arbres (natural=tree, natural=tree_row) i, si n'hi ha, les
    etiquetes species / genus / taxon / leaf_type.
  * Catàleg d'Arbres d'Interès Local de Calella (Cataleg_AIL_Calella_2018-04_aprovat-DEFINITIU):
    espècies típiques de Calella i arbres singulars (llista SINGULARS).
  * Per a la resta: un arbre genèric de fulla plana.

Les formes segueixen la guia d'estil low-poly (troncs de 5 cares i capçades facetades).
"""
from __future__ import annotations

import math

# Colors nous de fulla i tronc (sRGB, rugositat, textura de façana, metall)
PALETTE_EXTRA = {
    "Fulla_Fosca": ((0.204, 0.329, 0.204), 0.9, False, 0),  # #345434 alzina, xiprer, magnòlia, garrofer
    "Fulla_Generica": ((0.369, 0.553, 0.290), 0.9, False, 0),  # #5E8D4A arbre genèric
    "Fulla_Palmera": ((0.373, 0.541, 0.231), 0.85, False, 0),  # #5F8A3B
    "Fulla_Grisa": ((0.478, 0.541, 0.384), 0.9, False, 0),  # #7A8A62 olivera, eucaliptus
    "Tronc_Palmera": ((0.553, 0.443, 0.329), 0.95, False, 0),  # #8D7154
    "Tronc_Clar": ((0.741, 0.706, 0.643), 0.9, False, 0),  # #BDB4A4 plàtan escorçat, eucaliptus
}

# Nom al joc ← paraules clau de les etiquetes d'OSM o del catàleg (en minúscules)
KEYWORDS = [
    ("platan", ("platanus", "plàtan", "platan", "plataner")),
    ("pi", ("pinus", "pi pinyer", "pi blanc", "pinyer", " pi ")),
    ("palmera", ("phoenix", "palmera", "palmer", "datilera")),
    ("washingtonia", ("washingtonia",)),
    ("xiprer", ("cupressus", "xiprer")),
    ("alzina", ("quercus ilex", "alzina", "quercus")),
    ("lledoner", ("celtis", "lledoner")),
    ("magnolia", ("magnolia",)),
    ("eucaliptus", ("eucalyptus", "eucaliptus")),
    ("olivera", ("olea", "olivera")),
    ("garrofer", ("ceratonia", "garrofer")),
    ("tipuana", ("tipuana", "tipu")),
    ("jacaranda", ("jacaranda",)),
    ("ficus", ("ficus",)),
    ("morera", ("morus", "morera")),
    ("tell", ("tilia", "tell", "til·ler")),
]
KINDS = {k for k, _ in KEYWORDS} | {"generic", "mix"}

# Arbres singulars del catàleg AIL: (lat, lon, espècie del joc, escala, nom al catàleg)
# Les coordenades i les espècies surten del document; la llista s'omple quan s'ha llegit.
SINGULARS: list[tuple[float, float, str, float, str]] = []

# Carrers o places on el catàleg (o el llistat municipal) diu quina espècie hi ha plantada:
# nom de carrer (minúscules, sense articles) → espècie del joc. Només per als arbres d'OSM
# sense etiqueta d'espècie que queden a menys de 12 m del carrer.
STREET_SPECIES: dict[str, str] = {}

# Plaça de l'Església: OSM no hi té arbres; la plaça real sí (indicació de l'usuari, 2026-12-17)
PLACA_ESGLESIA_SPECIES = "lledoner"


def species_from_text(text: str) -> str | None:
    t = f" {text.lower()} "
    for kind, words in KEYWORDS:
        if any(w in t for w in words):
            return kind
    return None


def species_for(tags: dict, x: float, y: float, passeig_zone=None, street_name: str | None = None) -> str:
    for key in ("species:ca", "species", "taxon", "genus", "genus:ca", "name"):
        if tags.get(key):
            k = species_from_text(tags[key])
            if k:
                return k
    if passeig_zone is not None and not passeig_zone.is_empty:
        from shapely.geometry import Point
        if passeig_zone.contains(Point(x, y)):
            return "platan"  # plàtans centenaris del Passeig Manuel Puigvert
    if street_name:
        k = STREET_SPECIES.get(street_name.lower())
        if k:
            return k
    if tags.get("leaf_type") == "needleleaved":
        return "pi"
    return "generic"


def draw_tree(kind: str, x: float, y: float, g: float, s: float, prims: dict, rng) -> None:
    """Dibuixa un arbre a (x, y) sobre el terreny g amb escala s."""
    cyl, blob, add_face = prims["cylinder"], prims["blob"], prims["add_face"]
    if kind == "platan":
        cyl("Tronc", x, y, g - 0.3, g + 4.2 * s, 0.32 * s, 0.24 * s, sides=5, top_mat=False)
        blob("Fulla_Platan", x, y, g + 6.0 * s, 3.3 * s, 3.3 * s, 2.6 * s)
    elif kind == "pi":
        cyl("Tronc", x, y, g - 0.3, g + 6.5 * s, 0.28 * s, 0.2 * s, sides=5, top_mat=False)
        blob("Fulla_Pi", x, y, g + 7.4 * s, 3.6 * s, 3.6 * s, 1.5 * s, jitter=0.22)
    elif kind in ("palmera", "washingtonia"):
        tall = kind == "washingtonia"
        h = (12.5 if tall else 7.5) * s
        r = (0.28 if tall else 0.45) * s
        cyl("Tronc_Palmera", x, y, g - 0.3, g + h, r * 1.15, r, sides=6, top_mat=False)
        blob("Tronc_Palmera", x, y, g + h, r * 1.6, r * 1.6, r * 1.4)
        n = 9 if not tall else 7
        L = (3.6 if not tall else 2.4) * s
        for k in range(n):
            a = 2 * math.pi * k / n + rng.uniform(-0.15, 0.15)
            ca, sa = math.cos(a), math.sin(a)
            nx_, ny_ = -sa, ca
            w = 0.45 * s
            tip = (x + ca * L, y + sa * L, g + h - 1.4 * s)
            mid_l = (x + ca * L * 0.5 + nx_ * w, y + sa * L * 0.5 + ny_ * w, g + h + 0.5 * s)
            mid_r = (x + ca * L * 0.5 - nx_ * w, y + sa * L * 0.5 - ny_ * w, g + h + 0.5 * s)
            base = (x, y, g + h + 0.2 * s)
            for tri in ((base, mid_r, tip), (base, tip, mid_l)):
                add_face("Fulla_Palmera", list(tri))
                add_face("Fulla_Palmera", list(tri)[::-1])
    elif kind == "xiprer":
        cyl("Tronc", x, y, g - 0.3, g + 1.2 * s, 0.2 * s, 0.16 * s, sides=5, top_mat=False)
        blob("Fulla_Fosca", x, y, g + 5.2 * s, 1.1 * s, 1.1 * s, 4.6 * s, jitter=0.1)
    elif kind in ("alzina", "garrofer"):
        cyl("Tronc", x, y, g - 0.3, g + 2.6 * s, 0.34 * s, 0.26 * s, sides=5, top_mat=False)
        blob("Fulla_Fosca", x, y, g + 4.3 * s, 3.4 * s, 3.4 * s, 2.3 * s, jitter=0.2)
    elif kind == "magnolia":
        cyl("Tronc", x, y, g - 0.3, g + 2.4 * s, 0.26 * s, 0.2 * s, sides=5, top_mat=False)
        blob("Fulla_Fosca", x, y, g + 5.0 * s, 2.6 * s, 2.6 * s, 3.4 * s, jitter=0.15)
    elif kind == "eucaliptus":
        cyl("Tronc_Clar", x, y, g - 0.3, g + 9.0 * s, 0.34 * s, 0.22 * s, sides=5, top_mat=False)
        blob("Fulla_Grisa", x + 0.8 * s, y, g + 10.5 * s, 2.6 * s, 2.4 * s, 2.4 * s, jitter=0.25)
        blob("Fulla_Grisa", x - 0.9 * s, y + 0.5 * s, g + 12.2 * s, 2.0 * s, 2.0 * s, 1.9 * s, jitter=0.25)
    elif kind == "olivera":
        cyl("Tronc", x, y, g - 0.3, g + 1.6 * s, 0.32 * s, 0.22 * s, sides=5, top_mat=False)
        blob("Fulla_Grisa", x, y, g + 2.8 * s, 2.0 * s, 2.0 * s, 1.4 * s, jitter=0.25)
    elif kind == "ficus":
        cyl("Tronc", x, y, g - 0.3, g + 3.0 * s, 0.5 * s, 0.38 * s, sides=6, top_mat=False)
        blob("Fulla_Fosca", x, y, g + 5.4 * s, 4.6 * s, 4.6 * s, 2.8 * s, jitter=0.18)
    elif kind in ("lledoner", "tell", "morera"):
        cyl("Tronc", x, y, g - 0.3, g + 3.4 * s, 0.28 * s, 0.2 * s, sides=5, top_mat=False)
        blob("Fulla_Platan", x, y, g + 5.4 * s, 3.0 * s, 3.0 * s, 2.5 * s, jitter=0.2)
    elif kind in ("tipuana", "jacaranda"):
        cyl("Tronc", x, y, g - 0.3, g + 3.8 * s, 0.26 * s, 0.18 * s, sides=5, top_mat=False)
        blob("Fulla_Generica", x, y, g + 5.6 * s, 3.6 * s, 3.6 * s, 1.8 * s, jitter=0.22)
    else:  # genèric: fulla plana de mida mitjana
        cyl("Tronc", x, y, g - 0.3, g + 2.8 * s, 0.22 * s, 0.16 * s, sides=5, top_mat=False)
        blob("Fulla_Generica", x, y, g + 4.4 * s, 2.3 * s, 2.3 * s, 2.0 * s, jitter=0.2)
