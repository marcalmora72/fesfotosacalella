# Edificis singulars (hero assets)

Models low poly dels edificis emblemàtics de Calella, carregats pel joc des de
`public/models/calella_heroes.glb` (+ `calella_heroes.json` amb les plantes que amaguen
els blocs genèrics de `calella_base.glb` que queden a sota).

| Edifici | Script |
| --- | --- |
| Mercat Municipal | `mercat_v2.py` |
| Església de Santa Maria i Sant Nicolau | `esglesia.py` |
| Ajuntament i Ajuntament Vell (Pl. de l'Ajuntament) | `ajuntaments.py` |
| Fàbrica Llobet-Guri | `fabrica.py` |
| Far de Calella | `far.py` |
| Les Torretes | `torretes.py` |

## Com es regeneren

```bash
pip install trimesh shapely pyproj mapbox_earcut pyarrow pillow
# 1. Dades (Overture Maps, derivades d'OpenStreetMap) i sectors base de 500 m
python3 fetch_overture.py --out OUT/raw
python3 build_calella.py --input OUT/raw/calella_overture.geojson --coast OUT/raw/coast_overture.geojson --out OUT
# 2. Edificis singulars (cada script substitueix l'edifici al seu sector)
for s in mercat_v2 esglesia ajuntaments fabrica far torretes; do python3 $s.py --map OUT --geojson OUT/raw/calella_overture.geojson; done
# 3. Exportació al joc (reprojecció a l'origen del joc i assentament sobre calella_terrain.bin)
python3 export_heroes.py --tiles OUT --out ../../public/models/calella_heroes.glb
```

## Origen i llicències

- Plantes dels edificis: © col·laboradors d'OpenStreetMap (ODbL 1.0), via Overture Maps (release 2026-11-18.0).
- Textures: dibuixades per codi (PIL). Les fotos (de l'usuari i de Mapillary) s'han fet servir **només com a
  referència visual**; cap textura conté píxels de fotografies.
- Ubicació dels dos ajuntaments deduïda de les fotos (nou: cap oest de la plaça; Vell: costat sud) — pendent de confirmar.
