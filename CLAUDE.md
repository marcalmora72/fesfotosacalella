# CLAUDE.md — Fotofilm Calella 3D

## 1. Visió General i Identitat del Projecte

**Fotofilm Calella 3D** és un videojoc d'exploració urbana i fotografia en tercera i primera persona ambientat en una reconstrucció tridimensional a escala real de la ciutat de **Calella** (Maresme). El jugador recorre els carrers, places, edificis patrimonials, platges i miradors de la vila per capturar fotografies que nodreixen l'arxiu de l'entitat **Fotofilm Calella**, obtenir tiquets de bescanvi per millorar el seu equipament fotogràfic, formar-se al curs d'enquadrament, participar en concursos i exposicions locals i assolir medalles de reconeixement.

L'experiència s'executa directament al navegador web (escriptori i mòbil en orientació horitzontal) mitjançant **Vite, TypeScript i Three.js**, combinant cartografia oficial oberta amb mecàniques provades de jocs de fotografia contemporanis.

### Principis rectors de disseny
* **Captures reals del jugador**: L'àlbum personal i l'arxiu comunitari desen sempre la imatge exacta renderitzada al llenç WebGL pel jugador, sense substituir mai les fotografies per imatges d'estoc prefabricades, seguint la filosofia documentada per *Umurangi Generation*. A més, el jugador sempre pot revisar les seves captures a l'instant o al full de contactes.
* **Exploració realista i fluida sense frustracions**: Inspirada en la sensació immersiva de caminar per un entorn real de *Mýrdalssandur, Iceland* (cercar contrallums, esperar que passi un núvol o baixar el punt de vista), però corregint-ne els punts de fricció: el jugador disposa de moviment complet (**caminar, córrer, ajupir-se i saltar** petits obstacles), límits de mapa clars i indicacions inicials transparents des del primer minut a **Fotofilm Calella**.
* **Aprenentatge progressiu de la tècnica**: El jugador comença amb recursos bàsics i desbloqueja gradualment càmeres, objectius i controls del triangle d'exposició (ISO, velocitat d'obturació des d'`1/2000` fins a llarga exposició de segons, i obertura/bokeh com `f/5.6`), adoptant l'enfocament didàctic de *Lushfoil Photography Sim* i *Umurangi Generation*, reforçat pel curs pràctic d'enquadrament de Fotofilm Calella.
* **Comunitat i territori vius**: Les fotografies entregades i exposades modifiquen dinàmicament el comportament dels vianants als carrers de Calella (mecànica inspirada en *We Become What We Behold*), mentre que la seu de **Fotofilm Calella** centralitza el curs de fotografia, el taulell d'encàrrecs, la botiga d'equipament i la votació anònima de l'arxiu.

---

## 2. Arquitectura Tècnica i Stack

El projecte utilitza una arquitectura web lleugera optimitzada per a càrrega ràpida en dispositius mòbils i renderitzat 3D fluid.

| Capa | Tecnologia | Responsabilitat principal |
| :--- | :--- | :--- |
| **Motor 3D** | Three.js + WebGL2 | Renderitzat de l'escena urbana, il·luminació dinàmica, clima, profunditat de camp i captura del llenç (`Canvas` / `WebGLRenderTarget`). |
| **Aplicació i UI** | Vite + TypeScript | Estat del joc, HUD tàctil/escriptori, visor de càmera, laboratori de retoc digital, àlbum i taulell de Fotofilm Calella. |
| **Compressió 3D** | glTF Binary (`.glb`) + Draco | Càrrega optimitzada de la malla base de Calella (`calella_base.glb`) generada des de Blender. |
| **Backend comunitari** | Supabase o Firebase (lleuger) | Emmagatzematge de fotografies anònimes de l'arxiu, votacions de 5 estrelles, perfils de soci, medalles i rànquings de concursos. |
| **Persistència local** | IndexedDB / LocalStorage | Desat de l'àlbum personal (captures PNG/JPG i fitxes tècniques), equipament desbloquejat, progrés del curs i progrés offline. |

### Estructura recomanada del repositori
Aquesta organització modular separa el motor gràfic, les dades geogràfiques de Calella, els sistemes fotogràfics i la interfície d'usuari per facilitar el desenvolupament incremental:

