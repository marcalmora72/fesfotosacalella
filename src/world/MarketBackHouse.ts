import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';
import { toWorld, type Point } from './MarketCarParkPlan';

/**
 * Casa beix del fons de l'aparcament del mercat: baixos blancs amb despatx, passatge i persiana, terrassa a
 * sobre, tres plantes amb dues tribunes i teulada amb xemeneies. I les dues mitgeres veïnes, folrades de
 * planxa grisa ondulada.
 *
 * Planta: Catastro INSPIRE, parts 5161-5175. Alçades (4,3 m els baixos i 12,8 m el ràfec) i posició de les
 * obertures, amidades sobre vistes de carrer de 2022 i 2023 (±0,5 m). Tot es dibuixa amb formes pròpies.
 * PROVISIONAL: la façana del carrer de Sant Antoni (repeteix les finestres), l'alçada de les mitgeres (la
 * dels blocs veïns del joc) i el passatge: a la realitat travessa fins a Sant Antoni, aquí és un nínxol.
 */

const BASE_H = 4.3;
const EAVE_H = 12.8;
const PASSAGE = { from: 8.1, to: 12.3, height: 2.75, depth: 2.7 };
/** Tribunes: metres des de l'extrem de llevant de la façana. */
const BALCONY = { from: 5.6, to: 11.5, floors: [7.15, 10], out: 0.5, height: 1.05 };

/** Punts [est, nord]. Primer l'aresta de l'aparcament, de llevant a ponent, i després la volta sencera. */
const BASE = [[265.2, 279.8], [250.7, 272.2], [252.1, 269.5], [266.5, 277.1]];
const BODY = [
  [266.5, 277.1], [252.1, 269.5], [253.5, 266.9], [255.5, 263.2], [256.8, 260.5], [259.1, 256.1], [261.8, 257.5], [261.3, 258.5],
  [263.9, 259.9], [263.2, 261.3], [266.3, 263], [263.3, 268.6], [264.6, 269.3], [263.8, 270.8], [265.2, 271.5], [264.5, 272.8], [267.8, 274.5],
];
/** Blocs genèrics que s'han de treure: la planta, uns 20 cm més gran. */
const REPLACED = [
  [265.3, 280.1], [250.4, 272.3], [253.3, 266.8], [259, 255.8], [262.1, 257.4], [261.6, 258.4], [264.2, 259.8], [263.5, 261.2],
  [266.6, 262.9], [263.6, 268.5], [264.9, 269.2], [264.1, 270.7], [265.5, 271.4], [264.8, 272.7], [268.1, 274.5], [266.8, 277.3],
];
/** Mitgeres folrades, vistes des de fora d'esquerra a dreta; `top` és la cota del terrat del bloc veí. */
const CLAD = [
  { line: [[259.1, 256.1], [250.7, 272.2], [247.2, 278.9]], top: 25.2 },
  {
    line: [
      [286.9, 279], [276.4, 273.4], [270, 270], [267.8, 274.5], [264.5, 272.8], [265.2, 271.5], [263.8, 270.8], [264.6, 269.3], [263.3, 268.6], [266.3, 263],
    ],
    top: 22.3,
  },
];
/** Pilons de davant del passatge, i la paperera. */
const BOLLARDS = [[260.2, 278.7], [257.6, 277.3], [255.3, 276.1], [252.9, 274.9]];
const BIN = [259.2, 277.3];

const PX = 60;
const SHEET = { w: 16.4, h: EAVE_H };
const INK = {
  wall: '#dccfb9', wallLight: '#e5dac6', wallDark: '#c8baa3', base: '#ece8e0', baseLine: '#d6d1c6',
  frame: '#4a4f55', glass: '#3c4a56', curtain: '#b9c3c8', blind: '#e4dfd3', blindLine: '#cdc7b9',
  dark: '#25282c', brown: '#6b4a38',
};

