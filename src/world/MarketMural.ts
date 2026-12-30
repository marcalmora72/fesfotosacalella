import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';
import { distance, Faces, lerp, outward, shift } from './FacadeFaces';
import { toWorld, type Point } from './MarketCarParkPlan';

/**
 * Bloc de pisos de darrere de l'aparcament del mercat, amb la gran façana pintada en trompe-l'œil: tres
 * cossos rosa amb finestres, balcons i botigues que són només pintura, i dos celoberts amb finestres de debò.
 *
 * Planta: Catastro INSPIRE, parts 5201-5205. Alçades: amidades sobre dues vistes de carrer de 2022 (±0,7 m).
 * El mural es torna a dibuixar aquí amb formes pròpies a partir d'aquelles vistes: no se'n copia cap foto.
 * PROVISIONAL: la façana de ponent i la del darrere (llises), els rètols de les botigues (no es llegeixen) i
 * les figures dels balcons, que només s'insinuen.
 */

const PX = 60;
/** Alçada de la làmina (m): la del cos més alt. */
const SHEET_H = 21;

/** Tros de la làmina i lloc que ocupa. `front`: esquerra i dreta de la façana vistes des de l'aparcament. */
interface Block {
  front: [number[], number[]];
  back: [number[], number[]];
  height: number;
  /** Metres des de l'esquerra de la làmina. */
  sheet: number;
}

/** Punts [est, nord]. D'esquerra a dreta, tal com es veu des de l'aparcament. */
const BLOCKS: Record<'a' | 'patiA' | 'b' | 'patiB' | 'tower' | 'low', Block> = {
  a: { front: [[222.4, 280.3], [214.6, 276.1]], back: [[225.2, 275.9], [217, 271.5]], height: 19.2, sheet: 0 },
  patiA: { front: [[215.2, 275], [212.6, 273.5]], back: [[217, 271.5], [214.4, 270.1]], height: 18.8, sheet: 25.6 },
  b: { front: [[212, 274.6], [204.8, 270.7]], back: [[214.4, 270.1], [207.1, 266.2]], height: 20.2, sheet: 8.9 },
  patiB: { front: [[205.4, 269.6], [203.1, 268.4]], back: [[207.1, 266.2], [204.3, 264.7]], height: 19.6, sheet: 25.6 },
  tower: { front: [[202.5, 269.4], [199, 267.6]], back: [[204.3, 264.7], [201.3, 263.2]], height: 20.9, sheet: 17.1 },
  low: { front: [[199, 267.6], [195.4, 265.6]], back: [[201.3, 263.2], [197.7, 261.2]], height: 15.7, sheet: 21.04 },
};

/** Baixos enrasats amb la façana que tapen el peu dels celoberts. */
const INFILLS: { front: [number[], number[]]; height: number; sheet: number }[] = [
  { front: [[214.6, 276.1], [212, 274.6]], height: 5.9, sheet: 28.7 },
  { front: [[204.8, 270.7], [202.5, 269.4]], height: 9.2, sheet: 31.8 },
];

/** Contorn dels blocs genèrics que s'han de treure, 35 cm més gran que la planta. */
const REPLACED = [[194.9, 265.7], [222.4, 280.9], [225.8, 275.8], [198.1, 260.8]];

/** Costat de llevant del primer cos: balcons de paret a paret, un per planta (amidat, ±0,4 m). */
const GALLERY = { floors: [5.05, 8, 10.95, 13.9], ceiling: 16.9, depth: 1.2, fin: 0.3 };

const SHEET_W = 34.6;
const INK = {
  wall: '#d79f94',
  wallDark: '#c68a80',
  stone: '#8e919c',
  stoneLight: '#b3b6bf',
  stoneDark: '#686b77',
  glass: '#5b8fc4',
  glassLight: '#a9cdea',
  wood: '#8f5f48',
  render: '#cfc7b4',
  dark: '#2c2f36',
  awning: '#4a69a6',
  yellow: '#e0b64c',
};

/** Pinzell en metres, amb l'origen a baix a l'esquerra d'un cos. */
class Brush {
  constructor(
    readonly ctx: CanvasRenderingContext2D,
    private readonly left: number
  ) {}

  x = (m: number): number => (this.left + m) * PX;
  y = (m: number): number => (SHEET_H - m) * PX;

  rect(color: string, x: number, y: number, w: number, h: number): void {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(this.x(x), this.y(y + h), w * PX, h * PX);
  }

