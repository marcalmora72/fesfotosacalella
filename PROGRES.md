# Progrés de Foto-Film Calella 3D

## Estat actual

- Fase 1 — Arrencada estable: implementada.
- Fase 2 — Moviment i càmera: implementada.
- Fase 3 — Primera zona explorable: implementada.
- Fase 4 — Bucle de fotografia, entrega i àlbum: implementada.
- Fase 5 — Hero assets, color progressiu i referències urbanes: en millora contínua.
- Fase 6 — Contingut de joc: en curs.
- Fase 8 — Control de versions i tancament estable: iniciada.

## Tasca 6.1 — Reptes fotogràfics

Implementat:

- Tres reptes visibles al Quadern i a l’Associació FFC.
- Progrés calculat a partir de les fotos pendents i de l’àlbum.
- Reptes de patrimoni, capvespre i teleobjectiu.
- Recompenses en punts cobrables una sola vegada.
- Estat dels reptes desat localment al navegador.
- Targetes responsives amb estat pendent, llest per cobrar o cobrat.

## Tasca 6.2 — Mapa i puntuació d’entrega

Implementat:

- Cada repte pot marcar el següent lloc pendent directament al mapa.
- El HUD mostra l’objectiu actiu i el jugador rep l’avís d’arribada.
- L’Associació FFC mostra un resum de l'entrega després de revelar les fotos.
- El resum inclou punts totals, tècnica mitjana i millor fotografia de la sèrie.

## Tasca 6.3 — Equilibri de punts (2026-12-22)

Implementat:

- Una sola fórmula a `src/PhotoEvaluator.ts`: (20 + dificultat + moment únic) × novetat × enquadrament × llum × (1 + bonificacions). La foto original (+35 %) i el certamen se sumen, ja no es multipliquen.
- `src/PhotoQuality.ts` valora l'enquadrament i la llum de cada foto, de 0,6 a 1,3, i en treu una nota de 0 a 10. Els valors ajustables són a `QUALITY_TUNING`.
- Cada captura desa exposició, enfocament i posició del motiu. Les fotos antigues no en tenen i compten com a correctes.
- L'Arxiu recorda les fotos entregades en recarregar la pàgina (`src/ArchiveHistory.ts`, sense imatges, fins a 5.000).
- Repetir el mateix enquadrament paga 100 %, 30 %, 10 % i 0 %. És el mateix si és a menys de 10 m, amb un gir de menys de 20°, un zoom semblant i la mateixa hora, temps i estació.

Les pràctiques del curs ja demanen fotos reals (tasca 6.5).

## Tasca 6.4 — Missió del Mercat, carret i revelat (2026-12-22)

Implementat (fase 1 del bucle de joc):

- Missió «El Mercat per a l'Arxiu» al Quadern: s'accepta, marca el destí i demana una vista general amb 24 mm i un detall amb 50 mm. Paga 60 punts, i 30 més si una foto és al capvespre.
- El visor ensenya la llista de fotos demanades i les marca quan les fas. Les fotos anteriors a la missió no hi compten, però tampoc la bloquegen.
- Carret de 24: «captures» amb el mòbil, «poses» amb les altres càmeres. El comptador va al costat dels punts.
- A l'Associació FFC es revela, es tria, es descarta i s'entrega. Revelar és gratuït i torna a omplir el carret.
- Amb 0 captures sempre es pot continuar: descartar una foto des del carrer en recupera una.
- Lògica a `src/missions/` (`MissionLogic.ts` és pura; el catàleg és a `missions.ts`). Es desa a `ffc_missions_v1`.

Pendent: provar-ho en un mòbil real i amb una partida antiga real.

## Tasca 6.7 — Guia de missió, avisos i lliurament automàtic (2026-12-23)

Decisions de l'usuari (23-12): un sol pas a la vegada, fotos que es lliuren soles i cap brúixola a dalt.

- «Acceptar» fixa un lloc concret i torna al carrer. Les missions que deixen triar proposen una ruta (`route` a `missions.ts`), però hi val qualsevol lloc.
- Targeta de dalt a l'esquerra amb el pas següent i la distància: `MissionGuide.ts` (lògica pura) i `MissionCard.ts`.
- La llista del visor marca «dispara!» quan la foto que tens enquadrada compta.
- Avisos en cua a dalt a la dreta i bàner per a missions i emblemes: `src/ui/hud/NoticeQueue.ts` i `HudNotices.ts`.
- En arribar a l'Associació FFC (radi de 45 m), el carret es revela i es lliura sol al cap d'1,2 s, sense visor ni menús oberts. Una foto marcada com a «Guardada» no es lliura.
- El capítol 1 del tutorial també lliura sol; el botó només queda si falla.

