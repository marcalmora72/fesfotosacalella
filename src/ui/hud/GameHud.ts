import './hud.css';
import { uiIcon } from '../icons';
import { ScoreBoard, scoreBoardHtml, type ScoreValues } from './ScoreBoard';
import { HudNotices, type Milestone } from './HudNotices';
import type { NoticeKind } from './NoticeQueue';
import { RouteGuide } from '../../nav/RouteGuide';
import type { CalellaLoader } from '../../CalellaLoader';
import type { TimeOfDay, WeatherType } from '../../types';
import { CIRCUIT_COLORS, CIRCUIT_LABELS, type MapData, type MapPoi } from './MapData';
import { MAP_LAYER_GROUPS, MapLayers, type MapLayerId } from './MapLayers';
import {
  MAP_COLORS,
  MapRenderer,
  drawArrivalZone,
  drawDestination,
  drawMarkPreview,
  screenToWorld,
  worldToScreen,
  type DrawOptions,
  type MapMarker,
  type MapPlayer,
  type MapRevealZone,
  type MapView,
  type PoiFilter,
} from './MapRenderer';

/**
 * HUD de joc modern: ubicació, minimapa GPS amb la destinació (circular) que gira amb el
 * jugador, mapa gran a pantalla completa , menú de pausa (Esc) i avisos.
 * Durant el Modo Foto tot s'amaga (vista neta) excepte el recordatori per sortir.
 */

export interface HudMenuItem {
  id: string;
  /** Llista del Resum on surt: com va la partida, o les opcions. */
  group: 'now' | 'game';
  label: string;
  key?: string;
  action: () => void;
  /** Valor actual, a la dreta de la fila (objectiu, equip, mode actual…). */
  metric?: () => string;
  /** Aclariment sota el nom. */
  note?: string;
  /** Commutador: s'aplica sense tancar el menú. */
  stay?: boolean;
  /** Demana un segon clic amb aquest text abans d'executar l'acció. */
  confirm?: string;
}

export interface HudContextAction {
  key: string;
  label: string;
  onClick: () => void;
}

export interface HudObjective {
  id: string;
  label: string;
  x: number;
  z: number;
  /** Radi d'arribada (m): es dibuixa al mapa i, a dins, la distància diu «Hi ets». */
  radiusM?: number;
}

export interface HudStatus {
  placeName: string;
  placeSub: string;
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  /** Nom del mes. */
  month: string;
  score: ScoreValues;
  /** Disparos que queden, p. ex. «61/64 disparos». Buit amb el mòbil: només hi ha el límit d'entrega. */
  rollLabel: string;
  /** Fotos per lliurar i màxim per entrega. */
  deliveryLabel: string;
  pendingPhotos: number;
  groupCount: number;
  atStopName: string | null;
  /** Càmera i objectiu equipats, p. ex. «Rèflex · 50 mm» (cantonada superior dreta). */
  cameraLabel?: string;
}

export interface GameHudOptions {
  loader: CalellaLoader;
  map: MapData;
  menu: HudMenuItem[];
  getPlayer: () => MapPlayer;
  getCompanions?: () => MapMarker[];
  onPhotoMode: () => void;
  onGearWheel: () => void;
  onSetWaypoint: (poi: MapPoi | null) => void;
  /** El jugador ha ampliat o reduït el plànol de manera visible. */
  onMapZoom?: () => void;
  onOpenCarrilet: () => void;
  /** Estat d'una parada per a la fitxa del mapa gran (viatge ràpid). */
  getCarriletTravel?: (stopId: string) => { activated: boolean; canTravel: boolean; reason: string };
  /** Zones del món que ja s'han recuperat amb fotografies. */
  getRevealZones?: () => MapRevealZone[] | undefined;
  /** Llocs on encara falta una foto de la missió en curs (buit si no n'hi ha cap). */
  getMissionPlaces?: () => ReadonlySet<string>;
  /** Trobades del carrer obertes ara mateix. */
  getEncounters?: () => readonly MapPoi[];
  /** Ja hi ha una foto feta d'aquest lloc? */
  isPhotographed?: (placeId: string) => boolean;
  /** Toc a la cel·la de medalles del marcador. */
  onOpenMedals: () => void;
  /** Toc a la icona de música. */
  onToggleMusic: () => void;
  /** Ha sortit un bàner de fita (so subtil). */
  onMilestone?: () => void;
  /** Viatge ràpid en Carrilet fins a la parada (el mapa es tanca abans). */
  onTravelCarrilet?: (stopId: string) => void;
}

/** Dreceres del plànol: encenen i apaguen opcions de cop. La seu i el destí es veuen sempre. */
const MAP_FILTERS: readonly { id: PoiFilter; label: string }[] = [
  { id: 'all', label: 'Tots' },
  { id: 'mission', label: 'Missió' },
  { id: 'pending', label: 'Per fotografiar' },
];

const TIME_ICON: Record<TimeOfDay, string> = { dia: '☀️', capvespre: '🌅', nit: '🌙' };
const TIME_LABEL: Record<TimeOfDay, string> = { dia: 'Dia', capvespre: 'Capvespre', nit: 'Nit' };
const WEATHER_ICON: Record<WeatherType, string> = {
  assolellat: '☀️',
  nuvol: '☁️',
  plujos: '🌧️',
  temporal_llevant: '🌊',
  boira_matinal: '🌫️',
};
const WEATHER_LABEL: Record<WeatherType, string> = {
  assolellat: 'Assolellat',
  nuvol: 'Núvol',
  plujos: 'Plujós',
  temporal_llevant: 'Llevant',
  boira_matinal: 'Boira',
};
const PIN_SVG =
  '<svg viewBox="0 0 24 24" fill="#fff7ed"><path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z"/></svg>';

