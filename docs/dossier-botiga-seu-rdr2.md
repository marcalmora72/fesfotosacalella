# Dossier de Disseny UX/UI — Botiga, Compra i Espais de Joc: Adaptació del Model *Red Dead Redemption 2* a Foto-Film Calella 3D

Aquest dossier constitueix la primera entrega de la sèrie d'especificacions per seccions de **Foto-Film Calella 3D**, centrada en l'espai neuràlgic del joc: la **Seu de Foto-Film Calella i la Botiga d'Equipament** a la **Fàbrica Llobet-Guri** (Carrer de Sant Jaume, 139). L'objectiu és disseccionar com *Red Dead Redemption 2* (RDR2) construeix la seva interfície d'espais de joc i el seu sistema comercial —reconeixent-ne tant les virtuts d'immersió com les friccions d'usabilitat documentades— per traslladar-ne els mecanismes guanyadors a l'ecosistema WebGL de Calella.

---

## 1. Per què *Red Dead Redemption 2* és el Mirall Idoni per a Foto-Film Calella 3D

A diferència dels videojocs d'acció convencionals que saturen la pantalla amb indicadors permanents, tant *Red Dead Redemption 2* com **Foto-Film Calella 3D** basen el seu bucle jugable en l'observació pausada del territori, l'ús d'eines físiques (la càmera fotogràfica dins del món) i la immersió en un entorn realista. Com recull la classificació d'interfícies de *Life's Hectic*, els videojocs operen sobre tres registres de comunicació visual que convé equilibrar amb precisió abans de dissenyar qualsevol pantalla de botiga o exploració.

La taula següent contrasta aquests tres paradigmes d'interfície a partir de les anàlisis de *Life's Hectic* i *UX Collective* (2024), establint com cada capa compleix una funció concreta dins la relació entre el jugador i l'entorn.

| Tipus d'interfície | Definició operativa | Aplicació a RDR2 | Risc principal documentat |
| :--- | :--- | :--- | :--- |
| **Diegètica** | Elements de la UI que existeixen físicament dins l'entorn del joc i formen part del món narratiu. | El catàleg *Wheeler, Rawson & Co.* al taulell de les botigues, la càmera d'Arthur Morgan o els articles exposats als prestatges. | Cost elevat de desenvolupament i limitacions per mostrar grans volums de dades tècniques (*UX Collective*, 2024). |
| **Esqueuomòrfica** | Interfície que imita l'aspecte, la textura i el comportament d'un objecte o material real. | El mapa de paper envellit que revela carrers i icones de botigues en fer zoom, i la roda d'armes dibuixada amb traços de tinta negra. | Lletra massa petita o excés d'elements decoratius que distreuen de la funcionalitat (*UOC*, 2020). |
| **No-diegètica** | Capes externes al món del joc visibles només per al jugador (menús flotants, botons de control). | El panell lateral dret de controls dins les botigues, el saldo en pantalla o els avisos d'acció a la cantonada inferior dreta. | Contaminació visual i trencament de la immersió si es mantenen fixos durant l'exploració (*UX Collective*, 2021). |

L'encert fonamental de RDR2 rau a no confiar tota l'experiència a un sol paradigma, sinó a combinar la càrrega atmosfèrica de la **UI diegètica i esqueuomòrfica** amb la claredat funcional de **petits panells no-diegètics de suport**. Aquest equilibri és la clau per evitar que la botiga de Foto-Film Calella es redueixi a un formulari web fred sense perdre agilitat d'ús.

---

## 2. Anatomia dels Espais de Joc a RDR2: Immersió vs. Fricció

Abans d'entrar a la botiga, cal entendre com RDR2 prepara el jugador durant l'exploració del món obert, ja que la percepció d'un espai comercial depèn directament de com s'hi arriba i de com es gestiona la transició entre el carrer i l'interior.

### 2.1. HUD Net, Informació sota Demanda i Mapa Jeràrquic

