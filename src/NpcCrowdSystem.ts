import * as THREE from 'three';
import type { CalellaLoader } from './CalellaLoader';
import { HAIR_STYLES, SKIN_TONES, DEFAULT_CHARACTER_CUSTOMIZATION, DEFAULT_GEAR_CUSTOMIZATION } from './CustomizationManager';
import { PhotographerAvatar } from './PhotographerModel';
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
  /** Més enllà es dibuixen com la resta de vianants, que costa molt menys. */
  detailM: 40,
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
  mesh: THREE.Group;
  homePos: THREE.Vector3;
  targetPos: THREE.Vector3;
  speed: number;
  role: 'walker' | 'group_member' | 'model';
  zoneId: string;
}

export class NpcCrowdSystem {
  private readonly scene: THREE.Scene;
  private readonly loader: CalellaLoader;
  private readonly group = new THREE.Group();
  private readonly agents: NpcAgent[] = [];
  /** Fora del grup dels vianants: l'autofocus hi mesura el cos senzill, molt més barat. */
  private readonly poserGroup = new THREE.Group();
  /** Espera fins que un altre vianant pugui saludar (s). */
  private greetGapSec = 0;
  /** Més enllà d'això una persona surt massa petita encara que hi hagi zoom (m). */
  private static readonly PORTRAIT_MAX_M = 90;
  private readonly zonePopularity = new Map<string, number>();