/** Icones de línia de la barra d'accions (referència d'estil de la fase 3). */
const svg = (d: string) =>
  `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON = {
  photo: svg('<path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.6"/>'),
  map: svg('<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>'),
  bike: svg('<circle cx="6" cy="16" r="3.5"/><circle cx="18" cy="16" r="3.5"/><path d="M6 16l4-7h5l3 7M10 9l-1.5-3H6M15 9l-1-3h2"/>'),
  eye: svg('<path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  menu: svg('<path d="M4 7h16M4 12h16M4 17h16"/>'),
};

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Escriu només si canvia: es crida sovint. */
function setText(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

function formatDistance(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(m)} m`;
}

/** Zoom acumulat (logaritme) que ja es nota: dos punts de rodeta, un toc a + o −, o un pessic curt. */
const MAP_ZOOM_NOTICEABLE = 0.25;

export class GameHud {
  readonly root: HTMLDivElement;
  private readonly renderer: MapRenderer;
  private readonly locName: HTMLElement;
  private readonly locSub: HTMLElement;
  readonly scoreBoard: ScoreBoard;
  private readonly statsPanel: HTMLElement;
  private readonly rollChip: HTMLElement;
  private readonly cameraChip: HTMLElement;
  private readonly stats: HTMLElement;
  private readonly musicChip: HTMLButtonElement;
  private readonly objectiveEl: HTMLElement;
  private readonly mmCanvas: HTMLCanvasElement;
  private readonly mmNorth: HTMLElement;
  private readonly mmStreet: HTMLElement;
  private readonly mmScale: HTMLElement;
  private readonly notices: HudNotices;
  private readonly actionsEl: HTMLElement;
  private contextKey = '';

  private readonly mapOverlay: HTMLDivElement;
  private readonly mapCanvas: HTMLCanvasElement;
  private readonly mapCard: HTMLElement;
  private readonly menuOverlay: HTMLDivElement;

  private objective: HudObjective | null = null;
  /** Comprovació extra d'arribada (p. ex. línia de visió); sense, n'hi ha prou amb el radi. */
  private arrivalTest: ((o: HudObjective, player: { x: number; z: number }) => boolean) | null = null;
  private status: HudStatus | null = null;
  private mmAccum = 1;
  private streetAccum = 1;
  private mapView: MapView = { cx: 0, cy: 0, x: 0, z: 0, scale: 0.6, rotation: 0 };
  private selectedPoi: MapPoi | null = null;
  /** Últim punt lliure marcat com a destinació: es pot tornar a tocar per treure'l. */
  private mark: MapPoi | null = null;
  private readonly layers = new MapLayers(() => !!this.opts.getMissionPlaces?.().size);
  private readonly routeGuide = new RouteGuide();
  private lastStatsHtml = '';
  /** Estat visual de l'objectiu: orienta el jugador sense tapar la vista. */
  private objectiveState: 'far' | 'near' | 'arrived' | 'blocked' | null = null;

