import * as THREE from 'three';
import type { CalellaLoader } from './CalellaLoader';
import type { LivingSubjectType, SeasonType, TimeOfDay, WeatherType } from './types';

export interface LivingEventInfo {
  id: LivingSubjectType;
  label: string;
  category: 'fauna' | 'esports' | 'cultura' | 'tradicio';
  description: string;
  recommendedTip: string;
  worldPosition: THREE.Vector3;
  active: boolean;
}

interface EventNode {
  info: LivingEventInfo;
  group: THREE.Group;
  forced: boolean;
  phase: number;
}

const FIREWORK_PARTICLE_COUNT = 160;

/**
 * Gestiona la vida dinàmica i fotografiable de Calella:
 * - Aus (gavines i ocells del Parc Dalmau) i animals marins (dofins / peixos).
 * - Esports: Cursa ciclista, Triatló i esports de platja.
 * - Cultura popular: Sardanes, Geganters i Rua de Carnaval.
 * - Tradició i espectacles: Tirada de xarxa (pesca artesanal) i Focs artificials.
 */
export class LivingWorldEvents {
  private readonly scene: THREE.Scene;
  private readonly loader: CalellaLoader;
  private readonly rootGroup = new THREE.Group();
  private readonly events: EventNode[] = [];
  private readonly frustum = new THREE.Frustum();
  private readonly projMatrix = new THREE.Matrix4();

  private fireworkPoints: THREE.Points | null = null;
  private fireworkVelocity: Float32Array = new Float32Array(FIREWORK_PARTICLE_COUNT * 3);
  private fireworkTimer = 0;

  constructor(scene: THREE.Scene, loader: CalellaLoader) {
    this.scene = scene;
    this.loader = loader;
    this.rootGroup.name = 'Calella_Living_World_Events';
    this.scene.add(this.rootGroup);

    this.buildAllEvents();
  }

  private addEvent(
    id: LivingSubjectType,
    label: string,
    category: LivingEventInfo['category'],
    description: string,
    recommendedTip: string,
    lat: number,
    lon: number,
    elevationM: number,
    builder: (g: THREE.Group) => void
  ): void {
    const pos = this.loader.latLonToLocal(lat, lon, elevationM);
    const group = new THREE.Group();
    group.name = `Event_${id}`;
    group.position.set(pos.x, pos.y, pos.z);
    group.userData = { livingSubject: id, label };
    builder(group);
    this.rootGroup.add(group);

    this.events.push({
      info: {
        id,
        label,
        category,
        description,
        recommendedTip,
        worldPosition: new THREE.Vector3(pos.x, pos.y, pos.z),
        active: true,
      },
      group,
      forced: false,
      phase: Math.random() * Math.PI * 2,
    });
  }

