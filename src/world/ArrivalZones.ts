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

/**
 * Línia de visió en planta des de (px, pz) fins al punt d'una localització (x, z), sobre la
 * màscara de col·lisions. El punt sol caure dins l'edifici: un cop el raig entra en zona
 * bloquejada ha de continuar-hi fins al punt (és el mateix edifici). Si torna a sortir a zona
 * lliure, el primer bloc que ha tocat era un altre edifici que el tapa.
 *
 * Amb `lowObstacleM`, un tram bloquejat més curt que això no tapa res: és un cotxe aparcat, una
 * tanca o una balustrada, que la màscara tanca com un edifici encara que s'hi vegi per sobre.
 */
export function hasLineOfSight(
  px: number,
  pz: number,
  x: number,
  z: number,
  isBlocked: (x: number, z: number) => boolean,
  stepM = 0.5,
  lowObstacleM = 0
): boolean {
  const dx = x - px;
  const dz = z - pz;
  const dist = Math.hypot(dx, dz);
  if (dist < 1) return true;
  let blockedM = 0;
  for (let d = stepM; d < dist; d += stepM) {
    const blocked = isBlocked(px + (dx / dist) * d, pz + (dz / dist) * d);
    if (blocked) blockedM += stepM;
    else if (blockedM > lowObstacleM) return false;
    else blockedM = 0;
  }
  return true;
}
