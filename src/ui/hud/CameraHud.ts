/**
 * HUD de càmera del Modo Foto: imita la interfície de cada cos de càmera i viu
 * FORA del quadre del visor (franja de dalt i franja de baix), per no tapar la imatge.
 *
 *  - A dalt: quina càmera i quin objectiu portes, el lloc apuntat i les dreceres
 *    clau (H entregar fotos, Tab opcions, F sortir).
 *  - A baix: el panell propi de cada càmera
 *      · Mòbil: zoom en «×», exposició (☀) i la resta en AUTO, botó rodó blanc.
 *      · Compacta: pantalla LCD amb mode S, zoom W–T, obturació i ISO.
 *      · Rèflex: línia d'informació verda tipus visor òptic en mode M,
 *        fotòmetre −3…+3 i els quatre dials (obturació, obertura, ISO, enfocament).
 *
 * Tots els valors es poden tocar amb clic (◀ ▶) o amb el teclat (R tria dial, − / + ajusta).
 */
import type { CameraTierId, LensId } from '../../types';
import { CAMERA_CAPS, dialSteps, stepValue, type CameraStateSnapshot, type LensAvailability } from '../../CameraSystem';
import { formatShutterLong } from './Viewfinder';
import type { Viewfinder } from './Viewfinder';

export type DialId = 'shutter' | 'aperture' | 'iso' | 'focus';
const DIAL_ORDER: DialId[] = ['shutter', 'aperture', 'iso', 'focus'];
const LENSES: LensId[] = ['24mm', '50mm', '85mm', '200mm'];

const CAMERA_NAMES: Record<CameraTierId, { icon: string; name: string }> = {
  mobil_basic: { icon: '📱', name: 'Mòbil bàsic' },
  compacta_bridge: { icon: '📷', name: 'Compacta / Bridge' },
  reflex_mirrorless: { icon: '📸', name: 'Rèflex / Mirrorless' },
};

/** El mòbil parla en «augments» respecte de l'objectiu principal (24 mm = 1×). */
const PHONE_ZOOM: Record<LensId, string> = { '24mm': '1×', '50mm': '2×', '85mm': '3,5×', '200mm': '8×' };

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
};

export interface CameraHudDeps {
  /** Si l'objectiu va amb la càmera i el material que tens, i si no, per què. */
  getLensAvailability: (lens: LensId) => LensAvailability;
  getPendingPhotos: () => number;
  /** Etiquetes del que hi ha al quadre ara mateix (grup, esdeveniments vius…). */
  getSceneTags: () => string[];
  onSelectLens: (lens: LensId) => void;
  onExposure: (partial: { shutterSpeedSec?: number; aperture?: number; iso?: number; focusDistanceM?: number }) => void;
  onShutter: () => void;
  onOpenOptions: () => void;
  onDeliver: () => void;
  onExit: () => void;
}

export function formatAperture(f: number): string {
  return `f/${Number.isInteger(f) ? f.toFixed(1) : String(f)}`.replace('f/11.0', 'f/11').replace('f/16.0', 'f/16');
}

function formatFocus(m: number): string {
  return m >= 100 ? '∞' : `${String(m).replace('.', ',')} m`;
}