const v = ([x, z]: Point, y: number): number[] => [x, y, z];
const lerp = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const distance = (a: Point, b: Point): number => Math.hypot(b[0] - a[0], b[1] - a[1]);
/** Cap enfora d'una paret que va d'esquerra (`a`) a dreta (`b`) vista des de fora. */
const outward = (a: Point, b: Point): Point => {
  const length = distance(a, b);
  return [-(b[1] - a[1]) / length, (b[0] - a[0]) / length];
};
const shift = (p: Point, n: Point, m: number): Point => [p[0] + n[0] * m, p[1] + n[1] * m];

/** Làmina de la façana, en metres des de baix a l'esquerra. */
function facadeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = SHEET.w * PX;
  canvas.height = SHEET.h * PX;
  const ctx = canvas.getContext('2d');
  const rect = (color: string, x: number, y: number, w: number, h: number) => {
    if (!ctx) return;
    ctx.fillStyle = color;
    ctx.fillRect(x * PX, (SHEET.h - y - h) * PX, w * PX, h * PX);
  };
  /** Finestra amb la persiana baixada una part (0 oberta, 1 tancada). */
  const window = (x: number, y: number, w: number, h: number, shut: number) => {
    rect(INK.wallDark, x - 0.05, y - 0.08, w + 0.1, 0.08);
    rect(INK.frame, x, y, w, h);
    const panes = w > 1 ? 2 : 1;
    for (let i = 0; i < panes; i += 1) {
      const left = x + 0.05 + (i * (w - 0.05)) / panes;
      rect(INK.glass, left, y + 0.05, (w - 0.05) / panes - 0.05, h - 0.1);
      rect(INK.curtain, left + 0.04, y + 0.08, (w / panes) * 0.4, h - 0.2);
    }
    if (shut <= 0) return;
    rect(INK.blind, x + 0.03, y + h * (1 - shut), w - 0.06, h * shut);
    for (let k = y + h * (1 - shut); k < y + h; k += 0.12) rect(INK.blindLine, x + 0.03, k, w - 0.06, 0.025);
  };

  rect(INK.wall, 0, 0, SHEET.w, SHEET.h);
  // Desgast suau de l'arrebossat
  for (let i = 0; i < 90; i += 1) {
    const r = (k: number) => Math.abs((Math.sin(i * 57.3 + k * 31.7) * 43758.5) % 1);
    rect(i % 2 ? 'rgba(255,250,235,0.07)' : 'rgba(110,95,75,0.05)', r(1) * 15, 4.3 + r(2) * 8, 0.4 + r(3), 0.3 + r(4) * 0.9);
  }
  [4.3, 7.15, 10].forEach((floor, level) => {
    const shut = (k: number) => [[1, 1, 0, 1], [1, 1, 0, 0.15], [1, 0.7, 0.55, 1]][level][k];
    [[1.2, 1.45], [3.55, 1.45], [12.6, 0.7], [13.85, 1.4]].forEach(([x, w], k) => {
      if (level) {
        // Requadre rebaixat de sota de la finestra
        rect(INK.wallDark, x - 0.1, floor - 0.5, w + 0.2, 1.25);
        rect(INK.wallLight, x - 0.05, floor - 0.45, w + 0.1, 1.15);
      }
      window(x, floor + 0.95, w, 1.3, shut(k));
    });
    // Fons de la tribuna, a l'ombra
    rect('#b3a690', BALCONY.from + 0.15, floor, BALCONY.to - BALCONY.from - 0.3, 2.45);
    rect('#9d917d', BALCONY.from + 0.15, floor + 2.2, BALCONY.to - BALCONY.from - 0.3, 0.25);
    window(BALCONY.from + 0.6, floor + 0.05, 2, 2.05, level === 1 ? 1 : 0.2);
    window(BALCONY.from + 3.35, floor + 0.05, 2, 2.05, level === 2 ? 0.8 : 0.15);
    if (level === 0) {
      for (let i = 0; i < 13; i += 1) rect(i % 2 ? '#f0e8e2' : '#a8323a', BALCONY.from + 3 + i * 0.2, floor + 1.95, 0.2, 0.32);
    }
  });
  rect(INK.wallLight, 0, EAVE_H - 0.3, SHEET.w, 0.3);

  // Baixos blancs
  rect(INK.base, 0, 0, SHEET.w, BASE_H);
  for (let y = 0.6; y < BASE_H; y += 0.6) rect(INK.baseLine, 0, y, SHEET.w, 0.02);
  rect(INK.baseLine, 0, 0, SHEET.w, 0.15);
  rect(INK.dark, 0.7, 0.25, 5.2, 2.65);
  for (const x of [0.8, 2.55, 4.3]) {
    rect('#5d6f7a', x, 0.35, 1.5, 2.05);
    rect('#8b9aa2', x + 0.15, 1.1, 0.5, 1.2);
  }
  rect(INK.dark, 12.7, 0, 0.45, 2.6);
  rect(INK.brown, 13.6, 0, 2.2, 2.75);
  for (let y = 0; y < 2.3; y += 0.14) rect('#553828', 13.6, y, 2.2, 0.03);
  rect(INK.dark, 13.6, 2.35, 2.2, 0.4);
  // Senyal rodó de prohibit el pas
  if (ctx) {
    for (const [color, r] of [['#b8272d', 0.29], ['#f3f1ec', 0.2]] as const) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(10.6 * PX, (SHEET.h - 3.12) * PX, r * PX, 0, 7);
      ctx.fill();
    }
  }
  return asTexture(canvas);
}