  constructor(private readonly opts: GameHudOptions) {
    this.renderer = new MapRenderer(opts.map);

    this.root = document.createElement('div');
    this.root.id = 'ffc-hud';
    this.root.innerHTML = `
      <div class="hud-loc glass">
        <div class="hud-loc-pin">${PIN_SVG}</div>
        <div class="hud-loc-text"><div class="hud-loc-name">Calella</div><div class="hud-loc-sub">Maresme</div></div>
      </div>
      <div class="hud-stats glass">
        ${scoreBoardHtml}
        <div class="hud-gear">
          <span class="hud-chip hud-chip-camera" title="Càmera i objectiu equipats" hidden>${uiIcon('photo')}<span class="txt"></span></span>
          <span class="hud-chip hud-chip-roll" title="Disparos que et queden a la càmera"></span>
          <span class="hud-stats-more"></span>
          <button type="button" class="hud-chip hud-chip-music" tabindex="-1" hidden></button>
        </div>
      </div>
      <button type="button" class="hud-menu-btn glass" aria-label="Obrir el menú"><span class="bars"><i></i></span><span class="lbl">Menú</span><span class="hud-key">M</span></button>
      <div class="hud-minimap" role="button" aria-label="Obrir el plànol" title="Plànol de Calella">
        <div class="hud-minimap-disc"><canvas></canvas><span class="hud-mm-tag">GPS</span><span class="hud-mm-scale"></span></div>
        <div class="hud-mm-north">N</div>
        <div class="hud-mm-street glass"></div>
        <div class="hud-dest" role="status" aria-live="polite" title="Destinació: el punt groc del GPS"><i></i><span class="txt"></span><span class="dist"></span></div>
      </div>
      <div class="hud-hints glass">
        <button type="button" class="hud-hint is-primary" data-hint="photo">${ICON.photo}<span class="lbl"><span class="hud-key">F</span>Foto</span></button>
        <button type="button" class="hud-hint" data-hint="map">${ICON.map}<span class="lbl"><span class="hud-key">P</span>Plànol</span></button>
        <button type="button" class="hud-hint" data-hint="ride">${ICON.bike}<span class="lbl"><span class="hud-key">B</span>Bici</span></button>
        <button type="button" class="hud-hint" data-hint="wheel" title="Càmeres i vehicles">${uiIcon('wheel')}<span class="lbl"><span class="hud-key">Tab</span>Roda</span></button>
        <button type="button" class="hud-hint" data-hint="view">${ICON.eye}<span class="lbl"><span class="hud-key">V</span>Vista</span></button>
        <button type="button" class="hud-hint" data-hint="menu">${ICON.menu}<span class="lbl"><span class="hud-key">M</span>Menú</span></button>
      </div>
      <div class="hud-actions" aria-live="polite"></div>
      <button type="button" class="hud-photo-exit glass"><span class="hud-key">F</span>Sortir del Modo Foto</button>
      <div class="hud-toasts" aria-live="polite"></div>
      <div class="hud-banner" role="status" aria-live="polite"></div>
    `;
    document.body.appendChild(this.root);

    const q = <T extends HTMLElement>(sel: string, root: ParentNode = this.root) => root.querySelector(sel) as T;
    this.locName = q('.hud-loc-name');
    this.locSub = q('.hud-loc-sub');
    this.statsPanel = q('.hud-stats');
    this.scoreBoard = new ScoreBoard(this.statsPanel, () => opts.onOpenMedals());
    this.rollChip = q('.hud-chip-roll');
    this.cameraChip = q('.hud-chip-camera');
    this.stats = q('.hud-stats-more');
    this.musicChip = q<HTMLButtonElement>('.hud-chip-music');
    this.musicChip.addEventListener('click', () => {
      this.musicChip.blur(); // si no, l'espai de saltar el tornaria a prémer
      opts.onToggleMusic();
    });
    this.objectiveEl = q('.hud-dest');
    this.mmCanvas = q('.hud-minimap canvas');
    this.mmNorth = q('.hud-mm-north');
    this.mmStreet = q('.hud-mm-street');
    this.mmScale = q('.hud-mm-scale');
    this.notices = new HudNotices(q('.hud-toasts'), q('.hud-banner'), () => opts.onMilestone?.());
    this.actionsEl = q('.hud-actions');

    q('.hud-menu-btn').addEventListener('click', () => this.toggleMenu());
    q('.hud-minimap').addEventListener('click', () => this.toggleMap(true));
    q('[data-hint="map"]').addEventListener('click', () => this.toggleMap(true));
    q('[data-hint="view"]').addEventListener('click', () => this.runMenuItem('view'));
    q('[data-hint="photo"]').addEventListener('click', () => opts.onPhotoMode());
    q('[data-hint="ride"]').addEventListener('click', () => this.runMenuItem('mobility'));
    q('[data-hint="wheel"]').addEventListener('click', () => opts.onGearWheel());
    q('[data-hint="menu"]').addEventListener('click', () => this.toggleMenu());
    q('.hud-photo-exit').addEventListener('click', () => opts.onPhotoMode());

    // Mapa gran
    this.mapOverlay = document.createElement('div');
    this.mapOverlay.id = 'ffc-map';
    this.mapOverlay.className = 'hud-overlay';
    this.mapOverlay.setAttribute('role', 'dialog');
    this.mapOverlay.setAttribute('aria-label', 'Plànol de Calella');
    this.mapOverlay.innerHTML = `
      <canvas></canvas>
      <div class="map-head">
        <div class="map-filters glass" role="group" aria-label="Quins llocs es veuen">
          ${MAP_FILTERS.map((f) => `<button type="button" data-filter="${f.id}">${f.label}</button>`).join('')}
        </div>
        <button type="button" class="map-btn glass" data-map="layers" aria-controls="ffc-map-layers">${ICON.eye}Què es veu</button>
        <span class="spacer"></span>
        <button type="button" class="map-btn glass" data-map="center">◎ Centra'm</button>
      </div>
      <aside class="map-card glass"></aside>
      <section class="map-layers glass" id="ffc-map-layers" aria-label="Què es veu al plànol">
        ${MAP_LAYER_GROUPS.map(
          (g) => `<h3>${g.title}</h3>${g.layers
            .map(
              (l) => `<button type="button" role="switch" class="map-layer" data-layer="${l.id}">
                <span class="mark">${l.swatch}</span><span class="name">${l.label}${l.note ? `<small>${l.note}</small>` : ''}</span><b></b><span class="sw"></span>
              </button>`
            )
            .join('')}`
        ).join('')}
        <h3>Sempre es veuen</h3>
        <p class="map-fixed"><span><i class="arrow"></i>Tu</span><span><i style="background:#FACC15"></i>Destinació i ruta</span><span><i style="background:#B85A3A;border-color:#fff7ed"></i>Seu de Fotofilm Calella</span></p>
      </section>
      <div class="map-zoom">
        <button type="button" class="map-btn glass" data-map="in" aria-label="Apropar">+</button>
        <button type="button" class="map-btn glass" data-map="out" aria-label="Allunyar">−</button>
      </div>
      <div class="map-attrib"></div>
    `;
    document.body.appendChild(this.mapOverlay);
    this.mapCanvas = q('canvas', this.mapOverlay);
    this.mapCard = q('.map-card', this.mapOverlay);
    q('[data-map="center"]', this.mapOverlay).addEventListener('click', () => this.centerMapOnPlayer());
    q('[data-map="in"]', this.mapOverlay).addEventListener('click', () => this.zoomMap(1.4));
    q('[data-map="out"]', this.mapOverlay).addEventListener('click', () => this.zoomMap(1 / 1.4));
    this.mapOverlay.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach((btn) =>
      btn.addEventListener('click', () => {
        this.layers.apply(btn.dataset.filter as PoiFilter);
        this.onLayersChanged();
      })
    );
    this.mapOverlay.querySelectorAll<HTMLButtonElement>('[data-layer]').forEach((btn) =>
      btn.addEventListener('click', () => {
        this.layers.toggle(btn.dataset.layer as MapLayerId);
        this.onLayersChanged();
      })
    );
    q('[data-map="layers"]', this.mapOverlay).addEventListener('click', () => {
      this.layers.setPanelOpen(!this.isLayersPanelOpen());
      this.syncLayers();
    });
    this.bindMapGestures();

    // Pàgina «Resum» del menú general
    this.menuOverlay = document.createElement('div');
    this.menuOverlay.id = 'ffc-menu';
    this.menuOverlay.className = 'hud-overlay';
    this.menuOverlay.setAttribute('role', 'dialog');
    this.menuOverlay.setAttribute('aria-label', 'Menú del joc');
    document.body.appendChild(this.menuOverlay);

    window.addEventListener('resize', () => {
      this.mmAccum = 1;
      if (this.isMapOpen()) this.drawBigMap();
    });
  }

