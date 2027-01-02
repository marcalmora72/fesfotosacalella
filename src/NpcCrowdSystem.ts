import * as THREE from 'three';
import type { CalellaLoader } from './CalellaLoader';
import { PhotographerAvatar } from './PhotographerModel';
import { NO_CAMERA, STREET_MODELS, dressed, randomColors } from './people/PeopleLooks';
import type { PeopleRenderer, Person } from './people/PeopleRenderer';
import { nearestStand, randomReachable, type WalkGround } from './people/WalkPaths';
import { walkGroundOf } from './people/walkGround';
import { PASSERBY_POSES, type BodyPose } from './selfie/SelfieMode';
import { readPerson, type FrameProjector } from './encounters/EncounterDirector';
import type { PersonInFrame } from './encounters/Encounters';
import { GREETING_TUNING, POPULARITY_LEVELS, type PopularityLevel } from './progression/Popularity';
import { hasLineOfSight } from './world/ArrivalZones';
import type { PersonCategory, PhotoMetadata } from './types';

/** Vianants que posen quan els enfoques. */
const POSER_TUNING = {
  /** Quina part del centre de la pantalla compta. Fins on s'hi fixen depèn de la popularitat (poseM). */
  centerNdc: 0.45,
  /** Temps d'enfocar-los fins que posen, i de deixar-ho fins que continuen (s). */
  noticeSec: 0.4,
  releaseSec: 1.2,
  turnRate: 6,
  /** Fins aquí (m) es prepara el personatge complet, l'únic que pot posar. */
  prepareM: 40,
} as const;

const WALK_TUNING = {
  /** Fins on s'allunyen del seu lloc (m). */
  roamM: 30,
  modelRoamM: 5,
  /** Quant s'aturen en arribar a un lloc (s). */
  restSec: [1, 6],
  turnRate: 7,
} as const;

/** Vianant amb cara i braços, capaç de posar. El cos es crea quan t'hi acostes. */
interface Poser {
  avatar: PhotographerAvatar | null;
  pose: BodyPose;
  aimedSec: number;
  releaseSec: number;
  isPosing: boolean;
  /** Salutació en curs, i espera fins a la següent (s). */
  greetSec: number;
  greetWaitSec: number;
}

interface NpcAgent {
  poser: Poser | null;
  person: Person;
  homePos: THREE.Vector3;
  /** On va caminant, o null si està aturat. */
  targetPos: THREE.Vector3 | null;
  restSec: number;
  speed: number;
  role: 'walker' | 'group_member' | 'model';
  zoneId: string;
}

export class NpcCrowdSystem {
  private readonly scene: THREE.Scene;
  private readonly loader: CalellaLoader;
  private readonly ground: WalkGround;
  private readonly agents: NpcAgent[] = [];
  private readonly poserGroup = new THREE.Group();
  /** Espera fins que un altre vianant pugui saludar (s). */
  private greetGapSec = 0;
  /** Més enllà d'això una persona surt massa petita encara que hi hagi zoom (m). */
  private static readonly PORTRAIT_MAX_M = 90;
  private readonly zonePopularity = new Map<string, number>();

  constructor(scene: THREE.Scene, loader: CalellaLoader, private readonly people: PeopleRenderer) {
    this.scene = scene;
    this.loader = loader;
    this.ground = walkGroundOf(loader);
    this.poserGroup.name = 'Calella_NPC_Posers';
    this.scene.add(this.poserGroup);
    this.spawnInitialCrowd();
  }

  private spawnInitialCrowd(): void {
    const keyZones = [
      'fabrica_llobet_guri',
      'passeig_manuel_puigvert',
      'esglesia_santa_maria',
      'platja_gran_caseta_barques',
      'mercat_municipal',
    ];

    const locations = this.loader.getLocations();
    for (const zoneId of keyZones) {
      const loc = locations.find((l) => l.id === zoneId);
      if (!loc) continue;
      const center = this.loader.latLonToGround(loc.lat, loc.lon, loc.elevationM);

      // 4 vianants + 2 membres de grup + 1 model per zona clau
      for (let i = 0; i < 7; i++) {
        const role: NpcAgent['role'] = i < 4 ? 'walker' : i < 6 ? 'group_member' : 'model';
        this.createAgent(zoneId, new THREE.Vector3(center.x, center.y, center.z), role, i === 0 || role === 'model');
      }
    }
  }

