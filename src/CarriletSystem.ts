import * as THREE from 'three';
import type { CalellaLoader } from './CalellaLoader';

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
  atStop: CarriletStop | null;
  phase: 'idle' | 'waiting' | 'arrived';
  waitRemainingSec: number;
  destinationStop: CarriletStop | null;
}

export const CARRILET_STOP_RADIUS_M = 18;
export const CARRILET_ARRIVAL_WAIT_SEC = 3.5;

const CALELLA_CARRILET_STOPS: CarriletStop[] = [
  {
    id: 'parada_fabrica',
    name: 'Fàbrica Llobet-Guri (N-II)',
    lat: 41.61761,
    lon: 2.66137,
    elevationM: 5,
    description: 'Davant la seu de Foto-Film Calella i el Festimatge.',
  },
  {
    id: 'parada_hospital',
    name: 'Hospital de Calella (N-II)',
    lat: 41.6159,
    lon: 2.6512,
    elevationM: 6,
    description: 'Eix de la carretera N-II i rotonda d’accés oest.',
  },
  {
    id: 'parada_parc_dalmau',
    name: 'Parc Dalmau (Pati de l’Ós)',
    lat: 41.6165,
    lon: 2.658,
    elevationM: 18,
    description: 'Zona boscosa, pins centenaris i miradors interiors.',
  },
  {
    id: 'parada_esglesia',
    name: 'Plaça de l’Església (Nucli Antic)',
    lat: 41.61375,
    lon: 2.65833,
    elevationM: 4,
    description: 'Centre històric, sardanes, geganters i comerços.',
  },
  {
    id: 'parada_estacio',
    name: 'Estació R1 / Passeig Puigvert',
    lat: 41.61319,
    lon: 2.66256,
    elevationM: 3,
    description: 'Passeig marítim, La Fira, via R1 i Platja Gran.',
  },
  {
    id: 'parada_garbi',
    name: 'Platja de Garbí (Zona Hotelera)',
    lat: 41.6095,
    lon: 2.6518,
    elevationM: 3,
    description: 'Passeig de les Roques, esports de platja i hotels.',
  },
  {
    id: 'parada_far',
    name: 'Far de Calella / Roca Grossa',
    lat: 41.6075,
    lon: 2.6462,
    elevationM: 42,
    description: 'Penya-segat del Far, cales i animals marins.',
  },
  {
    id: 'parada_torretes',
    name: 'Mirador de Les Torretes',
    lat: 41.6089,
    lon: 2.6425,
    elevationM: 76,
    description: 'Turó de Les Torretes i panoràmica completa de Calella.',
  },
];

/**
 * Sistema de transport públic realista de Calella (Carrilet / Bus Urbà):
 * - No hi ha teletransport lliure.
 * - Cal apropar-se a una parada senyalitzada, esperar uns segons a que arribi el Carrilet
 *   i triar a quina parada de destinació vols baixar.
 */
export class CarriletSystem {
  private readonly scene: THREE.Scene;
  private readonly loader: CalellaLoader;
  private readonly stopsGroup = new THREE.Group();
  private readonly trainGroup = new THREE.Group();
  private readonly stopPositions = new Map<string, THREE.Vector3>();

  private phase: 'idle' | 'waiting' | 'arrived' = 'idle';
  private waitRemainingSec = 0;
  private originStop: CarriletStop | null = null;
  private destinationStop: CarriletStop | null = null;
  private onTripCompleted?: (destStop: CarriletStop, destWorldPos: THREE.Vector3) => void;

  constructor(scene: THREE.Scene, loader: CalellaLoader) {
    this.scene = scene;
    this.loader = loader;
    this.stopsGroup.name = 'Calella_Carrilet_Stops';
    this.trainGroup.name = 'Calella_Carrilet_Vehicle';
    this.scene.add(this.stopsGroup);
    this.scene.add(this.trainGroup);

    this.buildStopsInWorld();
    this.buildCarriletVehicle();
  }

  setOnTripCompleted(cb: (destStop: CarriletStop, destWorldPos: THREE.Vector3) => void): void {
    this.onTripCompleted = cb;
  }

  getStops(): CarriletStop[] {
    return CALELLA_CARRILET_STOPS;
  }

