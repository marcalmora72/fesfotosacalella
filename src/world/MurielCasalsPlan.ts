import type { ConvexArea } from '../style/GroundCarving';

/**
 * Eixos de la plaça de Muriel Casals: u (m) al llarg de la façana del c. de Sant Pere des de la cantonada del porxo de la
 * seu, i d (m) cap enfora. Són a part de MurielCasalsSquare.ts perquè el carregador els necessita per obrir-hi el terra.
 */
const START = { x: 197.083, z: -451.188 };
const END = { x: 256.679, z: -373.752 };
const LENGTH = Math.hypot(END.x - START.x, END.z - START.z);

export const FACADE = { ...START, dirX: (END.x - START.x) / LENGTH, dirZ: (END.z - START.z) / LENGTH };

export function facadeToWorld(u: number, d: number): [number, number] {
  return [FACADE.x + FACADE.dirX * u - FACADE.dirZ * d, FACADE.z + FACADE.dirZ * u + FACADE.dirX * d];
}

export function worldToFacade(x: number, z: number): [number, number] {
  const dx = x - FACADE.x;
  const dz = z - FACADE.z;
  return [dx * FACADE.dirX + dz * FACADE.dirZ, dz * FACADE.dirX - dx * FACADE.dirZ];
}

/** Contorn de la plaça (OSM way 1268151275): trams d'u, i on comença i s'acaba cada un (d a cada extrem). */
export const SQUARE = [
  { u0: -0.3, u1: 14.6, near: 5, far: [18.95, 17.7] },
  { u0: 14.6, u1: 20.6, near: 5, far: [16.35, 16.35] },
] as const;

/**
 * El nivell hi dibuixa llambordes en triangles de 7 m, que queden fins a 0,5 m per sobre del relleu i taparien els graons i
 * la placa. Es treuen i MurielCasalsSquare.ts hi posa el paviment real de formigó, que segueix el relleu.
 */
export function squareAreas(): ConvexArea[] {
  return SQUARE.map(({ u0, u1, near, far }) => [facadeToWorld(u0, 0), facadeToWorld(u1, 0), facadeToWorld(u1, far[1]), facadeToWorld(u0, far[0])]);
}
