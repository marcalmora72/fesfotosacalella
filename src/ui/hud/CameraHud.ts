/**
 * HUD de càmera del Modo Foto: imita la interfície de cada cos de càmera i viu
 * FORA del quadre del visor (franja de dalt i franja de baix), per no tapar la imatge.
 * Principi: el centre és per a la imatge; als marges, només el que es toca sovint.
 *
 *  - A dalt: càmera i objectiu, lectura compacta (1/250 · f/5.6 · ISO 100 · 12 m),
 *    exposímetre EV (subexposada / correcta / sobreexposada), el lloc apuntat i
 *    les dreceres clau (H entregar fotos, Tab opcions, F sortir).
 *  - A baix, sempre a mà: objectius, enfocament (AF/MF amb la distància real
 *    mesurada al centre del visor) i el disparador.
 *  - Calaix d'exposició (obturació, obertura, ISO i fotòmetre): obert per defecte a
 *    l'escriptori, plegat al mòbil per no robar alçada al quadre. ☀ l'obre i el tanca.
 *  - Cada càmera conserva la seva pell:
 *      · Mòbil: zoom en «×», exposició (☀) i la resta en AUTO, botó rodó blanc.
 *      · Compacta: pantalla LCD amb mode S, zoom W–T, obturació i ISO.
 *      · Rèflex: línia d'informació verda tipus visor òptic en mode M i fotòmetre −3…+3.
 *
 * Tots els valors es poden tocar amb clic (◀ ▶) o amb el teclat (R tria dial, − / + ajusta,
 * Z alterna AF/MF).
 */
import type { CameraTierId, LensId } from '../../types';
import {
  CAMERA_CAPS,
  FOCUS_INFINITY_M,
  dialSteps,
  stepValue,
  type CameraStateSnapshot,
  type FocusReadout,
  type LensAvailability,
} from '../../CameraSystem';
import { formatShutterLong } from './Viewfinder';
import type { Viewfinder } from './Viewfinder';

export type DialId = 'shutter' | 'aperture' | 'iso' | 'focus';
const DIAL_ORDER: DialId[] = ['shutter', 'aperture', 'iso', 'focus'];
const LENSES: LensId[] = ['12mm', '18mm', '22mm', '24mm', '45mm', '50mm', '55mm', '85mm', '200mm'];

const CAMERA_NAMES: Record<CameraTierId, { icon: string; name: string }> = {
  mobil_basic: { icon: '📱', name: 'Mòbil bàsic' },
  compacta_bridge: { icon: '📷', name: 'Compacta / Bridge' },
  reflex_mirrorless: { icon: '📸', name: 'Rèflex Full Frame' },
  reflex_4_3: { icon: '📸', name: 'Rèflex Micro 4/3' },
  reflex_medium_format: { icon: '📸', name: 'Rèflex Mig Format' },
};

/** El mòbil parla en «augments» respecte de l'objectiu principal (24 mm = 1×). */
const PHONE_ZOOM: Record<LensId, string> = {
  '12mm': '0,5×',
  '18mm': '0,75×',
  '22mm': '0,9×',
  '24mm': '1×',
  '45mm': '1,8×',
  '50mm': '2×',
  '55mm': '2,3×',
  '85mm': '3,5×',
  '200mm': '8×',
};

const DIAL_NAMES: Record<DialId, string> = {
  shutter: 'Obturació',
  aperture: 'Obertura',
  iso: 'ISO',
  focus: 'Enfocament',
};

const AUTO_REASON: Record<CameraTierId, string> = {
  mobil_basic: 'El mòbil ho decideix sol',
  compacta_bridge: 'La compacta ho ajusta sola (mode S)',
  reflex_mirrorless: '',
  reflex_4_3: '',
  reflex_medium_format: '',
};