  // ------------------------------------------------------------------ API

  /** Torna a dibuixar el mapa gran (i la fitxa oberta) quan canvien dades com les parades. */
  refreshMap(): void {
    this.mmAccum = 1;
    if (!this.isMapOpen()) return;
    this.drawBigMap();
    if (this.selectedPoi) this.showCard(this.selectedPoi);
  }

  setStatus(s: HudStatus): void {
    this.status = s;
    this.root.classList.toggle('has-pending-photos', s.pendingPhotos > 0);
    this.root.classList.toggle('has-stop', !!s.atStopName);
    this.locName.textContent = s.placeName;
    this.locSub.textContent = s.placeSub;
    this.scoreBoard.set(s.score);
    setText(this.rollChip, s.rollLabel);
    this.rollChip.hidden = !s.rollLabel;
    this.cameraChip.hidden = !s.cameraLabel;
    if (!this.cameraSwapTimer) this.paintCamera();
    const chips: string[] = [
      `<span class="hud-chip" title="${TIME_LABEL[s.timeOfDay]} · ${WEATHER_LABEL[s.weather]} · ${s.month}"><span class="ic">${s.weather === 'assolellat' ? TIME_ICON[s.timeOfDay] : WEATHER_ICON[s.weather]}</span>${TIME_LABEL[s.timeOfDay]} · ${WEATHER_LABEL[s.weather]}</span>`,
    ];
    if (s.pendingPhotos > 0) {
      chips.push(`<span class="hud-chip hud-chip-pending" title="L’Associació FFC accepta, de moment, 24 fotos cada vegada">${uiIcon('hq')}${s.deliveryLabel}</span>`);
    }
    if (s.groupCount > 0) chips.push(`<span class="hud-chip">${uiIcon('group')}${s.groupCount}</span>`);
    if (s.atStopName) chips.push(`<span class="hud-chip hud-chip-stop">${uiIcon('carrilet')}Parada · ${esc(s.atStopName)}</span>`);
    const html = chips.join('');
    if (html !== this.lastStatsHtml) {
      this.stats.innerHTML = html;
      this.lastStatsHtml = html;
    }
    this.measureStats();
  }

  /** Icona de música: només surt si el jugador n'ha posat. Un toc l'apaga i l'encén. */
  setMusic(state: 'none' | 'on' | 'off'): void {
    const chip = this.musicChip;
    chip.hidden = state === 'none';
    chip.classList.toggle('is-off', state === 'off');
    chip.innerHTML = `${uiIcon(state === 'off' ? 'musicOff' : 'music')}Música<span class="hud-key">O</span>`;
    chip.title = state === 'off' ? 'Encendre la música (O)' : 'Apagar la música (O)';
    chip.setAttribute('aria-label', state === 'off' ? 'Encendre la música' : 'Apagar la música');
    this.measureStats();
  }

  private cameraSwapTimer = 0;

  private paintCamera(): void {
    setText(this.cameraChip.querySelector('.txt') as HTMLElement, this.status?.cameraLabel ?? '');
  }

  /** Pols de la pastilla d'equip. Amb `before`, es veu un moment el que hi havia i després el canvi. */
  pulseCamera(before: string | null = null): void {
    window.clearTimeout(this.cameraSwapTimer);
    if (before) setText(this.cameraChip.querySelector('.txt') as HTMLElement, before);
    this.cameraChip.classList.remove('is-new');
    this.cameraSwapTimer = window.setTimeout(() => {
      this.paintCamera();
      this.cameraChip.classList.add('is-new');
      this.cameraSwapTimer = 0;
      // Es treu en acabar: si no, el pols es repetiria cada cop que el HUD es torna a veure
      window.setTimeout(() => this.cameraChip.classList.remove('is-new'), 900);
    }, before ? 420 : 0);
  }

  /** On s'acaben els indicadors: a sota hi van els avisos (ordinador) o el seguiment de la missió (mòbil). */
  private measureStats(): void {
    const bottom = this.statsPanel.offsetTop + this.statsPanel.offsetHeight;
    if (this.statsPanel.offsetHeight === 0 || bottom === this.statsBottom) return;
    this.statsBottom = bottom;
    document.documentElement.style.setProperty('--hud-stats-bottom', `${bottom}px`);
  }

  private statsBottom = 0;

  setObjective(obj: HudObjective | null): void {
    const changed = obj?.id !== this.objective?.id;
    this.objective = obj;
    this.objectiveEl.classList.toggle('is-on', !!obj);
    this.setObjectiveState(null);
    if (obj && changed) (this.objectiveEl.querySelector('.txt') as HTMLElement).textContent = obj.label;
    if (this.isMapOpen()) this.drawBigMap();
  }

  /** La targeta de la missió ja diu el lloc i la distància: el rètol del GPS no els repeteix. */
  setObjectiveTold(told: boolean): void {
    this.objectiveEl.classList.toggle('is-told', told);
  }

  getObjective(): HudObjective | null {
    return this.objective;
  }

