/**
 * Visor fotogràfic del Modo Foto (F), segons el dossier 2 i la maqueta
 * `docs/referencies/visor_fotografic_calella_fp.png`:
 *  - Quadre del visor més petit que la pantalla, amb els contorns emmascarats en negre.
 *  - Guies de composició dibuixades dins el quadre (terços, àuria, simetria, horitzó).
 *  - Retícula d'enfocament al centre i nom del lloc apuntat.
 *  - Res a sobre de la imatge: les dades i els controls de la càmera viuen al HUD de
 *    càmera (CameraHud.ts), a la franja de sota del quadre; el nom de la càmera, a sobre.
 *  - Llegenda de controls al marge dret.
 *  - Opcions del visor (X o ⚙) en un panell lateral amb ✕ que encongeix el quadre
 *    en lloc de tapar-lo: guia, màscara, mida, format, posició (horitzontal o vertical, tecla V) i què es mostra.
 *
 * Només es mostra amb la càmera muntada: en exploració no hi ha cap HUD de càmera.
 * La captura es retalla al quadre (CameraSystem.setViewfinderRect).
 *
 * Dins el quadre només hi ha el mínim: la retícula (que es torna verda quan el centre
 * és nítid) amb la distància mesurada a sota, i, en disparar, la cortina de l'obturador
 * i una miniatura breu de la foto desada. En canviar de mode o de valor (botó dret i
 * rodeta) surt un moment, a baix, el rètol amb el mode actiu i el valor.
 */
import type { CompositionGuide } from '../../types';
import { shortName } from './MapRenderer';
import type { CameraStateSnapshot, FocusReadout, ViewfinderRect } from '../../CameraSystem';

export type VfMask = 'negre' | 'fosc';
export type VfSize = 'gran' | 'complet';
export type VfFormat = '3:2' | '4:3' | '16:9' | '1:1';

export interface ViewfinderOptions {
  mask: VfMask;
  size: VfSize;
  format: VfFormat;
  /** Càmera girada: el costat llarg del quadre és el vertical. */
  vertical: boolean;
  reticle: boolean;
  legend: boolean;
}

/** v2: canvien els valors per defecte (contorn negre, quadre gran, 4:3). */
const STORAGE_KEY = 'ffc.viewfinder.v2';

const DEFAULT_OPTIONS: ViewfinderOptions = {
  mask: 'negre',
  size: 'gran',
  format: '4:3',
  vertical: false,
  reticle: true,
  legend: true,
};

/** Espai reservat al voltant del quadre per al HUD de càmera (px). */
export interface ChromeInsets {
  top: number;
  bottom: number;
}

/** Amplada del panell d'opcions i de la llegenda quan són visibles (px). */
const OPTIONS_PANEL_W = 300;
const LEGEND_W = 168;
/** Columna del full de contactes a l'esquerra (escriptori). */
const CONTACTS_W = 116;

const MASK_ALPHA: Record<VfMask, number> = { negre: 0.94, fosc: 0.62 };
/** Mida del quadre respecte de l'espai lliure entre el HUD de dalt i el de baix. */
const SIZE_HEIGHT: Record<Exclude<VfSize, 'complet'>, number> = { gran: 1 };
const FORMAT_RATIO: Record<VfFormat, number> = { '3:2': 3 / 2, '4:3': 4 / 3, '16:9': 16 / 9, '1:1': 1 };

const GUIDE_LABELS: Record<CompositionGuide, string> = {
  none: 'Cap',
  thirds: 'Terços',
  golden: 'Àuria',
  dynamic_symmetry: 'Simetria dinàmica',
  horizon: 'Horitzó',
};
const GUIDE_ORDER: CompositionGuide[] = ['none', 'thirds', 'golden', 'dynamic_symmetry', 'horizon'];

