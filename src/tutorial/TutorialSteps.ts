/**
 * Capítols i passos del tutorial (només dades i condicions; la màquina és a TutorialController).
 *
 * Per afegir una funció nova al tutorial n'hi ha prou amb un pas més en un capítol: què ha de fer
 * el jugador (`text`), què es deixa fer servir mentrestant (`allow`) i quan es dona per fet (`done`).
 * No hi posis mecàniques que encara no tinguin efecte (p. ex. les habilitats).
 */
import { menuPath, pageLabel, sectionOf } from '../ui/menuTree';

/** Lloc on porta la destinació (punt groc) durant un pas. */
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
  isRunning(): boolean;
  isCrouching(): boolean;
  /** Primera o tercera persona. */
  getView(): string;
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
  /** Empremta de l'aspecte del personatge, per saber si ha canviat. */
  getLookKey(): string;
  /** Empremta de l'hora, l'estació i el temps. */
  getWeatherKey(): string;
  /** Cert si es mira una peça de les vitrines. */
  isLookingAtItem(): boolean;

  /** Accepta la missió del Mercat, si no n'hi ha cap altra en curs. */
  acceptMission(): void;
  /** Hi ha una foto del Mercat per entregar? */
  hasTargetPhoto(): boolean;
  /** Revela i entrega d'un sol cop la foto del Mercat. Retorna els punts guanyats, o null si no s'ha pogut. */
  deliverTargetPhotos(): number | null;
  /** No hi cap cap més foto a la càmera. */
  isStorageFull(): boolean;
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
  /** Gir acumulat de la càmera (radians). */
  turned: number;
  /** Accions fetes durant el pas: les de `notify()` i `click`. */
  seen: ReadonlySet<string>;
  base: { delivered: number; look: string; weather: string; guide: string; view: string };
}