/** Planxa ondulada: 1 × 3 m, amb la junta horitzontal. */
function claddingTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#b4b0a7';
    ctx.fillRect(0, 0, 64, 192);
    for (let x = 0; x < 64; x += 16) {
      ctx.fillStyle = '#a29e95';
      ctx.fillRect(x, 0, 5, 192);
      ctx.fillStyle = '#c0bcb3';
      ctx.fillRect(x + 9, 0, 4, 192);
    }
    ctx.fillStyle = '#8b877f';
    ctx.fillRect(0, 0, 64, 3);
  }
  const texture = asTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

function asTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Cares d'un mateix material; `uv` i `color` només si el material els fa servir. */
class Faces {
  readonly position: number[] = [];
  readonly uv: number[] = [];
  readonly color: number[] = [];

  /** Cantonades en ordre antihorari vistes des de fora. */
  quad(corners: number[][], uv: number[][] = [[0, 0], [1, 0], [1, 1], [0, 1]], tint = 0xffffff): void {
    const color = new THREE.Color(tint).toArray();
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.position.push(...corners[i]);
      this.uv.push(...uv[i]);
      this.color.push(...color);
    }
  }

  wall(a: Point, b: Point, low: number, high: number, tint?: number): void {
    this.quad([v(a, low), v(b, low), v(b, high), v(a, high)], undefined, tint);
  }

  /** Prisma vertical: `front` és l'aresta d'esquerra a dreta vista des de fora; `depth`, cap endins. */
  box(a: Point, b: Point, depth: number, low: number, high: number, tint: number): void {
    const n = outward(a, b);
    const [c, d] = [shift(b, n, -depth), shift(a, n, -depth)];
    for (const [p, q] of [[a, b], [b, c], [c, d], [d, a]]) this.wall(p, q, low, high, tint);
    this.quad([v(a, high), v(b, high), v(c, high), v(d, high)], undefined, tint);
    this.quad([v(d, low), v(c, low), v(b, low), v(a, low)], undefined, tint);
  }
}

export class MarketBackHouse {
  readonly group = new THREE.Group();

