# Façanes per tipologia

Els volums del Catastro (i els d'OSM de fora del municipi) porten textures de façana estilitzades segons
la seva època i ús. No són fotografies: són dibuixos plans generats per `blender/facade_atlas.py` amb els
colors de `docs/guia_estil_blender_claude.md`, perquè el nivell continuï sent low-poly mediterrani i
lleuger per al web.

![Atles de tipologies](captures-facanes/0_atles_tipologies.jpg)

## Com s'assignen

| Tipologia | Regla (Catastro) | Colors | Pisos | Planta baixa (cap al carrer) |
| :--- | :--- | :--- | :--- | :--- |
| `antic` | any ≤ 1900, o ús agrari (masies) | pedra, ocre | finestres petites amb porticons de fusta, balconets de forja | porta adovellada, finestra amb reixa, testos |
| `modernista` | 1901 – 1915 | rosa, ocre | balconeres amb forja, guardapols corbat, faixa d'esgrafiat | aparadors de fusta amb arc rebaixat |
| `noucentista` | 1916 – 1939 | crema, rosa | pilastres, cornisa d'imposta, frontó recte | sòcol encoixinat, arcs amb reixa |
| `postguerra` | 1940 – 1959, i 1960 – 1985 amb < 4 plantes | crema, ocre | persianes enrotllables, balcons senzills | botiga amb persiana metàl·lica i rètol |
| `turistic` | 1960 – 1985 amb ≥ 4 plantes, hotels | blanc | balcons corredors, vidres corredissos, tendals | aparadors amb tendals a ratlles |
| `contemporani` | ≥ 1986 | blanc, crema | finestres apaïsades, baranes de vidre | vestíbul de vidre i porta de garatge |
| `industrial` | ús industrial | maó, crema | finestrals de quadrícula | portalons verds |
| `hospital` | dins un recinte `amenity=hospital` d'OSM | blanc | finestres apaïsades amb lames, faixes verdes | vestíbul de vidre, marquesina i rètol blau de la H |
| `escola` | dins un recinte `amenity=school` d'OSM | crema, ocre | finestrals d'aula amb fusteria blava | sòcol color teula, porta de pati de ferro |

Els equipaments (hospital i escoles) passen per davant de l'any: abans l'Hospital Sant Jaume semblava un bloc de pisos.

El Catastro posa l'any 1900 a les cases antigues sense data coneguda; per això ≤ 1900 compta com a
casa de cós del nucli antic. Sense dades del Catastro, la tipologia surt de les plantes d'OSM.

* **Planta baixa**: només a les parets que són a menys de 3,5 m d'un carrer o plaça d'OSM. Les mitgeres
  i els patis porten només finestres.
* **Escala real**: les UV van en metres (una crugia = 3,4 – 4,5 m, una planta = 3,1 m). Cada edifici
  comença per una crugia diferent perquè els carrers no semblin copiats.
* **Nit**: cada tipologia té una màscara emissiva (`*_nit.png`) amb el 25 – 85 % de finestres i aparadors
  encesos. El joc la reconeix pel prefix `Calella_Facana_` i l'encén al capvespre i de nit
  (`CalellaLoader.styleCityMaterials`).
* **Pes**: 24 materials, 38 PNG indexats (≈ 0,3 MB dins el GLB). El GLB passa de 2,1 a 3,0 MB (la resta són les UV de les parets).

## Regenerar

```bash
npm run build:level                 # nivell sencer (inclou les textures)
python blender/facade_atlas.py      # només les textures, a blender/export/facanes/ per revisar-les
```

## Edificis emblemàtics: no s'inventen

Les façanes exactes dels edificis singulars no es dibuixen a partir de suposicions. Per modelar-les
(o fer-ne una textura fidel) calen fotos de l'usuari, fetes així:

* **Frontals i perpendiculars** a la façana, des de l'altra vorera, a l'hora de llum plana (matí o
  ennuvolat), sense gent ni cotxes tapant la planta baixa.
* Una foto **sencera** de cada façana visible i 2 – 3 de **detall** (portada, finestres, coronament).
* Si és possible, una mida de referència (amplada de la porta o d'una crugia).

Llista prioritària (hero assets de `CLAUDE.md` i localitzacions de `public/data/locations.json`):

1. Església de Santa Maria i Sant Nicolau: façana principal i Portada dels Apòstols, campanar.
2. Teatre de l'Orfeó Calellenc (C. de l'Església, 249-251): façana sencera.
3. Fàbrica Llobet-Guri (C. Sant Jaume, 139): façana del carrer i nau.
4. Mercat Municipal i torre d'aigua del mercat.
5. Can Salvador de la Plaça (Biblioteca), Can Galceran i Can Basart (Pl. de l'Ajuntament).
6. Hostal Vell (Can Saleta), Can Bartrina (sobretot la torre: a quin costat és), Capella de Sant Elm (façana a C. Francesc Bartrina i lateral de C. Jovara), Can Llort (finestral gòtic) i Can Rodona.
7. Ca l'Aleix Serra, Els Filipinos, Cal Menuts, Casa del c. Sant Josep, 16 i Torre Macaya.
8. Caseta de treure barques (1918) i Far de Calella.