export interface CameraHudDeps {
  /** Si l'objectiu va amb la càmera i el material que tens, i si no, per què. */
  getLensAvailability: (lens: LensId) => LensAvailability;
  getPendingPhotos: () => number;
  /** Etiquetes del que hi ha al quadre ara mateix (grup, esdeveniments vius…). */
  getSceneTags: () => string[];
  onSelectLens: (lens: LensId) => void;
  onExposure: (partial: { shutterSpeedSec?: number; aperture?: number; iso?: number; focusDistanceM?: number }) => void;
  /** Alterna AF/MF (només rèflex). */
  onToggleFocusMode: () => void;
  onShutter: () => void;
  onOpenOptions: () => void;
  onDeliver: () => void;
  onExit: () => void;
}

export function formatAperture(f: number): string {
  return `f/${Number.isInteger(f) ? f.toFixed(1) : String(f)}`.replace('f/11.0', 'f/11').replace('f/16.0', 'f/16');
}

export function formatFocus(m: number | null): string {
  if (m === null || m >= FOCUS_INFINITY_M * 0.98) return '∞';
  const v = m < 3 ? Math.round(m * 10) / 10 : m < 20 ? Math.round(m) : Math.round(m / 5) * 5;
  return `${String(v).replace('.', ',')} m`;
}

/** Estat de l'exposímetre: ±0,7 EV es considera correcte (marge d'un RAW raonable). */
export function evState(ev: number): 'under' | 'ok' | 'over' {
  return ev < -0.7 ? 'under' : ev > 0.7 ? 'over' : 'ok';
}
const EV_LABEL = { under: 'Subexposada', ok: 'Correcta', over: 'Sobreexposada' } as const;

const DRAWER_KEY = 'ffc.camhud.v1';

export class CameraHud {
  private readonly top: HTMLDivElement;
  private readonly bottom: HTMLDivElement;
  private selectedDial: DialId = 'shutter';
  private lastState: CameraStateSnapshot | null = null;
  private lastTopHtml = '';
  private lastBottomHtml = '';
  private visible = false;
  /** Calaix d'exposició obert? (escriptori: sí per defecte; mòbil: plegat). */
  private drawerOpen: boolean;

  constructor(
    private readonly deps: CameraHudDeps,
    private readonly viewfinder: Viewfinder,
    private readonly touchMode = false
  ) {
    this.top = document.createElement('div');
    this.top.id = 'ffc-cam-top';
    this.top.className = 'cam-hud-top';
    this.bottom = document.createElement('div');
    this.bottom.id = 'ffc-cam-hud';
    this.bottom.className = 'cam-hud';
    document.body.append(this.top, this.bottom);
    this.drawerOpen = CameraHud.loadDrawer(!touchMode);

    this.top.addEventListener('click', (e) => this.onClick(e));
    this.bottom.addEventListener('click', (e) => this.onClick(e));

    const ro = new ResizeObserver(() => this.reportInsets());
    ro.observe(this.top);
    ro.observe(this.bottom);
    viewfinder.onLayout(() => this.align());
  }

  /** Dial seleccionat (per al teclat). Salta els que la càmera no deixa tocar. */
  cycleDial(): DialId {
    const tier = this.lastState?.activeCamera ?? 'mobil_basic';
    const usable = DIAL_ORDER.filter((d) => dialSteps(tier, d).length > 0);
    const idx = usable.indexOf(this.selectedDial);
    this.selectedDial = usable[(idx + 1) % usable.length] ?? 'shutter';
    if (this.lastState) this.update(this.lastState);
    return this.selectedDial;
  }

  dialLabel(dial: DialId = this.selectedDial): string {
    return DIAL_NAMES[dial];
  }

  /** Mou el dial seleccionat un pas (−1 / +1). Torna false si la càmera no ho permet. */
  nudgeSelected(dir: 1 | -1): boolean {
    if (this.selectedDial !== 'focus') this.setDrawer(true);
    return this.nudge(this.selectedDial, dir);
  }

  isDrawerOpen(): boolean {
    return this.drawerOpen;
  }

