import * as THREE from 'three';
import type { CalellaLoader } from './CalellaLoader';
import { CARRILET_KERB_PLACEMENTS, type CarriletKerbPlacement } from './data/carriletStops.generated';

export interface CarriletStop {
  id: string;
  name: string;
  lat: number;
  lon: number;
  elevationM: number;
  description: string;
}

export interface CarriletStatus {
  nearestStop: CarriletStop;
  distanceToNearestM: number;
  /** Parada on és ara el jugador (dins el radi), o null. */
  atStop: CarriletStop | null;
  /** Cert mentre dura la transició (fos a negre) d'un viatge. */
  isTraveling: boolean;
  activatedCount: number;
  totalStops: number;
}

/** Dades d'una parada pensades per al mapa gran / minimapa del HUD. */
export interface CarriletMapStop {
  stop: CarriletStop;
  /** Parada disponible per al viatge ràpid. Totes les parades estan obertes des de l'inici. */
  activated: boolean;
  /** El jugador és ara mateix en aquesta parada. */
  isCurrent: boolean;
  /** Posició local de la marquesina (metres, mateix sistema que l'escena). */
  worldX: number;
  worldZ: number;
}

export interface CarriletTravelResult {
  ok: boolean;
  message: string;
  destination?: CarriletStop;
}

/** Transició visual del viatge (p. ex. fos a negre). La implementa la UI. */
export interface CarriletTransition {
  fadeOut(): Promise<void>;
  fadeIn(): Promise<void>;
}

export type CarriletArrivalHandler = (destStop: CarriletStop, dropPos: THREE.Vector3, yawRad: number) => void;

export const CARRILET_STOP_RADIUS_M = 18;
/** Parada activada des del primer minut: la de la seu de Foto-Film Calella. */
export const CARRILET_HOME_STOP_ID = 'parada_fabrica';

const STORAGE_KEY = 'ffc_carrilet_parades_activades_v1';
const EYE_HEIGHT_M = 1.68;

const KERB_BY_ID = new Map(CARRILET_KERB_PLACEMENTS.map((k) => [k.id, k]));
function makeStopLabelMaterial(label: string): THREE.MeshStandardMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35 });
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, canvas.width - 6, canvas.height - 6);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 38px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, canvas.width / 2, canvas.height / 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map: texture, color: 0xffffff, roughness: 0.35 });
}


/**
 * Parades del Carrilet: les 14 del plànol oficial (Gestvia-Carrilet.pdf, ruta urbana), més les del
 * joc que ha triat l'usuari (Llobet-Guri, Mercat Municipal, Far i Les Torretes). Totes surten de
 * blender/carrilet_stops_src.json i són al voral d'un carrer o carretera (blender/build_carrilet_stops.py).
 */
const CALELLA_CARRILET_STOPS: CarriletStop[] = CARRILET_KERB_PLACEMENTS.map((k) => ({
  id: k.id,
  name: k.name,
  lat: k.kerbLat,
  lon: k.kerbLon,
  elevationM: 0,
  description: k.description,
}));

/**
 * Carrilet de Calella com a viatge ràpid:
 * - Totes les parades estan obertes des del primer minut.
 * - Des de qualsevol parada, el jugador pot anar a l'instant a qualsevol altra parada,
 *   amb una transició curta (fos a negre). No hi ha teletransport lliure fora de les parades.
 * - El punt d'arribada sempre és al mig del carrer, mai dins d'un edifici.
 */
export class CarriletSystem {
  private readonly scene: THREE.Scene;
  private readonly loader: CalellaLoader;
  private readonly stopsGroup = new THREE.Group();
  /** Posició de cada marquesina (a terra). */
  private readonly stopPositions = new Map<string, THREE.Vector3>();
  /** Orientació de la marquesina (mira la calçada) de les parades amb voral generat. */
  private readonly stopYaws = new Map<string, number>();
  /** Punt on baixa el jugador (alçada dels ulls) i orientació cap al carrer obert. */
  private readonly arrivalPoints = new Map<string, { pos: THREE.Vector3; yaw: number }>();
  private readonly activated = new Set<string>();
  private readonly stopMarkers = new Map<string, THREE.Group>();
  private readonly changeListeners = new Set<() => void>();

  private groundSampler: ((x: number, z: number) => number) | null = null;
  private transition: CarriletTransition | null = null;
  private onArrival?: CarriletArrivalHandler;
  private onStopActivated?: (stop: CarriletStop) => void;
  private traveling = false;
  private currentStopId: string | null = null;

