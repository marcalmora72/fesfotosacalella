# Guia d'Estil Visual — Blender, Pollo AI i Claude Code (`Foto-Film Calella 3D`)

Aquest document defineix l'estètica oficial **«3D Mediterrani Estilitzat a l'Hora Daurada»** (inspirada en *Lushfoil Photography Sim* i *Umurangi Generation*) perquè **Blender**, **Pollo AI** i **Claude Code (Three.js)** parlin exactament el mateix llenguatge visual.

---

## 1. Fulls de Referència Generats (al panell Studio)

Desa aquests fitxers dins `docs/referencies/` del teu projecte perquè **Claude Code** i **Blender** els tinguin sempre a mà:

1. **`full_personatge_protagonista.png`**: Turnaround complet (`FRONT`, `3/4`, `PERFIL`, `ESQUENA`) del protagonista amb jaqueta blau marí (`#1e3a5f`), pantalons pissarra (`#1e293b`), motxilla fotogràfica i kit d'equipament (`24 mm`, `50 mm`, `85 mm`, `200 mm`, barret de sol, boina i ulleres).
2. **`full_personatges_bots_i_calella.png`**: Alineació de 6 personatges secundaris i bots: Fotògrafa de carrer (`#0ea5e9`), Fotògraf d'arquitectura (`#d97706`), Fotògraf de natura (`#6366f1`), Ciclista de carretera, Pescador amb xarxa i Geganter tradicional.
3. **`full_localitzacions_hero_assets.png`**: Kit isomètric dels 6 *Hero Assets* principals: **Fàbrica Llobet-Guri**, **Església de Santa Maria i Sant Nicolau**, **Far de Calella**, **Les Torretes**, **Caseta de treure barques** i **Teatre de l'Orfeó Calellenc**.
4. **Vistes d'atmosfera**: `portada_fotofilm_calella_3d_v2.png`, `lloc_fabrica_llobet_guri.png`, `lloc_far_calella_roca_grossa.png`, `lloc_passeig_puigvert_fira.png` i `lloc_nucli_antic_nit_pluja.png`.

---

## 2. Configuració Exacta a Blender (per a `calella_base.glb` i Hero Assets)

### 2.1. Geometria i Escala
* **Base cartogràfica real**: Importa carrers, parcs i vies del tren R1 d'**OpenStreetMap** (Blosm / BlenderGIS), edificis del **Catastro INSPIRE** i relleu **LiDAR de l'ICGC** (enfonsant `-1.5 m` la base en pendents com el Capaspre).
* **Siluetes netes (*Low-to-Mid Poly*)**: Evita microdetalls sorollosos als edificis genèrics del Catastro; reserva els arcs, campanars, balustrades i teulades inclinades per als *Hero Assets*.
* **Origen i exportació**: Executa `blender/build_city_glb.py` perquè centri la malla a `(0, 0, 0)` i exporti `calella_base.glb` amb compressió **Draco (nivell 6)**.

### 2.2. Paleta de Materials (*Principled BSDF*)

| Material | Color Base (Hex) | Roughness | Metallic | Notes per a Blender / Three.js |
| :--- | :--- | :--- | :--- | :--- |
| **Façana crema / pedra clara** *(Llobet-Guri, Eixample)* | `#EFE5D1` | `0.82` | `0.0` | Textura plana o soroll molt suau, sense fotos deformades |
| **Pedra ocre / barroca** *(Església, Les Torretes)* | `#C9A472` | `0.85` | `0.0` | Ombra càlida als relleus i cornises |
| **Teulada de teula vermella** | `#B85A3A` | `0.78` | `0.0` | Contrast càlid sobre les façanes crema |
| **Blanc mediterrani** *(Far, Caseta de barques)* | `#F4F1EA` | `0.75` | `0.0` | Lleugerament trencat (mai `#FFFFFF` pur) |
| **Asfalt** (voreres `#A6A39D`) | `#78797C` | `0.7` | `0.0` | En pluja baixa `Roughness` a `0.12` per fer reflexos |
| **Mar Mediterrània** | `#0E7490` / `#0EA5E9` | `0.15` | `0.18` | Specular nítid per al reflex solar |
| **Pins i plàtans del Passeig** | `#2D5A36` / `#4A7C44` | `0.90` | `0.0` | Capçades facetades o suaus sense fulles alfa pesades |
| **Finestres nocturnes (Emissive)** | `#FDBA74` | `0.20` | `0.0` | `Emission Strength: 1.5 - 2.5` per a capvespre i nit |

### 2.3. Il·luminació i Color Management
* **Color Management**: `AgX` (o `ACESFilmic` equivalent a `THREE.ACESFilmicToneMapping` a `Engine.ts`).
* **Llum solar (Hora Daurada / Capvespre)**: Sol baix amb angle d'elevació entre `14°` i `22°`, color càlid (`#FFB35C` / `#FB923C`) per aconseguir ombres llargues sobre els carrers.
* **Llum d'emplenat (Cel)**: Blau fred suau (`#4A78A8` / `#FDBA74` al capvespre) per evitar ombres negres empastades.

---

## 3. Prompts per a Pollo AI (Imatge i Vídeo de Referència)

### 3.1. Per generar nous personatges o NPCs coherents
> Stylized 3D character turnaround sheet matching the exact Mediterranean indie game art style of Lushfoil Photography Sim and Umurangi Generation. Clean neutral warm-grey studio backdrop, warm golden hour rim light. Low-to-mid poly clean geometry, readable silhouettes. **[SUBJECT — e.g. Catalan sardanista dancer / Calella lifeguard / street photographer]**, front, 3/4, and back views.

### 3.2. Per animar la portada o escenes a Pollo AI (Imatge → Vídeo)
> Subtle living diorama motion: gentle Mediterranean sea waves shimmering at golden hour, soft breeze moving the pine trees and plane trees along Passeig Manuel Puigvert, the coastal R1 commuter train gliding smoothly along the tracks, warm lighthouse beam slowly rotating on the cliff. Keep camera steady with a very slow cinematic push-in.

---

## 4. Prompt per passar a Claude Code

Copia aquest missatge directament a **Claude Code** quan vulguis que ajusti els shaders, materials, personatges i il·luminació de Three.js seguint aquests fulls:

> *«Revisa els fulls de referència visual a `docs/referencies/` (`full_personatge_protagonista.png`, `full_personatges_bots_i_calella.png`, `full_localitzacions_hero_assets.png`) i `docs/guia_estil_blender_claude.md`. Aplica aquesta direcció d'art a `Engine.ts`, `EnvironmentController.ts`, `PlayerController.ts` i `MultiplayerBotsSystem.ts`: usa `ACESFilmicToneMapping`, ajusta la paleta de materials PBR (pedra crema `#EFE5D1`, teula `#B85A3A`, mar `#0E7490`), mantén les ombres llargues a l'hora daurada i millora la silueta dels avatars perquè coincideixin amb els fulls de personatge.»*
