/**
 * Pantalla d'inici: «Tutorial» (llista de capítols) o «Jugar» (la partida, sense guia ni bloquejos).
 * Mentre és oberta, el joc no rep cap tecla.
 */
import type { TutorialController } from '../tutorial/TutorialController';
import { LITE_URL } from '../story/LiteOffer';
import { uiIcon } from './icons';

const STATUS_LABEL = { pending: 'Per fer', done: '✓ Fet', skipped: 'Saltat' } as const;

/** Llista de capítols amb el seu estat: la fan servir la pantalla d'inici i el Quadern. */
export function chapterListHtml(tutorial: TutorialController): string {
  const resume = tutorial.getResume();
  const items = tutorial.getChapters().map((c, i) => {
    const status = tutorial.getStatus(c.id);
    const here = resume?.chapter.id === c.id && status === 'pending';
    return `<li><button type="button" class="${here ? 'is-resume' : `is-${status}`}" data-chapter="${c.id}" ${here ? 'data-resume-chapter' : ''}>
      ${uiIcon(c.icon)}<span><strong>${i + 1}. ${c.title}</strong><small>${c.summary}</small></span>
      <em>${here ? (resume.step > 0 ? `Continuar · pas ${resume.step + 1}` : 'Continuar') : STATUS_LABEL[status]}</em>
    </button></li>`;
  });
  return `<ol class="tut-chapters">${items.join('')}</ol>`;
}

export function bindChapterList(root: HTMLElement, tutorial: TutorialController, beforeStart: () => void): void {
  root.querySelectorAll<HTMLButtonElement>('[data-chapter]').forEach((b) =>
    b.addEventListener('click', () => {
      beforeStart();
      if (b.dataset.resumeChapter !== undefined) tutorial.resume();
      else tutorial.start(b.dataset.chapter!);
    })
  );
}

export class StartScreen {
  private readonly el = document.createElement('div');

  constructor() {
    this.el.id = 'ffc-start';
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', 'Inici');
    document.body.appendChild(this.el);
    window.addEventListener(
      'keydown',
      (e) => {
        if (!this.isOpen()) return;
        e.stopImmediatePropagation();
        if (e.code === 'Escape') this.el.querySelector<HTMLElement>('[data-start="back"]')?.click();
      },
      { capture: true }
    );
  }

  isOpen(): boolean {
    return this.el.classList.contains('is-open');
  }

  /** `savedGame`: resum de la partida desada, o null si és nova. */
  open(tutorial: TutorialController, savedGame: string | null): void {
    this.el.classList.add('is-open');
    document.body.classList.add('start-open');
    this.renderHome(tutorial, savedGame);
  }

  private close(): void {
    this.el.classList.remove('is-open');
    document.body.classList.remove('start-open');
  }

  private renderHome(tutorial: TutorialController, savedGame: string | null): void {
    const resume = tutorial.getResume();
    const newcomer = !savedGame || !!resume;
    this.el.innerHTML = `<div class="start-box">
      <h1>Foto-Film Calella 3D</h1>
      <div class="start-options">
        <button type="button" class="start-option ${newcomer ? 'is-primary' : ''}" data-start="tutorial">${uiIcon('notebook')}
          <strong>Tutorial</strong><span>${resume ? `Continua: capítol ${resume.number}, «${resume.chapter.title}».` : 'Cinc capítols curts. Aprens a jugar pas a pas.'}</span></button>
        <button type="button" class="start-option ${newcomer ? '' : 'is-primary'}" data-start="play">${uiIcon('photo')}
          <strong>Jugar</strong><span>${savedGame ? `Continua la teva partida: ${savedGame}.` : 'Tota Calella oberta, sense guia.'}</span></button>
      </div>
      <a class="start-lite" href="${LITE_URL}">Prefereixo la versió lite: vuit reptes curts</a></div>`;
    this.el.querySelector('[data-start="play"]')?.addEventListener('click', () => this.close());
    this.el.querySelector('[data-start="tutorial"]')?.addEventListener('click', () => this.renderChapters(tutorial, savedGame));
    this.el.querySelector<HTMLElement>('.is-primary')?.focus({ preventScroll: true });
  }

  private renderChapters(tutorial: TutorialController, savedGame: string | null): void {
    this.el.innerHTML = `<div class="start-box"><div class="start-list">
      <header><h2>Per quin capítol comences?</h2><button type="button" class="start-back" data-start="back">Enrere</button></header>
      ${chapterListHtml(tutorial)}</div></div>`;
    bindChapterList(this.el, tutorial, () => this.close());
    this.el.querySelector('[data-start="back"]')?.addEventListener('click', () => this.renderHome(tutorial, savedGame));
    this.el.querySelector<HTMLElement>('.is-resume, .is-pending, [data-chapter]')?.focus({ preventScroll: true });
  }
}
