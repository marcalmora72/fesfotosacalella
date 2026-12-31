import * as THREE from 'three';
import type { CalellaLoader } from './CalellaLoader';
import type { PersonMotion } from './people/bakePeople';
import { bicycleGeometry } from './people/bicycle';
import { STREET_MODELS, randomColors } from './people/PeopleLooks';
import type { PeopleRenderer, Person } from './people/PeopleRenderer';
import { alongStretch, longestStretch, nearestStand, type WalkGround, type WalkPoint } from './people/WalkPaths';
import { walkGroundOf } from './people/walkGround';
import type { LivingSubjectType } from './types';
import { LIVING_EVENT_RULES, isEventUnlocked, type LivingConditions } from './world/LivingEventRules';

export interface LivingEventInfo {
  id: LivingSubjectType;
  label: string;
  category: 'fauna' | 'esports' | 'cultura' | 'tradicio';
  description: string;
  recommendedTip: string;
  worldPosition: THREE.Vector3;
  active: boolean;
}

/** Algú que surt en un esdeveniment, i on és respecte del centre. */
interface Performer {
  person: Person;
  /** Metres des del centre; en una comitiva, `x` és de costat i `z` quant va enrere. */
  x: number;
  z: number;
  /** Cos que porta a sobre o a sota (bici, faldilla del gegant). */
  prop?: THREE.Object3D;
}

/** Tram recte de carrer, sense parets, per on va i ve una comitiva. */
interface Parade {
  from: WalkPoint;
  dirX: number;
  dirZ: number;
  lengthM: number;
  speed: number;
}

interface EventNode {
  info: LivingEventInfo;
  group: THREE.Group;
  phase: number;
  performers: Performer[];
  parade: Parade | null;
  /** Peces que segueixen la comitiva (la carrossa). */
  float: THREE.Object3D | null;
}

/** Què necessita un esdeveniment per posar-hi gent. */
interface Stage {
  group: THREE.Group;
  /** `x` i `z` són metres des del centre; `faces`: cap on mira (0 = +Z). */
  addPerson: (x: number, z: number, motion: PersonMotion, top: string, faces?: number) => Performer;
}

interface EventPlace {
  /** Metres lliures que cal al voltant del centre. */
  clearM?: number;
  /** Va i ve per un tram de carrer: amplada lliure (m) per banda, fins on (m) i velocitat (m/s). */
  parade?: { halfWidthM: number; reachM: number; speed: number };
}

