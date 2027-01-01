# Normes dels carrers

Una sola llista diu què hi ha a cada carrer: [`blender/data/normes_carrers.json`](../blender/data/normes_carrers.json). Mana sobre els cotxes aparcats, els arbres, els fanals i les voreres que posa el generador. El que no hi surt segueix la col·locació automàtica.

El resultat és sempre el mateix: cada plaça i cada arbre depenen només de la seva posició, i canviar un carrer no mou res dels altres.

## Què es pot dir de cada carrer

| Camp | Valors | Què fa |
| :--- | :--- | :--- |
| `cotxes` | `cap`, `totes dues` o el costat on van | Treu les places, o les posa a banda i banda o només en aquella vorera |
| `calcada_m` | metres | Amplada de la calçada, quan la del tipus de carrer (6,5 m) és massa justa |
| `arbres` | `cap`, `totes dues` o un costat | Treu els arbres del carrer, o hi fa una filera (`especie`, `separacio_m`) |
| `fanals` | `façana` | Cap fanal de peu: tots penjats de la paret |
| `voreres` | `totes dues` | Vorera elevada a banda i banda, de façana a façana |
| `vies`, `entre` | tram d'OSM, o dos carrers | La norma només val per a aquell tram |
| `zona` | `blava`, `verda` | Color de les línies de les places; si no es diu, blava |
| `sentit` | un costat | Cap on miren els cotxes aparcats, a tot el carrer. Si no es diu, cada cotxe mira cap on vol |
| `origen` | text | Qui ho va demanar, quan i amb quina font |

Els costats són `mar`, `muntanya`, `llevant` (cap a Pineda) i `garbí` (cap a Sant Pol). Un nom de carrer, un camp o un valor que no existeix atura el generador. «Carrer de Sant Jaume» i «Carrer Sant Jaume» són el mateix carrer: OSM els escriu de totes dues maneres i abans la norma es perdia en un dels trams.

## Canviar una norma

1. Edita la llista.
2. `npm run build:level`, `python blender/build_street_props.py`, `node blender/build_nature_catalog.mjs` i `npm run build`.
3. `python blender/check_street_rules.py` (compta el que hi ha de debò a cada carrer i falla si alguna norma no es compleix) i `python blender/check_street_collisions.py`.

El `sentit` no surt del nivell: per canviar-lo n'hi ha prou amb `python blender/build_car_directions.py` i `npm run build`. A Sant Isidre és `mar`, que és de baixada (al joc, de 9,7 m a Sant Jaume fins a 4,0 m a baix) i també el sentit únic d'OSM.

## Barris repassats

`barris` marca les zones ja repassades amb el plànol «Zones d'estacionament de Calella» de Gestvia (gener de 2025, a la carpeta del PC: `google maps/gestvia_planol_calella_aparcaments.pdf`). A dins, un carrer sense norma **no té cap cotxe**.