export class CameraHud {
  private readonly top: HTMLDivElement;
  private readonly bottom: HTMLDivElement;
  private selectedDial: DialId = 'shutter';
  private lastState: CameraStateSnapshot | null = null;
  private lastTopHtml = '';
  private lastBottomHtml = '';
  private visible = false;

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
    return this.nudge(this.selectedDial, dir);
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
  }

  private renderTop(s: CameraStateSnapshot): string {
    const cam = CAMERA_NAMES[s.activeCamera];
    const lens = s.activeLens.replace('mm', ' mm');
    const pending = this.deps.getPendingPhotos();
    const target = s.targetedLocation?.name;
    const tags = this.deps.getSceneTags();
    const key = (k: string) => `<kbd>${k}</kbd>`;
    return `
      <div class="cam-badge"><span class="cam-icon">${cam.icon}</span><b>${cam.name}</b><span class="cam-lens">${lens}${s.borrowedLens ? ' <em>prestat</em>' : ''}</span><span class="cam-mode">${CAMERA_CAPS[s.activeCamera].mode}</span></div>
      ${target || tags.length ? `<div class="cam-target">${target ?? ''}${tags.map((t) => `<span class="cam-tag">${t}</span>`).join('')}</div>` : ''}
      <div class="cam-keys">
        <button type="button" data-act="deliver" title="Anar al taulell a entregar les fotos">${key('H')} Entregar fotos${pending ? ` <span class="cam-count">${pending}</span>` : ''}</button>
        <button type="button" data-act="options" title="Opcions del visor">${key('Tab')} Opcions</button>
        <button type="button" data-act="exit" title="Desmuntar la càmera">${key('F')} Sortir</button>
      </div>`;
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
    return `
      <div class="cam-row cam-zoom">${this.lensButtons(s, (l) => `${PHONE_ZOOM[l]}<small>${l.replace('mm', '')}</small>`)}${this.lensHint()}</div>
      <div class="cam-row cam-main">
        <div class="cam-dials">
          ${this.dial(s, 'shutter', formatShutterLong(e.shutterSpeedSec), '☀ Exposició')}
          ${this.dial(s, 'aperture', '')}
          ${this.dial(s, 'iso', '')}
          ${this.dial(s, 'focus', '', 'Enfocament')}
        </div>
        <div class="cam-mode-strip"><span>FOTO</span></div>
        ${this.shutterButton()}
      </div>`;
  }

  private renderCompact(s: CameraStateSnapshot): string {
    const e = s.exposure;
    return `
      <div class="cam-lcd">
        <div class="cam-row cam-lcd-top"><span class="cam-modedial">S</span><span class="cam-zoombar"><i>W</i>${this.lensButtons(s, (l) => l.replace('mm', ''))}<i>T</i></span>${this.lensHint()}<span class="cam-batt" aria-hidden="true"></span></div>
        <div class="cam-row cam-main">
          <div class="cam-dials">
            ${this.dial(s, 'shutter', formatShutterLong(e.shutterSpeedSec))}
            ${this.dial(s, 'aperture', '')}
            ${this.dial(s, 'iso', String(e.iso))}
            ${this.dial(s, 'focus', '', 'AF')}
          </div>
          ${this.shutterButton()}
        </div>
      </div>`;
  }

  private renderReflex(s: CameraStateSnapshot): string {
    const e = s.exposure;
    const ev = Math.max(-3, Math.min(3, s.meterEv));
    const pos = ((ev + 3) / 6) * 100;
    const ticks = [-3, -2, -1, 0, 1, 2, 3].map((t) => `<i style="left:${((t + 3) / 6) * 100}%"></i>`).join('');
    return `
      <div class="cam-row cam-lenses"><span class="cam-k">Objectiu</span>${this.lensButtons(s, (l) => l.replace('mm', ' mm'))}${this.lensHint()}</div>
      <div class="cam-row cam-main">
        <span class="cam-modedial">M</span>
        <div class="cam-dials">
          ${this.dial(s, 'shutter', formatShutterLong(e.shutterSpeedSec))}
          ${this.dial(s, 'aperture', formatAperture(e.aperture))}
          <div class="cam-meter" title="Fotòmetre: 0 = exposició correcta"><div class="cam-meter-scale">${ticks}<b style="left:${pos}%"></b></div><span>${ev > 0 ? '+' : ''}${ev.toFixed(1).replace('.', ',')} EV</span></div>
          ${this.dial(s, 'iso', String(e.iso))}
          ${this.dial(s, 'focus', `MF ${formatFocus(e.focusDistanceM)}`)}
        </div>
        ${this.shutterButton()}
      </div>`;
  }
}
