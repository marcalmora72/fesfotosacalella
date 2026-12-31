/**
 * Per on pot caminar la gent sense travessar parets. Lògica pura, sense Three.js: només demana al
 * nivell si un punt és ocupat i a quina alçada és el terra.
 */
export interface WalkGround {
  isBlocked(x: number, z: number): boolean;
  heightAt(x: number, z: number): number;
  seaLevel: number;
}

export interface WalkPoint {
  x: number;
  z: number;
}

/** Espai (m) que cada persona deixa fins a les parets: les espatlles fan uns 25 cm per banda. */
export const BODY_RADIUS_M = 0.4;
const PATH_STEP_M = 0.4;
/** Més desnivell que això (m) entre dos passos és un mur o un pou, no un pendent. */
const MAX_STEP_UP_M = 0.35;
const DIRECTIONS = 24;

/** Una persona hi cap dreta, sense tocar cap paret ni entrar al mar. */
export function canStand(g: WalkGround, x: number, z: number, radius = BODY_RADIUS_M): boolean {
  if (g.isBlocked(x, z)) return false;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    if (g.isBlocked(x + Math.cos(a) * radius, z + Math.sin(a) * radius)) return false;
  }
  return g.heightAt(x, z) > g.seaLevel + 0.12;
}

/** Quants metres es pot avançar en línia recta de `from` cap a `to`. */
export function clearDistance(g: WalkGround, from: WalkPoint, to: WalkPoint, radius = BODY_RADIUS_M): number {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const dist = Math.hypot(dx, dz);
  let clear = 0;
  let height = g.heightAt(from.x, from.z);
  for (let d = PATH_STEP_M; d < dist + PATH_STEP_M; d += PATH_STEP_M) {
    const at = Math.min(d, dist);
    const x = from.x + (dx / dist) * at;
    const z = from.z + (dz / dist) * at;
    if (!canStand(g, x, z, radius)) return clear;
    const next = g.heightAt(x, z);
    if (Math.abs(next - height) > MAX_STEP_UP_M) return clear;
    height = next;
    clear = at;
  }
  return dist;
}

export const isPathClear = (g: WalkGround, from: WalkPoint, to: WalkPoint, radius = BODY_RADIUS_M): boolean =>
  clearDistance(g, from, to, radius) >= Math.hypot(to.x - from.x, to.z - from.z);

/** El lloc lliure més proper, o null si no n'hi ha cap a `maxM`. */
export function nearestStand(g: WalkGround, x: number, z: number, radius = BODY_RADIUS_M, maxM = 60): WalkPoint | null {
  if (canStand(g, x, z, radius)) return { x, z };
  for (let r = 1; r <= maxM; r += r < 10 ? 1 : 2) {
    const steps = Math.max(8, Math.round((Math.PI * 2 * r) / 1.5));
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      if (canStand(g, px, pz, radius)) return { x: px, z: pz };
    }
  }
  return null;
}

/** Un punt a l'atzar on s'arriba caminant recte des de `from`, sense allunyar-se de `home`. */
export function randomReachable(
  g: WalkGround,
  from: WalkPoint,
  home: WalkPoint,
  maxM: number,
  random: () => number = Math.random
): WalkPoint | null {
  for (let i = 0; i < 10; i++) {
    const a = random() * Math.PI * 2;
    const r = Math.sqrt(random()) * maxM;
    const to = { x: home.x + Math.cos(a) * r, z: home.z + Math.sin(a) * r };
    const wanted = Math.hypot(to.x - from.x, to.z - from.z);
    const clear = wanted > 0.5 ? clearDistance(g, from, to) : 0;
    // Si hi ha una paret pel mig, s'atura abans d'arribar-hi
    const go = clear >= wanted ? wanted : clear - 0.6;
    if (go < 2) continue;
    return { x: from.x + ((to.x - from.x) / wanted) * go, z: from.z + ((to.z - from.z) / wanted) * go };
  }
  return null;
}

/** El tram recte i lliure més llarg que passa per un punt (el carrer), fins a `maxM` per banda. */
export function longestStretch(g: WalkGround, at: WalkPoint, radius: number, maxM: number): { from: WalkPoint; to: WalkPoint; lengthM: number } {
  let best = { from: at, to: at, lengthM: 0 };
  for (let i = 0; i < DIRECTIONS; i++) {
    const a = (i / DIRECTIONS) * Math.PI;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const ahead = clearDistance(g, at, { x: at.x + dx * maxM, z: at.z + dz * maxM }, radius);
    const back = clearDistance(g, at, { x: at.x - dx * maxM, z: at.z - dz * maxM }, radius);
    if (ahead + back <= best.lengthM) continue;
    best = {
      from: { x: at.x - dx * back, z: at.z - dz * back },
      to: { x: at.x + dx * ahead, z: at.z + dz * ahead },
      lengthM: ahead + back,
    };
  }
  return best;
}

/** Posició i sentit de qui va i torna per un tram després de recórrer `travelled` metres. */
export function alongStretch(lengthM: number, travelled: number): { at: number; dir: 1 | -1 } {
  if (lengthM <= 0) return { at: 0, dir: 1 };
  const t = ((travelled % (lengthM * 2)) + lengthM * 2) % (lengthM * 2);
  return t <= lengthM ? { at: t, dir: 1 } : { at: lengthM * 2 - t, dir: -1 };
}
