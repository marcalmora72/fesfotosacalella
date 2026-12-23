import type { CalellaLoader } from '../../CalellaLoader';
import type { CarriletStop } from '../../CarriletSystem';
import type { CalellaLocation, CircuitId } from '../../types';
import { isInsideOutline } from '../../world/TutorialStage';
import { StreetRouter } from '../../nav/StreetRouter';
import { arrivalRadiusFor, GENERIC_WAYPOINT_RADIUS_M } from '../../world/ArrivalZones';

/**
 * Dades cartogràfiques del minimapa i del mapa gran, ja projectades a metres locals (x, z).
 * Fonts: carrers d'OpenStreetMap (public/data/street_names.json), costa i via R1 del nivell
 * de Blender (calella_level.json) i localitzacions reals (public/data/locations.json).
 */

export type StreetClass = 'major' | 'street' | 'pedestrian' | 'path';

export interface MapStreet {
  name: string;
  cls: StreetClass;
  /** Polilínies en metres locals [x0, z0, x1, z1, ...]. */
  lines: Float32Array[];
  /** Punt i angle per escriure el nom al mapa gran (tram més llarg). */
  label: { x: number; z: number; angle: number; length: number } | null;
}

export interface MapPoi {
  id: string;
  name: string;
  x: number;
  z: number;
  /** `mark`: punt lliure que el jugador ha marcat al plànol; `encounter`: trobada del carrer. No són a `pois`. */
  kind: 'hq' | 'location' | 'carrilet' | 'mark' | 'encounter';
  circuit: CircuitId | null;
  isHero: boolean;
  location: CalellaLocation | null;
  stop: CarriletStop | null;
  /** Només parades del Carrilet: false si encara no s'ha activat (el jugador no hi ha arribat). */
  activated?: boolean;
  /** Radi (m) dins del qual es considera que el jugador hi ha arribat (vegeu world/ArrivalZones.ts). */
  arrivalRadiusM: number;
}

interface StreetNamesFile {
  attribution: string[];
  streets: { name: string; highway: string; lines: [number, number][][] }[];
}

export const CIRCUIT_COLORS: Record<CircuitId, string> = {
  nucli_antic: '#E0B47A',
  modernisme_cultura: '#E07A55',
  litoral_natura: '#38BDF8',
  memoria_democratica: '#C4B5FD',
};

export const CIRCUIT_LABELS: Record<CircuitId, string> = {
  nucli_antic: 'Nucli Antic',
  modernisme_cultura: 'Modernisme i Cultura',
  litoral_natura: 'Litoral i Miradors',
  memoria_democratica: 'Espais de Memòria',
};

/** A menys d'això (m) d'un carrer, el punt marcat hi va a parar. */
const MARK_ON_STREET_M = 10;
/** Fins on es busca un carrer si el punt marcat no es pot trepitjar (m). */
const MARK_REACH_M = 60;

/** Trossos d'una línia [x0, z0, x1, z1…] que queden dins del contorn. */
function piecesInside(area: NonNullable<MapData['area']>, line: ArrayLike<number>): number[][] {
  const pieces: number[][] = [[]];
  for (let i = 0; i < line.length; i += 2) {
    if (isInsideOutline(area, line[i], line[i + 1])) pieces[pieces.length - 1].push(line[i], line[i + 1]);
    else if (pieces[pieces.length - 1].length) pieces.push([]);
  }
  return pieces;
}

function classify(highway: string): StreetClass {
  if (highway === 'primary' || highway === 'secondary' || highway === 'tertiary') return 'major';
  if (highway === 'pedestrian' || highway === 'living_street') return 'pedestrian';
  if (highway === 'footway' || highway === 'path' || highway === 'steps') return 'path';
  return 'street';
}

export class MapData {
  streets: MapStreet[] = [];
  coast: Float32Array | null = null;
  rail: Float32Array | null = null;
  /** Llocs que es veuen al plànol: tots, o només els de l'espai obert (`setArea`). */
  pois: MapPoi[] = [];
  private allPois: MapPoi[] = [];
  /** Contorn (x, z) de l'espai obert mentre la resta de la ciutat no hi és; null = tota. */
  area: readonly (readonly [number, number])[] | null = null;
  attribution: string[] = ['© OpenStreetMap contributors (ODbL v1.0)'];
  /** S'incrementa cada cop que canvien les dades (el dibuix es torna a preparar). */
  version = 0;

  constructor(private readonly loader: CalellaLoader) {}

  async load(streetsUrl: string, stops: CarriletStop[], coastFallback?: [number, number][]): Promise<void> {
    this.buildPois(stops);
    this.version++;
    const level = this.loader.getLevelData();
    const coast = level?.coastline ?? coastFallback ?? null;
    if (coast && coast.length > 1) this.coast = Float32Array.from(coast.flat());
    if (level?.railPath?.length) {
      this.rail = Float32Array.from(level.railPath.flatMap((p) => [p[0], p[2]]));
    }

    try {
      const res = await fetch(streetsUrl);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as StreetNamesFile;
      if (data.attribution?.length) this.attribution = data.attribution;
      this.streets = data.streets.map((s) => this.projectStreet(s.name, s.highway, s.lines));
      this.version++;
    } catch (err) {
      console.warn('Minimapa: no s\'han pogut carregar els carrers', err);
    }
  }

