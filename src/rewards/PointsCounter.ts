import './rewards.css';

/**
 * Comptador de punts animat. El saldo real ja és desat quan arriba aquí: només puja el número
 * que es veu, amb un clic per pas i un «+72» que s'esvaeix a sota.
 *
 * S'alimenta de `ProfileStore.onTicketsChange`, de manera que qualsevol cobrament (entrega, missió,
 * pràctica del curs…) l'engega sol. Si en arriba un altre a mitja pujada, continua des del número
 * que es veu cap al saldo nou. Les despeses baixen de cop i sense so.
 */
export const POINTS_TUNING = {
  /** Durada de la pujada (s): la mínima per a premis petits i la màxima a partir de `bigPrize`. */
  minSec: 0.8,
  maxSec: 1.5,
  bigPrize: 150,
  /** Temps mínim entre dos clics (ms), perquè un premi gran no sigui estrident. */
  tickGapMs: 65,
};

export interface PointsSound {
  /** `progress` 0..1 dins la pujada; `size` 0..1 segons l'import. */
  tick(progress: number, size: number): void;
  end(size: number): void;
}

interface PointsView {
  host: HTMLElement;
  num: HTMLElement;
  gain: HTMLElement;
}

/** Mida del premi, de 0 a 1. */
export const prizeSize = (amount: number): number => Math.min(1, Math.max(0, amount / POINTS_TUNING.bigPrize));

export const rollSeconds = (amount: number): number =>
  POINTS_TUNING.minSec + (POINTS_TUNING.maxSec - POINTS_TUNING.minSec) * prizeSize(amount);

/** Frena una mica al final, perquè es vegin passar els últims números. */
const easeOut = (t: number): number => 1 - (1 - t) ** 1.8;

export class PointsCounter {
  private readonly views: PointsView[] = [];
  private shown: number;
  private target: number;
  private from = 0;
  private startAt = 0;
  private durationMs = 0;
  /** Suma dels cobraments de la pujada en curs (el «+72»). */
  private gained = 0;
  /** Progrés del so: si arriba un altre cobrament a mitja pujada, el to continua i no torna a baixar. */
  private pitch = 0;
  private pitchFrom = 0;
  private lastTickAt = -Infinity;
  private raf = 0;
  private gainTimer = 0;

  constructor(
    initial: number,
    private readonly sound: PointsSound
  ) {
    this.shown = this.target = initial;
  }

  /** Mostra el saldo dins `host`, que ha de ser un element fix (no es torna a crear). `unit`: què hi diu al costat. */
  mount(host: HTMLElement, unit = ' punts'): void {
    host.classList.add('pts');
    host.innerHTML = `<span class="pts-num"></span>${unit}<span class="pts-gain" aria-hidden="true"></span>`;
    this.views.push({
      host,
      num: host.querySelector('.pts-num') as HTMLElement,
      gain: host.querySelector('.pts-gain') as HTMLElement,
    });
    this.paint();
  }

  isRolling(): boolean {
    return this.raf !== 0;
  }

  /** Saldo nou i diferència amb l'anterior, tal com els dona ProfileStore. */
  update(total: number, delta: number): void {
    this.target = total;
    if (delta <= 0 || total <= this.shown) {
      this.stop();
      this.shown = total;
      this.paint();
      if (delta < 0) this.showSpent();
      return;
    }
    this.gained = (this.isRolling() ? this.gained : 0) + delta;
    this.pitchFrom = this.isRolling() ? this.pitch : 0;
    this.from = this.shown;
    this.startAt = performance.now();
    this.durationMs = rollSeconds(total - this.shown) * 1000;
    this.showGain();
    for (const v of this.views) v.host.classList.add('is-rolling');
    if (!this.raf) this.raf = requestAnimationFrame(this.step);
  }

  private readonly step = (): void => {
    const now = performance.now();
    const t = Math.min(1, (now - this.startAt) / this.durationMs);
    const next = t >= 1 ? this.target : Math.floor(this.from + (this.target - this.from) * easeOut(t));
    if (next !== this.shown) {
      this.shown = next;
      this.paint();
      if (t < 1 && now - this.lastTickAt >= POINTS_TUNING.tickGapMs) {
        this.lastTickAt = now;
        this.pitch = this.pitchFrom + (1 - this.pitchFrom) * t;
        this.sound.tick(this.pitch, prizeSize(this.gained));
      }
    }
    if (t < 1) {
      this.raf = requestAnimationFrame(this.step);
      return;
    }
    this.sound.end(prizeSize(this.gained));
    this.stop();
  };

  private stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.gained = 0;
    for (const v of this.views) v.host.classList.remove('is-rolling');
  }

  /** Una despesa: el número s'encongeix i torna. Amb el marcador amagat, s'espera a tornar-se a veure. */
  private showSpent(): void {
    for (const { num } of this.views) {
      num.classList.remove('is-spent');
      void num.offsetWidth; // torna a començar l'animació
      num.classList.add('is-spent');
      num.addEventListener('animationend', () => num.classList.remove('is-spent'), { once: true });
    }
  }

  private paint(): void {
    for (const v of this.views) v.num.textContent = String(this.shown);
  }

  private showGain(): void {
    for (const v of this.views) {
      v.gain.textContent = `+${this.gained}`;
      v.gain.classList.remove('is-on');
      void v.gain.offsetWidth; // torna a començar l'animació
      v.gain.classList.add('is-on');
    }
    // Sense la classe, un marcador que ara és amagat no repetiria l'animació en tornar-se a veure
    window.clearTimeout(this.gainTimer);
    this.gainTimer = window.setTimeout(() => {
      for (const v of this.views) v.gain.classList.remove('is-on');
    }, this.durationMs + 900);
    for (const v of this.views) v.host.style.setProperty('--pts-ms', `${this.durationMs + 800}ms`);
  }
}