  private createAgent(zoneId: string, center: THREE.Vector3, role: NpcAgent['role'], poses = false): void {
    // El lloc pot ser dins d'un edifici: la gent surt al carrer del davant
    const home = nearestStand(this.ground, center.x, center.z) ?? center;
    const radius = role === 'group_member' ? 6 : WALK_TUNING.roamM;
    const start = randomReachable(this.ground, home, home, radius) ?? home;
    const index = this.agents.length;
    const person = this.people.add(STREET_MODELS[index % STREET_MODELS.length], randomColors());
    person.position.set(start.x, this.loader.getGroundHeight(start.x, start.z), start.z);
    person.yaw = Math.random() * Math.PI * 2;

    this.agents.push({
      poser: poses
        ? { avatar: null, pose: PASSERBY_POSES[index % 2], aimedSec: 0, releaseSec: 0, isPosing: false, greetSec: 0, greetWaitSec: 0 }
        : null,
      person,
      homePos: new THREE.Vector3(home.x, center.y, home.z),
      targetPos: null,
      restSec: Math.random() * 2,
      speed: role === 'model' ? 0.6 : role === 'group_member' ? 0.9 : 1.4 + Math.random() * 0.6,
      role,
      zoneId,
    });
  }

  /**
   * Mecànica inspirada en "We Become What We Behold":
   * Les fotos entregades o exposades a La Fira augmenten l'afluència i els models en aquella zona.
   */
  reactToPublishedPhoto(photo: PhotoMetadata): void {
    if (!photo.locationId) return;
    const prev = this.zonePopularity.get(photo.locationId) ?? 0;
    const boost = photo.competition === 'la_fira' || photo.competition === 'festimatge' ? 2 : 1;
    const next = Math.min(8, prev + boost);
    this.zonePopularity.set(photo.locationId, next);

    const loc = this.loader.getLocations().find((l) => l.id === photo.locationId);
    if (!loc) return;
    const center = this.loader.latLonToGround(loc.lat, loc.lon, loc.elevationM);

    // Afegir nous visitants o models atrets per la tendència
    const role: NpcAgent['role'] = photo.personCategory === 'model_retrat' ? 'model' : 'walker';
    if (this.agents.length < 90) {
      this.createAgent(photo.locationId, new THREE.Vector3(center.x, center.y, center.z), role);
    }
  }

  /**
   * Detecta automàticament si al camp de visió de la càmera hi ha gent de fons, un grup o un model.
   */
  detectPersonCategoryInView(camera: THREE.PerspectiveCamera): PersonCategory {
    const camPos = camera.position;
    const camDir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const cosHalfFov = Math.cos(THREE.MathUtils.degToRad(camera.fov * 0.48));

    let closeSubjects = 0;
    let midSubjects = 0;
    let hasModelClose = false;

    for (const agent of this.agents) {
      const toNpc = agent.person.position.clone().add(new THREE.Vector3(0, 1.3, 0)).sub(camPos);
      const dist = toNpc.length();
      if (dist > 65) continue;

      toNpc.normalize();
      const dot = camDir.dot(toNpc);
      if (dot < cosHalfFov) continue;

      if (dist <= 10) {
        closeSubjects++;
        if (agent.role === 'model') hasModelClose = true;
      } else {
        midSubjects++;
      }
    }

    if (hasModelClose || (closeSubjects >= 1 && closeSubjects <= 2 && midSubjects <= 1)) {
      return 'model_retrat';
    }
    if (closeSubjects >= 3 || midSubjects >= 4) {
      return 'grup';
    }
    if (closeSubjects + midSubjects >= 1) {
      return 'gent_fons';
    }
    return 'cap';
  }