  constructor(scene: THREE.Scene, loader: CalellaLoader) {
    this.scene = scene;
    this.loader = loader;
    this.stopsGroup.name = 'Calella_Carrilet_Stops';
    this.scene.add(this.stopsGroup);

    this.loadActivated();
    this.computeStopPlacement();
    this.buildStopsInWorld();
  }

  // ---------------------------------------------------------------------------
  // Configuració
  // ---------------------------------------------------------------------------

  /**
   * Alçada del terreny quan no hi ha dades del nivell de Blender (entorn provisional low-poly).
   * Torna a col·locar les parades sobre el terreny.
   */
  setGroundSampler(sampler: (x: number, z: number) => number): void {
    this.groundSampler = sampler;
    this.computeStopPlacement();
    for (const [id, marker] of this.stopMarkers) {
      const p = this.stopPositions.get(id);
      if (p) marker.position.copy(p);
      marker.rotation.y = this.stopYaws.get(id) ?? 0;
    }
  }

  setTransition(transition: CarriletTransition): void {
    this.transition = transition;
  }

  /** Es crida en arribar: el joc hi mou el jugador (i el grup). */
  setOnArrival(cb: CarriletArrivalHandler): void {
    this.onArrival = cb;
  }

  setOnStopActivated(cb: (stop: CarriletStop) => void): void {
    this.onStopActivated = cb;
  }

  /** Avisa quan canvien les parades activades o la parada actual (per refrescar mapes). */
  onChange(cb: () => void): () => void {
    this.changeListeners.add(cb);
    return () => this.changeListeners.delete(cb);
  }

  // ---------------------------------------------------------------------------
  // Consultes
  // ---------------------------------------------------------------------------

  getStops(): CarriletStop[] {
    return CALELLA_CARRILET_STOPS;
  }

  isActivated(stopId: string): boolean {
    return this.activated.has(stopId);
  }

  getStopWorldPosition(stopId: string): THREE.Vector3 | null {
    return this.stopPositions.get(stopId)?.clone() ?? null;
  }

  /** Llista de parades amb l'estat i la posició per dibuixar-les al mapa del HUD. */
  getMapStops(): CarriletMapStop[] {
    return CALELLA_CARRILET_STOPS.map((stop) => {
      const p = this.stopPositions.get(stop.id);
      return {
        stop,
        activated: this.activated.has(stop.id),
        isCurrent: this.currentStopId === stop.id,
        worldX: p?.x ?? 0,
        worldZ: p?.z ?? 0,
      };
    });
  }

  getNearestStopToLatLon(lat: number, lon: number): { stop: CarriletStop; distanceM: number } {
    const local = this.loader.latLonToLocal(lat, lon, 0);
    return this.getNearestStop(new THREE.Vector3(local.x, 0, local.z));
  }

  getNearestStop(pos: THREE.Vector3): { stop: CarriletStop; distanceM: number } {
    let bestStop = CALELLA_CARRILET_STOPS[0];
    let bestDist = Infinity;

    for (const stop of CALELLA_CARRILET_STOPS) {
      const stopPos = this.stopPositions.get(stop.id);
      if (!stopPos) continue;
      const dist = Math.hypot(pos.x - stopPos.x, pos.z - stopPos.z);
      if (dist < bestDist) {
        bestDist = dist;
        bestStop = stop;
      }
    }
    return { stop: bestStop, distanceM: Math.round(bestDist) };
  }

  getStatus(playerPos: THREE.Vector3): CarriletStatus {
    const { stop: nearestStop, distanceM } = this.getNearestStop(playerPos);
    const atStop = distanceM <= CARRILET_STOP_RADIUS_M ? nearestStop : null;

    return {
      nearestStop,
      distanceToNearestM: distanceM,
      atStop,
      isTraveling: this.traveling,
      activatedCount: this.activated.size,
      totalStops: CALELLA_CARRILET_STOPS.length,
    };
  }

  /** Comprova si es pot viatjar ara cap a `destinationStopId` (sense moure res). */
  canTravel(playerPos: THREE.Vector3, destinationStopId: string): CarriletTravelResult {
    if (this.traveling) return { ok: false, message: 'Ja vas dins el Carrilet!' };

    const dest = CALELLA_CARRILET_STOPS.find((s) => s.id === destinationStopId);
    if (!dest) return { ok: false, message: 'Parada de destinació no trobada.' };

    const status = this.getStatus(playerPos);
    if (!status.atStop) {
      return {
        ok: false,
        message: `Has d’estar a una parada del Carrilet (la més propera és ${status.nearestStop.name}, a ${status.distanceToNearestM} m).`,
      };
    }
    if (dest.id === status.atStop.id) return { ok: false, message: 'Ja ets en aquesta parada.' };
    return { ok: true, message: '', destination: dest };
  }

