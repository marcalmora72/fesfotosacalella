/**
 * Marcador del carrer: un sol tauler amb els punts, les fotos fetes, els quilòmetres i les medalles, i a
 * sota la càmera, els disparos i el temps. Cada número creix i torna a la seva mida quan canvia; els
 * punts els porta PointsCounter (src/rewards/), que ja té la seva animació i el seu so.
 */
import './scoreboard.css';
import { uiIcon } from '../icons';
import { formatKm } from '../../mobility/MobilityModes';

export interface ScoreValues {
  /** Fotos fetes: les lliurades i les que encara es porten a sobre. */
  photos: number;
  /** Metres fets a peu, en patinet i en bici. */
  meters: number;
  medals: number;
}

type ScoreId = 'photos' | 'km' | 'medals';

const cell = (id: string, icon: string, label: string, title: string, tag = 'div'): string =>
  `<${tag} class="score-cell" data-score="${id}" title="${title}"${tag === 'button' ? ' type="button" tabindex="-1"' : ''}><i>${uiIcon(icon)}</i><b class="score-num"></b><small>${label}</small></${tag}>`;

export const scoreBoardHtml = `<div class="score-row">
  ${cell('points', 'points', 'Punts', 'Punts per gastar a l’Associació FFC')}
  ${cell('photos', 'photos', 'Fotos', 'Fotos fetes: lliurades i per lliurar')}
  ${cell('km', 'distance', 'Km', 'Quilòmetres fets a peu, en patinet i en bici')}
  ${cell('medals', 'medal', 'Medalles', 'Medalles i emblemes. Toca per veure-les', 'button')}
</div>`;

export class ScoreBoard {
  /** On PointsCounter posa els punts. */
  readonly pointsEl: HTMLElement;
  private readonly nums: Record<ScoreId, HTMLElement>;
  private readonly shown: Partial<Record<ScoreId, number>> = {};

  constructor(root: HTMLElement, onOpenMedals: () => void) {
    const num = (id: string) => root.querySelector(`[data-score="${id}"] .score-num`) as HTMLElement;
    this.pointsEl = num('points');
    this.nums = { photos: num('photos'), km: num('km'), medals: num('medals') };
    for (const el of Object.values(this.nums)) {
      // Es treu en acabar: si no, es repetiria cada cop que el HUD es torna a veure
      el.addEventListener('animationend', () => el.classList.remove('is-up', 'is-down'));
    }
    const medals = root.querySelector('[data-score="medals"]') as HTMLButtonElement;
    medals.addEventListener('click', () => {
      medals.blur(); // si no, l'espai de saltar el tornaria a prémer
      onOpenMedals();
    });
  }

  set(v: ScoreValues): void {
    this.put('photos', v.photos, String(v.photos));
    this.put('km', Math.floor(v.meters / 100), formatKm(Math.floor(v.meters / 100) * 100).replace(' km', ''));
    this.put('medals', v.medals, String(v.medals));
  }

  /** Amb el HUD amagat (visor, menús) l'animació s'espera i surt en tornar al carrer. */
  private put(id: ScoreId, value: number, text: string): void {
    const before = this.shown[id];
    if (before === value) return;
    this.shown[id] = value;
    const el = this.nums[id];
    el.textContent = text;
    if (before === undefined) return;
    el.classList.remove('is-up', 'is-down');
    void el.offsetWidth; // torna a començar l'animació
    el.classList.add(value > before ? 'is-up' : 'is-down');
  }
}
