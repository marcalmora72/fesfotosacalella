import type { QualityPreset } from '../types';

/**
 * QualityGovernor — Mesura com va el joc en aquesta màquina i diu quan cal alleugerir el dibuix.
 *
 * No endevina per la marca ni pels nuclis: compta quant triga cada fotograma quan ja es juga. Només
 * baixa graons, mai no en puja, perquè la imatge no vagi canviant de nitidesa durant la partida.
 */
export interface QualityLevel {
  /** Màxim de píxels reals per píxel de pantalla. */
  maxPixelRatio: number;
  preset: QualityPreset;
  /** Cada quants fotogrames es refà el mapa d'ombres del sol. */
  shadowEvery: number;
}

/**
 * De més a menys exigent. Els tres primers graons no canvien cap material: passar de l'un a l'altre no
 * es nota. «low-poly» treu ombres i bloom i fa servir menys fanals reals.
 */
export const QUALITY_LEVELS: readonly QualityLevel[] = [
  { maxPixelRatio: 2, preset: 'normal', shadowEvery: 2 },
  { maxPixelRatio: 1.5, preset: 'normal', shadowEvery: 2 },
  { maxPixelRatio: 0.85, preset: 'normal', shadowEvery: 4 },
  { maxPixelRatio: 1, preset: 'low-poly', shadowEvery: 4 },
];

export const GOVERNOR_TUNING = {
  /**
   * Fotograma mitjà (ms) a partir del qual es baixa un graó: uns 28 per segon. Ha de quedar per sobre
   * de 33,3 perquè l'estalvi de bateria d'alguns mòbils limita qualsevol pàgina a 30 per segon.
   */
  slowFrameMs: 36,
  /** Durada de cada mesura (ms) i mínim de fotogrames perquè compti. */
  windowMs: 2500,
  minFrames: 8,
  /** Descans després d'un canvi (ms): el primer fotograma nou sempre és lent. */
  cooldownMs: 1500,
};

export class QualityGovernor {
  private readonly samples: number[] = [];
  private elapsedMs = 0;
  private cooldownMs = 0;

  /** Oblida la mesura a mitges (menú obert, pestanya amagada…). */
  reset(): void {
    this.samples.length = 0;
    this.elapsedMs = 0;
  }

  /** Afegeix un fotograma. Cert si la mesura ha acabat i la màquina va justa. */
  sample(frameMs: number): boolean {
    if (this.cooldownMs > 0) {
      this.cooldownMs -= frameMs;
      return false;
    }
    this.samples.push(frameMs);
    this.elapsedMs += frameMs;
    if (this.elapsedMs < GOVERNOR_TUNING.windowMs || this.samples.length < GOVERNOR_TUNING.minFrames) return false;
    // La mediana no fa cas d'una estrebada solta (una zona que arriba, una captura…)
    const median = [...this.samples].sort((a, b) => a - b)[this.samples.length >> 1];
    this.reset();
    if (median <= GOVERNOR_TUNING.slowFrameMs) return false;
    this.cooldownMs = GOVERNOR_TUNING.cooldownMs;
    return true;
  }
}

/** Graó següent que canvia alguna cosa en aquesta pantalla, o null si ja no n'hi ha cap més. */
export function nextQualityLevel(current: number, devicePixelRatio: number): number | null {
  const effective = (l: QualityLevel): string => `${l.preset} ${Math.min(devicePixelRatio, l.maxPixelRatio)}`;
  for (let i = current + 1; i < QUALITY_LEVELS.length; i++) {
    if (effective(QUALITY_LEVELS[i]) !== effective(QUALITY_LEVELS[current])) return i;
  }
  return null;
}
