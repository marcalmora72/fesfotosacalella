/** Targeta de l'objectiu actiu (dalt a l'esquerra): un sol pas, el següent, i la distància. */
import { formatMeters } from '../ui/hud/GoalPin';

/** El que surt mentre dura el recordatori: el text de l'encàrrec i què hi falta. */
export interface MissionCardDetail {
  /** Nom de l'encàrrec, si la targeta parla d'una altra cosa (un lloc marcat, o cap en curs). */
  title: string;
  brief: string;
  shots: { label: string; done: boolean }[];
  note: string;
}

export interface MissionCardView {
  title: string;
  step: string;
  /** Metres fins on toca anar, o null si ja hi és. */
  distanceM: number | null;
}

export class MissionCard {
  private readonly el = document.createElement('button');
  private readonly title = document.createElement('small');
  private readonly step = document.createElement('strong');
  private readonly distance = document.createElement('span');
  private readonly more = document.createElement('div');
  private moreKey = '';

  /** `onRemind`: tocar la targeta fa el mateix que la tecla de recordatori (al mòbil no n'hi ha). */
  constructor(parent: HTMLElement, onRemind: () => void) {
    this.el.type = 'button';
    this.el.className = 'hud-mission glass';
    this.el.title = 'Recorda’m l’encàrrec i on he d’anar (R)';
    this.step.setAttribute('aria-live', 'polite');
    const key = document.createElement('kbd');
    key.className = 'hud-key';
    key.textContent = 'R';
    this.more.className = 'hud-mission-more';
    this.el.append(this.title, key, this.step, this.distance, this.more);
    this.el.addEventListener('click', () => {
      this.el.blur(); // si no, l'espai de saltar la tornaria a prémer
      onRemind();
    });
    parent.appendChild(this.el);
  }

  /** Es ressalta mentre dura el recordatori i, si hi ha encàrrec, s'obre amb el que falta. */
  setReminding(on: boolean, detail: MissionCardDetail | null): void {
    this.el.classList.toggle('is-remind', on);
    this.el.classList.toggle('has-more', on && !!detail);
    if (!on || !detail) return;
    const key = JSON.stringify(detail);
    if (key === this.moreKey) return;
    this.moreKey = key;
    const part = (tag: string, text: string): HTMLElement => {
      const el = document.createElement(tag);
      el.textContent = text;
      return el;
    };
    const shots = detail.shots.map(({ label, done }) => {
      const row = document.createElement('span');
      row.classList.toggle('is-done', done);
      row.append(part('i', done ? '✓' : ''), label);
      return row;
    });
    this.more.replaceChildren(
      ...(detail.title ? [part('b', detail.title)] : []),
      part('span', detail.brief),
      ...shots,
      ...(detail.note ? [part('em', detail.note)] : [])
    );
  }

  update(view: MissionCardView | null): void {
    this.el.classList.toggle('is-on', !!view);
    if (!view) return;
    const set = (el: HTMLElement, text: string): boolean => {
      if (el.textContent === text) return false;
      el.textContent = text;
      return true;
    };
    set(this.title, view.title);
    if (set(this.step, view.step)) {
      this.el.classList.remove('is-new');
      void this.el.offsetWidth; // torna a començar l'animació
      this.el.classList.add('is-new');
    }
    const m = view.distanceM;
    set(this.distance, m === null ? '' : formatMeters(m));
  }
}