const FIREWORK_PARTICLE_COUNT = 160;
/** Fins on es busca lloc (m): algunes coordenades cauen a l'aigua. */
const SPOT_SEARCH_M = 200;
/** Amb deu balladors, a aquesta distància les mans es toquen. */
const SARDANA_RADIUS_M = 1.75;
/** Els gegants són el mateix model, més de dues vegades més gros. */
const GIANT_SCALE = 2.1;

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
  private readonly ground: WalkGround;
  private readonly rootGroup = new THREE.Group();
  private readonly events: EventNode[] = [];
  private readonly frustum = new THREE.Frustum();
  private readonly projMatrix = new THREE.Matrix4();
  private readonly tmpVec = new THREE.Vector3();

  private fireworkPoints: THREE.Points | null = null;
  private fireworkVelocity: Float32Array = new Float32Array(FIREWORK_PARTICLE_COUNT * 3);
  private fireworkTimer = 0;

  constructor(scene: THREE.Scene, loader: CalellaLoader, private readonly people: PeopleRenderer) {
    this.scene = scene;
    this.loader = loader;
    this.ground = walkGroundOf(loader);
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
    builder: (g: THREE.Group, stage: Stage) => void,
    place?: EventPlace
  ): void {
    const pos = this.loader.latLonToLocal(lat, lon, elevationM);
    // La gent toca de peus a terra i en un lloc on hi càpiga, mai dins d'un edifici
    const spot = place && nearestStand(this.ground, pos.x, pos.z, place.clearM ?? place.parade?.halfWidthM, SPOT_SEARCH_M);
    if (spot) {
      pos.x = spot.x;
      pos.z = spot.z;
      pos.y = this.loader.getGroundHeight(spot.x, spot.z);
    }
    const performers: Performer[] = [];
    const group = new THREE.Group();
    group.name = `Event_${id}`;
    group.position.set(pos.x, pos.y, pos.z);
    group.userData = { livingSubject: id, label };
    const addPerson: Stage['addPerson'] = (x, z, motion, top, faces = 0) => {
      const person = this.people.add(STREET_MODELS[performers.length % STREET_MODELS.length], randomColors(top));
      person.motion = motion;
      person.yaw = faces;
      person.visible = false;
      person.position.set(pos.x + x, 0, pos.z + z);
      person.position.y = this.loader.getGroundHeight(person.position.x, person.position.z);
      const performer: Performer = { person, x, z };
      performers.push(performer);
      return performer;
    };
    builder(group, { group, addPerson });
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
      phase: Math.random() * Math.PI * 2,
      performers,
      parade: place?.parade ? this.findParade(pos, place.parade) : null,
      float: group.getObjectByName('Carrossa') ?? null,
    });
  }

  private findParade(at: WalkPoint, { halfWidthM, reachM, speed }: NonNullable<EventPlace['parade']>): Parade {
    const { from, to, lengthM } = longestStretch(this.ground, at, halfWidthM, reachM);
    const length = lengthM || 1;
    return { from, dirX: (to.x - from.x) / length, dirZ: (to.z - from.z) / length, lengthM, speed };
  }

  /** Porta la comitiva on toca: cadascú gira cua quan arriba al final del tram. */
  private moveParade(ev: EventNode, parade: Parade): void {
    const travelled = ev.phase * parade.speed;
    const put = (behindM: number, sideM: number, to: THREE.Vector3): number => {
      const { at, dir } = alongStretch(parade.lengthM, travelled - behindM);
      to.x = parade.from.x + parade.dirX * at - parade.dirZ * sideM;
      to.z = parade.from.z + parade.dirZ * at + parade.dirX * sideM;
      to.y = this.loader.getGroundHeight(to.x, to.z);
      return Math.atan2(parade.dirX * dir, parade.dirZ * dir);
    };
    for (const p of ev.performers) {
      p.person.yaw = put(p.z, p.x, p.person.position);
      p.person.speed = parade.speed;
      if (!p.prop) continue;
      p.prop.position.copy(p.person.position).sub(ev.group.position);
      p.prop.rotation.y = p.person.yaw + Math.PI;
    }
    const lead = ev.float ? ev.float.position : this.tmpVec;
    const yaw = put(0, 0, lead);
    ev.info.worldPosition.copy(lead);
    if (!ev.float) return;
    ev.float.position.sub(ev.group.position);
    ev.float.rotation.y = yaw - Math.PI / 2; // la carrossa és llarga en X
  }

  private buildAllEvents(): void {
    // 1. Aus: gavines sobre la Platja Gran i Les Torretes
    this.addEvent(
      'aus',
      'Gavines i Aus Litorals',
      'fauna',
      'Gavines planant sobre la Platja Gran i Les Torretes.',
      'Fes servir teleobjectiu (85–200 mm) i obturació ràpida (1/1000s).',
      41.6118,
      2.6625,
      14,
      () => {} // les gavines les dibuixa src/nature/Birds.ts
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
      (g, { addPerson }) => {
        const jerseyColors = ['#ef4444', '#facc15', '#3b82f6', '#10b981', '#f97316'];
        const bike = bicycleGeometry();
        const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, flatShading: true });
        for (let i = 0; i < 6; i++) {
          const rider = addPerson((i % 2) * 1.2 - 0.6, i * 1.9, 'ride', jerseyColors[i % jerseyColors.length]);
          rider.prop = new THREE.Mesh(bike, material);
          rider.prop.castShadow = true;
          g.add(rider.prop);
        }
      },
      { parade: { halfWidthM: 1.3, reachM: 110, speed: 7 } }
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
      (g, { addPerson }) => {
        const buoyMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0x9a3412 });
        for (let i = 0; i < 3; i++) {
          const buoy = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.5, 8), buoyMat);
          buoy.position.set(i * 12 - 12, 0.75, 16);
          g.add(buoy);
        }
        for (let i = 0; i < 5; i++) addPerson((i % 2) * 1.2 - 0.6, i * 2.6, 'run', '#06b6d4');
      },
      { parade: { halfWidthM: 1.3, reachM: 45, speed: 3.6 } }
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
      (g, { addPerson }) => {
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
        for (let i = 0; i < 4; i++) {
          const side = i < 2 ? -2.2 : 2.2;
          addPerson(i % 2 === 0 ? -1.8 : 1.8, side, 'volley', i < 2 ? '#f43f5e' : '#0ea5e9', side < 0 ? 0 : Math.PI);
        }
        g.add(net, ball);
      },
      { clearM: 5 }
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
      (_g, { addPerson }) => {
        const radius = SARDANA_RADIUS_M;
        const count = 10;
        for (let i = 0; i < count; i++) {
          const angle = (i / count) * Math.PI * 2;
          const [x, z] = [Math.cos(angle) * radius, Math.sin(angle) * radius];
          addPerson(x, z, 'sardana', i % 2 === 0 ? '#dc2626' : '#fbbf24', Math.atan2(-x, -z));
        }
      },
      { clearM: 3 }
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
      (g, { addPerson }) => {
        const colors = ['#991b1b', '#1d4ed8'];
        colors.forEach((color, i) => {
          const giant = addPerson(i * 1.6 - 0.8, 0, 'idle', color);
          giant.person.scale = GIANT_SCALE;
          // La faldilla tapa qui el porta i arriba gairebé a terra
          const skirt = new THREE.Group();
          const cloth = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.85, 2.1, 14), new THREE.MeshStandardMaterial({ color, roughness: 0.85 }));
          cloth.position.y = 1.2;
          const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.88, 0.14, 14), new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.6 }));
          hem.position.y = 0.2;
          cloth.castShadow = true;
          const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.23, 0.2, 10, 1, true), new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.4, side: THREE.DoubleSide }));
          crown.position.y = 1.83 * GIANT_SCALE;
          skirt.add(cloth, hem, crown);
          giant.prop = skirt;
          g.add(skirt);
        });
        // Els geganters i la gent que els acompanya
        for (let i = 0; i < 4; i++) addPerson(i % 2 ? 0.9 : -0.9, 2.4 + Math.floor(i / 2) * 1.6, 'walk', '#f1ede2');
      },
      { parade: { halfWidthM: 1.7, reachM: 35, speed: 0.9 } }
    );

    // 8. Rua de Carnaval (Hivern / Carnestoltes)
    this.addEvent(
      'rua_carnaval',
      'Rua de Carnaval',
      'cultura',
      'Carrossa festiva i comparses plenes de color pels carrers de Calella.',
      'Busca colors vius i acosta’t a les comparses.',
      41.6145,
      2.659,
      0.5,
      (g, { addPerson }) => {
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
        const float = new THREE.Group();
        float.name = 'Carrossa';
        float.add(floatBase, arch);
        g.add(float);
        const compColors = ['#ec4899', '#22d3ee', '#4ade80', '#fbbf24'];
        for (let i = 0; i < 8; i++) {
          addPerson(i % 2 === 0 ? -0.8 : 0.8, 4.8 + Math.floor(i / 2) * 1.6, 'dance', compColors[i % compColors.length]);
        }
      },
      { parade: { halfWidthM: 1.9, reachM: 45, speed: 0.8 } }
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
      (g, { addPerson }) => {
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
        for (let i = 0; i < 4; i++) {
          const side = i % 2 === 0 ? -1.5 : 1.5;
          addPerson(0.5 + i * 1.6, side, 'haul', '#facc15', side < 0 ? 0 : Math.PI);
        }
        g.add(boat, net);
      },
      { clearM: 5 }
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

  /** Mostra els esdeveniments ja activats per les fotos entregades, quan toca segons el mes, l'hora i el temps. */
  syncWithEnvironment(conditions: LivingConditions, deliveredPhotos: number): void {
    for (const ev of this.events) {
      const isOn = isEventUnlocked(ev.info.id, deliveredPhotos) && LIVING_EVENT_RULES[ev.info.id].isOn(conditions);
      ev.info.active = isOn;
      ev.group.visible = isOn;
      for (const { person } of ev.performers) person.visible = isOn;
    }
  }

  isActive(id: LivingSubjectType): boolean {
    return this.events.some((e) => e.info.id === id && e.info.active);
  }

  getEvents(): LivingEventInfo[] {
    return this.events.map((e) => ({ ...e.info }));
  }

  update(deltaSec: number, isScenePaused = false): void {
    if (isScenePaused) return;

    for (const ev of this.events) {
      if (!ev.group.visible) continue;
      ev.phase += deltaSec;
      if (ev.parade) this.moveParade(ev, ev.parade);

      switch (ev.info.id) {
        case 'animals_marins':
          ev.group.children.forEach((d, idx) => {
            d.position.y = Math.max(-0.5, Math.sin(ev.phase * 2.4 + idx * 0.9) * 2.2);
          });
          break;
        case 'sardanes':
          for (const { person, x, z } of ev.performers) {
            // La rotllana gira a poc a poc, sempre de cara al centre
            const angle = Math.atan2(z, x) + ev.phase * 0.12;
            person.position.x = ev.group.position.x + Math.cos(angle) * SARDANA_RADIUS_M;
            person.position.z = ev.group.position.z + Math.sin(angle) * SARDANA_RADIUS_M;
            person.position.y =
              this.loader.getGroundHeight(person.position.x, person.position.z) + Math.abs(Math.sin(ev.phase * 5)) * 0.05;
            person.yaw = Math.atan2(-Math.cos(angle), -Math.sin(angle));
          }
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
      // Les aus les reconeix src/nature/, que sap quin ocell es veu
      if (!ev.group.visible || ev.info.id === 'aus') continue;
      const dist = camera.position.distanceTo(ev.info.worldPosition);
      if (dist > maxDistanceM) continue;
      if (this.frustum.containsPoint(ev.info.worldPosition)) {
        detected.push(ev.info.id);
      }
    }
    return detected;
  }
}
