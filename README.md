# Foto-Film Calella 3D

Videojoc d'exploració urbana i fotografia en 3a i 1a persona ambientat a una reconstrucció tridimensional de **Calella** (Maresme), desenvolupat amb **Vite + TypeScript + Three.js**.

---

## 1. Estructura de carpetes i mapa de fitxers

Estructura real del repositori (els noms amb sufix de versió com `main-v10.ts` eren de la plantilla inicial i ja no s'usen):

```text
fesfotosacalella/
├── CLAUDE.md, README.md, index.html, package.json, tsconfig.json, vite.config.ts
├── .github/workflows/deploy.yml   ← publicació a GitHub Pages
├── blender/                       ← generadors del nivell (Python + Node)
│   ├── build_calella_level.py     ← nivell sencer (npm run build:level)
│   ├── split_level_zones.mjs      ← divideix el nivell en zones amb Draco
│   ├── catastro_inspire.py, terrain_real.py, osm_landscape.py, tree_species.py,
│   │   street_furniture.py, facade_atlas.py   ← edificis, relleu, paisatge i façanes
│   ├── build_photographer.py, build_street_lamps.py, build_street_names.py,
│   │   build_carrilet_stops.py    ← protagonista, fanals, noms de carrers i parades
│   ├── check_street_collisions.py ← comprova que cap carrer quedi tallat
│   ├── heroes/                    ← edificis singulars (hero assets)
│   └── data/                      ← OSM, Catastro, relleu i fonts
├── public/
│   ├── data/                      ← locations.json, street_lamps.json, street_names.json
│   ├── draco/                     ← descodificador Draco
│   └── models/                    ← calella_level.json, calella_terrain.bin, calella_collision.bin,
│                                     calella_heroes.glb/.json, photographer.glb i zones/
├── docs/                          ← dossiers, guia d'estil, referències i captures de cada canvi
└── src/
    ├── main.ts                    ← arrencada i lligam de tots els sistemes
    ├── types.ts, vite-env.d.ts
    ├── Engine.ts, CalellaLoader.ts, EnvironmentController.ts
    ├── PlayerController.ts, TouchControls.ts, AvatarBuilder.ts, PhotographerModel.ts
    ├── CameraSystem.ts, PhotoEvaluator.ts, PhotoLab.ts, PhotoLabSettings.ts
    ├── PhotoStore.ts, ProfileStore.ts, AlbumView.ts, CustomizationManager.ts
    ├── FotofilmHQ.ts, FotofilmOffice.ts, CommunityGallery.ts, ExhibitionsManager.ts
    ├── NpcCrowdSystem.ts, MultiplayerBotsSystem.ts, LivingWorldEvents.ts, CarriletSystem.ts
    ├── audio/                     ← so ambient i música (CitySoundscape, MusicPlayer…)
    ├── mobility/                  ← a peu, corrent, bici i patinet
    ├── shop/                      ← sala de l'Associació FFC (Llobet-Guri) i catàleg d'articles
    ├── style/                     ← estil low-poly, cel i postprocessat
    ├── tutorial/                  ← tutorial per capítols (TutorialSteps.ts = passos)
    ├── world/                     ← CityZones (zones i LOD), StreetLamps, StreetNamesLayer, ArrivalZones
    └── ui/
        ├── hud/                   ← GameHud, mapa (MapData, MapRenderer), Viewfinder, CameraHud
        ├── guide/                 ← Quadern del fotògraf
        └── CharacterSheet.ts, ScreenFade.ts, LazyModule.ts
```

---

## 2. Posar en marxa en local

`tsconfig.json` i el descodificador Draco (`public/draco/`) ja són al repositori.

```bash
npm ci
npm run dev        # servidor de desenvolupament
npm run build      # comprovació de tipus (tsc) i compilació de producció
```

En mode desenvolupament hi ha `window.__ffc` a la consola per fer proves i captures automàtiques.

---

## 3. Generar la Calella 3D real des de Blender (`public/models/zones/`)

El nivell ja ve generat a `public/models/` (zones amb Draco + dades de joc). Per regenerar-lo:

```bash
pip install bpy shapely pillow numpy        # Blender 5.x com a mòdul Python (o fes servir `blender --background --python`)
npm run build:level                         # blender/build_calella_level.py + blender/split_level_zones.mjs (zones i Draco)
```

**Què fa `blender/build_calella_level.py`** (estil low-poly càlid: facetes planes, teules de terracota, façanes crema):

- **Dades**: `blender/data/calella_osm.osm` (OpenStreetMap) i `blender/data/buildings_mapa1..4.geojson` (edificis amb plantes de Garbí i el Far). Les alçades de referència surten de `public/data/locations.json`.
- **Terreny** procedural en graella de 15 m: platja plana, pendent suau del nucli, turons terra endins i el Capaspre (Far a ~50 m i Les Torretes a ~72 m) amb penya-segat i roques facetades.
- **Costa i mar**: línia de costa a partir de les platges d'OSM, mar turquesa facetat i escuma a la vora.
- **Edificis**: footprints d'OSM/geojson (amb patis interiors) + farciment procedural d'illes al llarg dels carrers. Teulades a quatre aigües de teula o terrats amb ampit; façanes amb textures estilitzades per tipologia (nucli antic, modernista, noucentista, postguerra, bloc turístic, contemporani, industrial) segons l'any i l'ús del Catastro, planta baixa amb portes i botigues cap al carrer i finestres que s'encenen de nit: vegeu [docs/facanes.md](docs/facanes.md).
- **Carrers** (asfalt, carrers de vianants i camins de terra), **via del tren R1** (balast, rails, travesses i portal del túnel), **Passeig Manuel Puigvert** (terra de sauló, quatre fileres de plàtans, bancs i parterre: traçat a `blender/passeig_arbrat.py`, peces a `src/world/PasseigGarden.ts`; la balustrada de 1925 i les tanques de la via tenen el traçat a `blender/passeig_puigvert.py` i el dibuix a `src/world/PasseigRailings.ts`), pins als parcs i turons.
- **Edificis singulars**: Far de Calella, Les Torretes, campanar de Santa Maria, xemeneia de la Llobet-Guri, torres d'aigua del Mercat i de l'Escorxador i Caseta de treure barques.

**Sortides** (a `public/models/`):

| Fitxer | Contingut |
| :--- | :--- |
| `zones/zone_<i>_<j>.gltf` | Zona de 1.250 m: terra, carrers, via, arbres, mar i caixes LOD dels edificis (Draco). |
| `zones/zone_<i>_<j>_edificis.gltf` | Façanes i cobertes detallades de la zona, en cel·les de 312,5 m (Draco). |
| `zones/zone_comu.gltf`, `zones/tex/` | Fanals del GLB (es carreguen d'entrada) i textures de façana compartides per totes les zones. |
| `zones/zones.json` | Índex: rectangle de cada zona i cel·la LOD i mida dels fitxers. |
| `calella_level.json` | Metadades: graella del terreny i de col·lisions, eix de la via R1 (`railPath`) i línia de costa (`coastline`) en coordenades Three.js. |
| `calella_terrain.bin` | Alçades del terreny (Int16, cm). `CalellaLoader.getGroundHeight(x, z)`. |
| `calella_collision.bin` | Màscara de bits (1 m) d'edificis, mar i via. `CalellaLoader.isBlocked(x, z)`. |

El jugador camina sobre el terreny i no travessa edificis gràcies a `PlayerController.setWorldQuery(loader)`. Els materials es diuen `Calella_<Nom>` (p. ex. `Calella_Llum_Calida`, `Calella_Facana_Crema`, `Calella_Mar`) perquè el sistema d'estil els pugui reconèixer (fanals i far que s'encenen de nit, paviment mullat...).

**Edificis reals amb el Catastro**: el ZIP de Calella (`blender/data/catastro/A.ES.SDGC.BU.08035.zip`, codi Catastro 08035) ja és al repo: 8.791 volums amb la planta i les plantes reals; només queden ~110 edificis procedurals fora del municipi. Per actualitzar-lo:

1. Descarrega de nou el ZIP: https://www.catastro.hacienda.gob.es/INSPIRE/Buildings/08/08035-CALELLA/A.ES.SDGC.BU.08035.zip
2. Desa'l, sense descomprimir, a `blender/data/catastro/` (substitueix l'anterior).
3. `npm run build:level`.