  getStopWorldPosition(stopId: string): THREE.Vector3 | null {
    return this.stopPositions.get(stopId)?.clone() ?? null;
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
      phase: this.phase,
      waitRemainingSec: Number(Math.max(0, this.waitRemainingSec).toFixed(1)),
      destinationStop: this.destinationStop,
    };
  }

  /**
   * Demana el Carrilet des de la parada actual cap a la parada de destinació triada.
   * Triga CARRILET_ARRIVAL_WAIT_SEC segons a arribar abans de portar-te al destí.
   */
  requestRide(
    playerPos: THREE.Vector3,
    destinationStopId: string
  ): { ok: boolean; message: string } {
    if (this.phase === 'waiting') {
      return {
        ok: false,
        message: `El Carrilet ja ve cap aquí! Arriba en ${this.waitRemainingSec.toFixed(1)} s.`,
      };
    }

    const status = this.getStatus(playerPos);
    if (!status.atStop) {
      return {
        ok: false,
        message: `Has d’estar a una parada de bus/carrilet (la més propera és ${status.nearestStop.name}, a ${status.distanceToNearestM} m).`,
      };
    }

    const dest = CALELLA_CARRILET_STOPS.find((s) => s.id === destinationStopId);
    if (!dest) {
      return { ok: false, message: 'Parada de destinació no trobada.' };
    }
    if (dest.id === status.atStop.id) {
      return { ok: false, message: 'Ja ets en aquesta parada.' };
    }

    this.originStop = status.atStop;
    this.destinationStop = dest;
    this.waitRemainingSec = CARRILET_ARRIVAL_WAIT_SEC;
    this.phase = 'waiting';
    this.trainGroup.visible = true;

    return {
      ok: true,
      message: `🚌 Carrilet sol·licitat a ${status.atStop.name}! Arriba en ${CARRILET_ARRIVAL_WAIT_SEC} s cap a ${dest.name}.`,
    };
  }

  cancelRide(): void {
    this.phase = 'idle';
    this.waitRemainingSec = 0;
    this.originStop = null;
    this.destinationStop = null;
    this.trainGroup.visible = false;
  }

  update(deltaSec: number, playerPos: THREE.Vector3, isScenePaused = false): void {
    if (isScenePaused || this.phase !== 'waiting') return;

    // Si el jugador marxa caminant lluny de la parada mentre espera, cancel·lem
    if (this.originStop) {
      const originPos = this.stopPositions.get(this.originStop.id);
      if (originPos) {
        const dist = Math.hypot(playerPos.x - originPos.x, playerPos.z - originPos.z);
        if (dist > CARRILET_STOP_RADIUS_M + 8) {
          this.cancelRide();
          return;
        }
        // Anima el trenet apropant-se a la parada
        const progress = 1 - Math.max(0, this.waitRemainingSec / CARRILET_ARRIVAL_WAIT_SEC);
        const approachOffset = (1 - progress) * 42;
        this.trainGroup.position.set(originPos.x + approachOffset, originPos.y, originPos.z + 4);
        this.trainGroup.rotation.y = Math.PI / 2;
      }
    }

    this.waitRemainingSec -= deltaSec;
    if (this.waitRemainingSec <= 0 && this.destinationStop) {
      const dest = this.destinationStop;
      const destPos = this.stopPositions.get(dest.id)?.clone() ?? new THREE.Vector3(0, 0, 0);
      this.phase = 'arrived';
      this.waitRemainingSec = 0;
      this.trainGroup.visible = false;
      this.originStop = null;
      this.destinationStop = null;
      this.phase = 'idle';

      // El jugador baixa just al costat de la parada de destí
      const dropPos = new THREE.Vector3(destPos.x + 2.5, destPos.y + 1.68, destPos.z + 2.5);
      this.onTripCompleted?.(dest, dropPos);
    }
  }

  private buildStopsInWorld(): void {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4, metalness: 0.3 });
    const signMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35 });
    const shelterMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.5,
      transparent: true,
      opacity: 0.78,
    });
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
    });

    for (const stop of CALELLA_CARRILET_STOPS) {
      const local = this.loader.latLonToLocal(stop.lat, stop.lon, stop.elevationM);
      const pos = new THREE.Vector3(local.x, local.y, local.z);
      this.stopPositions.set(stop.id, pos);

      const stopGroup = new THREE.Group();
      stopGroup.position.copy(pos);

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 3.2, 8), poleMat);
      pole.position.y = 1.6;
      const sign = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.55, 0.12), signMat);
      sign.position.y = 3.0;

      const roof = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.12, 1.4), shelterMat);
      roof.position.set(-1.2, 2.5, 0);
      const bench = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.45, 0.6), poleMat);
      bench.position.set(-1.2, 0.35, 0);

      const zoneRing = new THREE.Mesh(new THREE.RingGeometry(4.5, 4.9, 28), ringMat);
      zoneRing.rotation.x = -Math.PI / 2;
      zoneRing.position.y = 0.06;

      stopGroup.add(pole, sign, roof, bench, zoneRing);
      this.stopsGroup.add(stopGroup);
    }
  }

  private buildCarriletVehicle(): void {
    const locoMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.35 });
    const cabinMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 });

    const loco = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.0, 2.2), locoMat);
    loco.position.y = 1.2;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.25, 2.4), trimMat);
    roof.position.y = 2.3;
    const wagon = new THREE.Mesh(new THREE.BoxGeometry(4.8, 1.9, 2.2), trimMat);
    wagon.position.set(-5.2, 1.15, 0);
    const frontWindow = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.9, 1.8), cabinMat);
    frontWindow.position.set(2.1, 1.4, 0);

    this.trainGroup.add(loco, roof, wagon, frontWindow);
    this.trainGroup.visible = false;
  }
}
