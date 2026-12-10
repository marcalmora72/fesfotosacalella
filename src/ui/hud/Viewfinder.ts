/**
 * Visor fotogràfic del Modo Foto (F), segons el dossier 2 i la maqueta
 * `docs/referencies/visor_fotografic_calella_fp.png`:
 *  - Quadre del visor més petit que la pantalla, amb els contorns emmascarats en negre.
 *  - Guies de composició dibuixades dins el quadre (terços, àuria, simetria, horitzó).
 *  - Retícula d'enfocament al centre i nom del lloc apuntat.
 *  - Barra de dades a baix (lent · obturació · obertura · ISO · càmera).
 *  - Llegenda de controls al marge dret.
 *  - Opcions del visor (Tab o ⚙): guia, màscara, mida, format i què es mostra.
 *
 * Només es mostra amb la càmera muntada: en exploració (V) no hi ha cap HUD de càmera.
 * La captura es retalla al quadre (CameraSystem.setViewfinderRect).
 */
import type { CameraTierId, CompositionGuide, LensId } from '../../types';
import type { CameraStateSnapshot, ViewfinderRect } from '../../CameraSystem';

export type VfMask = 'negre' | 'fosc' | 'cap';
export type VfSize = 'petit' | 'mitja' | 'gran' | 'complet';
export type VfFormat = '3:2' | '4:3' | '16:9' | '1:1' | '2:3';

export interface ViewfinderOptions {
  mask: VfMask;
  size: VfSize;
  format: VfFormat;
  reticle: boolean;
  dataBar: boolean;
  legend: boolean;
}

const STORAGE_KEY = 'ffc.viewfinder.v1';

const DEFAULT_OPTIONS: ViewfinderOptions = {
  mask: 'fosc',
  size: 'mitja',
  format: '3:2',
  reticle: true,
  dataBar: true,
  legend: true,
};

const MASK_ALPHA: Record<VfMask, number> = { negre: 0.94, fosc: 0.62, cap: 0 };
/** Alçada màxima del quadre respecte de la pantalla. */
const SIZE_HEIGHT: Record<Exclude<VfSize, 'complet'>, number> = { petit: 0.74, mitja: 0.86, gran: 0.94 };
const FORMAT_RATIO: Record<VfFormat, number> = { '3:2': 3 / 2, '4:3': 4 / 3, '16:9': 16 / 9, '1:1': 1, '2:3': 2 / 3 };

const GUIDE_LABELS: Record<CompositionGuide, string> = {
  none: 'Cap',
  thirds: 'Terços',
  golden: 'Àuria',
  dynamic_symmetry: 'Simetria dinàmica',
  horizon: 'Horitzó',
};
const GUIDE_ORDER: CompositionGuide[] = ['none', 'thirds', 'golden', 'dynamic_symmetry', 'horizon'];

const CAMERA_LABELS: Record<CameraTierId, string> = {
  mobil_basic: 'Mòbil',
  compacta_bridge: 'Compacta',
  reflex_mirrorless: 'Rèflex',
};

const LENS_LABELS: Record<LensId, string> = { '24mm': '24 mm', '50mm': '50 mm', '85mm': '85 mm', '200mm': '200 mm' };

export function formatShutterLong(sec: number): string {
  if (sec >= 1) return `${sec.toFixed(0)} s`;
  return `1/${Math.round(1 / sec)} s`;
}

function formatAperture(f: number): string {
  return `f/${Number.isInteger(f) ? f.toFixed(1) : String(f)}`.replace('f/11.0', 'f/11').replace('f/16.0', 'f/16');
}