  /** Obre o plega el calaix d'exposició (i ho recorda per a la propera vegada). */
  setDrawer(open: boolean): void {
    if (open === this.drawerOpen) return;
    this.drawerOpen = open;
    try {
      localStorage.setItem(DRAWER_KEY, JSON.stringify({ drawer: open, touch: this.touchMode }));
    } catch {
      /* sense LocalStorage */
    }
    if (this.lastState) this.update(this.lastState);
  }

  /**
   * Lectura d'enfocament en viu (8 cops per segon): només toca els textos que canvien,
   * sense refer el HUD (així no es perden clics a mig moviment).
   */
  setFocusReadout(r: FocusReadout): void {
    const s = this.lastState;
    if (!s || !this.visible) return;
    s.exposure.focusDistanceM = r.focusDistanceM;
    s.focusMode = r.focusMode;
    s.measuredFocusM = r.measuredFocusM;
    s.subjectInFocus = r.subjectInFocus;
    const text = formatFocus(r.focusDistanceM);
    for (const el of this.queryAll('[data-live="focus"]')) {
      if (el.textContent !== text) el.textContent = text;
    }
    for (const el of this.queryAll('[data-live="focus-state"]')) {
      el.classList.toggle('is-sharp', r.subjectInFocus);
    }
  }

  update(state: CameraStateSnapshot): void {
    this.lastState = state;
    const show = state.isMounted;
    if (show !== this.visible) {
      this.visible = show;
      this.top.classList.toggle('is-on', show);
      this.bottom.classList.toggle('is-on', show);
      this.reportInsets();
    }
    if (!show) return;
    if (dialSteps(state.activeCamera, this.selectedDial).length === 0) this.selectedDial = 'shutter';

    const topHtml = this.renderTop(state);
    if (topHtml !== this.lastTopHtml) {
      this.top.innerHTML = topHtml;
      this.lastTopHtml = topHtml;
    }
    const skin = state.activeCamera;
    this.bottom.dataset.skin = skin;
    const bottomHtml =
      skin === 'mobil_basic' ? this.renderPhone(state) : skin === 'compacta_bridge' ? this.renderCompact(state) : this.renderReflex(state);
    if (bottomHtml !== this.lastBottomHtml) {
      this.bottom.innerHTML = bottomHtml;
      this.lastBottomHtml = bottomHtml;
    }
  }

  // ---------------------------------------------------------------------------

  /** Elements dels dos trossos del HUD (dalt i baix) que coincideixen amb el selector. */
  private queryAll(sel: string): HTMLElement[] {
    return [...this.top.querySelectorAll<HTMLElement>(sel), ...this.bottom.querySelectorAll<HTMLElement>(sel)];
  }

  private static loadDrawer(fallback: boolean): boolean {
    try {
      const raw = localStorage.getItem(DRAWER_KEY);
      if (!raw) return fallback;
      const v = JSON.parse(raw) as { drawer?: unknown; touch?: unknown };
      // Escriptori i mòbil no comparteixen preferència (pantalles molt diferents).
      return typeof v.drawer === 'boolean' && v.touch === !fallback ? v.drawer : fallback;
    } catch {
      return fallback;
    }
  }

  private reportInsets(): void {
    const top = this.visible ? this.top.offsetHeight + 6 : 0;
    const bottom = this.visible ? this.bottom.offsetHeight + 6 : 0;
    this.viewfinder.setChromeInsets({ top, bottom });
  }

  /** Centra el HUD sota el quadre (i el títol a sobre). */
  private align(): void {
    const r = this.viewfinder.getRect();
    const vw = window.innerWidth || 1;
    const cx = (r.x + r.w / 2) * vw;
    this.top.style.setProperty('--cam-cx', `${cx}px`);
    this.bottom.style.setProperty('--cam-cx', `${cx}px`);
  }

