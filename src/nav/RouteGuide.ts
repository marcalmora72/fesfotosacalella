/** Ruta viva fins al destí: es va escurçant en avançar i es torna a calcular si te'n desvies. */
import { closestOnSegment, type NavPoint, type StreetRouter } from './StreetRouter';

export const ROUTE_TUNING = {
  /** Lluny de la ruta més d'això (m), se'n busca una altra. */
  offRouteM: 28,
  /** Més a prop del destí que això (m), la línia ja no ajuda. */
  minDistanceM: 25,
  /** Temps mínim entre dos càlculs per desviament (ms). */
  recalcMs: 1500,
} as const;

/** Treu de la ruta el tros ja fet i la fa començar al jugador. `offM` diu si se n'ha desviat. */
export function trimRoute(route: readonly NavPoint[], me: NavPoint): { points: NavPoint[]; offM: number } {
  let best = { i: 0, distM: Infinity, x: me.x, z: me.z };
  for (let i = 0; i + 1 < route.length; i++) {
    const p = closestOnSegment(me.x, me.z, route[i], route[i + 1]);
    if (p.distM < best.distM) best = { i, ...p };
  }
  return { points: [{ x: me.x, z: me.z }, { x: best.x, z: best.z }, ...route.slice(best.i + 1)], offM: best.distM };
}

export class RouteGuide {
  private route: NavPoint[] | null = null;
  private key = '';
  private router: StreetRouter | null = null;
  private lastCalc = -Infinity;

  /** Punts a dibuixar ara, o null si no cal cap línia. */
  update(router: StreetRouter | null, me: NavPoint, goal: NavPoint | null, now = performance.now()): NavPoint[] | null {
    if (!goal || !router || Math.hypot(goal.x - me.x, goal.z - me.z) < ROUTE_TUNING.minDistanceM) return null;
    const key = `${goal.x.toFixed(1)},${goal.z.toFixed(1)}`;
    if (key !== this.key || router !== this.router) {
      this.key = key;
      this.router = router;
      this.recalc(router, me, goal, now);
    }
    if (!this.route) return null;
    const live = trimRoute(this.route, me);
    if (live.offM > ROUTE_TUNING.offRouteM && now - this.lastCalc > ROUTE_TUNING.recalcMs) {
      this.recalc(router, me, goal, now);
      return this.route;
    }
    return live.points;
  }

  private recalc(router: StreetRouter, me: NavPoint, goal: NavPoint, now: number): void {
    this.route = router.route(me, goal);
    this.lastCalc = now;
  }
}