  private buildAllEvents(): void {
    // 1. Aus: Bandada de gavines sobre la Platja Gran i el Passeig
    this.addEvent(
      'aus',
      'Gavines i Aus Litorals',
      'fauna',
      'Bandada de gavines sobrevolant la Platja Gran i el Far.',
      'Fes servir teleobjectiu (85–200 mm) i obturació ràpida (1/1000s).',
      41.6118,
      2.6625,
      14,
      (g) => {
        const wingMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
        for (let i = 0; i < 8; i++) {
          const bird = new THREE.Group();
          const leftWing = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.25), wingMat);
          leftWing.position.x = -0.45;
          leftWing.rotation.z = 0.25;
          const rightWing = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.25), wingMat);
          rightWing.position.x = 0.45;
          rightWing.rotation.z = -0.25;
          bird.add(leftWing, rightWing);
          bird.position.set((i - 4) * 5.5, (i % 3) * 2.2, (i % 2) * 4.0);
          g.add(bird);
        }
      }
    );

    // 2. Animals marins: Dofins saltant davant de Cala Roca Grossa
    this.addEvent(
      'animals_marins',
      'Dofins i Fauna Marina',
      'fauna',
      'Grup de dofins saltant davant de Cala Roca Grossa i la Platja Gran.',
      'Dispara amb 200 mm i velocitat ràpida (1/1000s) des de la costa o el Far.',
      41.6075,
      2.6525,
      0.5,
      (g) => {
        const dolphinMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.25 });
        for (let i = 0; i < 4; i++) {
          const dolphin = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 1.4, 4, 8), dolphinMat);
          dolphin.rotation.z = Math.PI / 3;
          dolphin.position.set(i * 4.5 - 6, 0.8, i * 2.2);
          g.add(dolphin);
        }
      }
    );

    // 3. Cursa Ciclista: Pelotó per la N-II / Passeig
    this.addEvent(
      'cursa_ciclista',
      'Cursa Ciclista del Maresme',
      'esports',
      'Pelotó de ciclistes rodant en grup pel litoral de Calella.',
      'Congela el moviment a 1/1000s o prova un escombrat suau a 1/60s.',
      41.6152,
      2.6602,
      1.0,
      (g) => {
        const jerseyColors = [0xef4444, 0xfacc15, 0x3b82f6, 0x10b981, 0xf97316];
        const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 });
        for (let i = 0; i < 6; i++) {
          const rider = new THREE.Group();
          const w1 = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.06, 6, 12), wheelMat);
          w1.position.set(-0.6, 0.35, 0);
          const w2 = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.06, 6, 12), wheelMat);
          w2.position.set(0.6, 0.35, 0);
          const torso = new THREE.Mesh(
            new THREE.BoxGeometry(0.45, 0.65, 0.35),
            new THREE.MeshStandardMaterial({ color: jerseyColors[i % jerseyColors.length] })
          );
          torso.position.set(0, 1.05, 0);
          rider.add(w1, w2, torso);
          rider.position.set((i % 3) * 2.6 - 2.6, 0, Math.floor(i / 3) * 1.8);
          g.add(rider);
        }
      }
    );

    // 4. Triatló: Natació + Corredors a la Platja Gran i Passeig
    this.addEvent(
      'triatlo',
      'Triatló de Calella',
      'esports',
      'Atletes sortint de l’aigua cap a la transició i tram de cursa a peu.',
      'Capta l’esforç dels esportistes des d’un angle baix (ajupit amb C).',
      41.6114,
      2.6595,
      0.5,
      (g) => {
        const buoyMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0x9a3412 });
        const runnerMat = new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.5 });
        for (let i = 0; i < 3; i++) {
          const buoy = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.5, 8), buoyMat);
          buoy.position.set(i * 12 - 12, 0.75, 16);
          g.add(buoy);
        }
        for (let i = 0; i < 5; i++) {
          const athlete = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.85, 4, 8), runnerMat);
          athlete.position.set(i * 3.2 - 6, 0.9, -4 + (i % 2) * 2);
          g.add(athlete);
        }
      }
    );

    // 5. Esports de Platja (Vòlei platja / Caiac)
    this.addEvent(
      'esports_platja',
      'Esports de Platja (Vòlei i Caiac)',
      'esports',
      'Partit de vòlei platja a la sorra de Garbí i caiacs a prop de la riba.',
      'Ideal a l’estiu i primavera amb llum de dia o capvespre.',
      41.6098,
      2.6562,
      0.5,
      (g) => {
        // Xarxa de vòlei: banda semitransparent entre dos pals (abans era una caixa en
        // filferro, que en alguns renderitzadors enfosquia tota la pantalla en mirar cap al mar)
        const net = new THREE.Mesh(
          new THREE.PlaneGeometry(8, 1, 1, 1),
          new THREE.MeshStandardMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
        );
        net.position.set(0, 1.9, 0);
        const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155 });
        for (const x of [-4.1, 4.1]) {
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.5, 6), poleMat);
          pole.position.set(x, 1.25, 0);
          g.add(pole);
        }
        const ball = new THREE.Mesh(
          new THREE.SphereGeometry(0.25, 10, 10),
          new THREE.MeshStandardMaterial({ color: 0xfacc15 })
        );
        ball.position.set(0, 2.8, 0.4);
        const playerMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e });
        for (let i = 0; i < 4; i++) {
          const p = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.75, 4, 8), playerMat);
          p.position.set((i % 2 === 0 ? -1.8 : 1.8), 0.85, i < 2 ? -2.2 : 2.2);
          g.add(p);
        }
        g.add(net, ball);
      }
    );

    // 6. Sardanes a la Plaça de l'Església
    this.addEvent(
      'sardanes',
      'Ballada de Sardanes',
      'cultura',
      'Rotllana de sardanistes ballant a la Plaça de l’Església.',
      'Enquadra tota la rotllana amb 24 mm o 50 mm des de la plaça.',
      41.61375,
      2.65833,
      0.5,
      (g) => {
        const radius = 4.2;
        const count = 10;
        for (let i = 0; i < count; i++) {
          const angle = (i / count) * Math.PI * 2;
          const dancer = new THREE.Mesh(
            new THREE.CapsuleGeometry(0.22, 0.8, 4, 8),
            new THREE.MeshStandardMaterial({ color: i % 2 === 0 ? 0xdc2626 : 0xfbbf24 })
          );
          dancer.position.set(Math.cos(angle) * radius, 0.9, Math.sin(angle) * radius);
          g.add(dancer);
        }
      }
    );

    // 7. Geganters de Calella al Nucli Antic
    this.addEvent(
      'geganters',
      'Cercavila de Geganters',
      'cultura',
      'Els Gegants de Calella (en Quirze i la Minerva) passejant pel Nucli Antic.',
      'Fes una presa contrapicada (ajupit) per ressaltar l’alçada dels gegants.',
      41.6134,
      2.6578,
      0.5,
      (g) => {
        const colors = [0x991b1b, 0x1d4ed8];
        for (let i = 0; i < 2; i++) {
          const giant = new THREE.Group();
          const skirt = new THREE.Mesh(
            new THREE.ConeGeometry(0.95, 2.8, 12),
            new THREE.MeshStandardMaterial({ color: colors[i] })
          );
          skirt.position.y = 1.4;
          const torso = new THREE.Mesh(
            new THREE.BoxGeometry(0.9, 1.1, 0.6),
            new THREE.MeshStandardMaterial({ color: 0xfef3c7 })
          );
          torso.position.y = 3.1;
          const head = new THREE.Mesh(
            new THREE.SphereGeometry(0.35, 10, 10),
            new THREE.MeshStandardMaterial({ color: 0xf1c27d })
          );
          head.position.y = 4.0;
          giant.add(skirt, torso, head);
          giant.position.set(i * 3.0 - 1.5, 0, 0);
          g.add(giant);
        }
      }
    );

    // 8. Rua de Carnaval (Hivern / Carnestoltes)
    this.addEvent(
      'rua_carnaval',
      'Rua de Carnaval',
      'cultura',
      'Carrossa festiva i comparses plenes de color pels carrers de Calella.',
      'Activa a l’hivern o des del panell d’esdeveniments. Busca colors vius!',
      41.6145,
      2.659,
      0.5,
      (g) => {
        const floatBase = new THREE.Mesh(
          new THREE.BoxGeometry(6.5, 1.4, 3.2),
          new THREE.MeshStandardMaterial({ color: 0xa855f7, emissive: 0x3b0764 })
        );
        floatBase.position.y = 0.9;
        const arch = new THREE.Mesh(
          new THREE.TorusGeometry(2.1, 0.25, 8, 18, Math.PI),
          new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0x854d0e })
        );
        arch.position.y = 1.6;
        g.add(floatBase, arch);
        const compColors = [0xec4899, 0x22d3ee, 0x4ade80, 0xfbbf24];
        for (let i = 0; i < 6; i++) {
          const dancer = new THREE.Mesh(
            new THREE.CapsuleGeometry(0.22, 0.8, 4, 8),
            new THREE.MeshStandardMaterial({ color: compColors[i % compColors.length] })
          );
          dancer.position.set(-5.5 - i * 1.4, 0.9, (i % 2 === 0 ? -1.2 : 1.2));
          g.add(dancer);
        }
      }
    );

    // 9. Tirada de Xarxa / Pesca Tradicional (vora la Caseta de treure barques)
    this.addEvent(
      'tirada_xarxa',
      'Tirada de Xarxa (Pesca Tradicional)',
      'tradicio',
      'Pescadors estirant la xarxa i barca de fusta vora la Caseta de treure barques.',
      'Captura l’escena al capvespre o matí amb 35–50 mm i llum lateral.',
      41.61305,
      2.6642,
      0.5,
      (g) => {
        const boat = new THREE.Mesh(
          new THREE.BoxGeometry(4.2, 0.9, 1.7),
          new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.7 })
        );
        boat.position.set(-3.5, 0.45, 0);
        const net = new THREE.Mesh(
          new THREE.PlaneGeometry(7.5, 3.5),
          new THREE.MeshStandardMaterial({
            color: 0xd97706,
            transparent: true,
            opacity: 0.6,
            side: THREE.DoubleSide,
          })
        );
        net.rotation.x = -Math.PI / 2;
        net.position.set(2.5, 0.15, 0);
        const fisherMat = new THREE.MeshStandardMaterial({ color: 0xfacc15 });
        for (let i = 0; i < 4; i++) {
          const fisher = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.78, 4, 8), fisherMat);
          fisher.position.set(0.5 + i * 1.6, 0.85, i % 2 === 0 ? -1.5 : 1.5);
          g.add(fisher);
        }
        g.add(boat, net);
      }
    );

    // 10. Focs Artificials (Nit a la Platja Gran)
    this.addEvent(
      'focs_artificials',
      'Castell de Focs Artificials',
      'tradicio',
      'Focs artificials sobre la Platja Gran de Calella.',
      'De nit, prova llarga exposició (1s – 6s) amb Rèflex per dibuixar les esteles!',
      41.6122,
      2.6638,
      34,
      (g) => {
        const positions = new Float32Array(FIREWORK_PARTICLE_COUNT * 3);
        const colors = new Float32Array(FIREWORK_PARTICLE_COUNT * 3);
        this.resetFireworkBurst(positions, colors);

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

        // Punt rodó i difuminat: sense textura, WebGL dibuixa cada partícula com un quadrat
        // i des del carrer es veien quadradets sobre els edificis.
        const dot = document.createElement('canvas');
        dot.width = dot.height = 32;
        const dctx = dot.getContext('2d')!;
        const grad = dctx.createRadialGradient(16, 16, 0, 16, 16, 16);
        grad.addColorStop(0, 'rgba(255,255,255,1)');
        grad.addColorStop(0.45, 'rgba(255,255,255,0.6)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        dctx.fillStyle = grad;
        dctx.fillRect(0, 0, 32, 32);
        const mat = new THREE.PointsMaterial({
          size: 1.4,
          map: new THREE.CanvasTexture(dot),
          vertexColors: true,
          transparent: true,
          opacity: 0.95,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        this.fireworkPoints = new THREE.Points(geo, mat);
        g.add(this.fireworkPoints);
      }
    );
  }

  private resetFireworkBurst(positions: Float32Array, colors: Float32Array): void {
    const palette = [
      new THREE.Color(0xfacc15),
      new THREE.Color(0xf43f5e),
      new THREE.Color(0x38bdf8),
      new THREE.Color(0x4ade80),
      new THREE.Color(0xc084fc),
    ];
    const burstColor = palette[Math.floor(Math.random() * palette.length)];
    const offsetX = (Math.random() - 0.5) * 28;
    const offsetY = (Math.random() - 0.5) * 10;

    for (let i = 0; i < FIREWORK_PARTICLE_COUNT; i++) {
      positions[i * 3] = offsetX;
      positions[i * 3 + 1] = offsetY;
      positions[i * 3 + 2] = 0;

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = 10 + Math.random() * 14;
      this.fireworkVelocity[i * 3] = Math.sin(phi) * Math.cos(theta) * speed;
      this.fireworkVelocity[i * 3 + 1] = Math.cos(phi) * speed;
      this.fireworkVelocity[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * speed;

      colors[i * 3] = burstColor.r;
      colors[i * 3 + 1] = burstColor.g;
      colors[i * 3 + 2] = burstColor.b;
    }
  }

  /**
   * Activa o desactiva esdeveniments segons l'estació, la franja horària i el clima.
   */
  syncWithEnvironment(season: SeasonType, timeOfDay: TimeOfDay, weather: WeatherType): void {
    const isStorm = weather === 'temporal_llevant';

    for (const ev of this.events) {
      if (ev.forced) {
        ev.info.active = true;
        ev.group.visible = true;
        continue;
      }

      let shouldBeActive = true;
      switch (ev.info.id) {
        case 'focs_artificials':
          shouldBeActive = timeOfDay === 'nit' && !isStorm;
          break;
        case 'rua_carnaval':
          shouldBeActive = season === 'hivern' && timeOfDay !== 'nit';
          break;
        case 'esports_platja':
        case 'triatlo':
          shouldBeActive = (season === 'estiu' || season === 'primavera') && !isStorm && timeOfDay !== 'nit';
          break;
        case 'cursa_ciclista':
        case 'sardanes':
        case 'geganters':
          shouldBeActive = !isStorm && timeOfDay !== 'nit';
          break;
        case 'tirada_xarxa':
          shouldBeActive = timeOfDay !== 'nit' && !isStorm;
          break;
        case 'aus':
        case 'animals_marins':
          shouldBeActive = true;
          break;
      }

      ev.info.active = shouldBeActive;
      ev.group.visible = shouldBeActive;
    }
  }

  forceToggleEvent(id: LivingSubjectType): boolean {
    const node = this.events.find((e) => e.info.id === id);
    if (!node) return false;
    node.forced = !node.forced;
    node.info.active = node.forced;
    node.group.visible = node.forced;
    return node.forced;
  }

  getEvents(): LivingEventInfo[] {
    return this.events.map((e) => ({ ...e.info }));
  }

  update(deltaSec: number, isScenePaused = false): void {
    if (isScenePaused) return;

    for (const ev of this.events) {
      if (!ev.group.visible) continue;
      ev.phase += deltaSec;

      switch (ev.info.id) {
        case 'aus':
          ev.group.position.x = ev.info.worldPosition.x + Math.sin(ev.phase * 0.45) * 45;
          ev.group.position.z = ev.info.worldPosition.z + Math.cos(ev.phase * 0.45) * 30;
          break;
        case 'animals_marins':
          ev.group.children.forEach((d, idx) => {
            d.position.y = Math.max(-0.5, Math.sin(ev.phase * 2.4 + idx * 0.9) * 2.2);
          });
          break;
        case 'cursa_ciclista':
          ev.group.position.x = ev.info.worldPosition.x + Math.sin(ev.phase * 0.35) * 80;
          break;
        case 'sardanes':
          ev.group.rotation.y += deltaSec * 0.45;
          break;
        case 'geganters':
          ev.group.position.z = ev.info.worldPosition.z + Math.sin(ev.phase * 0.4) * 18;
          ev.group.rotation.y = Math.sin(ev.phase * 3) * 0.08;
          break;
        case 'rua_carnaval':
          ev.group.position.x = ev.info.worldPosition.x + Math.sin(ev.phase * 0.3) * 35;
          break;
        case 'focs_artificials':
          this.updateFireworks(deltaSec);
          break;
      }
    }
  }

  private updateFireworks(deltaSec: number): void {
    if (!this.fireworkPoints) return;
    this.fireworkTimer += deltaSec;
    const posAttr = this.fireworkPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = this.fireworkPoints.geometry.getAttribute('color') as THREE.BufferAttribute;

    if (this.fireworkTimer >= 2.6) {
      this.fireworkTimer = 0;
      this.resetFireworkBurst(
        posAttr.array as Float32Array,
        colAttr.array as Float32Array
      );
      colAttr.needsUpdate = true;
    } else {
      for (let i = 0; i < FIREWORK_PARTICLE_COUNT; i++) {
        this.fireworkVelocity[i * 3 + 1] -= 7.5 * deltaSec;
        posAttr.setXYZ(
          i,
          posAttr.getX(i) + this.fireworkVelocity[i * 3] * deltaSec,
          posAttr.getY(i) + this.fireworkVelocity[i * 3 + 1] * deltaSec,
          posAttr.getZ(i) + this.fireworkVelocity[i * 3 + 2] * deltaSec
        );
      }
    }
    posAttr.needsUpdate = true;
  }

  /**
   * Detecta quins subjectes vius són visibles dins l'enquadrament actual del visor.
   */
  detectVisibleSubjects(camera: THREE.Camera, maxDistanceM = 280): LivingSubjectType[] {
    camera.updateMatrixWorld();
    this.projMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projMatrix);

    const detected: LivingSubjectType[] = [];
    for (const ev of this.events) {
      if (!ev.group.visible) continue;
      const dist = camera.position.distanceTo(ev.group.position);
      if (dist > maxDistanceM) continue;
      if (this.frustum.containsPoint(ev.group.position)) {
        detected.push(ev.info.id);
      }
    }
    return detected;
  }
}