export function formatShutterLong(sec: number): string {
  if (sec >= 1) return `${sec.toFixed(0)} s`;
  return `1/${Math.round(1 / sec)} s`;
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

/** Rètol del mode que controla la rodeta (el prepara CameraHud). */
export interface ModeCard {
  name: string;
  /** Valors veïns (rodeta avall i amunt); buits si ja és al límit. */
  prev: string;
  value: string;
  next: string;
  modes: Array<{ name: string; active: boolean; auto: boolean }>;
}

/** Durada del rètol del mode (ms): en obrir el visor, més estona i amb l'explicació. */
const MODE_CARD_MS = 1800;
const MODE_CARD_INTRO_MS = 4500;

export interface ViewfinderDeps {
  /** El quadre ha canviat (mida, format o finestra): cal reajustar FOV i retall de captura. */
  onRectChange: (rect: ViewfinderRect) => void;
  /** Guies desbloquejades al Curs d'Enquadrament. */
  getUnlockedGuides: () => CompositionGuide[];
  /** Tria de guia des de les opcions del visor. */
  onSelectGuide: (guide: CompositionGuide) => void;
  /** Allibera el ratolí capturat (sense que compti com a Esc). */
  releasePointer: () => void;
  /** S'ha obert o tancat el panell d'opcions. */
  onSettingsToggle: (open: boolean) => void;
}

export class Viewfinder {
  private readonly root: HTMLDivElement;
  private readonly frame: HTMLDivElement;
  private readonly guideSvg: SVGSVGElement;
  private readonly reticle: HTMLDivElement;
  /** Rètol del motiu reconegut (el lloc que comptarà a la foto), a dalt del quadre. */
  private readonly subject: HTMLDivElement;
  private readonly dist: HTMLSpanElement;
  private readonly curtain: HTMLDivElement;
  private readonly shot: HTMLDivElement;
  private shotTimer = 0;
  private readonly mode: HTMLDivElement;
  private modeTimer = 0;
  private readonly legend: HTMLDivElement;
  private readonly options: HTMLElement;
  private readonly optionsBody: HTMLDivElement;
  private opts: ViewfinderOptions;
  private visible = false;
  private selfieLegend = false;
  private settingsOpen = false;
  private lastOptionsHtml = '';
  private lastState: CameraStateSnapshot | null = null;
  private rect: ViewfinderRect = { x: 0, y: 0, w: 1, h: 1 };
  private insets: ChromeInsets = { top: 0, bottom: 0 };

  constructor(private readonly deps: ViewfinderDeps, private readonly touchMode = false) {
    this.opts = Viewfinder.loadOptions();

    this.root = document.createElement('div');
    this.root.id = 'ffc-viewfinder';
    this.root.setAttribute('aria-hidden', 'true');
    this.root.innerHTML = `
      <div class="vf-frame">
        <svg class="vf-guides" viewBox="0 0 100 100" preserveAspectRatio="none"></svg>
        <div class="vf-reticle"><i></i><i></i><i></i><i></i><b></b><span class="vf-dist"></span></div>
        <div class="vf-curtain" aria-hidden="true"></div>
        <div class="vf-shot" aria-live="polite"><img alt="" /><span></span></div>
        <div class="vf-subject" aria-live="polite"></div>
        <div class="vf-mode" aria-live="polite"></div>
      </div>
      <div class="vf-legend"></div>
      <aside class="vf-options" aria-label="Opcions del visor">
        <header><span class="vf-opt-title">Opcions del visor</span><button type="button" class="vf-close" title="Tancar (X)" aria-label="Tancar opcions">✕</button></header>
        <div class="vf-opt-body"></div>
      </aside>
    `;
    document.body.appendChild(this.root);

    const q = <T extends Element>(sel: string) => this.root.querySelector(sel) as T;
    this.frame = q<HTMLDivElement>('.vf-frame');
    this.guideSvg = q<SVGSVGElement>('.vf-guides');
    this.reticle = q<HTMLDivElement>('.vf-reticle');
    this.dist = q<HTMLSpanElement>('.vf-dist');
    this.curtain = q<HTMLDivElement>('.vf-curtain');
    this.shot = q<HTMLDivElement>('.vf-shot');
    this.subject = q<HTMLDivElement>('.vf-subject');
    this.mode = q<HTMLDivElement>('.vf-mode');
    this.legend = q<HTMLDivElement>('.vf-legend');
    this.options = q<HTMLElement>('.vf-options');
    this.optionsBody = q<HTMLDivElement>('.vf-opt-body');
    this.optionsBody.addEventListener('click', (e) => this.onOptionClick(e));
    q<HTMLButtonElement>('.vf-close').addEventListener('click', () => this.toggleSettings(false));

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

  /** Rectangle actual del quadre (fraccions de pantalla), per col·locar-hi el HUD a sobre i a sota. */
  getRect(): ViewfinderRect {
    return { ...this.rect };
  }

  /** El HUD de càmera informa de l'espai que ocupa a dalt i a baix: el quadre no el tapa. */
  setChromeInsets(insets: ChromeInsets): void {
    if (insets.top === this.insets.top && insets.bottom === this.insets.bottom) return;
    this.insets = { ...insets };
    this.layout();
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

  /** V dins el visor: gira la càmera. Torna la posició nova, o null si el quadre és quadrat. */
  toggleOrientation(): 'vertical' | 'horitzontal' | null {
    if (this.isSquare()) return null;
    this.setOptions({ vertical: !this.opts.vertical });
    return this.opts.vertical ? 'vertical' : 'horitzontal';
  }

  private isSquare(): boolean {
    return this.opts.size !== 'complet' && this.opts.format === '1:1';
  }

  toggleSettings(force?: boolean): void {
    if (!this.visible && force !== false) return;
    const next = force ?? !this.settingsOpen;
    if (next === this.settingsOpen) return;
    this.settingsOpen = next;
    // Per poder clicar les opcions cal alliberar el ratolí.
    if (next) this.deps.releasePointer();
    this.root.classList.toggle('is-settings', next);
    this.layout();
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

  /** Marca si el lloc enfocat ja té una fotografia pròpia a l'arxiu. */
  setSubjectCompleted(done: boolean): void {
    const value = done ? 'true' : 'false';
    if (this.subject.dataset.completed === value) return;
    this.subject.dataset.completed = value;
    if (this.lastState) this.update(this.lastState);
  }

  /** Cortina de l'obturador: un enfosquiment breu del quadre en disparar. */
  flash(): void {
    this.curtain.classList.remove('is-on');
    void this.curtain.offsetWidth;
    this.curtain.classList.add('is-on');
  }

  /** Miniatura de la foto acabada de desar, a la cantonada del quadre (2,6 s). */
  showCaptureThumb(dataUrl: string, label: string): void {
    const img = this.shot.querySelector('img') as HTMLImageElement;
    img.src = dataUrl;
    (this.shot.querySelector('span') as HTMLSpanElement).textContent = label;
    this.shot.classList.remove('is-on');
    void this.shot.offsetWidth;
    this.shot.classList.add('is-on');
    window.clearTimeout(this.shotTimer);
    this.shotTimer = window.setTimeout(() => this.shot.classList.remove('is-on'), 2600);
  }

  /** Ensenya un moment el mode actiu i el valor, a baix del quadre. */
  showModeCard(card: ModeCard, intro = false): void {
    const modes = card.modes
      .map((m) => `<i class="${m.active ? 'is-on' : m.auto ? 'is-auto' : ''}">${m.name}${m.auto ? ' AUTO' : ''}</i>`)
      .join('');
    this.mode.innerHTML = `
      <div class="vf-mode-name">${card.name}</div>
      <div class="vf-mode-value"><span>${card.prev}</span><b>${card.value}</b><span>${card.next}</span></div>
      <div class="vf-mode-list">${modes}</div>
      ${intro ? '<div class="vf-mode-hint"><kbd>Botó dret</kbd> o <kbd>Tab</kbd> canvia de mode · <kbd>Rodeta</kbd> canvia el valor</div>' : ''}`;
    this.mode.classList.add('is-on');
    window.clearTimeout(this.modeTimer);
    this.modeTimer = window.setTimeout(() => this.hideModeCard(), intro ? MODE_CARD_INTRO_MS : MODE_CARD_MS);
  }

  hideModeCard(): void {
    window.clearTimeout(this.modeTimer);
    this.mode.classList.remove('is-on');
  }

  /**
   * Telèmetre a la retícula: distància real al centre del visor i confirmació
   * d'enfocament (verd = nítid). En MF mostra també on és l'anell.
   */
  setFocusReadout(r: FocusReadout, format: (m: number | null) => string): void {
    const measured = format(r.measuredFocusM);
    const text = r.focusMode === 'MF' ? `${measured} · MF ${format(r.focusDistanceM)}` : measured;
    if (this.dist.textContent !== text) this.dist.textContent = text;
    this.reticle.classList.toggle('is-sharp', r.subjectInFocus);
  }

  /** Arbre o ocell que seria el motiu de la foto, si no ho és el lloc apuntat. */
  getNatureName: ((hasPlace: boolean) => string | null) | null = null;

  update(state: CameraStateSnapshot): void {
    this.lastState = state;
    const show = state.isMounted;
    if (show !== this.visible) {
      this.visible = show;
      this.root.classList.toggle('is-on', show);
      if (!show) {
        this.toggleSettings(false);
        this.hideModeCard();
      }
    }
    if (!show) return;

    if (!!state.selfie !== this.selfieLegend) {
      this.selfieLegend = !!state.selfie;
      this.renderLegend();
    }
    const o = this.opts;
    this.guideSvg.innerHTML = renderGuideSvg(state.activeGuide, 'rgba(255,255,255,0.72)');
    this.reticle.style.display = o.reticle ? '' : 'none';
    this.reticle.style.setProperty('--vf-reticle', state.reticleColor || '#ffffff');
    // Motiu reconegut: si hi ha un lloc a la vista, la foto comptarà per a aquest lloc
    const natural = state.selfie ? null : (this.getNatureName?.(!!state.targetedLocation) ?? null);
    const name = natural ?? (state.targetedLocation ? shortName(state.targetedLocation.name) : '');
    const completed = !natural && this.subject.dataset.completed === 'true';
    const subjectText = name
      ? `${completed ? '✓ Ja tens la foto ·' : '◆'} ${name}`
      : state.selfie
        ? 'Cap lloc al fons: gira’t o canvia de costat'
        : 'Sense motiu reconegut';
    if (this.subject.textContent !== subjectText) this.subject.textContent = subjectText;
    this.subject.classList.toggle('is-found', !!name);
    this.subject.classList.toggle('is-completed', completed && !!name);
    this.reticle.classList.toggle('has-subject', !!name);
    if (this.settingsOpen) this.renderOptions(state);
  }

  // ---------------------------------------------------------------------------

  private layout(): void {
    const vw = window.innerWidth || 1;
    const vh = window.innerHeight || 1;
    const o = this.opts;
    const showLegend = o.legend && !this.touchMode;
    this.legend.style.display = showLegend ? '' : 'none';

    // Espai lliure: entre el HUD de dalt i el de baix, i sense tocar el panell d'opcions
    // (esquerra), la llegenda (dreta) ni els botons tàctils (dreta).
    const gap = this.touchMode ? 4 : 8;
    // A l'escriptori, la columna del full de contactes ocupa el marge esquerre.
    const leftBase = this.touchMode ? gap : CONTACTS_W;
    const panelW = Math.min(OPTIONS_PANEL_W, vw * 0.42);
    const left = this.settingsOpen ? leftBase + panelW + gap : leftBase;
    const right = this.touchMode ? 128 : showLegend ? LEGEND_W : gap;
    const top = this.insets.top + gap;
    const bottom = this.insets.bottom + gap;
    const availW = Math.max(80, vw - left - right);
    const availH = Math.max(60, vh - top - bottom);

    let wPx: number;
    let hPx: number;
    if (o.size === 'complet') {
      wPx = o.vertical ? Math.min(availW, (availH * availH) / availW) : availW;
      hPx = availH;
    } else {
      const ratio = o.vertical ? 1 / FORMAT_RATIO[o.format] : FORMAT_RATIO[o.format];
      hPx = availH * SIZE_HEIGHT[o.size];
      wPx = hPx * ratio;
      const maxW = availW * SIZE_HEIGHT[o.size];
      if (wPx > maxW) {
        wPx = maxW;
        hPx = wPx / ratio;
      }
    }
    // Centrat a l'espai lliure, però tan centrat a la pantalla com es pugui.
    const centered = (vw - wPx) / 2;
    const xPx = Math.min(Math.max(centered, left), vw - right - wPx);
    const yPx = top + (availH - hPx) / 2;
    const s = this.frame.style;
    s.left = `${xPx}px`;
    s.top = `${yPx}px`;
    s.width = `${wPx}px`;
    s.height = `${hPx}px`;
    this.options.style.width = `${panelW}px`;
    this.options.style.left = `${leftBase}px`;
    this.options.style.top = `${top}px`;
    this.options.style.bottom = `${bottom}px`;
    this.root.style.setProperty('--vf-mask', String(MASK_ALPHA[o.mask]));
    this.root.classList.toggle('is-full', o.size === 'complet');

    this.rect = { x: xPx / vw, y: yPx / vh, w: wPx / vw, h: hPx / vh };
    this.deps.onRectChange(this.rect);
    this.root.dispatchEvent(new CustomEvent('vf-layout'));
  }

  /** Avís quan el quadre canvia de lloc (el HUD de càmera s'hi alinea). */
  onLayout(cb: () => void): void {
    this.root.addEventListener('vf-layout', cb);
  }

  /** Només les tecles que no tenen botó: J, H, X i F ja són a la barra de dalt. */
  private renderLegend(): void {
    const rows: Array<[string, string]> = [
      ['Clic', 'Disparar'],
      ['Botó dret · Tab', 'Canviar mode'],
      ['Rodeta · − / +', 'Canviar valor'],
      ...((this.selfieLegend
        ? [
            ['1-4', 'Posa'],
            ['Espai', 'Canviar de costat'],
          ]
        : [
            ['1-9', 'Objectiu'],
            ['Z', 'AF / MF'],
          ]) as Array<[string, string]>),
      ['V', this.opts.vertical ? 'Girar a horitzontal' : 'Girar a vertical'],
      ['Shift + ratolí', 'Moure el visor'],
      ['G', 'Guia'],
      ...((this.selfieLegend ? [] : [['Ctrl', 'Ajupir-se']]) as Array<[string, string]>),
    ];
    this.legend.innerHTML = rows.map(([k, v]) => `<div><b>${k}</b><span>${v}</span></div>`).join('');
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
    const tog = (name: 'reticle' | 'legend', label: string) =>
      `<button type="button" data-opt="${name}" data-val="toggle" class="vf-chip ${o[name] ? 'is-on' : ''}">${o[name] ? '✓' : '○'} ${label}</button>`;

    const lockedGuides = GUIDE_ORDER.filter((g) => g !== 'none' && !unlocked.includes(g));
    const html = `
      ${seg<CompositionGuide>('guide', 'Guia', GUIDE_ORDER.map((g) => [g, GUIDE_LABELS[g]]), state.activeGuide, lockedGuides)}
      ${seg<VfMask>('mask', 'Contorn', [['negre', 'Negre'], ['fosc', 'Fosc']], o.mask)}
      ${seg<VfSize>('size', 'Quadre', [['gran', 'Amb format'], ['complet', 'Tot l\'espai']], o.size)}
      ${seg<VfFormat>('format', 'Format', [['4:3', '4:3'], ['3:2', '3:2'], ['16:9', '16:9'], ['1:1', '1:1']], o.format)}
      ${seg<'h' | 'v'>('vertical', this.touchMode ? 'Posició' : 'Posició (V)', [['h', 'Horitzontal'], ['v', 'Vertical']], o.vertical ? 'v' : 'h')}
      <div class="vf-opt-row"><span class="vf-opt-label">Mostrar</span><div class="vf-seg">${tog('reticle', 'Retícula')}${this.touchMode ? '' : tog('legend', 'Controls')}</div></div>
      <p class="vf-opt-hint">${this.touchMode ? '' : 'X o '}✕ per tancar · clic a la imatge per tornar a apuntar</p>
    `;
    // Refer els botons a mig clic el faria perdre: només quan canvia alguna cosa
    if (html === this.lastOptionsHtml) return;
    this.lastOptionsHtml = html;
    this.optionsBody.innerHTML = html;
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
    if (val === 'toggle' && (name === 'reticle' || name === 'legend')) {
      this.setOptions({ [name]: !this.opts[name] } as Partial<ViewfinderOptions>);
      return;
    }
    if (name === 'mask') this.setOptions({ mask: val as VfMask });
    if (name === 'size') this.setOptions({ size: val as VfSize });
    if (name === 'vertical') this.setOptions({ vertical: val === 'v' });
    if (name === 'format') this.setOptions({ format: val as VfFormat });
  }

  private static loadOptions(): ViewfinderOptions {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_OPTIONS };
      const parsed = JSON.parse(raw) as Partial<ViewfinderOptions>;
      const o = { ...DEFAULT_OPTIONS, ...parsed };
      // Fins al 31-12-2026 el vertical era un format a part («2:3»)
      if ((parsed.format as string) === '2:3') Object.assign(o, { format: '3:2', vertical: true });
      if (typeof o.vertical !== 'boolean') o.vertical = false;
      if (!(o.mask in MASK_ALPHA)) o.mask = DEFAULT_OPTIONS.mask;
      if (o.size !== 'complet' && !(o.size in SIZE_HEIGHT)) o.size = DEFAULT_OPTIONS.size;
      if (!(o.format in FORMAT_RATIO)) o.format = DEFAULT_OPTIONS.format;
      return o;
    } catch {
      return { ...DEFAULT_OPTIONS };
    }
  }
}
