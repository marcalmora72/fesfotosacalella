import * as THREE from 'three';
import type { CalellaLoader } from './CalellaLoader';
import { DEFAULT_CHARACTER_CUSTOMIZATION, DEFAULT_GEAR_CUSTOMIZATION } from './CustomizationManager';
import type { NavPoint } from './nav/StreetRouter';
import type { PersonColors, PersonModel } from './people/PeopleLooks';
import type { PeopleRenderer, Person } from './people/PeopleRenderer';
import { canStand, clearDistance, isPathClear, nearestStand, type WalkGround } from './people/WalkPaths';
import { walkGroundOf } from './people/walkGround';
import type { CameraTierId, CharacterCustomization, LensId } from './types';

export interface BotPhotographerProfile {
  id: string;
  alias: string;
  cameraTier: CameraTierId;
  lens: LensId;
  look: Partial<CharacterCustomization>;
  colors: PersonColors;
  specialty: string;
}

export interface BotPhotographerState {
  id: string;
  alias: string;
  cameraTier: CameraTierId;
  lens: LensId;
  originalLens: LensId;
  lentOutToPlayer: boolean;
  specialty: string;
  inGroup: boolean;
  distanceToPlayerM: number;
  currentAreaName: string;
  isPosingForPhoto: boolean;
  photosTakenCount: number;
}

export interface GroupMeetupMessage {
  id: string;
  botId: string;
  senderAlias: string;
  senderLens: LensId;
  meetingAreaName: string;
  meetingLat: number;
  meetingLon: number;
  text: string;
  distanceToPlayerM: number;
  canJoinHere: boolean;
  inGroup: boolean;
}

export interface GroupPhotoContext {
  groupMemberCount: number;
  isGroupPhoto: boolean;
  groupCompanionAliases: string[];
}

interface BotRuntime {
  profile: BotPhotographerProfile;
  currentLens: LensId;
  lentOutToPlayer: boolean;
  person: Person;
  ringMesh: THREE.Mesh;
  position: THREE.Vector3;
  /** Camí pels carrers fins al lloc següent. */
  path: NavPoint[];
  /** Camins seguits que no ha pogut acabar. */
  failedPaths: number;
  /** En grup: cap on va ara, i quant falta (s) per tornar-ho a mirar. */
  followTo: NavPoint | null;
  followSec: number;
  currentAreaName: string;
  currentLat: number;
  currentLon: number;
  meetupText: string;
  inGroup: boolean;
  groupSlotIndex: number;
  waitTimerSec: number;
  flashTimerSec: number;
  isPosingForPhoto: boolean;
  poseHoldTimerSec: number;
  photosTakenCount: number;
}

