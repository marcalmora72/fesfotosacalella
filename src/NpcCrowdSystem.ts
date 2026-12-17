import * as THREE from 'three';
import type { CalellaLoader } from './CalellaLoader';
import type { PersonCategory, PhotoMetadata } from './types';

interface NpcAgent {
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
  private readonly zonePopularity = new Map<string, number>();

  constructor(scene: THREE.Scene, loader: CalellaLoader) {
    this.scene = scene;
    this.loader = loader;
    this.group.name = 'Calella_NPC_Crowd';
    this.scene.add(this.group);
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
        this.createAgent(zoneId, new THREE.Vector3(center.x, center.y, center.z), role);
      }
    }
  }

  private createAgent(zoneId: string, center: THREE.Vector3, role: NpcAgent['role']): void {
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

  update(deltaSec: number, isScenePaused = false): void {
    if (isScenePaused) return;

    for (const agent of this.agents) {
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
