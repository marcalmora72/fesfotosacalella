/**
 * Capítols i passos del tutorial (només dades i condicions; la màquina és a TutorialController).
 *
 * Per afegir una funció nova al tutorial n'hi ha prou amb un pas més en un capítol: què ha de fer
 * el jugador (`text`), què es deixa fer servir mentrestant (`allow`) i quan es dona per fet (`done`).
 * No hi posis mecàniques que encara no tinguin efecte (p. ex. les habilitats).
 */
/** Lloc on porta el rombe ◆ durant un pas. */
export interface TutorialPlace {
  /** `bringTo` del host sap portar-hi el jugador. */
  id: 'target' | 'hq' | 'stop';
  label: string;
  x: number;
  z: number;
  radiusM: number;
}

/** El que el tutorial necessita saber del joc. L'implementa main.ts. */
export interface TutorialHost {
  isTouch(): boolean;
  getPlayerXZ(): { x: number; z: number };
  /** Alçada a la pantalla (px) de dalt del cap del protagonista, si es veu, i de l'horitzó. */
  getScreenAnchor(): { headY: number | null; horizonY: number };
  /** Rumb de la càmera (radians). */
  getBearing(): number;
  isRiding(): boolean;
  isJumping(): boolean;
  isCrouching(): boolean;
  /** Primera o tercera persona. */
  getView(): string;
  isPlaceVisible(place: TutorialPlace): boolean;
  getPlace(id: TutorialPlace['id']): TutorialPlace;
  /** Porta el jugador davant d'un lloc, amb fos a negre. */
  bringTo(id: TutorialPlace['id']): Promise<void>;

  /** Pantalla oberta (id de ScreenManager) o null. */
  getScreen(): string | null;
  isInsideOffice(): boolean;
  isAtOffice(): boolean;
  isAtStop(): boolean;
  isViewfinderActive(): boolean;
  isViewfinderOptionsOpen(): boolean;
  closeViewfinderOptions(): void;
  getGuide(): string;
  /** Pestanya oberta del full de l'avatar. */
  getAvatarTab(): string | null;
  /** Empremta de l'aspecte del personatge, per saber si ha canviat. */
  getLookKey(): string;
  /** Empremta de l'hora, l'estació i el temps. */
  getWeatherKey(): string;
  /** Cert si es mira una peça de les vitrines. */
  isLookingAtItem(): boolean;

  getMissionStatus(): 'available' | 'accepted' | 'claimed';
  /** Ja hi ha (o ja s'ha entregat) la foto del Mercat amb aquest objectiu? */
  hasMissionShot(lens: '24mm' | '50mm'): boolean;
  getPosesLeft(): number;
  getPendingCount(): number;
  /** Fotos fetes que encara s'han de revelar. */
  getUndevelopedCount(): number;
  getDeliveredCount(): number;
  getPoints(): number;
  /** Torna al joc: tanca pantalles i visor, i allibera el ratolí per poder clicar el missatge. */
  clearScreen(): void;
  releasePointer(): void;
}

/** Mesures des que ha començat el pas en curs. */
export interface StepProgress {
  /** Metres caminats o conduïts. */
  moved: number;
  /** Metres fets damunt d'un vehicle. */
  ridden: number;
  /** Gir acumulat de la càmera (radians). */
  turned: number;
  /** Accions fetes durant el pas: les de `notify()` i `click`. */
  seen: ReadonlySet<string>;
  base: { delivered: number; pending: number; look: string; weather: string; guide: string; view: string };
}