  /** Limita el plànol a un contorn convex o, amb null, l'obre tot. */
  setArea(outline: MapData['area']): void {
    this.area = outline;
    this.pois = outline ? this.allPois.filter((p) => isInsideOutline(outline, p.x, p.z)) : this.allPois;
    this.version++;
  }

  private projectStreet(name: string, highway: string, lines: [number, number][][]): MapStreet {
    let label: MapStreet['label'] = null;
    const projected = lines.map((line) => {
      const arr = new Float32Array(line.length * 2);
      line.forEach(([lat, lon], i) => {
        const p = this.loader.latLonToLocal(lat, lon, 0);
        arr[i * 2] = p.x;
        arr[i * 2 + 1] = p.z;
      });
      for (let i = 0; i + 3 < arr.length; i += 2) {
        const dx = arr[i + 2] - arr[i];
        const dz = arr[i + 3] - arr[i + 1];
        const len = Math.hypot(dx, dz);
        if (!label || len > label.length) {
          let angle = Math.atan2(dz, dx);
          if (angle > Math.PI / 2) angle -= Math.PI;
          if (angle < -Math.PI / 2) angle += Math.PI;
          label = { x: arr[i] + dx / 2, z: arr[i + 1] + dz / 2, angle, length: len };
        }
      }
      return arr;
    });
    return { name, cls: classify(highway), lines: projected, label };
  }

  private buildPois(stops: CarriletStop[]): void {
    this.allPois = this.loader.getLocations().map((loc) => {
      const p = this.loader.latLonToLocal(loc.lat, loc.lon, 0);
      return {
        id: loc.id,
        name: loc.name,
        x: p.x,
        z: p.z,
        kind: loc.isHQ ? 'hq' : 'location',
        circuit: loc.circuit,
        isHero: loc.isHeroAsset,
        location: loc,
        stop: null,
        arrivalRadiusM: arrivalRadiusFor(loc),
      } satisfies MapPoi;
    });
    for (const stop of stops) {
      const p = this.loader.latLonToLocal(stop.lat, stop.lon, 0);
      this.allPois.push({
        id: `carrilet_${stop.id}`,
        name: `Parada Carrilet · ${stop.name}`,
        x: p.x,
        z: p.z,
        kind: 'carrilet',
        circuit: null,
        isHero: false,
        location: null,
        stop,
        arrivalRadiusM: GENERIC_WAYPOINT_RADIUS_M,
      });
    }
    this.setArea(this.area);
  }

  private router: { version: number; value: StreetRouter } | null = null;
  /** Xarxa de carrers per a la ruta del GPS (només els de l'espai obert), o null si encara no han arribat. */
  getRouter(): StreetRouter | null {
    if (!this.streets.length) return null;
    if (this.router?.version !== this.version) {
      const area = this.area;
      const lines: ArrayLike<number>[] = this.streets.flatMap((s) => s.lines);
      this.router = { version: this.version, value: new StreetRouter(area ? lines.flatMap((l) => piecesInside(area, l)) : lines) };
    }
    return this.router.value;
  }

  /**
   * Punt lliure per anar a (x, z). Si és dins d'un edifici o al mar, passa al carrer més proper;
   * si no n'hi ha cap a prop, null.
   */
  freeMark(x: number, z: number): MapPoi | null {
    if (this.area && !isInsideOutline(this.area, x, z)) return null;
    const sea = this.loader.getLevelData()?.seaLevel ?? -Infinity;
    const canStand = !this.loader.isBlocked(x, z) && this.loader.getGroundHeight(x, z) > sea + 0.05;
    const street = this.getRouter()?.snap(x, z);
    const snap = street && street.distM < (canStand ? MARK_ON_STREET_M : MARK_REACH_M);
    if (!snap && !canStand) return null;
    const at = snap ? street : { x, z };
    return {
      id: `marca_${Math.round(at.x)}_${Math.round(at.z)}`,
      name: this.nearestStreet(at.x, at.z, MARK_REACH_M) ?? 'punt del plànol',
      x: at.x,
      z: at.z,
      kind: 'mark',
      circuit: null,
      isHero: false,
      location: null,
      stop: null,
      arrivalRadiusM: GENERIC_WAYPOINT_RADIUS_M,
    };
  }

  /** Nom del carrer més proper (dins `maxDist` metres) o null. */
  nearestStreet(x: number, z: number, maxDist = 25): string | null {
    let best: string | null = null;
    let bestD2 = maxDist * maxDist;
    for (const s of this.streets) {
      for (const arr of s.lines) {
        for (let i = 0; i + 3 < arr.length; i += 2) {
          const ax = arr[i];
          const az = arr[i + 1];
          const bx = arr[i + 2];
          const bz = arr[i + 3];
          const vx = bx - ax;
          const vz = bz - az;
          const len2 = vx * vx + vz * vz || 1;
          const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / len2));
          const dx = ax + vx * t - x;
          const dz = az + vz * t - z;
          const d2 = dx * dx + dz * dz;
          if (d2 < bestD2) {
            bestD2 = d2;
            best = s.name;
          }
        }
      }
    }
    return best;
  }

  /** POI més proper dins `maxDist` metres (exclou parades si `onlyPlaces`). */
  nearestPoi(x: number, z: number, maxDist: number, onlyPlaces = true): MapPoi | null {
    let best: MapPoi | null = null;
    let bestD = maxDist;
    for (const p of this.pois) {
      if (onlyPlaces && p.kind === 'carrilet') continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }
}