  /**
   * Accions contextuals a la cantonada inferior dreta (estil RDR2), p. ex. «E Inspeccionar vitrina».
   * Substitueixen les pistes per defecte mentre hi són; amb `null` o una llista buida es treuen.
   * Cada acció és també un botó (al mòbil no hi ha tecles).
   */
  setContextActions(actions: HudContextAction[] | null): void {
    const list = actions ?? [];
    const key = list.map((a) => `${a.key}|${a.label}`).join('#');
    if (key === this.contextKey) {
      this.contextHandlers = list;
      return;
    }
    this.contextKey = key;
    this.contextHandlers = list;
    this.root.classList.toggle('has-actions', list.length > 0);
    this.actionsEl.innerHTML = list
      .map(
        (a, i) =>
          `<button type="button" class="hud-hint glass${i === 0 ? ' is-primary' : ''}" data-action="${i}"><span class="hud-key">${esc(a.key)}</span>${esc(a.label)}</button>`
      )
      .join('');
    this.actionsEl.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => this.contextHandlers[Number(btn.dataset.action)]?.onClick());
    });
  }

  private contextHandlers: HudContextAction[] = [];

  /**
   * Avís breu a dalt a la dreta. `strong`: més gran i amb vora de color (pujar/baixar de la bici…).
   * `kind`: el progrés (punts, missió, habilitat) fa cua i no es perd; una pista pot deixar el lloc.
   */
  toast(text: string, opts: { strong?: boolean; kind?: NoticeKind } = {}): void {
    this.notices.notify(text, opts.kind, opts.strong);
  }

  /** Bàner central breu, només per a fites grans (missió completada, emblema…). */
  milestone(m: Milestone): void {
    this.notices.milestone(m);
  }

  isMilestoneVisible(): boolean {
    return this.notices.isBannerVisible();
  }

  /** Defineix la comprovació extra per dir «Hi ets» (vegeu `arrivalTest`). */
  setArrivalTest(fn: ((o: HudObjective, player: { x: number; z: number }) => boolean) | null): void {
    this.arrivalTest = fn;
  }

  isMapOpen(): boolean {
    return this.mapOverlay.classList.contains('is-open');
  }

  isMenuOpen(): boolean {
    return this.menuOverlay.classList.contains('is-open');
  }

  /** Objectiu actual i càmera equipada, tal com surten al HUD (per a les targetes del menú). */
  getSummary(): { objective: string | null; camera: string | null } {
    return { objective: this.objective?.label ?? null, camera: this.status?.cameraLabel ?? null };
  }

  isOverlayOpen(): boolean {
    return this.isMapOpen() || this.isMenuOpen();
  }

  toggleMap(force?: boolean): void {
    const open = force ?? !this.isMapOpen();
    if (open) {
      this.toggleMenu(false);
      document.exitPointerLock?.();
      this.mapOverlay.classList.add('is-open');
      const attrib = this.mapOverlay.querySelector('.map-attrib') as HTMLElement;
      attrib.textContent = this.opts.map.attribution.join(' · ');
      this.centerMapOnPlayer(this.mapView.scale === 0.6 ? 0.75 : undefined);
      this.showCard(this.selectedPoi);
    } else {
      this.mapOverlay.classList.remove('is-open');
    }
  }

  toggleMenu(force?: boolean): void {
    const open = force ?? !this.isMenuOpen();
    if (open) {
      this.mapOverlay.classList.remove('is-open');
      document.exitPointerLock?.();
      this.renderMenu();
      this.menuOverlay.classList.add('is-open');
      (this.menuOverlay.querySelector('.menu-row') as HTMLElement | null)?.focus({ preventScroll: true });
    } else {
      this.menuOverlay.classList.remove('is-open');
    }
  }

  /** Dibuixa el mapa (orientat al nord) dins un canvas qualsevol, p. ex. el del Mòbil. */
  drawMapInto(canvas: HTMLCanvasElement, centerX: number, centerZ: number, scale: number): MapView {
    const { w, h, ctx } = this.prepareCanvas(canvas);
    const view: MapView = { cx: w / 2, cy: h / 2, x: centerX, z: centerZ, scale, rotation: 0 };
    if (ctx) {
      this.renderer.draw(ctx, view, w, h, {
        labels: false,
        poiRadius: 4,
        objective: this.objective,
        route: this.getRoute(),
        player: this.opts.getPlayer(),
        revealedZones: this.opts.getRevealZones?.(),
      });
    }
    return view;
  }

  /** Cridat cada fotograma. */
  update(deltaSec: number): void {
    if (this.isMapOpen()) return;
    const player = this.opts.getPlayer();
    this.updateObjectiveDistance(player);

    this.mmAccum += deltaSec;
    if (this.mmAccum >= 1 / 30) {
      this.mmAccum = 0;
      this.drawMinimap(player);
    }
    this.streetAccum += deltaSec;
    if (this.streetAccum >= 0.6) {
      this.streetAccum = 0;
      this.mmStreet.textContent = this.opts.map.nearestStreet(player.x, player.z) ?? '';
    }
  }

  // ------------------------------------------------------------------ Dibuix

  private prepareCanvas(canvas: HTMLCanvasElement): { w: number; h: number; ctx: CanvasRenderingContext2D | null } {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w, h, ctx };
  }

  private drawMinimap(player: MapPlayer): void {
    const { w, h, ctx } = this.prepareCanvas(this.mmCanvas);
    if (!ctx || w === 0) return;
    const radius = Math.min(w, h) / 2;
    // ~260 m de diàmetre a l'escriptori; una mica més ample al mòbil
    const scale = w / (w < 160 ? 300 : 260);
    const view: MapView = { cx: w / 2, cy: h / 2, x: player.x, z: player.z, scale, rotation: player.bearing };
    this.renderer.draw(ctx, view, w, h, {
      labels: false,
      poiRadius: w < 160 ? 3.5 : 5,
      objective: null,
      route: this.getRoute(),
      ...this.layerOptions(),
      player,
      skipPlayer: true,
    });

    // Destinació: punt groc que batega, dins la pantalla o enganxat a la vora, cap on cau
    if (this.objective) {
      const { sx, sy } = worldToScreen(view, this.objective.x, this.objective.z);
      if (this.objective.radiusM) drawArrivalZone(ctx, sx, sy, this.objective.radiusM * scale);
      drawDestination(ctx, sx, sy, w, h, w < 160 ? 7 : 8.5, (performance.now() % 1400) / 1400);
    }
    // La fletxa del protagonista, per damunt del destí
    this.renderer.drawPlayerOnTop(ctx, view, player);

    // Indicador del nord a la vora del disc
    // Sobre la vora del disc o, a la pantalla del mòbil (rectangle), sobre la vora del rectangle
    const ang = -player.bearing;
    const sx = Math.sin(ang);
    const cy = -Math.cos(ang);
    const k = w === h ? radius - 1 : Math.min((w / 2 - 2) / Math.max(1e-6, Math.abs(sx)), (h / 2 - 2) / Math.max(1e-6, Math.abs(cy)));
    this.mmNorth.style.left = `${w / 2 + sx * k}px`;
    this.mmNorth.style.top = `${h / 2 + cy * k}px`;
    this.mmScale.textContent = `⌀ ${Math.round(w / scale)} m`;
  }

  private setObjectiveState(state: 'far' | 'near' | 'arrived' | 'blocked' | null): void {
    if (this.objectiveState === state) return;
    const states = ['is-far', 'is-near', 'is-arrived', 'is-blocked'];
    for (const className of states) this.objectiveEl.classList.remove(className);
    if (state) this.objectiveEl.classList.add('is-' + state);
    this.objectiveState = state;
    this.objectiveEl.dataset.state = state ?? '';
  }

  private updateObjectiveDistance(player: { x: number; z: number }): void {
    if (!this.objective) return;
    const d = Math.hypot(this.objective.x - player.x, this.objective.z - player.z);
    const distEl = this.objectiveEl.querySelector('.dist') as HTMLElement;
    const hasArrivalRadius = this.objective.radiusM !== undefined;
    const inRadius = hasArrivalRadius && d <= this.objective.radiusM!;
    // Dins del radi però amb un edifici al mig: encara no el veus, busca-li la vista.
    const sees = !inRadius || !this.arrivalTest || this.arrivalTest(this.objective, player);
    const nearThreshold = hasArrivalRadius ? Math.max(70, this.objective.radiusM! * 3) : 70;
    const state = inRadius ? (sees ? 'arrived' : 'blocked') : d <= nearThreshold ? 'near' : 'far';
    const txt = inRadius ? (sees ? 'Hi ets' : 'A prop · busca’l') : formatDistance(d);
    this.setObjectiveState(state);
    if (distEl.textContent !== txt) distEl.textContent = txt;
    this.objectiveEl.setAttribute('aria-label', this.objective.label + ': ' + txt);
  }
  // ------------------------------------------------------------------ Mapa gran

  private centerMapOnPlayer(scale?: number): void {
    const p = this.opts.getPlayer();
    this.mapView.x = p.x;
    this.mapView.z = p.z;
    if (scale) this.mapView.scale = scale;
    this.drawBigMap();
  }

  private mapZoomed = 0;

  private zoomMap(factor: number, sx?: number, sy?: number): void {
    const w = this.mapCanvas.clientWidth;
    const h = this.mapCanvas.clientHeight;
    const px = sx ?? w / 2;
    const py = sy ?? h / 2;
    const before = screenToWorld({ ...this.mapView, cx: w / 2, cy: h / 2 }, px, py);
    this.mapView.scale = Math.max(0.12, Math.min(6, this.mapView.scale * factor));
    const after = screenToWorld({ ...this.mapView, cx: w / 2, cy: h / 2 }, px, py);
    this.mapView.x += before.x - after.x;
    this.mapView.z += before.z - after.z;
    this.drawBigMap();
    this.mapZoomed += Math.abs(Math.log(factor));
    if (this.mapZoomed < MAP_ZOOM_NOTICEABLE) return;
    this.mapZoomed = 0;
    this.opts.onMapZoom?.();
  }

  private getRoute() {
    return this.routeGuide.update(this.opts.map.getRouter(), this.opts.getPlayer(), this.objective);
  }

  /** Quins llocs porten l'anella de la missió en curs. */
  private missionTest(): (p: MapPoi) => boolean {
    const places = this.opts.getMissionPlaces?.();
    return (p) => !!places?.has(p.id);
  }

  private isPoiVisible(p: MapPoi, inMission = this.missionTest()): boolean {
    return p.id === this.objective?.id || this.layers.isPoiVisible(p, inMission(p), !!this.opts.isPhotographed?.(p.id));
  }

  /** El que el jugador ha triat veure, igual al plànol i al minimapa. */
  private layerOptions(): Pick<DrawOptions, 'isPoiVisible' | 'hasMission' | 'isDone' | 'companions' | 'extraPois' | 'revealedZones' | 'hideStreetLabels'> {
    const inMission = this.missionTest();
    return {
      isPoiVisible: (p) => this.isPoiVisible(p, inMission),
      hasMission: this.layers.isOn('mission') ? inMission : undefined,
      isDone: (p) => !!this.opts.isPhotographed?.(p.id),
      companions: this.layers.isOn('companions') ? this.opts.getCompanions?.() : undefined,
      extraPois: this.opts.getEncounters?.(),
      revealedZones: this.layers.isOn('grey') ? this.opts.getRevealZones?.() : undefined,
      hideStreetLabels: !this.layers.isOn('streets'),
    };
  }

  private onLayersChanged(): void {
    if (this.selectedPoi && !this.isPoiVisible(this.selectedPoi)) this.selectPoi(null);
    else this.drawBigMap();
  }

  /** Al mòbil el quadre taparia mig plànol: comença tancat. */
  private isLayersPanelOpen(): boolean {
    return this.layers.isPanelOpen(!window.matchMedia('(max-width: 900px), (max-height: 520px), (pointer: coarse)').matches);
  }

  /** Posa dreceres i opcions al dia. La de missió només té sentit amb una missió en curs. */
  private syncLayers(): void {
    const missionPlaces = this.opts.getMissionPlaces?.();
    const hasMission = !!missionPlaces?.size;
    const preset = this.layers.current();
    this.mapOverlay.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.filter === preset));
      btn.disabled = btn.dataset.filter === 'mission' && !hasMission;
      btn.title = btn.disabled ? 'No tens cap missió en curs' : '';
    });

    const open = this.isLayersPanelOpen();
    this.mapOverlay.classList.toggle('has-layers', open);
    this.mapOverlay.querySelector('[data-map="layers"]')?.setAttribute('aria-expanded', String(open));
    if (!open) return;
    const places = this.opts.map.pois.filter((p) => p.kind === 'location');
    const done = places.filter((p) => this.opts.isPhotographed?.(p.id)).length;
    const counts: Partial<Record<MapLayerId, number>> = {
      mission: places.filter((p) => missionPlaces?.has(p.id)).length,
      pending: places.length - done,
      done,
    };
    // Que les fotos tornen el color es descobreix jugant: no es diu fins a la primera.
    const hasColor = !!this.opts.getRevealZones?.()?.length;
    this.mapOverlay.querySelectorAll<HTMLButtonElement>('[data-layer]').forEach((btn) => {
      const id = btn.dataset.layer as MapLayerId;
      btn.setAttribute('aria-checked', String(this.layers.isOn(id)));
      setText(btn.querySelector('b')!, counts[id] === undefined ? '' : String(counts[id]));
      if (id === 'grey') btn.hidden = !hasColor;
    });
  }

  private drawBigMap(): void {
    this.syncLayers();
    const { w, h, ctx } = this.prepareCanvas(this.mapCanvas);
    if (!ctx || w === 0) return;
    this.mapView.cx = w / 2;
    this.mapView.cy = h / 2;
    const b = this.opts.loader.getPlayableBounds();
    this.mapView.x = Math.max(b.minX, Math.min(b.maxX, this.mapView.x));
    this.mapView.z = Math.max(b.minZ, Math.min(b.maxZ, this.mapView.z));
    this.renderer.draw(ctx, this.mapView, w, h, {
      labels: true,
      poiRadius: 7,
      selectedPoiId: this.selectedPoi?.id ?? null,
      objective: this.objective,
      route: this.getRoute(),
      ...this.layerOptions(),
      player: this.opts.getPlayer(),
    });
    // Punt lliure que s'està mirant i encara no és la destinació
    if (this.selectedPoi?.kind === 'mark' && this.objective?.id !== this.selectedPoi.id) {
      const { sx, sy } = worldToScreen(this.mapView, this.selectedPoi.x, this.selectedPoi.z);
      drawMarkPreview(ctx, sx, sy);
    }
    // Límits de la zona jugable
    const a = worldToScreen(this.mapView, b.minX, b.minZ);
    const c = worldToScreen(this.mapView, b.maxX, b.maxZ);
    ctx.save();
    ctx.setLineDash([8, 6]);
    ctx.strokeStyle = 'rgba(252,211,77,0.45)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(a.sx, a.sy, c.sx - a.sx, c.sy - a.sy);
    ctx.restore();
  }

  private bindMapGestures(): void {
    const canvas = this.mapCanvas;
    const pointers = new Map<number, { x: number; y: number }>();
    let moved = 0;
    let pinchDist = 0;

    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved = 0;
      if (pointers.size === 2) {
        const [p1, p2] = [...pointers.values()];
        pinchDist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
      }
      canvas.classList.add('is-dragging');
    });
    canvas.addEventListener('pointermove', (e) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const cur = { x: e.clientX, y: e.clientY };
      pointers.set(e.pointerId, cur);
      if (pointers.size === 1) {
        const dx = cur.x - prev.x;
        const dy = cur.y - prev.y;
        moved += Math.abs(dx) + Math.abs(dy);
        this.mapView.x -= dx / this.mapView.scale;
        this.mapView.z -= dy / this.mapView.scale;
        this.drawBigMap();
      } else if (pointers.size === 2) {
        const [p1, p2] = [...pointers.values()];
        const d = Math.hypot(p1.x - p2.x, p1.y - p2.y);
        if (pinchDist > 0) {
          const rect = canvas.getBoundingClientRect();
          this.zoomMap(d / pinchDist, (p1.x + p2.x) / 2 - rect.left, (p1.y + p2.y) / 2 - rect.top);
        }
        pinchDist = d;
        moved += 10;
      }
    });
    const end = (e: PointerEvent) => {
      const wasTap = pointers.size === 1 && moved < 6;
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinchDist = 0;
      if (pointers.size === 0) canvas.classList.remove('is-dragging');
      if (wasTap && e.type === 'pointerup') {
        const rect = canvas.getBoundingClientRect();
        this.pickPoi(e.clientX - rect.left, e.clientY - rect.top);
      }
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const rect = canvas.getBoundingClientRect();
        this.zoomMap(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - rect.left, e.clientY - rect.top);
      },
      { passive: false }
    );
  }

  private pickPoi(sx: number, sy: number): void {
    let best: MapPoi | null = null;
    let bestD = 18;
    const pois = this.mark && this.mark.id === this.objective?.id ? [...this.opts.map.pois, this.mark] : [...this.opts.map.pois];
    pois.push(...(this.opts.getEncounters?.() ?? []));
    for (const p of pois) {
      if (!this.isPoiVisible(p)) continue;
      const s = worldToScreen(this.mapView, p.x, p.z);
      const d = Math.hypot(s.sx - sx, s.sy - sy);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    if (!best) {
      // Lloc buit: qualsevol carrer o plaça pot ser la destinació
      const at = screenToWorld(this.mapView, sx, sy);
      best = this.opts.map.freeMark(at.x, at.z);
    }
    this.selectPoi(best);
  }

  private selectPoi(poi: MapPoi | null): void {
    this.selectedPoi = poi;
    this.showCard(poi);
    this.drawBigMap();
  }

  private showCard(poi: MapPoi | null): void {
    if (!poi) {
      this.mapCard.classList.remove('is-on');
      return;
    }
    const player = this.opts.getPlayer();
    const dist = formatDistance(Math.hypot(poi.x - player.x, poi.z - player.z));
    const geo = this.opts.loader.localToLatLon(poi.x, poi.z);
    const osm = this.opts.loader.buildOpenStreetMapUrl(geo.lat, geo.lon);
    const isObjective = this.objective?.id === poi.id;
    const loc = poi.location;
    const travel = poi.stop && this.opts.getCarriletTravel ? this.opts.getCarriletTravel(poi.stop.id) : null;
    const color = poi.kind === 'carrilet' ? '#F59E0B' : poi.kind === 'hq' ? '#B85A3A' : poi.kind === 'mark' ? '#FACC15' : poi.kind === 'encounter' ? MAP_COLORS.encounter : poi.circuit ? CIRCUIT_COLORS[poi.circuit] : '#efe5d1';
    const circuit = poi.kind === 'carrilet' ? 'Carrilet / Bus urbà' : poi.kind === 'hq' ? 'Seu de Fotofilm Calella' : poi.kind === 'mark' ? 'Punt lliure' : poi.kind === 'encounter' ? 'Trobada pel carrer' : poi.circuit ? CIRCUIT_LABELS[poi.circuit] : '';
    this.mapCard.innerHTML = `
      <button type="button" class="map-card-close" data-card="close" aria-label="Tancar la fitxa">✕</button>
      <div class="meta"><span class="dot" style="background:${color}"></span>${esc(circuit)} · <b>${dist}</b></div>
      <h3>${esc(poi.name)}</h3>
      ${loc ? `<div class="meta">${esc(loc.address)}${loc.era ? ` · ${esc(loc.era)}` : ''}</div>` : ''}
      ${loc?.photoTips ? `<p>💡 ${esc(loc.photoTips)}</p>` : ''}
      ${poi.stop ? `<p>${esc(poi.stop.description)}</p>` : ''}
      ${travel ? `<p style="color:${travel.canTravel ? '#6ee7b7' : 'var(--hud-muted)'}">${esc(travel.reason)}</p>` : ''}
      ${loc ? `<p style="color:var(--hud-muted)">Objectius: ${loc.recommendedLenses.join(' · ')} · Millor llum: ${loc.recommendedLight.join(', ')}</p>` : ''}
      <div class="row">
        <button type="button" class="hud-btn ${isObjective ? '' : 'is-primary'}" data-card="wp">${isObjective ? '✕ Treure destinació' : '● Marcar destinació'}</button>
      </div>
      <div class="row">
        <a class="hud-btn" href="${osm}" target="_blank" rel="noopener noreferrer">🗺️ OpenStreetMap ↗</a>
        ${poi.kind === 'carrilet' ? '<button type="button" class="hud-btn" data-card="carrilet">🚌 Carrilet</button>' : ''}
      </div>
      ${travel?.canTravel ? '<div class="row"><button type="button" class="hud-btn is-primary" data-card="travel">🚌 Viatjar aquí</button></div>' : ''}
    `;
    this.mapCard.classList.add('is-on');
    this.mapCard.querySelector('[data-card="close"]')?.addEventListener('click', () => this.selectPoi(null));
    this.mapCard.querySelector('[data-card="wp"]')?.addEventListener('click', () => {
      if (poi.kind === 'mark') this.mark = isObjective ? null : poi;
      this.opts.onSetWaypoint(isObjective ? null : poi);
      this.showCard(poi);
    });
    this.mapCard.querySelector('[data-card="travel"]')?.addEventListener('click', () => {
      if (!poi.stop) return;
      this.toggleMap(false);
      this.opts.onTravelCarrilet?.(poi.stop.id);
    });
    this.mapCard.querySelector('[data-card="carrilet"]')?.addEventListener('click', () => {
      this.toggleMap(false);
      this.opts.onOpenCarrilet();
    });
  }

  // ------------------------------------------------------------------ Menú

  private runMenuItem(id: string): void {
    this.opts.menu.find((m) => m.id === id)?.action();
  }

  /** Pàgina «Resum»: files de nom i valor, com les d'una càmera. */
  private renderMenu(): void {
    const itemById = new Map(this.opts.menu.map((m) => [m.id, m]));
    const list = (title: string, group: HudMenuItem['group']): string =>
      `<section class="menu-list"><h2>${title}</h2>${this.opts.menu
        .filter((m) => m.group === group)
        .map(
          (m) => `<button type="button" class="menu-row" data-menu="${m.id}">
            <span class="menu-row-name"><span class="lbl">${esc(m.label)}</span>${m.note ? `<small>${esc(m.note)}</small>` : ''}</span>
            <span class="menu-row-value">${esc(m.metric?.() ?? '')}</span>${m.key ? `<span class="hud-key">${esc(m.key)}</span>` : '<span></span>'}
          </button>`
        )
        .join('')}</section>`;
    this.menuOverlay.innerHTML = `<div class="menu-page">${list('Ara mateix', 'now')}${list('Opcions', 'game')}</div>`;

    this.menuOverlay.querySelectorAll<HTMLButtonElement>('[data-menu]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = itemById.get(btn.dataset.menu!);
        if (!item) return;
        if (item.confirm && !btn.classList.contains('is-armed')) {
          btn.classList.add('is-armed');
          (btn.querySelector('.lbl') as HTMLElement).textContent = item.confirm;
          return;
        }
        if (item.stay) {
          item.action();
          this.renderMenu();
          this.menuOverlay.querySelector<HTMLElement>(`[data-menu="${item.id}"]`)?.focus({ preventScroll: true });
          return;
        }
        this.toggleMenu(false);
        item.action();
      });
      // Si surts del botó sense confirmar, torna al text normal
      btn.addEventListener('blur', () => {
        if (!btn.classList.contains('is-armed')) return;
        btn.classList.remove('is-armed');
        (btn.querySelector('.lbl') as HTMLElement).textContent = itemById.get(btn.dataset.menu!)?.label ?? '';
      });
    });
  }
}