  // ---------------------------------------------------------------------------
  // Accions
  // ---------------------------------------------------------------------------

  /**
   * Viatge ràpid: des de la parada actual fins a qualsevol parada oberta.
   * Fa la transició (si n'hi ha), mou el jugador amb `onArrival` i torna a mostrar l'escena.
   */
  async travelTo(playerPos: THREE.Vector3, destinationStopId: string): Promise<CarriletTravelResult> {
    const check = this.canTravel(playerPos, destinationStopId);
    if (!check.ok || !check.destination) return check;
    const dest = check.destination;

    this.traveling = true;
    this.emitChange();
    try {
      if (this.transition) await this.transition.fadeOut();
      const arrival = this.getArrivalPoint(dest.id);
      this.onArrival?.(dest, arrival.pos.clone(), arrival.yaw);
      this.currentStopId = dest.id;
      if (this.transition) await this.transition.fadeIn();
    } finally {
      this.traveling = false;
      this.emitChange();
    }
    return { ok: true, message: `🚌 Has arribat amb el Carrilet a: ${dest.name}!`, destination: dest };
  }

  /**
   * Cal cridar-ho cada fotograma: activa les parades quan el jugador hi arriba caminant
   * i manté quina és la parada actual.
   */
  update(playerPos: THREE.Vector3): void {
    if (this.traveling) return;
    const { stop, distanceM } = this.getNearestStop(playerPos);
    const here = distanceM <= CARRILET_STOP_RADIUS_M ? stop.id : null;
    let changed = false;
    if (here !== this.currentStopId) {
      this.currentStopId = here;
      changed = true;
    }
    if (here && !this.activated.has(here)) {
      this.activateStop(here);
      this.onStopActivated?.(stop);
      changed = false; // activateStop ja avisa
    }
    if (changed) this.emitChange();
  }

  /** Activa una parada (també útil per a proves o recompenses). */
  activateStop(stopId: string): void {
    if (this.activated.has(stopId) || !CALELLA_CARRILET_STOPS.some((s) => s.id === stopId)) return;
    this.activated.add(stopId);
    this.saveActivated();
    this.refreshMarker(stopId);
    this.emitChange();
  }

  // ---------------------------------------------------------------------------
  // Intern
  // ---------------------------------------------------------------------------

  private getArrivalPoint(stopId: string): { pos: THREE.Vector3; yaw: number } {
    const known = this.arrivalPoints.get(stopId);
    if (known) return known;
    const p = this.stopPositions.get(stopId) ?? new THREE.Vector3();
    return { pos: new THREE.Vector3(p.x + 2.5, p.y + EYE_HEIGHT_M, p.z + 2.5), yaw: 0 };
  }

  /**
   * Situa cada parada al carrer. Amb el nivell de Blender, busca el punt de carrer lliure més
   * proper a la coordenada real (la mateixa lògica que l'aparició inicial del jugador) i hi
   * deixa el jugador mirant cap a la direcció més oberta; la marquesina queda just al costat.
   */
  private computeStopPlacement(): void {
    const hasLevel = this.loader.getLevelData() !== null;
    for (const stop of CALELLA_CARRILET_STOPS) {
      const local = this.loader.latLonToLocal(stop.lat, stop.lon, stop.elevationM);
      const ground = (x: number, z: number): number =>
        hasLevel ? this.loader.getGroundHeight(x, z) : this.groundSampler ? this.groundSampler(x, z) : local.y;

      const kerb = KERB_BY_ID.get(stop.id);
      if (kerb) {
        this.placeOnKerb(stop.id, kerb, ground);
      } else if (hasLevel) {
        let drop = this.loader.findStreetSpawn(new THREE.Vector3(local.x, 0, local.z), EYE_HEIGHT_M, 60, 3);
        if (this.loader.getClearance(drop.x, drop.z, 3) < 3) {
          // Carrers estrets: amplia la cerca abans de conformar-se amb un racó
          drop = this.loader.findStreetSpawn(new THREE.Vector3(local.x, 0, local.z), EYE_HEIGHT_M, 120, 3);
        }
        drop = this.awayFromCrowds(drop);
        const yaw = this.getArrivalHeading(drop.x, drop.z);
        this.arrivalPoints.set(stop.id, { pos: drop, yaw });
        // Marquesina 3 m a un costat del jugador (perpendicular a on mira), si hi ha lloc
        const sideX = Math.cos(yaw);
        const sideZ = -Math.sin(yaw);
        let sx = drop.x;
        let sz = drop.z;
        for (const sign of [1, -1]) {
          const cx = drop.x + sideX * 3 * sign;
          const cz = drop.z + sideZ * 3 * sign;
          if (!this.loader.isBlocked(cx, cz)) {
            sx = cx;
            sz = cz;
            break;
          }
        }
        this.stopPositions.set(stop.id, new THREE.Vector3(sx, ground(sx, sz), sz));
      } else {
        const pos = new THREE.Vector3(local.x, ground(local.x, local.z), local.z);
        this.stopPositions.set(stop.id, pos);
        this.arrivalPoints.set(stop.id, {
          pos: new THREE.Vector3(pos.x + 2.5, ground(pos.x + 2.5, pos.z + 2.5) + EYE_HEIGHT_M, pos.z + 2.5),
          yaw: 0,
        });
      }
    }
  }