  /** Els vianants que hi ha davant de la càmera, tal com surten pel visor. */
  peopleInFrame(project: FrameProjector, eye: THREE.Vector3): PersonInFrame[] {
    return this.agents
      .map((a) => a.person.position)
      .filter((at) => at.distanceTo(eye) < NpcCrowdSystem.PORTRAIT_MAX_M)
      .map((at) => readPerson(project, at, () => this.sees(eye, at)));
  }

  /**
   * `camera`: la del joc; `aiming`: hi ha el visor obert (els vianants només posen aleshores).
   * `player`: on ets, o null si ara no toca que et saludin. Torna on és qui t'acaba de saludar.
   */
  update(
    deltaSec: number,
    camera: THREE.PerspectiveCamera,
    aiming: boolean,
    isScenePaused = false,
    level: PopularityLevel = POPULARITY_LEVELS[0],
    player: THREE.Vector3 | null = null
  ): THREE.Vector3 | null {
    if (isScenePaused) return null;
    this.greetGapSec -= deltaSec;
    let greeter: THREE.Vector3 | null = null;

    for (const agent of this.agents) {
      if (agent.poser && player && !aiming && this.meet(agent, agent.poser, player, camera, level, deltaSec)) greeter = agent.person.position;
      if (agent.poser && this.updatePoser(agent, agent.poser, camera, aiming, deltaSec, level)) continue;
      this.walk(agent, deltaSec);
    }
    return greeter;
  }

