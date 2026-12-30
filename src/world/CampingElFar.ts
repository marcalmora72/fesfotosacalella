import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CalellaLoader } from '../CalellaLoader';
import data from '../data/camping_el_far.json';

/**
 * Entrada del càmping El Far (recepció groga, restaurant i mur amb les lletres) i bloc rodó de façana
 * blava de la N-II, davant del pas subterrani. Dades i què és provisional: src/data/camping_el_far.json.
 * Colors i composició: captures aportades per l'usuari, només com a referència visual.
 */

type Point = [x: number, z: number];

const T = {
  /** Quant s'enfonsen els edificis per sota del punt més baix del terra (m). */
  sinkM: 1.2,
  reception: { stoneM: 2.3, wallM: 3, eaveM: 0.45, roofM: 1.1, logoM: 1.25 },
  restaurant: { floorM: 3.1, fasciaM: 0.7, terraceM: 2.6, roofM: 1.5, postM: 4.4 },
  wall: { heightM: 1.5, thickM: 0.35, lettersW: 17, lettersH: 1.9, layers: 4, layerM: 0.05 },
  tower: { floors: 9, floorM: 3.05, crownM: 1.6, slabM: 0.22, slabOutM: 0.35, bayM: 4.4, smooth: 2 },
};

const paint = (color: number, roughness = 0.85): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness });

