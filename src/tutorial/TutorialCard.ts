/** Missatge del tutorial: només el dibuixa i avisa dels botons. */
import './tutorial.css';

export interface CardButton {
  act: 'primary' | 'bring' | 'show' | 'skip-chapter' | 'skip-all';
  label: string;
  /** Tecla que fa el mateix (a l'ordinador amb el ratolí capturat no es pot clicar). */
  key?: string;
  primary?: boolean;
  onClick: () => void;
}

export interface CardContent {
  kicker: string;
  title: string;
  /** HTML ja segur (textos de TutorialSteps). */
  body: string;
  distance?: string;
  /** Fracció del capítol ja feta, de 0 a 1. */
  progress?: number;
  /** El pas s'acaba de fer: «Fet!» o el resultat. */
  done?: string;
  /** Presentació d'un capítol. */
  intro?: boolean;
  buttons: CardButton[];
  skips: CardButton[];
  /** Torna a ensenyar el missatge sencer (només quan ja s'ha esvaït). */
  show?: CardButton;
}

/**
 * On va el missatge: damunt del cap del protagonista, gran quan surt i petit quan ja s'hi ha posat;
 * en una franja sota la barra dels menús, o al costat del quadre del visor, per no tapar res.
 * Al cap d'uns segons s'esvaeix i només en queda una línia a dalt, al centre (`line`, `line-vf` al visor).
 */
export type CardLayout = 'center' | 'compact' | 'bar' | 'side' | 'line' | 'line-vf';

/** Espai de dalt reservat a la brúixola (px). */
const COMPASS_PX = 58;

export class TutorialCard {
  private readonly el: HTMLDivElement;
  private buttons: CardButton[] = [];
  private lastHtml = '';
  private lastKey = '';
  private nudgeTimer = 0;
  private bottom = 0;

  constructor() {
    this.el = document.createElement('div');
    this.el.id = 'ffc-tutorial';
    this.el.setAttribute('role', 'status');
    this.el.setAttribute('aria-live', 'polite');
    document.body.appendChild(this.el);
    this.el.addEventListener('click', (e) => {
      e.stopPropagation();
      const act = (e.target as HTMLElement).closest<HTMLElement>('[data-tut]')?.dataset.tut;
      if (act) this.press(act);
    });
  }

  /** `resting`: el text ja s'ha llegit; `fading`: s'està esvaint. */
  setRest(resting: boolean, fading: boolean): void {
    this.el.classList.toggle('is-resting', resting);
    this.el.classList.toggle('is-fading', fading);
  }

  setLayout(layout: CardLayout): void {
    if (this.el.dataset.layout !== layout) this.el.dataset.layout = layout;
  }

  /** Vora de baix del missatge (px), sense sortir de la pantalla ni tapar la brúixola. */
  setBottom(y: number): void {
    const min = COMPASS_PX + this.el.offsetHeight;
    const next = Math.round(Math.max(min, Math.min(y, window.innerHeight * 0.75)));
    // Els petits moviments de la càmera no l'han de fer tremolar
    if (Math.abs(next - this.bottom) < 8) return;
    this.bottom = next;
    this.el.style.setProperty('--tut-bottom', `${next}px`);
  }

  has(act: string): boolean {
    return this.buttons.some((b) => b.act === act);
  }

  press(act: string): void {
    this.buttons.find((b) => b.act === act)?.onClick();
  }

  hide(): void {
    this.el.classList.remove('is-open');
    document.body.classList.remove('tut-on');
    this.buttons = [];
    this.lastHtml = this.lastKey = '';
  }

  /** Recorda que primer toca el pas actual. */
  nudge(text = 'Primer acaba aquest pas, o salta el capítol.'): void {
    const note = this.el.querySelector('.tut-note');
    if (note) note.textContent = text;
    this.el.classList.remove('is-nudged');
    void this.el.offsetWidth; // torna a començar l'animació
    this.el.classList.add('is-nudged');
    window.clearTimeout(this.nudgeTimer);
    this.nudgeTimer = window.setTimeout(() => this.el.classList.remove('is-nudged'), 2600);
  }

  render(c: CardContent): void {
    this.buttons = [...(c.show ? [c.show] : []), ...c.buttons, ...c.skips];
    const btn = (b: CardButton, cls: string): string =>
      `<button type="button" class="${cls}${b.primary ? ' is-primary' : ''}" data-tut="${b.act}">${b.label}${b.key ? ` <kbd>${b.key}</kbd>` : ''}</button>`;
    const html = `
      <div class="tut-kicker">${c.kicker}</div>
      <div class="tut-main">
        <h3>${c.done ? '<span class="tut-check">✓</span> ' + c.done : c.title}</h3>
        <p>${c.done ? '' : `<span class="tut-body">${c.body.replace(/(<kbd>[^<]*<\/kbd>[.,:;)])/g, '<span class="tut-key">$1</span>')}</span>`}${c.distance && !c.done ? ` <span class="tut-dist"></span>` : ''}</p>
      </div>
      <div class="tut-note"></div>
      <div class="tut-actions">${c.show ? btn(c.show, 'tut-skip tut-show') : ''}${c.buttons.map((b) => btn(b, 'tut-btn')).join('')}<span class="tut-skips">${c.skips.map((b) => btn(b, 'tut-skip')).join('')}</span></div>
      ${c.progress === undefined ? '' : `<div class="tut-bar"><i style="width:${Math.round(c.progress * 100)}%"></i></div>`}`;
    if (html !== this.lastHtml) {
      this.lastHtml = html;
      this.el.innerHTML = html;
    }
    // La distància canvia sovint: només se'n toca el text
    const dist = this.el.querySelector('.tut-dist');
    if (dist && c.distance && dist.textContent !== c.distance) dist.textContent = c.distance;

    const key = `${c.kicker}|${c.title}`;
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.el.classList.remove('is-new');
      void this.el.offsetWidth;
      this.el.classList.add('is-new');
    }
    this.el.classList.toggle('is-done', !!c.done);
    this.el.classList.toggle('is-intro', !!c.intro);
    this.el.classList.add('is-open');
    document.body.classList.add('tut-on');
  }
}