  line(color: string, width: number, points: [number, number][]): void {
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = width * PX;
    this.ctx.beginPath();
    points.forEach(([x, y], i) => (i ? this.ctx.lineTo(this.x(x), this.y(y)) : this.ctx.moveTo(this.x(x), this.y(y))));
    this.ctx.stroke();
  }

  disc(color: string, x: number, y: number, r: number): void {
    this.ctx.fillStyle = color;
    this.ctx.beginPath();
    this.ctx.arc(this.x(x), this.y(y), r * PX, 0, 7);
    this.ctx.fill();
  }

  /** Paret rosa amb una mica de desgast. */
  wall(w: number, h: number): void {
    this.rect(INK.wall, 0, 0, w, h);
    for (let i = 0; i < 120; i += 1) {
      const r = (k: number) => (Math.sin(i * 91.7 + k * 47.3 + this.left) * 43758.5) % 1;
      const [a, b, c] = [Math.abs(r(1)), Math.abs(r(2)), Math.abs(r(3))];
      this.rect(a > 0.5 ? 'rgba(255,220,205,0.05)' : 'rgba(90,30,30,0.05)', b * (w - 1), c * (h - 1), 0.4 + a, 0.3 + b);
    }
  }

  /** Cadena de carreus de cantonada, amb peces llargues i curtes. */
  quoins(x: number, from: number, to: number): void {
    for (let y = from, i = 0; y < to - 0.1; y += 0.42, i += 1) {
      const w = i % 2 ? 0.42 : 0.6;
      const h = Math.min(0.39, to - y);
      this.rect(INK.stone, x - w / 2, y, w, h);
      this.rect(INK.stoneLight, x - w / 2, y + h - 0.06, w, 0.06);
      this.rect(INK.stoneDark, x - w / 2, y, w, 0.05);
    }
  }

  cornice(x: number, y: number, w: number, h = 0.24): void {
    this.rect(INK.stone, x, y, w, h);
    this.rect(INK.stoneLight, x, y + h * 0.65, w, h * 0.35);
    this.rect(INK.stoneDark, x, y - 0.07, w, 0.07);
  }

  balusters(x: number, y: number, w: number): void {
    this.rect('rgba(50,40,60,0.35)', x, y, w, 0.62);
    this.rect(INK.stoneLight, x, y + 0.6, w, 0.12);
    this.rect(INK.stone, x, y - 0.06, w, 0.12);
    const n = Math.max(3, Math.round(w / 0.17));
    for (let i = 0; i < n; i += 1) this.rect(INK.stoneLight, x + ((i + 0.5) * w) / n - 0.035, y + 0.05, 0.07, 0.56);
  }

  /** Finestra pintada, centrada a `cx`, amb marc de pedra i balustrada. */
  window(cx: number, y: number, isOpen = false): void {
    const [w, h] = [1.02, 2.15];
    this.rect(INK.stone, cx - w / 2 - 0.2, y - 0.05, w + 0.4, h + 0.25);
    this.rect(INK.stoneLight, cx - w / 2 - 0.32, y + h + 0.16, w + 0.64, 0.16);
    this.rect(INK.stoneDark, cx - w / 2 - 0.26, y + h + 0.1, w + 0.52, 0.06);
    this.rect(isOpen ? INK.dark : INK.glass, cx - w / 2, y, w, h);
    if (isOpen) {
      // Algú que mira des del balcó
      this.disc('#c99a7c', cx - 0.1, y + 1.45, 0.13);
      this.rect('#4d7a56', cx - 0.32, y + 0.6, 0.44, 0.74);
    } else {
      this.line(INK.glassLight, 0.07, [[cx - 0.4, y + 1.1], [cx - 0.12, y + 1.9]]);
      this.line(INK.glassLight, 0.05, [[cx + 0.12, y + 1.0], [cx + 0.36, y + 1.7]]);
      for (const x of [-0.47, 0, 0.47]) this.rect(INK.wood, cx + x - 0.045, y, 0.09, h);
      for (const k of [0, 0.75, 1.5, 2.08]) this.rect(INK.wood, cx - w / 2, y + k, w, 0.07);
    }
    this.balusters(cx - w / 2 - 0.12, y - 0.02, w + 0.24);
    for (let i = 0; i < 4; i += 1) this.disc(i % 2 ? '#5f8f4c' : '#d8788a', cx - 0.3 + i * 0.2, y + 0.72, 0.07);
  }