  private nudge(dial: DialId, dir: 1 | -1): boolean {
    const s = this.lastState;
    if (!s) return false;
    const steps = dialSteps(s.activeCamera, dial);
    if (steps.length === 0) return false;
    const e = s.exposure;
    if (dial === 'shutter') {
      // Més «+» = més llum: velocitat més lenta.
      this.deps.onExposure({ shutterSpeedSec: stepValue(steps, e.shutterSpeedSec, dir) });
    } else if (dial === 'aperture') {
      // Més «+» = més llum: número f més petit.
      this.deps.onExposure({ aperture: stepValue(steps, e.aperture, dir === 1 ? -1 : 1) });
    } else if (dial === 'iso') {
      this.deps.onExposure({ iso: stepValue(steps, e.iso, dir) });
    } else {
      this.deps.onExposure({ focusDistanceM: stepValue(steps, e.focusDistanceM, dir) });
    }
    return true;
  }

  private onClick(e: Event): void {
    const el = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
    if (!el || (el as HTMLButtonElement).disabled) return;
    const act = el.dataset.act;
    if (act === 'lens') this.deps.onSelectLens(el.dataset.lens as LensId);
    else if (act === 'step') {
      const dial = el.dataset.dial as DialId;
      this.selectedDial = dial;
      this.nudge(dial, Number(el.dataset.dir) === 1 ? 1 : -1);
    } else if (act === 'select-dial') {
      this.selectedDial = el.dataset.dial as DialId;
      if (this.lastState) this.update(this.lastState);
    } else if (act === 'shutter') this.deps.onShutter();
    else if (act === 'options') this.deps.onOpenOptions();
    else if (act === 'deliver') this.deps.onDeliver();
    else if (act === 'exit') this.deps.onExit();
    else if (act === 'drawer') this.setDrawer(!this.drawerOpen);
    else if (act === 'focus-mode') this.deps.onToggleFocusMode();
  }

  private renderTop(s: CameraStateSnapshot): string {
    const cam = CAMERA_NAMES[s.activeCamera];
    const lens = s.activeLens.replace('mm', ' mm');
    const pending = this.deps.getPendingPhotos();
    const target = s.targetedLocation?.name;
    const tags = this.deps.getSceneTags();
    const key = (k: string) => `<kbd>${k}</kbd>`;
    const e = s.exposure;
    const ev = Math.max(-3, Math.min(3, s.meterEv));
    const st = evState(ev);
    const pos = ((ev + 3) / 6) * 100;
    return `
      <div class="cam-badge"><span class="cam-icon">${cam.icon}</span><b>${cam.name}</b><span class="cam-lens">${lens}${s.borrowedLens ? ' <em>prestat</em>' : ''}</span><span class="cam-mode">${CAMERA_CAPS[s.activeCamera].mode}</span></div>
      <div class="cam-readout" title="Obturació · Obertura · ISO · Enfocament">
        <span>${formatShutterLong(e.shutterSpeedSec)}</span><i>·</i><span>${formatAperture(e.aperture)}</span><i>·</i><span>ISO ${e.iso}</span><i>·</i><span data-live="focus">${formatFocus(e.focusDistanceM)}</span>
      </div>
      <div class="cam-ev is-${st}" title="Exposímetre: ${EV_LABEL[st]} (0 = correcta)">
        <span class="cam-ev-scale"><i></i><i></i><i></i><b style="left:${pos}%"></b></span>
        <span class="cam-ev-v">${ev > 0 ? '+' : ev < 0 ? '−' : '±'}${Math.abs(ev).toFixed(1).replace('.', ',')} EV</span>
      </div>
      ${target || tags.length ? `<div class="cam-target">${target ?? ''}${tags.map((t) => `<span class="cam-tag">${t}</span>`).join('')}</div>` : ''}
      <div class="cam-keys">
        <button type="button" data-act="deliver" title="Anar al taulell a entregar les fotos">${key('H')} <span class="cam-key-l">Entregar</span><span class="cam-key-i" aria-hidden="true">📥</span>${pending ? ` <span class="cam-count">${pending}</span>` : ''}</button>
        <button type="button" data-act="options" title="Opcions del visor (guia, format, contorn)">${key('Tab')} <span class="cam-key-l">Opcions</span><span class="cam-key-i" aria-hidden="true">⚙</span></button>
        <button type="button" data-act="exit" title="Desmuntar la càmera">${key('F')} <span class="cam-key-l">Sortir</span><span class="cam-key-i" aria-hidden="true">✕</span></button>
      </div>`;
  }