Durant la caminada o el desplaçament a cavall, RDR2 manté la pantalla principal pràcticament lliure d'interferències, tal com destaca *UX Collective* (2021). El treball d'Alba Gil Gago a la *Universitat Oberta de Catalunya* (UOC, 2020) detalla que el HUD permanent es limita al minimapa circular a la cantonada inferior esquerra —configurable en quatre estats: normal, ampliat, brúixola o desactivat— i a les icones d'estat bàsiques que l'envolten, mentre que les accions contextuals apareixen discretament a la cantonada inferior dreta.

Per consultar dades secundàries com els diners disponibles, l'hora del dia, la temperatura, la ubicació exacta o la barra d'honor sense embrutar la vista, el jugador prem la fletxa amunt (*UP-ARROW*) per desplegar temporalment el HUD expandit. Aquesta lògica d'informació sota demanda es trasllada també al mapa general: com observa *Life's Hectic*, el mapa esqueuomòrfic de paper mostra una visió artística i neta a escala regional, i només desplega la trama detallada dels carrers i les icones de les botigues quan el jugador hi fa zoom. A més, segons documenta Alexander Skogberg a *Prototypr* (2018), el mapa permet filtrar categories (missions, botigues, ubicacions) i afegir marcadors personalitzats per recordar punts d'interès.

### 2.2. La Càmera i el Diari com a Objectes Físics del Món

L'acte de documentar el món a RDR2 comparteix ADN directe amb Foto-Film Calella 3D. Segons l'estudi *Game | World | Architectonics* (2021) i la revisió de *6 Juegos Para Fotógrafos*, la càmera d'Arthur Morgan no és un simple menú de pausa extern, sinó un objecte d'època integrat en la diègesi del joc que el personatge sosté amb les pròpies mans. De manera anàloga, el diari del protagonista s'obre com un quadern real dibuixat a mà, reforçant la sensació que el registre visual i les notes formen part física de l'aventura.

### 2.3. Punts de Fricció Documentats a Evitar

L'avaluació heurística de la UOC —realitzada sobre els principis d'usabilitat en videojocs de Pinelle, Wong i Stach (2008) i contrastada amb proves a quatre usuaris amb temps de resolució entre 26 minuts i 57 minuts— posa en relleu que gairebé el **50% dels problemes detectats a RDR2 són de consistència**. Copiar RDR2 sense filtrar-ne els defectes comprometeria la jugabilitat de Foto-Film Calella 3D; per això, cal evitar explícitament les friccions següents:

