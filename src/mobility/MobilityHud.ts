import './mobility-hud.css';
import type { MotionState, PlayerController } from '../PlayerController';
import { SKILL_MAX_LEVEL } from '../skills/SkillLogic';
import type { TravelDistances } from '../progression/ProgressionStore';
import { MOBILITY_MODES, formatKm, type MobilityMode } from './MobilityModes';

/**
 * HUD de desplaçament que només surt quan cal: una pastilla amb el mode actiu, a baix a
 * l'esquerra, i un recordatori per baixar i fer la foto, a baix a la dreta. Viu dins
 * #ffc-hud, així que s'amaga amb la resta de la interfície.
 */

const PILL_SEC = 2.6;
/** Córrer és un gest constant: la pastilla «Corrent» no es repeteix fins passat aquest temps. */
const RUN_PILL_COOLDOWN_SEC = 25;
const RUN_HOLD_SEC = 0.35;
const REMINDER_SEC = 4;
const REMINDER_COOLDOWN_SEC = 25;
const REMINDER_PERIOD_SEC = 0.25;
/** Distància (m) a un lloc del catàleg per recordar que s'hi pot baixar. */
const PLACE_DISTANCE_M = 32;
/** Amplada lliure (m) d'un carrer que es considera estretíssim. */
const NARROW_WIDTH_M = 5;

const svg = (d: string): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONS: Record<MobilityMode, string> = {
  a_peu: svg('<circle cx="12.5" cy="4" r="1.9"/><path d="M12 8.5l-.8 5.5 3 3 .8 4.5M11.2 14l-1.4 4-2.3 3.5M12 8.5l-3.2 1.8-.8 3M12 8.5l2.4 3 2.6 1"/>'),
  corrent: svg('<circle cx="15" cy="4" r="1.9"/><path d="M13.5 8.5l-3 5 3.5 2.5-1 5.5M10.5 13.5l-2 3.5H4M13.5 8.5l-4-.5-2.5 3M13.5 8.5l2.5 3 3.5-.5M2.5 7h3M1.5 10.5h3"/>'),
  patinet: svg('<circle cx="6" cy="19" r="2"/><circle cx="18.5" cy="19" r="2"/><path d="M8 18.5h7l1.5-1.5L14 4h-3.5"/>'),
  bici: svg('<circle cx="5.5" cy="16" r="3.7"/><circle cx="18.5" cy="16" r="3.7"/><path d="M5.5 16l4-7h5.5l3.5 7M9.5 9l3 7 2.5-7M8 6.5h3M15 9l-1-3h2.5"/>'),
};
const SKATE_ICON = svg('<path d="M2.5 9.5q1.5 2.5 4 2.5h11q2.5 0 4-2.5"/><circle cx="7.5" cy="15.5" r="1.8"/><circle cx="16.5" cy="15.5" r="1.8"/>');

export interface MobilityHudOptions {
  root: HTMLElement;
  player: PlayerController;
  getSkillLevel: () => number;
  /** Metres acumulats de cada manera de desplaçar-se. */
  getDistances: () => TravelDistances;
  /** Lloc del catàleg més proper dins d'una distància, o null. */
  nearestPlace: (x: number, z: number, dist: number) => { id: string } | null;
  isBlocked: (x: number, z: number) => boolean;
  /** Baixa del vehicle i obre el visor. */
  onDismount: () => void;
}

export class MobilityHud {
  private readonly pill = document.createElement('div');
  private readonly reminder = document.createElement('button');
  private pillLeft = 0;
  private reminderLeft = 0;
  private reminderCooldown = 0;
  private reminderAccum = 0;
  private lastReason = '';
  private runHeld = 0;
  private runCooldown = 0;
  private narrowFor = 0;
  /** Canvi fet amb una pantalla oberta: la pastilla surt quan es tanca. */
  private pending: MobilityMode | null = null;

  constructor(private readonly opts: MobilityHudOptions) {
    this.pill.className = 'mob-pill glass';
    this.pill.setAttribute('role', 'status');
    this.reminder.type = 'button';
    this.reminder.className = 'mob-reminder glass';
    this.reminder.tabIndex = -1;
    this.reminder.addEventListener('click', () => opts.onDismount());
    opts.root.append(this.pill, this.reminder);
    opts.player.addMobilityListener((mode, reason) => {
      if (reason !== 'photo_dismount' && reason !== 'parked') this.pending = mode;
    });
  }

