/** Targeta de l'objectiu actiu (dalt a l'esquerra): un sol pas, el següent, i la distància. */
import { formatMeters } from '../ui/hud/GoalPin';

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

  /** `onRemind`: tocar la targeta fa el mateix que la tecla de recordatori (al mòbil no n'hi ha). */
  constructor(parent: HTMLElement, onRemind: () => void) {
    this.el.type = 'button';
    this.el.className = 'hud-mission glass';
    this.el.title = 'Recorda’m on he d’anar (R)';
    this.step.setAttribute('aria-live', 'polite');
    const key = document.createElement('kbd');
    key.className = 'hud-key';
    key.textContent = 'R';
    this.el.append(this.title, key, this.step, this.distance);
    this.el.addEventListener('click', () => {
      this.el.blur(); // si no, l'espai de saltar la tornaria a prémer
      onRemind();
    });
    parent.appendChild(this.el);
  }

  /** Es ressalta mentre dura el recordatori. */
  setReminding(on: boolean): void {
    this.el.classList.toggle('is-remind', on);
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