export interface TutorialStep {
  id: string;
  title: string;
  text: (h: TutorialHost, k: KeyText) => string;
  /** Pantalles i accions (`photo`, `vehicle`, `door`, `travel`) que el pas deixa fer servir. */
  allow?: readonly string[];
  /** Es fa al joc, no dins d'una pantalla: si n'hi ha cap d'oberta, demana tancar-la. */
  world?: boolean;
  /** S'ha de fer fora de l'Associació. */
  outdoors?: boolean;
  /** S'ha de fer dins de l'Associació. */
  indoors?: boolean;
  /** `true`: amb el visor obert. `false`: amb el visor tancat. */
  viewfinder?: boolean;
  goal?: TutorialPlace['id'];
  /** Si s'allunya d'aquest lloc, abans hi ha de tornar. */
  near?: TutorialPlace['id'];
  /** Botons dels panells que es poden tocar; la resta queden bloquejats. Sense, tots. */
  free?: string;
  /** Elements que es ressalten. */
  mark?: string;
  /** Un clic en un d'aquests elements deixa l'acció `click`. */
  click?: string;
  /** Només explica: s'acaba amb el botó «Entesos». */
  info?: boolean;
  /** Pantalla que ha de ser oberta: si no ho és, primer es demana obrir-la. */
  screen?: { id: string; name: string; key: string };
  /** S'ha de fer a peu: damunt d'un vehicle no se salta ni s'ajup. */
  onFoot?: boolean;
  done?: (h: TutorialHost, p: StepProgress) => boolean;
}

export interface TutorialChapter {
  id: string;
  title: string;
  /** Què s'hi aprèn, en una frase. */
  summary: string;
  icon: string;
  steps: readonly TutorialStep[];
}

/** Escriu la tecla a l'ordinador i el control tàctil al mòbil. */
export type KeyText = (key: string, touch: string) => string;

const MENU = '.hud-menu-btn, [data-hint="menu"]';
const HQ_SCREEN = { id: 'hq', name: 'Associació FFC', key: 'H' };
const nav = (id: string): string => `[data-menu="${id}"], .nav-tab[data-screen="${id}"]`;
const shotStep = (id: string, title: string, lens: '24mm' | '50mm', what: string): TutorialStep => ({
  id,
  title,
  text: (h, k) => {
    const mm = lens.replace('mm', ' mm');
    const pick = h.isTouch() ? `Toca <strong>${mm}</strong> a la fila de baix` : `Posa <strong>${mm}</strong> amb la ${k('Rodeta', '')}`;
    return `${what} ${pick}. Quan a dalt del quadre surti «${h.getPlace('target').label}», dispara amb ${k('Clic', 'el botó rodó')}.`;
  },
  allow: ['photo'],
  world: true,
  viewfinder: true,
  near: 'target',
  mark: `[data-act="lens"][data-lens="${lens}"]`,
  done: (h) => h.hasMissionShot(lens),
});

