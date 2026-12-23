/** Targeta de l'objectiu actiu (dalt a l'esquerra): un sol pas, el següent, i la distància. */
export interface MissionCardView {
  title: string;
  step: string;
  /** Metres fins on toca anar, o null si ja hi és. */
  distanceM: number | null;
}

export class MissionCard {
  private readonly el = document.createElement('div');
  private readonly title = document.createElement('small');
  private readonly step = document.createElement('strong');
  private readonly distance = document.createElement('span');

  constructor(parent: HTMLElement) {
    this.el.className = 'hud-mission glass';
    this.el.setAttribute('role', 'status');
    this.el.append(this.title, this.step, this.distance);
    parent.appendChild(this.el);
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
    set(this.distance, m === null ? '' : m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(m)} m`);
  }
}
