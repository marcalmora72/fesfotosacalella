# Foto-Film Calella 3D

Videojoc d'exploració urbana i fotografia en 3a i 1a persona ambientat a una reconstrucció tridimensional de **Calella** (Maresme), desenvolupat amb **Vite + TypeScript + Three.js**.

---

## 1. Estructura de carpetes i mapa de fitxers

Descarrega del panell Studio només les **versions definitives** indicades a continuació i col·loca-les amb el nom final corresponent:

```text
fotofilm-calella-3d/
├── CLAUDE.md                     ← (CLAUDE-v3.md)
├── README.md                     ← (aquest fitxer)
├── index.html                    ← (index-v2.html)
├── package.json                  ← (package.json)
├── tsconfig.json                 ← (crear amb el bloc de l'apartat 2)
├── blender/
│   └── build_city_glb.py         ← (build_city_glb.py)
├── public/
│   ├── data/
│   │   └── locations.json        ← (locations-v2.json)
│   ├── draco/                    ← (copiar els fitxers del descodificador Draco)
│   └── models/
│       └── calella_base.glb      ← (generat des de Blender amb build_city_glb.py)
└── src/
    ├── main.ts                   ← (main-v10.ts)
    ├── types.ts                  ← (types-v6.ts)
    ├── Engine.ts                 ← (Engine-v2.ts)
    ├── CalellaLoader.ts          ← (CalellaLoader-v2.ts)
    ├── PlayerController.ts       ← (PlayerController-v3.ts)
    ├── CameraSystem.ts           ← (CameraSystem-v6.ts)
    ├── EnvironmentController.ts  ← (EnvironmentController-v2.ts)
    ├── PhotoEvaluator.ts         ← (PhotoEvaluator-v3.ts)
    ├── FotofilmHQ.ts             ← (FotofilmHQ-v2.ts)
    ├── CommunityGallery.ts       ← (CommunityGallery-v2.ts)
    ├── MultiplayerBotsSystem.ts  ← (MultiplayerBotsSystem-v2.ts)
    ├── CarriletSystem.ts         ← (CarriletSystem.ts)
    ├── FotofilmOffice.ts         ← (FotofilmOffice.ts)
    ├── LivingWorldEvents.ts      ← (LivingWorldEvents.ts)
    ├── CustomizationManager.ts   ← (CustomizationManager.ts)
    ├── PhotoLab.ts               ← (PhotoLab.ts)
    ├── NpcCrowdSystem.ts         ← (NpcCrowdSystem.ts)
    ├── ExhibitionsManager.ts     ← (ExhibitionsManager.ts)
    └── AlbumView.ts              ← (AlbumView.ts)
```

> **Documentació i art conceptual recomanats (fora de `src/`):**  
> Pots desar `dossier-fotofilm-calella-3d.md`, `arquitectura-i-localitzacions-calella-3d.md`, `portada_fotofilm_calella_3d_v2.png` i les 4 il·lustracions conceptuals (`lloc_*.png`) dins una carpeta `docs/` perquè Claude Code tingui la referència visual i de disseny.

---

## 2. Configuració inicial (`tsconfig.json` i Draco)

Crea un fitxer `tsconfig.json` a l'arrel del projecte amb aquest contingut:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "useDefineForClassFields": true,
    "module": "ESNext",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "skipLibCheck": true,
    "moduleResolution": "Bundler",
    "allowImportingTsExtensions": true,
    "isolatedModules": true,
    "moduleDetection": "force",
    "noEmit": true,
    "strict": true
  },
  "include": ["src"]
}
```

### Posar en marxa en local

```bash
npm install
```

1. **Descodificador Draco**: Copia la carpeta `node_modules/three/examples/jsm/libs/draco/` dins `public/draco/` perquè `CalellaLoader.ts` pugui descomprimir `calella_base.glb`.
2. **Arrencar el servidor de desenvolupament**:

```bash
npm run dev
```

*(Si encara no has generat `public/models/calella_base.glb` des de Blender, el joc arrencarà igualment amb un entorn provisional amb totes les localitzacions de Calella perquè puguis provar totes les mecàniques.)*

---

## 3. Generar la Calella 3D real des de Blender (`calella_base.glb`)

1. Descarrega les dades reals de Calella:
   - **Carrers, vies del tren R1 i parcs**: OpenStreetMap (`.osm` o via connector **Blosm** / **BlenderGIS**).
   - **Edificis oficials**: Catastro INSPIRE (`descarga-catastro.openstreetmap.es` en `.geojson` o serveis ATOM/WFS).
   - **Relleu i costa**: Visor de descàrregues de l'**ICGC** (LiDAR / MDE 50 cm).
2. Importa les capes a **Blender**, augmenta el `Clip End` a `5000 m` i executa `blender/build_city_glb.py` des de la pestanya *Scripting*.
3. Mou el fitxer resultant a `public/models/calella_base.glb`.

---

## 4. Controls i dreceres del joc

| Tecla / Botó | Funció |
| :--- | :--- |
| `W A S D` / Fletxes | Caminar (`Shift` córrer, `C` ajupir-se, `Espai` saltar) |
| `V` | Canviar entre vista en **3a persona** i **1a persona** (sense HUD de càmera) |
| `F` | Entrar / sortir del **Modo Foto** (activa visor, guies i dials d'exposició) |
| `P` | Pausar / reprendre l'escena en Modo Foto |
| `Enter` / Clic | Disparar fotografia |
| `T` | Marcar monument a distància amb teleobjectiu (`85 mm` / `200 mm`) |
| `H` | **Oficina Foto-Film** (entregar fotos, Email amb 1 emblema, botiga, certàmens i galeria) |
| `K` | **Personalització** (personatge, càmera, objectius i filtres òptics) |
| `Q` | **Quadern de Tasques** (16 reptes amb premi i accés a les fotos dels altres) |
| `E` | **Estacions i Esdeveniments** (clima estacional, fauna, esports, sardanes, focs, pesca) |
| `M` | **Mòbil / Mapa OSM** (GPS real, OpenStreetMap, missatges de trobada grupal i galeria) |
| `G` | **Grup / Multi** (bots fotògrafs, foto de grup i intercanvi temporal d'objectius) |
| `B` | **Carrilet** (desplaçament entre les 8 parades de Calella en 3,5 segons) |

---

## 5. Prompt recomanat per continuar a Claude Code

> *«Llegeix `CLAUDE.md` i `README.md`. Verifica que `npm run build` compila sense errors de TypeScript, comprova que els fitxers de `public/draco/` estan copiats i ajuda'm a completar la interfície visual del Laboratori de retoc (`PhotoLab.ts`), l'Àlbum complet (`AlbumView.ts`) i la integració de `public/models/calella_base.glb`.*»

---

## 6. Atribucions cartogràfiques obligatòries

- Xarxa viària, parcs i topònims: `© OpenStreetMap contributors (ODbL)`.
- Geometria i alçades d'edificis: `Dirección General del Catastro (INSPIRE)`.
- Model d'elevacions i ortofoto base: `Institut Cartogràfic i Geològic de Catalunya — ICGC (CC BY 4.0)` / `IGN-CNIG`.
