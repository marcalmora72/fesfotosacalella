import './screens.css';
import { uiIcon } from './icons';

/**
 * Gestor únic de pantalles: menú principal, mapa, Quadern, Associació FFC, mòbil, catàleg, etc.
 *
 * - Només n'hi ha una d'oberta alhora, amb la mateixa barra a dalt per saltar de l'una a l'altra.
 * - Esc tanca la pantalla oberta: torna al menú (o a la pantalla) d'on venies o, si no, al joc.
 *   Amb cap pantalla oberta, Esc passa a `onIdleEscape` (sortir del visor o obrir el menú de pausa).
 *
 * Les pantalles continuen sent mòduls independents. Si una s'obre o es tanca pel seu compte
 * (minimapa, tutorial, taulell de la botiga…), `sync()` ho detecta i ajusta la barra.
 */
export interface UiScreen {
  id: string;
  label: string;
  /** Nom curt per a la pestanya, si `label` és llarg. */
  short?: string;
  /** Línia petita sota el títol de la barra. */
  sub: string;
  /** Tecla directa (informativa). */
  key?: string;
  /** Sense pestanya pròpia a la barra: marca la d'aquesta altra pantalla (p. ex. So dins de Configuració). */
  navTab?: string;
  /** Panell petit: necessita el fons enfosquit comú (les altres pantalles ja porten el seu). */
  panel?: boolean;
  /** Obre la pantalla. Si es baixa en diferit, la promesa acaba quan ja és oberta o ha fallat. */
  open: () => void | Promise<void>;
  close: () => void;
  isOpen: () => boolean;
}

const ESC_DEDUPE_MS = 350;

/** Nom amb la lletra de la drecera subratllada; si el nom no la té, s'hi afegeix al costat. */
function withShortcut(label: string, key?: string): string {
  if (!key || key.length !== 1) return label;
  const i = label.toLowerCase().indexOf(key.toLowerCase());
  if (i < 0) return `${label} <u class="is-extra">${key}</u>`;
  return `${label.slice(0, i)}<u>${label[i]}</u>${label.slice(i + 1)}`;
}

export class ScreenManager {
  private readonly screens = new Map<string, UiScreen>();
  private readonly nav: HTMLElement;
  private readonly tabs: HTMLElement;
  private readonly subEl: HTMLElement;
  /** Saldo de la barra: el número el posa i l'anima PointsCounter (src/rewards/). */
  readonly pointsEl: HTMLElement;
  private readonly rollEl: HTMLElement;
  private readonly backBtn: HTMLButtonElement;
  private readonly backdrop: HTMLElement;

  private lastRoll = '';
  private current: string | null = null;
  /** Pantalla que s'està baixant (encara no és oberta). */
  private pending: string | null = null;
  /** Pantalles on tornar amb Esc, de la més antiga a la més recent. */
  private history: string[] = [];
  private pointerWasLocked = false;
  private ownRelease = false;
  private lastEscapeAt = -Infinity;
  /** Diu si ara es pot obrir una pantalla (el tutorial en bloqueja). El menú sempre s'ha de poder obrir. */
  canOpen: (id: string) => boolean = () => true;