const BOT_PROFILES: BotPhotographerProfile[] = [
  {
    id: 'bot_laia',
    alias: 'Laia_Maresme',
    cameraTier: 'reflex_mirrorless',
    lens: '85mm',
    look: { gender: 'femeni', hairStyle: 'cua', hat: 'gorra', hatColor: '#f59e0b', topStyle: 'jaqueta', bag: 'trekking' },
    colors: { skin: '#efb994', hair: '#5b3a1e', top: '#0ea5e9', pants: '#1e293b' },
    specialty: 'Retrats i Passeig',
  },
  {
    id: 'bot_marc',
    alias: 'Marc_R1',
    cameraTier: 'reflex_mirrorless',
    lens: '24mm',
    look: { gender: 'masculi', hairStyle: 'curt', topStyle: 'explorador', bag: 'bandolera' },
    colors: { skin: '#f1c27d', hair: '#2b1b12', top: '#d97706', pants: '#334155' },
    specialty: 'Arquitectura i tren R1',
  },
  {
    id: 'bot_nora',
    alias: 'Nora_Calella',
    cameraTier: 'compacta_bridge',
    lens: '50mm',
    look: { gender: 'femeni', hairStyle: 'llarg', hat: 'barret_sol', hatColor: '#fef3c7', topStyle: 'dessuadora' },
    colors: { skin: '#fde2c4', hair: '#c9a063', top: '#10b981', pants: '#0f172a' },
    specialty: 'Nucli Antic i Sardanes',
  },
  {
    id: 'bot_pau',
    alias: 'Pau_Torretes',
    cameraTier: 'reflex_mirrorless',
    lens: '200mm',
    look: { gender: 'masculi', hairStyle: 'rapat', hat: 'beanie', hatColor: '#334155', topStyle: 'parca', bag: 'sac' },
    colors: { skin: '#d89b65', hair: '#2b1b12', top: '#6366f1', pants: '#1e293b' },
    specialty: 'Far, Aus i Roca Grossa',
  },
  {
    id: 'bot_claudia',
    alias: 'Clàudia_Festimatge',
    cameraTier: 'reflex_mirrorless',
    lens: '50mm',
    look: { gender: 'femeni', hairStyle: 'recollit', glasses: 'ulleres_vista', topStyle: 'armilla', bag: 'bandolera' },
    colors: { skin: '#e79d70', hair: '#2b1b12', top: '#ec4899', pants: '#1e293b' },
    specialty: 'Fàbrica Llobet-Guri',
  },
  {
    id: 'bot_oriol',
    alias: 'Oriol_Platja',
    cameraTier: 'mobil_basic',
    lens: '24mm',
    look: { gender: 'masculi', hairStyle: 'curt', hat: 'gorra_girada', hatColor: '#0284c7', topStyle: 'dessuadora', pantsStyle: 'curts' },
    colors: { skin: '#9c6644', hair: '#2b1b12', top: '#14b8a6', pants: '#475569' },
    specialty: 'Platja Gran i Esports',
  },
];

const MAX_GROUP_MEMBERS = 4;
const MEETUP_JOIN_RADIUS_M = 30;
const WALK_SPEED = 1.8;
/** Cada quants metres es recorda per on ha passat el jugador, i quants punts es guarden. */
const TRAIL_STEP_M = 1;
const TRAIL_POINTS = 60;
/** Si un company es queda més enrere que això (m), torna al costat del jugador. */
const LOST_M = 30;
/** A partir d'aquí (m) un fotògraf encallat pot canviar de lloc sense que es noti. */
const UNSEEN_M = 120;
/** Cada quant (s) un company torna a mirar per on t'ha de seguir. */
const FOLLOW_CHECK_SEC = 0.2;

function modelOf(profile: BotPhotographerProfile): PersonModel {
  return {
    id: profile.id,
    character: { ...DEFAULT_CHARACTER_CUSTOMIZATION, shirtColor: '#f1ede2', shoes: 'vambes', hat: 'cap', glasses: 'cap', bag: 'cap', pantsStyle: 'llargs', pose: 'neutre', ...profile.look },
    camera: { tier: profile.cameraTier, lens: profile.lens, gear: DEFAULT_GEAR_CUSTOMIZATION },
  };
}

/**
 * Sistema multijugador amb robots fotògrafs:
 * - Les trobades funcionen per missatge al mòbil indicant el lloc real de Calella on es troben.
 * - Cal anar-hi caminant o amb el Carrilet (sense teletransport).
 * - En grup es poden intercanviar objectius; en separar-se del grup, es retornen automàticament.
 */
export class MultiplayerBotsSystem {
  private readonly scene: THREE.Scene;
  private readonly loader: CalellaLoader;
  private readonly rootGroup = new THREE.Group();
  private readonly bots: BotRuntime[] = [];
  /** Un sol flaix per a tots els robots: cada llum de l'escena es calcula a cada píxel, també apagada. */
  private readonly flashLight = new THREE.PointLight(0xfef08a, 0, 8);

  private readonly ground: WalkGround;
  /** Per on ha passat el jugador: els companys que no el poden seguir recte hi passen també. */
  private readonly trail: NavPoint[] = [];

