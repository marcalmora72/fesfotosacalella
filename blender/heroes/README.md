# Edificis singulars (hero assets)

Models low poly dels edificis emblemàtics de Calella, carregats pel joc des de
`public/models/calella_heroes.glb` (+ `calella_heroes.json` amb les plantes que amaguen
els blocs genèrics de `calella_base.glb` que queden a sota).

| Edifici | Script |
| --- | --- |
| Mercat Municipal | `mercat_v2.py` + `polish_heroes.py` (frontó del darrere) |
| Casa del Turisme (oficina de turisme) i Can Saleta (Hostal Vell) | `casa_turisme.py` |
| Església de Santa Maria i Sant Nicolau | `esglesia.py` |
| Ajuntament i Ajuntament Vell (Pl. de l'Ajuntament) | `ajuntaments.py` |
| Fàbrica Llobet-Guri, amb el porxo blau, la torre i la xemeneia | `llobet_guri.py` (substitueix `fabrica.py` i `fabrica_entrada`) |
| Escola Pia de Calella, amb els dos claustres i l'església | `escola_pia.py` (edificis) + `patrimoni_heroes.py` (recinte) |
| Museu-Arxiu Municipal (Can Liro), amb el pati | `museu_arxiu.py` |
| Far de Calella | `far.py` |
| Les Torretes, les dues ruïnes tal com són avui | `torretes.py` |
| Teatre de l'Orfeó Calellenc, amb la sala i la caixa d'escena | `orfeo.py` |
| Torre Macaya, amb la tanca del pati, i la casa vermella del costat | `torre_macaya.py` |
| Cementiri Vell: portal, murs, nínxols, capella i entrada de mar | `cementiri.py` |
| Els Filipinos: casa del c. Jovara i pavelló de mar del c. Anselm Clavé | `filipinos.py` |
| Escola La Minerva, amb el mural i el mur de buguenvíl·lies | `minerva.py` |
| Pavelló Municipal d'Esports, amb l'escalinata d'entrada | `pavello.py` |
| Hospital Comarcal Sant Jaume (c. Sant Jaume, 209-217) | `hospital.py` |
| Can Llort: finestral gòtic i façana (c. Francesc Bartrina, 21) | `can_llort.py` |
| Plaça de Vicenç Ferrer: parc infantil, escenari i mural | `placa_ferrer.py` |
| La Quadra (c. del Raval, 52) | `la_quadra.py` |
| Caseta de treure barques (Platja Gran) | `caseta.py` |
| La Banda del Mar, antiga Casa del Pescador (1904) | `banda.py` |
| Can Marrè (c. del Raval, 17-21) | `can_marre.py` |
| Convent dels Agustins (c. de Balmes, 152) | `sant_agusti.py` |
| Mas Salvador de Capaspre | `mas_salvador.py` |
| Club Nàutic Calella | `club_nautic.py` |
| Can Mainegre (c. de la Bruguera, 2) | `can_mainegre.py` |
| Can Quadras (c. del Romaní, 26) | `can_quadras.py` (usa `facana.py` i `desa.py`) |
| Can Galceran, Can Basart i Can Salvador (pl. de l'Ajuntament) | `placa_ajuntament.py` (usa `facana.py` i `desa.py`) |
| Capella de Sant Elm, Can Bartrina i Can Rodona (c. de Francesc Bartrina) | `carrer_bartrina.py` (usa `facana.py` i `desa.py`) |
| Ca l'Aleix Serra (c. de l'Església, 139) | `aleix_serra.py` (usa `facana.py` i `desa.py`) |
| Cal Menuts (c. de Jovara, 156) i c. de Sant Josep, 16 | `modernistes.py` (usa `facana.py` i `desa.py`) |
| Can Dalmau, jardí i pavelló d'estiu (c. de Sant Pere) | `can_dalmau.py` (usa `facana.py` i `desa.py`) |
| Escorxador i Torre de l'Aigua | `escorxador.py` |
| Caserna de la Guàrdia Civil | `guardia_civil.py` (usa `desa.py`) |
| Tanatori Municipal | `tanatori.py` (usa `desa.py`) |
| Hotels de Garbí: Amaika, Les Palmeres, Maritim i Garbí | `hotels_garbi.py` (usa `desa.py`) |
| Antiga Biblioteca Costa i Fornaguera i Escola Bressol El Carrilet | `carrilet.py` (usa `facana.py` i `desa.py`; substitueix les tres peces de `patrimoni_heroes.py`) |
| Benzinera de la N-II (ctra. N-II, 667) | `benzinera.py` (usa `facana.py` i `desa.py`; substitueix la de `WorldCorrections.ts`) |
| Hotel htop Jadhe (c. de Maria Cardona) | `hotel_jadhe.py` (usa `hotels_garbi.py` i `desa.py`) |
| Refugi antiaeri de la Granja (c. del Doctor Vivas) | `refugi_granja.py` (usa `desa.py`) |
| Policia Local (Av. del Parc, 22) | `policia.py` (usa `facana.py` i `desa.py`; substitueix `policia` d'`herois2.py`) |
| Entrada de la fàbrica (porxo blau, escales, torre blanca) | `herois2.py` (`fabrica_entrada`) |
| Can Salvador de la Plaça, Antiga Biblioteca Costa i Fornaguera | `herois2.py` (usa `edge_info.py`) |

## Com es regeneren

```bash
pip install trimesh shapely pyproj mapbox_earcut pyarrow pillow
# 1. Dades (Overture Maps, derivades d'OpenStreetMap) i sectors base de 500 m
python3 fetch_overture.py --out OUT/raw
python3 build_calella.py --input OUT/raw/calella_overture.geojson --coast OUT/raw/coast_overture.geojson --out OUT
# 2. Edificis singulars (cada script substitueix l'edifici al seu sector)
for s in mercat_v2 esglesia ajuntaments fabrica far herois2; do python3 $s.py --map OUT --geojson OUT/raw/calella_overture.geojson; done
# 3. Exportació al joc (reprojecció a l'origen del joc i assentament sobre calella_terrain.bin)
python3 export_heroes.py --tiles OUT --out ../../public/models/calella_heroes.glb
# 4. Poliment sobre el GLB ja exportat (Mercat, Can Salvador, Can Saleta, treu la torre del Mercat)
python3 polish_heroes.py
# 4b. Patrimoni, fàbrica Llobet-Guri, Escola Pia i Museu-Arxiu (aquestes tres porten alçades absolutes: reseat_heroes.py se les salta)
python3 patrimoni_heroes.py
python3 llobet_guri.py
python3 escola_pia.py
python3 museu_arxiu.py
# 4c. Les Torretes (alçades relatives al terreny del joc)
python3 torretes.py
# 4d. Teatre de l'Orfeó (substitueix el d'herois2.py)
python3 orfeo.py
# 4e. Torre Macaya i la casa del costat (substitueix la d'herois2.py, que era a la parcel·la del veí)
python3 torre_macaya.py
# 4f. Cementiri Vell (segueix el relleu del joc)
python3 cementiri.py
# 4g. Els Filipinos (substitueix el d'herois2.py)
python3 filipinos.py
# 4h. Casa del Turisme i Can Saleta (substitueix la de polish_heroes.py)
python3 casa_turisme.py
# 4i. Escola La Minerva
python3 minerva.py
# 4j. Pavelló Municipal d'Esports
python3 pavello.py
# h. Hospital de Calella
python3 hospital.py
# ll. Can Llort
python3 can_llort.py
# pf. Plaça de Vicenç Ferrer
python3 placa_ferrer.py
# lq. La Quadra
python3 la_quadra.py
# ca. Caseta de treure barques (després de herois2.py, que encara en fa una de provisional)
python3 caseta.py
# bm. La Banda del Mar
python3 banda.py
# mm. Can Marrè (després de patrimoni_heroes.py)
python3 can_marre.py
# sa. Convent dels Agustins (després de herois2.py)
python3 sant_agusti.py
# ms. Mas Salvador (després de herois2.py)
python3 mas_salvador.py
# cn. Club Nàutic Calella
python3 club_nautic.py
# mg. Can Mainegre (després de patrimoni_heroes.py)
python3 can_mainegre.py
# cq. Can Quadras (després de patrimoni_heroes.py)
python3 can_quadras.py
# pj. Can Galceran, Can Basart i Can Salvador (després de polish_heroes.py i patrimoni_heroes.py)
python3 placa_ajuntament.py
# cb. Sant Elm, Can Bartrina i Can Rodona (després de polish_heroes.py i patrimoni_heroes.py)
python3 carrer_bartrina.py
# mo. Ca l'Aleix Serra, Cal Menuts, c. Sant Josep 16 i Can Dalmau (després de patrimoni_heroes.py)
python3 aleix_serra.py && python3 modernistes.py && python3 can_dalmau.py
# mp. Policia Local (després de herois2.py)
python3 policia.py
# mq. El Carrilet i antiga biblioteca (després de patrimoni_heroes.py)
python3 carrilet.py
# mr. Benzinera de la N-II
python3 benzinera.py
# ms. Hotel htop Jadhe (després de hotels_garbi.py)
python3 hotel_jadhe.py
# mt. Refugi antiaeri de la Granja
python3 refugi_granja.py
# ex. Escorxador i torre de l'aigua (després de herois2.py)
python3 escorxador.py
# gc. Guàrdia Civil i Tanatori
python3 guardia_civil.py && python3 tanatori.py
# hg. Hotels de Garbí
python3 hotels_garbi.py
# 5. Textures a JPEG i sense repetits: el joc arrenca abans
node optimize_heroes.mjs
# 6. Nivell: retalla els edificis genèrics per les plantes de calella_heroes.json
npm run build:level
```

`polish_heroes.py` treballa directament en coordenades del joc i es pot tornar a executar (treu el que
havia afegit). Fa: frontó del darrere del Mercat sense arcada (l'arcada mira a la plaça del Primer
d'Octubre / C. Sant Joan), treu la torre d'aigua que quedava al mig del carrer de Sant Jaume, façanes
arrebossades de Can Salvador de la Plaça amb balcons de forja en volum, i Can Saleta (Hostal Vell) nova.

**Edificis genèrics veïns**: el joc ja no amaga triangles solts dels edificis que toquen un hero (deixava
cases amb cares buides). Ara `build_calella_level.py` treu el volum que queda sota el hero i retalla els
veïns per la planta `solid` de `calella_heroes.json`; el joc només amaga el que cau sencer dins la planta.

Si només canvia el terreny del nivell (p. ex. `npm run build:level` amb el relleu real), n'hi ha prou de tornar a assentar els edificis sense regenerar-los: `python3 blender/heroes/reseat_heroes.py` (afegeix una translació vertical a cada grup del glTF). Amb `--only=Heroi_Policia` només en mou un.

## Les Torretes

- **Mesurat** (LiDAR 1 m de l'ICGC 2021-2023 i ortofoto 2025): la torre civil (`Torreta0`, nord-oest) fa 10,2 m i té
  esfondrat el costat sud-oest; de la militar (`Torreta1`, sud-est, 8,5 m) només en queden dretes la paret nord-est
  i la nord-oest, sobre un sòcol de menys de 2 m. Els tirants d'acer són a uns 6,5 m.
- **De les fotos** (fitxa 96152 de la Diputació i fotos de l'usuari, ±0,4 m): finestres, espitlleres, cordons de maó,
  cornisa i arrebossat.
- **Provisional**: cares interiors, gruix dels murs, reblert i perfil exacte de les vores trencades. La planta és la
  que ja hi havia (OpenStreetMap), a menys d'1 m de la de l'ortofoto. No s'hi ha posat el mirador de fusta.

## Origen i llicències

- Plantes dels edificis: © col·laboradors d'OpenStreetMap (ODbL 1.0), via Overture Maps (release 2026-11-18.0).
- Textures: dibuixades per codi (PIL). Les fotos (de l'usuari i de Mapillary) s'han fet servir **només com a
  referència visual**; cap textura conté píxels de fotografies.
- Ajuntament Vell confirmat per les coordenades de la Diputació (41.6133, 2.65749); l'ajuntament nou (cap oest de la plaça, Pl. de l'Ajuntament 9) es dedueix de les fotos i de l'adreça.
- Segona tanda (`herois2.py`): Mapillary gairebé no té imatges útils d'aquests edificis; s'han modelat a partir de
  la planta d'OSM i de l'estil arquitectònic de cada un. La Torre d'aigua del Mercat es col·loca a les coordenades de
  l'inventari de la Diputació (41.61604, 2.66028), d'obra vista amb arcs lobulats segons la fitxa. El Mas Salvador es col·loca a les coordenades de l'inventari de patrimoni de la Diputació (41.62544, 2.64378), amb la torre de defensa.
- Escola La Minerva (2026-12-25, `minerva.py`): Catastro 1575501DG7017N (parts 3 i 4), pati d'OpenStreetMap i LiDAR de
  l'ICGC, que situa el cap de mar 1,7 m més enfora. Façanes segons una foto de l'usuari i Street View, que no es desen al
  repositori. **Provisional**: façanes del pati i del darrere; el mural és una composició pròpia, no una còpia.
- Pavelló Municipal d'Esports (2026-12-25, `pavello.py`): planta d'OpenStreetMap i Catastro (1575501DG7017N, part 11), volta
  i ràfecs del LiDAR de l'ICGC, plaques solars de l'ortofoto. Façanes segons vistes públiques de Google Maps, que no es
  desen al repositori. **Provisional**: parets del costat de l'escola i de muntanya, i algunes obertures de l'entrada.
- Hospital (2026-12-25, `hospital.py`): planta del Catastro 1473424DG7017S part per part, alçades del LiDAR de l'ICGC i façanes amb dues captures de l'usuari i vistes públiques de Google Maps com a referència visual. Provisional: façanes interiors, ala corba i annexos del darrere. El solar enderrocat del costat de llevant (vistes de 2025) encara surt edificat.
- Can Llort (2026-12-25, `can_llort.py`, després de `patrimoni_heroes.py`): finestral amb relleu segons la fitxa 95566, planta del Catastro 1570015DG7017S, ràfec i carener del LiDAR, i façana (garatge, llosa, arrebossat) amb vistes públiques de Google Maps com a referència visual. Provisional: mitgeres, darrere i les armes de l'escut.
- Plaça de Vicenç Ferrer (2026-12-25, `placa_ferrer.py`): contorn i ortofoto (OpenStreetMap, ICGC), alçades del LiDAR i mobiliari mesurat amb vistes públiques de Google Maps. El mural és una composició pròpia de siluetes, no la fotografia real. Provisional: forma dels jocs i arbres.
- La Quadra (2026-12-25, `la_quadra.py`): planta del Catastro (1672337DG7017S), alçades del LiDAR i façana mesurada amb les fotos de l'usuari i vistes públiques de Google Maps. Els plafons de rajoles són dibuix propi. Provisional: darrere, mitgeres, interior de les terrasses, porta de la dreta i textos petits.
- Caseta de treure barques (2026-12-30, `caseta.py`): any, materials i maquinària de la fitxa 08035-57 dels Mapes de Patrimoni Cultural, coberta mesurada a l'ortofoto de l'ICGC (8,1 x 5,9 m) i façanes amb una foto de l'usuari i vistes públiques, només com a referència. Provisional: alçades (±0,2 m), paret de llevant, i la posició exacta de la pèrgola, el torn, l'àncora i les palmeres. Hi falten els arbres del voltant.
- Hotels de Garbí (2026-12-30, `hotels_garbi.py`): plantes del Catastro 1269201, 1269502, 1269503 i 1269504 (DG7016N) i d'OpenStreetMap, piscines i terrats de l'ortofoto, i façanes mesurades amb vistes públiques de Google Maps, només com a referència. Treu els edificis genèrics falsos de damunt de les piscines. Provisional: façanes del darrere, plantes baixes i nombre exacte d'habitacions.
- Caserna de la Guàrdia Civil i Tanatori Municipal (2026-12-30, `guardia_civil.py` i `tanatori.py`): plantes del Catastro 2378002DG7027N i 1473428DG7017S, ortofoto de l'ICGC i façanes mesurades amb vistes públiques de Google Maps, només com a referència. L'emblema de la caserna és un dibuix propi simplificat. Provisional: façanes del darrere, pati de la caserna i alçada dels murs del tanatori.
- Escorxador i torre de l'aigua (2026-12-30, `escorxador.py`, després de `herois2.py`): planta del Catastro 0767001DG7006N, ortofoto de l'ICGC i fitxes 08035-46 i 08035-141; façanes mesurades amb les fotos de les fitxes, només com a referència. Provisional: façana de ponent, finestres tapades pels arbres, cossos del fons i alçada de la torre.
- Ca l'Aleix Serra (2026-12-31, `aleix_serra.py`): planta del Catastro 1972225DG7017S, composició de la fitxa 96398 i façana mesurada amb les fotos de la fitxa i vistes públiques de Google Maps, només com a referència. El plafó de Sant Antoni és un dibuix propi. Provisional: alçades (±0,5 m), darrere i coberta.
- Cal Menuts i c. de Sant Josep, 16 (2026-12-31, `modernistes.py`): plantes del Catastro 1870209 i 1871319 (DG7017S) i composició i proporcions de les fitxes 96517 i 96340; una vista pública de Google Maps del c. de Jovara, només com a referència. Provisional: alçades (±0,4 m), darreres, ordre dels baixos i finestretes del c. de Jovara, relleus i forja.
- Can Dalmau (2026-12-31, `can_dalmau.py`): plantes del Catastro 2071122 i 2071101 (DG7027S) i composició i proporcions de la fitxa 96399, només com a referència. Deduït: el pavelló d'estiu és la parcel·la 2071101, perquè a les fotos la tanca del jardí uneix els dos edificis. Provisional: alçades (±0,4 m), façanes de l'interior, columnes i jardí.
- Can Galceran, Can Basart i Can Salvador (2026-12-31, `placa_ajuntament.py`): plantes del Catastro 1470438, 1570002 i 1571504 (DG7017S), composició de les fitxes 95564, 96133 i 95563 i façanes mesurades amb les fotos de les fitxes i vistes públiques de Google Maps, només com a referència. Provisional: façanes laterals i del darrere, pendent de les teulades, dibuix de l'esgrafiat i escultures.
- Capella de Sant Elm, Can Bartrina i Can Rodona (2026-12-31, `carrer_bartrina.py`): plantes del Catastro 1670119, 1670120 i 1670101 (DG7017S), composició de les fitxes 95907, 95565 i 95736 i façanes mesurades amb les fotos de les fitxes i vistes públiques de Google Maps, només com a referència. Deduït: la partió entre la capella i Can Bartrina es posa on es veu a les vistes, a 3 m de la del Catastro. Provisional: façanes del darrere, alçada de la torre i del campanaret, la cara del c. de l'Església de Can Rodona i les escultures.
- Can Quadras (2026-12-31, `can_quadras.py`, després de `patrimoni_heroes.py`): planta del Catastro 1670321DG7017S, composició de la fitxa 96248 i façanes mesurades amb les fotos de l'usuari i vistes públiques de Google Maps, només com a referència. Provisional: alçades del segon pis i de l'ampit, façana del jardí, i l'escut i la imatge, simplificats.
- Can Mainegre (2026-12-30, `can_mainegre.py`, després de `patrimoni_heroes.py`): planta del Catastro 1772601DG7017S, descripció de la fitxa 08035-21 i façanes mesurades amb la foto de l'usuari i vistes públiques de Google Maps, només com a referència. Provisional: cobertes, façana del darrere i alçades exactes.
- Club Nàutic Calella (2026-12-30, `club_nautic.py`): planta d'OpenStreetMap, careners, galeria, tendal i barques de l'ortofoto, i façanes mesurades amb la foto de l'usuari i vistes públiques de Google Maps, només com a referència. Provisional: façanes de ponent i de mar, coberts del costat i nombre de barques.
- Mas Salvador de Capaspre (2026-12-30, `mas_salvador.py`, després de `herois2.py`): planta del Catastro 08035A00700042, descripció de la fitxa 08035-7, vessants de l'ortofoto i façana principal treta de la foto de l'usuari, només com a referència. Provisional: façanes del darrere i de llevant, alçada de la torre i vegetació.
- Convent dels Agustins (2026-12-30, `sant_agusti.py`, després de `herois2.py`): planta del Catastro 2378001DG7027N, descripció de la fitxa 08035-16 i façanes mesurades amb la foto de l'usuari i vistes públiques de Google Maps, només com a referència. Provisional: façanes de llevant i de migdia del convent, finestres i posició dels arbres.
- Can Marrè (2026-12-30, `can_marre.py`, després de `patrimoni_heroes.py`): planta del Catastro 1672713DG7017S, composició de la fitxa 08035-41 i façana mesurada amb la foto de l'usuari i vistes públiques de Google Maps, només com a referència. Provisional: alçades (±0,4 m), façana lateral i del darrere, forja i relleus.
- La Banda del Mar (2026-12-30, `banda.py`): planta d'OpenStreetMap (via 652166796, «Llar dels pescadors») i façanes de terra i de mar mesurades amb la foto de l'usuari i vistes públiques de Google Maps, només com a referència. Pintura del 2014, sense escrostonar. Provisional: paret de ponent, terrassa coberta, teulada i les paraules sota l'arc del rètol de mar (se n'han caigut lletres; es dedueixen del nom d'OpenStreetMap).
- Casa del Turisme i Can Saleta (2026-12-25, `casa_turisme.py`): plantes del Catastro (1575501DG7017N, parts 7 a 9, i
  1473401DG7017S, part 2), alçades del LiDAR de l'ICGC i façanes segons dues captures de l'usuari i Street View, que no es desen al
  repositori (mides ±0,3 m). Substitueix la Can Saleta de `polish_heroes.py`. **Provisional**: darrere i cantó de
  ponent dels dos edificis i la tanca del pas que els separa. El vinil de l'aparador és un disseny propi.
- Can Saleta i Can Salvador de la Plaça (2026-12-17, `polish_heroes.py`): descripcions de les fitxes de
  patrimoni de la Diputació (patrimonicultural.diba.cat: Can Saleta, node 96129; Can Salvador, node 95563)
  i plantes d'OSM. Colors i proporcions aproximats: **provisional** fins tenir fotos frontals.
- Antiga Biblioteca Costa i Fornaguera i Escola Bressol El Carrilet (2026-12-31, `carrilet.py`): planta del Catastro 1976601DG7017N, composició de la fitxa 96402 i façanes mesurades amb vistes públiques de Google Maps (c. de Sant Jaume, de Llobet i Guri i de Valeri Saleta), només com a referència. El cos central fa uns 12 m fins al ràfec; el model antic en feia 9,4. Deduït: els cossos baixos del darrere, que es veuen des del carrer però no surten al Catastro. Provisional: façanes del pati, límit de llevant del pati, escut, retolació i alçades (±0,4 m).
- Refugi antiaeri de la Granja (2026-12-31, `refugi_granja.py`): lloc i descripció de la fitxa 08035-185 de la Diputació; composició i mides de vistes públiques de Google Maps (febrer de 2025), només com a referència. Provisional: mides (±0,4 m), fons del marge, vegetació i text del faristol. L'interior no s'ha modelat. El relleu del joc no té el tall del marge: la roca s'hi afegeix a sobre.
- Hotel htop Jadhe (2026-12-31, `hotel_jadhe.py`): planta del Catastro 1273301DG7017S, piscina i carrers d'OpenStreetMap i composició de vistes públiques de Google Maps (2025), només com a referència. El Catastro i OpenStreetMap el col·loquen amb uns 11 m de diferència: la posició (al mig) és deduïda. Provisional: alçades (±1 m), planta baixa, terrassa, coberta i cos de serveis.
- Benzinera de la N-II (2026-12-31, `benzinera.py`): plantes del Catastro 1170702DG7017S i mides de vistes públiques de Google Maps (2023 i 2025), només com a referència. Rètols amb text propi, sense logotips, i preus inventats. Provisional: túnel de rentat, casa del darrere i cantó de llevant de la marquesina.
- Policia Local (2026-12-31, `policia.py`): planta d'OpenStreetMap (via 297844480) i composició i proporcions de quatre fotos de l'usuari (`policia*`, `comissaria-policia-local-web`), només com a referència. L'escut del rètol no es reprodueix i el text del plafó informatiu són ratlles. Provisional: alçades (±0,4 m), darrere, façana de ponent i coberta.
- Policia Local (model antic) i entrada de la fàbrica (2026-12-17): referència visual a les fotos de l'usuari `fabrica*.jpg/png`,
  `policia*.jpg/png` i la captura de mapa `policia local mapa.png` (no s'han copiat píxels). Model **provisional**:
  proporcions i colors aproximats; l'escala metàl·lica exterior encara no hi és.
- Capella de Sant Elm (Sant Quirze i Santa Julita) i Can Bartrina (2026-12-17, `polish_heroes.py`, secció 5):
  fitxes de patrimonicultural.diba.cat (capella, node 95907; Can Bartrina, node 95565) i plantes del Catastro
  INSPIRE (refs 1670119DG7017S i 1670120DG7017S). Capella: nau única, façana a C. Francesc Bartrina amb portal
  de mig punt dovellat, fornícula amb els sants, coronament esglaonat i espadanya; tres finestres de mig punt al
  lateral de C. Jovara. Can Bartrina: PB + 1 pis, façana simètrica de 3 crugies amb portal dovellat, escuts,
  finestra conopial i mènsules; esgrafiat de carreus; torre de 4 plantes amb terrat i mènsules de matacà.
  **Provisional**: colors i posició de la torre (la fitxa no diu a quin costat és) fins tenir fotos.
- Altres retocs de `polish_heroes.py`: cornisa del campanar de l'església tancada per sota (es veia com una llosa
  solta) i placa de l'Ajuntament Vell redibuixada (`ajuntaments.vell_texture`).
- Localitzacions de patrimoni que es veien genèriques (`patrimoni_heroes.py`, s'executa després de
  `polish_heroes.py`): cada edifici surt de la fitxa de patrimonicultural.diba.cat i de la parcel·la del Catastro
  (taula `SPECS`: node de la fitxa, referència cadastral, carrer de la façana, alçada, coberta i pintor de la
  façana). Les parets que donen al carrer porten la façana dibuixada; les mitgeres, color llis. Tanda 1
  (2026-12-17): Ca l'Aleix Serra (96398), Cal Menuts (96517), Can Pedemonte / c. Sant Josep 16 (96340) i
  Can Dalmau (96399). **Provisional** (columna `prov` de SPECS): colors i alçades de planta fins tenir fotos.
  Tanda 2 (nucli antic): Can Galceran (95564), Can Basart (96133), Can Llort (95566, només el finestral és
  segur), Can Rodona (95736) i Can Quadras amb la capelleta (96248). Les plantes noves es retallen per no
  trepitjar cap altre edifici singular.
  Tanda 3: Can Mainegre (96136) i Can Marrè (96400). Can Liro / Museu-Arxiu (95975) ara surt de `museu_arxiu.py`.
  Tanda 4 (2026-12-22): recinte de l'Escola Pia de Calella (tanca, mural i murs; els edificis són a
  `escola_pia.py`). Antiga Biblioteca Costa i Fornaguera, avui Escola Bressol El Carrilet
  (96402): substitueix el `Heroi_Biblioteca` de `herois2.py` (un sol bloc de 7 m) per un cos central de dues
  plantes amb el pòrtic de tres arcs i dues ales d'una planta (`Heroi_BibliotecaAlaO/AlaE`, triades amb `pick`).
  Façanes, colors i pinacles de terracota de les ales segons dues fotos de Street View de l'usuari (2017 i 2023),
  que no es desen al repositori. Provisional: les parets que no surten a les fotos i el cos baix amb pavelló de llevant.
  Opcions noves de SPECS: `pick`, `all_facades` (totes les parets amb façana), `street_d` (façana
  reculada darrere un pati o un mur), `px` (menys píxels per metre en façanes molt llargues), `main_full`,
  `roof_color`, `ov` (ràfec), `ridge_long` (carener al llarg d'una ala) i `finial` (pinacle a l'extrem del carener).
- Fàbrica Llobet-Guri (2026-12-22, `llobet_guri.py`): planta del Catastro (1876601/1876602/1876603DG7017N i
  2179002DG7027N), alçades absolutes del LiDAR de l'ICGC (ràfec 22 m, carener 26,8 m, nau del darrere 30 m, torre
  32,3 m, xemeneia 51,4 m), cobertes i pati de l'ortofoto ICGC 2025 i fitxa 96447 de la Diputació. Façanes segons
  les fotos de l'usuari, que no es desen al repositori. El terreny de sota surt de
  `blender/data/relleu/lidar_llobet_guri.json`. **Provisional**: façana de muntanya, finestres del pati i de l'ala
  del Carrilet més enllà del primer tram, i annexos de la sala de calderes (no surten a cap foto).
- Escola Pia de Calella (2026-12-22, `escola_pia.py`; fitxa 96172, l'antiga «Escola Lestonnac» de locations.json, C. Sant
  Pere 120 a OSM, 12 a la fitxa): planta del Catastro (1974201DG7017S), alçades absolutes del LiDAR de l'ICGC (ràfec
  22,2 m, carener 23,7 m, església 24,4 m, terrats dels claustres 15,9 i 16,9 m) i cobertes de l'ortofoto ICGC 2025.
  Façanes de Sant Pere, de mar i de Sant Jaume segons les fotos de l'usuari, que no es desen al repositori. L'ala de
  llevant porta un footprint amb `slot`: el nivell no dibuixa el volum genèric de sota i la resta de la ciutat no canvia.
  **Provisional**: arcs i finestres dels claustres, façana de llevant, ala de llevant i lletra del rètol.
- Museu-Arxiu Municipal, Can Liro (2026-12-23, `museu_arxiu.py`; fitxa 95975, C. Escoles Pies 36): planta del Catastro
  (1570027DG7017S), alçades absolutes del LiDAR de l'ICGC 2021-2023 (ràfecs a 9,5 i 9,7 m sobre el mar i carener fins a
  11,5 m; el carrer és a 4,8 m), cobertes, plaques solars i pati de l'ortofoto ICGC 2025 (CC BY 4.0). Façana segons les fotos
  de la fitxa de la Diputació, que no es desen al repositori. Rètol amb la lletra UnifrakturMaguntia (llicència OFL, a
  `fonts/`). Porta un footprint amb `slot`. **Provisional**: façana i murs del pati, palmera, lletra exacta del rètol i
  posició de les obertures (±0,4 m). No hi són la pancarta d'exposicions, els cables ni els fanals municipals.

## Quan s'afegeix un edifici singular

Cal apuntar-lo també a `public/data/locations.json` (amb `ownFootprints` i, si és gran, `photoPoints`) i a `src/data/zones.ts`.
Sense això la foto no el reconeix i es queda gris.
- Entrada de l'escola El Far (2026-12-30, `llobet_guri.py`, `school_entrance`): mur blau amb l'emblema, escala i cap de la pèrgola, mesurats amb vistes públiques de Google Street View (febrer de 2025), que no es desen al repositori. L'emblema és dibuix propi per codi i la lletra és Caveat Brush (llicència OFL, a `fonts/`). La façana de Sant Pere passa de 15 a 17 grups de finestres, el pas real mesurat (5,35 m). La plaça del davant (placa del bombardeig, mur baix, mural, graons) és a `src/world/MurielCasalsSquare.ts`. Provisional: mides ±0,2 m, cara del darrere del mur blau i el que hi ha passada la porta.
- Entrada del Museu del Turisme (2026-12-31, `llobet_guri.py`, `museum_entrance`): porxo sota la terrassa, paret de benvinguda, porta de vidre amb marc groc, racó de la porta blanca, pilar i plafó, mesurats amb vistes públiques de Google Street View (febrer de 2025) i fotos de l'usuari, que no es desen al repositori. El terra del davant es rebaixa a `src/world/terrainPatch.ts` (`MUSEU_HEIGHTS`), que ha de coincidir amb la taula del principi del script. Provisional: mides ±0,2 m, lletra del plafó (Inter, semblant), text menut taronja (ratlles), adhesius i interior (no hi és).
