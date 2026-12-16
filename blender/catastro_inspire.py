"""
catastro_inspire.py — Lector dels edificis del Catastro (INSPIRE, tema Buildings) per al nivell de Calella.

El Catastro publica de franc, per a cada municipi, un ZIP `A.ES.SDGC.BU.<codi>.zip` amb:
  * `*.buildingpart.gml` — un polígon per a cada volum de l'edifici amb el seu
    `numberOfFloorsAboveGround` (plantes reals sobre rasant). És la font de l'alçada.
  * `*.building.gml`     — l'edifici sencer amb l'any de construcció (`beginning`) i l'ús
    (`currentUse`: residential, industrial, commerceAndServices, …).

Les coordenades són ETRS89 / UTM 31N (EPSG:25831) i aquí es converteixen a lat/lon (ETRS89 ≈ WGS84
a escala del joc) sense dependències externes.

Ús des de `build_calella_level.py`: deixa el ZIP (o els GML descomprimits) a `blender/data/catastro/`.
Si la carpeta no existeix o és buida, el nivell es genera exactament igual que abans.

Atribució obligatòria: «© Dirección General del Catastro» (dades INSPIRE, ús lliure amb reconeixement).
"""

from __future__ import annotations

import io
import math
import re
import xml.etree.ElementTree as ET
import zipfile
from dataclasses import dataclass, field
from pathlib import Path

# ---------------------------------------------------------------------------
# UTM (fus 31N, GRS80) → lat/lon. Sèrie de Krüger (precisió submil·limètrica).
# ---------------------------------------------------------------------------
_A = 6_378_137.0
_F = 1 / 298.257222101  # GRS80
_K0 = 0.9996
_E0 = 500_000.0
_LON0 = math.radians(3.0)  # meridià central del fus 31

_N = _F / (2 - _F)
_AA = _A / (1 + _N) * (1 + _N**2 / 4 + _N**4 / 64)
_BETA = (
    _N / 2 - 2 * _N**2 / 3 + 37 * _N**3 / 96,
    _N**2 / 48 + _N**3 / 15,
    17 * _N**3 / 480,
)
_DELTA = (
    2 * _N - 2 * _N**2 / 3 - 2 * _N**3,
    7 * _N**2 / 3 - 8 * _N**3 / 5,
    56 * _N**3 / 15,
)


def utm31_to_latlon(easting: float, northing: float) -> tuple[float, float]:
    xi = northing / (_K0 * _AA)
    eta = (easting - _E0) / (_K0 * _AA)
    xi_p, eta_p = xi, eta
    for j, b in enumerate(_BETA, start=1):
        xi_p -= b * math.sin(2 * j * xi) * math.cosh(2 * j * eta)
        eta_p -= b * math.cos(2 * j * xi) * math.sinh(2 * j * eta)
    chi = math.asin(math.sin(xi_p) / math.cosh(eta_p))
    lat = chi
    for j, d in enumerate(_DELTA, start=1):
        lat += d * math.sin(2 * j * chi)
    lon = _LON0 + math.atan2(math.sinh(eta_p), math.cos(xi_p))
    return math.degrees(lat), math.degrees(lon)


# ---------------------------------------------------------------------------
# Lectura dels GML
# ---------------------------------------------------------------------------
@dataclass
class CatastroPart:
    ref: str                                  # referència cadastral de l'edifici (14 caràcters)
    exterior: list[tuple[float, float]]       # anell exterior (lat, lon)
    holes: list[list[tuple[float, float]]] = field(default_factory=list)
    floors: int = 0                           # plantes sobre rasant
    year: int | None = None                   # any de construcció (de building.gml)
    use: str | None = None                    # ús principal (de building.gml)


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _ref_from_id(gml_id: str) -> str:
    # «ES.SDGC.BU.0123456DG7102S_part1» → «0123456DG7102S»
    s = gml_id.split("ES.SDGC.BU.", 1)[-1]
    return s.split("_", 1)[0]


def _poslist(el: ET.Element) -> list[tuple[float, float]]:
    dim = int(el.get("srsDimension", "2") or 2)
    vals = [float(v) for v in el.text.split()] if el.text else []
    return [utm31_to_latlon(vals[i], vals[i + 1]) for i in range(0, len(vals) - dim + 1, dim)]