* `src/core/Engine.ts`: Inicialització del `WebGLRenderer`, escena, cicle de renderitzat, gestió de qualitat gràfica (*Normal* / *Low-Poly*) i postprocessat (bokeh, exposició, pluja).
* `src/core/CalellaLoader.ts`: Càrrega de `calella_base.glb` amb `DRACOLoader`, conversió de coordenades geogràfiques (lat/lon) a metres locals `(X, Z)` centrats a l'origen `(0, 0, 0)` i gestió de punts d'interès.
* `src/core/EnvironmentController.ts`: Cicle de llum (**Dia**, **Capvespre**, **Nit**), clima (**Assolellat**, **Núvol**, **Plujós**), pas realista de núvols sobre el sol per jugar amb contrallums, reflexos sobre paviment mullat, feix giratori del Far de Calella i pas periòdic del tren **Rodalies R1**.
* `src/player/PlayerController.ts`: Moviment en tercera i primera persona (WASD + ratolí en escriptori; joystick virtual en mòbil) amb accions de **caminar, córrer, ajupir-se** (per a angles baixos) i **saltar** petits obstacles/voreres; col·lisions suaus, límits clars de la zona jugable, pausa breu d'escena i selector de posat/expressió per a autoretrats.
* `src/camera/CameraSystem.ts`: Transició a primera persona (visor fotogràfic), guies de composició (terços, proporció àuria, simetria dinàmica), canvi de cos de càmera i objectius (`24 mm`, `50 mm`, `85 mm - 200 mm`), triangle d'exposició complet (obturació `1/2000` a `6 s`, obertura i ISO), enfocament manual, marcatge amb teleobjectiu i generació de la captura real.
* `src/camera/PhotoEvaluator.ts`: Motor de puntuació que calcula la novetat respecte a l'arxiu, la dificultat d'accés, la composició (regla dels terços), l'oportunitat, la categoria de persones i el multiplicador d'Original vs. Retocada.
* `src/lab/PhotoLab.ts`: Editor de retoc digital previ a l'entrega (exposició, contrast, saturació, temperatura de color, nitidesa, retall/*cropping* en diferents relacions d'aspecte i filtres predefinits).
* `src/world/NpcCrowdSystem.ts`: Gestió de vianants, grups i models als carrers, i reacció dinàmica de la població a les fotografies populars o exposades a **La Fira**.
* `src/world/ExhibitionsManager.ts`: Gestió dels panells físics al **Passeig Manuel Puigvert** (**La Fira**) i dels espais interiors de la **Fàbrica Llobet-Guri** (**Festimatge**).
* `src/data/locations.json`: Catàleg georeferenciat de les més de 30 localitzacions reals de Calella.
* `src/ui/`: Components per al `HUD.ts` (amb guia inicial clara), `ContactSheet.ts` (full de contactes), `AlbumView.ts` (amb descàrrega, compartició i viatge ràpid) i `FotofilmHQ.ts` (botiga, curs de fotografia, arxiu anònim, votació de 5 estrelles, carnet de soci i tauler de concursos).

---

## 3. Pipeline Geoespacial i Modelat 3D de Calella

El món 3D es construeix exclusivament a partir de dades cartogràfiques obertes i gratuïtes, evitant dependències de Google 3D Tiles de pagament o captures restringides, tal com documenten les guies de BlenderGIS, Blosm i Geomatico del projecte.

### 3.1. Fonts de dades i llicències obligatòries
Totes les capes cartogràfiques s'integren respectant l'atribució legal als crèdits de l'aplicació:

| Capa de dades | Proveïdor oficial | Especificació tècnica | Requisit d'atribució |
| :--- | :--- | :--- | :--- |
| **Edificis 3D** | Dirección General del Catastro (INSPIRE) / OpenStreetMap | Polígons amb alçada real/plantes per extrusió (WFS / ATOM). | Atribució a Catastro INSPIRE i `© OpenStreetMap contributors (ODbL)`. |
| **Xarxa viària i parcs** | OpenStreetMap (via Blosm / BlenderGIS) | Carrers, passejos, vies del tren R1, places i zones verdes. | `© OpenStreetMap contributors (ODbL v1.0)`. |
| **Relleu del terreny** | Institut Cartogràfic i Geològic de Catalunya (ICGC) | LiDAR Territorial 3a cobertura (densitat mínima 8 punts/m²; MDE 50 cm). | Reconeixement `ICGC (CC BY 4.0)`. |
| **Ortoimatge base** | ICGC / PNOA (IGN-CNIG) | Ortofoto simultània de 15 cm de resolució per a texturitzat de terra, sorra i costa. | Reconeixement `ICGC (CC BY 4.0)` / `IGN-CNIG`. |

### 3.2. Regles de modelat modular i exportació (`build_city_glb.py`)
El procés de preparació a Blender segueix el script `build_city_glb.py` ja existent al projecte i aplica les regles de reconstrucció modular optimitzades per a WebGL:

* **Divisió per zones a partir d'1 km**: Delimitar inicialment el nucli central en un radi d'1 km i treballar Calella per illes o sectors (**Nucli Antic**, **Front Marítim i Passeig**, **Far i Les Torretes**, **Zona Industrial Llobet-Guri**) abans d'unir-los al fitxer mestre.
* **Modelar en pla, projectar al terreny després**: Aixecar i validar la geometria de les illes d'edificis sobre superfície plana; un cop validades, aplicar les cotes del terreny LiDAR de l'ICGC i enfonsar lleugerament la base dels edificis (`BUILDING_SINK_Z = -1.5 m`) per evitar volums flotants als pendents del Capaspre (Far i Les Torretes).
* **Sense textures fotogràfiques en carrers estrets**: Als carrers estrets del nucli antic (com el Carrer de l'Església o Francesc Bartrina), evitar projeccions fotogràfiques deformades; prioritzar volums arquitectònics nets amb materials diferenciats i finestres emissives per a les escenes de capvespre i nit.
* **Centrat a l'origen i compressió Draco**: Desplaçar tota la geometria centrada a `(0, 0, 0)` abans d'aplicar transformacions per evitar tremolors de precisió en coma flotant dins Three.js, convertir les corbes de carrers a malles amb un gruix vertical (`0.15 m`) i exportar amb compressió Draco (nivell 6) a `calella_base.glb`.
* **Edificis singulars (*Hero Assets*)**: Substituir els blocs genèrics del Catastro per malles detallades en les fites principals (**Església de Santa Maria i Sant Nicolau**, **Teatre de l'Orfeó Calellenc**, **Fàbrica Llobet-Guri**, **Mercat Municipal**, **Far de Calella**, **Les Torretes** i **Caseta de treure barques**).

---

## 4. Bucle Principal de Joc (Gameplay Loop)

El joc combina l'exploració realista de *Mýrdalssandur* i *Lushfoil* amb la progressió d'encàrrecs de *TOEM* i l'avaluació econòmica d'*Umurangi Generation* i *New Pokémon Snap*:

1. **Preparació a Fotofilm Calella**: El jugador rep instruccions clares des del primer minut, consulta les pràctiques del **Curs de Fotografia**, el tauler d'encàrrecs especials, els concursos actius o les novetats de l'arxiu comunitari, i equipa la càmera i l'objectiu desitjats.
2. **Exploració i reconeixement**: Passeja per Calella amb llibertat per **caminar, córrer, ajupir-se** (angles baixos/contrapicats) i **saltar** petits desnivells o voreres, amb límits del mapa visibles i sense punts morts. Des de punts elevats com **Les Torretes** o el **Far de Calella**, pot utilitzar el teleobjectiu per escanejar el mapa i marcar edificis pendents o personatges d'encàrrecs especials (mecànica inspirada en *Far Cry*).
3. **Captura fotogràfica**: Obre el visor en primera persona, cerca el contrallum o espera que passi un núvol per obtenir la llum òptima, ajusta la distància focal, l'obturació (`1/2000` fins a segons), l'obertura i el focus manual, o activa una **pausa breu d'escena** (inspirada en *Horizon Zero Dawn* i *Red Dead Redemption 2*) per congelar un instant fugaç (el pas del tren R1 o un vianant) o escollir posat i expressió en autoretrats. Totes les captures es poden revisar immediatament.
4. **Full de contactes (*Final Fantasy XV*)**: En finalitzar la sortida o canviar de cicle lumínic, s'obre un full de contactes amb totes les preses de la sessió per descartar les fallides, desar-les a l'àlbum o enviar-les al laboratori.
5. **Laboratori de retoc digital (opcional)**: Abans de l'entrega, el jugador pot revelar la foto ajustant valors, re-enquadrant (*cropping*) o aplicant filtres.
6. **Entrega, valoració i progressió**: Al taulell de **Fotofilm Calella**, cada fotografia es compara amb l'arxiu existent i es bescanvia per **tiquets** (que desbloquegen nou equipament) i punts per a concursos i medalles.

---

## 5. Equipament Fotogràfic, Llum i Clima

### 5.1. Progressió de càmeres i objectius
Cap equipament avançat està disponible d'inici; tot es desbloqueja bescanviant els tiquets obtinguts a Fotofilm Calella:

| Categoria | Model | Capacitats i limitacions |
| :--- | :--- | :--- |
| **Càmera inicial** | **Mòbil bàsic** | Zoom digital limitat; sensor senzill amb soroll visual i baixa nitidesa en entorns foscos o plujosos; sense control manual d'obertura. Suficient per cursar les 16 pràctiques d'enquadrament del curs. |
| **Càmera intermèdia** | **Compacta / Bridge** | Zoom òptic moderat, control bàsic de compensació d'exposició i velocitat d'obturació esglaonada; millor resposta al capvespre o en dies ennuvolats. |
| **Càmera avançada** | **Rèflex / Mirrorless** | Objectius intercanviables, triangle d'exposició complet (obturació des d'`1/2000` fins a llarga exposició d'`1 s – 6 s`, obertura regulable com `f/2.8 – f/5.6 – f/11`, ISO), *focus peaking* manual i sensor net de nit. |
| **Objectiu angular** | **Gran angular (24 mm)** | Indispensable per a places estretes (Plaça de l'Ajuntament, Carrer de l'Església) i grans panoràmiques des de Les Torretes o el Far. |
| **Objectiu estàndard** | **Fix estàndard (50 mm)** | Perspectiva equilibrada i lluminosa per a façanes modernistes (Orfeó Calellenc, Mercat Municipal, Ca l'Aleix Serra). |
| **Teleobjectiu** | **Teleobjectiu (85 mm – 200 mm)** | Especialitzat en retrats amb desenfocament de fons (*bokeh* a 85 mm), detalls arquitectònics elevats (Portada dels Apòstols, torres d'aigua), marcatge des de miradors i preses a llarga distància. |

### 5.2. Cicles de llum i condicions climàtiques
El món dinàmic alterna **3 franges horàries** (**Dia**, **Capvespre**, **Nit**) i **3 estats meteorològics** (**Assolellat**, **Núvol**, **Plujós**):

* **Impacte tècnic sobre la captura**: En dia assolellat el mòbil bàsic rendeix correctament; al capvespre i en dia ennuvolat cal ajustar l'exposició (o esperar que s'obri un clar entre els núvols); de nit i sota la pluja el mòbil genera soroll i trepidació, incentivant l'adquisició de la càmera Rèflex/Mirrorless i lents lluminoses.
* **Atmosfera visual i novetat**: La pluja activa tolls i reflexos dels fanals al paviment del Carrer de l'Església i del Passeig Manuel Puigvert. Si l'arxiu només conserva fotos diürnes d'un monument, entregar-ne una de nit o sota la pluja atorga un bonus elevat de novetat.
* **God Mode ambiental**: En assolir l'**Emblema d'Or (200 fotos entregades com a soci)**, el jugador desbloqueja el control manual d'hora del dia, clima i boira per planificar sessions fotogràfiques a mida, seguint el model de recompensa de *Lushfoil Photography Sim*.

---

## 6. Sistema de Valoració, Retoc i Persones

### 6.1. Criteris de càlcul del valor del tiquet
L'algorisme de `PhotoEvaluator.ts` calcula el valor en tiquets combinant els factors següents:

1. **Novetat respecte a l'arxiu (Factor determinant)**: Compara la posició, l'angle de càmera, l'objectiu i les condicions de llum/clima amb les fotos ja arxivades. Si la vista és gairebé idèntica a una existent, el valor cau en picat; si aporta un punt de vista inèdit o una condició climàtica no documentada, multiplica el premi.
2. **Dificultat d'accés**: Les captures fetes en punts elevats o allunyats (**Les Torretes**, **Far de Calella**, cales de **Roca Grossa** o **la Vinyeta**, **Mas Salvador de Capaspre**) puntuen més que les zones planes cèntriques.
3. **Enquadrament i tècnica**: Avalua la presència i centratge del subjecte (regla dels terços), la nitidesa segons la càmera/velocitat d'obturació i l'absència d'obstacles que tapin el monument.
4. **Oportunitat / Moment únic**: Bonus especial per capturar esdeveniments dinàmics (pas del tren **R1** pel passeig, encès del feix del Far al capvespre, detall del finestral gòtic de **Can Llort**).

### 6.2. Foto Original vs. Foto Retocada
Abans de l'entrega, el laboratori digital (`PhotoLab.ts`) permet modificar exposició, contrast, saturació, temperatura i nitidesa, aplicar retalls (*cropping*) o aplicar filtres (blanc i negre, pel·lícula analògica, contrast nocturn).

* **Foto Original (Sense retocar)**: Obté un **multiplicador de tiquets superior** pel seu valor documental pur, és obligatòria en encàrrecs exigents (*«sense filtres»*) i desbloqueja la insígnia **Purista**.
* **Foto Retocada**: Rep un **valor base de tiquets inferior** a l'original, però permet rescatar captures nocturnes o ennuvolades fetes amb equipament modest i destacar estèticament a la votació anònima de la comunitat.
* Tant a l'àlbum com a l'arxiu apareix sempre l'etiqueta **«Original»** o **«Retocada»**.

### 6.3. Puntuació per presència de persones
Les fotografies que inclouen personatges es classifiquen en tres nivells amb recompenses diferenciades:

* **Gent de fons (Ambient / Carrer)**: Vianants passejant que aporten escala i realisme al lloc; dona un petit bonus d'ambient, però resta punts de composició si tapen el monument objectiu.
* **Fotos de grup (Costumisme)**: Grups interactuant (terrasses, banyistes a la Platja de Garbí, Mercat Municipal); valor mitjà-alt si tots els membres queden ben enquadrats sense retalls (recomanat `24 mm` o `50 mm`).
* **Retrat o Model (1 o 2 persones)**: Categoria amb la **màxima puntuació tècnica**. Premia l'ús d'objectius de retrat (`85 mm`) amb *bokeh*, la col·locació dels ulls/rostre als punts dels terços, el posat del model i la il·luminació de capvespre o nocturna.

---

## 7. Comunitat, Socis, Medalles, Curs i Esdeveniments de Fotofilm Calella

### 7.1. Accés obert vs. Carnet de Soci
* **Sense ser soci**: Qualsevol jugador pot explorar Calella, realitzar el **Curs de Fotografia**, entregar fotos a l'arxiu, guanyar tiquets, comprar càmeres/objectius i participar en certàmens oberts.
* **Soci de Fotofilm Calella**: Necessari per accedir al **quadre d'honor oficial**, rebre les medalles per volum, desbloquejar insígnies honorífiques i competir a la **Lliga Social**.

### 7.2. Medalles per volum i insígnies especials (només socis)
* **50 fotos entregades**: **Emblema de Bronze** (Fotògraf/a Novell/a).
* **100 fotos entregades**: **Emblema de Plata** (Fotògraf/a Consolidat/da).
* **200 fotos entregades**: **Emblema d'Or** (Arxiver/a de la Ciutat) + desbloqueig del *God Mode* ambiental.
* **Insígnies de mestratge i temàtiques**: **Mestre Fotògraf** (Emblema d'Or i màxima puntuació en reptes avançats), **Ull Únic** (màxima novetat a l'arxiu), **Purista** (sèrie de fotos originals sense retocar), **Més Votat** (lideratge en estrelles de la comunitat), **Cronista del Nucli Antic**, **Especialista en Modernisme**, **Vigilant del Litoral i del Far** i **Caçador de l'R1**.

### 7.3. Arxiu comunitari anònim (Votació de 5 estrelles)
Tots els jugadors poden consultar les fotografies entregades per altres usuaris a l'arxiu de **Fotofilm Calella**, filtrant per localització, clima o popularitat. Durant la visualització per votar, **no es mostra el nom de l'autor** per garantir una puntuació justa d'**1 a 5 estrelles**. Les puntuacions altes **revaloritzen el valor en tiquets** que rep l'autor original i sumen punts per a la insígnia del **Més Votat**.

### 7.4. Concursos, lligues i exposicions reals
Participar amb una fotografia en qualsevol d'aquests esdeveniments aplica un **multiplicador de valor als tiquets** i atorga un segell especial a l'àlbum:

| Modalitat | Accés | Espai / Mecànica principal |
| :--- | :--- | :--- |
| **Arxiu general** | Obert | Entrega lliure al taulell de Fotofilm Calella. |
| **Lliga Forània** | Obert (socis i no socis) | Competició periòdica per punts en localitzacions i temàtiques variades. |
| **Concurs Carpinell** | Obert | Certamen especial amb bases temàtiques pròpies de patrimoni i detall urbà. |
| **Concurs Torretes** | Obert | Certamen centrat en el litoral, miradors, paisatge i vistes icòniques de Calella. |
| **La Fira** | Obert (selecció) | **Exposició al carrer al Passeig Manuel Puigvert**: les fotos seleccionades es mostren en panells 3D al passeig i alteren l'afluència de vianants (*impacte viu*). |
| **El Festimatge** | Obert (selecció) | **Mega exposició interior dins la Fàbrica Llobet-Guri**: nau visitable caminant per recórrer les sales amb les sèries destacades del festival. |
| **Lliga Social** | **Només socis** | Competició interna amb **tema obligat** per ronda (adaptació dels 9 jocs creatius de Xataka Foto). |

### 7.5. Els 9 temes obligats de la Lliga Social
Cada ronda de la Lliga Social imposa una de les 9 regles creatives següents:
1. **Accés restringit**: Només mode manual, un únic objectiu fix (p. ex. `50 mm`), sense persones o dins d'un sol carrer.
2. **La dotzena del forner**: Fer 13 fotografies completament diferents des d'un punt fix sense moure's ni un pas.
3. **Deu estranys**: Aconseguir 10 retrats de vianants/NPCs desconeguts en entorns concorreguts.
4. **Deu per una**: Entregar 10 composicions diferents d'un únic monument o subjecte.
5. **Imitant que és gerundi**: Recrear amb màxima fidelitat una fotografia històrica o postal de l'arxiu (mateixa llum, clima i angle).
6. **Autoinclou-te**: Integrar el propi personatge de manera creativa (reflexos en aparadors, ombres llargues al capvespre o temporitzador amb posat).
7. **Sopa de lletres**: Capturar formes arquitectòniques, ombres o rètols que dibuixin lletres per formar una paraula.
8. **Fotopopurri**: Papereta aleatòria amb un concepte visual obligatori (*reflex*, *ombra*, *mitjà de transport*, *desenfocament de moviment*, *profunditat de camp*, *arbre*).
9. **Pel·lícula virtual**: Sortida amb rodet limitat a 24 o 36 trets sense possibilitat d'esborrar captures fins a l'entrega.

### 7.6. Curs de Fotografia d'Enquadrament i Composició (16 Pràctiques)
Des de **Fotofilm Calella** s'ofereix un curs obert a tothom per entrenar l'ull fotogràfic des del primer dia, dissenyat perquè es pugui completar fins i tot amb el **mòbil bàsic** sense necessitat d'equipament avançat (seguint l'enfocament dels 16 jocs d'enquadrament de *dzoom*).

* **Recompenses formatives**: Cada pràctica superada atorga un **lot de tiquets d'iniciació** i desbloqueja progressivament **guies visuals al visor** (quadrícula dels terços, proporció àuria, simetria dinàmica i nivell d'horitzó). Completar els 16 mòduls atorga el **Diploma d'Enquadrament de Fotofilm Calella**.
* **Els 16 exercicis pràctics del curs**:
  1. **Director/a de Cine**: Explicar una història amb un guió breu i un màxim de 15 fotografies fent servir elements metafòrics en l'enquadrament.
  2. **Horitzontal 0 – Vertical 1**: Fotografiar un mateix motiu en format horitzontal i vertical, i competir superant la presa guanyadora amb l'altra orientació.
  3. **Fotògraf/a Inclòs/a**: Incorporar el propi personatge dins l'escena (amb trípode/temporitzador o retrat sense rostre), reservant espai a la composició per practicar la llei de la mirada o el moviment.
  4. **Dia de Neteja**: Repetir el mateix enquadrament eliminant un element secundari a cada foto fins a deixar únicament el subjecte protagonista.
  5. **Per Damunt i Per Sota**: Capturar 10 fotos trencant l'altura habitual dels ulls: 5 per sobre del cap (picat o normal elevat) i 5 per sota dels genolls (contrapicat o arran de terra, aprofitant l'acció d'ajupir-se).
  6. **Sessió amb 3 Objectes**: Posar a prova la regla dels imparells fotografiant 1, 2 i 3 elements similars per comparar simetria estàtica vs. dinamisme imparell.
  7. **Equilibrant l'Escena**: Situar un element potent en un punt fort dels terços i equilibrar-lo amb un segon element més llunyà en un altre punt fort per generar escala i profunditat.
  8. **Cropping (Re-enquadrament)**: Fer plans amplis i aplicar retalls posteriors al laboratori (`1:1`, `3:2`, `2:3`, `16:9`) per comparar quina relació d'aspecte funciona millor.
  9. **Punts d'Interès Enfrontats**: Comparar una foto amb el subjecte centrat contra noves versions aplicant la regla dels terços, la simetria dinàmica o la proporció àuria.
  10. **Emmarca Escenes**: Utilitzar marcs naturals de l'entorn (portes, arcs, finestres, troncs i branques al Parc Dalmau o al Passeig) per centrar l'atenció i donar context.
  11. **Omple l'Enquadrament**: Apropar-se o usar zoom per omplir tot el marc amb el subjecte protagonista (textures de façana, detalls arquitectònics o primers plans).
  12. **Afegeix Profunditat**: Incorporar un o més elements en primer terme a diferents distàncies del fons per crear sensació tridimensional.
  13. **A la Recerca de l'Horitzó**: Repetir una fotografia de paisatge 4 vegades situant l'horitzó al centre, en diagonal, al terç inferior i al terç superior (amb picat i contrapicat lleus).
  14. **Línies Principals**: Fer 5 fotos on línies del terra, parets, baranes o carrers dirigeixin la mirada cap a un punt fort dels terços.
  15. **El Repte Minimalista**: Seleccionar 3 motius (per textura, forma i color) i fotografiar-los deixant com a mínim un 70% d'espai negatiu al voltant.
  16. **Tensió Dinàmica**: Cercar línies diagonals, irregulars o triangles (estructures, ponts o branques) dins l'enquadrament per transmetre dinamisme i moviment.

---

## 8. Àlbum Personal, Descàrrega i Viatge Ràpid

Cada fotografia desada a l'àlbum conserva la **imatge real capturada** al llenç 3D juntament amb la seva **fitxa tècnica** (localització, càmera, objectiu, paràmetres d'exposició, hora, clima, etiqueta Original/Retocada i segells de concursos o pràctiques del curs). L'àlbum ofereix tres funcions directes:
* **Descàrrega local**: Exportació en PNG/JPG amb opció de marc tipus postal de **Fotofilm Calella**.
* **Compartició mòbil**: Integració amb la *Web Share API* del navegador per compartir la postal directament des del telèfon.
* **Viatge ràpid (*Photo Fast Travel*)**: Clicar sobre qualsevol fotografia antiga de l'àlbum teletransporta el jugador a aquell punt exacte de Calella per repetir la presa amb un equipament superior.

---

## 9. Catàleg Inicial de Localitzacions Georeferenciades (`locations.json`)

El mapa base integra més de **30 localitzacions reals** documentades als catàlegs de **Pobles de Catalunya**, **Mapes de Patrimoni Cultural (Diputació de Barcelona)**, **Viquipèdia** i **Turisme del Maresme**, agrupades en tres grans circuits fotogràfics:

### 9.1. Nucli Antic i Places Històriques
1. **Església de Santa Maria i Sant Nicolau i Portada dels Apòstols** — Pl. de l'Església, 25 (`41.61375, 2.65833`) — Neoclassicisme-barroc / Renaixement.
2. **Can Salvador de la Plaça (Biblioteca)** — Pl. de l'Ajuntament, 30 (`41.61335, 2.65762`) — Gòtic tardà (s. XIII–XVI).
3. **Can Galceran (Can Giol)** — Pl. de l'Ajuntament, 16 (`41.61328, 2.65675`) — Gòtic tardà (s. XVI–XVII).
4. **Can Basart** — Pl. de l'Ajuntament, 5-6 (`41.61320, 2.65728`) — Obra popular (s. XIX).
5. **Hostal Vell (Can Saleta)** — C. Sant Jaume, 225 (`41.615316, 2.657851`) — Obra popular (s. XVIII).
6. **Capella de Sant Elm (Sant Quirze i Santa Julita) i Can Bartrina** — C. Francesc Bartrina, 18-20 (`41.61258, 2.65813` / `41.61266, 2.65807`) — Gòtic-Renaixement.
7. **Finestral gòtic de Can Llort i Can Rodona** — C. Francesc Bartrina, 21 i 44 (`41.61263, 2.65798` / `41.61318, 2.65775`) — Gòtic tardà.
8. **Museu-Arxiu Municipal Josep M. Codina i Bagué (i Farmàcia Barri)** — C. Escoles Pies, 36 (`41.61281, 2.65732`) — Obra popular / Modernisme.
9. **Can Mainegre (Can Garriga) i Casa Marré** — C. Bruguera, 2 / C. Raval, 19 (`41.614075, 2.658867` / `41.61451, 2.65825`).

### 9.2. Modernisme, Noucentisme i Equipaments Culturals
10. **Teatre de l'Orfeó Calellenc** — C. de l'Església, 249-251 (`41.61593, 2.66560`) — Eclecticisme / Noucentisme.
11. **Fàbrica Llobet-Guri (Seu del Festimatge)** — C. Sant Jaume, 139 (`41.61761, 2.66137`) — Monumentalisme academicista (Eusebi Bona).
12. **Mercat Municipal i Torre d'aigua del Mercat** — Pl. del Rei / C. Sant Jaume, 88 (`41.61610, 2.66021`) — Noucentisme (Jeroni Martorell).
13. **Antiga Biblioteca Popular Costa i Fornaguera (avui Escola Bressol El Carrilet)** — C. Sant Jaume, 341 (la fitxa de la Diputació en diu 151) (`41.61779, 2.66217`) — Noucentisme (Jeroni Martorell).
14. **Escorxador Municipal i Torre de l'Aigua** — Rierany d'en Valldenguli, 1 (`41.60985, 2.64750`) — Noucentisme (1927).
15. **Torre Macaya (Can Lluís Macaya)** — C. Anselm Clavé, 93-96 (`41.61333, 2.66205`) — Modernisme.
16. **Els Filipinos** — C. Anselm Clavé, 86 / C. Jovara, 166 (`41.61351, 2.661025`) — Modernisme.
17. **Cal Menuts i Casa del c. Sant Josep, 16** — C. Jovara, 156 / C. Sant Josep, 16 (`41.61334, 2.66073` / `41.61364, 2.66129`) — Modernisme.
18. **Ca l'Aleix Serra i Can Dalmau** — C. de l'Església, 139 (`41.61470, 2.66208`) / C. Sant Pere, 1-15 (`41.61413, 2.66313`).
19. **Convent de Sant Agustí i Escola Pia de Calella (antiga Escola Lestonnac de la Companyia de Maria)** — C. Balmes, 152 (`41.62036, 2.66657`) / C. Sant Pere, 120 (la fitxa en diu 12) (`41.61676, 2.66189`).
20. **Capelleta neogòtica de Can Quadras** — C. Romaní, 26 - C. Església, 20 (`41.61339, 2.65825`) — Modernisme.
21. **Museu del Turisme** — Antiga fàbrica tèxtil de Calella — Neoclàssic.

### 9.3. Litoral, Miradors i Entorn Natural
22. **Far de Calella (Far del Capaspre)** — Capaspre (`41.60807, 2.64642`) — Penya-segat a ~50 m sobre el mar, ideal per a vistes 360° i feix nocturn.
23. **Les Torretes** — Cim del Capaspre (`41.60783, 2.64181`) — Torres històriques de telegrafia òptica.
24. **Passeig de Mar Manuel Puigvert (Seu de La Fira)** — Balaustrada del Passeig (`41.61319, 2.66256`) — Plàtans centenaris i via del tren R1.
25. **Platja Gran i Caseta de treure barques (1918)** — Centre litoral (`41.61320, 2.66366`) — Sorra de ~1,4 km i patrimoni mariner.
26. **Platja de Garbí i Passeig de les Roques** — Zona hotelera litoral.
27. **Platja de les Roques** — Sud de Calella, sota el Far (cales **Rocapins**, **la Vinyeta**, **Cala d'en Pere** i **Roca Grossa**).
28. **Parc Dalmau i Refugi Antiaeri** — C. Sant Jaume, 269 (`41.61746, 2.65880` / `41.61718, 2.65948`) — Bosc mediterrani de 18 ha i refugi de 66 m.
29. **Mas Salvador de Capaspre** — Ctra. d'Hortsavinyà (`41.62540, 2.64378`) — Masia gòtica (s. XVI).
30. **Jaciment arqueològic romà del Roser** — Restes de vila romana del segle I aC.

---

## 10. Full de Ruta d'Implementació

1. **Fase 1 — Nucli 3D i Geoposicionament**: Configuració de Vite + TypeScript + Three.js, càrrega de `calella_base.glb` generat amb `build_city_glb.py`, implementació de `locations.json` amb projecció a metres locals, límits clars de l'àrea jugable i control de moviment complet `PlayerController.ts` (caminar, córrer, ajupir-se i saltar).
2. **Fase 2 — Sistema Fotogràfic, Curs i Full de Contactes**: Visor en primera persona amb guies de composició, selector de càmera/objectius, triangle d'exposició (`1/2000` a `6 s`, obertura, enfocament manual), pausa breu amb posat, marcatge amb teleobjectiu des de miradors, els 16 exercicis del **Curs de Fotografia d'Enquadrament** i desat/revisió immediata de captures reals a l'àlbum amb viatge ràpid.
3. **Fase 3 — Llum, Clima i Laboratori Digital**: Cicles de dia/capvespre/nit, clima assolellat/núvol/plujós amb pas de núvols i reflexos, pas del tren R1 i editor de retoc previ a l'entrega (Original vs. Retocada, *cropping* i filtres).
4. **Fase 4 — Fotofilm Calella, Comunitat i Exposicions**: Taulell de valoració i tiquets, botiga d'equipament, carnet de soci i medalles (50/100/200), arxiu anònim de 5 estrelles, **La Fira** al Passeig Manuel Puigvert (amb reacció viva dels NPCs), **Festimatge** dins la Fàbrica Llobet-Guri i els 9 temes de la **Lliga Social**.