  /** Finestró quadrat de l'entresol. */
  small(cx: number, y: number): void {
    this.rect(INK.wallDark, cx - 0.42, y - 0.1, 0.84, 0.86);
    this.rect(INK.glass, cx - 0.32, y, 0.64, 0.64);
    this.line(INK.glassLight, 0.06, [[cx - 0.22, y + 0.1], [cx + 0.18, y + 0.54]]);
  }

  /** Botiga pintada: aparador de fusta i tendal de ratlles. */
  shop(x: number, w: number): void {
    this.rect(INK.stoneDark, x - 0.12, 0, w + 0.24, 2.75);
    this.rect(INK.wood, x, 0, w, 2.6);
    const n = Math.max(2, Math.round(w / 0.85));
    for (let i = 0; i < n; i += 1) this.rect(INK.dark, x + (i * w) / n + 0.09, 0.5, w / n - 0.18, 1.75);
    this.rect(INK.awning, x - 0.25, 2.45, w + 0.5, 0.75);
    for (let i = 0; i < (w + 0.5) / 0.36; i += 2) this.rect('#dfe5ef', x - 0.25 + i * 0.36, 2.45, 0.18, 0.34);
  }

  /** Tres eixos de finestres en tres pisos, balcó corregut a baix de tot i botiga. */
  facade(w: number, h: number, axes: number[], open: [axis: number, floor: number][]): void {
    this.wall(w, h);
    this.rect(INK.stoneDark, 0, 0, w, 0.45);
    for (const [floor, y] of [[0, 6.65], [1, 10.4], [2, 14.3]]) {
      if (y + 2.4 > h) continue;
      axes.forEach((cx, i) => this.window(cx, y, open.some(([a, f]) => a === i && f === floor)));
    }
    this.cornice(0, 9.72, w, 0.2);
    if (h > 16) this.cornice(0, 13.6, w, 0.2);
    this.cornice(0, h - 0.42, w, 0.42);
    // Balcó corregut del primer pis pintat
    this.balusters(axes[0] - 0.9, 6.62, axes[axes.length - 1] - axes[0] + 1.8);
    this.cornice(axes[0] - 1.1, 6.3, axes[axes.length - 1] - axes[0] + 2.2, 0.24);
    for (const cx of axes) this.small(cx, 4.7);
  }

  /** Celobert de debò: arrebossat clar amb una finestra apaïsada a cada pis. */
  shaft(w: number, h: number): void {
    this.rect(INK.render, 0, 0, w, h);
    for (let y = 6.3, i = 0; y + 1.5 < h; y += 2.9, i += 1) {
      this.rect('#a39b88', 0, y - 0.55, w, 0.09);
      this.rect('#e7e3d8', 0.35, y - 0.05, w - 0.7, 1.35);
      this.rect('#39434d', 0.43, y + 0.03, w - 0.86, 1.19);
      this.rect('#e7e3d8', w / 2 - 0.04, y, 0.08, 1.25);
      if (i % 2) this.rect('#d8d3c5', 0.43, y + 0.62, w - 0.86, 0.6); // persiana mig baixada
    }
    this.rect('rgba(60,50,40,0.12)', 0, 0, 0.12, h);
    this.rect('rgba(60,50,40,0.18)', w - 0.12, 0, 0.12, h);
  }
}

function muralTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(SHEET_W * PX);
  canvas.height = SHEET_H * PX;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = INK.wall;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const a = new Brush(ctx, BLOCKS.a.sheet);
    a.facade(8.86, 19.2, [1.6, 4.4, 7.2], [[1, 2]]);
    a.shop(1.1, 2.7);
    a.shop(5.3, 2.7);
    a.quoins(0.3, 0, 18.8);
    a.quoins(8.56, 0, 18.8);

    const b = new Brush(ctx, BLOCKS.b.sheet);
    b.facade(8.2, 20.2, [1.5, 4.1, 6.7], [[0, 0]]);
    b.shop(0.9, 2.7);
    b.shop(4.6, 2.7);
    b.quoins(0.3, 0, 19.8);
    b.quoins(7.9, 0, 19.8);

    // Cos de la dreta: la torre de la rosassa i, a tocar, el tros més baix (mateixa làmina)
    const c = new Brush(ctx, BLOCKS.tower.sheet);
    c.facade(8.06, 20.9, [1.5, 4.0, 6.5], [[1, 1]]);
    c.rect(INK.wall, 0.55, 14, 7.5, 6.4);
    c.cornice(3.94, 15.3, 4.12, 0.4);
    c.quoins(0.3, 0, 20.5);
    c.quoins(3.7, 13.9, 20.5);
    c.quoins(7.76, 0, 15.3);
    c.disc(INK.stone, 2, 17.3, 1.32);
    c.disc(INK.stoneLight, 2, 17.3, 1.18);
    c.disc(INK.glass, 2, 17.3, 1.05);
    for (let i = 0; i < 8; i += 1) {
      const angle = (i * Math.PI) / 4;
      c.line(INK.stoneLight, 0.07, [[2, 17.3], [2 + Math.cos(angle) * 1.05, 17.3 + Math.sin(angle) * 1.05]]);
    }
    c.rect(INK.wood, 1.62, 16.3, 0.76, 1.3);
    c.rect(INK.glassLight, 1.7, 16.38, 0.27, 1.1);
    c.rect(INK.glassLight, 2.03, 16.38, 0.27, 1.1);
    c.balusters(0.95, 15.75, 2.1);
    c.shop(1.2, 3.1);
    c.shop(5.2, 2.0);

    new Brush(ctx, BLOCKS.patiA.sheet).shaft(3, SHEET_H);

    // Porta de pedra al peu del primer celobert
    const doorA = new Brush(ctx, INFILLS[0].sheet);
    doorA.wall(3, 5.9);
    doorA.cornice(0, 5.6, 3, 0.3);
    doorA.small(1.5, 4.5);
    doorA.rect(INK.stone, 0.6, 0, 1.8, 3.3);
    doorA.rect(INK.stoneLight, 0.45, 3.3, 2.1, 0.25);
    doorA.rect(INK.wood, 0.85, 0, 1.3, 2.7);
    doorA.rect(INK.stoneDark, 1.47, 0, 0.06, 2.7);

    // I, al segon, la porta amb la finestra bessona groga a sobre
    const doorB = new Brush(ctx, INFILLS[1].sheet);
    doorB.wall(2.7, 9.2);
    doorB.cornice(0, 8.9, 2.7, 0.3);
    doorB.rect(INK.yellow, 0.4, 5.2, 1.9, 2.6);
    for (const cx of [0.88, 1.82]) {
      doorB.disc(INK.yellow, cx, 7.8, 0.48);
      doorB.disc(INK.glass, cx, 7.7, 0.34);
      doorB.rect(INK.glass, cx - 0.34, 5.4, 0.68, 2.3);
      doorB.rect(INK.yellow, cx - 0.03, 5.4, 0.06, 2.6);
    }
    doorB.rect(INK.stone, 0.4, 0, 1.9, 3.6);
    doorB.rect(INK.stoneLight, 0.25, 3.6, 2.2, 0.25);
    doorB.rect(INK.wood, 0.68, 0, 1.34, 2.9);
    doorB.rect(INK.stoneDark, 1.32, 0, 0.06, 2.9);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export class MarketMural {
  readonly group = new THREE.Group();

  constructor(scene: THREE.Scene, loader: CalellaLoader) {
    this.group.name = 'Calella_Mural_Mercat';
    loader.removeFalseBuilding(REPLACED.map(toWorld));
    // Una sola cota de terra per a tot el bloc; el pendent de la vorera (1 m) queda al sòcol
    const ground = loader.getGroundHeight(...toWorld([208.4, 273]));
    const painted: number[] = [];
    const paintedUv: number[] = [];
    const plain: number[] = [];
    const roof: number[] = [];
    const v = ([x, z]: Point, y: number) => [x, y, z];
    /** Cara vista des de fora amb `a` a l'esquerra. */
    const wall = (target: number[], a: Point, b: Point, low: number, high: number) =>
      target.push(...v(a, low), ...v(b, low), ...v(b, high), ...v(a, low), ...v(b, high), ...v(a, high));
    const print = (front: readonly number[][], height: number, sheet: number) => {
      const [a, b] = front.map(toWorld);
      const width = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const [u0, u1] = [(sheet + 0.02) / SHEET_W, (sheet + width - 0.02) / SHEET_W];
      wall(painted, a, b, ground, ground + height);
      const top = height / SHEET_H;
      paintedUv.push(u0, 0, u1, 0, u1, top, u0, 0, u1, top, u0, top);
      wall(plain, a, b, ground - 2, ground);
    };
    for (const { front, back, height, sheet } of Object.values(BLOCKS)) {
      print(front, height, sheet);
      const [left, right, backLeft, backRight] = [...front, ...back].map(toWorld);
      const top = ground + height;
      // Entre la torre i el tros baix, la paret comuna només es fa on es veu: si no, s'hi escapa una ratlla clara
      const isTower = height === BLOCKS.tower.height;
      const isGallery = height === BLOCKS.a.height;
      if (isGallery) this.addGallery(backLeft, left, ground, top);
      if (height !== BLOCKS.low.height) wall(plain, backLeft, left, ground - 2, isGallery ? ground + GALLERY.floors[0] - 0.25 : top);
      wall(plain, right, backRight, isTower ? ground + BLOCKS.low.height : ground - 2, top);
      wall(plain, backRight, backLeft, ground - 2, top);
      roof.push(...v(left, top), ...v(right, top), ...v(backRight, top), ...v(left, top), ...v(backRight, top), ...v(backLeft, top));
      loader.addSolidFootprint([left, right, backRight, backLeft]);
    }
    for (const { front, height, sheet } of INFILLS) {
      print(front, height, sheet);
      const [a, b] = front.map(toWorld);
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      // Cap endins, fins a la paret del celobert
      const inward: Point = [(-(a[1] - b[1]) / length) * 1.3, ((a[0] - b[0]) / length) * 1.3];
      const [c, d]: Point[] = [[b[0] + inward[0], b[1] + inward[1]], [a[0] + inward[0], a[1] + inward[1]]];
      const y = ground + height;
      roof.push(...v(a, y), ...v(b, y), ...v(c, y), ...v(a, y), ...v(c, y), ...v(d, y));
      loader.addSolidFootprint([a, b, c, d]);
    }
    this.add('Pintura', painted, new THREE.MeshStandardMaterial({ map: muralTexture(), roughness: 0.9 }), paintedUv);
    this.add('Lateral', plain, new THREE.MeshStandardMaterial({ color: 0xcdc3b0, roughness: 0.95 }));
    this.add('Terrat', roof, new THREE.MeshStandardMaterial({ color: 0xb98d74, roughness: 0.95, side: THREE.DoubleSide }));
    scene.add(this.group);
  }

  /** Costat blanc amb balcons enfonsats; `a` i `b`, esquerra i dreta vistes des de fora. */
  private addGallery(a: Point, b: Point, ground: number, top: number): void {
    const faces = new Faces();
    const [white, shade, iron] = [0xe6e1d6, 0xcfc9bc, 0x3a3d40];
    const n = outward(a, b);
    const length = distance(a, b);
    const at = (m: number, off = 0): Point => shift(lerp(a, b, m / length), n, off);
    const { floors, ceiling, depth, fin } = GALLERY;
    const [low, high] = [ground + floors[0] - 0.25, ground + ceiling];
    faces.wall(a, at(fin), low, high, white);
    faces.wall(at(length - fin), b, low, high, white);
    faces.wall(a, b, high, top, white);
    faces.wall(at(fin), at(fin, -depth), low, high, shade);
    faces.wall(at(length - fin, -depth), at(length - fin), low, high, shade);
    faces.wall(at(fin, -depth), at(length - fin, -depth), low, high, shade);
    faces.box(at(fin), at(length - fin), depth, high - 0.05, high, white);
    floors.forEach((floor, i) => {
      const y = ground + floor;
      faces.box(at(fin, 0.04), at(length - fin, 0.04), depth + 0.04, y - 0.25, y, white);
      for (const from of [1, 3]) {
        faces.wall(at(from, 0.02 - depth), at(from + 1.4, 0.02 - depth), y, y + 2.15, 0x5a4a3c);
        const isShut = i === 1;
        faces.wall(at(from + 0.07, 0.03 - depth), at(from + 1.33, 0.03 - depth), y + 0.05, y + 2.08, isShut ? 0xb09a72 : 0x3b4650);
      }
      for (const h of [0.1, 0.98]) faces.box(at(fin), at(length - fin), 0.04, y + h, y + h + 0.05, iron);
      for (let m = fin; m < length - fin; m += 0.15) faces.wall(at(m), at(m + 0.025), y + 0.1, y + 1, iron);
    });
    // Barana del terrat
    for (const h of [0.5, 1]) faces.box(at(0, -0.1), at(length, -0.1), 0.04, top + h, top + h + 0.05, iron);
    for (let m = 0.05; m < length; m += 0.15) faces.wall(at(m, -0.1), at(m + 0.025, -0.1), top, top + 1, iron);
    this.group.add(faces.mesh('Calella_Mural_Mercat_Balcons', new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })));
  }

  private add(name: string, position: number[], material: THREE.MeshStandardMaterial, uv?: number[]): void {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    if (uv) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.computeVertexNormals();
    material.name = `Calella_Mural_Mercat_${name}`;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = material.name;
    mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh);
  }
}
