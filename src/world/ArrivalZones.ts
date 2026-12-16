/**
 * ArrivalZones — Quan es considera que el jugador «ha arribat» a una localització.
 *
 * Les localitzacions de `public/data/locations.json` són sobretot edificis: el punt
 * georeferenciat sol caure dins l'edifici o just a la façana, i el jugador no hi pot entrar.
 * Per això cada localització té un radi d'arribada (`arrivalRadiusM`) prou gran perquè
 * compti que hi ets quan ets al carrer o a la plaça de davant, a una distància raonable
 * per fotografiar-la. Els espais oberts (platges, passeig, parc) tenen radis més grans.
 *
 * Lògica pura, sense Three.js ni DOM.
 */
import type { CalellaLocation } from '../types';

/** Radi per defecte si una localització no en porta cap (una façana normal vista des del carrer). */
export const DEFAULT_ARRIVAL_RADIUS_M = 40;
/** Límits de seguretat per a valors del JSON. */
export const MIN_ARRIVAL_RADIUS_M = 25;
export const MAX_ARRIVAL_RADIUS_M = 150;
/** Punts que no són localitzacions (p. ex. parades del Carrilet marcades com a destí). */
export const GENERIC_WAYPOINT_RADIUS_M = 20;

/** Radi d'arribada (m) d'una localització, validat. */
export function arrivalRadiusFor(loc: Pick<CalellaLocation, 'arrivalRadiusM'> | null | undefined): number {
  const r = loc?.arrivalRadiusM;
  if (typeof r !== 'number' || !Number.isFinite(r)) return DEFAULT_ARRIVAL_RADIUS_M;
  return Math.min(MAX_ARRIVAL_RADIUS_M, Math.max(MIN_ARRIVAL_RADIUS_M, r));
}

/** Cert si (px, pz) és dins la zona d'arribada de centre (x, z) i radi `radiusM`. */
export function isWithinArrival(px: number, pz: number, x: number, z: number, radiusM: number): boolean {
  const dx = px - x;
  const dz = pz - z;
  return dx * dx + dz * dz <= radiusM * radiusM;
}
