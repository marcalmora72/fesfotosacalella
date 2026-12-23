import type * as THREE from 'three';
import type { MotionState, PlayerController } from '../PlayerController';
import type { SurfaceKind } from '../world/SurfaceProbe';
import { chain, getNoiseBuffer, makeFilter, makeGain, startNoise, type NoiseColor } from './ProceduralSounds';

/**
 * Sons del desplaçament del jugador, sintetitzats com la resta (cap mostra externa):
 * passes segons el terra, roda del patinet, cadena, timbre i brisa de la bici.
 */

interface StepSound {
  noise: NoiseColor;
  filter: BiquadFilterType;
  freq: number;
  q: number;
  level: number;
  attack: number;
  decay: number;
  /** Cop greu del taló (0 = terra tou). */
  thump: number;
  /** Segon contacte, la punta del peu (0..1 del primer). */
  toe: number;
}

const STEP: Record<SurfaceKind, StepSound> = {
  // Pedra: cop sec i clar, amb la punta que ressona
  llambordes: { noise: 'white', filter: 'bandpass', freq: 2100, q: 1.3, level: 0.5, attack: 0.002, decay: 0.045, thump: 0.16, toe: 0.55 },
  // Asfalt: més apagat i curt
  asfalt: { noise: 'white', filter: 'lowpass', freq: 850, q: 0.8, level: 0.34, attack: 0.003, decay: 0.07, thump: 0.12, toe: 0.25 },
  // Sorra: fregament llarg, sense cop
  sorra: { noise: 'pink', filter: 'bandpass', freq: 1250, q: 0.5, level: 0.62, attack: 0.03, decay: 0.2, thump: 0, toe: 0.6 },
  // Terra i sauló: cruixit curt
  terra: { noise: 'pink', filter: 'bandpass', freq: 1700, q: 0.7, level: 0.5, attack: 0.008, decay: 0.1, thump: 0.07, toe: 0.5 },
  gespa: { noise: 'pink', filter: 'highpass', freq: 2300, q: 0.6, level: 0.4, attack: 0.015, decay: 0.11, thump: 0.04, toe: 0.4 },
};

/** Quant tremola i com brunz la roda segons el terra. */
const ROLL: Record<SurfaceKind, { rattle: number; tone: number }> = {
  llambordes: { rattle: 0.65, tone: 1.15 },
  asfalt: { rattle: 0.12, tone: 1 },
  sorra: { rattle: 0.05, tone: 0.55 },
  terra: { rattle: 0.4, tone: 0.75 },
  gespa: { rattle: 0.2, tone: 0.6 },
};

const SURFACE_PERIOD_SEC = 0.2;
const vary = (v: number, k: number): number => v * (1 + (Math.random() * 2 - 1) * k);

export class MovementSounds {
  private readonly ctx: AudioContext;
  private readonly out: GainNode;
  private readonly rollFilter: BiquadFilterNode;
  private readonly rollGain: GainNode;
  private readonly rattleOsc: OscillatorNode;
  private readonly rattleDepth: GainNode;
  private readonly hum: OscillatorNode;
  private readonly humGain: GainNode;
  private readonly windFilter: BiquadFilterNode;
  private readonly windGain: GainNode;

  private volume = 0;
  private surface: SurfaceKind = 'asfalt';
  private surfaceAge = Infinity;
  private lastSteps = 0;
  private wasGrounded = true;
  private chainCountdown = 0;
  private chainHigh = false;
  /** Sons emesos, per a les proves automàtiques. */
  readonly played: Record<string, number> = {};

  constructor(
    listener: THREE.AudioListener,
    private readonly player: PlayerController,
    private readonly surfaceAt: (x: number, z: number, feetY: number) => SurfaceKind
  ) {
    const ctx = listener.context;
    this.ctx = ctx;
    this.out = makeGain(ctx, 0);
    this.out.connect(listener.getInput());

    // Roda sobre el paviment: soroll filtrat (més agut com més corre) amb tremolor segons el terra
    this.rollFilter = makeFilter(ctx, 'bandpass', 300, 0.8);
    this.rollGain = makeGain(ctx, 0);
    const rattle = makeGain(ctx, 1);
    this.rattleOsc = ctx.createOscillator();
    this.rattleOsc.type = 'triangle';
    this.rattleDepth = makeGain(ctx, 0);
    this.rattleOsc.connect(this.rattleDepth).connect(rattle.gain);
    this.rattleOsc.start();
    chain(startNoise(ctx, 'pink'), this.rollFilter, rattle, this.rollGain, this.out);

    // Brunzit de les rodes petites del patinet
    this.hum = ctx.createOscillator();
    this.hum.type = 'triangle';
    this.humGain = makeGain(ctx, 0);
    chain(this.hum, this.humGain, this.out);
    this.hum.start();

    // Brisa a velocitat màxima
    this.windFilter = makeFilter(ctx, 'bandpass', 600, 0.5);
    this.windGain = makeGain(ctx, 0);
    chain(startNoise(ctx, 'pink'), this.windFilter, this.windGain, this.out);

    let previous = player.getMobilityMode();
    player.addMobilityListener((mode, reason) => {
      const left = previous;
      previous = mode;
      if (reason === 'parked' || !this.audible()) return;
      if (mode === 'patinet' || (left === 'patinet' && mode !== 'bici')) this.click();
      if (mode === 'bici') this.bell();
    });
  }