export const TUTORIAL_CHAPTERS: readonly TutorialChapter[] = [
  {
    id: 'punts',
    title: 'Aconseguir punts',
    summary: 'Camina fins al Mercat, fes-hi dues fotos, revela-les i cobra.',
    icon: 'photo',
    steps: [
      {
        id: 'mirar',
        title: 'Mira al voltant',
        text: (h) => (h.isTouch() ? 'Arrossega el dit per la pantalla per girar la vista.' : 'Fes <strong>clic</strong> al joc i mou el <strong>ratolí</strong> per girar la vista.'),
        world: true,
        viewfinder: false,
        done: (_h, p) => p.turned > 0.7,
      },
      {
        id: 'caminar',
        title: 'Camina',
        text: (_h, k) => `Fes uns quants passos amb ${k('W A S D', 'el joystick de baix a l’esquerra')}.`,
        world: true,
        viewfinder: false,
        done: (_h, p) => p.moved > 6,
      },
      {
        id: 'menu',
        title: 'Obre el menú',
        text: (_h, k) => `Tot el joc surt d’aquí. Prem ${k('M', 'el botó ☰ de dalt')}.`,
        mark: MENU,
        done: (h) => h.getScreen() !== null,
      },
      {
        id: 'quadern',
        title: 'Obre el Quadern',
        text: (_h, k) => `Hi ha les missions que et poden encarregar. Prem ${k('Q', '«Quadern»')}.`,
        allow: ['notebook'],
        mark: nav('notebook'),
        done: (h) => h.getScreen() === 'notebook' || h.getMissionStatus() !== 'available',
      },
      {
        id: 'missio',
        title: 'Accepta la missió',
        text: () => 'Un soci de l’<strong>Associació Foto-Film Calella (FFC)</strong> necessita dues fotos de l’edifici del Mercat. Prem <strong>Acceptar</strong> a «El Mercat per a l’Arxiu».',
        allow: ['notebook'],
        free: '[data-mission-accept]',
        mark: '[data-mission-accept]',
        done: (h) => h.getMissionStatus() !== 'available',
      },
      {
        id: 'arribar',
        title: 'Vés fins al Mercat',
        text: (h, k) => `Segueix el rombe <strong>◆</strong> de la brúixola i del minimapa fins a <strong>${h.getPlace('target').label}</strong>. Per córrer, ${k('Maj', 'el botó «Córrer»')}.`,
        world: true,
        outdoors: true,
        viewfinder: false,
        goal: 'target',
        done: (h) => {
          const t = h.getPlace('target');
          const me = h.getPlayerXZ();
          return Math.hypot(t.x - me.x, t.z - me.z) <= t.radiusM && h.isPlaceVisible(t);
        },
      },
      {
        id: 'visor',
        title: 'Treu la càmera',
        text: (_h, k) => `Mira cap al Mercat i obre el visor amb ${k('F', 'el botó «Foto»')}. Al carret hi caben 24 fotos: el comptador et diu quantes te’n queden. Cada foto que cap al carret és una <strong>pose</strong> (amb el mòbil, una captura).`,
        allow: ['photo'],
        world: true,
        near: 'target',
        mark: '[data-hint="photo"], .tc-photo',
        done: (h) => h.isViewfinderActive(),
      },
      shotStep('general', 'Fes la vista general', '24mm', 'Que hi surti l’edifici ben sencer.'),
      shotStep('detall', 'Ara, un detall', '50mm', 'Ensenya’n una finestra, la teulada o la porta.'),
      {
        id: 'tornar',
        title: 'Torna a l’Associació FFC',
        text: () => 'Mira: el Mercat ha recuperat el color. Segueix el <strong>◆</strong> fins a la fàbrica Llobet-Guri i <strong>creua la porta</strong> sota el rètol «Associació».',
        allow: ['door'],
        world: true,
        viewfinder: false,
        goal: 'hq',
        done: (h) => h.isInsideOffice() || (h.isAtOffice() && h.getScreen() === 'hq'),
      },
      {
        id: 'taulell',
        title: 'Ves al taulell',
        text: (_h, k) => `Obre l’Associació FFC amb ${k('H', 'el menú ☰ → Associació FFC')}.`,
        allow: ['hq', 'door'],
        mark: nav('hq'),
        done: (h) => h.getScreen() === 'hq',
      },
      {
        id: 'revelar',
        title: 'Revela el carret',
        text: (_h, k) => `Prem <strong>🧪 Revelar</strong>. És gratuït i et torna a omplir el carret. Si has tancat el taulell, torna-hi amb ${k('H', 'el menú ☰')}.`,
        allow: ['hq', 'door'],
        free: '[data-roll-develop], #hq-tab-office',
        mark: '[data-roll-develop]',
        done: (h) => h.getUndevelopedCount() === 0,
      },
      {
        id: 'entregar',
        title: 'Entrega i cobra',
        text: (_h, k) => `Prem <strong>🏛️ Entregar</strong>. Cada foto rep una nota i la nota decideix els punts. El taulell s’obre amb ${k('H', 'el menú ☰')}.`,
        allow: ['hq', 'door'],
        free: '#btn-deliver-office, [data-roll-toggle], [data-roll-cycle], #hq-tab-office',
        mark: '#btn-deliver-office',
        done: (h, p) => h.getDeliveredCount() > p.base.delivered,
      },
      {
        id: 'cobrat',
        title: 'Has guanyat els primers punts',
        text: (h) => `Ja en tens <strong>${h.getPoints()}</strong>. Aquest és el bucle: missió, foto, revelat i punts. Repetir la mateixa foto paga cada cop menys; canvia d’angle, de llum o de lloc.`,
        allow: ['hq', 'door'],
        free: 'summary',
        info: true,
      },
    ],
  },
  {
    id: 'personatge',
    title: 'Canviar de personatge',
    summary: 'Tria qui ets, com vas vestit i com és la teva càmera.',
    icon: 'character',
    steps: [
      {
        id: 'avatar',
        title: 'Obre l’avatar',
        text: (_h, k) => `Obre el menú amb ${k('M', 'el botó ☰')} i prem ${k('A', '«Avatar»')}.`,
        allow: ['character'],
        mark: `${MENU}, ${nav('character')}`,
        done: (h) => h.getScreen() === 'character',
      },
      {
        id: 'triar',
        title: 'Canvia alguna cosa',
        text: (h, k) => `${h.getScreen() === 'character' ? '' : `Torna a obrir l’avatar (${k('K', 'menú ☰ → Avatar')}). `}Tria noi, noia o neutre, o canvia el cabell, la gorra, la jaqueta, la motxilla o els pantalons.`,
        allow: ['character'],
        mark: '.cs-ids, .cs-parts',
        done: (h, p) => h.getLookKey() !== p.base.look,
      },
      {
        id: 'equip',
        title: 'Mira el teu equip',
        text: (h, k) => `${h.getScreen() === 'character' ? '' : `Torna a obrir l’avatar (${k('K', 'menú ☰ → Avatar')}). `}Obre la pestanya <strong>Equip fotogràfic</strong>. Hi tries la càmera i l’objectiu que portes, els colors i la retícula del visor.`,
        allow: ['character'],
        mark: '.cs-tabs [data-tab="equip"]',
        done: (h) => h.getAvatarTab() === 'equip',
      },
      {
        id: 'confirmar',
        title: 'Torna al joc',
        text: (_h, k) => `Prem <strong>Confirmar avatar</strong> o tanca amb ${k('Esc', '«Tornar al joc»')}. Els canvis es desen sols.`,
        allow: ['character'],
        mark: '.cs-confirm, .nav-back',
        done: (h) => h.getScreen() === null,
      },
    ],
  },
  {
    id: 'desplacar',
    title: 'Desplaçar-se',
    summary: 'Plànol, salts, bici, patinet i Carrilet.',
    icon: 'mobility',
    steps: [
      {
        id: 'planol',
        title: 'Obre el plànol',
        text: (_h, k) => `Prem ${k('P', 'el minimapa')}. Els llocs grisos encara no els has fotografiat; els de color, sí.`,
        allow: ['map'],
        outdoors: true,
        mark: `.hud-minimap, ${nav('map')}`,
        done: (h) => h.getScreen() === 'map',
      },
      {
        id: 'zoom',
        title: 'Fes zoom al plànol',
        text: (h, k) =>
          h.getScreen() !== 'map'
            ? `Torna a obrir el plànol amb ${k('P', 'el minimapa')}.`
            : h.isTouch()
              ? 'Obre o tanca <strong>dos dits</strong> damunt del plànol, o toca <strong>+</strong> i <strong>−</strong>. Per moure’l, arrossega’l amb un dit.'
              : `Gira la ${k('Rodeta', '')} damunt del plànol, o prem els botons <strong>+</strong> i <strong>−</strong>. Per moure’l, arrossega’l amb el ratolí.`,
        allow: ['map'],
        outdoors: true,
        mark: `.map-zoom button, .hud-minimap, ${nav('map')}`,
        done: (_h, p) => p.seen.has('zoom'),
      },
      {
        id: 'marcar',
        title: 'Marca un destí',
        text: (_h, k) => `Toca un dels cercles del plànol i prem <strong>◆ Marcar objectiu</strong>. El rombe t’hi guiarà. El plànol s’obre amb ${k('P', 'el minimapa')}.`,
        allow: ['map'],
        outdoors: true,
        mark: '[data-card="wp"]',
        done: (_h, p) => p.seen.has('waypoint'),
      },
      {
        id: 'saltar',
        title: 'Salta',
        text: (_h, k) => `Prem ${k('Espai', 'el botó «Saltar»')} per superar voreres i obstacles petits.`,
        world: true,
        viewfinder: false,
        mark: '.tc-btn[data-act="jump"]',
        onFoot: true,
        done: (h) => h.isJumping(),
      },
      {
        id: 'ajupir',
        title: 'Ajup-te',
        text: (_h, k) => `Mantén ${k('Ctrl', 'activat el botó «Ajupir»')}. També funciona dins el visor, per fer fotos des de baix.`,
        world: true,
        viewfinder: false,
        mark: '.tc-btn[data-act="crouch"]',
        onFoot: true,
        done: (h) => h.isCrouching(),
      },
      {
        id: 'vehicle',
        title: 'Agafa un vehicle',
        text: (_h, k) => `Prem ${k('B', 'el botó del costat del joystick')} i tria la <strong>bici</strong> o el <strong>patinet</strong>.`,
        allow: ['mobility', 'vehicle'],
        outdoors: true,
        viewfinder: false,
        mark: `.tc-mobility, ${nav('mobility')}, .mp-card[data-mode="bici"], .mp-card[data-mode="patinet"]`,
        done: (h) => h.isRiding(),
      },
      {
        id: 'conduir',
        title: 'Fes un tros de carrer',
        text: (h, k) =>
          h.isRiding()
            ? `Endavant i gira amb ${k('W A D', 'el joystick')}; frena amb ${k('S', 'el joystick cap avall')}. Per fer fotos baixes sol i el vehicle s’espera aparcat.`
            : `Has baixat del vehicle. Torna-hi a pujar amb ${k('B', 'el botó del costat del joystick')}.`,
        allow: ['mobility', 'vehicle'],
        world: true,
        outdoors: true,
        viewfinder: false,
        done: (_h, p) => p.ridden > 35,
      },
      {
        id: 'parada',
        title: 'Vés a la parada del Carrilet',
        text: (h) => `El Carrilet és el viatge ràpid. Segueix el <strong>◆</strong> fins a la parada <strong>${h.getPlace('stop').label}</strong>.`,
        allow: ['mobility', 'vehicle'],
        world: true,
        outdoors: true,
        viewfinder: false,
        goal: 'stop',
        done: (h) => h.isAtStop(),
      },
      {
        id: 'carrilet',
        title: 'Puja al Carrilet',
        text: (_h, k) => `Prem ${k('C', 'menú ☰ → Carrilet')}, tria una parada i prem <strong>Viatjar</strong>. Hi arribes a l’instant.`,
        allow: ['carrilet', 'travel', 'mobility', 'vehicle'],
        outdoors: true,
        near: 'stop',
        mark: `${nav('carrilet')}, [data-carrilet-dest]:not(:disabled)`,
        done: (_h, p) => p.seen.has('travel'),
      },
    ],
  },
  {
    id: 'associacio',
    title: 'L’Associació FFC',
    summary: 'Vitrines, catàleg, compres, encàrrecs i fotos de la comunitat.',
    icon: 'hq',
    steps: [
      {
        id: 'entrar',
        title: 'Entra a l’Associació',
        text: () => 'És a la fàbrica Llobet-Guri. Segueix el <strong>◆</strong> i <strong>creua la porta</strong> sota el rètol. No cal cap tecla.',
        allow: ['door', 'vehicle', 'mobility'],
        world: true,
        viewfinder: false,
        goal: 'hq',
        done: (h) => h.isInsideOffice(),
      },
      {
        id: 'vitrina',
        title: 'Mira les vitrines',
        text: () => 'Acosta’t a una vitrina i mira una càmera o un objectiu. En surt el nom, el preu i si ja el tens.',
        allow: ['door'],
        world: true,
        indoors: true,
        viewfinder: false,
        done: (h) => h.isLookingAtItem(),
      },
      {
        id: 'cataleg',
        title: 'Obre el catàleg',
        text: (_h, k) => `Prem ${k('L', 'el botó «Catàleg»')}. S’obre per la peça que tens davant.`,
        allow: ['catalog', 'door'],
        indoors: true,
        mark: '.hud-actions button',
        done: (h) => h.getScreen() === 'catalog',
      },
      {
        id: 'fitxa',
        title: 'Tria una peça',
        text: (h, k) => `${h.getScreen() === 'catalog' ? '' : `Torna a obrir el catàleg (${k('L', 'botó «Catàleg»')}). `}Toca una altra peça de la llista. Si tens prou punts, el botó de la fitxa la compra i te la deixa equipar.`,
        allow: ['catalog', 'door'],
        indoors: true,
        click: '[data-entry]',
        mark: '.cat-card:not(.is-on)',
        done: (_h, p) => p.seen.has('click'),
      },
      {
        id: 'taulell',
        title: 'Passa al taulell',
        text: (_h, k) => `Prem ${k('H', 'la pestanya «Associació FFC»')}. És on reveles i entregues.`,
        allow: ['hq', 'door'],
        mark: nav('hq'),
        done: (h) => h.getScreen() === 'hq',
      },
      {
        id: 'encarrecs',
        title: 'Què hi ha al taulell',
        text: () => 'Al mig, el <strong>revelat</strong> i l’entrega. Més avall, els <strong>reptes</strong> amb premi, el <strong>certamen</strong> on van les fotos i el <strong>curs</strong>. A l’esquerra et pots fer <strong>soci o sòcia</strong> per entrar a la Lliga Social.',
        allow: ['hq', 'door'],
        free: 'summary, #hq-tab-office',
        screen: HQ_SCREEN,
        info: true,
      },
      {
        id: 'habilitat',
        title: 'Millora el teu ull',
        text: () => 'Al taulell també hi ha l’<strong>Ull de Fotògraf</strong>: amb punts, el visor et marca els monuments des de més lluny. El pots comprar ara o quan en tinguis prou.',
        allow: ['hq', 'door'],
        free: '[data-skill-up], summary, #hq-tab-office',
        mark: '[data-skill-up]',
        screen: HQ_SCREEN,
        info: true,
      },
      {
        id: 'comunitat',
        title: 'Mira les fotos dels altres',
        text: (h, k) => `${h.getScreen() === 'hq' ? '' : `Torna al taulell amb ${k('H', 'el menú ☰')}. `}Obre <strong>🖼️ Fotos de la comunitat</strong>. Votar-les amb estrelles també dona punts.`,
        allow: ['hq', 'door'],
        free: '#hq-tab-community',
        click: '#hq-tab-community',
        mark: '#hq-tab-community',
        done: (_h, p) => p.seen.has('click'),
      },
      {
        id: 'sortir',
        title: 'Surt al carrer',
        text: () => 'Torna a creuar la porta per on has entrat.',
        allow: ['door'],
        world: true,
        viewfinder: false,
        done: (h) => !h.isInsideOffice(),
      },
    ],
  },
  {
    id: 'foto',
    title: 'Mode foto i la resta',
    summary: 'Exposició, guies, nota, telèfon, grup, clima i so.',
    icon: 'settings',
    steps: [
      {
        id: 'visor',
        title: 'Obre el visor',
        text: (_h, k) => `Prem ${k('F', 'el botó «Foto»')}. Aquest cop mirarem què s’hi pot ajustar.`,
        allow: ['photo'],
        world: true,
        outdoors: true,
        mark: '[data-hint="photo"], .tc-photo',
        done: (h) => h.isViewfinderActive(),
      },
      {
        id: 'modes',
        title: 'Ajusta l’exposició',
        text: (h, k) =>
          h.isTouch()
            ? 'Obre el calaix <strong>☀</strong> i toca <strong>◀ ▶</strong>. Amb millors càmeres hi trobaràs més ajustos.'
            : `El ${k('Botó dret', '')} tria què ajustes i la ${k('Rodeta', '')} en canvia el valor. Prova-ho. Amb millors càmeres hi trobaràs més ajustos.`,
        allow: ['photo'],
        world: true,
        outdoors: true,
        viewfinder: true,
        click: '[data-act="step"]',
        mark: 'body.is-touch [data-act="drawer"], body.is-touch [data-act="step"]',
        done: (_h, p) => p.seen.has('click') || (p.seen.has('mode') && p.seen.has('value')),
      },
      {
        id: 'guia',
        title: 'Canvia la guia',
        text: (h, k) =>
          h.isTouch()
            ? 'Toca <strong>⚙</strong>: hi tries les guies de composició, el format i la mida del quadre.'
            : `Prem ${k('G', '')}. Les línies t’ajuden a compondre; el curs en desbloqueja més. Amb ${k('Tab', '')} hi ha el format, la mida del quadre i la retícula.`,
        allow: ['photo'],
        world: true,
        outdoors: true,
        viewfinder: true,
        mark: '[data-act="options"]',
        done: (h, p) => h.isViewfinderOptionsOpen() || h.getGuide() !== p.base.guide,
      },
      {
        id: 'nota',
        title: 'Com es posa la nota',
        text: () => 'Puja si el motiu cau en una línia dels <strong>terços</strong>, si l’indicador d’exposició és a prop de <strong>0</strong> i si la foto és <strong>nítida</strong>. Un lloc o una llum que l’Arxiu no té paga més.',
        allow: ['photo'],
        world: true,
        outdoors: true,
        viewfinder: true,
        info: true,
      },
      {
        id: 'vista',
        title: 'Canvia de vista',
        text: (_h, k) => `Prem ${k('V', 'el botó «Vista»')} per passar de tercera a primera persona.`,
        world: true,
        viewfinder: false,
        mark: '[data-hint="view"], .tc-btn[data-act="view"]',
        done: (h, p) => h.getView() !== p.base.view,
      },
      {
        id: 'curs',
        title: 'El curs, al Quadern',
        text: () => 'A més de les missions i els reptes, hi ha el <strong>curs</strong> de 16 pràctiques. Cadascuna demana fotos fetes per tu i dona punts, i algunes desbloquegen guies per al visor.',
        screen: { id: 'notebook', name: 'Quadern', key: 'Q' },
        allow: ['notebook'],
        free: 'summary',
        mark: nav('notebook'),
        info: true,
      },
      {
        id: 'rutes',
        title: 'Rutes i llocs',
        text: (_h, k) => `Al Quadern (${k('Q', 'menú ☰')}), toca <strong>🧭 Rutes i llocs</strong>: com arribar a cada lloc i com fotografiar-lo.`,
        allow: ['notebook', 'guide'],
        free: '[data-screen-tab], [data-loc]',
        mark: `${nav('notebook')}, [data-screen-tab="guide"]`,
        done: (h) => h.getScreen() === 'guide',
      },
      {
        id: 'telefon',
        title: 'El telèfon',
        text: (_h, k) => `Prem ${k('T', 'la pestanya «Telèfon»')}. Hi ha el mapa real, els missatges, les teves fotos i la música.`,
        allow: ['phone'],
        mark: nav('phone'),
        done: (h) => h.getScreen() === 'phone',
      },
      {
        id: 'grup',
        title: 'Sortir en grup',
        text: (_h, k) => `Prem ${k('G', 'la pestanya «Grup»')}. Si trobes altres fotògrafs t’hi pots unir, deixar-vos objectius i fer fotos de grup, que paguen més.`,
        allow: ['group'],
        mark: nav('group'),
        done: (h) => h.getScreen() === 'group',
      },
      {
        id: 'clima',
        title: 'Hora, estació i temps',
        text: (_h, k) => `Obre la Configuració amb ${k('X', 'l’última pestanya')} i canvia l’hora, l’estació o el temps. La llum canvia la foto i els punts.`,
        allow: ['settings'],
        free: '[data-season], [data-time], [data-weather]',
        mark: `${nav('settings')}, [data-time]:not(.is-active)`,
        done: (h, p) => h.getWeatherKey() !== p.base.weather,
      },
      {
        id: 'so',
        title: 'So i música',
        text: (_h, k) => `Prem ${k('U', '«So i música»')}: volum de la ciutat i Spotify. Des d’aquí també pots tornar a fer qualsevol capítol: Quadern → <strong>🎓 Tutorial</strong>.`,
        allow: ['settings'],
        free: '[data-screen-tab="sound"], [data-screen-tab="settings"]',
        mark: `[data-screen-tab="sound"], [data-menu="sound"]`,
        done: (h) => h.getScreen() === 'sound',
      },
    ],
  },
];

