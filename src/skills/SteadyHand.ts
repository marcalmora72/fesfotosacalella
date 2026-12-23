/** Pols Ferm al visor: balanceig suau amb els teleobjectius i barra d'estabilitat per a tothom. */
import './skills.css';
import type * as THREE from 'three';
import type { LensId } from '../types';
import type { ViewfinderRect } from '../CameraSystem';
import { STEADY_HAND_REDUCTION } from './SkillLogic';

export const SWAY_TUNING = {
  /** Distància focal (mm) a partir de la qual la mà es nota. */
  minLensMm: 85,
  /** Amplitud màxima (graus) dret i quiet, al nivell 0. L'angle és fix: com més tele, més es veu. */
  yawDeg: 0.35,
  pitchDeg: 0.26,
  movingFactor: 2,
  crouchFactor: 0.7,
  /** Rapidesa (1/s) amb què la mà es desestabilitza en moure's i es calma en parar. */
  riseRate: 8,
  settleRate: 1.6,
  movingSpeed: 0.3,
} as const;

export const hasSway = (lens: LensId): boolean => parseInt(lens, 10) >= SWAY_TUNING.minLensMm;

/** Força del balanceig: 1 = dret, quiet i sense l'habilitat. */
export function swayStrength(level: number, isMoving: boolean, isCrouching: boolean): number {
  const body = isMoving ? SWAY_TUNING.movingFactor : isCrouching ? SWAY_TUNING.crouchFactor : 1;
  return body * (1 - STEADY_HAND_REDUCTION[level]);
}

/** Barra d'estabilitat (0-1): buida caminant sense l'habilitat, plena sense gens de balanceig. */
export const stability = (strength: number): number => Math.min(1, Math.max(0, 1 - strength / SWAY_TUNING.movingFactor));

/** Desplaçament (graus) en un instant. Suma d'ones lentes, sense salts i dins de l'amplitud màxima. */
export function swayOffset(timeSec: number, strength: number): { yawDeg: number; pitchDeg: number } {
  const wave = (a: number, b: number, c: number) =>
    0.6 * Math.sin(timeSec * 0.9 + a) + 0.3 * Math.sin(timeSec * 2.1 + b) + 0.1 * Math.sin(timeSec * 3.7 + c);
  return {
    yawDeg: SWAY_TUNING.yawDeg * strength * wave(0, 1.3, 2.2),
    pitchDeg: SWAY_TUNING.pitchDeg * strength * wave(1.7, 0.4, 3.1),
  };
}

export interface SteadyHandInput {
  /** Visor obert amb una lent que es balanceja, i sense selfie. */
  active: boolean;
  /** Escena congelada: la mà també s'atura. */
  paused: boolean;
  /** L'usuari prefereix menys moviment: hi ha barra, però la imatge no es mou. */
  still: boolean;
  level: number;
  speed: number;
  crouching: boolean;
  rect: ViewfinderRect;
}

export class SteadyHand {
  private readonly root = document.createElement('div');
  private readonly fill = document.createElement('i');
  private strength = 0;
  private timeSec = 0;
  private wasActive = false;

  constructor(private readonly camera: THREE.Camera) {
    this.root.id = 'ffc-steady';
    this.root.setAttribute('role', 'meter');
    this.root.setAttribute('aria-label', 'Estabilitat');
    this.root.setAttribute('aria-valuemin', '0');
    this.root.setAttribute('aria-valuemax', '100');
    const name = document.createElement('span');
    name.textContent = 'Estabilitat';
    const bar = document.createElement('b');
    bar.append(this.fill);
    this.root.append(name, bar);
    document.body.appendChild(this.root);
  }

  /** Cada fotograma, just després que el jugador hagi orientat la càmera (que la torna a posar recta). */
  update(deltaSec: number, input: SteadyHandInput): void {
    this.root.classList.toggle('is-on', input.active);
    if (!input.active) {
      this.wasActive = false;
      return;
    }
    const target = input.still ? 0 : swayStrength(input.level, input.speed > SWAY_TUNING.movingSpeed, input.crouching);
    if (!this.wasActive) this.strength = target;
    this.wasActive = true;
    if (!input.paused) {
      const rate = target > this.strength ? SWAY_TUNING.riseRate : SWAY_TUNING.settleRate;
      this.strength += (target - this.strength) * (1 - Math.exp(-deltaSec * rate));
      this.timeSec += deltaSec;
    }
    const { yawDeg, pitchDeg } = swayOffset(this.timeSec, this.strength);
    this.camera.rotateY((yawDeg * Math.PI) / 180);
    this.camera.rotateX((pitchDeg * Math.PI) / 180);
    this.camera.updateMatrixWorld();

    const value = Math.round(stability(this.strength) * 100);
    this.fill.style.width = `${value}%`;
    this.root.classList.toggle('is-firm', value >= 70);
    this.root.setAttribute('aria-valuenow', String(value));
    this.root.style.right = `calc(${(1 - input.rect.x - input.rect.w) * 100}% + 12px)`;
    this.root.style.bottom = `calc(${(1 - input.rect.y - input.rect.h) * 100}% + 12px)`;
  }
}