`blender/catastro_inspire.py` llegeix `buildingpart.gml` (plantes sobre rasant de cada volum) i `building.gml` (any de construcció i ús), converteix d'UTM 31N (EPSG:25831) a lat/lon sense dependències i substitueix els edificis d'OSM que hi coincideixen (n'hereta el nom, p. ex. l'església). Dins el municipi s'apaga el farciment procedural i la façana es tria per l'època i l'ús reals ([docs/facanes.md](docs/facanes.md)). Comprovació ràpida: `python blender/catastro_inspire.py`. Atribució: «© Dirección General del Catastro».

**Alçàries, teulades i color de coberta reals per blocs (LiDAR ICGC)**: als blocs de `blender/data/icgc/blocs.json` (de moment el pilot `pilot_muriel_mercat`, Plaça de Muriel Casals → Mercat), cada volum del Catastro fa servir l'alçària del ràfec mesurada amb el model d'alçàries LiDAR 1 m 2021-2023 de l'ICGC, la forma de la coberta (terrat, dues aigües amb la carena orientada com la real, o quatre aigües) i el color del terrat o la teula de l'ortofoto 25 cm 2025 (6 colors de coberta, `blender/lidar_roofs.py`). Els volums petits sense prou mesura (< 25 m²) van amb terrat. Fora dels blocs, tot segueix igual (plantes del Catastro × 3,1 m). Per afegir un bloc nou:

