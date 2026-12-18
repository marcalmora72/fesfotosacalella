"""Exporta les plantes del Catastro d'un bloc (EPSG:25831) per a l'extracció de teulades LiDAR.

Ús:  python blender/icgc/export_footprints.py <bloc>   → blender/data/icgc/<bloc>_plantes.json
Els blocs es defineixen a blender/data/icgc/blocs.json (bbox UTM 31N: xmin, ymin, xmax, ymax).
"""
import json
import sys
from pathlib import Path

from pyproj import Transformer
from shapely.geometry import Polygon

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from catastro_inspire import load_catastro_parts  # noqa: E402

DATA = ROOT / "data" / "icgc"


def main(block: str) -> None:
    blocks = json.loads((DATA / "blocs.json").read_text(encoding="utf-8"))
    xmin, ymin, xmax, ymax = blocks[block]["bbox"]
    to_utm = Transformer.from_crs(4326, 25831, always_xy=True)
    out = []
    for cp in load_catastro_parts(ROOT / "data" / "catastro"):
        ring = [to_utm.transform(lon, lat) for lat, lon in cp.exterior]
        p = Polygon(ring)
        if not p.is_valid or p.area < 6:
            continue
        c = p.centroid
        if not (xmin <= c.x <= xmax and ymin <= c.y <= ymax):
            continue
        out.append({
            "ref": cp.ref,
            "c": [round(c.x, 1), round(c.y, 1)],
            "floors": cp.floors,
            # anell relatiu a la cantonada SO del bloc, en metres (0,1 m)
            "r": [[round(x - xmin, 1), round(y - ymin, 1)] for x, y in ring[:-1]],
        })
    dst = DATA / f"{block}_plantes.json"
    dst.write_text(json.dumps({"bloc": block, "bbox": [xmin, ymin, xmax, ymax], "parts": out}, separators=(",", ":")), encoding="utf-8")
    print(f"{len(out)} volums → {dst} ({dst.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "pilot_muriel_mercat")