  /** Camina cap al seu destí; si troba una paret, en busca un altre. */
  private walk(agent: NpcAgent, deltaSec: number): void {
    const { person } = agent;
    const at = person.position;
    if (!agent.targetPos) {
      person.motion = 'idle';
      agent.restSec -= deltaSec;
      if (agent.restSec <= 0) this.pickTarget(agent);
      return;
    }
    const dx = agent.targetPos.x - at.x;
    const dz = agent.targetPos.z - at.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.3) return this.rest(agent);
    const step = Math.min(dist, agent.speed * deltaSec);
    const x = at.x + (dx / dist) * step;
    const z = at.z + (dz / dist) * step;
    if (this.loader.isBlocked(x, z)) return this.rest(agent, 0);
    at.set(x, this.loader.getGroundHeight(x, z), z);
    turnTowards(person, Math.atan2(dx, dz), deltaSec * WALK_TUNING.turnRate);
    person.motion = 'walk';
    person.speed = agent.speed;
  }

  private rest(agent: NpcAgent, sec?: number): void {
    const [min, max] = WALK_TUNING.restSec;
    agent.targetPos = null;
    agent.restSec = sec ?? min + Math.random() * (max - min);
  }

  private pickTarget(agent: NpcAgent): void {
    const at = agent.person.position;
    // Una paret que ha arribat més tard que ell (edificis afegits): surt al carrer
    if (this.loader.isBlocked(at.x, at.z)) {
      const free = nearestStand(this.ground, at.x, at.z);
      if (free) at.set(free.x, this.loader.getGroundHeight(free.x, free.z), free.z);
    }
    const radius = agent.role === 'model' ? WALK_TUNING.modelRoamM : WALK_TUNING.roamM;
    const to = randomReachable(this.ground, at, agent.homePos, radius);
    if (to) agent.targetPos = new THREE.Vector3(to.x, at.y, to.z);
    else this.rest(agent, 1);
  }

  /** Qui et coneix s'acosta o et saluda. Cert quan comença a saludar. */
  private meet(
    agent: NpcAgent,
    poser: Poser,
    player: THREE.Vector3,
    camera: THREE.PerspectiveCamera,
    level: PopularityLevel,
    deltaSec: number
  ): boolean {
    poser.greetWaitSec -= deltaSec;
    if (level.greetChance === 0 || !poser.avatar || poser.greetWaitSec > 0 || this.greetGapSec > 0) return false;
    const at = agent.person.position;
    const distance = Math.hypot(player.x - at.x, player.z - at.z);
    if (distance > Math.max(level.greetM, level.approachM) || !this.sees(player, at)) return false;
    if (distance > level.greetM) {
      agent.targetPos = new THREE.Vector3(player.x, at.y, player.z);
      return false;
    }
    // Si no el tens a la vista, s'espera: no es malgasta la salutació
    const chest = at.clone().setY(at.y + 1.3).project(camera);
    if (chest.z > 1 || Math.abs(chest.x) > 0.85 || Math.abs(chest.y) > 0.9) return false;
    const greets = Math.random() < level.greetChance;
    poser.greetWaitSec = greets ? GREETING_TUNING.againSec : GREETING_TUNING.retrySec;
    if (!greets) return false;
    poser.greetSec = GREETING_TUNING.lastSec;
    this.greetGapSec = GREETING_TUNING.gapSec;
    this.rest(agent);
    return true;
  }

  /** Torna cert mentre el vianant posa (aleshores no camina). */
  private updatePoser(
    agent: NpcAgent,
    poser: Poser,
    camera: THREE.PerspectiveCamera,
    aiming: boolean,
    deltaSec: number,
    level: PopularityLevel
  ): boolean {
    const at = agent.person.position;
    const toCamera = camera.position.clone().sub(at).setY(0);
    const distance = toCamera.length();
    const isNear = distance < POSER_TUNING.prepareM;
    if (isNear && !poser.avatar) poser.avatar = this.createPoserAvatar(agent.person);
    const avatar = poser.avatar;
    if (!avatar) return false;

    const isAimed = aiming && isNear && distance < level.poseM && this.isAimedAt(at, camera);
    poser.aimedSec = isAimed ? poser.aimedSec + deltaSec : 0;
    poser.releaseSec = isAimed ? POSER_TUNING.releaseSec : poser.releaseSec - deltaSec;
    if (poser.aimedSec >= POSER_TUNING.noticeSec) poser.isPosing = true;
    else if (poser.releaseSec <= 0) poser.isPosing = false;

    poser.greetSec -= deltaSec;
    const isGreeting = poser.greetSec > 0 && !poser.isPosing;
    const isStopped = poser.isPosing || isGreeting;

    // El personatge complet només surt mentre fa el gest: la resta del temps és un vianant més
    avatar.group.visible = isStopped;
    agent.person.isReplaced = isStopped;
    if (!isStopped) {
      avatar.setPosed(null);
      return false;
    }
    turnTowards(agent.person, Math.atan2(toCamera.x, toCamera.z), deltaSec * POSER_TUNING.turnRate);
    avatar.group.position.copy(at);
    avatar.group.rotation.y = agent.person.yaw + Math.PI; // el model mira cap a -Z
    avatar.group.updateMatrixWorld(true);
    avatar.setMotion('idle');
    avatar.setPosed({
      pose: isGreeting ? PASSERBY_POSES[0] : poser.pose,
      outerArm: 'R',
      camera: avatar.group.worldToLocal(camera.position.clone()),
      holdsPhone: false,
    });
    avatar.update(deltaSec);
    return true;
  }

  private isAimedAt(at: THREE.Vector3, camera: THREE.PerspectiveCamera): boolean {
    const chest = at.clone().setY(at.y + 1.3).project(camera);
    if (chest.z > 1 || Math.abs(chest.x) > POSER_TUNING.centerNdc || Math.abs(chest.y) > 0.9) return false;
    return this.sees(camera.position, at);
  }

  private sees(from: THREE.Vector3, to: THREE.Vector3): boolean {
    return hasLineOfSight(from.x, from.z, to.x, to.z, (x, z) => this.loader.isBlocked(x, z));
  }

  /** El mateix vianant, amb cara i braços que es poden moure un per un. */
  private createPoserAvatar(person: Person): PhotographerAvatar {
    const avatar = new PhotographerAvatar();
    avatar.group.name = 'NPC_Poser';
    avatar.group.visible = false;
    avatar.setLook(dressed(person.model, person.colors), NO_CAMERA.gear, NO_CAMERA.tier, NO_CAMERA.lens);
    this.poserGroup.add(avatar.group);
    return avatar;
  }
}

function turnTowards(person: Person, yaw: number, amount: number): void {
  const turn = yaw - person.yaw;
  person.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, amount);
}
