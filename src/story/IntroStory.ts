/**
 * IntroStory — Pantalla de càrrega amb la història «L'última foto».
 *
 * - Primera vegada: la història es llegeix al ritme del jugador mentre la ciutat es descarrega.
 *   Si la càrrega acaba abans, espera; si acaba després, es veu el progrés normal.
 * - Següents càrregues: només una frase, i un botó per rellegir-la.
 * - No endarrereix res: la descàrrega continua per sota, també amb el joc ja preparat.
 * - Mentre és visible, el teclat i el ratolí no arriben al joc.
 */
import './story.css';
import { StoryBackdrop } from './StoryBackdrop';
import { GAME_VERSION_TEXT } from '../gameVersion';
import { STORY_PAGES, STORY_REMINDERS, STORY_TITLE } from './introText';

const SEEN_KEY = 'ffc_intro_v1';
/** El negatiu té 24 fotogrames; l'últim sempre queda buit, com el de l'àvia. */
const FRAMES = 24;
const GAME_EVENTS = ['pointerdown', 'pointerup', 'pointermove', 'mousedown', 'mouseup', 'click', 'wheel', 'touchstart', 'touchmove', 'touchend', 'contextmenu'];

function readSeen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) !== null;
  } catch {
    return false;
  }
}

function writeSeen(): void {
  try {
    localStorage.setItem(SEEN_KEY, '1');
  } catch {
    // Sense emmagatzematge (mode privat): la història tornarà a sortir, res més.
  }
}

class IntroStory {
  private readonly root = document.getElementById('ffc-preload');
  private readonly story = document.createElement('section');
  private backdrop: StoryBackdrop | null = null;
  private readonly frames: HTMLElement[] = [];
  private page = 0;
  private reading = false;
  private loaded = false;
  private visible = true;
  private waiting: (() => void)[] = [];

  constructor() {
    const root = this.root;
    if (!root) {
      this.visible = false;
      return;
    }
    const strip = root.querySelector('#ffc-preload-strip');
    for (let i = 0; strip && i < FRAMES; i += 1) {
      const frame = document.createElement('i');
      strip.appendChild(frame);
      this.frames.push(frame);
    }
    this.story.className = 'story';
    this.story.setAttribute('aria-label', STORY_TITLE);
    this.story.innerHTML = `
      <header><div class="story-title"><h1></h1><small>${GAME_VERSION_TEXT}</small></div><button type="button" class="story-skip">Saltar</button></header>
      <div class="story-page" aria-live="polite"></div>
      <footer><button type="button" class="story-prev">Enrere</button><span class="story-count"></span><button type="button" class="story-next"></button></footer>`;
    this.story.querySelector('h1')!.textContent = STORY_TITLE;
    root.prepend(this.story);
    this.backdrop = new StoryBackdrop(root);

    const reminder = root.querySelector('#ffc-preload-reminder');
    if (reminder) reminder.textContent = STORY_REMINDERS[Math.floor(Math.random() * STORY_REMINDERS.length)];

    this.story.querySelector('.story-skip')!.addEventListener('click', () => this.stopReading());
    this.story.querySelector('.story-prev')!.addEventListener('click', () => this.go(-1));
    this.story.querySelector('.story-next')!.addEventListener('click', () => this.go(1));
    root.querySelector('#ffc-preload-read')?.addEventListener('click', () => this.startReading());
    for (const type of GAME_EVENTS) root.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
    window.addEventListener('keydown', this.onKey, { capture: true });
    window.addEventListener('keyup', this.onKey, { capture: true });
  }

  /** Obre la història si és la primera vegada; si no, deixa la càrrega breu. */
  begin(): void {
    this.backdrop?.start();
    if (this.root && !readSeen()) this.startReading();
  }

  setProgress(percent: number): void {
    const lit = Math.round((percent / 100) * (FRAMES - 1));
    this.frames.forEach((frame, i) => frame.classList.toggle('is-on', i < lit));
  }

  /** El joc ja és a punt. Es resol quan la pantalla ha marxat (de seguida si ningú no llegeix). */
  finish(): Promise<void> {
    this.loaded = true;
    return this.closeWhenRead();
  }

  replay(): Promise<void> {
    if (!this.root) return Promise.resolve();
    this.visible = true;
    this.root.classList.remove('is-done');
    this.backdrop?.start();
    this.startReading();
    return this.closeWhenRead();
  }

  /** Treu la pantalla passi el que passi (error d'arrencada). */
  abort(): void {
    this.reading = false;
    this.close();
  }

  private closeWhenRead(): Promise<void> {
    return new Promise((resolve) => {
      this.waiting.push(resolve);
      this.closeIfReady();
    });
  }

  private closeIfReady(): void {
    if (this.loaded && !this.reading) this.close();
  }

  private close(): void {
    this.visible = false;
    this.backdrop?.stop();
    if (this.root?.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    this.root?.classList.add('is-done');
    for (const resolve of this.waiting.splice(0)) resolve();
  }

  private startReading(): void {
    this.reading = true;
    this.page = 0;
    this.root?.classList.add('is-reading');
    this.render();
  }

  private stopReading(): void {
    this.reading = false;
    writeSeen();
    this.closeIfReady();
    // Si ja ha marxat, es conserva l'aspecte mentre s'esvaeix.
    if (this.visible) this.root?.classList.remove('is-reading');
  }

  private go(step: number): void {
    const next = this.page + step;
    if (next < 0) return;
    if (next >= STORY_PAGES.length) {
      this.stopReading();
      return;
    }
    this.page = next;
    this.render();
  }

  private render(): void {
    const page = document.createElement('div');
    for (const line of STORY_PAGES[this.page]) {
      const p = document.createElement('p');
      if (line.kind) p.className = `is-${line.kind}`;
      // Uneix guions i guionets amb la paraula següent: ni «Foto-/Film» ni «—/dius tu» en dues ratlles
      p.textContent = line.text.replace(/[-—](?=\p{L})/gu, '$&\u2060');
      page.appendChild(p);
    }
    this.story.querySelector('.story-page')!.replaceChildren(page);
    this.story.querySelector('.story-count')!.textContent = `${this.page + 1} de ${STORY_PAGES.length}`;
    this.story.querySelector<HTMLButtonElement>('.story-prev')!.disabled = this.page === 0;
    this.story.querySelector('.story-next')!.textContent = this.page === STORY_PAGES.length - 1 ? 'Entrar a Calella' : 'Continuar';
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    if (!this.visible) return;
    e.stopImmediatePropagation();
    if (e.type !== 'keydown' || e.repeat || !this.reading || e.ctrlKey || e.metaKey || e.altKey) return;
    // Amb un botó enfocat, Enter i Espai ja el premen.
    const onButton = e.target instanceof HTMLButtonElement && (e.code === 'Enter' || e.code === 'Space');
    if (onButton) return;
    if (e.code === 'Enter' || e.code === 'Space' || e.code === 'ArrowRight') this.go(1);
    else if (e.code === 'ArrowLeft') this.go(-1);
    else if (e.code === 'Escape') this.stopReading();
    else return;
    e.preventDefault();
  };
}

export const introStory = new IntroStory();

/** Torna a ensenyar la història des del joc. Es resol quan s'acaba o se salta. */
export const replayStory = (): Promise<void> => introStory.replay();