* **Menús de pausa profunds i etiquetatge confús**: La UOC documenta que funcions vitals com desar o carregar partida queden amagades dins del submenú *Story*, fet que va obligar alguns subjectes de prova a trigar gairebé dos minuts a trobar una opció que no hauria de superar els 10 segons. Com a contrapartida positiva parcial, *Prototypr* destaca que mantenir premut el botó enrere durant dos segons permet sortir de cop de menús profunds, un gest d'escapament ràpid molt útil.
* **Rodes de selecció saturades i sense ordre**: Tant *Life's Hectic* com la UOC i *Prototypr* coincideixen que la roda d'armes (*Weapon Wheel*) es torna feixuga a mesura que s'acumulen objectes perquè no permet marcar favorits ni guardar el que no s'utilitza en un bagul (a diferència de la roba al campament, que sí que disposa d'emmagatzematge ordenat). A més, la UOC assenyala una inconsistència mecànica: a la roda d'armes n'hi ha prou d'apuntar i deixar anar, mentre que a la d'objectes i cavall cal mantenir el joystick inclinat.
* **Ambigüitat entre clic simple i pulsació mantinguda**: En les proves de la UOC, el Subjecte 4 va expressar frustració perquè les icones de controls en cercle blanc a la part inferior no indiquen clarament si cal prémer un sol cop, mantenir premut per activar o mantenir premut durant tota l'acció.

---

## 3. El Model de Botiga i Compra de RDR2 al Microscopi

On RDR2 assoleix la seva màxima expressió de disseny d'espais comercials és a l'interior de les seves botigues generals i armeries. L'anàlisi combinada de *Life's Hectic*, *Red Dead Wiki*, *Interface In Game*, *UX Collective* i la UOC revela una arquitectura de compra pensada en capes complementàries.

### 3.1. La Doble Via: Exploració Física de Prestatges i Catàleg *Wheeler, Rawson & Co.*

A les botigues de RDR2 el jugador disposa de dues maneres d'adquirir productes sense trencar la realitat de l'espai:

1. **Compra directa a l'espai físic**: El jugador pot caminar lliurement entre els prestatges de la botiga, mirar els objectes reals exposats i agafar-los directament del moble. Això converteix la botiga en un espai tridimensional habitable, no en un simple teletransport a un menú.
2. **Compra mitjançant el catàleg il·lustrat al taulell**: En acostar-se al botiguer o al taulell, el jugador pot obrir el catàleg físic de *Wheeler, Rawson & Co.* —una empresa fictícia inspirada en el catàleg històric de *Sears, Roebuck & Co.* de 1893, present a totes les botigues i accessible fins i tot des del web extern, segons recull la *Red Dead Wiki*.

### 3.2. Anatomia Visual del Catàleg: Il·lustració, Saldo i Panell Lateral de Controls

Les captures d'*Interface In Game* (*Store Menu* i *Store In game Overlay*) i l'anàlisi de la UOC (Figura 11 del treball) mostren una estructura consistent de pantalla partida dins el catàleg que maximitza la claredat sense renunciar al to d'època:

> "A les botigues, els jugadors poden acostar-se al responsable i consultar un fulletó que detalla tots els articles disponibles per comprar. Els articles compten amb il·lustracions fetes a mà i descripcions que enriqueixen cada pàgina. La pantalla també mostra la quantitat de diners disponibles i els controls." — *Life's Hectic* (2020)

L'anàlisi heurística d'*UX Collective* (2024) sobre la botiga d'armes de RDR2 explica per què aquest format funciona tan bé sota el quart principi d'usabilitat, **Reconeixement abans que record** (*Recognition Rather Than Recall*), i el segon principi, **Correspondència entre el sistema i el món real** (amb un *UX copy* natural i icones que reprodueixen la disposició real dels botons d'entrada):

* **Zona central (el llibre/catàleg)**: Presenta les pàgines reals del catàleg a doble pàgina, amb el llistat d'informació i noms dels productes a l'esquerra i la part visual o il·lustració a la dreta (un patró que la UOC confirma que es repeteix als menús de personalització i creació).
* **Cantonada superior dreta**: Mostra en tot moment el saldo monetari actual del jugador, evitant càlculs a cegues.
* **Panell lateral dret (suport no-diegètic)**: Llista de manera neta i fixa les accions i tecles disponibles en aquell context exacte (zoom, passar pàgines, índex, comprar, tornar o sortir). El jugador no ha de memoritzar cap combinació de botons.

### 3.3. Riscos d'Usabilitat i Economia a la Botiga de RDR2

Tot i l'excel·lència estètica del catàleg *Wheeler, Rawson & Co.*, les fonts documenten quatre riscos concrets que Foto-Film Calella 3D ha de corregir abans de traslladar aquest patró a la seva pròpia seu:

| Risc detectat a RDR2 | Evidència a les fonts | Impacte en el jugador | Solució per a Foto-Film Calella 3D |
| :--- | :--- | :--- | :--- |
| **Anuncis falsos distractors** | La UOC (Problema #25) assenyala que els catàlegs barregen articles reals amb reclams publicitaris decoratius falsos. | Confusió visual entre allò que es pot clicar/comprar i el mer atrezzo gràfic. | Separar clarament les fitxes comprables (amb preu i estat destacats) de qualsevol segell o nota editorial històrica. |
| **Tipografia massa petita** | La UOC (Problema #26) i *Prototypr* remarquen que la mida de lletra al catàleg dificulta la lectura a distància. | Fatiga visual i dificultat per llegir especificacions tècniques. | Mantenir l'estètica de paper/arxiu fotogràfic amb tipografia neta, alt contrast i mode de lectura còmode al navegador. |
| **Opacitat sobre l'impacte real** | La UOC (Problema #27) indica que als menús de personalització costa saber com una sella afecta la salut o resistència. | Compra a cegues sense entendre el benefici mecànic de la millora. | Mostrar explícitament a cada càmera i objectiu què desbloqueja (ex. rang d'obturació, *bokeh*, zoom òptic o focus manual). |
| **Desequilibri econòmic (*grinding*)** | *Prototypr* relata la crisi inicial de *Red Dead Online*, amb preus desorbitats que obligaven a tasques repetitives. | Desmotivació per haver de repetir encàrrecs mecànics per un canvi estètic. | Mantenir una escala de preus assequible en tiquets (60–180) combinada amb recompenses generoses del Curs gratuït. |

Un cop identificades aquestes quatre línies vermelles, el pas següent és encaixar les virtuts del model de botiga de RDR2 dins l'arquitectura real i el codi de la seu de **Foto-Film Calella**.

---

## 4. Adaptació a Foto-Film Calella 3D: La Botiga i Seu a la Fàbrica Llobet-Guri

Traslladar el model de RDR2 a **Foto-Film Calella 3D** resulta natural perquè el joc ja compta amb una seu física real i un sistema de progressió arrelat al territori. L'adaptació s'articula al voltant de l'edifici real i dels mòduls de codi del projecte (`FotofilmOffice.ts` i `FotofilmHQ-v2.ts`).

### 4.1. L'Espai Arquitectònic Real com a *Hub* Jugable

Tal com recullen les fitxes patrimonials de *Pobles de Catalunya* i l'*Inventari del Patrimoni Arquitectònic de Catalunya* (fitxa IPA-8425), la **Fàbrica Llobet-Guri** (Carrer de Sant Jaume, 139, coordenades `41.61761, 2.66137`) és un edifici industrial de 1930 projectat per Eusebi Bona i Puig. Arquitectònicament s'organitza en **dues grans naus perpendiculars** a la carretera unides per un **cos central alineat a la via**, amb dos patis interiors, capcers triangulars i obertures verticals simètriques.

Dins la lògica d'espais de joc de Foto-Film Calella 3D, aquesta estructura real permet distribuir les funcions sense recórrer a menús desconnectats del món:

1. **Cos central d'entrada (Recepció, Botiga i Taulell d'Entrega)**: Actua com l'equivalent a la botiga general de RDR2. El mòdul `FotofilmOffice.ts` ja defineix un radi d'interacció física (`OFFICE_INTERACTION_RADIUS_M = 45` metres) al voltant de la seu; en entrar dins d'aquest radi, el jugador pot acostar-se al taulell per entregar les fotografies pendents o consultar les vitrines d'equipament.
2. **Dues grans naus laterals (Espai Expositiu del Festimatge i Aula del Curs)**: Mentre la botiga i l'arxiu operen al cos central, les naus perpendiculars acullen la mega exposició interior de **El Festimatge** —visitable caminant en primera o tercera persona— i el taulell de les 16 pràctiques del **Curs d'Enquadrament**.

### 4.2. Disseny de la Doble Via a Calella: Vitrines 3D i el Catàleg Imprès Foto-Film

Copiant directament la doble via de RDR2 documentada per *Life's Hectic*, el jugador a la Fàbrica Llobet-Guri ha de poder triar entre explorar l'espai físic o operar des del taulell:

* **Via 1 — Vitrines físiques a la nau d'entrada**: Les quatre peces del catàleg es mostren exposades en vitrines il·luminades dins la sala. En acostar-s'hi i mirar-les, apareix un rètol contextual discret (estil RDR2) amb el nom, el preu en tiquets i la tecla directa per inspeccionar o adquirir la peça.
* **Via 2 — El Catàleg Imprès de Foto-Film Calella**: En interactuar amb el taulell o obrir el fulletó de l'entitat, s'obre una interfície esqueuomòrfica de revista o catàleg fotogràfic tradicional. A l'esquerra s'hi mostra l'índex, les especificacions òptiques i la comparativa tècnica respecte a l'equip actual; a la dreta, la il·lustració o vista de l'aparell, la descripció de camp i el botó d'adquisició; a dalt a la dreta, el saldo actual de **tiquets**; i al marge dret, el panell fix de controls visibles.

La taula següent recull els articles reals definits a `SHOP_CATALOG` (`FotofilmHQ-v2.ts`) tal com s'han de presentar dins les pàgines del Catàleg Imprès de Foto-Film Calella, incloent-hi el seu cost i l'impacte mecànic concret per evitar l'opacitat detectada a RDR2.

| Codi | Article al Catàleg | Tipus | Cost | Impacte mecànic visible a la fitxa |
| :--- | :--- | :--- | :--- | :--- |
| `cam_compacta` | **Càmera Compacta / Bridge** | Càmera | `60` tiquets | Afegeix zoom òptic moderat i compensació d'exposició per a capvespres i dies ennuvolats. |
| `cam_reflex` | **Càmera Rèflex / Mirrorless** | Càmera | `180` tiquets | Desbloqueja el triangle d'exposició complet (obturació d'`1/2000` a `6 s`, obertura `f/2.8 – f/16`, ISO), focus manual i sensor net de nit. |
| `lens_85` | **Objectiu Retrat 85 mm** | Objectiu | `95` tiquets | Activa desenfocament de fons (*bokeh*) i atorga la màxima puntuació en retrats i models. |
| `lens_200` | **Teleobjectiu 200 mm** | Objectiu | `140` tiquets | Permet capturar detalls arquitectònics elevats i marcar punts des de Les Torretes o el Far. |

Com a complement integrat en el mateix fulletó, el catàleg pot reservar una secció de **Formació Gratuïta i Complements** on es recorda al jugador que les 16 pràctiques del Curs d'Enquadrament —a cost zero— atorguen tiquets d'iniciació (entre 20 i 50 tiquets per exercici), guies al visor, filtres òptics i acabats cosmètics (com el *Filtre UV Protector*, l'*Acabat Plata Retro* o l'*Anell Vermell Pro*), evitant així qualsevol sensació de *grinding* injustificat.

### 4.3. El Taulell d'Entrega i la Progressió per Emblemes

Un paral·lelisme especialment valuós entre RDR2 i Foto-Film Calella 3D és la relació entre **reputació/estat** i **avantatges logístics a la botiga**. A RDR2, la UOC documenta que assolir un nivell d'honor alt (fins al nivell `+8`) atorga descomptes de fins al `50%` a totes les botigues. A Foto-Film Calella 3D, `FotofilmOffice.ts` ja implementa una mecànica equivalent basada en emblemes i filiació de soci:

* **Fase inicial (0 emblemes)**: El jugador ha de desplaçar-se físicament fins al taulell de la Fàbrica Llobet-Guri (dins del radi de 45 m) per entregar en lot les fotografies acumulades a la safata pendent (`deliverPendingPhotos`), rebent al moment el resum de tiquets guanyats i nous emblemes desbloquejats.
* **Fase consolidada (`>= 1` emblema desbloquejat)**: Es desbloqueja l'enviament directe per **Email** des de qualsevol punt de Calella, eliminant la fricció dels desplaçaments repetitius en etapes avançades mentre es manté la visita a la seu per comprar equipament avançat o visitar el Festimatge.
* **Condició de Soci (`isMember`)**: Mitjançant el registre al taulell de la seu (`toggleMembership`), el jugador accedeix a les medalles per volum (Bronze a 50 fotos, Plata a 100, Or a 200 amb el *God Mode ambiental*) i a la Lliga Social.

---

## 5. Guia d'Implementació UI/UX i Full de Ruta per als Propers Dossiers

Per garantir que la implementació a la interfície web i Three.js superi les mancances detectades als tests d'usabilitat de RDR2, el disseny de la Botiga i Seu de Foto-Film Calella s'ha d'ajustar a aquestes sis regles operatives extretes directament de les fonts d'anàlisi:

1. **Etiquetes d'acció explícites en lloc de Sí/No**: Seguint la recomanació d'*UX Collective* (2024) sobre prevenció d'errors, els botons de confirmació dins el catàleg i el taulell han de portar verbs concrets com **Comprar per 60 tiquets**, **Entregar fotos** o **Tornar al taulell**, mai botons genèrics d'acceptar o cancel·lar.
2. **Panell de controls persistent a la dreta**: En obrir el catàleg o acostar-se a una vitrina, mostrar sempre a la dreta les accions i dreceres actives (`Zoom`, `Passar pàgina`, `Índex`, `Comprar`, `Sortir`) seguint el principi de reconeixement abans que record.
3. **Zero elements decoratius clicables en aparença**: A diferència dels anuncis falsos del catàleg *Wheeler, Rawson & Co.*, cada targeta del Catàleg Foto-Film ha de correspondre exclusivament a un article real o a un servei de la seu, reflectint directament l'estat de `buyItem` a `FotofilmHQ-v2.ts` amb un segell clar: **Ja el tens**, **Disponible** o **Et falten X tiquets**.
4. **Transicions àgils sense bloqueig**: Cal evitar animacions d'obertura lentes en consultar el catàleg o entregar lots de fotos; la UI esqueuomòrfica ha d'aparèixer de forma immediata amb un clic o tecla d'interacció.
5. **HUD d'exploració net i mapa jeràrquic**: Fora de la seu, mantenir el minimapa reduït i els indicadors essencials, reservant el detall dels 34 monuments i icones de circuit per quan el jugador obri o ampliï el mapa de Calella.
6. **Gestió clara d'inventari equipat**: A diferència de la roda saturada d'armes de RDR2, l'equipament comprat a la botiga es desa ordenat a la bossa del fotògraf (càmera activa, objectiu muntat i filtre), permetent canviar entre 24 mm, 50 mm, 85 mm i 200 mm sense desplaçar-se per llistes desordenades.

### Full de Ruta per a la Sèrie de Dossiers de Seccions

Aquest document actua com a plantilla base per documentar la resta de seccions estructurals de **Foto-Film Calella 3D** aplicant la mateixa metodologia (anàlisi de referents reals, identificació de friccions UX i especificació directa sobre els mòduls del joc):

* **Dossier 2 — Visor Fotogràfic i Controls en Primera Persona (`CameraSystem`, `PlayerController`)**: Contrast amb la càmera diegètica de RDR2 i els simuladors fotogràfics (*Lushfoil*, *Umurangi Generation*).
* **Dossier 3 — Mapa Esqueuomòrfic de Calella i Circuits (`CalellaLoader`, `locations-v2.json`)**: Disseny de zoom progressiu, filtres per circuit i marcadors de monument.
* **Dossier 4 — Laboratori Digital i Full de Contactes (`PhotoLab`, `PhotoEvaluator`)**: Presentació física de negatius/contactes, comparativa Original vs. Retocada i prevenció de pèrdua de captures.
* **Dossier 5 — Comunitat, Arxiu Anònim i Exposicions (`CommunityGallery`, `ExhibitionsManager`)**: Votació anònima d'1 a 5 estrelles, panells 3D al Passeig Manuel Puigvert (*La Fira*) i sales interiors de la Fàbrica Llobet-Guri (*El Festimatge*).
