import * as THREE from 'three';
import type { CalellaLoader } from './CalellaLoader';
import type { CameraTierId, LensId } from './types';

export interface BotPhotographerProfile {
  id: string;
  alias: string;
  cameraTier: CameraTierId;
  lens: LensId;
  jacketHex: number;
  pantsHex: number;
  hatHex: number | null;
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
  mesh: THREE.Group;
  ringMesh: THREE.Mesh;
  position: THREE.Vector3;
  targetPos: THREE.Vector3;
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
    jacketHex: 0x0ea5e9,
    pantsHex: 0x1e293b,
    hatHex: 0xf59e0b,
    specialty: 'Retrats i Passeig',
  },
  {
    id: 'bot_marc',
    alias: 'Marc_R1',
    cameraTier: 'reflex_mirrorless',
    lens: '24mm',
    jacketHex: 0xd97706,
    pantsHex: 0x334155,
    hatHex: null,
    specialty: 'Arquitectura i tren R1',
  },
  {
    id: 'bot_nora',
    alias: 'Nora_Calella',
    cameraTier: 'compacta_bridge',
    lens: '50mm',
    jacketHex: 0x10b981,
    pantsHex: 0x0f172a,
    hatHex: 0xfef3c7,
    specialty: 'Nucli Antic i Sardanes',
  },
  {
    id: 'bot_pau',
    alias: 'Pau_Torretes',
    cameraTier: 'reflex_mirrorless',
    lens: '200mm',
    jacketHex: 0x6366f1,
    pantsHex: 0x1e293b,
    hatHex: 0x334155,
    specialty: 'Far, Aus i Roca Grossa',
  },
  {
    id: 'bot_claudia',
    alias: 'Clàudia_Festimatge',
    cameraTier: 'reflex_mirrorless',
    lens: '50mm',
    jacketHex: 0xec4899,
    pantsHex: 0x1e293b,
    hatHex: null,
    specialty: 'Fàbrica Llobet-Guri',
  },
  {
    id: 'bot_oriol',
    alias: 'Oriol_Platja',
    cameraTier: 'mobil_basic',
    lens: '24mm',
    jacketHex: 0x14b8a6,
    pantsHex: 0x475569,
    hatHex: 0x0284c7,
    specialty: 'Platja Gran i Esports',
  },
];