- **Nucli antic**, de Colom a les Ànimes i de Sant Jaume a Anselm Clavé. El plànol hi marca zona blava a Colom, Barcelona, Sant Isidre (de la Riera a mar), les Ànimes i Sant Antoni (a partir de Sant Pere).
- El plànol pinta el carrer sencer i no diu la vorera: surt de Street View (febrer de 2025), que només s'ha mirat.
- Diferències volgudes: el plànol també marca zona blava al lateral de Sant Jaume, però l'usuari no hi vol cotxes.
- **De les Ànimes al rierany dels Frares**, de Sant Jaume a Anselm Clavé, amb zona blava i zona verda. A mig carrer el costat canvia sovint, i per això cada carrer té diverses normes. L'Església, Amadeu i Anselm Clavé hi surten sense places.
- Diferències volgudes: el plànol també marca places a Bruguera i Jovara, però l'usuari no hi vol cotxes.
- Per confirmar: Jaume Salvador, de Verdaguer a Balmes. El plànol hi marca zona blava, però a Street View no s'hi veu cap cotxe ni cap línia, i s'ha deixat buit. A Maria Cristina les línies que es veuen són blaves i el plànol la fa verda; s'ha seguit el plànol.
- Si la vorada d'una plaça es menja part de la calçada (plaça entre Cervantes i Verdaguer), les places s'arrimen a la vorada.
- **Hotels**, a garbí de la riera de Capaspre i fins al passeig de les Roques. El plànol hi marca zona blava **d'estiu** (del 15 de juny al 15 de setembre) i al joc es veu blava tot l'any. Mar, Turisme, Riera de Capaspre i Hortalans tenen cotxes a banda i banda, amb la calçada a 8 m (amplada estimada a partir de Street View, no mesurada). La Diputació i el passeig de les Roques segueixen la norma de l'usuari, que coincideix amb Street View.
- Simplificació: a la Riera de Capaspre, al costat de garbí, els cotxes de debò aparquen en bateria i al joc en filera.
- La rampa de la Riera de Capaspre entre Sant Jaume i els Hortalans no té places (`sense_cotxes_a_prop`).
- Els carrers blancs del plànol, fora de les zones regulades (Maria Cardona, Ramon Llull, Sant Elm…), no vol dir que no tinguin cotxes: queden com estaven.
- **Doctor Vivas i nord**, de Sant Jaume a Joan Corominas. Zona blava a Doctor Vivas, plaça de Conrad Prat, Llobet i Guri, Joan Fuster i el primer tros de la Indústria; zona verda a banda i banda dels carrers de dalt (Bisbe Plàcid Crous, Claudi Salom, Enric Teixidor, F. Saula Pujals, Santos de Maimona i Veracruz), amb la calçada a 8 m (estimada). Valeri Saleta i Joan Corominas hi surten sense places, i a Street View tampoc no se'n veuen.
- Fora del límit del barri, però també amb norma: l'avinguda del Parc fins a Sant Joan i Sant Joan fins a Sant Jaume.
- Per confirmar: Amadeu, de Valeri Saleta a Sant Jaume. El plànol no hi marca zona i s'ha deixat buit, però a Street View s'hi veuen dos cotxes a garbí.
- Aparcaments tancats: es fan en carregar, sense regenerar el nivell (`src/world/WalledCarPark.ts` i un fitxer de `src/data` per aparcament). Fets: El Roser (`el_roser_car_park.json`), Bartrina (`bartrina_car_park.json`) i La Minerva (`minerva_car_park.json`, a l'esplanada de davant del pavelló). Els barris de més enllà no surten al plànol com a zona regulada i segueixen simulats.

## Carrers amb cotxes aparcats (26-12-2026)

Fora de la llista i dels barris repassats, l'aparcament és **simulat**. Surt de `python blender/check_street_rules.py --tots`.

| Carrer | Cotxes i costat |
| :--- | :--- |
| (carrer sense nom) | 2 a llevant |
| Avinguda Rierany dels Frares | 11 a garbí, 19 a llevant |
| Avinguda de la Riera de Capaspre | 5 a garbí, 5 a llevant |
| Avinguda del Parc | 15 a muntanya |
| Carrer Balmes | 30 a garbí, 14 a llevant |
| Carrer Cervantes | 24 a garbí, 18 a llevant |
| Carrer Costa i Fornaguera | 10 a garbí, 24 a llevant |
| Carrer Doctor Vivas | 38 a mar |
| Carrer Joan Fuster | 5 a llevant |
| Carrer Sagnier | 7 a garbí |
| Carrer d'Andorra | 6 a mar |
| Carrer d'Anselm Clavè | 3 a mar |
| Carrer d'Enric Teixidor | 11 a mar, 10 a muntanya |
| Carrer d'Osona | 8 a garbí |
| Carrer d'Àngel Guimerà | 26 a garbí, 9 a llevant |
| Carrer de Barcelona | 11 a muntanya |
| Carrer de Colom | 12 a garbí, 10 a llevant |
| Carrer de Maria Cardona | 8 a garbí |
| Carrer de Maria Cristina | 7 a mar |
| Carrer de Montecarlo | 7 a garbí, 2 a llevant |
| Carrer de Moragues | 28 a mar, 5 a muntanya |
| Carrer de Mossèn Cinto Verdaguer | 4 a garbí, 7 a llevant |
| Carrer de Narcís Monturiol | 32 a mar, 13 a muntanya |
| Carrer de Sant Antoni | 30 a mar, 21 a muntanya |
| Carrer de Sant Isidre | 14 a llevant |
| Carrer de Sant Joan | 2 a garbí |
| Carrer de Sant Quirze | 8 a llevant, 9 a mar, 2 a muntanya |
| Carrer de Santa Júlia | 1 a llevant |
| Carrer de Timbor de Fenollet | 3 a llevant, 2 a muntanya |
| Carrer de l'Anoia | 7 a garbí, 15 a muntanya |
| Carrer de la Diputació | 56 a muntanya |
| Carrer de la Indústria | 19 a garbí, 18 a llevant |
| Carrer de la Tramuntana | 4 a llevant, 2 a muntanya |
| Carrer de les Animes | 12 a garbí, 21 a llevant |
| Carrer del Bages | 2 a muntanya |
| Carrer del Garbí | 10 a mar, 12 a muntanya |
| Carrer del Mar | 12 a garbí, 22 a llevant |
| Carrer del Maresme | 4 a garbí, 13 a mar |
| Carrer del Pi | 2 a mar, 2 a muntanya |
| Carrer del Torrent dels Frares | 1 a muntanya |
| Carrer del Turisme | 17 a mar, 15 a muntanya |
| Carrer del Vaticà | 14 a muntanya |
| Carretera d'Hortsavinya | 2 a garbí, 3 a llevant, 2 a mar |
| Passeig de la Diputació | 3 a mar, 2 a muntanya |
| Passeig de les Roques | 35 a mar |
| carrer de Can Teixidor | 6 a mar |
| carrer de Claudi Salom i Morera | 11 a mar, 8 a muntanya |
| carrer de F. Saula Pujals | 11 a mar, 16 a muntanya |
| carrer de Joan Corominas | 5 a llevant |
| carrer de Llobet i Guri | 4 a llevant |
| carrer de Melcior Folgado Sanchis | 8 a mar |
| carrer de Ramon Llull | 4 a muntanya |
| carrer de Sant Elm | 3 a mar |
| carrer de Veracruz | 15 a garbí, 9 a llevant |
| carrer de los Santos de Maimona | 20 a garbí, 21 a llevant |
| carrer del Bisbe Plàcid Crous | 13 a mar, 11 a muntanya |
| carrer dels Hortalans | 7 a mar, 6 a muntanya |
| passatge de Jaume Salvador | 5 a mar |
| plaça de Conrad Prat | 9 a muntanya |
