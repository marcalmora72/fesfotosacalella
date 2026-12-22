/**
 * Converteix la rodeta del ratolí (o dos dits al trackpad) en passos sencers, un per
 * «clic» de la roda, perquè els valors de la càmera no saltin de cop.
 *
 * El primer moviment després d'una pausa sempre fa un pas (hi ha ratolins que envien
 * valors molt petits); mentre la roda no para, cal acumular recorregut per fer-ne un altre.
 */
export const WHEEL_TUNING = {
  /** Recorregut per a cada pas (un clic de roda són 100–120 px). */
  stepPx: 80,
  /** Temps mínim entre dos passos (ms). */
  minIntervalMs: 70,
  /** Pausa a partir de la qual es torna a començar (ms). */
  idleMs: 220,
} as const;

/** Píxels per línia i per pàgina, per als navegadors que no compten en píxels. */
const DELTA_MODE_PX = [1, 33, 400];

export class WheelStepper {
  private acc = 0;
  private lastEventAt = -Infinity;
  private lastStepAt = -Infinity;

  /** Torna +1 (roda amunt), −1 (roda avall) o 0 si encara no toca fer cap pas. */
  push(e: Pick<WheelEvent, 'deltaX' | 'deltaY' | 'deltaMode'>, now: number): 1 | -1 | 0 {
    // Amb Majúscules premuda (córrer), el navegador envia la roda com a horitzontal.
    const delta = -(e.deltaY || e.deltaX) * (DELTA_MODE_PX[e.deltaMode] ?? 1);
    if (delta === 0) return 0;
    const fresh = now - this.lastEventAt > WHEEL_TUNING.idleMs || Math.sign(delta) !== Math.sign(this.acc || delta);
    this.lastEventAt = now;
    this.acc = fresh ? Math.sign(delta) * Math.max(Math.abs(delta), WHEEL_TUNING.stepPx) : this.acc + delta;
    if (Math.abs(this.acc) < WHEEL_TUNING.stepPx || now - this.lastStepAt < WHEEL_TUNING.minIntervalMs) return 0;
    const dir = this.acc > 0 ? 1 : -1;
    // Conserva el signe (per detectar el canvi de sentit) però comença de nou el recorregut.
    this.acc = dir * 0.001;
    this.lastStepAt = now;
    return dir;
  }
}