  /**
   * Control d'enfocament sempre visible: distància real (telèmetre) i, a la rèflex,
   * AF/MF i ◀ ▶ per moure l'anell. El punt es torna verd quan el centre és nítid.
   */
  private focusControl(s: CameraStateSnapshot): string {
    const manual = dialSteps(s.activeCamera, 'focus').length > 0;
    const value = `<b data-live="focus">${formatFocus(s.exposure.focusDistanceM)}</b>`;
    const dot = `<span class="cam-af-dot${s.subjectInFocus ? ' is-sharp' : ''}" data-live="focus-state" aria-hidden="true"></span>`;
    if (!manual) {
      return `<div class="cam-focus is-auto" title="Enfoca sol el que hi ha al centre del visor">${dot}<span class="cam-k">AF</span>${value}</div>`;
    }
    const sel = this.selectedDial === 'focus' ? ' is-sel' : '';
    return `<div class="cam-focus${sel}" title="Enfocament: AF segueix el centre del visor; MF amb ◀ ▶ (Z alterna)">
      ${dot}<button type="button" class="cam-af-mode" data-act="focus-mode" aria-label="Alternar AF / MF">${s.focusMode}</button>
      <button type="button" data-act="step" data-dial="focus" data-dir="-1" aria-label="Enfocar més a prop">◀</button>${value}<button type="button" data-act="step" data-dial="focus" data-dir="1" aria-label="Enfocar més lluny">▶</button>
    </div>`;
  }

  /** Botó del calaix d'exposició (☀ ▴ / ▾). */
  private drawerButton(): string {
    const open = this.drawerOpen;
    return `<button type="button" class="cam-drawer-btn${open ? ' is-open' : ''}" data-act="drawer" aria-expanded="${open}" title="${open ? 'Plegar' : 'Obrir'} els ajustos d'exposició">☀<span class="cam-drawer-l"> Exposició</span> ${open ? '▾' : '▴'}</button>`;
  }

  /** Calaix (a sobre de la fila principal, perquè s'obri cap amunt) + fila principal. */
  private layoutRows(drawerHtml: string, primaryHtml: string): string {
    return `${this.drawerOpen ? `<div class="cam-row cam-drawer">${drawerHtml}</div>` : ''}<div class="cam-row cam-primary">${primaryHtml}</div>`;
  }

  /** Dial genèric: nom, ◀ valor ▶, o «AUTO» si la càmera no el deixa tocar. */
  private dial(s: CameraStateSnapshot, dial: DialId, value: string, label = DIAL_NAMES[dial]): string {
    const manual = dialSteps(s.activeCamera, dial).length > 0;
    if (!manual) {
      return `<div class="cam-dial is-auto" title="${AUTO_REASON[s.activeCamera]}"><span class="cam-k">${label}</span><b>AUTO</b></div>`;
    }
    const sel = this.selectedDial === dial ? ' is-sel' : '';
    return `<div class="cam-dial${sel}"><span class="cam-k" data-act="select-dial" data-dial="${dial}">${label}</span><div class="cam-v"><button type="button" data-act="step" data-dial="${dial}" data-dir="-1" aria-label="${label} menys">◀</button><b data-act="select-dial" data-dial="${dial}">${value}</b><button type="button" data-act="step" data-dial="${dial}" data-dir="1" aria-label="${label} més">▶</button></div></div>`;
  }