function texture(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d');
  if (c) {
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    draw(c);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function label(text: string, background: string, color = '#ffffff'): THREE.MeshStandardMaterial {
  const map = texture(512, 96, (c) => {
    c.fillStyle = background;
    c.fillRect(0, 0, 512, 96);
    c.fillStyle = color;
    c.font = '700 60px Arial, sans-serif';
    c.fillText(text, 256, 52, 480);
  });
  return new THREE.MeshStandardMaterial({ map, roughness: 0.75 });
}

/** Dues plantes de quatre mòduls: plafó perforat blau gris i balcó amb barana de vidre, a portell. */
function towerFacade(): THREE.MeshStandardMaterial {
  const map = texture(512, 256, (c) => {
    c.fillStyle = '#8fa3b8';
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = 'rgba(60, 78, 100, 0.35)';
    for (let x = 4; x < 512; x += 8) for (let y = 4; y < 256; y += 8) c.fillRect(x, y, 3, 3);
    for (let row = 0; row < 2; row++) {
      for (let bay = 0; bay < 4; bay++) {
        const x = bay * 128 + (row ? 44 : 12);
        const y = row * 128 + 14;
        c.fillStyle = '#d9cfae';
        c.fillRect(x, y, 72, 108);
        c.fillStyle = '#4b5560';
        c.fillRect(x + 8, y + 16, 34, 92);
        c.fillStyle = '#a9cbe0';
        c.fillRect(x - 3, y + 62, 78, 46);
        c.fillStyle = '#e8eef2';
        c.fillRect(x - 3, y + 60, 78, 4);
      }
    }
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return new THREE.MeshStandardMaterial({ map, roughness: 0.6 });
}

/** Arrodoneix un polígon tancat tallant-ne les cantonades. */
function rounded(points: Point[], times: number): Point[] {
  let ring = points;
  for (let i = 0; i < times; i++) {
    ring = ring.flatMap(([ax, az], k): Point[] => {
      const [bx, bz] = ring[(k + 1) % ring.length];
      return [[ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25], [ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75]];
    });
  }
  return ring;
}

/** Edifici de planta rectangular: u al llarg de la façana principal, d cap enfora. */
class Frame {
  readonly length: number;
  readonly depth: number;
  private readonly u: Point;
  private readonly out: Point;
  private readonly yaw: number;

  constructor(private readonly plan: Point[], readonly y: number) {
    const [a, b, c] = plan;
    this.length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    this.depth = Math.hypot(c[0] - b[0], c[1] - b[1]);
    this.u = [(b[0] - a[0]) / this.length, (b[1] - a[1]) / this.length];
    // Perpendicular a la façana encara que la planta mesurada no sigui un rectangle exacte
    const away = (b[0] - c[0]) * this.u[1] - (b[1] - c[1]) * this.u[0] > 0 ? 1 : -1;
    this.out = [this.u[1] * away, -this.u[0] * away];
    // L'eix z local mira enfora
    this.yaw = Math.atan2(this.out[0], this.out[1]);
  }

  /** Porta la geometria (x al llarg, y amunt, z enfora, origen al mig de la façana) al món. */
  place(g: THREE.BufferGeometry, along: number, h: number, outward: number): THREE.BufferGeometry {
    const [a, b] = this.plan;
    const x = (a[0] + b[0]) / 2 + this.u[0] * along + this.out[0] * outward;
    const z = (a[1] + b[1]) / 2 + this.u[1] * along + this.out[1] * outward;
    return g.rotateY(this.yaw).translate(x, this.y + h, z);
  }
}

export class CampingElFar {
  readonly group = new THREE.Group();
  private readonly parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private readonly m = {
    yellow: paint(0xe9b765),
    stone: paint(0x8b8377, 0.95),
    tile: paint(0xb5653f),
    window: paint(0x33404a, 0.3),
    cream: new THREE.MeshStandardMaterial({ color: 0xf0e6cf, roughness: 0.9, side: THREE.DoubleSide }),
    corten: paint(0x7a4030),
    navy: paint(0x24355c),
    orange: paint(0xe27f2c),
    dark: paint(0x2f2b28),
    rail: paint(0xdedbd2, 0.5),
    slab: paint(0xa8b6c4),
    facade: towerFacade(),
  };

  constructor(scene: THREE.Scene, private readonly loader: CalellaLoader) {
    this.group.name = 'Calella_Camping_El_Far';
    this.reception(data.recepcio as Point[]);
    this.restaurant(data.restaurant as Point[]);
    this.letterWall(data.murLletres as Point[]);
    this.tower(data.blocRodo as Point[]);
    this.merge();
    scene.add(this.group);
  }

  private add(material: THREE.Material, geometry: THREE.BufferGeometry): void {
    const list = this.parts.get(material);
    // Sense índex, totes les geometries es poden fusionar
    const loose = geometry.index ? geometry.toNonIndexed() : geometry;
    if (list) list.push(loose);
    else this.parts.set(material, [loose]);
  }

  private lowest(plan: Point[]): number {
    return Math.min(...plan.map(([x, z]) => this.loader.getGroundHeight(x, z)));
  }

  private box(f: Frame, material: THREE.Material, size: [number, number, number], along: number, h: number, outward: number): void {
    this.add(material, f.place(new THREE.BoxGeometry(...size), along, h + size[1] / 2, outward));
  }

  private plate(f: Frame, material: THREE.Material, w: number, h: number, along: number, y: number, outward: number): void {
    this.add(material, f.place(new THREE.PlaneGeometry(w, h), along, y, outward));
  }

  private reception(plan: Point[]): void {
    const R = T.reception;
    // El davant toca el terra de l'entrada; per darrere el turó puja
    const f = new Frame(plan, this.lowest(plan));
    const [L, D] = [f.length, f.depth];
    const top = R.stoneM + R.wallM;
    this.box(f, this.m.stone, [L, R.stoneM + T.sinkM, D], 0, -T.sinkM, -D / 2);
    this.box(f, this.m.yellow, [L, R.wallM, D], 0, R.stoneM, -D / 2);
    this.box(f, this.m.tile, [L + 2 * R.eaveM, 0.18, D + 2 * R.eaveM], 0, top, -D / 2);
    const roof = new THREE.CylinderGeometry(0.32, Math.SQRT1_2, R.roofM, 4, 1).rotateY(Math.PI / 4).scale(L + 0.5, 1, D + 0.5);
    this.add(this.m.tile, f.place(roof, 0, top + 0.18 + R.roofM / 2, -D / 2));
    this.box(f, this.m.window, [2.6, 1.3, 0.08], L * 0.22, R.stoneM + 0.9, 0.02);
    this.box(f, this.m.window, [0.08, 1.3, 1.6], L / 2, R.stoneM + 0.9, -D * 0.3);
    const logo = new THREE.MeshStandardMaterial({
      roughness: 0.7,
      map: texture(256, 256, (c) => {
        c.fillStyle = '#24355c';
        c.fillRect(0, 0, 256, 256);
        c.fillStyle = '#ffffff';
        c.font = '700 38px Arial, sans-serif';
        c.fillText('CAMPING', 128, 122);
        c.font = '700 58px Arial, sans-serif';
        c.fillText('el FAR', 128, 172);
      }),
    });
    this.add(logo, f.place(new THREE.CircleGeometry(R.logoM, 32), -L * 0.24, R.stoneM + R.wallM / 2, 0.06));
    // Rètol de dalt, sobre dos pals
    for (const k of [-1, 1]) this.box(f, this.m.dark, [0.08, 1.1, 0.08], k * L * 0.36, top, 0.1);
    this.box(f, this.m.rail, [L * 0.9, 0.95, 0.1], 0, top + 0.75, 0.1);
    this.plate(f, label('GLAMPING', '#f4f1e8', '#3d6b3f'), L * 0.88, 0.88, 0, top + 1.225, 0.16);
    this.loader.addSolidFootprint(plan);
  }

  private restaurant(plan: Point[]): void {
    const R = T.restaurant;
    const f = new Frame(plan, this.lowest(plan));
    const [L, D] = [f.length, f.depth];
    const terrace = R.floorM + R.fasciaM;
    const eave = terrace + R.terraceM;
    // Planta baixa: paret fosca enretirada, portes i tendal blanc
    this.box(f, this.m.dark, [L, R.floorM + T.sinkM, D - 1.2], 0, -T.sinkM, -D / 2 - 0.6);
    this.box(f, this.m.yellow, [L, T.sinkM + 0.12, D], 0, -T.sinkM, -D / 2);
    this.box(f, this.m.yellow, [L, R.fasciaM, D], 0, R.floorM, -D / 2);
    this.add(this.m.cream, f.place(new THREE.BoxGeometry(L, 0.06, 1.8).rotateX(0.25), 0, R.floorM - 0.15, 0.8));
    // Primer pis obert: fons fosc, tendals taronja, barana i pilars
    this.box(f, this.m.dark, [L - 0.4, R.terraceM, D * 0.55], 0, terrace, -D * 0.7);
    const bays = Math.max(2, Math.round(L / R.postM));
    for (let i = 0; i <= bays; i++) {
      const along = -L / 2 + (L * i) / bays;
      this.box(f, this.m.rail, [0.14, R.terraceM, 0.14], along * 0.99, terrace, -0.12);
      this.box(f, this.m.yellow, [0.3, R.floorM, 0.3], along * 0.98, 0, -0.2);
      if (i === bays) continue;
      const w = L / bays;
      this.add(this.m.orange, f.place(new THREE.BoxGeometry(w * 0.86, 0.05, 1.5).rotateX(0.55), along + w / 2, eave - 0.55, -0.7));
      this.box(f, this.m.window, [w * 0.7, 2.1, 0.06], along + w / 2, 0.12, -1.18);
    }
    for (const h of [0.35, 0.65, 0.98]) this.box(f, this.m.rail, [L, 0.05, 0.05], 0, terrace + h, -0.06);
    // Coberta de lona crema, amb el carener al mig
    const e = 0.7;
    const roof = new THREE.CylinderGeometry(0.02, Math.SQRT1_2, R.roofM, 4, 1).rotateY(Math.PI / 4).scale(L + 2 * e, 1, D + 2 * e);
    this.add(this.m.cream, f.place(roof, 0, eave + 0.25 + R.roofM / 2, -D / 2));
    this.box(f, this.m.cream, [L + 2 * e, 0.25, D + 2 * e], 0, eave, -D / 2);
    this.plate(f, label('MINIMARKET', '#24355c'), 4.6, 0.62, -L * 0.3, R.floorM + R.fasciaM / 2, 0.03);
    this.plate(f, label('FOOD BREAK', '#24355c'), 4.2, 0.62, L * 0.3, R.floorM + R.fasciaM / 2, 0.03);
    this.loader.addSolidFootprint(plan);
  }

  private letterWall([a, b]: Point[]): void {
    const W = T.wall;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.ceil(length / 2);
    const at = (t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const ground = Array.from({ length: n + 1 }, (_, i) => this.loader.getGroundHeight(...at(i / n)));
    // El mur acompanya el pendent de la carretera, i en cap punt no queda més baix que `heightM`
    const slope = (ground[n] - ground[0]) / length;
    const rise = (i: number) => ground[0] + slope * length * (i / n);
    const top = (ground[0] + ground[n]) / 2 + Math.max(...ground.map((y, i) => y - rise(i))) + W.heightM;
    const foot = top - W.heightM - 2.2;
    const lean = (g: THREE.BufferGeometry) => g.applyMatrix4(new THREE.Matrix4().set(1, 0, 0, 0, slope, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1));
    const out: Point = [(b[1] - a[1]) / length, -(b[0] - a[0]) / length];
    const back = (p: Point): Point => [p[0] - out[0] * W.thickM, p[1] - out[1] * W.thickM];
    const f = new Frame([a, b, back(b), back(a)], foot);
    this.add(this.m.yellow, f.place(lean(new THREE.BoxGeometry(length, top - foot, W.thickM)), 0, (top - foot) / 2, -W.thickM / 2));
    const map = texture(1024, 128, (c) => {
      c.fillStyle = '#ffffff';
      c.font = '700 108px Arial, sans-serif';
      c.textAlign = 'center';
      c.fillText('CAMPING el FAR', 512, 72, 1000);
    });
    // Lletres corpòries: capes del mateix dibuix, amb la de davant més clara
    for (let i = 0; i < W.layers; i++) {
      const front = i === W.layers - 1;
      const material = new THREE.MeshStandardMaterial({ map, color: front ? 0xe4e2dc : 0x8f8d88, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.8 });
      this.add(material, f.place(lean(new THREE.PlaneGeometry(W.lettersW, W.lettersH)), 0, top - foot + W.lettersH * 0.4, -W.thickM / 2 + i * W.layerM));
    }
    this.loader.addSolidFootprint([a, b, back(b), back(a)]);
  }

  private tower(plan: Point[]): void {
    const R = T.tower;
    // El bloc del nivell té la planta bona, però façana crema i teulada de teules
    const c: Point = [plan.reduce((s, p) => s + p[0], 0) / plan.length, plan.reduce((s, p) => s + p[1], 0) / plan.length];
    const grow = (k: number) => plan.map(([x, z]): Point => [c[0] + (x - c[0]) * k, c[1] + (z - c[1]) * k]);
    this.loader.removeFalseBuilding(grow(1.12));
    const ring = rounded(plan, R.smooth);
    const heights = ring.map(([x, z]) => this.loader.getGroundHeight(x, z));
    const base = Math.max(...heights);
    const foot = Math.min(...heights) - T.sinkM;
    const top = base + R.floors * R.floorM;
    let perimeter = 0;
    const along = ring.map((p, i) => {
      const q = ring[(i + 1) % ring.length];
      const s = perimeter;
      perimeter += Math.hypot(q[0] - p[0], q[1] - p[1]);
      return s;
    });
    // Nombre parell de mòduls perquè la textura tanqui
    const turns = Math.round(perimeter / R.bayM / 4);
    const shape = (material: THREE.Material, scale: number, y0: number, y1: number, tiled: boolean) => {
      const position: number[] = [];
      const uv: number[] = [];
      const P = ring.map(([x, z]): Point => [c[0] + (x - c[0]) * scale, c[1] + (z - c[1]) * scale]);
      P.forEach((p, i) => {
        const q = P[(i + 1) % P.length];
        const [u0, u1] = [(along[i] / perimeter) * turns, ((along[i + 1] ?? perimeter) / perimeter) * turns];
        const [v0, v1] = tiled ? [(y0 - base) / (2 * R.floorM), (y1 - base) / (2 * R.floorM)] : [0, 0];
        position.push(p[0], y0, p[1], q[0], y1, q[1], q[0], y0, q[1], p[0], y0, p[1], p[0], y1, p[1], q[0], y1, q[1]);
        uv.push(u0, v0, u1, v1, u1, v0, u0, v0, u0, v1, u1, v1);
        for (const [y, up] of [[y1, true], [y0, false]] as const) {
          const [m, n] = up ? [q, p] : [p, q];
          position.push(c[0], y, c[1], m[0], y, m[1], n[0], y, n[1]);
          uv.push(0, 0, 0, 0, 0, 0);
        }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.computeVertexNormals();
      this.add(material, g);
    };
    shape(this.m.facade, 1, foot, top, true);
    const outward = 1 + R.slabOutM / 13;
    for (let i = 1; i <= R.floors; i++) shape(this.m.slab, outward, base + i * R.floorM - R.slabM, base + i * R.floorM, false);
    shape(this.m.slab, 0.985, top, top + R.crownM, false);
    this.loader.addSolidFootprint(ring);
  }

  private merge(): void {
    let n = 0;
    for (const [material, list] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(list), material);
      mesh.name = `Calella_Camping_El_Far_${n++}`;
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
      for (const g of list) g.dispose();
    }
  }
}