  /** `quiet`: tutorial, interior, visor o una pantalla oberta. */
  update(deltaSec: number, state: { quiet: boolean; covered: boolean }): void {
    const m = this.opts.player.getMotionState();
    if (this.pending && !state.covered) {
      this.showPill(this.pending);
      this.pending = null;
    }
    this.updateRunPill(m, deltaSec, state.covered);
    if (this.pillLeft > 0) {
      this.pillLeft -= deltaSec;
      if (this.pillLeft <= 0) this.pill.classList.remove('is-on');
    }
    this.updateReminder(m, deltaSec, state.quiet || state.covered);
  }

  private updateRunPill(m: MotionState, deltaSec: number, covered: boolean): void {
    this.runCooldown = Math.max(0, this.runCooldown - deltaSec);
    this.runHeld = m.running && m.mode === 'a_peu' ? this.runHeld + deltaSec : 0;
    if (covered || this.runHeld < RUN_HOLD_SEC || this.runCooldown > 0) return;
    this.runCooldown = RUN_PILL_COOLDOWN_SEC;
    this.showPill('corrent');
  }

  private showPill(mode: MobilityMode): void {
    const cfg = this.opts.player.getMobilityConfig(mode);
    const level = this.opts.getSkillLevel();
    const pips = Array.from({ length: SKILL_MAX_LEVEL }, (_, i) => `<i class="${i < level ? 'is-on' : ''}"></i>`).join('');
    const km = formatKm(this.opts.getDistances()[mode === 'corrent' ? 'a_peu' : mode]);
    const detail = cfg.isVehicle
      ? `<small>Ciclista Urbà <b>${level}</b>/${SKILL_MAX_LEVEL} <span class="mob-pips">${pips}</span> · <b>${km}</b></small>`
      : `<small><b>${km}</b> fets a peu</small>`;
    this.pill.innerHTML = `<span class="mob-ico">${mobilityIcon(this.opts.player)}</span><span class="mob-txt"><strong>${cfg.label}</strong>${detail}</span>`;
    this.pill.classList.remove('is-on');
    void this.pill.offsetWidth; // torna a començar l'animació d'entrada
    this.pill.classList.add('is-on');
    this.pillLeft = PILL_SEC;
  }

  private updateReminder(m: MotionState, deltaSec: number, quiet: boolean): void {
    this.reminderCooldown = Math.max(0, this.reminderCooldown - deltaSec);
    const riding = MOBILITY_MODES[m.mode].isVehicle;
    if (this.reminderLeft > 0) {
      this.reminderLeft -= deltaSec;
      if (this.reminderLeft <= 0 || !riding || quiet) this.hideReminder();
      return;
    }
    if (!riding || quiet) {
      this.lastReason = '';
      this.narrowFor = 0;
      return;
    }
    this.reminderAccum += deltaSec;
    if (this.reminderAccum < REMINDER_PERIOD_SEC) return;
    this.reminderAccum = 0;
    const { x, z } = this.opts.player.position;
    const place = this.opts.nearestPlace(x, z, PLACE_DISTANCE_M);
    this.narrowFor = this.isNarrow(x, z) ? this.narrowFor + REMINDER_PERIOD_SEC : 0;
    const reason = place ? place.id : this.narrowFor >= 0.75 ? 'estret' : '';
    if (!reason) {
      this.lastReason = '';
      return;
    }
    if (reason === this.lastReason || this.reminderCooldown > 0) return;
    this.lastReason = reason;
    this.showReminder(place ? 'Baixa i fes la foto' : 'Carrer estret: baixa i fes la foto');
  }

  private showReminder(text: string): void {
    this.reminder.innerHTML = `<span class="hud-key">F</span><span>${text}</span>`;
    this.reminder.classList.add('is-on');
    this.reminderLeft = REMINDER_SEC;
    this.reminderCooldown = REMINDER_COOLDOWN_SEC;
  }

  private hideReminder(): void {
    this.reminderLeft = 0;
    this.reminder.classList.remove('is-on');
  }

  /** Amplada lliure de paret a paret, perpendicular a la marxa. */
  private isNarrow(x: number, z: number): boolean {
    const yaw = this.opts.player.avatarGroup.rotation.y;
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    let width = 0;
    for (const side of [1, -1]) {
      let d = 0;
      while (d < NARROW_WIDTH_M && !this.opts.isBlocked(x + rx * d * side, z + rz * d * side)) d += 0.5;
      width += d;
    }
    return width <= NARROW_WIDTH_M;
  }
}

/** Icona de línia de com es va ara (la mateixa a la pastilla i al botó tàctil). */
export function mobilityIcon(player: PlayerController): string {
  const mode = player.getMobilityMode();
  return mode === 'patinet' && player.getMobilityConfig().canJump ? SKATE_ICON : ICONS[mode];
}