  /** `volume` 0..1 (0 = silenci: so desactivat, pausa o pantalla d'inici). */
  update(deltaSec: number, volume: number): void {
    const now = this.ctx.currentTime;
    if (volume !== this.volume) {
      this.volume = volume;
      this.out.gain.setTargetAtTime(volume, now, 0.08);
    }
    const m = this.player.getMotionState();
    const stepped = m.steps !== this.lastSteps;
    const landed = m.grounded && !this.wasGrounded;
    this.lastSteps = m.steps;
    this.wasGrounded = m.grounded;
    if (!this.audible()) return;

    this.surfaceAge += deltaSec;
    if (m.speed > 0.3 && this.surfaceAge > SURFACE_PERIOD_SEC) {
      this.surfaceAge = 0;
      const p = this.player.avatarGroup.position;
      this.surface = this.surfaceAt(p.x, p.z, p.y);
    }

    const riding = m.mode === 'patinet' || m.mode === 'bici';
    if (!riding && (landed || (stepped && m.grounded && m.speed > 0.3))) {
      this.step(landed ? 1.3 : m.crouching ? 0.4 : m.running ? 1.15 : 0.8);
    }
    if (riding && landed) this.click(); // salt amb el monopatí
    this.updateRolling(m, now);
    if (m.mode === 'bici') this.updateChain(m, deltaSec);
  }

  getSurface(): SurfaceKind {
    return this.surface;
  }

  private audible(): boolean {
    return this.volume > 0 && this.ctx.state === 'running';
  }

  private count(name: string): void {
    this.played[name] = (this.played[name] ?? 0) + 1;
  }

  private updateRolling(m: MotionState, now: number): void {
    const roll = ROLL[this.surface];
    const pace = m.speed < 0.3 ? 0 : Math.min(1, m.speedRatio);
    const scooter = m.mode === 'patinet' ? pace : 0;
    const bike = m.mode === 'bici' ? pace : 0;
    this.rollFilter.frequency.setTargetAtTime((scooter ? 420 : 260) * roll.tone * (0.6 + 1.3 * pace), now, 0.1);
    this.rollGain.gain.setTargetAtTime(scooter * 0.34 + bike * 0.16, now, 0.1);
    this.rattleOsc.frequency.setTargetAtTime(Math.min(26, 4 + m.speed * 1.4), now, 0.1);
    this.rattleDepth.gain.setTargetAtTime(roll.rattle, now, 0.15);
    this.hum.frequency.setTargetAtTime(85 + m.speed * 8, now, 0.12);
    this.humGain.gain.setTargetAtTime(scooter * 0.045, now, 0.12);
    // La brisa només entra a prop de la velocitat de creuer de la bici
    const breeze = m.mode === 'bici' ? Math.min(1, Math.max(0, (m.speedRatio - 0.75) / 0.35)) : 0;
    this.windFilter.frequency.setTargetAtTime(450 + breeze * 450, now, 0.4);
    this.windGain.gain.setTargetAtTime(breeze * 0.42, now, 0.4);
  }

  /** Clic-clac de la cadena pedalant fort; roda lliure, fluixa i ràpida, sense pedalar. */
  private updateChain(m: MotionState, deltaSec: number): void {
    if (m.speed < 0.6) return;
    this.chainCountdown -= deltaSec;
    if (this.chainCountdown > 0) return;
    const pushing = m.throttle && m.accel > 0.35;
    if (pushing) {
      this.chainHigh = !this.chainHigh;
      this.tick(this.chainHigh ? 3300 : 2300, 0.75, 0.026);
      this.count('cadena');
      this.chainCountdown = 1 / (5 + Math.min(1, m.speedRatio) * 8);
    } else if (!m.throttle) {
      this.tick(4600, 0.16, 0.012);
      this.count('roda_lliure');
      this.chainCountdown = 1 / (8 + Math.min(1, m.speedRatio) * 14);
    } else this.chainCountdown = 0.1; // a velocitat de creuer la cadena no se sent
  }

  private burst(noise: NoiseColor, filter: BiquadFilterNode, t: number, level: number, attack: number, decay: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = getNoiseBuffer(this.ctx, noise);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    chain(src, filter, g, this.out);
    src.start(t, Math.random() * 3);
    src.stop(t + attack + decay + 0.03);
  }

  private tick(freq: number, level: number, decay: number, when = this.ctx.currentTime): void {
    this.burst('white', makeFilter(this.ctx, 'bandpass', vary(freq, 0.05), 5), when, level, 0.001, decay);
  }

  private tone(freq: number, level: number, decay: number, t: number, type: OscillatorType = 'sine'): void {
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    chain(osc, g, this.out);
    osc.start(t);
    osc.stop(t + decay + 0.03);
  }

  private step(force: number): void {
    const s = STEP[this.surface];
    const t = this.ctx.currentTime;
    const level = vary(s.level * force, 0.15);
    const filter = () => makeFilter(this.ctx, s.filter, vary(s.freq, 0.12), s.q);
    this.burst(s.noise, filter(), t, level, s.attack, s.decay);
    if (s.toe > 0) this.burst(s.noise, filter(), t + 0.055, level * s.toe, s.attack, s.decay * 0.8);
    if (s.thump > 0) this.tone(vary(95, 0.1), s.thump * force, 0.06, t);
    this.count(`pas_${this.surface}`);
  }

  /** Clic sec de pujar o baixar del patinet. */
  private click(): void {
    const t = this.ctx.currentTime;
    this.tick(2600, 0.7, 0.02, t);
    this.tick(1500, 0.55, 0.035, t + 0.05);
    this.tone(140, 0.22, 0.07, t + 0.05);
    this.count('clic');
  }

  /** Timbre discret de la bici: «ring-ring». */
  private bell(): void {
    const t = this.ctx.currentTime;
    for (const dt of [0, 0.14]) {
      this.tone(2090, 0.09, 0.5, t + dt);
      this.tone(2090 * 1.504, 0.05, 0.35, t + dt);
      this.tone(2090 * 2.74, 0.025, 0.2, t + dt);
    }
    this.count('timbre');
  }
}
