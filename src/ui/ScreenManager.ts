import './screens.css';
import { uiIcon } from './icons';
import { MENU_PAGE_IDS, MENU_SECTIONS, menuPath, pageLabel, sectionOf } from './menuTree';
import type { MenuSection } from './menuTree';

/**
 * Gestor únic de pantalles i marc comú del menú general (seccions i pàgines: menuTree.ts).
 *
 * - Només n'hi ha una d'oberta alhora, sempre dins del mateix marc: la columna de seccions i la
 *   fila de pàgines no es mouen mentre se salta d'una pantalla a l'altra.
 * - Esc tanca el menú i torna al joc; si s'hi ha arribat des d'un botó d'una altra pantalla
 *   (`keepPrevious`), torna a aquella. Amb cap pantalla oberta, Esc passa a `onIdleEscape`.
 *
 * Les pantalles continuen sent mòduls independents. Si una s'obre o es tanca pel seu compte
 * (minimapa, tutorial, taulell de la botiga…), `sync()` ho detecta i ajusta el marc.
 */
export interface UiScreen {
  /** Ha de ser una pàgina de menuTree.ts. */
  id: string;
  /** Necessita el fons enfosquit comú (les altres pantalles ja porten el seu). */
  panel?: boolean;
  /** Pantalles que són vistes d'un mateix panell: en saltar de l'una a l'altra no es tanca. */
  surface?: string;
  /** Obre la pantalla. Si es baixa en diferit, la promesa acaba quan ja és oberta o ha fallat. */
  open: () => void | Promise<void>;
  close: () => void;
  isOpen: () => boolean;
  /** Pas de dins la pantalla (p. ex. una foto ampliada): mentre n'hi ha un, tornar només tanca aquest. */
  step?: { isOpen: () => boolean; close: () => void };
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
  private readonly rail: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly tabs: HTMLElement;
  /** Secció que ara surt a la fila de pàgines. */
  private shownSection: string | null = null;
  /** Saldo de la barra: el número el posa i l'anima PointsCounter (src/rewards/). */
  readonly pointsEl: HTMLElement;
  private readonly rollEl: HTMLElement;
  private readonly backBtn: HTMLButtonElement;
  private readonly backdrop: HTMLElement;