  /**
   * Parada amb posició de voral generada (blender/build_carrilet_stops.py): la marquesina queda a la
   * vorera mirant la calçada, alineada amb el carrer, i el jugador arriba al costat, mirant carrer avall.
   * Si la màscara de col·lisions marca el punt com a ocupat (façana molt arran), s'acosta cap a la calçada.
   */
  private placeOnKerb(stopId: string, kerb: CarriletKerbPlacement, ground: (x: number, z: number) => number): void {
    const local = this.loader.latLonToLocal(kerb.kerbLat, kerb.kerbLon, 0);
    const toRoadX = -Math.sin(kerb.faceRoadYaw);
    const toRoadZ = -Math.cos(kerb.faceRoadYaw);
    let x = local.x;
    let z = local.z;
    // Primer s'acosta a la calçada; si continua ocupat (cotxe aparcat, façana arran), llisca pel voral
    search: for (const along of [0, 2, -2, 4, -4, 6, -6, 8, -8, 10, -10]) {
      for (let k = 0; k < 6; k++) {
        const cx = local.x + kerb.roadDirX * along + toRoadX * 0.5 * k;
        const cz = local.z + kerb.roadDirZ * along + toRoadZ * 0.5 * k;
        if (!this.loader.isBlocked(cx, cz)) {
          x = cx;
          z = cz;
          break search;
        }
      }
    }
    this.stopPositions.set(stopId, new THREE.Vector3(x, ground(x, z), z));
    this.stopYaws.set(stopId, kerb.faceRoadYaw);
    // Arribada: 3,5 m carrer avall per la vorera, fora de la marquesina
    let ax = x + kerb.roadDirX * 3.5;
    let az = z + kerb.roadDirZ * 3.5;
    if (this.loader.isBlocked(ax, az)) {
      ax = x - kerb.roadDirX * 3.5;
      az = z - kerb.roadDirZ * 3.5;
    }
    this.arrivalPoints.set(stopId, {
      pos: new THREE.Vector3(ax, ground(ax, az) + EYE_HEIGHT_M, az),
      yaw: Math.atan2(-kerb.roadDirX, -kerb.roadDirZ),
    });
  }