export interface TutorialStep {
  id: string;
  title: string | ((h: TutorialHost) => string);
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
  mark?: string | ((h: TutorialHost) => string | undefined);
  /** Un clic en un d'aquests elements deixa l'acció `click`. */
  click?: string;
  /** Només explica: s'acaba amb el botó «Entesos». */
  info?: boolean;
  /** Pantalla que ha de ser oberta: si no ho és, primer es demana obrir-la. */
  screen?: string;
  /** Cal que hi càpiguen més fotos. */
  needsFilm?: boolean;
  /** Botó del missatge que fa l'acció del pas. `run` diu el resultat, o null si no s'ha pogut fer. */
  /** `auto`: es fa tota sola, sense botó, quan és a punt. */
  action?: { label: string; auto?: boolean; ready: (h: TutorialHost) => boolean; run: (h: TutorialHost) => string | null };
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
const HQ_SCREEN = 'hq';
/** El camí fins a una pàgina del menú: la seva secció, si encara no hi és, i la seva pestanya. */
const nav = (id: string): string => `.nav-section:not(.is-on)[data-pages~="${id}"], .nav-tab[data-screen="${id}"]:not(.is-on)`;
/** Pantalles: es diu què s'ha d'obrir, sense lletres; el botó que toca queda ressaltat (decisió de l'usuari). */
const fromMenu = (id: string): string => `Obre el menú i tria <strong>${menuPath(id)}</strong>.`;
const openMap = (h: TutorialHost): string => (h.isTouch() ? 'Toca el <strong>GPS</strong> per obrir el plànol.' : 'Obre el <strong>plànol</strong> amb el botó de baix.');
const MAP_MARK = `.hud-minimap, .hud-hints [data-hint="map"], ${nav('map')}`;

const isNear = (h: TutorialHost, id: TutorialPlace['id']): boolean => {
  const place = h.getPlace(id);
  const me = h.getPlayerXZ();
  return Math.hypot(place.x - me.x, place.z - me.z) <= place.radiusM;
};

export const TUTORIAL_CHAPTERS: readonly TutorialChapter[] = [
  {
    id: 'punts',
    title: 'Aconseguir punts',
    summary: 'Gira, camina, fes una foto i torna a lliurar-la.',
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
        text: (_h, k) => `Fes uns passos amb ${k('W A S D', 'el joystick de baix a l’esquerra')}.`,
        world: true,
        viewfinder: false,
        done: (_h, p) => p.moved > 6,
      },
      {
        id: 'correr',
        title: 'Corre',
        text: (h, k) =>
          h.isTouch()
            ? 'Toca <strong>«Córrer»</strong> i mou el joystick. Torna-hi a tocar per caminar.'
            : `Mantén premuda la tecla ${k('Shift', '')} mentre camines i correràs.`,
        world: true,
        viewfinder: false,
        onFoot: true,
        mark: '.tc-btn[data-act="run"]',
        done: (h, p) => h.isRunning() && p.moved > 5,
      },
      {
        id: 'foto',
        title: (h) => (h.isViewfinderActive() || isNear(h, 'target') ? 'Fes una foto del Mercat' : 'Ves al Mercat'),
        text: (h, k) => {
          if (h.isViewfinderActive()) return `Enquadra el Mercat i dispara amb ${k('Clic', 'el botó rodó')}.`;
          return !isNear(h, 'target')
            ? 'Fixa’t en el <strong>GPS</strong> per saber com s’hi arriba: la destinació és el <strong>punt groc</strong>.'
            : `Mira cap al Mercat i treu la càmera amb ${k('F', 'el botó «Foto»')}.`;
        },
        allow: ['photo'],
        world: true,
        outdoors: true,
        needsFilm: true,
        goal: 'target',
        mark: (h) => (isNear(h, 'target') ? '[data-hint="photo"], .tc-photo' : '.hud-minimap'),
        done: (h) => h.hasTargetPhoto(),
      },
      {
        id: 'lliurar',
        title: 'Torna i lliura la foto',
        text: () =>
          'La foto es lliura sola en arribar-hi. Ves a l’<strong>Associació Foto-Film Calella (FFC)</strong>: és el <strong>punt groc</strong> del GPS.',
        allow: ['door'],
        world: true,
        viewfinder: false,
        goal: 'hq',
        mark: (h) => (h.isAtOffice() ? undefined : '.hud-minimap'),
        action: {
          label: 'Lliurar',
          auto: true,
          ready: (h) => h.isAtOffice(),
          run: (h) => {
            const points = h.deliverTargetPhotos();
            return points === null ? null : `+${points} punts! Ja en tens ${h.getPoints()}`;
          },
        },
        done: (h, p) => h.getDeliveredCount() > p.base.delivered,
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
        text: () => fromMenu('character'),
        allow: ['character'],
        mark: `${MENU}, ${nav('character')}`,
        done: (h) => h.getScreen() === 'character',
      },
      {
        id: 'triar',
        title: 'Canvia alguna cosa',
        text: (h) => `${h.getScreen() === 'character' ? '' : `${fromMenu('character')} `}Tria qui ets, o canvia el cabell o la roba.`,
        allow: ['character'],
        mark: '.cs-ids, .cs-parts',
        done: (h, p) => h.getLookKey() !== p.base.look,
      },
      {
        id: 'equip',
        title: 'Mira el teu equip',
        text: (h) => `${h.getScreen() === 'character' ? 'Obre <strong>Equip fotogràfic</strong>, a dalt:' : fromMenu('gear')} La càmera i l’objectiu que portes.`,
        allow: ['character', 'gear'],
        mark: nav('gear'),
        done: (h) => h.getScreen() === 'gear',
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
        text: (h) => `${openMap(h)} Hi veuràs on ets i què pots fotografiar.`,
        allow: ['map'],
        outdoors: true,
        mark: MAP_MARK,
        done: (h) => h.getScreen() === 'map',
      },
      {
        id: 'zoom',
        title: 'Fes zoom al plànol',
        text: (h, k) =>
          h.getScreen() !== 'map'
            ? openMap(h)
            : h.isTouch()
              ? 'Obre o tanca <strong>dos dits</strong>, o toca <strong>+</strong> i <strong>−</strong>. Arrossega’l per moure’l.'
              : `Gira la ${k('Rodeta', '')} o prem <strong>+</strong> i <strong>−</strong>. Arrossega’l per moure’l.`,
        allow: ['map'],
        outdoors: true,
        mark: `.map-zoom button, ${MAP_MARK}`,
        done: (_h, p) => p.seen.has('zoom'),
      },
      {
        id: 'marcar',
        title: 'Marca un destí',
        text: (h) => (h.getScreen() === 'map' ? 'Toca un cercle del plànol i prem <strong>● Marcar destinació</strong>. Serà el punt groc del GPS.' : openMap(h)),
        allow: ['map'],
        outdoors: true,
        mark: `[data-card="wp"], ${MAP_MARK}`,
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
        text: (_h, k) => `Mantén ${k('Ctrl', 'activat el botó «Ajupir»')}. Va bé per fer fotos des de baix.`,
        world: true,
        viewfinder: false,
        mark: '.tc-btn[data-act="crouch"]',
        onFoot: true,
        done: (h) => h.isCrouching(),
      },
      {
        id: 'vehicle',
        title: 'Agafa un vehicle',
        text: (h) => `Obre els vehicles amb ${h.isTouch() ? 'el botó del costat del joystick' : 'el botó <strong>Bici</strong> de baix'} i tria la <strong>bici</strong> o el <strong>patinet</strong>.`,
        allow: ['mobility', 'vehicle'],
        outdoors: true,
        viewfinder: false,
        mark: `.tc-mobility, .hud-hints [data-hint="ride"], ${nav('mobility')}, .mp-card[data-mode="bici"], .mp-card[data-mode="patinet"]`,
        done: (h) => h.isRiding(),
      },
      {
        id: 'parada',
        title: 'Vés a la parada del Carrilet',
        text: (h, k) => `Condueix amb ${k('W A S D', 'el joystick')} fins al <strong>punt groc</strong> del GPS: la parada <strong>${h.getPlace('stop').label}</strong>. Amb ${k('Shift', '«Impuls»')} agafes impuls.`,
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
        text: () => `${fromMenu('carrilet')} Després, tria una parada i prem <strong>Viatjar</strong>. Avui no gastes bitllet.`,
        allow: ['carrilet', 'travel', 'mobility', 'vehicle'],
        outdoors: true,
        near: 'stop',
        mark: `${MENU}, ${nav('carrilet')}, [data-carrilet-dest]:not(:disabled)`,
        done: (_h, p) => p.seen.has('travel'),
      },
    ],
  },
  {
    id: 'associacio',
    title: 'L’Associació FFC',
    summary: 'Vitrines, compres, taulell i fotos dels altres.',
    icon: 'hq',
    steps: [
      {
        id: 'entrar',
        title: 'Entra a l’Associació',
        text: () => 'Ves al <strong>punt groc</strong> del GPS, la fàbrica Llobet-Guri, i <strong>creua la porta</strong>.',
        allow: ['door', 'vehicle', 'mobility'],
        world: true,
        viewfinder: false,
        goal: 'hq',
        done: (h) => h.isInsideOffice(),
      },
      {
        id: 'vitrina',
        title: 'Mira les vitrines',
        text: () => 'Acosta’t a una vitrina i mira una càmera o un objectiu.',
        allow: ['door'],
        world: true,
        indoors: true,
        viewfinder: false,
        done: (h) => h.isLookingAtItem(),
      },
      {
        id: 'cataleg',
        title: 'Obre el catàleg',
        text: () => 'Prem el botó <strong>Catàleg</strong>. S’obre per la peça que tens davant.',
        allow: ['catalog', 'door'],
        indoors: true,
        mark: '.hud-actions button',
        done: (h) => h.getScreen() === 'catalog',
      },
      {
        id: 'fitxa',
        title: 'Tria una peça',
        text: (h) => `${h.getScreen() === 'catalog' ? '' : 'Torna a obrir el <strong>Catàleg</strong>. '}Toca una altra peça. Amb prou punts, la podràs comprar.`,
        allow: ['catalog', 'door'],
        indoors: true,
        click: '[data-entry]',
        mark: '.cat-card:not(.is-on), .hud-actions button',
        done: (_h, p) => p.seen.has('click'),
      },
      {
        id: 'encarrecs',
        title: 'El taulell',
        text: () => 'Les fotos es lliuren soles en arribar. Aquí veus què ha valgut cada una. Repetir la mateixa foto paga menys.',
        allow: ['hq', 'door'],
        free: 'summary',
        screen: HQ_SCREEN,
        info: true,
      },
      {
        id: 'habilitat',
        title: 'Millora el teu ull',
        text: () => 'L’<strong>Ull de Fotògraf</strong> costa punts i et marca els monuments des de més lluny.',
        allow: ['hq', 'door'],
        free: '[data-skill-up], summary',
        mark: '[data-skill-up]',
        screen: HQ_SCREEN,
        info: true,
      },
      {
        id: 'comunitat',
        title: 'Mira les fotos dels altres',
        text: (h) => `${h.getScreen() === 'hq' ? 'Obre <strong>Fotos de la comunitat</strong>, a dalt.' : fromMenu('community')} Votar-les dona punts.`,
        allow: ['hq', 'community', 'door'],
        free: 'summary',
        mark: nav('community'),
        done: (h) => h.getScreen() === 'community',
      },
    ],
  },
  {
    id: 'foto',
    title: 'Mode foto i la resta',
    summary: 'Exposició, guies, nota, Quadern, telèfon, grup i clima.',
    icon: 'settings',
    steps: [
      {
        id: 'modes',
        title: 'Ajusta l’exposició',
        text: (h, k) =>
          h.isTouch()
            ? 'Obre el calaix <strong>☀</strong> i toca <strong>◀ ▶</strong>.'
            : `El ${k('Botó dret', '')} o ${k('Tab', '')} tria què ajustes i la ${k('Rodeta', '')} en canvia el valor.`,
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
            ? 'Toca el botó d’<strong>opcions</strong>, a dalt: hi ha les guies, el format i la mida del quadre.'
            : `Prem ${k('G', '')}. Les línies t’ajuden a compondre. Més opcions: ${k('X', '')}.`,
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
        text: () => 'Puja amb el motiu en un <strong>terç</strong>, l’exposició a prop de <strong>0</strong> i la foto <strong>nítida</strong>.',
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
        id: 'quadern',
        title: 'El Quadern',
        text: () => 'Hi ha les <strong>missions</strong>, el <strong>curs</strong> de fotografia i les <strong>rutes</strong> per arribar a cada lloc.',
        screen: 'notebook',
        allow: ['notebook'],
        free: 'summary',
        mark: nav('notebook'),
        info: true,
      },
      {
        id: 'telefon',
        title: 'El telèfon',
        text: () => `${fromMenu('phone')} Hi ha missatges, fotos i música.`,
        allow: ['phone'],
        mark: `${MENU}, ${nav('phone')}`,
        done: (h) => h.getScreen() === 'phone',
      },
      {
        id: 'grup',
        title: 'Sortir en grup',
        text: () => `${fromMenu('group')} Les fotos fetes amb altres fotògrafs paguen més.`,
        allow: ['group'],
        mark: `${MENU}, ${nav('group')}`,
        done: (h) => h.getScreen() === 'group',
      },
      {
        id: 'clima',
        title: 'Hora, mes i temps',
        text: (h) => `${h.getScreen() === 'settings' ? '' : `${fromMenu('settings')} `}Canvia l’hora, el mes o el temps.`,
        allow: ['settings'],
        free: '[data-month], [data-time], [data-weather]',
        mark: `${MENU}, ${nav('settings')}, [data-time]:not(.is-active)`,
        done: (h, p) => h.getWeatherKey() !== p.base.weather,
      },
      {
        id: 'so',
        title: 'So i música',
        text: (h) => `${h.getScreen() === 'settings' ? 'Obre <strong>So i música</strong>, a dalt:' : fromMenu('sound')} Volum de la ciutat i Spotify.`,
        allow: ['settings'],
        mark: `${MENU}, ${nav('sound')}`,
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
 * pantalla oberta, visor tancat, càmera plena, massa lluny o a la banda equivocada de la porta.
 */
export function findDetour(step: TutorialStep, h: TutorialHost, k: KeyText): Detour | null {
  const eye = h.isViewfinderActive();
  if (step.needsFilm && h.isStorageFull()) {
    return h.getScreen() === 'lab'
      ? { title: 'Descarta una foto', text: `Prem dues vegades <strong>Descartar</strong> en una foto que no t’agradi i torna amb ${k('Esc', '«Tornar al joc»')}.`, allow: ['lab'], free: '[data-roll-discard]', mark: '[data-roll-discard]' }
      : { title: 'No hi caben més fotos', text: `${fromMenu('lab')} Allà, descarta’n una.`, allow: ['lab'], mark: `${MENU}, ${nav('lab')}` };
  }
  if (step.world && h.getScreen()) {
    return { title: 'Torna al joc', text: `Prem ${k('Esc', 'el botó de dalt a la dreta')}.`, mark: '.nav-back' };
  }
  if (step.screen && h.getScreen() !== step.screen) {
    const id = step.screen;
    // Ja és a la secció: només cal canviar de pàgina
    if (sectionOf(h.getScreen() ?? '')?.id === sectionOf(id)?.id) {
      return { title: `Obre «${pageLabel(id)}»`, text: `Prem <strong>${pageLabel(id)}</strong>, a dalt.`, allow: [id], mark: nav(id) };
    }
    return { title: `Obre «${menuPath(id)}»`, text: fromMenu(id), allow: [id], mark: `${MENU}, ${nav(id)}` };
  }
  if (step.onFoot && h.isRiding()) {
    return { title: 'Baixa del vehicle', text: `Torna a obrir els vehicles i tria <strong>A peu</strong>.`, allow: ['mobility', 'vehicle'], mark: '.tc-mobility, .hud-hints [data-hint="ride"], .mp-card[data-mode="a_peu"]' };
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
      return { title: 'Torna-hi', text: `T’has allunyat de <strong>${place.label}</strong>. Torna al <strong>punt groc</strong> del GPS.`, goal: step.near };
    }
  }
  if (step.viewfinder === true && !eye) {
    return { title: 'Obre el visor', text: `Treu la càmera amb ${k('F', 'el botó «Foto»')}.`, allow: ['photo'], mark: '[data-hint="photo"], .tc-photo' };
  }
  if (step.viewfinder === false && eye) {
    return { title: 'Guarda la càmera', text: `Surt del visor amb ${k('F', 'la ✕ de dalt')}.`, mark: '.cam-hud-top [data-act="exit"]' };
  }
  return null;
}