  private lensButtons(s: CameraStateSnapshot, label: (l: LensId) => string): string {
    // Els bloquejats es poden clicar: en fer-ho, diuen què cal per fer-los servir.
    return LENSES.map((l) => {
      const a = this.deps.getLensAvailability(l);
      const on = l === s.activeLens ? ' is-on' : '';
      return `<button type="button" class="cam-lens-btn${on}${a.ok ? '' : ' is-locked'}" data-act="lens" data-lens="${l}" title="${a.ok ? '' : a.reason}">${a.ok ? '' : '🔒'}${label(l)}</button>`;
    }).join('');
  }

  /** Línia d'ajuda: què cal per desbloquejar el següent objectiu amb aquesta càmera. */
  private lensHint(): string {
    const locked = LENSES.map((l) => this.deps.getLensAvailability(l)).find((a) => !a.ok);
    return locked ? `<div class="cam-lens-hint">🔒 ${locked.reason}</div>` : '';
  }

  private shutterButton(): string {
    return this.touchMode ? '' : `<button type="button" class="cam-shutter" data-act="shutter" title="Disparar (clic a la imatge o Enter)" aria-label="Disparar"></button>`;
  }

  private renderPhone(s: CameraStateSnapshot): string {
    const e = s.exposure;
    return this.layoutRows(
      `<div class="cam-dials">
          ${this.dial(s, 'shutter', formatShutterLong(e.shutterSpeedSec), '☀ Exposició')}
          ${this.dial(s, 'aperture', '')}
          ${this.dial(s, 'iso', '')}
        </div>`,
      `<div class="cam-zoom">${this.lensButtons(s, (l) => `${PHONE_ZOOM[l]}<small>${l.replace('mm', '')}</small>`)}</div>${this.lensHint()}
        ${this.focusControl(s)}
        ${this.drawerButton()}
        ${this.shutterButton()}`
    );
  }

  private renderCompact(s: CameraStateSnapshot): string {
    const e = s.exposure;
    return `<div class="cam-lcd">${this.layoutRows(
      `<span class="cam-modedial">S</span>
          <div class="cam-dials">
            ${this.dial(s, 'shutter', formatShutterLong(e.shutterSpeedSec))}
            ${this.dial(s, 'aperture', '')}
            ${this.dial(s, 'iso', String(e.iso))}
          </div><span class="cam-batt" aria-hidden="true"></span>`,
      `<span class="cam-zoombar"><i>W</i>${this.lensButtons(s, (l) => l.replace('mm', ''))}<i>T</i></span>${this.lensHint()}
          ${this.focusControl(s)}
          ${this.drawerButton()}
          ${this.shutterButton()}`
    )}</div>`;
  }

  private renderReflex(s: CameraStateSnapshot): string {
    const e = s.exposure;
    const ev = Math.max(-3, Math.min(3, s.meterEv));
    const pos = ((ev + 3) / 6) * 100;
    const ticks = [-3, -2, -1, 0, 1, 2, 3].map((t) => `<i style="left:${((t + 3) / 6) * 100}%"></i>`).join('');
    return this.layoutRows(
      `<span class="cam-modedial">M</span>
        <div class="cam-dials">
          ${this.dial(s, 'shutter', formatShutterLong(e.shutterSpeedSec))}
          ${this.dial(s, 'aperture', formatAperture(e.aperture))}
          <div class="cam-meter is-${evState(ev)}" title="Fotòmetre: 0 = exposició correcta"><div class="cam-meter-scale">${ticks}<b style="left:${pos}%"></b></div><span>${ev > 0 ? '+' : ev < 0 ? '−' : '±'}${Math.abs(ev).toFixed(1).replace('.', ',')} EV</span></div>
          ${this.dial(s, 'iso', String(e.iso))}
        </div>`,
      `<div class="cam-lenses">${this.lensButtons(s, (l) => l.replace('mm', ' mm'))}</div>${this.lensHint()}
        ${this.focusControl(s)}
        ${this.drawerButton()}
        ${this.shutterButton()}`
    );
  }
}