  /** `routeBetween`: camí pels carrers, o null si encara no se saben. */
  constructor(
    scene: THREE.Scene,
    loader: CalellaLoader,
    private readonly people: PeopleRenderer,
    private readonly routeBetween: (from: NavPoint, to: NavPoint) => NavPoint[] | null
  ) {
    this.scene = scene;
    this.loader = loader;
    this.ground = walkGroundOf(loader);
    this.rootGroup.name = 'Calella_Multiplayer_Bots';
    this.scene.add(this.rootGroup);
    this.rootGroup.add(this.flashLight);
    this.spawnBots();
  }

  private spawnBots(): void {
    const locations = this.loader.getLocations();

    BOT_PROFILES.forEach((profile, index) => {
      const loc = locations[index * 4] ?? locations[index];
      const lat = loc?.lat ?? 41.61375;
      const lon = loc?.lon ?? 2.65833;
      const startLocal = this.loader.latLonToGround(lat, lon, loc?.elevationM ?? 0);

      const x = startLocal.x + (index % 2 === 0 ? 4 : -4);
      const free = nearestStand(this.ground, x, startLocal.z + 3) ?? { x, z: startLocal.z + 3 };
      const startPos = new THREE.Vector3(free.x, this.loader.getGroundHeight(free.x, free.z), free.z);

      const person = this.people.add(modelOf(profile), profile.colors);
      const ringMesh = this.buildRing();
      this.rootGroup.add(ringMesh);

      const areaName = loc?.name ?? 'Carrers de Calella';
      const runtime: BotRuntime = {
        profile,
        currentLens: profile.lens,
        lentOutToPlayer: false,
        person,
        ringMesh,
        position: startPos.clone(),
        path: [],
        failedPaths: 0,
        followTo: null,
        followSec: 0,
        currentAreaName: areaName,
        currentLat: lat,
        currentLon: lon,
        meetupText: `Ei! Soc ${profile.alias} (${profile.lens}). T’espero a ${areaName} per sortir a fer fotos junts!`,
        inGroup: false,
        groupSlotIndex: -1,
        waitTimerSec: 2 + index * 0.8,
        flashTimerSec: 0,
        isPosingForPhoto: false,
        poseHoldTimerSec: 0,
        photosTakenCount: Math.floor(Math.random() * 5) + 1,
      };
      this.bots.push(runtime);
      this.place(runtime);
    });
  }

