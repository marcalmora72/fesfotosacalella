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
 * Un sol mode actiu (objectiu, obturació, obertura, ISO o enfocament), ressaltat en taronja:
 * el botó dret del ratolí (o Tab, o R) passa al següent, B, O, I i E van directes a un dial i la rodeta (o − / +) en canvia el valor.
 * En obrir el visor, el mode actiu sempre és l'objectiu, i la roda fa zoom. També es pot
 * tocar tot amb clic (◀ ▶); Z alterna AF/MF.
 */
import { uiIcon } from '../icons';
import type { CameraTierId, LensId, SelfiePoseId } from '../../types';
import { SELFIE_POSES } from '../../selfie/SelfieMode';
import {
  CAMERA_CAPS,
  FOCUS_INFINITY_M,
  dialSteps,
  stepValue,
  type CameraStateSnapshot,
  type FocusReadout,
  type LensAvailability,
} from '../../CameraSystem';
import {
  GOLDEN_DIAL_NAMES,
  formatGolden,
  goldenDials,
  stepGolden,
  type GoldenDial,
  type GoldenSetting,
} from '../../skills/GoldenHour';
import { formatShutterLong } from './Viewfinder';
import type { ModeCard, Viewfinder } from './Viewfinder';

export type DialId = 'shutter' | 'aperture' | 'iso' | 'focus';
/** El que pot canviar la rodeta: l'objectiu (zoom), els quatre dials i els d'Hora Daurada. */
export type ModeId = 'lens' | DialId | GoldenDial;
const MODE_ORDER: ModeId[] = ['lens', 'shutter', 'aperture', 'iso', 'focus', 'ev', 'filter', 'intensity'];
const isGolden = (m: ModeId): m is GoldenDial => m in GOLDEN_DIAL_NAMES;
export const LENSES: LensId[] = ['12mm', '18mm', '22mm', '24mm', '45mm', '50mm', '55mm', '85mm', '200mm'];