Ordre següent: (2) pin al món, tecla de recordatori i avís de proximitat, fet a la tasca 6.8; (3) Quadern per zones, filtres i punt GPS lliure amb ruta, fet a la tasca 6.9; (4) rang i desafiaments, amb les curses de bici; (5) mobilitat i habilitats; (6) trobades pel carrer.

Pendent: provar-ho en un mòbil real, amb ratolí real i amb so.

## Tasca 6.8 — Senyal del destí, recordatori i avisos de lloc (2026-12-23)

- Senyal groc del destí al carrer, amb la distància (`src/ui/hud/GoalPin.ts`). És del HUD: no surt a les fotos. S'amaga en arribar, al visor, als menús i al tutorial.
- Tecla `R` al carrer, o tocar la targeta al mòbil: 3 segons de recordatori, amb una fletxa si el destí és fora de la vista.
- En passar a prop d'un lloc, l'avís diu què hi falta: fotos de la missió, una missió del Quadern o la primera foto. Si no hi queda res, silenci; el mateix lloc no es repeteix en 90 s (`src/missions/PlaceNotice.ts`, lògica pura).

Pendent: provar-ho en un mòbil real.

## Tasca 6.9 — Punt GPS lliure, ruta groga, filtres i Quadern per zones (2026-12-23)

- Tocar un lloc buit del plànol hi posa un punt lliure (`MapData.freeMark`): si cau dins d'un edifici, passa al carrer més proper; al mar o fora de l'espai obert, res. Es marca i es treu com qualsevol lloc.
- Ruta groga al minimapa i al plànol, també per a les missions: camí més curt pels carrers amb nom d'OpenStreetMap (`src/nav/`, lògica pura). Es recalcula si te'n desvies 28 m. Camp a través, si la volta pels carrers és molt llarga, la línia va recta i amb punts.
- Un tros amb punts vol dir que allà no hi ha carrer a les dades (Parc Dalmau, Capaspre, platja). Els camins del parc i les escales no hi són: la volta pot ser més llarga que a peu.
- Filtres del plànol: Tots, Missió i Per fotografiar. Anella verda als llocs on falta una foto de la missió.
- Quadern per zones (`src/data/zones.ts`), amb encàrrecs fets i llocs fotografiats, i una pista per encàrrec (`hint` a `missions.ts`). Un lloc o una missió nous s'hi han d'afegir. Es conserven «Natura» i les fitxes històriques.

Pendent: provar-ho en un mòbil real.

## Tasca 6.10 — Rang de Fotògraf i desafiaments (2026-12-23)

- Rang de Fotògraf: Aprenent, Explorador, Reporter, Cronista i Mestre de Calella. Puja sol amb mèrits (foto inèdita +1, rang de desafiament +2, missió +3), que no es gasten. Bàner en pujar; no baixa mai.
- Desafiaments: quatre categories de cinc rangs, amb punts fixos per rang. Les fotos compten en lliurar-les i una repetició no suma; distàncies, parades i llocs compten a l'instant. Pestanya «Progrés» al Quadern.
- Codi a `src/progression/`: `ProgressionLogic.ts` (pura, tots els valors), `ProgressionStore.ts` (desat a `ffc_progressio_v1`) i `ProgressionUi.ts`. Una partida ja començada recompta el que consta a l'Arxiu, sense la nota ni els terços, que no s'hi desen.
- La botiga demana el rang Explorador per a l'objectiu de 12 mm i Reporter per a la càmera de mig format. Qui ja els té els conserva.
- PROPOSTA, no confirmada per l'usuari: quantitats, mèrits, punts (20, 30, 45, 60 i 90) i les dues peces amb rang.
- No hi és: el blanc i negre, perquè el joc encara no té cap filtre; els encàrrecs especials per rang, que van amb les missions encadenades. Les curses de bici, a la tasca 6.11.

Pendent: provar-ho en un mòbil real i amb partides llargues.

## Tasca 6.11 — Curses de bici amb foto (2026-12-23)

