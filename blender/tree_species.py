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
    "Flor_Rosa": ((0.788, 0.471, 0.612), 0.9, False, 0),  # #C9789C arbre de l'amor en flor
}

# Nom al joc ← paraules clau de les etiquetes d'OSM o del catàleg (en minúscules)
KEYWORDS = [
    ("platan", ("platanus", "plàtan", "platan", "plataner")),
    ("pi", ("pinus", "pi pinyer", "pi blanc", "pinyer", " pi ")),
    ("datilera", ("phoenix dactylifera", "phoenix dactilifera", "datilera")),
    ("palmera", ("phoenix", "palmera", "palmer")),
    ("margallo", ("chamaerops", "margalló")),
    ("arbre_amor", ("cercis", "arbre de l'amor")),
    ("ombu", ("phytolacca", "ombú", "bellaombra")),
    ("pollancre", ("populus", "pollancre", "àlber")),
    ("washingtonia", ("washingtonia",)),
    ("xiprer", ("cupressus", "xiprer")),
    ("alzina", ("quercus ilex", "alzina", "quercus", "surera", "suro")),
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
    ("lledoner", ("ulmus", " om ")),
]
KINDS = {k for k, _ in KEYWORDS} | {"generic", "mix", "washingtonia"}

# Arbres singulars del Catàleg AIL de Calella (març 2018, taula resum i fitxes):
# (codi, nom, espècie del joc, lat, lon, alçada real en m, nombre d'exemplars).
# Coordenades: UTM 31N ETRS89 del catàleg passades a WGS84 (EPSG:25831 → 4326).
# Notes: l'AIL11 té a la taula les mateixes coordenades que l'AIL05; s'ha desplaçat 6 m.
# L'AIL24 cau al mar (errada del catàleg) i el generador el descarta. Les sureres (Quercus
# suber) i l'om (Ulmus minor) fan servir la forma de l'alzina i del lledoner.
SINGULARS: list[tuple[str, str, str, float, float, float, int]] = [
    ("AIL01", "Alzina de Capaspre", "alzina", 41.620338, 2.650958, 14.2, 1),
    ("AIL02", "Alzines del Torrent del Raig", "alzina", 41.614882, 2.651648, 17.4, 2),
    ("AIL03", "Alzina del Parc Dalmau", "alzina", 41.617300, 2.659077, 17.9, 1),
    ("AIL04", "Suro de Can Gi Nu", "alzina", 41.630874, 2.632821, 15.2, 1),
    ("AIL05", "Pi del parc Dalmau", "pi", 41.616686, 2.658696, 15.2, 1),
    ("AIL06", "Alzina de Can Sans", "alzina", 41.617421, 2.645609, 14.5, 1),
    ("AIL07", "Pins de Can Patuel", "pi", 41.615105, 2.654167, 17.5, 2),
    ("AIL08", "Olivera Valldenguli", "olivera", 41.613410, 2.647695, 5.4, 1),
    ("AIL09", "Oliveres de l'Església", "olivera", 41.613523, 2.658281, 4.3, 3),
    ("AIL10", "Margalló de la Vila", "margallo", 41.613395, 2.657393, 4.65, 1),
    ("AIL11", "Arbres de l'amor del Parc Dalmau", "arbre_amor", 41.616740, 2.658768, 8.3, 2),
    ("AIL12", "Garrofer del Parc Dalmau", "garrofer", 41.618486, 2.658098, 6.0, 1),
    ("AIL13", "Palmera datilera del Far", "datilera", 41.608307, 2.646055, 17.0, 1),
    ("AIL14", "Palmera de Canàries del Far", "palmera", 41.608138, 2.646524, 8.5, 1),
    ("AIL15", "Palmera dels Banys Suñé", "palmera", 41.612707, 2.662354, 7.9, 1),
    ("AIL16", "Ombú de la Gavina", "ombu", 41.613624, 2.664869, 13.2, 1),
    ("AIL17", "Om del Salicrú", "lledoner", 41.619635, 2.653867, 15.0, 1),
    ("AIL18", "Pollancre de Valldenguli", "pollancre", 41.610693, 2.648598, 26.8, 1),
    ("AIL19", "Àlber de Conrad Prat", "pollancre", 41.618841, 2.662478, 18.7, 1),
    ("AIL20", "Plàtan del Torrent de les Basses", "platan", 41.609470, 2.643468, 25.0, 1),
    ("AIL21", "Magnòlia de la Torre", "magnolia", 41.613453, 2.661930, 14.0, 1),
    ("AIL22", "Alzina de la Roser", "alzina", 41.616227, 2.646996, 12.5, 1),
    ("AIL23", "Alzina de la Maria Dolors", "alzina", 41.616156, 2.647080, 12.0, 1),
    ("AIL24", "Alzina del Torrent de Comes", "alzina", 41.596298, 2.651124, 14.0, 1),
    ("AIL25", "Suro del Torrent de Comes", "alzina", 41.623509, 2.651061, 13.0, 1),
]