  /** Rotllana a terra: blava per als altres fotògrafs, groga per als del teu grup. */
  private buildRing(): THREE.Mesh {
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
    });
    const ringMesh = new THREE.Mesh(new THREE.RingGeometry(0.38, 0.48, 24), ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    return ringMesh;
  }

  /** Porta el model i la rotllana on és el fotògraf. */
  private place(bot: BotRuntime): void {
    bot.person.position.copy(bot.position);
    bot.ringMesh.position.copy(bot.position).y += 0.05;
  }

  /** Avança cap a un punt sense entrar a cap paret. Fals si no pot. */
  private stepTo(bot: BotRuntime, to: NavPoint, speed: number, deltaSec: number): boolean {
    const dx = to.x - bot.position.x;
    const dz = to.z - bot.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.01) return true;
    const step = Math.min(dist, speed * deltaSec);
    const x = bot.position.x + (dx / dist) * step;
    const z = bot.position.z + (dz / dist) * step;
    if (this.loader.isBlocked(x, z)) return false;
    bot.position.set(x, this.loader.getGroundHeight(x, z), z);
    const turn = Math.atan2(dx, dz) - bot.person.yaw;
    bot.person.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, deltaSec * 8);
    bot.person.motion = speed > 4 ? 'run' : 'walk';
    bot.person.speed = speed;
    this.place(bot);
    return true;
  }

  private pickNextRoamTarget(bot: BotRuntime): void {
    // La Roca Grossa és dins del mar: no s'hi pot anar a peu
    const locations = this.loader.getLocations().filter((l) => l.id !== 'roca_grossa');
    if (locations.length === 0) return;

    const chosen = locations[Math.floor(Math.random() * locations.length)];
    const local = this.loader.latLonToGround(chosen.lat, chosen.lon, chosen.elevationM);
    const to = nearestStand(this.ground, local.x + (Math.random() - 0.5) * 10, local.z + (Math.random() - 0.5) * 10);
    const route = to && this.routeBetween(bot.position, to);
    if (!route) {
      // Encara no se sap per on s'hi va: es queda on és i ho torna a provar
      bot.waitTimerSec = 3;
      return;
    }
    bot.path = route.slice(1);
    bot.currentAreaName = chosen.name;
    bot.currentLat = chosen.lat;
    bot.currentLon = chosen.lon;
    bot.meetupText = `Hola! Soc ${bot.profile.alias} (${bot.profile.lens}). Estic a ${chosen.name} fent fotos; vine cap aquí per començar en grup!`;
  }

  /** Posicions dels altres fotògrafs per al minimapa (metres locals). */
  getBotPositions(): { x: number; z: number; inGroup: boolean }[] {
    return this.bots.map((b) => ({ x: b.position.x, z: b.position.z, inGroup: b.inGroup }));
  }

  getBotStates(playerPos: THREE.Vector3): BotPhotographerState[] {
    return this.bots.map((b) => {
      const dist = Math.round(
        Math.hypot(b.position.x - playerPos.x, b.position.z - playerPos.z)
      );
      return {
        id: b.profile.id,
        alias: b.profile.alias,
        cameraTier: b.profile.cameraTier,
        lens: b.currentLens,
        originalLens: b.profile.lens,
        lentOutToPlayer: b.lentOutToPlayer,
        specialty: b.profile.specialty,
        inGroup: b.inGroup,
        distanceToPlayerM: dist,
        currentAreaName: b.currentAreaName,
        isPosingForPhoto: b.isPosingForPhoto,
        photosTakenCount: b.photosTakenCount,
      };
    });
  }

  getMeetupMessages(playerPos: THREE.Vector3): GroupMeetupMessage[] {
    return this.bots.map((b) => {
      const dist = Math.round(
        Math.hypot(b.position.x - playerPos.x, b.position.z - playerPos.z)
      );
      return {
        id: `msg_${b.profile.id}`,
        botId: b.profile.id,
        senderAlias: b.profile.alias,
        senderLens: b.profile.lens,
        meetingAreaName: b.currentAreaName,
        meetingLat: b.currentLat,
        meetingLon: b.currentLon,
        text: b.meetupText,
        distanceToPlayerM: dist,
        canJoinHere: dist <= MEETUP_JOIN_RADIUS_M,
        inGroup: b.inGroup,
      };
    });
  }

  getGroupMembers(): BotPhotographerState[] {
    return this.bots
      .filter((b) => b.inGroup)
      .map((b) => ({
        id: b.profile.id,
        alias: b.profile.alias,
        cameraTier: b.profile.cameraTier,
        lens: b.currentLens,
        originalLens: b.profile.lens,
        lentOutToPlayer: b.lentOutToPlayer,
        specialty: b.profile.specialty,
        inGroup: true,
        distanceToPlayerM: 0,
        currentAreaName: b.currentAreaName,
        isPosingForPhoto: b.isPosingForPhoto,
        photosTakenCount: b.photosTakenCount,
      }));
  }

  /**
   * Per unir-se a una trobada del mòbil, el jugador ha d'arribar caminant o amb el Carrilet
   * fins al punt de trobada indicat (<= 30 m).
   */
  joinGroupAtMeetup(botId: string, playerPos: THREE.Vector3): { ok: boolean; message: string } {
    const bot = this.bots.find((b) => b.profile.id === botId);
    if (!bot) return { ok: false, message: 'Jugador no trobat.' };
    if (bot.inGroup) return { ok: false, message: `${bot.profile.alias} ja és al teu grup.` };

    const currentGroup = this.bots.filter((b) => b.inGroup);
    if (currentGroup.length >= MAX_GROUP_MEMBERS) {
      return { ok: false, message: `El grup ja té el màxim de ${MAX_GROUP_MEMBERS} companys.` };
    }

    const dist = Math.round(Math.hypot(bot.position.x - playerPos.x, bot.position.z - playerPos.z));
    if (dist > MEETUP_JOIN_RADIUS_M) {
      return {
        ok: false,
        message: `Ets a ${dist} m de ${bot.profile.alias} (${bot.currentAreaName}). Apropa-t'hi caminant o amb el Carrilet (< ${MEETUP_JOIN_RADIUS_M} m) per trobar-vos!`,
      };
    }

    bot.inGroup = true;
    bot.groupSlotIndex = currentGroup.length;
    bot.isPosingForPhoto = false;
    (bot.ringMesh.material as THREE.MeshBasicMaterial).color.setHex(0xf59e0b);
    return {
      ok: true,
      message: `🤝 Trobada completada! ${bot.profile.alias} (${bot.currentLens}) s’ha unit al grup. Ja podeu intercanviar objectius!`,
    };
  }

  /**
   * Intercanvia l'objectiu amb un company del grup.
   * Si ja tenies un objectiu prestat d'un altre company, primer el retorna automàticament.
   */
  swapLensWithBot(
    botId: string,
    playerCurrentLens: LensId
  ): { ok: boolean; borrowedLens: LensId | null; message: string } {
    const bot = this.bots.find((b) => b.profile.id === botId);
    if (!bot || !bot.inGroup) {
      return {
        ok: false,
        borrowedLens: null,
        message: 'Només pots intercanviar objectius amb companys que van al teu grup.',
      };
    }

    // Si el mateix bot ja ens havia prestat la lent, fer clic de nou la retorna
    if (bot.lentOutToPlayer) {
      bot.lentOutToPlayer = false;
      bot.currentLens = bot.profile.lens;
      return {
        ok: true,
        borrowedLens: null,
        message: `Has retornat l’objectiu ${bot.profile.lens} a ${bot.profile.alias}.`,
      };
    }

    // Si teníem una lent prestada d'un altre company, la hi retornem abans
    for (const other of this.bots) {
      if (other.lentOutToPlayer) {
        other.lentOutToPlayer = false;
        other.currentLens = other.profile.lens;
      }
    }

    const lensToBorrow = bot.profile.lens;
    bot.lentOutToPlayer = true;
    bot.currentLens = playerCurrentLens;

    return {
      ok: true,
      borrowedLens: lensToBorrow,
      message: `🔄 Has intercanviat objectius amb ${bot.profile.alias}: ara portes el seu ${lensToBorrow} (el tornaràs en separar-te del grup).`,
    };
  }

  /**
   * En separar un company del grup (o dissoldre el grup), es retornen els objectius prestats.
   */
  removeFromGroup(botId: string): {
    ok: boolean;
    returnedBorrowedLens: boolean;
    message: string;
  } {
    const bot = this.bots.find((b) => b.profile.id === botId);
    if (!bot || !bot.inGroup) {
      return { ok: false, returnedBorrowedLens: false, message: 'No forma part del grup.' };
    }

    const returnedBorrowedLens = bot.lentOutToPlayer;
    if (bot.lentOutToPlayer) {
      bot.lentOutToPlayer = false;
      bot.currentLens = bot.profile.lens;
    }

    bot.inGroup = false;
    bot.groupSlotIndex = -1;
    bot.isPosingForPhoto = false;
    (bot.ringMesh.material as THREE.MeshBasicMaterial).color.setHex(0x38bdf8);
    this.pickNextRoamTarget(bot);

    let slot = 0;
    for (const b of this.bots) {
      if (b.inGroup) b.groupSlotIndex = slot++;
    }

    const returnNotice = returnedBorrowedLens
      ? ` S’ha retornat automàticament l’objectiu ${bot.profile.lens}.`
      : '';
    return {
      ok: true,
      returnedBorrowedLens,
      message: `${bot.profile.alias} s’ha separat del grup.${returnNotice}`,
    };
  }

  leaveAllGroup(): { returnedBorrowedLens: boolean; message: string } {
    let returnedAny = false;
    let count = 0;
    for (const b of this.bots) {
      if (b.inGroup) {
        count++;
        if (b.lentOutToPlayer) {
          returnedAny = true;
          b.lentOutToPlayer = false;
          b.currentLens = b.profile.lens;
        }
        b.inGroup = false;
        b.groupSlotIndex = -1;
        b.isPosingForPhoto = false;
        (b.ringMesh.material as THREE.MeshBasicMaterial).color.setHex(0x38bdf8);
        this.pickNextRoamTarget(b);
      }
    }
    return {
      returnedBorrowedLens: returnedAny,
      message:
        count === 0
          ? 'No anaves amb cap grup.'
          : returnedAny
            ? 'T’has separat del grup i has retornat els objectius intercanviats als seus propietaris.'
            : 'Has finalitzat la sortida en grup.',
    };
  }

  /**
   * Quan el jugador baixa del Carrilet en una nova parada, els companys del grup baixen amb ell.
   */
  repositionGroupWithPlayer(playerPos: THREE.Vector3): void {
    this.trail.length = 0;
    for (const bot of this.bots) if (bot.inGroup) this.bringTo(bot, playerPos);
  }

  /** Al lloc lliure més proper al costat del jugador. */
  private bringTo(bot: BotRuntime, playerPos: THREE.Vector3): void {
    const at = nearestStand(this.ground, playerPos.x + (bot.groupSlotIndex + 1) * 1.6, playerPos.z + 2);
    if (!at) return;
    bot.position.set(at.x, this.loader.getGroundHeight(at.x, at.z), at.z);
    this.place(bot);
  }

  poseGroupForPhoto(playerPos: THREE.Vector3, cameraYawRad: number): { ok: boolean; message: string } {
    const groupBots = this.bots.filter((b) => b.inGroup);
    if (groupBots.length === 0) {
      return {
        ok: false,
        message: 'Primer troba’t amb algun company via missatge al mòbil per anar en grup.',
      };
    }

    const forward = new THREE.Vector3(-Math.sin(cameraYawRad), 0, -Math.cos(cameraYawRad));
    const right = new THREE.Vector3(Math.cos(cameraYawRad), 0, -Math.sin(cameraYawRad));
    // Si hi ha una paret al davant, es posen més a prop
    const ahead = { x: playerPos.x + forward.x * 4.5, z: playerPos.z + forward.z * 4.5 };
    const centerDist = Math.max(1.5, clearDistance(this.ground, playerPos, ahead));
    const center = { x: playerPos.x + forward.x * centerDist, z: playerPos.z + forward.z * centerDist };

    groupBots.forEach((bot, idx) => {
      const spread = (idx - (groupBots.length - 1) / 2) * 1.45;
      const wanted = { x: center.x + right.x * spread, z: center.z + right.z * spread };
      const side = clearDistance(this.ground, center, wanted);
      const k = spread ? Math.min(1, side / Math.abs(spread)) : 0;
      const spot = { x: center.x + (wanted.x - center.x) * k, z: center.z + (wanted.z - center.z) * k };
      const { x, z } = this.loader.isBlocked(spot.x, spot.z) ? (nearestStand(this.ground, spot.x, spot.z) ?? spot) : spot;
      bot.position.set(x, this.loader.getGroundHeight(x, z), z);
      bot.person.yaw = cameraYawRad; // de cara a la càmera
      bot.person.motion = idx % 2 ? 'idle' : 'wave';
      this.place(bot);
      bot.isPosingForPhoto = true;
      bot.poseHoldTimerSec = 14;
      bot.flashTimerSec = 0.25;
      bot.photosTakenCount += 1;
    });

    return {
      ok: true,
      message: `${groupBots.length === 1 ? 'El teu company posa' : `Els teus ${groupBots.length} companys posen`} davant teu! Obre el Modo Foto (F) i dispara.`,
    };
  }

  detectGroupPhotoContext(camera: THREE.Camera): GroupPhotoContext {
    const groupBots = this.bots.filter((b) => b.inGroup);
    const frustum = new THREE.Frustum();
    const projScreenMatrix = new THREE.Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse
    );
    frustum.setFromProjectionMatrix(projScreenMatrix);

    const visiblePhotographers: string[] = [];
    for (const bot of this.bots) {
      const headPoint = bot.position.clone().add(new THREE.Vector3(0, 1.35, 0));
      const dist = camera.position.distanceTo(headPoint);
      if (dist <= 32 && frustum.containsPoint(headPoint)) {
        visiblePhotographers.push(bot.profile.alias);
      }
    }

    const groupInFrame = groupBots.some((b) => visiblePhotographers.includes(b.profile.alias));
    const isGroupPhoto = groupInFrame || visiblePhotographers.length >= 2;

    return {
      groupMemberCount: groupBots.length,
      isGroupPhoto,
      groupCompanionAliases:
        visiblePhotographers.length > 0
          ? visiblePhotographers
          : groupBots.map((b) => b.profile.alias),
    };
  }

  notifyPlayerShutter(): void {
    for (const bot of this.bots) {
      if (bot.inGroup) {
        bot.flashTimerSec = 0.22;
        bot.photosTakenCount += 1;
      }
    }
  }

  update(deltaSec: number, playerPos: THREE.Vector3, playerYaw: number, isScenePaused = false): void {
    if (isScenePaused) return;

    const forward = new THREE.Vector3(-Math.sin(playerYaw), 0, -Math.cos(playerYaw));
    const right = new THREE.Vector3(Math.cos(playerYaw), 0, -Math.sin(playerYaw));
    this.recordTrail(playerPos);

    let flashing: BotRuntime | null = null;
    for (const bot of this.bots) {
      if (bot.flashTimerSec > 0) {
        bot.flashTimerSec -= deltaSec;
        const isNearest =
          !flashing || bot.position.distanceToSquared(playerPos) < flashing.position.distanceToSquared(playerPos);
        if (bot.flashTimerSec > 0 && isNearest) flashing = bot;
      }

      if (bot.isPosingForPhoto) {
        bot.poseHoldTimerSec -= deltaSec;
        if (bot.poseHoldTimerSec <= 0) {
          bot.isPosingForPhoto = false;
        }
        continue;
      }

      if (bot.inGroup) {
        const sideOffset =
          (bot.groupSlotIndex % 2 === 0 ? -1 : 1) *
          (1.6 + Math.floor(bot.groupSlotIndex / 2) * 1.1);
        const backOffset = -2.2 - Math.floor(bot.groupSlotIndex / 2) * 1.2;
        const wanted = {
          x: playerPos.x + forward.x * backOffset + right.x * sideOffset,
          z: playerPos.z + forward.z * backOffset + right.z * sideOffset,
        };
        this.follow(bot, wanted, playerPos, deltaSec);
        continue;
      }

      if (bot.waitTimerSec > 0) {
        bot.person.motion = bot.flashTimerSec > 0 || bot.waitTimerSec > 4 ? 'photo' : 'idle';
        bot.waitTimerSec -= deltaSec;
        if (bot.waitTimerSec <= 0) this.pickNextRoamTarget(bot);
        continue;
      }

      const next = bot.path[0];
      if (!next) {
        bot.failedPaths = 0;
        bot.waitTimerSec = 5 + Math.random() * 6;
        bot.flashTimerSec = 0.25;
        bot.photosTakenCount += 1;
      } else if (Math.hypot(next.x - bot.position.x, next.z - bot.position.z) < 0.4) {
        bot.path.shift();
      } else if (!this.stepTo(bot, next, WALK_SPEED, deltaSec) && !this.goAround(bot)) {
        // No hi ha manera de passar-hi: tria un altre lloc
        const goal = bot.path[bot.path.length - 1];
        bot.path = [];
        bot.waitTimerSec = 2;
        // Tancat en un racó sense sortida: si ningú no el veu, reapareix al lloc on anava
        const isFar = Math.hypot(bot.position.x - playerPos.x, bot.position.z - playerPos.z) > UNSEEN_M;
        const at = ++bot.failedPaths >= 3 && isFar ? nearestStand(this.ground, goal.x, goal.z) : null;
        if (at && Math.hypot(at.x - playerPos.x, at.z - playerPos.z) > UNSEEN_M) {
          bot.failedPaths = 0;
          bot.position.set(at.x, this.loader.getGroundHeight(at.x, at.z), at.z);
          this.place(bot);
        }
      }
    }

    this.flashLight.intensity = flashing ? 5 : 0;
    if (flashing) {
      const { position, yaw } = flashing.person;
      this.flashLight.position.set(position.x + Math.sin(yaw) * 0.42, position.y + 1.32, position.z + Math.cos(yaw) * 0.42);
    }
  }

  private recordTrail(playerPos: THREE.Vector3): void {
    if (!this.bots.some((b) => b.inGroup)) {
      this.trail.length = 0;
      return;
    }
    const last = this.trail[this.trail.length - 1];
    if (last && Math.hypot(playerPos.x - last.x, playerPos.z - last.z) < TRAIL_STEP_M) return;
    this.trail.push({ x: playerPos.x, z: playerPos.z });
    if (this.trail.length > TRAIL_POINTS) this.trail.shift();
  }

  /** Segueix el jugador: recte si pot, i si hi ha una paret pel mig, per on ell ha passat. */
  private follow(bot: BotRuntime, wanted: NavPoint, playerPos: THREE.Vector3, deltaSec: number): void {
    const toPlayer = Math.hypot(playerPos.x - bot.position.x, playerPos.z - bot.position.z);
    if (toPlayer > LOST_M) return this.bringTo(bot, playerPos);
    bot.followSec -= deltaSec;
    if (bot.followSec <= 0) {
      bot.followSec = FOLLOW_CHECK_SEC;
      bot.followTo = this.pickFollowPoint(bot, wanted, toPlayer);
      if (!bot.followTo && toPlayer > 6) return this.bringTo(bot, playerPos);
    }
    const to = bot.followTo;
    const dist = to ? Math.hypot(to.x - bot.position.x, to.z - bot.position.z) : 0;
    if (!to || dist < 0.35) {
      bot.person.motion = 'idle';
      return;
    }
    this.stepTo(bot, to, dist > 6 ? 7.8 : dist > 2 ? 4.6 : 2, deltaSec);
  }

  private pickFollowPoint(bot: BotRuntime, wanted: NavPoint, toPlayer: number): NavPoint | null {
    const canGo = (p: NavPoint): boolean => isPathClear(this.ground, bot.position, p);
    if (canStand(this.ground, wanted.x, wanted.z) && canGo(wanted)) return wanted;
    if (toPlayer < 2.5) return null;
    for (let i = this.trail.length - 1; i >= 0; i -= 2) if (canGo(this.trail[i])) return this.trail[i];
    return null;
  }

  /** El camí del plànol toca una paret (un cotxe, una cantonada): busca un pas pel costat. */
  private goAround(bot: BotRuntime): boolean {
    const at = bot.position;
    if (this.loader.isBlocked(at.x, at.z)) {
      const free = nearestStand(this.ground, at.x, at.z);
      if (free) at.set(free.x, this.loader.getGroundHeight(free.x, free.z), free.z);
    }
    // El punt del camí més llunyà que es pugui veure des d'un costat
    const goals = bot.path.slice(0, 4);
    for (const reach of [1.5, 3, 5, 8]) {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const side = { x: at.x + Math.cos(a) * reach, z: at.z + Math.sin(a) * reach };
        if (!isPathClear(this.ground, at, side)) continue;
        for (let g = goals.length - 1; g >= 0; g--) {
          const ahead = clearDistance(this.ground, side, goals[g]);
          const total = Math.hypot(goals[g].x - side.x, goals[g].z - side.z);
          // Hi arriba, o com a mínim avança una bona estona cap allà
          if (ahead < total && (g > 0 || ahead < 6 || Math.hypot(goals[0].x - at.x, goals[0].z - at.z) - (total - ahead) < 3)) continue;
          bot.path = [side, ...bot.path.slice(g)];
          return true;
        }
      }
    }
    return false;
  }
}