1. Afegeix-lo a `blender/data/icgc/blocs.json` (bbox en UTM 31N, EPSG:25831) i executa `python blender/icgc/export_footprints.py <bloc>`; puja el resultat al repo.
2. En una pestanya oberta a https://geoserveis.icgc.cat/ (l'entorn de build al núvol no hi arriba), carrega `blender/icgc/extract_roofs_browser.js` a la consola i crida `await extractRoofs('<bloc>', '<URL raw de <bloc>_plantes.json>')`. Desa el resultat com a `blender/data/icgc/<bloc>_teulades.csv` (mateix format que el pilot).
3. `npm run build:level` i `python blender/check_street_collisions.py`.

Atribució: «ICGC, Model d'alçàries LiDAR 1 m 2021-2023 i Ortofoto 25 cm 2025 (CC BY 4.0)». Captures abans/ara a `docs/captures-teulades-lidar/`.

**Relleu real del terreny**: `blender/terrain_real.py` substitueix el terreny inventat per l'alçada real (graella de 10 m):

- **Corbes de nivell MDT02** (pas de malla 2 m, corbes cada 5 m; CNIG/IGN i CCAA, CC BY 4.0) a `blender/data/relleu/mdt02_corbes_finestra1/2.geojson`, exportades de topoexport.com en EPSG:25831. Cobreixen el Capaspre (Far) i del nucli antic fins a la Platja Gran. Entre corbes s'interpola resolent l'equació de Laplace (rampes suaus, sense les terrasses planes d'un TIN).
- **ALOS AW3D30** (© JAXA) a `blender/data/relleu/alos_aw3d30_calella.tif` per al nord (Parc Dalmau, Mas Salvador). És un model de superfície: se'n resta el biaix mesurat contra les corbes (~6 m) i se suavitza.
- Fora d'aquestes zones (Les Torretes, extrems) es manté el terreny procedural, fos suaument a les vores; el mar i la línia de platja també.

Edificis, carrers, via, arbres, col·lisió (`calella_terrain.bin`) i el Far s'assenten automàticament sobre aquest relleu. Dependències extra del generador: `pip install scipy pyproj rasterio`. Sense la carpeta `relleu/` el generador torna al terreny procedural.

**Càrrega per zones i LOD** (`src/world/CityZones.ts`): en arrencar només s'espera la zona on apareix el jugador (la de la seu, ~1,3 MB); la resta arriba en segon pla amb el joc ja en marxa, primer el terra i les caixes de totes les zones (lleuger) i els edificis detallats quan el jugador s'hi acosta. Cada cel·la de 312,5 m mostra els edificis detallats a menys de 300 m (comptant l'alçada de la càmera) i una caixa simple per edifici més enllà (un sol material amb color per vèrtex). El zoom del visor divideix la distància: amb el teleobjectiu des de Les Torretes o el Far el poble torna a sortir amb detall. Si no hi ha `zones/zones.json`, el joc encara llegeix el format antic `calella_base.glb`.

**Edificis singulars més lleugers**: després de `blender/heroes/export_heroes.py` (i `reseat_heroes.py`) executa `node blender/heroes/optimize_heroes.mjs`: passa les textures a JPEG i treu les repetides (2,48 MB → 0,81 MB).
**Carrers, fanals i zona blava** (`blender/street_furniture.py`, cridat des de `build_calella_level.py`): asfalt gris `#6A6C70`, voreres `#C2BDB3` i una vorada clara a la vora de cada calçada. Els fanals es col·loquen al generador, on es coneix l'amplada real de cada via: els de peu van a la vorera a 0,7 m de l'asfalt i mai dins de cap calçada; si no hi ha vorera, es pengen de la façana. Es desen a `public/data/street_lamps.json` (`spots`) i `src/world/StreetLamps.ts` els dibuixa tal qual. La **zona blava** és simulada (OSM no té l'aparcament al carrer de Calella): places en cordó de 2,2 × 5 m a la vora dels carrers urbans, fora de cruïlles, amb línies blaves, parquímetres i cotxes aparcats (que bloquegen el pas). Les excepcions de cada carrer (cotxes, arbres, fanals i voreres) són en una sola llista, `blender/data/normes_carrers.json`: vegeu [docs/normes_carrers.md](docs/normes_carrers.md).

L'script antic `blender/build_city_glb.py` es manté per a qui vulgui importar capes manualment amb Blosm/BlenderGIS.

---

### 3.1. Protagonista modelat a Blender (`photographer.glb`)

El fotògraf/a jugable es genera amb `blender/build_photographer.py` (low-poly, ~1.400 cares, 161 KB amb Draco):

```bash
pip install bpy                 # Blender com a mòdul (o bé: blender -b -P blender/build_photographer.py)
npm run build:character         # genera i comprimeix public/models/photographer.glb
```

* **Esquelet i animacions**: `Idle`, `Walk`, `Run`, `Crouch`, `CrouchWalk`, `Jump`, `Photo` (alça la càmera a l'ull), `Wave` (posat «salutació») i `Think` (posat «pensatiu»).
* **Peces personalitzables com a malles separades**: `Top_*`, `Pants_*`, `Shoes_*`, `Hair_*`, `Hat_*`, `Glasses_*`, `Face_*`, bosses, `Tripod` i `Strap`; les que canvien amb el cos porten sufix `_m`, `_f` o `_n`.
* **Materials amb nom fix** (`M_Jacket`, `M_Pants`, `M_Skin`, `M_Hair`, `M_Backpack`...) que `src/PhotographerModel.ts` recoloreix segons el Full del personatge.
* La càmera equipable (cos, objectiu, filtre, para-sol, flaix) continua generada per codi (`buildCameraMesh`) i s'enganxa a l'os `Camera` (o a la mà dreta si és el mòbil). Mentre el GLB carrega es mostra l'avatar procedural d'`AvatarBuilder.ts`.

### 3.2. Fanals i llums de nit (`street_lamps.json`)

```bash
npm run build:tutorial          # blender/build_tutorial_sector.mjs → public/models/tutorial/ (l'espai del tutorial; `npm run build` ja l'executa)
npm run build:lamps             # blender/build_street_lamps.py → public/data/street_lamps.json
```

* **Fanals reals**: els 50 nodes `highway=street_lamp` d'OpenStreetMap es col·loquen a la seva coordenada exacta.
* **Resta de carrers**: `src/world/StreetLamps.ts` reparteix fanals al llarg dels traçats OSM. Si la façana és a menys de 5,5 m de l'eix, el fanal va penjat a la paret amb un braç (nucli antic); si no, de peu a la vorera. La graella de col·lisions del nivell garanteix que cap fanal quedi dins d'un edifici.
* **Model**: «Fanal del nucli antic» del full `docs/referencies/full_mobiliari_i_accessoris_urba.png` (peu de fosa, fust negre, llanterna de quatre vidres).
* **Encesa**: lligada a la transició de l'`EnvironmentController` (65 % al capvespre, 100 % de nit), per barris i en onades. Rendiment: InstancedMesh per sectors de 250 m, taca de llum additiva a terra i només 8 PointLights reals que segueixen el jugador.
* Limitació: on l'extracte d'OSM no té el carrer, no hi ha fanals (no s'inventen).
* Captures: `docs/captures-fanals/`.

## 4. Controls i dreceres del joc

| Tecla / Botó | Funció |
| :--- | :--- |
| `W A S D` / Fletxes | Caminar (`Shift` córrer, `Ctrl` ajupir-se, `Espai` saltar) |
| `B` / Menú → Mobilitat | Obre **Vehicles i mobilitat** per triar com et mous (`1`-`4`): **a peu, corrent, patinet o bicicleta** (al patinet i la bici, `W`/`S` acceleren i frenen, `A`/`D` giren, `Shift` pedala fort). Al mòbil, botó al costat del joystick. Per fer fotos baixes i el vehicle queda aparcat; tornes a pujar en sortir del Modo Foto o caminant fins a ell |
| Quadern (`Q`) → Rutes i llocs | Una pàgina per localització de `locations.json` amb **una via proposada** per arribar-hi des de la seu (a peu, bici o Carrilet, parada més propera, desnivell) i per fer la foto (consell, objectiu, llum i clima). És una proposta, no l'única manera. «◆ Marcar al mapa» la fixa com a objectiu |
| Inici i tutorial | En obrir el joc es tria «Tutorial» o «Jugar». El tutorial té cinc capítols (aconseguir punts, personatge, desplaçar-se, Associació FFC, mode foto i la resta). Cada missatge surt al mig de la pantalla i passa al següent quan es fa l'acció; mentrestant, la resta queda bloquejada. «Saltar capítol» i «Saltar-ho tot» hi són sempre. Es desa per on anaves i es repeteix des del Quadern → Tutorial |
| Arribada i destí al mapa | Cada localització té un **radi d'arribada** (`arrivalRadiusM` a `locations.json`, 35–100 m segons la mida de l'edifici o l'espai; lògica a `src/world/ArrivalZones.ts`): compta que hi has arribat quan ets al carrer o la plaça de davant. Al minimapa i al mapa gran el destí és un ◆ groc gran amb anella i la seva zona d'arribada (cercle discontinu); a dins, la distància diu «Hi ets». El protagonista és una **fletxa verda** que apunta cap on camina (també de lateral o enrere) i un con suau mostra cap on mira |
| `R` (al carrer) | **Recordatori**: ensenya el text de l'encàrrec i què et falta (9 segons, o fins que tornes a prémer `R`) i ressalta 3 segons el senyal groc del destí. Si queda fora de la vista, una fletxa diu cap a on girar-se. Al mòbil, tocar la targeta de l'objectiu |
| `V` | Canviar entre vista en **3a persona** i **1a persona** (sense HUD de càmera). Dins del **Modo Foto** gira la càmera entre **horitzontal** i **vertical** |
| `F` | Entrar / sortir del **Modo Foto**. El visor surt per defecte amb guia dels terços, contorn negre i format 4:3 (o «Tot l'espai»). A sobre del quadre es veu quina càmera portes; a sota, el HUD propi de cada càmera (mòbil, compacta en mode S, rèflex en mode M amb fotòmetre), sense tapar mai la imatge |
| Objectius (Modo Foto) | Amb 🔒 segons la càmera i el material: el mòbil fa 1× i 2× (24–50 mm), la compacta té zoom integrat fins a 85 mm, la rèflex fa servir els objectius comprats a la botiga o prestats. Clicar un 🔒 diu què cal fer |
| Botó dret · Rodeta (Modo Foto) | El **botó dret** passa al mode següent (objectiu o zoom, obturació, obertura, ISO i enfocament) i la **rodeta** en canvia el valor: amunt, més zoom, més llum o enfocar més lluny. En obrir el visor sempre comença per l'objectiu. Amb teclat, `R` i `−` / `+`; també amb clic a ◀ ▶. Els controls que la càmera no permet surten com a **AUTO** i se salten (mòbil: zoom i exposició; compacta: zoom, obturació i ISO; rèflex: tot, amb profunditat de camp real) |
| `1`-`9` (Modo Foto) | Anar directament a un objectiu, del `12 mm` al `200 mm` |
| `Tab` (Modo Foto) | Passa al dial següent, com el botó dret |
| `B` · `O` · `I` · `E` (Modo Foto) | Van directes a o**B**turació, **O**bertura, **I**SO i **E**nfocament. Al carrer, `B` i `O` continuen sent Mobilitat i música |
| `Shift` (Modo Foto) | Mantenint-lo premut, el ratolí mou l'enquadrament encara que es vegi el cursor; amb les fletxes, també |
| `X` (Modo Foto) | Opcions del visor en un panell lateral amb ✕ (guia, contorn, quadre, format, horitzontal o vertical). El quadre s'encongeix per no quedar tapat |
| `Enter` / Clic | Disparar fotografia |
| `T` (Modo Foto) | Marcar monument a distància amb teleobjectiu (`85 mm` / `200 mm`) |
| `H` | **Associació FFC** (entregar fotos; des del Modo Foto desmunta la càmera i obre el taulell, Email amb 1 emblema, certàmens, galeria i accés al catàleg si ets a la seu) |
| `K` (al carrer) · `A` (amb una pantalla oberta) | **Avatar** (aparença i equip fotogràfic). Al carrer, `A` és caminar cap a l'esquerra |
| `Q` | **Quadern**: encàrrecs (en curs, et falten i fets), curs, progrés, medalles i natura |
| Creuar la porta del rètol «Associació» | Entrar a la sala de l'**Associació FFC**, a la Llobet-Guri. Per sortir, tornar a trepitjar el llindar. Cap tecla |
| `L` (dins l'Associació) | **Catàleg d'articles**, obert a la peça que mires: fletxes per triar, `Tab` canvia de secció, `Enter` compra o equipa, `L` o `Esc` tanca |
| `U` | **Configuració · So i música** |
| `O` (al carrer) | Apaga i encén la música de Spotify. Si encara no n’hi ha, obre **Telèfon · Música** |
| `X` | **Configuració · Estacions i clima** |
| `M` | **Menú**. La lletra subratllada de cada pestanya de la barra és la seva drecera, i funciona des de qualsevol pantalla |
| `Esc` | Tanca la pantalla oberta. Sense cap pantalla, obre el **menú de pausa**, amb «Desar o sortir» i «Continuar» |
| `P` | **Plànol** de Calella (dins l'Associació no s'obre amb la tecla) |
| `T` | **Telèfon** (fotos, missatges de trobada, galeria i música) |
| `G` | **Grup / Multi** (bots fotògrafs, foto de grup i intercanvi temporal d'objectius) |
| `C` | **Carrilet** (viatge ràpid: les parades s’activen en arribar-hi caminant; des de qualsevol parada vas a l’instant a una altra d’activada) |

### So ambient i música (`src/audio/`)

* **Ambient posicional (Three.js `PositionalAudio`)**: el mar segueix la línia de costa real del nivell, gavines sobre la platja (de dia), murmuri, passes i terrasses a les places del nucli antic i al Mercat, el tren R1 (rodolament, «ta-tac» i botzina) lligat al comboi, ocells al Parc Dalmau, Passeig i Capaspre, grills de nit, i pluja, vent (més fort als miradors) i trons amb temporal de llevant. Reacciona a l'hora, el clima i l'estació d'`EnvironmentController`.
* **Sense mostres externes**: tots els sons es sintetitzen en temps real amb Web Audio (`ProceduralSounds.ts`), de manera que no hi ha llicències de tercers ni pes extra. Si algun dia s'hi afegeixen enregistraments, han de ser CC0 i cal citar-ne l'origen aquí.
* **Spotify (opcional), app 🎵 Música del mòbil del joc** (`MusicPlayer.ts`): reproductor oficial incrustat (Spotify Embed + IFrame API). Continua sonant amb el mòbil tancat o en una altra pestanya (el reproductor viu en un moll fix que no es mou del DOM). No cal registrar cap app ni Client ID. «Entrar a Spotify» obre la pàgina d'accés de Spotify i, en tornar, el reproductor es refà amb la sessió. La icona de música del marcador (o `O`) l'apaga i l'encén. Amb la sessió de Spotify iniciada al navegador se senten cançons senceres; sense sessió, mostres de 30 s. Mentre sona, l'ambient baixa al volum triat.
* Les preferències es desen al navegador (`localStorage` `ffc_so_i_musica`).

---

## 5. Prompt recomanat per continuar a Claude Code

> *«Llegeix `CLAUDE.md` i `README.md`. Verifica que `npm run build` compila sense errors de TypeScript, comprova que els fitxers de `public/draco/` estan copiats i ajuda'm a completar la interfície visual del Laboratori de retoc (`PhotoLab.ts`), l'Àlbum complet (`AlbumView.ts`) i la integració de `public/models/calella_base.glb`.*»

---

## 6. Atribucions cartogràfiques obligatòries

- Xarxa viària, parcs i topònims: `© OpenStreetMap contributors (ODbL)`.
- Geometria i alçades d'edificis: `Dirección General del Catastro (INSPIRE)`.
- Model d'elevacions i ortofoto base: `Institut Cartogràfic i Geològic de Catalunya — ICGC (CC BY 4.0)` / `IGN-CNIG`.
- Interior del Parc Dalmau: LiDAR 2021-2023 de l'ICGC (CC BY 4.0), Pla director del parc Dalmau (Ajuntament de Calella, 2015; plànol pres com a mesura, no copiat) i camins de `© OpenStreetMap contributors (ODbL)`. Es refà amb `python blender/build_parc_dalmau.py` i després `node blender/build_nature_catalog.mjs`. L'aspecte segueix fotografies públiques, només com a referència (cap foto copiada).
- Monument a la Sardana: fitxa 08035-153 dels Mapes de Patrimoni Cultural de la Diputació de Barcelona (cap foto copiada) i ortofoto de 2010 de l'ICGC.
- Traçat de la balustrada, dels plàtans i dels bancs del Passeig: ortofoto de 10 cm de 2010, `ICGC (CC BY 4.0)`. Descripció: fitxa 96403 dels Mapes de Patrimoni Cultural de la Diputació de Barcelona (cap foto copiada).
- Relleu del nivell: `MDT02 © CNIG / IGN i Comunitats Autònomes (CC BY 4.0)` i `ALOS World 3D 30 m © JAXA`.