const MAX_GROUP_MEMBERS = 4;
const MEETUP_JOIN_RADIUS_M = 30;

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

  constructor(scene: THREE.Scene, loader: CalellaLoader) {
    this.scene = scene;
    this.loader = loader;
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

      const startPos = new THREE.Vector3(
        startLocal.x + (index % 2 === 0 ? 4 : -4),
        startLocal.y,
        startLocal.z + 3
      );

      const { group, ringMesh } = this.buildBotAvatar(profile);
      group.position.copy(startPos);
      this.rootGroup.add(group);

      const areaName = loc?.name ?? 'Carrers de Calella';
      const runtime: BotRuntime = {
        profile,
        currentLens: profile.lens,
        lentOutToPlayer: false,
        mesh: group,
        ringMesh,
        position: startPos.clone(),
        targetPos: startPos.clone(),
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
      this.pickNextRoamTarget(runtime);
      this.bots.push(runtime);
    });
  }

  private buildBotAvatar(profile: BotPhotographerProfile): {
    group: THREE.Group;
    ringMesh: THREE.Mesh;
  } {
    const group = new THREE.Group();
    group.name = `Bot_Player_${profile.id}`;

    const jacketMat = new THREE.MeshStandardMaterial({ color: profile.jacketHex, roughness: 0.68 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: profile.pantsHex, roughness: 0.78 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xefc097, roughness: 0.62 });
    const camMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3, metalness: 0.5 });
    const lensMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.25, metalness: 0.65 });

    const legGeo = new THREE.CapsuleGeometry(0.11, 0.56, 4, 8);
    const leftLeg = new THREE.Mesh(legGeo, pantsMat);
    leftLeg.position.set(-0.13, 0.42, 0);
    leftLeg.castShadow = true;
    const rightLeg = new THREE.Mesh(legGeo, pantsMat);
    rightLeg.position.set(0.13, 0.42, 0);
    rightLeg.castShadow = true;

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.52, 4, 8), jacketMat);
    torso.position.y = 1.06;
    torso.castShadow = true;

    const backpack = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.38, 0.16),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 })
    );
    backpack.position.set(0, 1.08, 0.22);
    backpack.castShadow = true;

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 12), skinMat);
    head.position.y = 1.56;
    head.castShadow = true;

    group.add(leftLeg, rightLeg, torso, backpack, head);

    if (profile.hatHex !== null) {
      const hatMat = new THREE.MeshStandardMaterial({ color: profile.hatHex, roughness: 0.7 });
      const capCrown = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 10, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
        hatMat
      );
      capCrown.position.y = 1.6;
      const brim = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, 0.14), hatMat);
      brim.position.set(0, 1.59, -0.15);
      group.add(capCrown, brim);
    }

    const camGroup = new THREE.Group();
    camGroup.position.set(0, 1.24, -0.25);

    const bodyW = profile.cameraTier === 'mobil_basic' ? 0.1 : 0.18;
    const bodyH = profile.cameraTier === 'mobil_basic' ? 0.16 : 0.12;
    const body = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, 0.08), camMat);
    camGroup.add(body);

    if (profile.cameraTier !== 'mobil_basic') {
      const lensLen =
        profile.lens === '200mm' ? 0.24 : profile.lens === '85mm' ? 0.15 : profile.lens === '50mm' ? 0.09 : 0.07;
      const lensMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.042, 0.045, lensLen, 12),
        lensMat
      );
      lensMesh.rotation.x = Math.PI / 2;
      lensMesh.position.z = -0.04 - lensLen / 2;
      camGroup.add(lensMesh);
    }
    group.add(camGroup);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
    });
    const ringMesh = new THREE.Mesh(new THREE.RingGeometry(0.38, 0.48, 24), ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.05;
    group.add(ringMesh);

    return { group, ringMesh };
  }

  private pickNextRoamTarget(bot: BotRuntime): void {
    // La Roca Grossa és dins del mar: no s'hi pot anar a peu
    const locations = this.loader.getLocations().filter((l) => l.id !== 'roca_grossa');
    if (locations.length === 0) return;

    const chosen = locations[Math.floor(Math.random() * locations.length)];
    const local = this.loader.latLonToGround(chosen.lat, chosen.lon, chosen.elevationM);
    bot.targetPos.set(
      local.x + (Math.random() - 0.5) * 10,
      local.y,
      local.z + (Math.random() - 0.5) * 10
    );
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
    const baseY = Math.max(0, playerPos.y - 1.68);
    for (const bot of this.bots) {
      if (!bot.inGroup) continue;
      bot.position.set(
        playerPos.x + (bot.groupSlotIndex + 1) * 1.6,
        baseY,
        playerPos.z + 2.0
      );
      bot.mesh.position.copy(bot.position);
    }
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
    const baseY = Math.max(0, playerPos.y - 1.68);
    const centerDist = 4.5;

    groupBots.forEach((bot, idx) => {
      const spread = (idx - (groupBots.length - 1) / 2) * 1.45;
      const target = new THREE.Vector3(playerPos.x, baseY, playerPos.z)
        .addScaledVector(forward, centerDist)
        .addScaledVector(right, spread);

      bot.position.copy(target);
      bot.mesh.position.copy(target);
      bot.mesh.rotation.y = cameraYawRad + Math.PI;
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
    const basePlayerY = Math.max(0, playerPos.y - 1.68);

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
        const followTarget = new THREE.Vector3(playerPos.x, basePlayerY, playerPos.z)
          .addScaledVector(forward, backOffset)
          .addScaledVector(right, sideOffset);

        const dx = followTarget.x - bot.position.x;
        const dz = followTarget.z - bot.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.35) {
          const speed = dist > 6 ? 7.8 : 4.6;
          const step = Math.min(dist, speed * deltaSec);
          bot.position.x += (dx / dist) * step;
          bot.position.z += (dz / dist) * step;
          bot.position.y = THREE.MathUtils.lerp(bot.position.y, followTarget.y, 0.2);
          bot.mesh.position.copy(bot.position);
          bot.mesh.rotation.y = Math.atan2(-dx, -dz);
        }
        continue;
      }

      if (bot.waitTimerSec > 0) {
        bot.waitTimerSec -= deltaSec;
        if (bot.waitTimerSec <= 0) {
          this.pickNextRoamTarget(bot);
        }
        continue;
      }

      const dx = bot.targetPos.x - bot.position.x;
      const dz = bot.targetPos.z - bot.position.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 1.2) {
        bot.waitTimerSec = 5 + Math.random() * 6;
        bot.flashTimerSec = 0.25;
        bot.photosTakenCount += 1;
      } else {
        const step = Math.min(dist, 2.2 * deltaSec);
        bot.position.x += (dx / dist) * step;
        bot.position.z += (dz / dist) * step;
        bot.position.y = this.loader.getLevelData()
          ? this.loader.getGroundHeight(bot.position.x, bot.position.z)
          : THREE.MathUtils.lerp(bot.position.y, bot.targetPos.y, 0.15);
        bot.mesh.position.copy(bot.position);
        bot.mesh.rotation.y = Math.atan2(-dx, -dz);
      }
    }

    this.flashLight.intensity = flashing ? 5 : 0;
    if (flashing) flashing.mesh.localToWorld(this.flashLight.position.set(0, 1.32, -0.42));
  }
}
