/** Fa sortir les trobades, les fa marxar i jutja la foto. N'hi ha com a molt una alhora. */
import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';
import type { PersonCategory } from '../types';
import type { MapData, MapPoi } from '../ui/hud/MapData';
import { hasLineOfSight } from '../world/ArrivalZones';
import type { PeopleRenderer } from '../people/PeopleRenderer';
import { EncounterCast } from './EncounterCast';
import {
  ENCOUNTER_TUNING as T,
  isInSeason,
  judgeShot,
  pickEncounter,
  type Encounter,
  type EncounterId,
  type EncounterMoment,
  type EncounterShot,
  type PersonInFrame,
} from './Encounters';

/** Fins on es busca un lloc pla i lliure al voltant del punt volgut (m). */
const SPOT_SEARCH_M = 24;
/** Fins on es camina per la sorra per arribar a l'aigua (m). */
const SHORE_SEARCH_M = 120;
/** Alçada d'una persona i del centre del cos (m). */
const PERSON_M = 1.75;
const CHEST_M = 1.05;

interface ActiveEncounter {
  encounter: Encounter;
  poi: MapPoi;
  center: THREE.Vector3;
  leftSec: number;
  greeted: boolean;
}

export type FrameProjector = (point: THREE.Vector3) => { x: number; y: number; sizeOf: (metres: number) => number } | null;

/** Com surt pel visor una persona amb els peus a `at`. */
export function readPerson(project: FrameProjector, at: THREE.Vector3, sees: () => boolean): PersonInFrame {
  const f = project(at.clone().setY(at.y + CHEST_M));
  return f
    ? { x: f.x, y: f.y, height: f.sizeOf(PERSON_M), isVisible: sees() }
    : { x: 0, y: 0, height: 0, isVisible: false };
}

export type EncounterEvent = { type: 'appeared' | 'greeted' | 'left'; encounter: Encounter; poi: MapPoi };

export class EncounterDirector {
  private readonly cast: EncounterCast;
  private active: ActiveEncounter | null = null;
  private last: EncounterId | null = null;
  private waitSec: number = T.firstDelaySec;

  constructor(
    scene: THREE.Scene,
    private readonly loader: CalellaLoader,
    private readonly map: MapData,
    people: PeopleRenderer,
    private readonly random: () => number = Math.random
  ) {
    this.cast = new EncounterCast(scene, people);
  }

  getPois(): readonly MapPoi[] {
    return this.active ? [this.active.poi] : [];
  }

  getActive(): Encounter | null {
    return this.active?.encounter ?? null;
  }

  /** `canStart`: res més important en marxa (tutorial, cursa, botiga…). */
  update(
    deltaSec: number,
    player: THREE.Vector3,
    camera: THREE.Vector3,
    moment: EncounterMoment,
    opts: { canStart: boolean; isAiming: boolean }
  ): EncounterEvent | null {
    const a = this.active;
    if (!a) {
      if (!opts.canStart) return null;
      this.waitSec -= deltaSec;
      if (this.waitSec > 0) return null;
      this.waitSec = T.retrySec;
      const next = pickEncounter(moment, (e) => this.distanceTo(e, player), this.last, this.random);
      return next && this.start(next, player) ? this.event('appeared') : null;
    }
    const distance = Math.hypot(a.center.x - player.x, a.center.z - player.z);
    a.leftSec -= deltaSec;
    const isOver = a.leftSec <= 0 || !isInSeason(a.encounter, moment);
    // Mai no desapareix davant del visor ni quan hi ets a tocar
    if (distance > T.leaveDistM || (isOver && distance > T.waitDistM && !opts.isAiming)) {
      const event = this.event('left');
      this.finish();
      return event;
    }
    if (a.encounter.id === 'vei' && distance < T.greetDistM) this.cast.turnTo(camera, deltaSec);
    this.cast.update(deltaSec, camera);
    if (!a.greeted && distance < T.greetDistM && this.sees(player, a.center)) {
      a.greeted = true;
      return this.event('greeted');
    }
    return null;
  }

  /** Fa sortir una trobada concreta. Fals si no hi ha lloc. */
  start(encounter: Encounter, player: THREE.Vector3): boolean {
    const center = this.findSpot(encounter, player);
    if (!center) return false;
    this.active = {
      encounter,
      center,
      leftSec: T.lastSec,
      greeted: false,
      poi: {
        id: `trobada_${encounter.id}`,
        name: encounter.title,
        x: center.x,
        z: center.z,
        kind: 'encounter',
        circuit: null,
        isHero: false,
        location: null,
        stop: null,
        arrivalRadiusM: T.greetDistM,
      },
    };
    // El pescador mira al mar (+Z); els altres, cap a tu
    const yaw = encounter.id === 'pescador' ? Math.PI : Math.atan2(center.x - player.x, center.z - player.z);
    this.cast.show(encounter.id, encounter.people, center, yaw, (x, z) => this.loader.getGroundHeight(x, z));
    return true;
  }

