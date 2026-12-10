# Dossier de Disseny UX/UI — Visor Fotogràfic i Controls en Primera Persona: Adaptació de *Red Dead Redemption 2* i Simuladors Fotogràfics a Foto-Film Calella 3D

Aquest document constitueix la segona entrega de la sèrie d'especificacions per seccions de **Foto-Film Calella 3D**, dedicada al cor interactiu del videojoc: la transició entre la caminada d'exploració i el **Visor Fotogràfic en Primera Persona**, el control manual de l'exposició i les òptiques, i l'ergonomia física del moviment (`CameraSystem-v6.ts` i `PlayerController-v3.ts`). Si el primer dossier va establir com la botiga i la seu de la Fàbrica Llobet-Guri beuen de la interfície diegètica de *Red Dead Redemption 2* (RDR2), aquest segon dossier creua aquell model d'immersió neta amb l'anàlisi crítica de simuladors fotogràfics dedicats —*Lushfoil Photography Sim*, *Umurangi Generation*, *Mýrdalssandur, Iceland* i *TOEM*— per dissenyar un visor precís, pedagògic i lliure de mareig o frustracions de control.

---

## 1. Del Món Obert al Visor: Per què la Càmera Diegètica i el Simulacre Defineixen la Immersió

En els videojocs convencionals amb "mode foto", la càmera acostuma a funcionar com una interrupció externa que congela el món i desplega una càmera voladora deslligada del cos del personatge. Per contra, tant *Red Dead Redemption 2* com els jocs on la fotografia és el nucli de la progressió tracten l'acte de fotografiar com una acció física situada dins l'espai tridimensional.