  /**
   * Els grups de vianants es concentren a 2-6 m del centre de cada localització; si el jugador
   * hi arribés, la càmera en 3a persona quedaria dins d'algú. Busca un punt de carrer proper a
   * més de 9 m de qualsevol centre de localització.
   */
  private awayFromCrowds(drop: THREE.Vector3): THREE.Vector3 {
    const centers = this.loader
      .getLocations()
      .map((l) => this.loader.latLonToLocal(l.lat, l.lon, 0))
      .filter((c) => Math.hypot(c.x - drop.x, c.z - drop.z) < 40);
    const isCrowded = (x: number, z: number) => centers.some((c) => Math.hypot(c.x - x, c.z - z) < 9);
    if (!isCrowded(drop.x, drop.z)) return drop;
    for (let r = 4; r <= 24; r += 2) {
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        const x = drop.x + Math.cos(a) * r;
        const z = drop.z + Math.sin(a) * r;
        if (this.loader.isBlocked(x, z) || isCrowded(x, z)) continue;
        if (this.loader.getClearance(x, z, 3) < 2.5) continue;
        return new THREE.Vector3(x, this.loader.getGroundHeight(x, z) + EYE_HEIGHT_M, z);
      }
    }
    return drop;
  }

  /**
   * Orientació d'arribada (convenció de PlayerController: endavant = (-sin, -cos)): cap al carrer
   * més llarg i obert, evitant mirar contra un pendent (Capaspre, Far, Les Torretes).
   */
  private getArrivalHeading(x: number, z: number): number {
    const h0 = this.loader.getGroundHeight(x, z);
    let bestYaw = this.loader.getOpenHeading(x, z);
    let bestScore = -Infinity;
    for (let k = 0; k < 24; k++) {
      const yaw = (k / 24) * Math.PI * 2;
      const dx = -Math.sin(yaw);
      const dz = -Math.cos(yaw);
      let d = 0;
      while (d < 80 && !this.loader.isBlocked(x + dx * d, z + dz * d)) d += 2;
      let back = 0;
      while (back < 8 && !this.loader.isBlocked(x - dx * back, z - dz * back)) back += 1;
      const rise = this.loader.getGroundHeight(x + dx * 12, z + dz * 12) - h0;
      const score = d + Math.min(back, 6) * 8 - Math.max(0, rise) * 12;
      if (score > bestScore) {
        bestScore = score;
        bestYaw = yaw;
      }
    }
    return bestYaw;
  }

  private buildStopsInWorld(): void {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4, metalness: 0.3 });
    const shelterMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.5,
      transparent: true,
      opacity: 0.78,
    });

    for (const stop of CALELLA_CARRILET_STOPS) {
      const pos = this.stopPositions.get(stop.id);
      if (!pos) continue;

      const stopGroup = new THREE.Group();
      stopGroup.name = `Carrilet_${stop.id}`;
      stopGroup.position.copy(pos);
      stopGroup.rotation.y = this.stopYaws.get(stop.id) ?? 0;

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 3.2, 8), poleMat);
      pole.position.y = 1.6;
      const sign = new THREE.Mesh(
        new THREE.BoxGeometry(0.9, 0.55, 0.12),
        new THREE.MeshStandardMaterial({ roughness: 0.35 })
      );
      sign.name = 'sign';
      sign.position.y = 3.0;

      if (stop.id === 'parada_roques_oest') {
        const poolLabel = new THREE.Mesh(
          new THREE.BoxGeometry(2.35, 0.48, 0.08),
          makeStopLabelMaterial('PISCINA MUNICIPAL')
        );
        poolLabel.name = 'labelPiscinaMunicipal';
        poolLabel.position.set(-1.2, 3.58, -0.08);
        stopGroup.add(poolLabel);
      }

      const roof = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.12, 1.4), shelterMat);
      roof.position.set(-1.2, 2.5, 0);
      const bench = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.45, 0.6), poleMat);
      bench.position.set(-1.2, 0.35, 0);

      const zoneRing = new THREE.Mesh(
        new THREE.RingGeometry(4.5, 4.9, 28),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.4, side: THREE.DoubleSide })
      );
      zoneRing.name = 'ring';
      zoneRing.rotation.x = -Math.PI / 2;
      zoneRing.position.y = 0.06;

      stopGroup.add(pole, sign, roof, bench, zoneRing);
      this.stopsGroup.add(stopGroup);
      this.stopMarkers.set(stop.id, stopGroup);
      this.refreshMarker(stop.id);
    }
  }

  /** Activada: rètol blau i anella daurada; pendent: rètol gris i anella blanca tènue. */
  private refreshMarker(stopId: string): void {
    const marker = this.stopMarkers.get(stopId);
    if (!marker) return;
    const on = this.activated.has(stopId);
    const sign = marker.getObjectByName('sign') as THREE.Mesh | undefined;
    const ring = marker.getObjectByName('ring') as THREE.Mesh | undefined;
    if (sign) {
      const m = sign.material as THREE.MeshStandardMaterial;
      m.color.set(on ? 0x0284c7 : 0x64748b);
      m.emissive.set(on ? 0x0b4a6f : 0x000000);
    }
    if (ring) {
      const m = ring.material as THREE.MeshBasicMaterial;
      m.color.set(on ? 0xf59e0b : 0xf8fafc);
      m.opacity = on ? 0.45 : 0.22;
    }
  }

  private loadActivated(): void {
    // Les parades són transport públic, no una recompensa bloquejada:
    // totes estan disponibles des de l'inici, també en partides antigues.
    for (const stop of CALELLA_CARRILET_STOPS) this.activated.add(stop.id);
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const ids: unknown = JSON.parse(raw);
      if (!Array.isArray(ids)) return;
      for (const id of ids) {
        if (typeof id === 'string' && CALELLA_CARRILET_STOPS.some((s) => s.id === id)) this.activated.add(id);
      }
    } catch {
      // Ignora errors de localStorage en entorns restringits
    }
  }

  private saveActivated(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...this.activated]));
    } catch {
      // Ignora errors de localStorage en entorns restringits
    }
  }

  private emitChange(): void {
    for (const cb of this.changeListeners) cb();
  }
}