# Alçada (m) de cada forma a escala 1: serveix per escalar els singulars a l'alçada real
BASE_HEIGHT = {
    "platan": 8.6, "pi": 8.9, "alzina": 6.6, "garrofer": 6.6, "magnolia": 8.4, "olivera": 4.2,
    "palmera": 9.0, "datilera": 13.5, "washingtonia": 13.5, "xiprer": 9.8, "pollancre": 12.0,
    "lledoner": 7.9, "arbre_amor": 6.5, "ombu": 8.2, "ficus": 8.2, "margallo": 2.6, "eucaliptus": 14.6,
    "generic": 6.4,
}


def singular_scale(kind: str, real_h: float) -> float:
    """Escala perquè el model faci l'alçada del catàleg (limitada per no desquadrar la ciutat)."""
    return max(0.6, min(2.4, real_h / BASE_HEIGHT.get(kind, 6.4)))

# Carrers o places on el catàleg (o el llistat municipal) diu quina espècie hi ha plantada:
# nom de carrer (minúscules, sense articles) → espècie del joc. Només per als arbres d'OSM
# sense etiqueta d'espècie que queden a menys de 12 m del carrer.
STREET_SPECIES: dict[str, str] = {}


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
    elif kind == "platan_passeig":
        # Plàtans esporgats del Passeig Manuel Puigvert: tronc clar i dret, forca de tres braços, capçada ampla
        cyl("Tronc_Clar", x, y, g - 0.3, g + 3.2 * s, 0.24 * s, 0.19 * s, sides=6, top_mat=False)
        a0 = rng.uniform(0, 2 * math.pi)
        for k in range(3):
            a = a0 + 2 * math.pi * k / 3
            ca, sa = math.cos(a) * s, math.sin(a) * s
            r0, r1 = 0.13, 0.09
            lo = [(x + 0.06 * ca + r0 * s * math.cos(b), y + 0.06 * sa + r0 * s * math.sin(b), g + 3.1 * s) for b in (0, 2.094, 4.189)]
            hi = [(x + 0.85 * ca + r1 * s * math.cos(b), y + 0.85 * sa + r1 * s * math.sin(b), g + 5.0 * s) for b in (0, 2.094, 4.189)]
            for i in range(3):
                j = (i + 1) % 3
                add_face("Tronc_Clar", [lo[i], lo[j], hi[j]])
                add_face("Tronc_Clar", [lo[i], hi[j], hi[i]])
        blob("Fulla_Platan", x, y, g + 5.9 * s, 3.4 * s, 3.4 * s, 2.2 * s)
    elif kind == "pi":
        cyl("Tronc", x, y, g - 0.3, g + 6.5 * s, 0.28 * s, 0.2 * s, sides=5, top_mat=False)
        blob("Fulla_Pi", x, y, g + 7.4 * s, 3.6 * s, 3.6 * s, 1.5 * s, jitter=0.22)
    elif kind in ("palmera", "washingtonia", "datilera"):
        tall = kind in ("washingtonia", "datilera")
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
    elif kind == "margallo":  # palmera nana: diversos peus curts amb ventalls
        for k in range(5):
            a = 2 * math.pi * k / 5 + rng.uniform(-0.3, 0.3)
            ox, oy = math.cos(a) * 0.5 * s, math.sin(a) * 0.5 * s
            h = (1.4 + rng.uniform(0, 0.7)) * s
            cyl("Tronc_Palmera", x + ox, y + oy, g - 0.2, g + h, 0.12 * s, 0.1 * s, sides=5, top_mat=False)
            blob("Fulla_Palmera", x + ox * 1.6, y + oy * 1.6, g + h + 0.35 * s, 0.8 * s, 0.8 * s, 0.4 * s, jitter=0.3)
    elif kind == "pollancre":  # pollancre i àlber piramidal: columna alta de fulla clara
        cyl("Tronc_Clar", x, y, g - 0.3, g + 2.5 * s, 0.26 * s, 0.2 * s, sides=5, top_mat=False)
        blob("Fulla_Generica", x, y, g + 7.0 * s, 1.8 * s, 1.8 * s, 5.0 * s, jitter=0.15)
    elif kind == "arbre_amor":  # Cercis siliquastrum: capçada ampla amb flor rosada
        cyl("Tronc", x, y, g - 0.3, g + 2.2 * s, 0.2 * s, 0.15 * s, sides=5, top_mat=False)
        blob("Flor_Rosa", x, y, g + 4.2 * s, 2.6 * s, 2.6 * s, 2.2 * s, jitter=0.25)
    elif kind == "ombu":  # bellaombra: soca molt gruixuda i capçada densa
        cyl("Tronc_Clar", x, y, g - 0.3, g + 2.6 * s, 0.8 * s, 0.45 * s, sides=7, top_mat=False)
        blob("Fulla_Fosca", x, y, g + 5.4 * s, 4.4 * s, 4.4 * s, 2.8 * s, jitter=0.18)
    else:  # genèric: fulla plana de mida mitjana
        cyl("Tronc", x, y, g - 0.3, g + 2.8 * s, 0.22 * s, 0.16 * s, sides=5, top_mat=False)
        blob("Fulla_Generica", x, y, g + 4.4 * s, 2.3 * s, 2.3 * s, 2.0 * s, jitter=0.2)