Segons l'estudi *Game | World | Architectonics* (Büchner-Verlag) i la revisió de *6 Juegos Para Fotógrafos*, la càmera d'Arthur Morgan a RDR2 existeix com un objecte físic dins la diègesi del món: el protagonista la sosté amb les seves pròpies mans, fet que obliga el jugador a situar-se en el terreny real (una pradera, un saló o la vora d'un riu) i fins i tot li permet col·locar la càmera per fer-se autoretrats escollint posat i expressió. Aquesta restricció corporal és precisament el que converteix la captura en una experiència d'observació genuïna: com assenyala *Reflections on In-Game Photography* (yusuke3rd), la similitud física entre prèmer el disparador d'una càmera real i prèmer el botó del comandament o ratolí reforça el vincle emocional i la sensació d'estar present a l'escena. Alhora, l'experiència de *Fatal Frame* (PCMag) demostra que passar a la perspectiva en primera persona en alçar la càmera concentra immediatament l'atenció del jugador dins els límits d'enquadrament.

Per calibrar aquest equilibri a **Foto-Film Calella 3D**, la taula següent contrasta les aportacions i els riscos documentats dels cinc referents principals que informen el disseny del visor i els controls.

| Referent | Aportació clau per al visor i controls | Risc o fricció documentada | Decisió per a Foto-Film Calella 3D |
| :--- | :--- | :--- | :--- |
| **Red Dead Redemption 2** | Càmera física diegètica, HUD net durant l'exploració i panell lateral dret de controls visibles (*UX Collective*). | Ambigüitat entre clic simple i pulsació mantinguda en botons blancs (*UOC*); rodes saturades sense ordre (*Prototypr*). | Mantenir exploració neta, mostrar dreceres clares al marge dret dins el visor i usar verbs o icones unívoques. |
| **Lushfoil Photography Sim** | Triangle d'exposició real (obturació fins a `20 s`, obertura, ISO), inclinació lateral, format vertical `90°`, enfocament a mig recorregut i *Camera Smoothing*. | Controls poc intuïtius per canviar lents (*Digitally Downloaded*); bug d'exposició `>= 1 s` que reinicia el FOV; **mareig sever** sense avís inicial. | Canvi directe d'objectiu sense submenús, manteniment estricte del FOV en exposicions llargues i suavitzat de càmera visible des de l'inici. |
| **Umurangi Generation** | Aprenentatge progressiu (lents i color primer; ISO, obturació i obertura després) i selecció àgil d'òptiques (*Game Developer*). | Moviment massa flotant (*kludgy*) en alinear plans prop de baranes i episodis de mareig en 10 minuts (*Steam reviews*). | Moviment sòlid a terra amb velocitats diferenciades i col·lisions precises al voltant de voreres i baranes. |
| **Mýrdalssandur, Iceland** | Velocitats d'obturació reals (`1/2000` a `6 s`), ajupir-se per a plans baixos i esperar el pas dels núvols per buscar contrallums. | Manca d'instruccions inicials, **impossibilitat de saltar** petits obstacles i **impossibilitat de veure les fotos** fetes (*gameplay* Daniele Golina). | Salt habilitat des de l'inici, guia ràpida de tecles visible i accés immediat a la vista prèvia i al full de contactes. |
| **TOEM** | Zoom dinàmic integrat per inspeccionar a distància, trípode amb temporitzador i interacció amb l'entorn des del visor. | Escala 2D isomètrica sense simulació òptica de profunditat de camp ni exposició. | Incorporar el marcatge d'edificis amb teleobjectiu i la funció d'autoretrat/temporitzador dins la càmera 3D. |

Aquest creuament de referents deixa una lliçó inequívoca: el realisme fotogràfic només enamora si va acompanyat d'una resposta corporal previsible i d'una corba d'aprenentatge gradual.

---

## 2. Anatomia del Visor Fotogràfic i Progressió Tècnica

El disseny d'*Umurangi Generation*, explicat pel seu creador Naphtali Faulkner a *Game Developer*, parteix d'una observació pedagògica directa: ensenyar a algú a fer servir una càmera rèflex en una tarda funciona com el tutorial d'un bon videojoc. Cal començar pel bàsic —triar l'enquadrament i una lent— i introduir els controls avançats d'ISO, velocitat d'obturació i obertura quan el jugador ja domina la mirada.

### 2.1. Transició Tercera Persona — Primera Persona — Visor Muntat

A diferència dels jocs que imposen una única perspectiva rígida, `PlayerController-v3.ts` permet al jugador alternar lliurement durant el passeig entre la **tercera persona** (amb la càmera situada a `3.6 m` darrere el personatge i un desplaçament vertical de `0.55 m`, deixant veure l'avatar amb la càmera i l'anell d'objectiu personalitzats) i la **primera persona** (altura d'ulls drets d'`1.68 m`, amb FOV de passeig `DEFAULT_WALK_FOV = 50°`).

Quan el jugador prem el botó de muntar la càmera (`mountCamera` a `CameraSystem-v6.ts`), el sistema executa una transició coherent i reversible:

1. **Desament de la vista prèvia**: `PlayerController-v3.ts` desa internament si el jugador caminava en primera o tercera persona (`viewModeBeforeMount`).
2. **Entrada al visor en primera persona**: L'avatar passa a primera persona, s'oculta la malla pròpia per no obstruir la lent i el camp de visió (`FOV`) s'ajusta exactament a la distància focal de l'objectiu muntat.
3. **Retorn net en desmuntar**: En abaixar la càmera (`unmountCamera`), l'exposició del renderitzador torna al valor base (`1.0`), el FOV es restaura a `50°`, s'anul·la qualsevol pausa d'escena activa i el jugador recupera automàticament la vista que havia triat abans d'enquadrar.

### 2.2. Progressió Esglaonada de Càmeres, Objectius i Triangle d'Exposició

L'arquitectura de `CameraSystem-v6.ts` tradueix fidelment la pedagogia progressiva d'*Umurangi Generation* i el realisme tècnic de *Lushfoil Photography Sim* en tres esglaons d'equipament. Cada nivell de càmera amplia el control real sobre el renderitzat WebGL sense aclaparar el jugador novell des del primer minut.

| Nivell de càmera (`CameraTierId`) | Velocitat d'obturació (`SHUTTER_SPEEDS_SEC`) | Obertura (`APERTURE_STOPS`) | Sensibilitat (`ISO_VALUES`) | Rol pedagògic i límit tècnic |
| :--- | :--- | :--- | :--- | :--- |
| **`mobil_basic`** (Inicial) | `1/1000 s` a `1/15 s` | Fixa a `f/5.6` | Fixa a `100` | Suficient per completar les 16 pràctiques del Curs d'Enquadrament; limita la captura nocturna i de moviment ràpid. |
| **`compacta_bridge`** (60 tiquets) | `1/2000 s` a `1 s` | Fixa / prioritat bàsica | `100` a `1600` | Permet congelar el tren R1 o gavines (`1/2000 s`) i treballar al capvespre o en dies ennuvolats sense soroll excessiu. |
| **`reflex_mirrorless`** (180 tiquets) | `1/2000 s` a `6 s` (10 passos) | `f/2.8`, `4.0`, `5.6`, `8.0`, `11`, `16` | `100` a `3200` (6 passos) | Triangle d'exposició manual complet i enfocament manual (`focusDistanceM`) per a llargues exposicions nocturnes i retrats amb *bokeh*. |

Aquest escalat es combina amb les quatre distàncies focals definides a `LENS_FOV_DEG` (`CameraSystem-v6.ts`):

* **Gran angular `24 mm` (`73.7°` FOV, longitud `0.06 m`)**: Indispensable per a places estretes del nucli antic (Plaça de l'Església, Plaça de l'Ajuntament) i panoràmiques costaneres des del Far.
* **Fix estàndard `50 mm` (`39.6°` FOV, longitud `0.09 m`)**: Perspectiva natural equilibrada per a façanes modernistes i fotografia de carrer.
* **Retrat `85 mm` (`23.9°` FOV, longitud `0.14 m`)**: Comprimeix el fons i potencia el desenfocament selectiu en retrats de vianants i models.
* **Teleobjectiu `200 mm` (`10.3°` FOV, longitud `0.24 m`)**: Captura detalls arquitectònics elevats (com la Portada dels Apòstols o les torres d'aigua) i permet marcar localitzacions a distància des de miradors elevats com Les Torretes o el Far.

Cal destacar que, a diferència del defecte detectat a *Lushfoil Photography Sim* —on seleccionar una obturació d'`1 s` o superior feia perdre el camp de visió de l'objectiu i tornava al FOV estàndard—, `CameraSystem-v6.ts` desacobla `applyLensFov()` d'`applyExposureToRenderer()`, garantint que un `24 mm` o un `200 mm` mantinguin intacte el seu angle de visió fins i tot en exposicions nocturnes de `6 s`.

---

## 3. Ergonomia del Moviment, Ajupir-se, Saltar i Pausa d'Escena

Un visor fotogràfic excel·lent fracassa si el personatge se sent maldestre en moure's per l'escenari. Tant les crítiques de *Mýrdalssandur, Iceland* com les ressenyes d'*Umurangi Generation* a Steam demostren que la llibertat física és la base d'un bon enquadrament: el fotògraf necessita caminar a ritme pausat per observar, córrer per no perdre un tren o una llum de capvespre, ajupir-se per buscar un contrapicat i saltar una vorera o un muret baix.

### 3.1. Paràmetres Físics de Desplaçament (`PlayerController-v3.ts`)

Les constants implementades a `PlayerController-v3.ts` estableixen una resposta corporal sòlida i previsible:

* **Ritmes de desplaçament diferenciats**: Caminada normal a `4.5 m/s`, carrera a `8.5 m/s` (amb opció de commutar el còrrer amb un toc, seguint la bona pràctica d'accessibilitat de *Prototypr* per evitar fatiga al canell) i desplaçament ajupit a `2.4 m/s`.
* **Ajupir-se fluid per a composició baixa**: En prémer ajupir-se, l'altura dels ulls transita suaument (`lerp` amb factor `12 * deltaSec`) des d'`1.68 m` fins a `0.92 m`, permetent contrapicats nets de façanes modernistes i reflexos en tolls d'aigua després de la pluja sense salts bruscos de càmera.
* **Salt habilitat amb gravetat realista**: Amb `JUMP_VELOCITY = 5.4 m/s` i `GRAVITY = 15.0 m/s²`, el jugador supera sense fricció voreres altes, graons del Passeig Manuel Puigvert o roques baixes de la Platja de les Roques, corregint la frustració principal documentada a *Mýrdalssandur*.

### 3.2. Pausa Breu d'Escena, Marcatge i Autoretrats

A la vida real i en mons dinàmics, un instant decisiu —el pas del tren **Rodalies R1** pel litoral, el gir del feix del Far o una gavina travessant el quadre— dura una fracció de segon. Per equilibrar el repte d'oportunitat amb la comoditat d'enquadrament, `CameraSystem-v6.ts` incorpora `toggleScenePause()`: mentre el visor està muntat, el jugador pot congelar momentàniament el món (`isScenePaused = true`) per ajustar amb precisió l'enquadrament, l'obturació o el focus abans de disparar, una mecànica inspirada en els modes foto d'acció però acotada dins el visor del fotògraf. En paral·lel, les eines d'objectiu prestat (`borrowedLens`), marcatge de localitzacions amb teleobjectiu (`taggedLocationIds`, com els prismàtics o la càmera de *TOEM* i *Far Cry 3*) i els reptes d'autoretrat amb temporitzador (`Autoinclou-te` a la Lliga Social) amplien les possibilitats creatives sense sortir de la diègesi.

---

## 4. Friccions Documentades a Evitar: Mareig (*Motion Sickness*), Controls Opacs i Errors de RDR2

Les anàlisis d'usabilitat de la UOC sobre RDR2, la crítica de *Digitally Downloaded* sobre *Lushfoil Photography Sim*, les valoracions d'*Umurangi Generation* a Steam i el *gameplay* de *Mýrdalssandur* identifiquen cinc riscs greus capaços d'expulsar el jugador en menys de deu minuts. La taula següent fixa la resposta tècnica obligatòria per a **Foto-Film Calella 3D**.

| Risc documentat als referents | Evidència a les fonts | Impacte en el jugador | Mesura obligatòria a Foto-Film Calella 3D |
| :--- | :--- | :--- | :--- |
| **Mareig sever en primera persona** | *Digitally Downloaded* va patir nàusees en 10–30 minuts a *Lushfoil* per manca d'avís inicial i suavitzat ocult; usuaris d'*Umurangi* ho reporten en 10 minuts. | Abandonament immediat del joc per malestar físic. | Permetre explorar en **tercera persona** per defecte, oferir **Suavitzat de càmera** visible a l'inici i mantenir una transició suau sense balanceig artificial del cap (*head bob*). |
| **Canvi lent o feixuc d'objectius** | El crític de *Lushfoil* es queixa de no poder canviar lents al vol i d'haver d'entrar en menús; la UOC critica la roda saturada de RDR2. | Pèrdua del moment fotogràfic i trencament del ritme. | Canvi directe d'objectiu des del visor (`24 mm`, `50 mm`, `85 mm`, `200 mm`) amb la roda o tecles numèriques, sense rodes giratòries desordenades. |
| **Manca d'instruccions inicials** | El jugador de *Mýrdalssandur* va començar sense saber treure la càmera ni quines tecles premer (*"la peor pesadilla"*). | Bloqueig inicial i clics accidentals. | Mostrar al marge inferior dret (estil RDR2) l'avís net per muntar la càmera i activar un panell lateral de controls dins el visor (*UX Collective*). |
| **Ambigüitat entre clic i pulsació mantinguda** | El Subjecte 4 de la UOC va criticar que les icones circulars blanques de RDR2 no indiquen si cal un clic o mantenir premut. | Frustració i errors repetits d'execució. | Assignar accions directes d'un sol clic o tecla per a totes les funcions del visor; si alguna acció requereix mantenir premut, indicar-ho explícitament en text. |
| **Incapacitat de revisar les captures** | A *Mýrdalssandur* no es poden veure les fotos fetes; a *Lushfoil* cal sortir o fer captura de pantalla externa. | Sensació d'estar fotografiant a cegues sense feedback d'aprenentatge. | Oferir accés directe al **Full de Contactes** i a la vista prèvia immediata dins el joc en abaixar la càmera o en acabar la sortida. |

Aquest conjunt de salvaguardes transforma la complexitat tècnica d'una càmera rèflex en un entorn accessible tant per a fotògrafs experimentats com per a nous aprenents.

---

## 5. Especificació UI/UX del Visor i Controls per a Foto-Film Calella 3D

Per tancar la integració amb `CameraSystem-v6.ts`, `PlayerController-v3.ts` i les guies pedagògiques del **Curs d'Enquadrament** (`FotofilmHQ-v2.ts`), la interfície del visor i els controls s'han d'implementar seguint aquestes sis regles operatives:

1. **Panell lateral dret de controls visibles dins el visor**: Seguint el principi de *reconeixement abans que record* documentat per *UX Collective* a RDR2, quan el visor està muntat es mostra a la dreta una llegenda vertical discreta i nítida amb les accions actives: **Disparar** (`Clic`), **Pausa d'escena** (`P`), **Ajupir-se** (`C`), **Canviar objectiu** (`Roda` / `1-4`), **Guia de composició** (`G`) i **Desmuntar visor** (`F` / `Esc`).
2. **Barra telemètrica minimalista a la base del visor**: En lloc d'omplir les cantonades amb botons dispersos, la vora inferior del visor reuneix en una línia semitransparent d'alt contrast només els paràmetres reals de la càmera activa: lent (`50 mm`), obturació (`1/250 s`), obertura (`f/5.6`), sensibilitat (`ISO 100`) i nivell de càmera (`Mòbil`, `Compacta` o `Rèflex`), bloquejant visualment els valors que encara no estan desbloquejats al nivell actual.
3. **Guies de composició desbloquejables i format vertical**: El visor dibuixa directament sobre l'enquadrament les guies obtingudes al Curs d'Enquadrament (`activeGuide`) —**Nivell d'horitzó** (Pràctica #5), **Regla dels terços**, **Proporció àuria** (Pràctica #9) i **Simetria dinàmica** (Pràctica #16)— i permet girar l'enquadrament `90°` per a la Pràctica #2 (*Horitzontal 0 – Vertical 1*), inspirat en *Lushfoil*.
4. **Controls tàctils adaptats sense superposició**: En pantalles tàctils, aprofitar els mètodes ja existents a `PlayerController-v3.ts` (`setVirtualJoystick`, `setTouchModifiers`, `triggerJump`) situant el joystick virtual a l'esquerra i els botons de salt, ajupir-se i disparador a la dreta, evitant tapar el centre de l'enquadrament.
5. **Feedback immediat de bloqueig d'enfocament i subjecte**: En apuntar un dels 34 monuments de Calella o un personatge, el visor mostra discretament el nom de la localització detectada pel *raycaster* (`targetedLocation`) i un senyal verd d'enfocament net (equivalent al mig recorregut d'R2 a *Lushfoil*), sense revelar la puntuació numèrica fins a l'entrega per preservar la mirada artística.
6. **Menú d'accessibilitat visible des del minut zero**: Incloure a la pantalla inicial i al menú ràpid de pausa (a primer nivell, mai amagat com a RDR2) un interruptor clar de **Confort visual / Anti-mareig** (suavitzat alt de càmera, alternança a tercera persona per defecte i desactivació de vinyetatge dinàmic).
