# Dossier de Disseny UX/UI — Mapa Esqueuomòrfic de Calella i Circuits: Adaptació del Model *Red Dead Redemption 2* a Foto-Film Calella 3D

Aquest document constitueix la tercera entrega de la sèrie d'especificacions per seccions de **Foto-Film Calella 3D**, centrada en l'eina principal d'orientació i planificació de rutes del jugador: el **Mapa General Esqueuomòrfic**, el **Minimapa d'Exploració** i l'articulació visual dels **3 Circuits Fotogràfics** sobre el territori real de Calella. Com en el dossier dedicat a la Botiga i Seu, l'anàlisi parteix de les solucions contrastades a *Red Dead Redemption 2* (RDR2) —incloent-hi tant la seva jerarquia visual com els seus punts de fricció documentats— per establir una especificació directa sobre les dades reals del joc (`locations-v2.json`, `CalellaLoader-v3.ts` i el nivell 3D generat a Blender).

---

## 1. Per què la Cartografia de *Red Dead Redemption 2* Resol el Repte de Calella

En un videojoc d'exploració urbana i fotografia com **Foto-Film Calella 3D**, el mapa compleix una doble funció oposada: durant la passejada lliure no pot envair la vista ni competir amb la lectura arquitectònica dels carrers, però quan el jugador necessita planificar una sortida per capturar un monument concret, ha d'oferir precisió geogràfica real sobre més de trenta punts d'interès i aportacions comunitàries.

L'anàlisi comparativa de *Life's Hectic* sobre interfícies en videojocs posa en relleu el contrast entre dos extrems. D'una banda, *Death Stranding* exemplifica el risc de la **contaminació visual**: fins i tot per a jugadors experimentats, les pantalles de mapa i missions queden congestionades per un excés d'informació simultània que trenca la concentració. D'altra banda, *Red Dead Redemption 2* resol aquest conflicte mitjançant una **estratègia de revelació progressiva** i una separació estricta entre l'espai d'exploració net i el plànol cartogràfic detallat.

> "El mapa és un exemple d'interfície esqueuomòrfica perquè juga amb la temàtica tot imitant l'aspecte i el tacte d'un mapa de paper antic i rugós amb visuals modernes. En fer zoom sobre àrees concretes del mapa, hi trobes més detall dels carrers, incloent-hi icones per a les botigues." — *Life's Hectic* (2020)