  constructor(scene: THREE.Scene, loader: CalellaLoader) {
    this.group.name = 'Calella_Casa_Fons_Mercat';
    loader.removeFalseBuilding(REPLACED.map(toWorld));
    const ground = loader.getGroundHeight(...toWorld([258, 277]));
    const painted = new Faces();
    const plain = new Faces();
    const clad = new Faces();
    const deck = new Faces();

    // Baixos, amb el forat del passatge
    const base = BASE.map(toWorld);
    const [left, right, backRight, backLeft] = base;
    const baseLength = distance(left, right);
    const inward = outward(right, left);
    const at = (m: number): Point => lerp(left, right, m / baseLength);
    const print = (from: number, to: number, low: number, high: number) => {
      const [u0, u1, v0, v1] = [from / SHEET.w, to / SHEET.w, low / SHEET.h, high / SHEET.h];
      const [a, b] = [at(from), at(to)];
      painted.quad([v(a, ground + low), v(b, ground + low), v(b, ground + high), v(a, ground + high)], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
    };
    print(0, PASSAGE.from, 0, BASE_H);
    print(PASSAGE.to, baseLength, 0, BASE_H);
    print(PASSAGE.from, PASSAGE.to, PASSAGE.height, BASE_H);
    plain.wall(left, at(PASSAGE.from), ground - 1.5, ground, 0xd6d1c6);
    plain.wall(at(PASSAGE.to), right, ground - 1.5, ground, 0xd6d1c6);
    plain.wall(right, backRight, ground - 1.5, ground + BASE_H, 0xe6e2da);
    plain.wall(backLeft, left, ground - 1.5, ground + BASE_H, 0xe6e2da);
    const [p, q] = [at(PASSAGE.from), at(PASSAGE.to)];
    const [pIn, qIn] = [shift(p, inward, PASSAGE.depth), shift(q, inward, PASSAGE.depth)];
    const lintel = ground + PASSAGE.height;
    plain.wall(p, pIn, ground - 1, lintel, 0x8d8982);
    plain.wall(qIn, q, ground - 1, lintel, 0x8d8982);
    plain.wall(pIn, qIn, ground - 1, lintel, 0x2b2d30);
    plain.quad([v(pIn, lintel), v(qIn, lintel), v(q, lintel), v(p, lintel)], undefined, 0x77736d);
    loader.addSolidFootprint([left, p, pIn, backLeft]);
    loader.addSolidFootprint([q, right, backRight, qIn]);

    // Terrassa amb barana de dos passamans
    const terrace = ground + BASE_H;
    deck.quad([left, right, backRight, backLeft].map((c) => v(c, terrace)), undefined, 0xb98d74);
    for (const h of [0.12, 0.5]) plain.box(at(0.1), at(baseLength - 0.1), 0.05, terrace + h, terrace + h + 0.05, 0x3a3d42);
    for (let m = 0.1; m < baseLength; m += 1.62) plain.box(at(m), at(m + 0.05), 0.05, terrace, terrace + 0.5, 0x3a3d42);

    // Cos de la casa
    const body = BODY.map(toWorld);
    const eave = ground + EAVE_H;
    const [east, west] = body;
    const front = distance(east, west);
    const along = (m: number, out = 0): Point => shift(lerp(east, west, m / front), inward, -out);
    const [v0, v1] = [BASE_H / SHEET.h, 1];
    painted.quad([v(east, terrace), v(west, terrace), v(west, eave), v(east, eave)], [[0, v0], [front / SHEET.w, v0], [front / SHEET.w, v1], [0, v1]]);
    for (let i = 1; i < body.length; i += 1) plain.wall(body[i], body[(i + 1) % body.length], ground - 1.5, eave, 0xd9ccb6);
    // La cara de Sant Antoni surt per sobre de les cases baixes: tres finestres de la mateixa làmina
    const [s0, s1] = [body[5], body[6]];
    const south = outward(s0, s1);
    const [u0, u1] = [1 / SHEET.w, 4 / SHEET.w];
    const [low, high] = [7.15 / SHEET.h, 1];
    painted.quad(
      [v(shift(s0, south, 0.02), ground + 7.15), v(shift(s1, south, 0.02), ground + 7.15), v(shift(s1, south, 0.02), eave), v(shift(s0, south, 0.02), eave)],
      [[u0, low], [u1, low], [u1, high], [u0, high]]
    );
    const contour = body.map(([x, z]) => new THREE.Vector2(x, z));
    for (const triangle of THREE.ShapeUtils.triangulateShape(contour, [])) {
      for (const i of triangle) {
        deck.position.push(body[i][0], eave, body[i][1]);
        deck.uv.push(0, 0);
        deck.color.push(...new THREE.Color(0xb98d74).toArray());
      }
    }
    loader.addSolidFootprint(body);

    for (const floor of BALCONY.floors) {
      const y = ground + floor;
      plain.box(along(BALCONY.from, BALCONY.out), along(BALCONY.to, BALCONY.out), BALCONY.out, y - 0.3, y + BALCONY.height, 0xe0d4bf);
      plain.box(along(BALCONY.from, BALCONY.out + 0.02), along(BALCONY.to, BALCONY.out + 0.02), 0.06, y + BALCONY.height + 0.1, y + BALCONY.height + 0.15, 0x3a3d42);
    }

    // Teulada de dos vessants amb ràfec, xemeneies i la caixa d'escala de maó
    const tile = 0xa9583f;
    const [e0, e1] = [along(-0.05, 0.4), along(front + 0.05, 0.4)];
    const [r0, r1] = [along(-0.05, -3.4), along(front + 0.05, -3.4)];
    const [b0, b1] = [along(-0.05, -6.5), along(front + 0.05, -6.5)];
    const ridge = eave + 0.95;
    deck.quad([v(e0, eave - 0.02), v(e1, eave - 0.02), v(r1, ridge), v(r0, ridge)], undefined, tile);
    deck.quad([v(r0, ridge), v(r1, ridge), v(b1, eave), v(b0, eave)], undefined, tile);
    plain.box(e0, e1, 0.4, eave - 0.14, eave - 0.02, 0x8f4a36);
    for (const [a, b, c] of [[e1, b1, r1], [b0, e0, r0]]) plain.quad([v(a, eave - 0.02), v(b, eave), v(c, ridge), v(c, ridge)], undefined, 0xd9ccb6);
    plain.box(along(1.7, -1.6), along(4.4, -1.6), 2.4, eave, eave + 1.9, 0xb5614a);
    for (const [m, top] of [[3.6, 3], [11.2, 2.6]]) {
      plain.box(along(m, -2.2), along(m + 0.5, -2.2), 0.5, eave, eave + top, 0xb5614a);
      plain.box(along(m - 0.06, -2.14), along(m + 0.56, -2.14), 0.62, eave + top, eave + top + 0.12, 0x5b5550);
    }

    // Mitgeres de planxa, a tocar dels blocs veïns
    for (const { line, top } of CLAD) {
      const points = line.map(toWorld);
      for (let i = 0; i + 1 < points.length; i += 1) {
        const n = outward(points[i], points[i + 1]);
        const [a, b] = [shift(points[i], n, 0.08), shift(points[i + 1], n, 0.08)];
        const [width, height] = [distance(a, b), (top - ground) / 3];
        clad.quad([v(a, ground), v(b, ground), v(b, top), v(a, top)], [[0, 0], [width, 0], [width, height], [0, height]]);
      }
    }

    for (const place of BOLLARDS.map(toWorld)) {
      const y = loader.getGroundHeight(...place);
      plain.box([place[0] + 0.05, place[1]], [place[0] - 0.05, place[1]], 0.1, y, y + 0.95, 0x2c3a33);
      plain.box([place[0] + 0.055, place[1] - 0.005], [place[0] - 0.055, place[1] - 0.005], 0.09, y + 0.72, y + 0.82, 0xe8e6e0);
    }
    const bin = toWorld(BIN);
    plain.box([bin[0] + 0.03, bin[1] - 0.12], [bin[0] - 0.03, bin[1] - 0.12], 0.06, ground, ground + 0.5, 0x33363b);
    plain.box([bin[0] + 0.2, bin[1]], [bin[0] - 0.2, bin[1]], 0.3, ground + 0.45, ground + 1.05, 0x33363b);

    this.add('Facana', painted, new THREE.MeshStandardMaterial({ map: facadeTexture(), roughness: 0.92 }));
    this.add('Obra', plain, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }));
    this.add('Planxa', clad, new THREE.MeshStandardMaterial({ map: claddingTexture(), roughness: 0.75 }));
    this.add('Coberta', deck, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }));
    scene.add(this.group);
  }

  private add(name: string, faces: Faces, material: THREE.MeshStandardMaterial): void {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(faces.position, 3));
    if (material.map) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(faces.uv, 2));
    if (material.vertexColors) geometry.setAttribute('color', new THREE.Float32BufferAttribute(faces.color, 3));
    geometry.computeVertexNormals();
    material.name = `Calella_Casa_Fons_Mercat_${name}`;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = material.name;
    mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh);
  }
}