  /** `onIdleEscape`: Esc quan no hi ha cap pantalla oberta. */
  constructor(
    private readonly onIdleEscape: () => void,
    /** Amb els punts, únic lloc dels menús on surten els recursos del jugador (cap pantalla no els ha de repetir). */
    private readonly getRoll: () => { left: string; unit: string }
  ) {
    this.backdrop = document.createElement('div');
    this.backdrop.id = 'ffc-screen-backdrop';
    this.backdrop.addEventListener('click', () => this.back());

    this.nav = document.createElement('nav');
    this.nav.id = 'ffc-nav';
    this.nav.setAttribute('aria-label', 'Menús del joc');
    this.nav.innerHTML = `
      <div class="nav-brand">
        <span class="nav-brand-ico">${uiIcon('photo')}</span>
        <div><strong>FOTO-FILM CALELLA 3D</strong><small></small></div>
      </div>
      <div class="nav-tabs"></div>
      <div class="nav-res" title="Punts i captures que et queden"><span class="nav-pts"></span><span class="nav-roll"></span></div>
      <button type="button" class="nav-back"><span class="hud-key">Esc</span><span class="nav-back-lbl"></span></button>`;
    this.tabs = this.nav.querySelector('.nav-tabs') as HTMLElement;
    this.subEl = this.nav.querySelector('.nav-brand small') as HTMLElement;
    this.pointsEl = this.nav.querySelector('.nav-pts') as HTMLElement;
    this.rollEl = this.nav.querySelector('.nav-roll') as HTMLElement;
    this.backBtn = this.nav.querySelector('.nav-back') as HTMLButtonElement;
    this.backBtn.addEventListener('click', () => this.back());
    this.tabs.addEventListener('click', (e) => {
      const id = (e.target as HTMLElement).closest<HTMLElement>('[data-screen]')?.dataset.screen;
      if (id) this.open(id);
    });
    document.body.append(this.backdrop, this.nav);

    // Captura i primer de tots: cap altra pantalla ni el joc veuen la tecla Esc.
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.code !== 'Escape') return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!e.repeat) this.handleEscape();
      },
      { capture: true }
    );

    // Amb el ratolí capturat, el navegador es queda la primera pulsació d'Esc i només l'allibera:
    // la interpretem com un Esc perquè no calgui prémer la tecla dues vegades.
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement !== null;
      const released = this.pointerWasLocked && !locked;
      this.pointerWasLocked = locked;
      const ownRelease = this.ownRelease;
      this.ownRelease = false;
      // Si hi ha una pantalla oberta, l'ha alliberat el joc mateix.
      if (!released || ownRelease || this.isOpen()) return;
      // En canviar de finestra també s'allibera, però llavors la pàgina perd el focus.
      window.setTimeout(() => {
        if (document.hasFocus() && document.visibilityState === 'visible' && !this.isOpen()) this.handleEscape();
      }, 80);
    });
  }

  /** Allibera el ratolí des del joc: no s'ha d'interpretar com un Esc del jugador. */
  releasePointer(): void {
    if (!document.pointerLockElement) return;
    this.ownRelease = true;
    document.exitPointerLock?.();
  }

  register(screens: UiScreen[]): void {
    for (const s of screens) this.screens.set(s.id, s);
    this.tabs.innerHTML = [...this.screens.values()]
      .filter((s) => !s.navTab)
      .map(
        (s) =>
          `<button type="button" class="nav-tab" data-screen="${s.id}" title="${s.label}${s.key ? ` (${s.key})` : ''}">${uiIcon(s.id)}<span>${withShortcut(s.short ?? s.label, s.key)}</span></button>`
      )
      .join('');
  }

  /** Pantalla oberta ara mateix, o null si es juga. */
  getCurrent(): string | null {
    return this.current;
  }

  isOpen(): boolean {
    return this.pending !== null || [...this.screens.values()].some((s) => s.isOpen());
  }

  /** Per a les càrregues diferides: encara la vol el jugador, o ja ha obert o tancat una altra cosa? */
  isWanted(id: string): boolean {
    return this.current === id;
  }

  /**
   * Obre una pantalla i tanca la que hi hagués. Esc tornarà al menú principal si s'hi ha entrat des
   * d'allà o, amb `keepPrevious`, a la pantalla que ara és oberta.
   */
  open(id: string, keepPrevious = false): void {
    const next = this.screens.get(id);
    if (!next || this.current === id || !this.canOpen(id)) return;
    const prev = this.current;
    this.history = this.historyAfter(prev, id, keepPrevious);
    if (prev) this.screens.get(prev)?.close();
    this.show(next);
  }

  /** Tecla directa: obre la pantalla o, si ja hi és, torna al joc. */
  toggle(id: string): void {
    if (this.current === id) this.closeAll();
    else this.open(id);
  }

  /** Tanca la pantalla actual i torna a l'anterior, o al joc si no n'hi havia cap. */
  back(): void {
    const previous = this.history.pop();
    if (this.current) this.screens.get(this.current)?.close();
    this.current = null;
    this.pending = null;
    const target = previous ? this.screens.get(previous) : undefined;
    if (target) this.show(target);
    else this.refresh();
  }

  closeAll(): void {
    this.history = [];
    this.back();
    for (const s of this.screens.values()) if (s.isOpen()) s.close();
    this.refresh();
  }

  /** Cridat cada fotograma: detecta pantalles obertes o tancades sense passar per aquí. */
  sync(): void {
    if (this.current) {
      const roll = this.getRoll();
      const html = `${roll.left}<i style="font-style:normal"> ${roll.unit}</i>`;
      if (this.lastRoll !== html) this.rollEl.innerHTML = this.lastRoll = html;
    }
    if (this.pending) return;
    const current = this.current ? this.screens.get(this.current) : undefined;
    const other = [...this.screens.values()].find((s) => s !== current && s.isOpen());
    const currentOpen = current?.isOpen() ?? false;
    if (other && !this.canOpen(other.id)) other.close();
    else if (other) {
      this.history = this.historyAfter(this.current, other.id, currentOpen);
      if (currentOpen) current?.close();
      this.current = other.id;
      this.refresh();
    } else if (current && !currentOpen) {
      this.current = null;
      this.history = [];
      this.refresh();
    }
  }

  private historyAfter(prev: string | null, next: string, keepPrevious: boolean): string[] {
    if (!prev || next === 'menu') return [];
    if (keepPrevious) return [...this.history, prev].filter((id) => id !== next);
    return prev === 'menu' || this.history[0] === 'menu' ? ['menu'] : [];
  }

  private show(screen: UiScreen): void {
    this.current = screen.id;
    this.pending = null;
    if (document.pointerLockElement) document.exitPointerLock?.();
    const loading = screen.open();
    if (loading) {
      this.pending = screen.id;
      void loading.finally(() => {
        if (this.pending !== screen.id) return;
        this.pending = null;
        this.sync();
      });
    }
    this.refresh();
  }

  private handleEscape(): void {
    const now = performance.now();
    if (now - this.lastEscapeAt < ESC_DEDUPE_MS && !this.isOpen()) return;
    this.lastEscapeAt = now;
    this.sync();
    if (this.current) this.back();
    else this.onIdleEscape();
  }

  private refresh(): void {
    const screen = this.current ? this.screens.get(this.current) : undefined;
    document.body.classList.toggle('ui-open', !!screen);
    document.body.classList.toggle('panel-open', !!screen?.panel);
    if (!screen) return;
    document.body.dataset.screen = screen.id;
    this.subEl.textContent = `${screen.sub}${screen.key ? ` (${screen.key})` : ''}`;
    const previous = this.history[this.history.length - 1];
    const label = previous ? this.screens.get(previous)?.label : null;
    (this.backBtn.querySelector('.nav-back-lbl') as HTMLElement).textContent = label ? `Tornar: ${label}` : 'Tornar al joc';
    this.tabs.querySelectorAll<HTMLElement>('[data-screen]').forEach((tab) => {
      const on = tab.dataset.screen === (screen.navTab ?? screen.id);
      tab.classList.toggle('is-on', on);
      if (on) {
        tab.setAttribute('aria-current', 'page');
        tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      } else tab.removeAttribute('aria-current');
    });
  }
}