  constructor(scene: THREE.Scene, loader: CalellaLoader) {
    this.scene = scene;
    this.loader = loader;
    this.group.name = 'Calella_NPC_Crowd';
    this.poserGroup.name = 'Calella_NPC_Posers';
    this.scene.add(this.group, this.poserGroup);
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
    const npc = new THREE.Group();
    const shirtColors = [0xe11d48, 0x2563eb, 0x059669, 0xd97706, 0x7c3aed, 0x475569];
    const color = shirtColors[Math.floor(Math.random() * shirtColors.length)];

    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.22, 0.72, 4, 8),
      new THREE.MeshStandardMaterial({ color, roughness: 0.75 })
    );
    body.position.y = 0.9;
    body.castShadow = true;

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.65 })
    );
    head.position.y = 1.54;
    head.castShadow = true;

    npc.add(body, head);

    const offsetAngle = Math.random() * Math.PI * 2;
    const offsetRadius = role === 'group_member' ? 2 + Math.random() * 4 : 6 + Math.random() * 26;
    const startPos = new THREE.Vector3(
      center.x + Math.cos(offsetAngle) * offsetRadius,
      center.y,
      center.z + Math.sin(offsetAngle) * offsetRadius
    );
    npc.position.copy(startPos);
    this.group.add(npc);

    this.agents.push({
      poser: poses
        ? { avatar: null, pose: PASSERBY_POSES[this.agents.length % 2], aimedSec: 0, releaseSec: 0, isPosing: false, greetSec: 0, greetWaitSec: 0 }
        : null,
      mesh: npc,
      homePos: center.clone(),
      targetPos: this.randomPointNear(center, role === 'model' ? 4 : 28),
      speed: role === 'model' ? 0.4 : role === 'group_member' ? 0.9 : 1.4 + Math.random() * 0.6,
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
      const toNpc = agent.mesh.position.clone().add(new THREE.Vector3(0, 1.3, 0)).sub(camPos);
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
      .map((a) => a.mesh.position)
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
      if (agent.poser && player && !aiming && this.meet(agent, agent.poser, player, camera, level, deltaSec)) greeter = agent.mesh.position;
      if (agent.poser && this.updatePoser(agent, agent.poser, camera, aiming, deltaSec, level)) continue;
      const dir = agent.targetPos.clone().sub(agent.mesh.position);
      dir.y = 0;
      const dist = dir.length();
      if (dist < 0.8) {
        const radius = agent.role === 'model' ? 5 : 30;
        agent.targetPos.copy(this.randomPointNear(agent.homePos, radius));
      } else {
        dir.normalize();
        agent.mesh.position.addScaledVector(dir, agent.speed * deltaSec);
        if (this.loader.getLevelData()) {
          agent.mesh.position.y = this.loader.getGroundHeight(agent.mesh.position.x, agent.mesh.position.z);
        }
        agent.mesh.rotation.y = Math.atan2(dir.x, dir.z);
      }
    }
    return greeter;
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
    const at = agent.mesh.position;
    const distance = Math.hypot(player.x - at.x, player.z - at.z);
    if (distance > Math.max(level.greetM, level.approachM) || !this.sees(player, at)) return false;
    if (distance > level.greetM) {
      agent.targetPos.set(player.x, at.y, player.z);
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
    agent.targetPos.copy(this.randomPointNear(agent.homePos, 28));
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
    const at = agent.mesh.position;
    const toCamera = camera.position.clone().sub(at).setY(0);
    const distance = toCamera.length();
    const isDetailed = distance < POSER_TUNING.detailM;
    if (isDetailed && !poser.avatar) poser.avatar = this.createPoserAvatar();
    const avatar = poser.avatar;
    if (!avatar) return false;
    avatar.group.visible = isDetailed;
    // El cos senzill no es pinta, però hi continua sent per a l'autofocus.
    agent.mesh.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const material = mesh.material as THREE.Material;
      material.colorWrite = !isDetailed;
      material.depthWrite = !isDetailed;
      mesh.castShadow = !isDetailed;
    });
    if (!isDetailed) {
      poser.isPosing = false;
      avatar.setPosed(null);
      return false;
    }

    const isAimed = aiming && distance < level.poseM && this.isAimedAt(at, camera);
    poser.aimedSec = isAimed ? poser.aimedSec + deltaSec : 0;
    poser.releaseSec = isAimed ? POSER_TUNING.releaseSec : poser.releaseSec - deltaSec;
    if (poser.aimedSec >= POSER_TUNING.noticeSec) poser.isPosing = true;
    else if (poser.releaseSec <= 0) poser.isPosing = false;

    poser.greetSec -= deltaSec;
    const isGreeting = poser.greetSec > 0 && !poser.isPosing;
    const isStopped = poser.isPosing || isGreeting;

    if (isStopped) {
      const turn = Math.atan2(toCamera.x, toCamera.z) - agent.mesh.rotation.y;
      agent.mesh.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, deltaSec * POSER_TUNING.turnRate);
    }
    avatar.group.position.copy(at);
    avatar.group.rotation.y = agent.mesh.rotation.y + Math.PI; // el model mira cap a -Z
    avatar.group.updateMatrixWorld(true);
    avatar.setMotion(isStopped ? 'idle' : 'walk', agent.speed);
    avatar.setPosed(
      isStopped
        ? {
            pose: isGreeting ? PASSERBY_POSES[0] : poser.pose,
            outerArm: 'R',
            camera: avatar.group.worldToLocal(camera.position.clone()),
            holdsPhone: false,
          }
        : null
    );
    avatar.update(deltaSec);
    return isStopped;
  }

  private isAimedAt(at: THREE.Vector3, camera: THREE.PerspectiveCamera): boolean {
    const chest = at.clone().setY(at.y + 1.3).project(camera);
    if (chest.z > 1 || Math.abs(chest.x) > POSER_TUNING.centerNdc || Math.abs(chest.y) > 0.9) return false;
    return this.sees(camera.position, at);
  }

  private sees(from: THREE.Vector3, to: THREE.Vector3): boolean {
    return hasLineOfSight(from.x, from.z, to.x, to.z, (x, z) => this.loader.isBlocked(x, z));
  }

  private createPoserAvatar(): PhotographerAvatar {
    const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];
    const avatar = new PhotographerAvatar();
    avatar.group.name = 'NPC_Poser';
    avatar.setLook(
      {
        ...DEFAULT_CHARACTER_CUSTOMIZATION,
        gender: pick(['masculi', 'femeni', 'neutre'] as const),
        skinTone: pick(SKIN_TONES).id,
        hairStyle: pick(HAIR_STYLES).id,
        hairColor: pick(['#2b1b12', '#5b3a1e', '#8a5a2b', '#c9a063', '#9a9a9a']),
        topStyle: pick(['jaqueta', 'dessuadora'] as const),
        jacketColor: pick(['#e11d48', '#2563eb', '#059669', '#d97706', '#7c3aed', '#475569']),
        pantsStyle: pick(['llargs', 'curts'] as const),
        pantsColor: pick(['#334155', '#3f3a34', '#5b6b7d', '#7a6a55']),
        shoes: 'vambes',
        hat: 'cap',
        glasses: pick(['cap', 'cap', 'ulleres_sol'] as const),
        bag: 'cap',
        pose: 'neutre',
      },
      DEFAULT_GEAR_CUSTOMIZATION,
      'mobil_basic',
      '24mm'
    );
    this.poserGroup.add(avatar.group);
    return avatar;
  }

  private randomPointNear(center: THREE.Vector3, radius: number): THREE.Vector3 {
    const angle = Math.random() * Math.PI * 2;
    const r = Math.random() * radius;
    return new THREE.Vector3(
      center.x + Math.cos(angle) * r,
      center.y,
      center.z + Math.sin(angle) * r
    );
  }
}
