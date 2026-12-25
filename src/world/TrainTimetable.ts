/**
 * Horari del tren: un tren cada 30 minuts de joc, amb parada a l'estació. Lògica pura, sense dibuix.
 *
 * El joc no té rellotge, només les franges de dia, capvespre i nit. El pas del temps del tren el
 * marca `SECONDS_PER_GAME_MINUTE`: per canviar cada quant passa, n'hi ha prou amb tocar aquests
 * dos números. Amb 8 segons per minut, els 30 minuts de joc són 4 minuts de rellotge.
 */
export const TRAIN_EVERY_GAME_MIN = 30;
export const SECONDS_PER_GAME_MINUTE = 8;
/** Estona amb el tren aturat a l'andana (s reals). */
export const DWELL_SEC = 25;
/** Segons entre començar la partida i l'arribada del primer tren al terme. */
const FIRST_TRAIN_SEC = 20;

const CRUISE_MS = 22;
const ACCEL_MS2 = 0.75;
const BRAKE_MS2 = 0.8;

export interface TrainMoment {
  /** Metres recorreguts pel cap del tren des de l'extrem per on entra. */
  headM: number;
  speedMs: number;
  /** Cert del punt de sortida a l'altre: el sentit s'alterna a cada tren. */
  forward: boolean;
  stopped: boolean;
}

/** Segons que dura un pas sencer pel terme, amb la parada inclosa. */
export function passDurationSec(lengthM: number, stopM: number): number {
  return stopM / CRUISE_MS + CRUISE_MS / (2 * BRAKE_MS2) + DWELL_SEC
    + CRUISE_MS / (2 * ACCEL_MS2) + (lengthM - stopM) / CRUISE_MS;
}

/** Posició i velocitat `t` segons després d'entrar, aturant el cap a `stopM`. */
export function runWithStop(t: number, stopM: number): { headM: number; speedMs: number; stopped: boolean } {
  const brakeSec = CRUISE_MS / BRAKE_MS2;
  const brakeM = (CRUISE_MS * brakeSec) / 2;
  const cruiseSec = (stopM - brakeM) / CRUISE_MS;
  if (t < cruiseSec) return { headM: t * CRUISE_MS, speedMs: CRUISE_MS, stopped: false };
  let u = t - cruiseSec;
  if (u < brakeSec) {
    return { headM: stopM - brakeM + CRUISE_MS * u - (BRAKE_MS2 * u * u) / 2, speedMs: CRUISE_MS - BRAKE_MS2 * u, stopped: false };
  }
  u -= brakeSec;
  if (u < DWELL_SEC) return { headM: stopM, speedMs: 0, stopped: true };
  u -= DWELL_SEC;
  const accelSec = CRUISE_MS / ACCEL_MS2;
  if (u < accelSec) return { headM: stopM + (ACCEL_MS2 * u * u) / 2, speedMs: ACCEL_MS2 * u, stopped: false };
  return { headM: stopM + (CRUISE_MS * accelSec) / 2 + CRUISE_MS * (u - accelSec), speedMs: CRUISE_MS, stopped: false };
}

/**
 * On és el tren al segon `clockSec` de la partida, o null si no n'hi ha cap.
 * `stationM` és la distància del centre de l'andana a l'extrem de sortida de la via.
 */
export function trainAt(clockSec: number, railM: number, stationM: number, trainM: number): TrainMoment | null {
  const t = clockSec - FIRST_TRAIN_SEC;
  if (t < 0) return null;
  const every = TRAIN_EVERY_GAME_MIN * SECONDS_PER_GAME_MINUTE;
  const forward = Math.floor(t / every) % 2 === 0;
  // El tren s'atura centrat a l'andana: el cap passa mig tren del centre
  const stopM = (forward ? stationM : railM - stationM) + trainM / 2;
  const total = railM + trainM;
  const inPass = t % every;
  if (inPass > passDurationSec(total, stopM)) return null;
  return { ...runWithStop(inPass, stopM), forward };
}