- Dues curses al Quadern, pestanya «Progrés»: «Del Passeig al Far» i «Pujada a Les Torretes». El temps comença en arrencar des de la sortida i s'atura en arribar; la medalla només compta si es fa una foto a l'arribada.
- La targeta de dalt a l'esquerra porta el rellotge i la medalla que encara és possible. El patinet i els viatges ràpids anul·len la cursa. En millorar la medalla es paga la diferència.
- Codi a `src/progression/`: `BikeRace.ts` (pura, recorreguts, temps i punts) i `RaceStore.ts` (`ffc_curses_v1`).
- PROPOSTA, no confirmada per l'usuari: temps, punts (15, 30 i 50) i la sortida de Les Torretes, sota el Far. Els temps surten d'un recorregut simulat amb la bici de passeig.
- Cap a Les Torretes no hi ha carrers a les dades: el GPS marca una línia recta amb punts i cal vorejar unes cases.

Pendent: ajustar els temps jugant-hi de debò, en ordinador i mòbil reals.

## Tasca 6.12 — Quins encàrrecs falten i quins són fets (2026-12-23)

- «7 actius / 16 completats» de l'Associació FFC comptava els set certàmens i les pràctiques del curs, no els encàrrecs. Ara diu els encàrrecs per fer i fets, i obre el Quadern.
- El Quadern comença amb la llista «Et falten» i «Fets» (`missionIndexHtml`); tocar-ne un porta a la seva fitxa.

## Tasca 6.13 — Missions encadenades i medalles (2026-12-23)

- Missions principals encadenades (`chapter` a `missions.ts`): El Mercat, La Fàbrica i Les Torretes. Cadascuna s'obre en acabar l'anterior i la targeta del carrer proposa la que toca.
- Medalla als altres encàrrecs (`medalOf` a `MissionLogic.ts`): Bronze pel mínim; Plata si s'hi afegeix l'extra o una nota mitjana de 7; Or per totes dues coses. Es poden repetir per millorar-la: no baixa mai i només es paga l'extra, un sol cop. Un encàrrec d'abans, sense notes desades, té Bronze, o Plata si complia l'extra.
- Encàrrecs especials per rang (`minRank`): «Calella de nit» (Reporter) i «Calella sota la pluja» (Cronista).
- PROPOSTA, no confirmada per l'usuari: el criteri de la Plata, les fotos i els premis dels capítols 2 i 3, els tres extres nous i els dos encàrrecs especials.

Pendent: provar-ho en un mòbil real.

## Tasca 6.14 — Pols Ferm (2026-12-23)

- Balanceig suau del visor amb els objectius de 85 mm o més (`src/skills/SteadyHand.ts`). S'aplica just després d'orientar la càmera: enfocament, marques i foto veuen el mateix quadre.
- Barra «Estabilitat» a baix a la dreta del quadre, per a tothom. Al selfie i amb menys de 85 mm no hi és. Amb l'escena congelada, la mà s'atura.
- Habilitat de 5 nivells (−10, 20, 35, 45 i 60 %), amb els preus de sempre. Valors de l'usuari.
- PROPOSTA, no confirmada: amplitud (0,35° i 0,26°), el doble caminant i un 30 % menys ajupit. No canvia la nota: la foto surt com es veu. Amb «menys moviment» activat al sistema, no hi ha balanceig.

Pendent: sentir-ho en un ordinador i un mòbil reals; efecte del trípode i barra «Estabilitat» del taller.

## Tasca 6.15 — Hora Daurada (2026-12-23)

- Dials «Llum» i «Filtre» a la fila d'exposició de totes les càmeres, també amb botó dret i rodeta (`src/skills/GoldenHour.ts`, lògica pura). Llum: ±1, 1,5, 2, 2,5 i 3 passos, de mig en mig.
- Filtres per nivell: to de capvespre, pel·lícula analògica, blanc i negre i contrast nocturn; al nivell 5, intensitat del 25 al 100 %. Valors i ordre de l'usuari.
- El visor i la foto fan servir la mateixa matriu (`filterMatrix` a `PhotoLabSettings.ts`): el que es veu és el que surt.
- Amb filtre, la foto és «Retocada» (`isEdited`, `labFilter`) i perd el +35 % d'original. Moure només la llum no compta com a retoc.
- Mòbil: es torna a amagar la bateria i la roda de modes del visor, que la unificació de menús havia deixat a la vista.
- PROPOSTA, no confirmada: passos de 0,5 i de 25 %, i que el dial i el filtre es mantinguin en sortir del visor.