const CAMERA_NAMES: Record<CameraTierId, string> = {
  mobil_basic: 'Mòbil bàsic',
  compacta_bridge: 'Compacta / Bridge',
  reflex_mirrorless: 'Rèflex Full Frame',
  reflex_4_3: 'Rèflex Micro 4/3',
  reflex_medium_format: 'Rèflex Mig Format',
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

const DIAL_NAMES: Record<ModeId, string> = {
  lens: 'Objectiu',
  shutter: 'Obturació',
  aperture: 'Obertura',
  iso: 'ISO',
  focus: 'Enfocament',
  ...GOLDEN_DIAL_NAMES,
};

/** Drecera de cada dial dins el visor (lletra del nom; la O i la B també separen Obertura d'oBturació). */
export const DIAL_KEYS: Record<DialId, string> = { shutter: 'B', aperture: 'O', iso: 'I', focus: 'E' };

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
  /** Dial de llum o filtre d'Hora Daurada. */
  onGolden: (setting: GoldenSetting) => void;
  /** Alterna AF/MF (només rèflex). */
  onToggleFocusMode: () => void;
  onShutter: () => void;
  onOpenOptions: () => void;
  /** Gira la càmera entre horitzontal i vertical. */
  onRotate: () => void;
  onDeliver: () => void;
  onExit: () => void;
  /** Gira el mòbil per sortir a la foto, tria posa i canvia de costat. */
  onToggleSelfie: () => void;
  onSelfiePose: (pose: SelfiePoseId) => void;
  onSelfieSide: () => void;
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
  private selectedMode: ModeId = 'lens';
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

  /** Passa al mode següent (botó dret o R). Salta els que la càmera ajusta sola. */
  cycleMode(): ModeId {
    const usable = MODE_ORDER.filter((m) => this.isUsable(m));
    this.selectedMode = usable[(usable.indexOf(this.selectedMode) + 1) % usable.length] ?? 'lens';
    if (this.lastState) this.update(this.lastState);
    return this.selectedMode;
  }

  /** Va directe a un mode. Si la càmera l'ajusta sola, no canvia res i en torna el motiu. */
  selectMode(mode: DialId): string | null {
    if (!this.isUsable(mode)) {
      const tier = this.lastState?.activeCamera ?? 'mobil_basic';
      return mode === 'focus' ? 'Aquesta càmera enfoca sola (AF)' : `${this.modeName(mode)} en AUTO. ${AUTO_REASON[tier]}`;
    }
    this.selectedMode = mode;
    if (this.lastState) this.update(this.lastState);
    return null;
  }

  /** Mou el valor del mode actiu un pas (rodeta o − / +). */
  nudgeSelected(dir: 1 | -1): void {
    if (this.selectedMode === 'lens') this.stepLens(dir);
    else this.nudge(this.selectedMode, dir);
  }

  /** Rètol del mode actiu per ensenyar-lo dins el quadre: valor, veïns i la resta de modes. */
  modeCard(): ModeCard | null {
    const s = this.lastState;
    if (!s) return null;
    const mode = this.selectedMode;
    const [prev, value, next] = this.valueWithNeighbours(s, mode);
    return {
      name: this.modeName(mode),
      prev,
      value: mode === 'focus' ? `${s.focusMode} ${value}` : value,
      next,
      // Els dials d'Hora Daurada no hi surten fins que se'n té el nivell
      modes: MODE_ORDER.filter((m) => !isGolden(m) || this.isUsable(m)).map((m) => ({ name: this.modeName(m), active: m === mode, auto: !this.isUsable(m) })),
    };
  }

  private modeName(mode: ModeId): string {
    const tier = this.lastState?.activeCamera;
    // Al mòbil i a la compacta l'objectiu és un zoom; al mòbil, l'obturació es diu «Exposició».
    if (mode === 'lens' && (tier === 'mobil_basic' || tier === 'compacta_bridge')) return 'Zoom';
    if (mode === 'shutter' && tier === 'mobil_basic') return 'Exposició';
    return DIAL_NAMES[mode];
  }

  private isUsable(mode: ModeId): boolean {
    if (isGolden(mode)) return !!this.lastState && goldenDials(this.lastState.golden.level, this.lastState.golden).includes(mode);
    return mode === 'lens' || dialSteps(this.lastState?.activeCamera ?? 'mobil_basic', mode).length > 0;
  }

  private usableLenses(): LensId[] {
    return LENSES.filter((l) => this.deps.getLensAvailability(l).ok);
  }

  private stepLens(dir: 1 | -1): void {
    const s = this.lastState;
    if (!s) return;
    const lenses = this.usableLenses();
    const next = lenses[Math.max(0, Math.min(lenses.length - 1, lenses.indexOf(s.activeLens) + dir))];
    if (next && next !== s.activeLens) this.deps.onSelectLens(next);
  }

  /** [valor anterior, valor actual, valor següent]; buit si ja és al límit. */
  private valueWithNeighbours(s: CameraStateSnapshot, mode: ModeId): [string, string, string] {
    if (mode === 'lens') {
      const mm = (l?: LensId) => l?.replace('mm', ' mm') ?? '';
      const lenses = this.usableLenses();
      const i = lenses.indexOf(s.activeLens);
      return [mm(lenses[i - 1]), mm(s.activeLens), mm(lenses[i + 1])];
    }
    if (isGolden(mode)) {
      const text = formatGolden(s.golden, mode);
      const at = (dir: 1 | -1) => formatGolden(stepGolden(s.golden, s.golden.level, mode, dir), mode);
      return [at(-1) === text ? '' : at(-1), text, at(1) === text ? '' : at(1)];
    }
    const e = s.exposure;
    const [current, format] = {
      shutter: [e.shutterSpeedSec, formatShutterLong] as const,
      aperture: [e.aperture, formatAperture] as const,
      iso: [e.iso, String] as const,
      focus: [e.focusDistanceM, formatFocus] as const,
    }[mode];
    const text = format(current);
    const neighbour = (dir: 1 | -1) => {
      const t = format(this.steppedValue(s, mode, dir));
      return t === text ? '' : t;
    };
    return [neighbour(-1), text, neighbour(1)];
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
      if (show) this.selectedMode = 'lens'; // la roda sempre comença fent zoom
      this.top.classList.toggle('is-on', show);
      this.bottom.classList.toggle('is-on', show);
      this.reportInsets();
    }
    if (!show) return;
    if (!this.isUsable(this.selectedMode)) this.selectedMode = 'lens';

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

  /** Valor d'un dial un pas amunt o avall. «+» és més llum (o enfocar més lluny). */
  private steppedValue(s: CameraStateSnapshot, dial: DialId, dir: 1 | -1): number {
    const steps = dialSteps(s.activeCamera, dial);
    const e = s.exposure;
    // Més llum és una velocitat més lenta, un número f més petit o un ISO més alt.
    if (dial === 'shutter') return stepValue(steps, e.shutterSpeedSec, dir);
    if (dial === 'aperture') return stepValue(steps, e.aperture, dir === 1 ? -1 : 1);
    if (dial === 'iso') return stepValue(steps, e.iso, dir);
    return stepValue(steps, e.focusDistanceM, dir);
  }

  private nudge(dial: DialId | GoldenDial, dir: 1 | -1): void {
    const s = this.lastState;
    if (!s || !this.isUsable(dial)) return;
    if (isGolden(dial)) {
      this.deps.onGolden(stepGolden(s.golden, s.golden.level, dial, dir));
      return;
    }
    const value = this.steppedValue(s, dial, dir);
    if (dial === 'shutter') this.deps.onExposure({ shutterSpeedSec: value });
    else if (dial === 'aperture') this.deps.onExposure({ aperture: value });
    else if (dial === 'iso') this.deps.onExposure({ iso: value });
    else this.deps.onExposure({ focusDistanceM: value });
  }

  private onClick(e: Event): void {
    const el = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
    if (!el || (el as HTMLButtonElement).disabled) return;
    const act = el.dataset.act;
    if (act === 'lens') {
      this.selectedMode = 'lens';
      this.deps.onSelectLens(el.dataset.lens as LensId);
      if (this.lastState) this.update(this.lastState);
    }
    else if (act === 'step') {
      const dial = el.dataset.dial as DialId | GoldenDial;
      this.selectedMode = dial;
      this.nudge(dial, Number(el.dataset.dir) === 1 ? 1 : -1);
    } else if (act === 'select-dial') {
      this.selectedMode = el.dataset.dial as DialId | GoldenDial;
      if (this.lastState) this.update(this.lastState);
    } else if (act === 'shutter') this.deps.onShutter();
    else if (act === 'rotate') this.deps.onRotate();
    else if (act === 'options') this.deps.onOpenOptions();
    else if (act === 'deliver') this.deps.onDeliver();
    else if (act === 'exit') this.deps.onExit();
    else if (act === 'selfie') this.deps.onToggleSelfie();
    else if (act === 'selfie-pose') this.deps.onSelfiePose(el.dataset.pose as SelfiePoseId);
    else if (act === 'selfie-side') this.deps.onSelfieSide();
    else if (act === 'drawer') this.setDrawer(!this.drawerOpen);
    else if (act === 'focus-mode') this.deps.onToggleFocusMode();
  }

  private renderTop(s: CameraStateSnapshot): string {
    const cam = CAMERA_NAMES[s.activeCamera];
    const lens = s.activeLens.replace('mm', ' mm');
    const pending = this.deps.getPendingPhotos();
    const tags = this.deps.getSceneTags();
    // El mode actiu es veu ressaltat a la lectura; el que la càmera ajusta sola, apagat.
    const modeCls = (m: ModeId) => (m === this.selectedMode ? 'is-mode' : this.isUsable(m) ? '' : 'is-auto');
    const key = (k: string) => `<kbd>${k}</kbd>`;
    const e = s.exposure;
    const ev = Math.max(-3, Math.min(3, s.meterEv));
    const st = evState(ev);
    // La rèflex ja té tots els valors i el fotòmetre al calaix d'exposició
    const dialsBelow = s.activeCamera !== 'mobil_basic' && s.activeCamera !== 'compacta_bridge' && this.drawerOpen && !this.touchMode;
    const pos = ((ev + 3) / 6) * 100;
    return `
      <div class="cam-badge"><span class="cam-icon">${uiIcon(s.activeCamera === 'mobil_basic' ? 'phone' : 'photo')}</span><b>${cam}</b><span class="cam-lens ${modeCls('lens')}">${lens}${s.borrowedLens ? ' <em>prestat</em>' : ''}</span><span class="cam-mode">${CAMERA_CAPS[s.activeCamera].mode}</span></div>
      ${dialsBelow ? '' : `<div class="cam-readout" title="Obturació · Obertura · ISO">
        <span class="${modeCls('shutter')}">${formatShutterLong(e.shutterSpeedSec)}</span><i>·</i><span class="${modeCls('aperture')}">${formatAperture(e.aperture)}</span><i>·</i><span class="${modeCls('iso')}">ISO ${e.iso}</span>
      </div>`}
      ${dialsBelow ? '' : `<div class="cam-ev is-${st}" title="Exposímetre: ${EV_LABEL[st]} (0 = correcta)">
        <span class="cam-ev-scale"><i></i><i></i><i></i><b style="left:${pos}%"></b></span>
        <span class="cam-ev-v">${ev > 0 ? '+' : ev < 0 ? '−' : '±'}${Math.abs(ev).toFixed(1).replace('.', ',')} EV</span>
      </div>`}
      ${tags.length ? `<div class="cam-tags">${tags.map((t) => `<span class="cam-tag">${t}</span>`).join('')}</div>` : ''}
      <div class="cam-keys">
        <button type="button" data-act="selfie" class="${s.selfie ? 'is-on' : ''}" title="${s.selfie ? 'Tornar a la càmera del darrere' : 'Girar el mòbil per sortir a la foto'}">${key('J')} <span class="cam-key-l">Selfie</span><span class="cam-key-i" aria-hidden="true">${uiIcon('selfie')}</span></button>
        ${this.touchMode ? '' : `<button type="button" data-act="rotate" title="Girar la càmera: horitzontal o vertical">${key('V')} <span class="cam-key-l">Girar</span><span class="cam-key-i" aria-hidden="true">⟳</span></button>`}
        <button type="button" data-act="deliver" title="Anar al taulell a entregar les fotos">${key('H')} <span class="cam-key-l">Entregar</span><span class="cam-key-i" aria-hidden="true">${uiIcon('hq')}</span>${pending ? ` <span class="cam-count">${pending}</span>` : ''}</button>
        <button type="button" data-act="options" title="Opcions del visor (guia, format, vertical, contorn)">${key('X')} <span class="cam-key-l">Opcions</span><span class="cam-key-i" aria-hidden="true">${uiIcon('settings')}</span></button>
        <button type="button" data-act="exit" title="Desmuntar la càmera">${key('F')} <span class="cam-key-l">Sortir</span><span class="cam-key-i" aria-hidden="true">${uiIcon('close')}</span></button>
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
      return `<div class="cam-focus is-auto" title="Enfoca sol el que hi ha al centre del visor">${dot}${this.dialKey('focus')}<span class="cam-k">AF</span>${value}</div>`;
    }
    const sel = this.selectedMode === 'focus' ? ' is-sel' : '';
    return `<div class="cam-focus${sel}" title="Enfocament: AF segueix el centre del visor; MF amb ◀ ▶ (Z alterna)">
      ${dot}${this.dialKey('focus')}<button type="button" class="cam-af-mode" data-act="focus-mode" aria-label="Alternar AF / MF">${s.focusMode}</button>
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

  /** La drecera, al costat del nom del dial (al mòbil no n'hi ha). */
  private dialKey(dial: DialId): string {
    return this.touchMode ? '' : `<kbd class="cam-dial-key">${DIAL_KEYS[dial]}</kbd>`;
  }

  /** Dial genèric: nom, ◀ valor ▶, o «AUTO» si la càmera no el deixa tocar. */
  private dial(s: CameraStateSnapshot, dial: DialId, value: string, label = DIAL_NAMES[dial]): string {
    const manual = dialSteps(s.activeCamera, dial).length > 0;
    if (!manual) {
      return `<div class="cam-dial is-auto" title="${AUTO_REASON[s.activeCamera]}"><span class="cam-k">${this.dialKey(dial)}${label}</span><b>AUTO</b></div>`;
    }
    return this.stepDial(dial, value, label);
  }

  /** Els dials d'Hora Daurada que el nivell deixa tocar, iguals a totes les càmeres. */
  private goldenDials(s: CameraStateSnapshot): string {
    return goldenDials(s.golden.level, s.golden)
      .map((d) => this.stepDial(d, formatGolden(s.golden, d, true), GOLDEN_DIAL_NAMES[d]))
      .join('');
  }

  private stepDial(dial: DialId | GoldenDial, value: string, label: string): string {
    const sel = this.selectedMode === dial ? ' is-sel' : '';
    return `<div class="cam-dial${sel}"><span class="cam-k" data-act="select-dial" data-dial="${dial}">${isGolden(dial) ? '' : this.dialKey(dial)}${label}</span><div class="cam-v"><button type="button" data-act="step" data-dial="${dial}" data-dir="-1" aria-label="${label} menys">◀</button><b data-act="select-dial" data-dial="${dial}">${value}</b><button type="button" data-act="step" data-dial="${dial}" data-dir="1" aria-label="${label} més">▶</button></div></div>`;
  }

  private lensButtons(s: CameraStateSnapshot, label: (l: LensId) => string): string {
    // Els bloquejats es poden clicar: en fer-ho, diuen què cal per fer-los servir.
    return LENSES.map((l) => {
      const a = this.deps.getLensAvailability(l);
      const on = l === s.activeLens ? ' is-on' : '';
      return `<button type="button" class="cam-lens-btn${on}${a.ok ? '' : ' is-locked'}" data-act="lens" data-lens="${l}" title="${a.ok ? '' : a.reason}">${a.ok ? '' : '🔒'}${label(l)}</button>`;
    }).join('');
  }

  /** Al selfie, les poses ocupen el lloc del zoom: la càmera de davant no en té. */
  private selfieButtons(active: SelfiePoseId): string {
    const poses = SELFIE_POSES.map(
      (p, i) =>
        `<button type="button" class="cam-pose${p.id === active ? ' is-on' : ''}" data-act="selfie-pose" data-pose="${p.id}" title="${p.label} (${i + 1})" aria-pressed="${p.id === active}">${p.icon}<small>${p.label}</small></button>`
    ).join('');
    return `<div class="cam-poses">${poses}<button type="button" class="cam-pose" data-act="selfie-side" title="Canviar de costat (Espai)">↔<small>Costat</small></button></div>`;
  }

  private lensSel(): string {
    return this.selectedMode === 'lens' ? ' is-sel' : '';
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
      `<div class="cam-dials${s.golden.level ? ' is-golden' : ''}">
          ${this.dial(s, 'shutter', formatShutterLong(e.shutterSpeedSec), '☀ Exposició')}
          ${this.dial(s, 'aperture', '')}
          ${this.dial(s, 'iso', '')}
          ${this.goldenDials(s)}
        </div>`,
      `${s.selfie ? this.selfieButtons(s.selfie.pose) : `<div class="cam-zoom${this.lensSel()}">${this.lensButtons(s, (l) => `${PHONE_ZOOM[l]}<small>${l.replace('mm', '')}</small>`)}</div>${this.lensHint()}`}
        ${this.focusControl(s)}
        ${this.drawerButton()}
        ${this.shutterButton()}`
    );
  }

  private renderCompact(s: CameraStateSnapshot): string {
    const e = s.exposure;
    return `<div class="cam-lcd">${this.layoutRows(
      `<span class="cam-modedial">S</span>
          <div class="cam-dials${s.golden.level ? ' is-golden' : ''}">
            ${this.dial(s, 'shutter', formatShutterLong(e.shutterSpeedSec))}
            ${this.dial(s, 'aperture', '')}
            ${this.dial(s, 'iso', String(e.iso))}
            ${this.goldenDials(s)}
          </div><span class="cam-batt" aria-hidden="true"></span>`,
      `<span class="cam-zoombar${this.lensSel()}"><i>W</i>${this.lensButtons(s, (l) => l.replace('mm', ''))}<i>T</i></span>${this.lensHint()}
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
        <div class="cam-dials${s.golden.level ? ' is-golden' : ''}">
          ${this.dial(s, 'shutter', formatShutterLong(e.shutterSpeedSec))}
          ${this.dial(s, 'aperture', formatAperture(e.aperture))}
          <div class="cam-meter is-${evState(ev)}" title="Fotòmetre: 0 = exposició correcta"><div class="cam-meter-scale">${ticks}<b style="left:${pos}%"></b></div><span>${ev > 0 ? '+' : ev < 0 ? '−' : '±'}${Math.abs(ev).toFixed(1).replace('.', ',')} EV</span></div>
          ${this.dial(s, 'iso', String(e.iso))}
          ${this.goldenDials(s)}
        </div>`,
      `<div class="cam-lenses${this.lensSel()}">${this.lensButtons(s, (l) => l.replace('mm', ''))}</div>${this.lensHint()}
        ${this.focusControl(s)}
        ${this.drawerButton()}
        ${this.shutterButton()}`
    );
  }
}