/** Guies en coordenades 0–100 del quadre (traç sense escalar). */
export function renderGuideSvg(guide: CompositionGuide, color: string): string {
  const ln = (x1: number, y1: number, x2: number, y2: number, dash = '') =>
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="1" vector-effect="non-scaling-stroke"${dash ? ` stroke-dasharray="${dash}"` : ''} />`;
  if (guide === 'thirds') {
    return ln(33.33, 0, 33.33, 100) + ln(66.66, 0, 66.66, 100) + ln(0, 33.33, 100, 33.33) + ln(0, 66.66, 100, 66.66);
  }
  if (guide === 'golden') {
    return ln(38.2, 0, 38.2, 100) + ln(61.8, 0, 61.8, 100) + ln(0, 38.2, 100, 38.2) + ln(0, 61.8, 100, 61.8);
  }
  if (guide === 'dynamic_symmetry') {
    return ln(0, 0, 100, 100) + ln(100, 0, 0, 100) + ln(0, 100, 61.8, 0, '6 5') + ln(100, 100, 38.2, 0, '6 5');
  }
  if (guide === 'horizon') {
    return ln(8, 50, 44, 50) + ln(56, 50, 92, 50) + ln(50, 47, 50, 53);
  }
  return '';
}

export interface ViewfinderDeps {
  /** El quadre ha canviat (mida, format o finestra): cal reajustar FOV i retall de captura. */
  onRectChange: (rect: ViewfinderRect) => void;
  /** Guies desbloquejades al Curs d'Enquadrament. */
  getUnlockedGuides: () => CompositionGuide[];
  /** Tria de guia des de les opcions del visor. */
  onSelectGuide: (guide: CompositionGuide) => void;
  /** S'ha obert o tancat el panell d'opcions (per mostrar els dials manuals). */
  onSettingsToggle: (open: boolean) => void;
}

export class Viewfinder {
  private readonly root: HTMLDivElement;
  private readonly frame: HTMLDivElement;
  private readonly guideSvg: SVGSVGElement;
  private readonly reticle: HTMLDivElement;
  private readonly target: HTMLDivElement;
  private readonly pauseBadge: HTMLDivElement;
  private readonly dataBar: HTMLDivElement;
  private readonly legend: HTMLDivElement;
  private readonly settingsBtn: HTMLButtonElement;
  private readonly options: HTMLElement;
  private opts: ViewfinderOptions;
  private visible = false;
  private settingsOpen = false;
  private lastState: CameraStateSnapshot | null = null;
  private rect: ViewfinderRect = { x: 0, y: 0, w: 1, h: 1 };

  constructor(private readonly deps: ViewfinderDeps, private readonly touchMode = false) {
    this.opts = Viewfinder.loadOptions();

    this.root = document.createElement('div');
    this.root.id = 'ffc-viewfinder';
    this.root.setAttribute('aria-hidden', 'true');
    this.root.innerHTML = `
      <div class="vf-frame">
        <svg class="vf-guides" viewBox="0 0 100 100" preserveAspectRatio="none"></svg>
        <div class="vf-reticle"><i></i><i></i><i></i><i></i><b></b></div>
        <div class="vf-target"></div>
        <div class="vf-pause">❚❚ Escena en pausa</div>
        <div class="vf-data"></div>
      </div>
      <div class="vf-legend"></div>
      <button type="button" class="vf-settings-btn" title="Opcions del visor (Tab)" aria-label="Opcions del visor">⚙</button>
    `;
    document.body.appendChild(this.root);

    const q = <T extends Element>(sel: string) => this.root.querySelector(sel) as T;
    this.frame = q<HTMLDivElement>('.vf-frame');
    this.guideSvg = q<SVGSVGElement>('.vf-guides');
    this.reticle = q<HTMLDivElement>('.vf-reticle');
    this.target = q<HTMLDivElement>('.vf-target');
    this.pauseBadge = q<HTMLDivElement>('.vf-pause');
    this.dataBar = q<HTMLDivElement>('.vf-data');
    this.legend = q<HTMLDivElement>('.vf-legend');
    this.settingsBtn = q<HTMLButtonElement>('.vf-settings-btn');
    this.settingsBtn.addEventListener('click', () => this.toggleSettings());

    // Les opcions del visor viuen dins el panell d'ajustos (amb els dials manuals).
    this.options = document.createElement('div');
    this.options.className = 'vf-options';
    this.options.addEventListener('click', (e) => this.onOptionClick(e));
    const dials = document.getElementById('camera-dials-panel');
    (dials ?? document.body).appendChild(this.options);

    this.renderLegend();
    window.addEventListener('resize', () => this.layout());
    this.layout();
  }

  isSettingsOpen(): boolean {
    return this.settingsOpen;
  }

  getOptions(): ViewfinderOptions {
    return { ...this.opts };
  }

  setOptions(partial: Partial<ViewfinderOptions>): void {
    this.opts = { ...this.opts, ...partial };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.opts));
    } catch {
      /* sense LocalStorage: les opcions només duren la sessió */
    }
    this.layout();
    this.renderLegend();
    if (this.lastState) this.update(this.lastState);
  }

  toggleSettings(force?: boolean): void {
    if (!this.visible && force !== false) return;
    const next = force ?? !this.settingsOpen;
    if (next === this.settingsOpen) return;
    this.settingsOpen = next;
    // Per poder clicar les opcions cal alliberar el ratolí.
    if (next && document.pointerLockElement) document.exitPointerLock?.();
    this.root.classList.toggle('is-settings', next);
    this.deps.onSettingsToggle(next);
    if (this.lastState) this.renderOptions(this.lastState);
  }

  /** Canvia a la següent guia desbloquejada (tecla G dins el visor). */
  cycleGuide(current: CompositionGuide): CompositionGuide {
    const unlocked = this.deps.getUnlockedGuides();
    const available = GUIDE_ORDER.filter((g) => g === 'none' || unlocked.includes(g));
    const idx = available.indexOf(current);
    const next = available[(idx + 1) % available.length] ?? 'none';
    this.deps.onSelectGuide(next);
    return next;
  }

  guideLabel(guide: CompositionGuide): string {
    return GUIDE_LABELS[guide];
  }

  /** Petit flaix del marc en disparar. */
  flash(): void {
    this.frame.classList.remove('is-flash');
    void this.frame.offsetWidth;
    this.frame.classList.add('is-flash');
  }

  update(state: CameraStateSnapshot): void {
    this.lastState = state;
    const show = state.isMounted;
    if (show !== this.visible) {
      this.visible = show;
      this.root.classList.toggle('is-on', show);
      if (!show) this.toggleSettings(false);
    }
    if (!show) return;

    const o = this.opts;
    this.guideSvg.innerHTML = renderGuideSvg(state.activeGuide, 'rgba(255,255,255,0.72)');
    this.reticle.style.display = o.reticle ? '' : 'none';
    this.reticle.style.setProperty('--vf-reticle', state.reticleColor || '#ffffff');

    const target = state.targetedLocation?.name ?? '';
    this.target.textContent = target;
    this.target.style.display = target ? '' : 'none';
    this.pauseBadge.style.display = state.isScenePaused ? '' : 'none';

    this.dataBar.style.display = o.dataBar ? '' : 'none';
    if (o.dataBar) {
      const basic = state.activeCamera === 'mobil_basic';
      const parts = [
        `<span>${LENS_LABELS[state.activeLens]}${state.borrowedLens ? ' <em>prestat</em>' : ''}</span>`,
        `<span>${formatShutterLong(state.exposure.shutterSpeedSec)}</span>`,
        `<span class="${basic ? 'is-locked' : ''}" title="${basic ? 'Fixa al mòbil bàsic' : ''}">${formatAperture(state.exposure.aperture)}</span>`,
        `<span class="${basic ? 'is-locked' : ''}">ISO ${state.exposure.iso}</span>`,
        `<span>${CAMERA_LABELS[state.activeCamera]}</span>`,
      ];
      this.dataBar.innerHTML = parts.join('<i>·</i>');
    }
    if (this.settingsOpen) this.renderOptions(state);
  }

  // ---------------------------------------------------------------------------

  private layout(): void {
    const vw = window.innerWidth || 1;
    const vh = window.innerHeight || 1;
    const o = this.opts;
    let wPx: number;
    let hPx: number;
    if (o.size === 'complet') {
      wPx = vw;
      hPx = vh;
    } else {
      const ratio = FORMAT_RATIO[o.format];
      // Al marge dret hi ha la llegenda: el quadre no l'ha de tapar a l'escriptori.
      const maxW = vw * (this.touchMode ? 0.78 : 0.84);
      hPx = vh * SIZE_HEIGHT[o.size];
      wPx = hPx * ratio;
      if (wPx > maxW) {
        wPx = maxW;
        hPx = wPx / ratio;
      }
    }
    const xPx = (vw - wPx) / 2;
    const yPx = (vh - hPx) / 2;
    const s = this.frame.style;
    s.left = `${xPx}px`;
    s.top = `${yPx}px`;
    s.width = `${wPx}px`;
    s.height = `${hPx}px`;
    this.root.style.setProperty('--vf-mask', String(MASK_ALPHA[o.mask]));
    this.root.classList.toggle('is-full', o.size === 'complet');
    this.legend.style.display = o.legend && !this.touchMode ? '' : 'none';

    this.rect = { x: xPx / vw, y: yPx / vh, w: wPx / vw, h: hPx / vh };
    this.deps.onRectChange(this.rect);
  }

  private renderLegend(): void {
    const rows: Array<[string, string]> = [
      ['Clic', 'Disparar'],
      ['P', 'Pausa escena'],
      ['C', 'Ajupir-se'],
      ['Roda', 'Objectiu'],
      ['G', 'Guia'],
      ['Tab', 'Opcions'],
      ['F', 'Desmuntar'],
    ];
    this.legend.innerHTML = rows.map(([k, v]) => `<div><b>[${k}]</b> ${v}</div>`).join('');
  }

  private renderOptions(state: CameraStateSnapshot): void {
    const o = this.opts;
    const unlocked = this.deps.getUnlockedGuides();
    const seg = <T extends string>(name: string, label: string, items: Array<[T, string]>, current: T, locked: T[] = []) =>
      `<div class="vf-opt-row"><span class="vf-opt-label">${label}</span><div class="vf-seg">${items
        .map(([v, l]) => {
          const isLocked = locked.includes(v);
          return `<button type="button" data-opt="${name}" data-val="${v}" class="${v === current ? 'is-on' : ''}"${isLocked ? ' disabled title="Es desbloqueja al Curs d\'Enquadrament"' : ''}>${isLocked ? '🔒 ' : ''}${l}</button>`;
        })
        .join('')}</div></div>`;
    const tog = (name: keyof ViewfinderOptions, label: string) =>
      `<button type="button" data-opt="${name}" data-val="toggle" class="vf-chip ${o[name] ? 'is-on' : ''}">${o[name] ? '✓' : '○'} ${label}</button>`;

    const lockedGuides = GUIDE_ORDER.filter((g) => g !== 'none' && !unlocked.includes(g));
    this.options.innerHTML = `
      <div class="vf-opt-title">Opcions del visor</div>
      ${seg<CompositionGuide>('guide', 'Guia', GUIDE_ORDER.map((g) => [g, GUIDE_LABELS[g]]), state.activeGuide, lockedGuides)}
      ${seg<VfMask>('mask', 'Contorn', [['negre', 'Negre'], ['fosc', 'Fosc'], ['cap', 'Sense màscara']], o.mask)}
      ${seg<VfSize>('size', 'Quadre', [['petit', 'Petit'], ['mitja', 'Mitjà'], ['gran', 'Gran'], ['complet', 'Pantalla completa']], o.size)}
      ${seg<VfFormat>('format', 'Format', [['3:2', '3:2'], ['4:3', '4:3'], ['16:9', '16:9'], ['1:1', '1:1'], ['2:3', 'Vertical 2:3']], o.format)}
      <div class="vf-opt-row"><span class="vf-opt-label">Mostrar</span><div class="vf-seg">${tog('reticle', 'Retícula')}${tog('dataBar', 'Barra de dades')}${this.touchMode ? '' : tog('legend', 'Controls')}</div></div>
    `;
  }

  private onOptionClick(e: Event): void {
    const btn = (e.target as HTMLElement).closest('button[data-opt]') as HTMLButtonElement | null;
    if (!btn || btn.disabled) return;
    const name = btn.dataset.opt ?? '';
    const val = btn.dataset.val ?? '';
    if (name === 'guide') {
      this.deps.onSelectGuide(val as CompositionGuide);
      return;
    }
    if (val === 'toggle' && (name === 'reticle' || name === 'dataBar' || name === 'legend')) {
      this.setOptions({ [name]: !this.opts[name] } as Partial<ViewfinderOptions>);
      return;
    }
    if (name === 'mask') this.setOptions({ mask: val as VfMask });
    if (name === 'size') this.setOptions({ size: val as VfSize });
    if (name === 'format') this.setOptions({ format: val as VfFormat });
  }

  private static loadOptions(): ViewfinderOptions {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_OPTIONS };
      const parsed = JSON.parse(raw) as Partial<ViewfinderOptions>;
      const o = { ...DEFAULT_OPTIONS, ...parsed };
      if (!(o.mask in MASK_ALPHA)) o.mask = DEFAULT_OPTIONS.mask;
      if (o.size !== 'complet' && !(o.size in SIZE_HEIGHT)) o.size = DEFAULT_OPTIONS.size;
      if (!(o.format in FORMAT_RATIO)) o.format = DEFAULT_OPTIONS.format;
      return o;
    } catch {
      return { ...DEFAULT_OPTIONS };
    }
  }
}