def _check_srs(root: ET.Element) -> None:
    for el in root.iter():
        srs = el.get("srsName")
        if srs:
            if not re.search(r"25831\b", srs):
                raise ValueError(f"SRS inesperat al GML del Catastro: {srs} (s'esperava EPSG:25831, UTM 31N)")
            return


def _iter_gml_sources(folder: Path):
    """Retorna (nom, bytes) de tots els GML de la carpeta, també els que hi ha dins de ZIP."""
    for p in sorted(folder.iterdir()):
        if p.suffix.lower() == ".gml":
            yield p.name, p.read_bytes()
        elif p.suffix.lower() == ".zip":
            with zipfile.ZipFile(p) as z:
                for n in z.namelist():
                    if n.lower().endswith(".gml"):
                        yield n, z.read(n)


def _parse_parts(data: bytes) -> list[CatastroPart]:
    root = ET.parse(io.BytesIO(data)).getroot()
    _check_srs(root)
    parts: list[CatastroPart] = []
    for feat in root.iter():
        if _local(feat.tag) != "BuildingPart":
            continue
        gml_id = next((v for k, v in feat.attrib.items() if _local(k) == "id"), "")
        floors = 0
        rings_ext: list[list[tuple[float, float]]] = []
        holes: list[list[tuple[float, float]]] = []
        for el in feat.iter():
            name = _local(el.tag)
            if name == "numberOfFloorsAboveGround" and el.text and el.text.strip():
                try:
                    floors = int(float(el.text))
                except ValueError:
                    floors = 0
            elif name in ("exterior", "interior"):
                pl = next((c for c in el.iter() if _local(c.tag) == "posList"), None)
                if pl is not None:
                    (rings_ext if name == "exterior" else holes).append(_poslist(pl))
        for ring in rings_ext:
            if len(ring) >= 4:
                parts.append(CatastroPart(ref=_ref_from_id(gml_id), exterior=ring, holes=holes if len(rings_ext) == 1 else [], floors=floors))
    return parts


def _parse_buildings(data: bytes) -> dict[str, tuple[int | None, str | None]]:
    root = ET.parse(io.BytesIO(data)).getroot()
    info: dict[str, tuple[int | None, str | None]] = {}
    for feat in root.iter():
        if _local(feat.tag) != "Building":
            continue
        gml_id = next((v for k, v in feat.attrib.items() if _local(k) == "id"), "")
        year, use = None, None
        for el in feat.iter():
            name = _local(el.tag)
            if name == "beginning" and el.text and year is None:
                m = re.match(r"\s*(\d{4})", el.text)
                if m and m.group(1) != "0001":
                    year = int(m.group(1))
            elif name == "currentUse" and el.text and use is None:
                use = re.sub(r"^[\d_]+", "", el.text.strip())  # «1_residential», «4_2_retail» → nom
        info[_ref_from_id(gml_id)] = (year, use)
    return info


def load_catastro_parts(folder: Path) -> list[CatastroPart]:
    """Llegeix tots els volums (BuildingPart) del Catastro de la carpeta. Llista buida si no n'hi ha."""
    if not folder.is_dir():
        return []
    parts: list[CatastroPart] = []
    info: dict[str, tuple[int | None, str | None]] = {}
    for name, data in _iter_gml_sources(folder):
        low = name.lower()
        if "buildingpart" in low:
            parts += _parse_parts(data)
        elif low.endswith("building.gml"):
            info.update(_parse_buildings(data))
    for p in parts:
        p.year, p.use = info.get(p.ref, (None, None))
    # Volums sense cap planta sobre rasant (soterranis, patis coberts a cota 0): fora.
    return [p for p in parts if p.floors > 0]


if __name__ == "__main__":
    import sys

    folder = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent / "data" / "catastro"
    ps = load_catastro_parts(folder)
    print(f"Volums del Catastro amb plantes: {len(ps)}")
    if ps:
        from collections import Counter

        print("Plantes:", sorted(Counter(p.floors for p in ps).items()))
        anys = [p.year for p in ps if p.year]
        if anys:
            print(f"Any de construcció: {min(anys)}–{max(anys)}")
        print("Usos:", Counter(p.use for p in ps).most_common())