Pendent: comprovar els filtres del visor en un iPhone real; desafiament de blanc i negre de Mestre de la Llum (ara ja és possible).

## Tasca 6.16 — Trobades pel carrer i blanc i negre (2026-12-23)

- Trobades (`src/encounters/`): pescador vora l'aigua, músic al Passeig, colla de sardanes a la plaça de l'Ajuntament i un veí en un carrer dels voltants. «?» blau al minimapa i al plànol, on es poden marcar com a destinació. N'hi ha com a molt una alhora.
- Lògica i valors a `Encounters.ts` (pura); sortida i foto a `EncounterDirector.ts`; aspecte i postures a `EncounterCast.ts`. Per afegir-ne una: una entrada a `ENCOUNTERS`, una postura i un aspecte.
- La foto compta si hi surten tots, prou grans i sense parets al mig. Es paga en sortir del visor i la foto també es lliura com qualsevol altra.
- No en surten al tutorial, durant una cursa, a la botiga ni amb un menú obert.
- Mestre de la Llum, rang 4: 5 fotos en blanc i negre (abans, 10 al capvespre). Qui ja tenia el rang el conserva.
- Proposta de Claude, sense confirmar: llocs exactes, textos, temps (la primera al cap d'1 min, 2 min 30 s entre l'una i l'altra, 4 min d'espera), punts (15 la primera foto de cada trobada, 5 les següents) i el rang 4.

Pendent de verificar: ritme de sortida jugant de debò i fluïdesa en un mòbil real amb la colla (quatre personatges detallats).

## Dreceres, posició vertical i botó dret al Modo Foto (31-12-2026)

Demanat per l'usuari. Dins el visor:

- `B`, `O`, `I` i `E` van directes a oBturació, Obertura, ISO i Enfocament (`DIAL_KEYS` a `CameraHud.ts`); `Tab` passa al dial següent. Les opcions del visor passen a `X`.
- `V` gira la càmera entre horitzontal i vertical; també és a les opcions. L'angle de l'objectiu correspon sempre al costat curt del quadre. Amb la càmera muntada no es pot passar a tercera persona, i el protagonista només surt a la foto amb el selfie (`J`).
- `Shift` premut mou l'enquadrament amb el ratolí, encara que es vegi el cursor, o amb les fletxes. Lectura de Claude, pendent que l'usuari la validi.
- El botó dret ja no dispara: amb el ratolí capturat, Chrome envia un «click» també amb el botó dret, i el joc no mirava quin botó era.

## Botó dret i rodeta al Modo Foto (22-12-2026)

Decisió de l'usuari: el botó dret passa de mode i la rodeta canvia el valor del mode actiu.

- Ordre dels modes: objectiu (o zoom), obturació, obertura, ISO i enfocament. En obrir el visor sempre comença per l'objectiu. Els que la càmera ajusta sola surten com a AUTO i se salten.
- El mode actiu es veu en taronja a dalt, amb un marc als controls de sota i, en canviar-lo, en un rètol breu dins el quadre que no surt a la foto.
- `R` i `−` / `+` fan el mateix amb teclat; `1`-`9` van directament a un objectiu.
- La sensibilitat de la rodeta és a `WHEEL_TUNING` (`src/ui/hud/WheelStepper.ts`).