  /** Treu la trobada i comença a comptar l'espera de la següent. */
  finish(): void {
    if (this.active) this.last = this.active.encounter.id;
    this.active = null;
    this.waitSec = T.gapSec;
    this.cast.hide();
  }

  /** Què surt a la foto que es faria ara. */
  judge(project: FrameProjector, eye: THREE.Vector3): EncounterShot {
    if (!this.active) return 'none';
    return judgeShot(this.cast.getPositions().map((at) => readPerson(project, at, () => this.sees(eye, at))));
  }

  /** La gent de la trobada també compta com a persones de la foto. */
  personCategory(shot: EncounterShot): PersonCategory | null {
    if (shot !== 'good' || !this.active) return null;
    return this.active.encounter.people > 2 ? 'grup' : 'model_retrat';
  }

  private event(type: EncounterEvent['type']): EncounterEvent | null {
    return this.active && { type, encounter: this.active.encounter, poi: this.active.poi };
  }

  private sees(from: THREE.Vector3, to: THREE.Vector3): boolean {
    return hasLineOfSight(from.x, from.z, to.x, to.z, (x, z) => this.loader.isBlocked(x, z));
  }

  private distanceTo(e: Encounter, player: THREE.Vector3): number | null {
    if (!e.place) return null;
    const p = this.loader.latLonToLocal(e.place.lat, e.place.lon, 0);
    return Math.hypot(p.x - player.x, p.z - player.z);
  }

  private findSpot(e: Encounter, player: THREE.Vector3): THREE.Vector3 | null {
    if (e.place) {
      const p = this.loader.latLonToLocal(e.place.lat, e.place.lon, 0);
      const spot = this.freeSpotNear(p.x, p.z, e.people > 1 ? 2.5 : 1);
      return spot && e.id === 'pescador' ? this.toShore(spot) : spot;
    }
    // Un carrer dels voltants, prou lluny perquè no surti del no-res davant teu
    for (let i = 0; i < 12; i++) {
      const angle = this.random() * Math.PI * 2;
      const r = 45 + this.random() * 45;
      const street = this.map.getRouter()?.snap(player.x + Math.cos(angle) * r, player.z + Math.sin(angle) * r);
      const d = street ? Math.hypot(street.x - player.x, street.z - player.z) : 0;
      if (!street || d < T.minDistM || d > T.maxDistM) continue;
      // Al costat del carrer i no al mig, però sempre a la vista des del carrer
      const spot = this.freeSpotNear(street.x, street.z, 1, 4, (x, z) => this.sees(new THREE.Vector3(street.x, 0, street.z), new THREE.Vector3(x, 0, z)));
      if (spot) return spot;
    }
    return null;
  }

  /** Baixa cap al mar (+Z) fins a la vora de l'aigua. */
  private toShore(from: THREE.Vector3): THREE.Vector3 {
    let z = from.z;
    while (z - from.z < SHORE_SEARCH_M && this.isClear(from.x, z + 1, 1)) z++;
    return new THREE.Vector3(from.x, this.loader.getGroundHeight(from.x, z), z);
  }

  private freeSpotNear(x: number, z: number, clearM: number, fromM = 0, accepts = (_x: number, _z: number) => true): THREE.Vector3 | null {
    for (let r = fromM; r <= SPOT_SEARCH_M; r += 2) {
      const steps = r === 0 ? 1 : 12;
      for (let i = 0; i < steps; i++) {
        const angle = (i / steps) * Math.PI * 2;
        const cx = x + Math.cos(angle) * r;
        const cz = z + Math.sin(angle) * r;
        if (this.isClear(cx, cz, clearM) && accepts(cx, cz)) return new THREE.Vector3(cx, this.loader.getGroundHeight(cx, cz), cz);
      }
    }
    return null;
  }

  private isClear(x: number, z: number, clearM: number): boolean {
    const y = this.loader.getGroundHeight(x, z);
    if (this.loader.isBlocked(x, z) || y <= (this.loader.getLevelData()?.seaLevel ?? -Infinity) + 0.15) return false;
    for (let i = 0; i < 8; i++) {
      const px = x + Math.cos((i * Math.PI) / 4) * clearM;
      const pz = z + Math.sin((i * Math.PI) / 4) * clearM;
      if (this.loader.isBlocked(px, pz) || Math.abs(this.loader.getGroundHeight(px, pz) - y) > 0.35 * clearM) return false;
    }
    return true;
  }
}