  private lastCounter = '';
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
    private readonly getCounter: () => string
  ) {
    this.backdrop = document.createElement('div');
    this.backdrop.id = 'ffc-screen-backdrop';
    this.backdrop.addEventListener('click', () => this.back());

    this.nav = document.createElement('nav');
    this.nav.id = 'ffc-nav';
    this.nav.setAttribute('aria-label', 'Menús del joc');
    this.nav.innerHTML = `
      <div class="nav-rail">${MENU_SECTIONS.map(
        (sec) =>
          `<button type="button" class="nav-section" data-section="${sec.id}" data-pages="${sec.pages.map((p) => p.id).join(' ')}" title="${sec.label}${sec.key ? ` (${sec.key})` : ''}">${uiIcon(sec.icon)}<span>${withShortcut(sec.short ?? sec.label, sec.key)}</span></button>`
      ).join('')}</div>
      <div class="nav-head">
        <strong class="nav-title"></strong>
        <div class="nav-tabs"></div>
        <div class="nav-res" title="Punts i fotos"><span class="nav-pts"></span><span class="nav-roll"></span></div>
        <button type="button" class="nav-back"><span class="hud-key">Esc</span><span class="nav-back-lbl"></span></button>
      </div>`;
    this.rail = this.nav.querySelector('.nav-rail') as HTMLElement;
    this.titleEl = this.nav.querySelector('.nav-title') as HTMLElement;
    this.tabs = this.nav.querySelector('.nav-tabs') as HTMLElement;
    this.pointsEl = this.nav.querySelector('.nav-pts') as HTMLElement;
    this.rollEl = this.nav.querySelector('.nav-roll') as HTMLElement;
    this.backBtn = this.nav.querySelector('.nav-back') as HTMLButtonElement;
    this.backBtn.addEventListener('click', () => this.back());
    this.tabs.addEventListener('click', (e) => {
      const id = (e.target as HTMLElement).closest<HTMLElement>('[data-screen]')?.dataset.screen;
      if (!id) return;
      // Prémer la pàgina on ja s'és surt del pas de dins (de la foto ampliada a la graella)
      if (id === this.current && this.screens.get(id)?.step?.isOpen()) this.back();
      else this.open(id);
    });
    this.rail.addEventListener('click', (e) => {
      const id = (e.target as HTMLElement).closest<HTMLElement>('[data-section]')?.dataset.section;
      const section = MENU_SECTIONS.find((sec) => sec.id === id);
      // La primera pàgina disponible: el tutorial en pot tenir alguna de tancada
      const page = section?.pages.find((p) => this.canOpen(p.id));
      if (page) this.open(page.id);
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

    // Re Pàg i Av Pàg recorren totes les pàgines, també des de pantalles que es queden el teclat.
    window.addEventListener(
      'keydown',
      (e) => {
        if ((e.code !== 'PageUp' && e.code !== 'PageDown') || !this.current || this.pending) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        this.step(e.code === 'PageDown' ? 1 : -1);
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
  }

  /** Pàgina següent (1) o anterior (-1) de tot el menú, com el dial d'una càmera. */
  private step(dir: 1 | -1): void {
    const n = MENU_PAGE_IDS.length;
    const from = MENU_PAGE_IDS.indexOf(this.current ?? '');
    for (let i = 1; i < n; i++) {
      const id = MENU_PAGE_IDS[(from + dir * i + n * i) % n];
      if (this.screens.has(id) && this.canOpen(id)) return this.open(id);
    }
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
   * Obre una pantalla i tanca la que hi hagués. Esc tornarà al joc o, amb `keepPrevious`, a la
   * pantalla que ara és oberta.
   */
  open(id: string, keepPrevious = false): void {
    const next = this.screens.get(id);
    if (!next || this.current === id || !this.canOpen(id)) return;
    const prev = this.current;
    this.history = this.historyAfter(prev, id, keepPrevious);
    const leaving = prev ? this.screens.get(prev) : undefined;
    if (leaving && !(leaving.surface && leaving.surface === next.surface)) leaving.close();
    this.show(next);
  }

  /** Tecla directa: obre la pantalla o, si ja hi és, torna al joc. */
  toggle(id: string): void {
    if (this.current === id) this.closeAll();
    else this.open(id);
  }

  /** Tanca la pantalla actual i torna a l'anterior, o al joc si no n'hi havia cap. */
  back(): void {
    const step = this.current ? this.screens.get(this.current)?.step : undefined;
    if (step?.isOpen()) {
      step.close();
      this.refresh();
    } else this.leave();
  }

  private leave(): void {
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
    this.leave();
    for (const s of this.screens.values()) if (s.isOpen()) s.close();
    this.refresh();
  }

  /** Cridat cada fotograma: detecta pantalles obertes o tancades sense passar per aquí. */
  sync(): void {
    if (this.current) {
      const counter = this.getCounter();
      if (this.lastCounter !== counter) this.rollEl.textContent = this.lastCounter = counter;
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
    if (!prev || !keepPrevious) return [];
    return [...this.history, prev].filter((id) => id !== next);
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

  refresh(): void {
    const screen = this.current ? this.screens.get(this.current) : undefined;
    document.body.classList.toggle('ui-open', !!screen);
    document.body.classList.toggle('panel-open', !!screen?.panel);
    if (!screen) return;
    document.body.dataset.screen = screen.id;
    const section = sectionOf(screen.id);
    if (section && section.id !== this.shownSection) this.showSection(section);
    const previous = screen.step?.isOpen() ? screen.id : this.history[this.history.length - 1];
    (this.backBtn.querySelector('.nav-back-lbl') as HTMLElement).textContent = previous ? `Tornar: ${pageLabel(previous)}` : 'Tornar al joc';
    this.nav.setAttribute('aria-label', `Menú: ${menuPath(screen.id)}`);
    this.tabs.querySelectorAll<HTMLElement>('[data-screen]').forEach((tab) => {
      const on = tab.dataset.screen === screen.id;
      tab.classList.toggle('is-on', on);
      if (on) {
        tab.setAttribute('aria-current', 'page');
        tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      } else tab.removeAttribute('aria-current');
    });
  }

  private showSection(section: MenuSection): void {
    this.shownSection = section.id;
    this.titleEl.textContent = section.label;
    this.rail.querySelectorAll<HTMLElement>('[data-section]').forEach((b) => b.classList.toggle('is-on', b.dataset.section === section.id));
    this.tabs.innerHTML = section.pages
      .map(
        (p) =>
          `<button type="button" class="nav-tab" data-screen="${p.id}"${p.key ? ` title="${p.label} (${p.key})"` : ''}>${withShortcut(p.label, p.key)}</button>`
      )
      .join('');
  }
}
