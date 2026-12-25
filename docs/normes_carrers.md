# Normes dels carrers

Una sola llista diu què hi ha a cada carrer: [`blender/data/normes_carrers.json`](../blender/data/normes_carrers.json). Mana sobre els cotxes aparcats, els arbres, els fanals i les voreres que posa el generador. El que no hi surt segueix la col·locació automàtica.

El resultat és sempre el mateix: cada plaça i cada arbre depenen només de la seva posició, i canviar un carrer no mou res dels altres.

## Què es pot dir de cada carrer

| Camp | Valors | Què fa |
| :--- | :--- | :--- |
| `cotxes` | `cap`, o el costat on van | Treu les places, o les posa només en aquella vorera |
| `arbres` | `cap`, `totes dues` o un costat | Treu els arbres del carrer, o hi fa una filera (`especie`, `separacio_m`) |
| `fanals` | `façana` | Cap fanal de peu: tots penjats de la paret |
| `voreres` | `totes dues` | Vorera elevada a banda i banda, de façana a façana |
| `vies`, `entre` | tram d'OSM, o dos carrers | La norma només val per a aquell tram |
| `origen` | text | Qui ho va demanar, quan i amb quina font |

Els costats són `mar`, `muntanya`, `llevant` (cap a Pineda) i `garbí` (cap a Sant Pol). Un nom de carrer, un camp o un valor que no existeix atura el generador. «Carrer de Sant Jaume» i «Carrer Sant Jaume» són el mateix carrer: OSM els escriu de totes dues maneres i abans la norma es perdia en un dels trams.

## Canviar una norma

1. Edita la llista.
2. `npm run build:level`, `python blender/build_street_props.py`, `node blender/build_nature_catalog.mjs` i `npm run build`.
3. `python blender/check_street_rules.py` (compta el que hi ha de debò a cada carrer i falla si alguna norma no es compleix) i `python blender/check_street_collisions.py`.

## Barris repassats

`barris` marca les zones ja repassades amb el plànol «Zones d'estacionament de Calella» de Gestvia (gener de 2025, a la carpeta del PC: `google maps/gestvia_planol_calella_aparcaments.pdf`). A dins, un carrer sense norma **no té cap cotxe**.

- **Nucli antic**, de Colom a les Ànimes i de Sant Jaume a Anselm Clavé. El plànol hi marca zona blava a Colom, Barcelona, Sant Isidre (de la Riera a mar), les Ànimes i Sant Antoni (a partir de Sant Pere).
- El plànol pinta el carrer sencer i no diu la vorera: surt de Street View (febrer de 2025), que només s'ha mirat.
- Diferències volgudes: el plànol també marca zona blava al lateral de Sant Jaume, però l'usuari no hi vol cotxes.
- Pendents: aparcaments tancats El Roser, Bartrina i Minerva, i la resta de barris (la zona verda inclosa).

## Carrers amb cotxes aparcats (25-12-2026)

Fora de la llista i dels barris repassats, l'aparcament és **simulat**. Surt de `python blender/check_street_rules.py --tots`.

| Carrer | Cotxes i costat |
| :--- | :--- |
| (carrer sense nom) | 4 a llevant |
| Avinguda de la Riera de Capaspre | 2 a llevant |
| Avinguda del Parc | 7 a muntanya |
| Avinguda del Rierany dels Frares | 19 a garbí, 5 a llevant |
| Carrer Amadeu | 4 a llevant |
| Carrer Balmes | 41 a garbí |
| Carrer Cervantes | 26 a llevant |
| Carrer Costa i Fornaguera | 30 a garbí |
| Carrer d'Andorra | 6 a mar |
| Carrer d'Anselm Clavé | 3 a mar, 12 a muntanya |
| Carrer d'Enric Teixidor | 4 a mar |
| Carrer d'Osona | 8 a garbí |
| Carrer d'Àngel Guimerà | 26 a llevant |
| Carrer de Barcelona | 11 a muntanya |
| Carrer de Can Teixidor | 6 a mar |
| Carrer de Claudi Salom i Morera | 5 a mar, 4 a muntanya |
| Carrer de Colom | 12 a garbí, 10 a llevant |
| Carrer de F. Saula Pujals | 2 a muntanya |
| Carrer de Jaume Salvador | 5 a muntanya |
| Carrer de Joan Corominas | 9 a llevant |
| Carrer de l'Anoia | 7 a garbí, 15 a muntanya |
| Carrer De L'Església | 12 a mar |
| Carrer de la Diputació | 56 a muntanya |
| Carrer de la Tramuntana | 2 a mar |
| Carrer de les Animes | 12 a garbí, 21 a llevant |
| Carrer de Llobet i Guri | 2 a garbí, 2 a llevant |
| Carrer de los Santos de Maimona | 7 a llevant |
| Carrer de Maria Cardona | 8 a garbí |
| Carrer de Maria Cristina | 4 a muntanya |
| Carrer de Melcior Folgado Sanchis | 8 a mar |
| Carrer de Montecarlo | 7 a garbí, 2 a llevant |
| Carrer de Moragues | 30 a muntanya |
| Carrer de Mossèn Cinto Verdaguer | 8 a garbí |
| Carrer de Narcís Monturiol | 44 a muntanya |
| Carrer de Ramon Llull | 4 a muntanya |
| Carrer de Sant Antoni | 16 a mar, 6 a muntanya |
| Carrer de Sant Elm | 3 a mar |
| Carrer de Sant Isidre | 14 a llevant |
| Carrer de Sant Joan | 3 a llevant |
| Carrer de Sant Quirze | 8 a llevant, 9 a mar, 2 a muntanya |
| Carrer de Santa Júlia | 1 a llevant |
| Carrer de Timbor de Fenollet | 3 a llevant, 2 a muntanya |
| Carrer de Veracruz | 6 a garbí |
| Carrer del Bages | 2 a muntanya |
| Carrer del Bisbe Plàcid Crous | 8 a mar, 7 a muntanya |
| Carrer del Doctor Vivas | 8 a mar |
| Carrer del Garbí | 10 a mar, 12 a muntanya |
| Carrer del Mar | 6 a llevant |
| Carrer del Maresme | 4 a garbí, 13 a mar |
| Carrer del Pi | 2 a mar, 2 a muntanya |
| Carrer del Torrent dels Frares | 1 a muntanya |
| Carrer del Turisme | 13 a muntanya |
| Carrer del Vaticà | 14 a muntanya |
| Carrer dels Hortalans | 2 a muntanya |
| Carrer Indústria | 5 a garbí, 11 a llevant |
| Carrer Joan Fuster | 5 a llevant |
| Carrer Valeri Saleta | 4 a mar, 9 a muntanya |
| Carretera d'Hortsavinya | 2 a garbí, 3 a llevant, 2 a mar |
| Passatge de Jaume Salvador | 12 a muntanya |
| Passeig de la Diputació | 3 a mar, 2 a muntanya |
| Passeig de les Roques | 35 a mar |