Per a Foto-Film Calella 3D, aquest enfocament permet transformar una cartografia tècnica real (provenient d'OpenStreetMap, el Catastro INSPIRE, l'ICGC i l'IGN) en un **plànol esqueuomòrfic de guia cultural i fotogràfica** que manté la precisió geodèsica sense semblar un visor GIS fred.

---

## 2. Anatomia del Sistema Cartogràfic de RDR2

L'estudi combinat d'Alba Gil Gago a la *Universitat Oberta de Catalunya* (UOC, 2020), Alexander Skogberg a *Prototypr* (2018), *UX Collective* (2024) i *Interface In Game* permet descompondre el sistema de navegació de RDR2 en tres peces coordinades: el mapa general de zoom jeràrquic, les eines de filtratge i marcatge, i el minimapa amb HUD sota demanda.

### 2.1. Zoom Progressiu i Accés Directe

A la Figura 6 (*Map zoomed out*) i la Figura 7 (*Map zoomed in*) de l'estudi de la UOC s'observa com el mapa general de RDR2 opera per nivells d'escala. A escala general, el plànol mostra la topografia regional, els noms de les grans zones, les vies principals i les icones essencials, mantenint una lectura artística i respirable. Quan el jugador s'hi acosta amb el zoom, el mapa desplega automàticament la trama detallada dels carrers urbans, les corbes de nivell i les icones específiques d'establiments.

A més, *Prototypr* (2018) subratlla un detall d'usabilitat clau en l'accés a aquesta pantalla: com que el menú de pausa de RDR2 té múltiples nivells de profunditat, el joc permet **mantenir premut el botó d'opcions** per obrir directament el mapa sense haver de navegar pel menú principal, i **mantenir premut el botó enrere durant dos segons** per tornar de cop a la partida.

### 2.2. Filtres de Categories, Llegenda i Marcadors Personalitzats

Un món obert amb desenes de punts d'interès es torna illegible si tot es mostra alhora. Segons documenta *Prototypr*, el mapa interactiu de RDR2 resol la densitat d'icones mitjançant dues mecàniques complementàries:

* **Filtres de visualització**: El jugador pot escollir mostrar tots els marcadors, només les missions o objectius actius, només les ubicacions principals, o únicament la posició del jugador i la seva muntura.
* **Marcadors personalitzats**: Si el jugador descobreix un racó interessant mentre explora, hi pot col·locar un marcador propi al mapa per recordar tornar-hi més tard.
* **Llegenda accessible per reconeixement**: L'anàlisi heurística d'*UX Collective* (2024) sobre el quart principi d'usabilitat (**Reconeixement abans que record**) destaca la importància de poder desplegar una llegenda del mapa en qualsevol moment per recordar el significat exacte de cada icona sense obligar l'usuari a memoritzar símbols.

### 2.3. Minimapa de Quatre Estats i HUD Sota Demanda

Durant l'exploració en temps real, RDR2 substitueix el mapa complet per un **minimapa circular** situat a la cantonada inferior esquerra. Tal com detalla la UOC (apartat 2.3, Figura 8), el jugador pot configurar aquest minimapa en **quatre modes**:

| Mode del minimapa a RDR2 | Comportament en pantalla | Funció per al jugador |
| :--- | :--- | :--- |
| **Normal** | Cercle reduït a baix a l'esquerra amb entorn immediat i ruta marcada. | Orientació discreta sense tapar l'escena principal. |
| **Ampliat** | Versió més gran del cercle amb més radi de visió urbana. | Útil en zones denses o en seguir un recorregut ràpid. |
| **Brúixola** | Elimina la cartografia i mostra només l'anell direccional. | Màxima immersió visual per a jugadors que coneixen el terreny. |
| **Desactivat** | Suprimeix completament el minimapa i la brúixola de la pantalla. | Exploració pura o captura neta de pantalla. |

Per consultar dades secundàries —com el saldo monetari, l'hora del dia, la temperatura o la ubicació actual— sense mantenir-les fixes a pantalla, el jugador prem la fletxa amunt (*UP-ARROW*) per desplegar temporalment el **HUD expandit**. Un cop fixat un marcador al mapa general, el minimapa dibuixa una **ruta vermella** que fins i tot permet activar el mode de càmera cinemàtica per desplaçar-s'hi automàticament. Tot i la solidesa d'aquesta arquitectura, les proves reals amb usuaris posen de manifest diverses friccions que convé corregir abans d'adaptar-la.

---

## 3. Friccions Documentades al Sistema de Mapa i HUD de RDR2

Les proves d'usabilitat realitzades per la UOC (amb quatre subjectes en sessions de 26 a 57 minuts) i l'anàlisi crítica de *Prototypr* identifiquen diverses errades concretes que comprometen la navegació a RDR2. El disseny de Foto-Film Calella 3D les ha de corregir des de la base:

| Fricció detectada a RDR2 | Evidència a les fonts | Impacte en l'experiència | Solució per a Foto-Film Calella 3D |
| :--- | :--- | :--- | :--- |
| **Retard al HUD expandit** | La UOC (Problema #20) documenta que, si hi ha un avís prioritari, la ubicació apareix primer i el jugador ha d'esperar diversos segons per veure l'hora o la temperatura. | Pèrdua de temps en voler comprovar la llum o el clima abans de fer una foto. | Mostrar en una sola línia compacta i simultània el **nom de la zona**, el **cicle lumínic/clima** i els **tiquets** quan es desplega el HUD. |
| **Ceguesa en mode brúixola o sense mapa** | La UOC (Problema #19) assenyala que en modes minimitzats manquen senyals direccionals clars quan cal orientar-se cap a un esdeveniment. | Desorientació en apagar el minimapa per gaudir del paisatge. | Mantenir un indicador direccional opcional molt tènue per al **marcador actiu** o per al pas del tren **R1** quan s'activa el seguiment. |
| **Desaparició del progrés en mode cinemàtic** | La UOC (Problema #28) indica que en activar la vista cinemàtica s'amaga el minimapa i no se sap quanta distància resta fins a l'objectiu. | Incertesa sobre la proximitat real al monument. | Mostrar la distància restant en metres de manera discreta quan hi ha un destí marcat. |
| **Textos i etiquetes massa petits** | La UOC (Problema #21) i *Prototypr* alerten que els avisos i etiquetes tenen una mida massa reduïda. | Fatiga visual en llegir noms de carrers o consells contextuals. | Garantir tipografia nítida i escalable en navegador per a tots els rètols del mapa i la llegenda. |
| **Drecera accidental o oculta** | A les proves de la UOC (Subjecte 1, Tasca 4), un usuari va aturar la gravació intentant obrir el mapa; el Subjecte 4 es va perdre entre submenús. | Corba d'aprenentatge innecessàriament feixuga. | Assignar una tecla única i evident (`M`) per obrir/tancar el mapa directament i mostrar-la al rètol contextual inferior dret. |

Un cop filtrades aquestes cinc friccions, l'arquitectura cartogràfica de RDR2 es pot traslladar directament sobre la geografia real i les dades tècniques de Calella.

---

## 4. Adaptació a Foto-Film Calella 3D: Mapa dels 3 Circuits i les 34 Localitzacions

El món jugable de **Foto-Film Calella 3D** s'estén sobre un domini mètric acotat a `locations-v2.json` (`minX: -1800`, `maxX: 1400`, `minZ: -1600`, `maxZ: 900` metres), prenent com a origen geogràfic la **Plaça de l'Església** (`41.61375, 2.65833`). Aquesta escala urbana —amb prop de 2.900 edificis generats a Blender des d'OpenStreetMap, la línia de costa, la via del tren R1, el Passeig Manuel Puigvert, el Far i Les Torretes— fa que el mapa esqueuomòrfic sigui especialment agraït de navegar. Cal tenir present, segons documenta el Pull Request #4 del repositori, que la zona del **Far de Calella i Les Torretes** queda fora de l'extracció base d'OSM i el seu relleu i costa s'aproximen a partir dels mapes de referència, un detall rellevant per calibrar els pins i les rutes d'aquell sector.

### 4.1. Estètica Cartogràfica Mediterrània i Capes de Zoom Progressiu

En lloc del pergamí polsós del Far West, el mapa general de Calella adopta l'estètica de **guia arquitectònica i plànol de paper mediterrani càlid** (tons pedra calcària, tinta sèpia/blau marí per a l'arquitectura, turquesa suau per al mar i daurat ambre per als punts actius), coherent amb la paleta low-poly del joc.

Replicant el zoom progressiu de RDR2, el mapa s'organitza en tres nivells de detall:

1. **Vista general de Calella (Zoom allunyat)**: Mostra la silueta de la costa, les grans zones (Capaspre/Far, Parc Dalmau, Eixample, Nucli Antic, Platja Gran), la traça de la via **R1**, els **3 circuits** representats per codis cromàtics i els grans *Hero Assets* (Fàbrica Llobet-Guri, Església de Santa Maria, Mercat Municipal, Passeig Manuel Puigvert i Far de Calella).
2. **Vista de barri i circuit (Zoom mitjà)**: Revela les 34 localitzacions documentades (`LOC-01` a `LOC-34`), diferenciant visualment les **pendents de fotografiar**, les **capturades** i les **exposades a La Fira o al Festimatge**, així com les aportacions aprovades de la comunitat des de Supabase.
3. **Vista de detall urbà (Zoom proper)**: Desplega els noms reals dels carrers (Sant Jaume, Església, Jovara, Anselm Clavé, Francesc Bartrina), les adreces exactes i l'orientació recomanada de la llum (Dia, Capvespre o Nit) en passar el cursor o seleccionar un monument.

### 4.2. Els 3 Circuits i la Integració Comunitària

`locations-v2.json` i `CalellaLoader-v3.ts` agrupen tot el patrimoni en **tres circuits oficials**, cadascun vinculat a una medalla pròpia que actua com a filtre principal dins el mapa:

| Identificador (`CircuitId`) | Nom del circuit | Medalla associada | Exemple de punts clau |
| :--- | :--- | :--- | :--- |
| `nucli_antic` | **Nucli Antic i Places Històriques** | *Cronista del Nucli Antic* | Església de Santa Maria (`LOC-01`), Can Salvador (`LOC-02`), Can Galceran (`LOC-03`), Capella de Sant Elm (`LOC-06`), Museu-Arxiu (`LOC-10`). |
| `modernisme_cultura` | **Modernisme, Noucentisme i Equipaments Culturals** | *Especialista en Modernisme* | Fàbrica Llobet-Guri / Seu (`LOC-14`), Teatre de l'Orfeó (`LOC-13`), Mercat Municipal (`LOC-15`), Torre Macaya (`LOC-18`), Els Filipinos (`LOC-19`). |
| `litoral_natura` | **Litoral, Miradors i Entorn Natural** | *Vigilant del Litoral i del Far* | Far de Calella (`LOC-27`), Les Torretes (`LOC-28`), Passeig Manuel Puigvert (`LOC-29`), Platja de les Roques (`LOC-31`), Parc Dalmau (`LOC-32`). |

A aquests tres filtres s'hi afegeix un quart filtre específic per a les **Aportacions Comunitàries** (`isCommunity: true` a `CalellaLoader-v3.ts`), identificades amb un pin distintiu que mostra el nom de l'autor (`submittedBy`) i un enllaç de comprovació sobre OpenStreetMap (`buildOpenStreetMapUrl`).

### 4.3. El Minimapa d'Exploració i el Seguiment Fotogràfic

Durant la caminada per Calella, el minimapa circular a la cantonada inferior esquerra reprodueix els **quatre estats de RDR2** (Normal, Ampliat, Brúixola i Ocult), alternables amb una sola tecla. En lloc d'anells de combat o de salut del cavall, el marc superior del minimapa mostra únicament dos indicadors útils per al fotògraf: la **càmera i objectiu equipats** (`24 mm`, `50 mm`, `85 mm` o `200 mm`) i l'estat de la **safata pendent d'entregar** a la Fàbrica Llobet-Guri.

En prémer la tecla de consulta ràpida (equivalent a la fletxa amunt de RDR2), apareix sense retard al centre superior una barra compacta amb la **localització més propera**, la **franja horària i el clima actual** (per exemple, *Capvespre · Assolellat*) i el **saldo de tiquets**. Si el jugador ha marcat una destinació o un monument pendent al mapa general, el minimapa traça la ruta pels carrers reals navegables fins a arribar-hi.

---

## 5. Especificació UI/UX i Atribució Cartogràfica Obligatòria

Per tancar la integració entre experiència d'usuari, codi existent i compliment legal de les dades obertes, la implementació del Mapa Esqueuomòrfic de Calella ha de seguir aquestes sis directrius:

1. **Drecera directa sense submenús**: Prémer `M` obre i tanca instantàniament el Mapa General Esqueuomòrfic des de qualsevol punt de Calella, evitant l'error de navegació profunda detectat a RDR2.
2. **Llegenda i controls fixes a la dreta**: Seguint el patró d'*UX Collective* (2024), el panell lateral dret del mapa mostra sempre les icones actives (3 circuits, Seu Foto-Film, Aportacions comunitàries, Marcador propi) i els botons explícits (`Zoom`, `Filtrar circuit`, `Posar marcador`, `Tancar mapa`).
3. **Marcador personalitzat amb distància en temps real**: Clicar qualsevol punt del mapa col·loca una xinxeta daurada de ruta que es dibuixa tant al mapa general com al minimapa circular, indicant sempre la distància en metres fins a l'objectiu.
4. **Estat de captura integrat a la fitxa del pin**: En seleccionar qualsevol de les 34 localitzacions, la fitxa mostra l'adreça, l'estil arquitectònic, les lents i llums recomanades de `locations-v2.json` i si el jugador ja l'ha fotografiada o exposada, amb verbs clars (`Fixar ruta`, `Veure a l'àlbum`).
5. **Coherència amb les col·lisions reals del nivell**: Les rutes suggerides al minimapa han de respectar les dades de terreny i edificis bloquejats (`getGroundHeight`, `isBlocked` i `coastline` de `CalellaLoader`), evitant guiar el jugador a través d'illes tancades o dins del mar.
6. **Atribució legal visible i no intrusiva**: D'acord amb les *OpenStreetMap Foundation Attribution Guidelines* i la llista de crèdits de `locations-v2.json`, el mapa ha de mostrar a la cantonada inferior dreta (o adjacent al marc) l'atribució a **OpenStreetMap (ODbL v1.0)**, **Dirección General del Catastro (INSPIRE)**, **ICGC (CC BY 4.0)**, **IGN / CNIG (PNOA)** i **Pobles de Catalunya / DIBA**, amb possibilitat de plegar-se discretament mitjançant una interacció de tancament (`x`), automàticament en interactuar amb el mapa (desplaçament, clic o zoom) o passats cinc segons, tal com autoritza la guia oficial d'OSM.