Pendent de verificar amb un ratolí i un trackpad reals: el tacte de la rodeta (només s'ha simulat).

## Història «L'última foto» a la càrrega (2026-12-22)

Decisió de l'usuari: la història surt quan es carrega el joc.

- El text és a `src/story/introText.ts`. La primera vegada es passa pàgina a mà; la ciutat es descarrega per sota i la història espera qui llegeix. «Saltar» sempre hi és.
- Les càrregues següents només ensenyen una frase i el botó «Llegir la història», que també és a Configuració.
- El progrés és un negatiu de 24 fotos amb l'última sempre buida.
- Al mòbil, abans de descarregar la ciutat, es recomana la versió lite (`src/story/LiteOffer.ts`). La tria es recorda.
- Una foto ja només torna el color al seu voltant. Abans, la del Mercat pintava terra i arbres de més d'un quilòmetre, i el plànol sencer.
- De fons hi passen fotos de Calella en blanc i negre, a l'atzar (`src/story/StoryBackdrop.ts`). Són onze captures del joc, uns 65 KB cadascuna; només es baixa la que toca.

Pendent: el nus, el gir, el final i l'exposició de la història. Provar-ho en un mòbil real.

## Tasca 6.5 — Curs amb fotos reals i Ull de Fotògraf (2026-12-22)

Implementat (fase 2 del bucle de joc):

- Cada una de les 16 pràctiques demana d'una a tres fotos reals (`src/course/CourseLogic.ts`, valors a `COURSE_TUNING`). Una foto no val per a dues pràctiques. Les ja cobrades es conserven.
- En disparar es mesuren la inclinació, l'alçada, l'horitzó i una graella de 25 distàncies (`PhotoMetadata.composition`).
- El visor ensenya la pràctica actual quan no hi ha cap missió en curs.
- Habilitat «Ull de Fotògraf» (`src/skills/`): 5 nivells de 40, 80, 130, 190 i 260 punts, amb abast de 50 a 70 m. Es millora a l'Associació FFC i es consulta a l'Avatar.

Pendent: les pràctiques 2 (vertical) i 8 (retalls) tenen un exercici provisional, perquè el joc encara no té aquestes eines.

## Tasca 6.6 — Arxiver i quatre missions (2026-12-22)

Implementat (fase 3 del bucle de joc):

- Habilitat «Arxiver de Calella»: +5, 10, 15, 20 i 25 % de punts, un sol cop dins de `(1 + bonificacions)`. Valors a `ARCHIVIST_BONUS` (`src/skills/SkillLogic.ts`).
- En disparar, el visor diu quants punts val la foto (`≈ 112 punts`), comptant les que ja esperen. Es cobren en entregar.
- El tren i el feix del Far compten pel moment de la foto (`PhotoMetadata.moment`), no pel de l'entrega.
- Els tres reptes ara són missions, i cada foto ha de ser d'un lloc diferent: Ruta patrimonial (3 llocs, 120 → 90 punts), Llum de Calella (2 al capvespre, 90 → 70) i Mirada detallista (2 amb 85 o 200 mm, 110 → 80).
- Una missió alhora: en acceptar-ne una altra, l'anterior queda en pausa i conserva el que s'hi ha entregat.
- Els reptes ja cobrats consten com a missions cobrades (`LEGACY_CHALLENGE_MISSION` a `src/missions/missions.ts`).

Pendent: provar-ho en un mòbil real i amb una partida antiga real. Un repte complet que no s'havia cobrat s'ha de tornar a fer com a missió.

## Tasca 7.1 — Rendiment i publicació

Implementat:

- El motor detecta rendiment baix en dispositius tàctils o amb pocs fils.
- Si manté FPS baixos durant uns segons, activa automàticament el mode lleuger.
- El jugador rep un avís visible quan la qualitat s’adapta.
- La publicació continua passant pel build de producció i GitHub Pages.

## Següent increment

Provar ordinador, tauleta i mòbil amb el joc publicat, revisar FPS/memòria i comprimir els actius 3D més pesants.

## Fase 8.1 — Control de versions

Implementat:

- La càrrega, la història i Configuració mostren «L'última foto · Versió X» (`GAME_EDITION_TEXT`).
- Versió actual: **9.0.0** (22-12-2026), amb 22 propostes fusionades des de la 8.0.0.
- Regla documentada: cada bloc de 20 canvis publicats incrementa la versió.
- La versió es defineix en un únic fitxer perquè la precàrrega i la documentació no quedin desincronitzades.

## Tasca 8.2 — Menús unificats i tecla Esc (2026-12-22)

Implementat:

- `src/ui/ScreenManager.ts` gestiona les 13 pantalles (menú, mapa, personatge, quaderns, Associació FFC, catàleg, mòbil, Carrilet, grup, estacions, desplaçament i so): només n'hi ha una d'oberta i totes comparteixen la barra superior.
- Des de qualsevol menú es pot saltar a qualsevol altre.
- Esc tanca el menú obert i torna a l'anterior o al joc. Només sense cap menú obert mostra «Vols desar o sortir?» (`src/ui/ExitScreen.ts`). Dins el visor, Esc tanca les opcions i després surt del visor.
- Aspecte comú a `src/ui/screens.css` (variables `--ui-*`). Una pantalla nova s'ha de registrar a `screens.register` de `main.ts`.

Pendent de verificar amb navegador real: Esc amb el ratolí capturat (només s'ha simulat).

## Tasca 8.3 — Configuració (2026-12-22)

- «Estacions i clima» surt del menú de joc i passa a la pantalla nova **Configuració**, que també inclou «So i música» (tecla U).
- La tecla E ja només serveix per a les accions de la botiga.

## Personatge i la seva pantalla (22-12-2026)

Implementat:

- Models nous de noi, noia i neutre (`blender/build_photographer.py`, `npm run build:character`), amb l'estil de la maqueta `personatge.jpeg`: roba d'explorador, motxilla, 8 gorres i barrets, 6 pentinats, bosses, pantalons i calçat. Són els mateixos que es veuen jugant.
- Pantalla amb el personatge en gran i controls directes; la càmera enquadra la part que s'edita. Cada identitat recorda la seva roba.
- Només s'hi equipa el que ja es té: l'equip nou es compra a la Botiga, i les insígnies es veuen a l'Associació FFC.

Pendent:

- Decidir què fan les quatre habilitats i com s'aconsegueixen (ara surten «En preparació»).
- La roba i els acabats de pagament (boina, ulleres de sol, acabats de càmera, anells) encara es desbloquegen des d'aquesta pantalla: la Botiga no en ven.

## Tasca 8.4 — Menú de pausa per blocs (2026-12-22)

- Esc sense cap pantalla oberta obre el menú de pausa. Blocs: exploració i fotografia, fotògraf/a, mobilitat, ciutat i social, i una franja de sistema amb «Desar o sortir» i «Continuar».
- Tecles: M mapa, Q Quadern (absorbeix J), K Personatge, X Vehicles, B Carrilet, E botiga o Estacions i clima.
- El catàleg penja de l'Associació FFC, amb els controls a la dreta del llibre.
- Tretes les habilitats fixes del menú: no tenien cap efecte. Ciclista Urbà surt a Vehicles com a «encara no disponible».

Pendent: mecànica real de les habilitats i encàrrecs rebuts al mòbil.
- Normes de pantalles: els punts només surten a la capçalera comuna (o al HUD del carrer); l'equip que portes, la botiga i l'arxiu no es barregen; tres columnes només a l'Associació FFC i la Botiga.
- Trets de l'Associació FFC els textos fixos sense mecànica («2 carrets llestos», «3 noves ofertes», capacitat de carrets).
- Noms (decisió de l'usuari, 22-12-2026): l'Oficina es diu «Associació FFC» i els tiquets es diuen «punts». La qualitat d'una foto es diu «nota» per no confondre-la amb els punts. Al codi els noms interns (`tickets`, `hq`) no canvien, i les partides desades tampoc.

## Tasca 8.5 — Entrada a l'Associació, dreceres i catàleg nou (22-12-2026)
- El rètol de la porta diu «ASSOCIACIÓ». S'hi entra creuant-la i se'n surt trepitjant el llindar, sense cap tecla.
- Dreceres de l'usuari: M menú, A avatar, P plànol, T telèfon, C Carrilet, X configuració. La lletra surt subratllada a la barra; si el nom no la té (H, X), surt al costat.
- Pendent que l'usuari ho validi: B per a Mobilitat (T ja és telèfon) i A només amb una pantalla oberta (al carrer camina; K obre l'avatar).
- La E ja no fa res. L obre el catàleg a la peça que es mira.
- Catàleg nou (`ShopCatalogView.ts`, `ItemArt.ts`): seccions, articles i fitxa. Cada objectiu, filtre i accessori té el seu dibuix.

## Càmeres amb model propi i retícula (22-12-2026)

- `src/CameraModels.ts`: cada càmera té el seu cos. Compacta telemètrica, full frame clàssica amb pentaprisma, micro 4/3 moderna amb empunyadura i mig format modular amb visor de caputxa. Són les mateixes al personatge, a la pantalla de l'avatar i a les vitrines de la Botiga; el catàleg té un dibuix per a cada una.
- El disseny ja no es tria a part: depèn de la càmera equipada. Se'n poden canviar el folre, l'acabat i l'anell.
- La retícula es tria veient-ne un exemple damunt del personatge. Al visor conserva sempre el color triat (abans, en enfocar, es tornava verda); l'enfocament es nota perquè les cantonades es tanquen i la distància passa a verd.
- Els filtres i accessoris que no es tenen només surten a la Botiga.
- El model de l'avatar es gira amb ← i →.

## Tutorial per capítols i pantalla d'inici (22-12-2026)

Decisió de l'usuari: triar «Tutorial» o «Jugar» en començar; missatges al mig de la pantalla, un per un; no s'avança sense fer el pas o saltar-lo.

- Cinc capítols a `src/tutorial/TutorialSteps.ts`. Per afegir-hi una funció nova n'hi ha prou amb un pas més. La màquina és a `TutorialController.ts`; el missatge, a `TutorialCard.ts`; la tria inicial, a `src/ui/StartScreen.ts`.
- El missatge surt al centre, va damunt del cap del protagonista i, quan camina, sobre l'horitzó, és una franja amb un menú obert i va al costat del quadre dins el visor.
- Cada missatge dura 5 segons, amb el fons transparent al 70 %, i s'esvaeix. En queda una línia petita a dalt; «Veure» (I) el torna, i surt sol si no s'avança en 40 s.
- Capítol 1 en quatre passos i sense menús: mirar, caminar, fer la foto i tornar a lliurar. La missió del Mercat s'accepta sola si no n'hi ha cap en curs, i es lliura amb un sol botó.
- La guia és el GPS: la destinació és un punt groc (al GPS, al plànol i al telèfon), enganxat a la vora si queda lluny, amb el nom i la distància al costat. S'ha tret la brúixola de dalt. Els textos no diuen cap lletra per obrir menús: es ressalta el botó.
- Plànol: dos passos, obrir-lo i fer-hi zoom (rodeta, dos dits o + i −). Cada pas mira l'efecte real (saltar, ajupir-se, canviar de vista) i no la tecla; «Entesos» només surt amb la pantalla corresponent oberta.
- Bloqueig: `tutorial.allows(id)`. El menú, el so i «Desar o sortir» no es bloquegen mai. Sense tutorial, tot és obert.
- Ajudes per no quedar encallat: «Porta-m'hi» al cap de 40 s sense avançar, retorn si s'allunya massa i avisos si el carret és ple o falta tornar a un lloc.
- Es fa amb la mateixa partida: repetir un capítol no dona premis propis.

Pendent: provar-ho amb ratolí i mòbil reals. Provat només en navegador simulat.

## Tutorial amb només l'espai necessari (2026-12-22)

Implementat:

- El joc arrenca amb un retall de Calella: Llobet-Guri, El Carrilet, Escola Pia i Mercat, amb dues parades del Carrilet. La resta és buida expressament, com una maqueta damunt d'una taula.
- La ciutat sencera es baixa i apareix en triar «Jugar», en acabar el tutorial o amb «Saltar-ho tot». Un cop oberta, repetir un capítol no la torna a treure.
- A la vora el jugador rellisca i surt un avís. El GPS, el plànol i el Carrilet només ensenyen el que hi ha dins de l'espai.
- `blender/build_tutorial_sector.mjs` genera el retall (contorn a `OUTLINE`) i `src/world/TutorialStage.ts` el mostra. `npm run build` el refà sol si canvien les zones o els edificis singulars. Si falta, el joc arrenca com abans.
- Mesura simulada a 5 Mbps, fins a la pantalla d'inici: d'11,3 a 5,5 MB i de 23 a 15 s. Triar «Jugar» de seguida afegeix uns 9 s, una sola vegada.

Pendent de verificar: rendiment en un mòbil real.

## Taller de càmeres (2026-12-23)

Encàrrec de l'usuari, amb la seva maqueta com a referència. S'hi entra des d'Avatar > Equip fotogràfic, amb una de les tres rèflex a la mà.

- És una pantalla pròpia (`src/workshop/WorkshopScreen.ts`, id `workshop`). Esc torna a l'Avatar.
- Sis ranures: cos, objectiu, filtre i para-sol, estabilització, accessoris i acabat. Triar-ne una hi acosta la càmera.
- El que es tria es prova: les barres ho comparen amb el que portes i «Equipar» (Enter) ho aplica. Sortir sense equipar no canvia res. Les peces noves són a la Botiga; els acabats es poden pagar aquí i el botó diu el preu.
- Barres (`workshopStats.ts`): abast, lluminositat i velocitat surten dels valors reals de `CameraSystem`. L'estabilitat surt «En preparació» perquè encara no té mecànica.
- Para-sol, flaix i trípode tenen camps separats (`hood`, `accessory`, `support`) i es poden portar alhora. `readGear` adapta les partides antigues.
- La vista depèn d'`explode` (0 muntada, 1 desmuntada); temps i gir de la baioneta a `WORKSHOP_TUNING` (`CameraWorkshop.ts`). La nau és un decorat amb la llum pintada (`WorkshopRoom.ts`).
- Rendiment (normes de l'usuari): només dibuixa si alguna cosa es mou, densitat de píxels màxima de 2, i en sortir s'allibera tot, també el renderitzador de l'Avatar.

Pendent: efecte real del para-sol, el flaix, el trípode i els filtres UV i difusor; estabilitat amb Pols Ferm; la compacta al taller. Provar-ho en un mòbil real i escoltar-ne el so.

## Selfie, poses i vianants que posen (2026-12-23)

Implementat:

- Dins el visor, `J` (o el botó 🤳) gira el mòbil: el protagonista es posa davant, d'esquena al que miraves. Amb una altra càmera surt el mòbil, i en acabar tornen la càmera, l'objectiu i els ajustos d'abans.
- Quatre poses (`1`-`4` o botons): somriure, saludar, aplaudir i assenyalar. `Espai` (o «Costat») passa el protagonista a l'altre costat o al centre. Per afegir-ne una, n'hi ha prou amb una entrada a `SELFIE_POSES` (`src/selfie/SelfieMode.ts`); la postura es calcula en codi, sense tocar el model.
- El lloc del fons compta com a motiu si el cos en deixa veure prou façana; si el tapa, el visor avisa. El selfie no dona punts extra i la foto desa `selfie`.
- La pràctica 3 del curs demana un selfie amb un lloc al fons i la cara fora del centre. La pràctica 4 (sense ningú) no accepta selfies.
- Dos vianants per zona tenen cara i braços. Si els enfoques a menys de 10 m, s'aturen, es giren i posen; quan deixes d'enfocar-los, continuen caminant. Valors a `POSER_TUNING` (`src/NpcCrowdSystem.ts`).

Limitacions: la cara només té dues expressions (neutra i somriure) i les mans no poden tancar els dits.

Pendent de verificar: tacte i rendiment en un ordinador i un mòbil reals (cada vianant detallat afegeix unes 22 malles i 13.000 triangles).

## Passeig Manuel Puigvert: balustrada i tanques de la via (2026-12-25)

- La balustrada antiga és al seu lloc, el cantó de mar: 27 fanals, 17 gerros, sis sortides i la rotonda del carrer de Sant Joan.
- La via té les dues tanques reals (barana verda sobre muret i malla verda) i una sola via fins a l'estació.
- Provisional: mides de la balustrada (tretes de fotos), el gerro número 18, i les tanques i vies del tram de l'estació.
- Pendent: paviment, bancs, fanals de la vora de la via i parterres del passeig.

## Paviment del carrer de l'Església (2026-12-25)

Implementat:

- El tram de vianants, de la plaça de l'Ajuntament al carrer de Cervantes, té el terra real: rajola clara de 40 × 40 cm ratllada en cinc tires, amb la greca granat de 4,80 m d'ample. Mesures preses de Google Street View (2016 i 2017); cap foto copiada.
- `src/style/ChurchStreetPaving.ts` retalla la franja en carregar cada zona. No cal refer el nivell a Blender.
- A la cruïlla amb Sant Joan la greca s'interromp, com a la realitat, i hi continuen les llambordes genèriques.

Pendent: provar-ho en un mòbil real. No hi ha registres ni embornals.

## Persones de debò a tota la ciutat (2026-12-31)

Implementat:

- Vianants, altres fotògrafs, trobades i gent de festes i esports tenen model de persona, també de lluny. Ja no queda cap figura en forma de càpsula.
- `src/people/`: `PeopleRenderer.ts` dibuixa tothom alhora (una peça per model), amb versió simplificada de lluny. Per afegir algú: `people.add(new Person(...))`. Valors a `PEOPLE_TUNING`.
- Ningú travessa parets: `WalkPaths.ts` comprova el pas abans de caminar, i els fotògrafs van pels carrers del plànol.
- Les cinc fotos d'exemple de «Fotos de la comunitat» són captures del joc. Per refer-les: `node blender/capture_story_photos.mjs arxiu-far` (o `arxiu-esglesia`, `arxiu-passeig`, `arxiu-fabrica`, `arxiu-torretes`).

Pendent de verificar: fluïdesa en un ordinador i un mòbil reals.
