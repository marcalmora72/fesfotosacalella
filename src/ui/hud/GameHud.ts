import './hud.css';
import type { CalellaLoader } from '../../CalellaLoader';
import type { SeasonType, TimeOfDay, WeatherType } from '../../types';
import { CIRCUIT_COLORS, CIRCUIT_LABELS, type MapData, type MapPoi } from './MapData';
import {
  MapRenderer,
  drawArrivalZone,
  drawObjectiveDiamond,
  drawObjectiveMarker,
  screenToWorld,
  worldToScreen,
  type MapMarker,
  type MapPlayer,
  type MapRevealZone,
  type MapView,
} from './MapRenderer';

/**
 * HUD de joc modern: ubicació, brúixola amb objectiu, minimapa GPS circular que gira amb el
 * jugador, mapa gran a pantalla completa (M), menú de pausa (Esc) i avisos.
 * Durant el Modo Foto tot s'amaga (vista neta) excepte el recordatori per sortir.
 */

export interface HudMenuItem {
  id: string;
  icon: string;
  label: string;
  desc: string;
  key: string;
  action: () => void;
  isActive?: () => boolean;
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
  season: SeasonType;
  tickets: number;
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
  /** Tanca panells oberts; retorna true si n'hi havia algun. */
  closePanels: () => boolean;
  onPhotoMode: () => void;
  onSetWaypoint: (poi: MapPoi | null) => void;
  onOpenCarrilet: () => void;
  /** Estat d'una parada per a la fitxa del mapa gran (viatge ràpid). */
  getCarriletTravel?: (stopId: string) => { activated: boolean; canTravel: boolean; reason: string };
  /** Zones del món que ja s'han recuperat amb fotografies. */
  getRevealZones?: () => MapRevealZone[];
  /** Viatge ràpid en Carrilet fins a la parada (el mapa es tanca abans). */
  onTravelCarrilet?: (stopId: string) => void;
}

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
const SEASON_LABEL: Record<SeasonType, string> = {
  primavera: 'Primavera',
  estiu: 'Estiu',
  tardor: 'Tardor',
  hivern: 'Hivern',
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

function formatDistance(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(m)} m`;
}

function bearingLabel(deg: number): string {
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  return names[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

export class GameHud {
  readonly root: HTMLDivElement;
  private readonly renderer: MapRenderer;
  private readonly locName: HTMLElement;
  private readonly locSub: HTMLElement;
  private readonly stats: HTMLElement;
  private readonly compassCanvas: HTMLCanvasElement;
  private readonly objectiveEl: HTMLElement;
  private readonly mmCanvas: HTMLCanvasElement;
  private readonly mmNorth: HTMLElement;
  private readonly mmStreet: HTMLElement;
  private readonly mmScale: HTMLElement;
  private readonly toasts: HTMLElement;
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
      <div class="hud-stats"></div>
      <div class="hud-compass">
        <div class="hud-compass-tape glass"><canvas></canvas></div>
      </div>
      <div class="hud-objective" role="status" aria-live="polite" title="Objectiu actual: el rombe ◆ el marca a la brúixola, al minimapa i al mapa">
        <div class="obj-tag"><span class="dia"></span>Objectiu</div>
        <div class="obj-main"><span class="txt"></span><span class="sep"> · </span><span class="dist"></span></div>
        <div class="obj-sub"></div>
      </div>
      <button type="button" class="hud-menu-btn glass" aria-label="Obrir el menú"><span class="bars"><i></i></span><span class="lbl">Menú</span><span class="hud-key">M</span></button>
      <div class="hud-minimap" role="button" aria-label="Obrir el mapa" title="Mapa de Calella">
        <div class="hud-minimap-disc"><canvas></canvas><span class="hud-mm-scale"></span></div>
        <div class="hud-mm-north">N</div>
        <div class="hud-mm-street glass"></div>
      </div>
      <div class="hud-hints glass">
        <button type="button" class="hud-hint is-primary" data-hint="photo">${ICON.photo}<span class="lbl"><span class="hud-key">F</span>Foto</span></button>
        <button type="button" class="hud-hint" data-hint="map">${ICON.map}<span class="lbl">Mapa</span></button>
        <button type="button" class="hud-hint" data-hint="ride">${ICON.bike}<span class="lbl"><span class="hud-key">X</span>Bici</span></button>
        <button type="button" class="hud-hint" data-hint="view">${ICON.eye}<span class="lbl"><span class="hud-key">V</span>Vista</span></button>
        <button type="button" class="hud-hint" data-hint="menu">${ICON.menu}<span class="lbl"><span class="hud-key">M</span>Menú</span></button>
      </div>
      <div class="hud-actions" aria-live="polite"></div>
      <button type="button" class="hud-photo-exit glass"><span class="hud-key">F</span>Sortir del Modo Foto</button>
      <div class="hud-toasts" aria-live="polite"></div>
    `;
    document.body.appendChild(this.root);

    const q = <T extends HTMLElement>(sel: string, root: ParentNode = this.root) => root.querySelector(sel) as T;
    this.locName = q('.hud-loc-name');
    this.locSub = q('.hud-loc-sub');
    this.stats = q('.hud-stats');
    this.compassCanvas = q('.hud-compass-tape canvas');
    this.objectiveEl = q('.hud-objective');
    this.mmCanvas = q('.hud-minimap canvas');
    this.mmNorth = q('.hud-mm-north');
    this.mmStreet = q('.hud-mm-street');
    this.mmScale = q('.hud-mm-scale');
    this.toasts = q('.hud-toasts');
    this.actionsEl = q('.hud-actions');

    q('.hud-menu-btn').addEventListener('click', () => this.toggleMenu());
    q('.hud-minimap').addEventListener('click', () => this.toggleMap(true));
    q('[data-hint="map"]').addEventListener('click', () => this.toggleMap(true));
    q('[data-hint="view"]').addEventListener('click', () => this.runMenuItem('view'));
    q('[data-hint="photo"]').addEventListener('click', () => opts.onPhotoMode());
    q('[data-hint="ride"]').addEventListener('click', () => this.runMenuItem('mobility'));
    q('[data-hint="menu"]').addEventListener('click', () => this.toggleMenu());
    q('.hud-photo-exit').addEventListener('click', () => opts.onPhotoMode());

    // Mapa gran
    this.mapOverlay = document.createElement('div');
    this.mapOverlay.id = 'ffc-map';
    this.mapOverlay.className = 'hud-overlay';
    this.mapOverlay.setAttribute('role', 'dialog');
    this.mapOverlay.setAttribute('aria-label', 'Mapa de Calella');
    this.mapOverlay.innerHTML = `
      <canvas></canvas>
      <div class="map-head">
        <div class="map-title glass"><h2>Mapa de Calella</h2><small>Toca un punt per marcar-lo com a objectiu</small></div>
        <span class="spacer"></span>
        <button type="button" class="map-btn glass" data-map="center">◎ Centra'm</button>
        <button type="button" class="map-btn glass" data-map="close" aria-label="Tancar el mapa">✕ <span class="hud-key">M</span></button>
      </div>
      <aside class="map-card glass"></aside>
      <div class="map-legend glass">
        <span><i class="arrow"></i>Tu</span>
        <span><i class="dia" style="background:#FCD34D"></i>Destí (zona d’arribada)</span>
        <span><i style="background:${CIRCUIT_COLORS.nucli_antic}"></i>${CIRCUIT_LABELS.nucli_antic}</span>
        <span><i style="background:${CIRCUIT_COLORS.modernisme_cultura}"></i>${CIRCUIT_LABELS.modernisme_cultura}</span>
        <span><i style="background:${CIRCUIT_COLORS.litoral_natura}"></i>${CIRCUIT_LABELS.litoral_natura}</span>
        <span><i style="background:${CIRCUIT_COLORS.memoria_democratica}"></i>${CIRCUIT_LABELS.memoria_democratica}</span>
        <span><i class="sq" style="background:#F59E0B"></i>Parada Carrilet</span>
        <span><i style="background:#B85A3A;border-color:#fff7ed"></i>Fotofilm Calella</span>
        <span><i style="background:#7DD3FC"></i>Fotògrafs</span>
        <span><i style="background:#57534E"></i>Zona pendent (gris)</span>
        <span><i style="background:#FB923C"></i>Zona fotografiada (color)</span>
      </div>
      <div class="map-zoom">
        <button type="button" class="map-btn glass" data-map="in" aria-label="Apropar">+</button>
        <button type="button" class="map-btn glass" data-map="out" aria-label="Allunyar">−</button>
      </div>
      <div class="map-attrib"></div>
    `;
    document.body.appendChild(this.mapOverlay);
    this.mapCanvas = q('canvas', this.mapOverlay);
    this.mapCard = q('.map-card', this.mapOverlay);
    q('[data-map="close"]', this.mapOverlay).addEventListener('click', () => this.toggleMap(false));
    q('[data-map="center"]', this.mapOverlay).addEventListener('click', () => this.centerMapOnPlayer());
    q('[data-map="in"]', this.mapOverlay).addEventListener('click', () => this.zoomMap(1.4));
    q('[data-map="out"]', this.mapOverlay).addEventListener('click', () => this.zoomMap(1 / 1.4));
    this.bindMapGestures();

    // Menú de pausa
    this.menuOverlay = document.createElement('div');
    this.menuOverlay.id = 'ffc-menu';
    this.menuOverlay.className = 'hud-overlay';
    this.menuOverlay.setAttribute('role', 'dialog');
    this.menuOverlay.setAttribute('aria-label', 'Menú del joc');
    document.body.appendChild(this.menuOverlay);
    this.menuOverlay.addEventListener('click', (e) => {
      if (e.target === this.menuOverlay || (e.target as HTMLElement).classList.contains('menu-wrap')) this.toggleMenu(false);
    });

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
    this.updateObjectiveSub();
    const ticketState = s.tickets <= 0 ? ' is-warning' : s.tickets < 10 ? ' is-low' : '';
    const chips: string[] = [
      `<span class="hud-chip glass is-accent hud-chip-tickets${ticketState}" title="Tiquets"><span class="ic">🎟️</span>${s.tickets} tiquets</span>`,
      ...(s.cameraLabel ? [`<span class="hud-chip glass hud-chip-camera" title="Càmera i objectiu equipats"><span class="ic">📷</span>${esc(s.cameraLabel)}</span>`] : []),
      `<span class="hud-chip glass" title="${TIME_LABEL[s.timeOfDay]} · ${WEATHER_LABEL[s.weather]} · ${SEASON_LABEL[s.season]}"><span class="ic">${TIME_ICON[s.timeOfDay]}</span>${TIME_LABEL[s.timeOfDay]} · <span class="ic">${WEATHER_ICON[s.weather]}</span>${WEATHER_LABEL[s.weather]}</span>`,
    ];
    if (s.pendingPhotos > 0) {
      chips.push(`<span class="hud-chip glass is-pulse hud-chip-pending" title="Fotos pendents d'entregar"><span class="ic">📷</span>${s.pendingPhotos} per entregar</span>`);
    }
    if (s.groupCount > 0) chips.push(`<span class="hud-chip glass"><span class="ic">👥</span>${s.groupCount}</span>`);
    if (s.atStopName) chips.push(`<span class="hud-chip glass is-accent hud-chip-stop"><span class="ic">🚌</span>Parada · ${esc(s.atStopName)}</span>`);
    const html = chips.join('');
    if (html !== this.lastStatsHtml) {
      this.stats.innerHTML = html;
      this.lastStatsHtml = html;
    }
  }

  /** Línia petita sota l'objectiu: on ets i la franja del dia. */
  private updateObjectiveSub(): void {
    const s = this.status;
    const sub = this.objectiveEl.querySelector('.obj-sub') as HTMLElement;
    const txt = s ? `${s.placeSub === 'Calella · Maresme' ? s.placeName : s.placeSub} · ${TIME_LABEL[s.timeOfDay]}` : '';
    if (sub.textContent !== txt) sub.textContent = txt;
  }

  setObjective(obj: HudObjective | null): void {
    const changed = obj?.id !== this.objective?.id;
    this.objective = obj;
    this.objectiveEl.classList.toggle('is-on', !!obj);
    this.root.classList.toggle('has-objective', !!obj);
    this.setObjectiveState(null);
    if (obj && changed) (this.objectiveEl.querySelector('.txt') as HTMLElement).textContent = obj.label;
    if (this.isMapOpen()) this.drawBigMap();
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

  /** Avís breu a dalt. `strong`: més gran i amb vora de color (pujar/baixar de la bici…). */
  toast(text: string, opts: { strong?: boolean } = {}): void {
    const el = document.createElement('div');
    el.className = `hud-toast glass${opts.strong ? ' is-strong' : ''}`;
    el.textContent = text;
    this.toasts.appendChild(el);
    while (this.toasts.children.length > 3) this.toasts.firstElementChild?.remove();
    window.setTimeout(() => el.remove(), 4300);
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
      (this.menuOverlay.querySelector('.menu-return, .menu-bento-card') as HTMLElement | null)?.focus({ preventScroll: true });
    } else {
      this.menuOverlay.classList.remove('is-open');
    }
  }

  /** Esc: tanca el mapa, el menú o els panells; si no hi ha res obert, obre el menú. */
  handleEscape(): void {
    if (this.isMapOpen()) return this.toggleMap(false);
    if (this.isMenuOpen()) return this.toggleMenu(false);
    if (this.opts.closePanels()) return;
    this.toggleMenu(true);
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
    this.drawCompass(player);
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
      player,
      skipPlayer: true,
      companions: this.opts.getCompanions?.(),
      revealedZones: this.opts.getRevealZones?.(),
    });

    // Objectiu: zona d'arribada i ◆ gran que batega, dins el disc o enganxat a la vora
    if (this.objective) {
      const { sx, sy } = worldToScreen(view, this.objective.x, this.objective.z);
      const dx = sx - w / 2;
      const dy = sy - h / 2;
      const d = Math.hypot(dx, dy);
      if (this.objective.radiusM) drawArrivalZone(ctx, sx, sy, this.objective.radiusM * scale);
      const size = w < 160 ? 8 : 10;
      const max = radius - size - 4;
      const k = d > max ? max / d : 1;
      const pulse = (performance.now() % 1400) / 1400;
      drawObjectiveMarker(ctx, w / 2 + dx * k, h / 2 + dy * k, size, pulse);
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

  private drawCompass(player: MapPlayer): void {
    const { w, h, ctx } = this.prepareCanvas(this.compassCanvas);
    if (!ctx || w === 0) return;
    ctx.clearRect(0, 0, w, h);
    const fov = 150; // graus visibles a la cinta
    const pxPerDeg = w / fov;
    const headingDeg = (player.bearing * 180) / Math.PI;
    const toX = (deg: number) => {
      let d = deg - headingDeg;
      d = ((((d + 180) % 360) + 360) % 360) - 180;
      return w / 2 + d * pxPerDeg;
    };

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const small = h < 30;
    for (let deg = 0; deg < 360; deg += 15) {
      const x = toX(deg);
      if (x < -20 || x > w + 20) continue;
      const fade = 1 - Math.min(1, Math.abs(x - w / 2) / (w / 2)) ** 2;
      if (deg % 45 === 0) {
        const label = bearingLabel(deg);
        const cardinal = deg % 90 === 0;
        ctx.font = `${cardinal ? 800 : 600} ${small ? (cardinal ? 12 : 10) : cardinal ? 14 : 11}px system-ui, -apple-system, "Segoe UI", sans-serif`;
        ctx.fillStyle = deg === 0 ? `rgba(251,146,60,${fade})` : `rgba(253,246,227,${fade * (cardinal ? 1 : 0.75)})`;
        ctx.fillText(label, x, h / 2 + 1);
      } else {
        ctx.strokeStyle = `rgba(253,246,227,${fade * 0.45})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, h / 2 - 3);
        ctx.lineTo(x, h / 2 + 3);
        ctx.stroke();
      }
    }

    // Punts d'interès propers (< 400 m) com a petites marques
    for (const p of this.opts.map.pois) {
      if (p.kind === 'carrilet') continue;
      const dist = Math.hypot(p.x - player.x, p.z - player.z);
      if (dist > 400 || dist < 4) continue;
      const deg = (Math.atan2(p.x - player.x, -(p.z - player.z)) * 180) / Math.PI;
      const x = toX(deg);
      if (x < 6 || x > w - 6) continue;
      ctx.fillStyle = p.kind === 'hq' ? '#fb923c' : p.circuit ? CIRCUIT_COLORS[p.circuit] : '#efe5d1';
      ctx.beginPath();
      ctx.arc(x, h - 5, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }

    if (this.objective) {
      const deg = (Math.atan2(this.objective.x - player.x, -(this.objective.z - player.z)) * 180) / Math.PI;
      let x = toX(deg);
      const off = x < 8 || x > w - 8;
      x = Math.max(9, Math.min(w - 9, x));
      ctx.save();
      ctx.globalAlpha = off ? 0.85 : 1;
      drawObjectiveDiamond(ctx, x, 7, 5.5);
      if (off) {
        // Fora de la brúixola: fletxa cap a on has de girar per trobar l'objectiu
        const dir = x < w / 2 ? -1 : 1;
        ctx.fillStyle = '#fde68a';
        ctx.beginPath();
        ctx.moveTo(x + dir * 9, h / 2 + 2);
        ctx.lineTo(x + dir * 3, h / 2 - 2);
        ctx.lineTo(x + dir * 3, h / 2 + 6);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Marca central
    ctx.fillStyle = '#fb923c';
    ctx.beginPath();
    ctx.moveTo(w / 2 - 5, 0);
    ctx.lineTo(w / 2 + 5, 0);
    ctx.lineTo(w / 2, 6);
    ctx.closePath();
    ctx.fill();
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
  }

  private drawBigMap(): void {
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
      player: this.opts.getPlayer(),
      companions: this.opts.getCompanions?.(),
      revealedZones: this.opts.getRevealZones?.(),
    });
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
    for (const p of this.opts.map.pois) {
      const s = worldToScreen(this.mapView, p.x, p.z);
      const d = Math.hypot(s.sx - sx, s.sy - sy);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    this.selectedPoi = best;
    this.showCard(best);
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
    const color = poi.kind === 'carrilet' ? '#F59E0B' : poi.kind === 'hq' ? '#B85A3A' : poi.circuit ? CIRCUIT_COLORS[poi.circuit] : '#efe5d1';
    const circuit = poi.kind === 'carrilet' ? 'Carrilet / Bus urbà' : poi.kind === 'hq' ? 'Seu de Fotofilm Calella' : poi.circuit ? CIRCUIT_LABELS[poi.circuit] : '';
    this.mapCard.innerHTML = `
      <div class="meta"><span class="dot" style="background:${color}"></span>${esc(circuit)} · <b>${dist}</b></div>
      <h3>${esc(poi.name)}</h3>
      ${loc ? `<div class="meta">${esc(loc.address)}${loc.era ? ` · ${esc(loc.era)}` : ''}</div>` : ''}
      ${loc?.photoTips ? `<p>💡 ${esc(loc.photoTips)}</p>` : ''}
      ${poi.stop ? `<p>${esc(poi.stop.description)}</p>` : ''}
      ${travel ? `<p style="color:${travel.canTravel ? '#6ee7b7' : 'var(--hud-muted)'}">${travel.canTravel ? '🚌 Parada activada: hi pots anar a l’instant.' : esc(travel.reason)}</p>` : ''}
      ${loc ? `<p style="color:var(--hud-muted)">Objectius: ${loc.recommendedLenses.join(' · ')} · Millor llum: ${loc.recommendedLight.join(', ')}</p>` : ''}
      <div class="row">
        <button type="button" class="hud-btn ${isObjective ? '' : 'is-primary'}" data-card="wp">${isObjective ? '✕ Treure objectiu' : '◆ Marcar objectiu'}</button>
      </div>
      <div class="row">
        <a class="hud-btn" href="${osm}" target="_blank" rel="noopener noreferrer">🗺️ OpenStreetMap ↗</a>
        ${poi.kind === 'carrilet' ? '<button type="button" class="hud-btn" data-card="carrilet">🚌 Carrilet</button>' : ''}
      </div>
      ${travel?.canTravel ? '<div class="row"><button type="button" class="hud-btn is-primary" data-card="travel">🚌 Viatjar aquí</button></div>' : ''}
    `;
    this.mapCard.classList.add('is-on');
    this.mapCard.querySelector('[data-card="wp"]')?.addEventListener('click', () => {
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

  private renderMenu(): void {
    const s = this.status;
    const itemById = new Map(this.opts.menu.map((m) => [m.id, m]));
    const statsHtml = s
      ? '<div class="menu-status menu-status-bento">' +
        '<span class="menu-status-item is-accent">🎟️ <b>' + s.tickets + '</b> tiquets</span>' +
        '<span class="menu-status-item">' + TIME_ICON[s.timeOfDay] + ' ' + TIME_LABEL[s.timeOfDay] + '</span>' +
        '<span class="menu-status-item">' + WEATHER_ICON[s.weather] + ' ' + WEATHER_LABEL[s.weather] + '</span>' +
        (s.pendingPhotos > 0
          ? '<span class="menu-status-item is-alert">📷 ' + s.pendingPhotos + ' per entregar</span>'
          : '') +
        '</div>'
      : '';

    const skills = [
      { icon: '◉', label: 'Ull de Fotògraf', desc: 'Detecció de patrimoni i detalls arquitectònics', level: 4, value: '+20 m d’abast' },
      { icon: '◍', label: 'Pols Ferm', desc: 'Redueix el balanceig en zoom i la trepidació', level: 3, value: 'Estabilització +35%' },
      { icon: '♧', label: 'Ciclista Urbà', desc: 'Major agilitat i velocitat per carrers estrets', level: 4, value: 'Velocitat +25%' },
      { icon: '☀', label: 'Hora Daurada', desc: 'Control d’exposició i filtres al visor', level: 2, value: '+1,5 EV / filtres' },
      { icon: '▣', label: 'Arxiver de Calella', desc: 'Multiplica els tiquets per fotos de col·lecció', level: 3, value: '+15% tiquets' },
    ];
    const skillHtml = skills
      .map((skill) => {
        const bars = Array.from({ length: 5 }, (_, i) =>
          '<span class="menu-skill-segment' + (i < skill.level ? ' is-filled' : '') + '"></span>'
        ).join('');
        return (
          '<article class="menu-skill-card">' +
          '<div class="menu-skill-icon" aria-hidden="true">' + skill.icon + '</div>' +
          '<div class="menu-skill-copy">' +
          '<div class="menu-skill-title-row"><strong>' + skill.label + '</strong><span>NIVELL ' + skill.level + '/5</span></div>' +
          '<div class="menu-skill-desc">' + skill.desc + '</div>' +
          '<div class="menu-skill-bar" aria-label="Nivell ' + skill.level + ' de 5">' + bars + '</div>' +
          '<div class="menu-skill-value">' + skill.value + '</div>' +
          '</div></article>'
        );
      })
      .join('');

    const renderQuick = (id: string, title: string, metric: string): string => {
      const m = itemById.get(id);
      if (!m) return '';
      return (
        '<button type="button" class="menu-bento-card" data-menu="' + m.id + '">' +
        '<span class="menu-bento-card-head"><span class="menu-bento-icon">' + m.icon + '</span>' +
        (m.key ? '<span class="menu-bento-key">' + esc(m.key) + '</span>' : '') + '</span>' +
        '<strong>' + title + '</strong><span>' + esc(m.desc) + '</span>' +
        '<em>' + metric + '</em></button>'
      );
    };

    const renderUtility = (id: string): string => {
      const m = itemById.get(id);
      if (!m) return '';
      return (
        '<button type="button" class="menu-utility-btn" data-menu="' + m.id + '">' +
        '<span class="menu-utility-icon">' + m.icon + '</span>' +
        '<span>' + esc(m.label) + '</span>' +
        (m.key ? '<small>' + esc(m.key) + '</small>' : '') +
        '</button>'
      );
    };

    const renderMore = (id: string): string => {
      const m = itemById.get(id);
      if (!m) return '';
      return '<button type="button" class="menu-more-btn" data-menu="' + m.id + '">' + m.icon + ' ' + esc(m.label) + '</button>';
    };

    this.menuOverlay.innerHTML = [
      '<div class="menu-wrap menu-wrap-bento">',
      '<div class="menu-shell menu-shell-bento">',
      '<header class="menu-header-bento">',
      '<div class="menu-brand-lockup"><span class="menu-brand-camera">📷</span><div>',
      '<div class="menu-brand-title">FOTO-FILM CALELLA 3D</div>',
      '<div class="menu-brand-sub">MENÚ DE PAUSA · HABILITATS DEL PERSONATGE (K)</div>',
      '</div></div>',
      '<button type="button" class="menu-return" data-menu="resume">[M] TORNAR AL JOC</button>',
      '</header>',
      statsHtml,
      '<main class="menu-bento">',
      '<section class="menu-character-panel glass">',
      '<div class="menu-panel-title"><div><h2>PERSONATGE (K) · HABILITATS</h2><p>Millora les capacitats del fotògraf/a mentre explores Calella.</p></div><span class="menu-panel-kicker">PROGRÉS</span></div>',
      '<div class="menu-avatar-summary"><div class="menu-avatar-mark">🧑‍🎨</div><div><strong>AVATAR</strong><span>NIVELL 12 · EXPLORADOR/A DE CALELLA</span></div></div>',
      '<div class="menu-skill-list">' + skillHtml + '</div>',
      '</section>',
      '<aside class="menu-bento-side">',
      renderQuick('map', 'MAPA', this.objective ? 'OBJECTIU ACTIU' : 'EXPLORACIÓ LLIURE'),
      renderQuick('photo', 'MODO FOTO', s && s.pendingPhotos > 0 ? s.pendingPhotos + ' FOTOS PER ENTREGAR' : 'VISOR PREPARAT'),
      renderQuick('notebook', 'QUADERN', 'TASQUES I ENQUADRAMENT'),
      '</aside>',
      '</main>',
      '<nav class="menu-utility-bar" aria-label="Eines ràpides">',
      renderUtility('events'),
      renderUtility('mobility'),
      renderUtility('carrilet'),
      renderUtility('hq'),
      renderUtility('phone'),
      '</nav>',
      '<div class="menu-more-row"><span>ALTRES EINES</span>' +
      renderMore('guide') + renderMore('group') + renderMore('streets') + renderMore('sound') + renderMore('restart') +
      '</div>',
      '<footer class="menu-footer-bento"><span><span class="hud-key">K</span> habilitats</span><span><span class="hud-key">P</span> personatge</span><span><span class="hud-key">WASD</span> mou-te</span><span><span class="hud-key">Esc</span> torna al joc</span></footer>',
      '</div></div>',
    ].join('');

    this.menuOverlay.querySelectorAll<HTMLButtonElement>('[data-menu]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.toggleMenu(false);
        this.runMenuItem(btn.dataset.menu!);
      });
    });
  }
}