/** Requisit que falta per poder fer el pas: es diu abans que el text del pas. */
export interface Detour {
  title: string;
  text: string;
  allow?: readonly string[];
  goal?: TutorialPlace['id'];
  free?: string;
  mark?: string;
}

/** Marge abans de demanar que torni al lloc (m). El visor reconeix els monuments fins a 120 m. */
const NEAR_LIMIT_M = 95;

/**
 * Què falta per poder fer el pas, si falta alguna cosa. Evita que el jugador quedi encallat:
 * pantalla oberta, visor tancat, carret ple, massa lluny o a la banda equivocada de la porta.
 */
export function findDetour(step: TutorialStep, h: TutorialHost, k: KeyText): Detour | null {
  const eye = h.isViewfinderActive();
  if (step.viewfinder === true && h.getPosesLeft() === 0 && step.near) {
    return h.getScreen() === 'hq'
      ? { title: 'Descarta una foto', text: `Prem dues vegades <strong>Descartar</strong> en una foto que no t’agradi i torna amb ${k('Esc', '«Tornar al joc»')}.`, allow: ['hq'], free: '[data-roll-discard]', mark: '[data-roll-discard]' }
      : { title: 'Carret ple', text: `No et queden captures. Obre l’Associació FFC amb ${k('H', 'el menú ☰ → Associació FFC')} i descarta’n una.`, allow: ['hq'], mark: nav('hq') };
  }
  if (step.world && h.getScreen()) {
    return { title: 'Torna al joc', text: `Prem ${k('Esc', 'el botó de dalt a la dreta')} fins que tornis a ser al carrer.`, mark: '.nav-back' };
  }
  if (step.screen && h.getScreen() !== step.screen.id) {
    const { id, name, key } = step.screen;
    return { title: `Obre «${name}»`, text: `Prem ${k(key, `el menú ☰ → ${name}`)}.`, allow: [id], mark: `${MENU}, ${nav(id)}` };
  }
  if (step.onFoot && h.isRiding()) {
    return { title: 'Baixa del vehicle', text: `Prem ${k('B', 'el botó del costat del joystick')} i tria <strong>A peu</strong>.`, allow: ['mobility', 'vehicle'], mark: '.tc-mobility, .mp-card[data-mode="a_peu"]' };
  }
  if (step.outdoors && h.isInsideOffice()) {
    return { title: 'Surt al carrer', text: 'Ets dins de l’Associació. Torna a creuar la porta per sortir.', allow: ['door'] };
  }
  if (step.indoors && !h.isInsideOffice()) {
    return { title: 'Torna a entrar', text: 'Creua la porta de l’Associació per continuar.', allow: ['door'], goal: 'hq' };
  }
  if (step.near) {
    const place = h.getPlace(step.near);
    const me = h.getPlayerXZ();
    const d = Math.hypot(place.x - me.x, place.z - me.z);
    if (step.near === 'stop' ? !h.isAtStop() : d > NEAR_LIMIT_M) {
      return { title: 'Torna-hi', text: `T’has allunyat de <strong>${place.label}</strong>. Segueix el <strong>◆</strong>.`, goal: step.near };
    }
  }
  if (step.viewfinder === true && !eye) {
    return { title: 'Obre el visor', text: `Torna a treure la càmera amb ${k('F', 'el botó «Foto»')}.`, allow: ['photo'], mark: '[data-hint="photo"], .tc-photo' };
  }
  if (step.viewfinder === false && eye) {
    return { title: 'Guarda la càmera', text: `Surt del visor amb ${k('F', 'la ✕ de dalt')}.`, mark: '.cam-hud-top [data-act="exit"]' };
  }
  return null;
}
