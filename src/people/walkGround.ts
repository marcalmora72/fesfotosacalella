import type { CalellaLoader } from '../CalellaLoader';
import type { WalkGround } from './WalkPaths';

/** El nivell vist per la gent que hi camina: les mateixes parets que aturen el jugador. */
export function walkGroundOf(loader: CalellaLoader): WalkGround {
  return {
    isBlocked: (x, z) => loader.isBlocked(x, z),
    heightAt: (x, z) => loader.getGroundHeight(x, z),
    get seaLevel() {
      return loader.getLevelData()?.seaLevel ?? -Infinity;
    },
  };
}
