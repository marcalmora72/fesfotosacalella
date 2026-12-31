import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';
import { registerNightEmissive } from '../style/LowPolyStyle';
import { toWorld, type Point } from './MarketCarParkPlan';
import type { FixedCar } from './ParkedCars';

/**
 * Aparcaments de superfície fets amb dades: asfalt, files de zona blava amb els cotxes, fletxes, motos, fanals
 * alts de dos braços i senyals. MarketCarPark.ts i MiquelCuniCarPark.ts hi afegeixen el que té cada un.
 *
 * Rendiment: una malla per material; els cotxes van amb els altres aparcats (ParkedCars).
 */

/** La pintura de terra, per damunt del relleu (m). */
export const PAINT_M = 0.118;

const TUNING = {
  /** L'asfalt, per damunt del relleu (m), com els carrers del nivell. */
  asphaltM: 0.1,
  paintM: PAINT_M,
  gridM: 2,
  bay: { length: 4.7, line: 0.1 },
  /** Part de les places ocupades. */
  occupied: 0.86,
  lampH: 8.6,
  lampArm: 0.95,
  stepM: 2,
};

export const COLOR = {
  blue: 0x6fb4dc,
  white: 0xe9e9e4,
  yellow: 0xe0b04a,
  steel: 0x8b9194,
  dark: 0x2b2e31,
  tyre: 0x1a1b1c,
  soil: 0x6b5138,
  render: 0xe6e3da,
  grey: 0x9d9c97,
  coping: 0xcfcac0,
  pink: 0xc9707a,
  roof: 0xa78f76,
  mural: 0x3f86bd,
  vine: 0x4f8a4a,
  terracotta: 0xb0623f,
};

export type Key = 'asphalt' | 'paint' | 'plain' | 'metal' | 'blocks' | 'brick' | 'pink' | 'worn' | 'hedge' | 'signs' | 'glass';
export type V3 = [number, number, number];
export type UV = [number, number];

/** Triangles d'un material, amb textura en metres i color per vèrtex. */
class Shape {
  readonly position: number[] = [];
  readonly uv: number[] = [];
  readonly color: number[] = [];

  quad(p: readonly [V3, V3, V3, V3], uv: readonly [UV, UV, UV, UV], color: THREE.Color): void {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.position.push(...p[i]);
      this.uv.push(...uv[i]);
      this.color.push(color.r, color.g, color.b);
    }
  }

  add(source: THREE.BufferGeometry, matrix: THREE.Matrix4, color: THREE.Color): void {
    const g = source.index ? source.toNonIndexed() : source;
    const at = g.getAttribute('position');
    const uv = g.getAttribute('uv');
    const v = new THREE.Vector3();
    for (let i = 0; i < at.count; i += 1) {
      v.fromBufferAttribute(at, i).applyMatrix4(matrix);
      this.position.push(v.x, v.y, v.z);
      this.uv.push(uv?.getX(i) ?? 0, uv?.getY(i) ?? 0);
      this.color.push(color.r, color.g, color.b);
    }
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    g.computeVertexNormals();
    return g;
  }
}

/** Nombre fix en [0, 1) per a cada lloc: l'aparcament surt igual a cada partida. */
export function placeRandom(x: number, z: number, salt: number): number {
  const s = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

function canvasTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void, repeats = true): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  if (repeats) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

/** Asfalt gastat: gris clar amb gra, taques d'oli i pedaços; una repetició cobreix 12 m. */
function wornAsphalt(): THREE.CanvasTexture {
  const texture = canvasTexture(512, 512, (ctx) => {
    ctx.fillStyle = '#a19d95';
    ctx.fillRect(0, 0, 512, 512);
    // Taques grans i suaus, dibuixades també a l'altra vora perquè la repetició no es noti
    for (let i = 0; i < 46; i += 1) {
      const [x, y, r] = [placeRandom(i, 1, 1) * 512, placeRandom(i, 2, 1) * 512, 14 + placeRandom(i, 3, 1) * 60];
      const tone = placeRandom(i, 4, 1) < 0.55 ? '70,66,62' : '190,186,176';
      for (const ox of [-512, 0, 512]) {
        for (const oy of [-512, 0, 512]) {
          const blot = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
          blot.addColorStop(0, `rgba(${tone},0.2)`);
          blot.addColorStop(1, `rgba(${tone},0)`);
          ctx.fillStyle = blot;
          ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
        }
      }
    }
    for (let i = 0; i < 9000; i += 1) {
      const light = placeRandom(i, 7, 2) > 0.5;
      ctx.fillStyle = light ? 'rgba(214,210,200,0.22)' : 'rgba(60,58,56,0.2)';
      ctx.fillRect(placeRandom(i, 5, 2) * 512, placeRandom(i, 6, 2) * 512, 1.6, 1.6);
    }
    ctx.strokeStyle = 'rgba(66,62,58,0.45)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 5; i += 1) {
      let [x, y] = [80 + placeRandom(i, 8, 3) * 330, 60 + placeRandom(i, 9, 3) * 250];
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let k = 0; k < 8; k += 1) ctx.lineTo((x += (placeRandom(i, k, 4) - 0.4) * 22), (y += placeRandom(i, k, 5) * 20));
      ctx.stroke();
    }
  });
  texture.repeat.setScalar(1 / 12);
  return texture;
}

/** Filades de peces a trencajunt. */
export function masonry(widthM: number, rows: number, pieceM: number, tones: string[], joint: string, relief = 0): THREE.CanvasTexture {
  const columns = Math.round(widthM / pieceM);
  const texture = canvasTexture(512, 512, (ctx) => {
    ctx.fillStyle = joint;
    ctx.fillRect(0, 0, 512, 512);
    const [w, h] = [512 / columns, 512 / rows];
    for (let r = 0; r < rows; r += 1) {
      for (let c = -1; c < columns; c += 1) {
        ctx.fillStyle = tones[Math.floor(placeRandom(r, (c + columns) % columns, 6) * tones.length)];
        const x = (c + (r % 2) / 2) * w;
        ctx.fillRect(x + 1.5, r * h + 1.5, w - 3, h - 3);
        if (relief) {
          ctx.fillStyle = `rgba(255,240,215,${relief})`;
          ctx.fillRect(x + 1.5, r * h + 1.5, w - 3, 3);
        }
      }
    }
  });
  texture.repeat.setScalar(1 / widthM);
  return texture;
}

/** Arrebossat vell, clar per tenyir-lo: crostes caigudes, regalims i brutícia arran de terra; 8 × 4 m. */
export function wornRender(): THREE.CanvasTexture {
  const texture = canvasTexture(512, 256, (ctx) => {
    ctx.fillStyle = '#e4ded3';
    ctx.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 90; i += 1) {
      const [x, y, r] = [placeRandom(i, 1, 21) * 512, placeRandom(i, 2, 21) * 256, 8 + placeRandom(i, 3, 21) * 34];
      const [tone, strength] = ([['252,249,242', 0.46], ['168,152,132', 0.17], ['200,188,172', 0.32]] as const)[i % 3];
      for (const ox of [-512, 0, 512]) {
        const blot = ctx.createRadialGradient(x + ox, y, 0, x + ox, y, r);
        blot.addColorStop(0, `rgba(${tone},${strength})`);
        blot.addColorStop(0.6, `rgba(${tone},${strength * 0.65})`);
        blot.addColorStop(1, `rgba(${tone},0)`);
        ctx.fillStyle = blot;
        ctx.fillRect(x + ox - r, y - r, r * 2, r * 2);
      }
    }
    // Clapes on ha saltat la pintura: moltes escates petites aplegades
    for (let i = 0; i < 1500; i += 1) {
      const nest = i % 14;
      const spread = 34 * Math.sqrt(placeRandom(i, 6, 24));
      const angle = placeRandom(i, 7, 24) * 6.283;
      ctx.fillStyle = nest % 2 ? 'rgba(250,248,242,0.36)' : 'rgba(150,132,110,0.13)';
      const x = 40 + placeRandom(nest, 8, 24) * 432 + Math.cos(angle) * spread * 2.4;
      ctx.fillRect(x, 30 + placeRandom(nest, 9, 24) * 196 + Math.sin(angle) * spread * 0.8, 1 + placeRandom(i, 4, 24) * 6, 1 + placeRandom(i, 5, 24) * 5);
    }
    for (let i = 0; i < 26; i += 1) {
      ctx.fillStyle = 'rgba(130,116,100,0.05)';
      ctx.fillRect(placeRandom(i, 3, 23) * 508, 0, 2 + placeRandom(i, 4, 23) * 4, 40 + placeRandom(i, 5, 23) * 150);
    }
  });
  texture.repeat.set(1 / 8, 1 / 4);
  return texture;
}

const SIGN_CELLS = ['meter', 'motos', 'adaptat', 'prohibit', 'mercat', 'solar', 'lattice', 'stop', 'mercat2', 'mural'] as const;
export type SignCell = (typeof SIGN_CELLS)[number];

/** Tots els senyals en una sola textura de 4 × 3 caselles. */
function signAtlas(): THREE.CanvasTexture {
  const cell = 256;
  const texture = canvasTexture(cell * 4, cell * 3, (ctx) => {
    const text = (value: string, x: number, y: number, size: number, color: string, weight = 800) => {
      ctx.fillStyle = color;
      ctx.font = `${weight} ${size}px Arial, sans-serif`;
      ctx.fillText(value, x, y, cell - 16);
    };
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const draw: Record<SignCell, (x: number, y: number) => void> = {
      meter: (x, y) => {
        ctx.fillStyle = '#1f5fa8';
        ctx.fillRect(x, y, cell, cell);
        text('P', x + 128, y + 84, 150, '#fff');
        ctx.fillStyle = '#cdd3d6';
        ctx.fillRect(x + 48, y + 168, 160, 62);
        ctx.fillStyle = '#24313a';
        ctx.fillRect(x + 64, y + 180, 88, 38);
      },
      motos: (x, y) => {
        ctx.fillStyle = '#1f5fa8';
        ctx.fillRect(x, y, cell, cell);
        text('P', x + 128, y + 100, 170, '#fff');
        text('MOTOS', x + 128, y + 218, 46, '#fff');
      },
      adaptat: (x, y) => {
        ctx.fillStyle = '#1f5fa8';
        ctx.fillRect(x, y, cell, cell);
        ctx.strokeStyle = ctx.fillStyle = '#fff';
        ctx.lineWidth = 16;
        ctx.beginPath();
        ctx.arc(x + 118, y + 50, 17, 0, 7);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x + 118, y + 76);
        ctx.lineTo(x + 122, y + 146);
        ctx.lineTo(x + 172, y + 146);
        ctx.lineTo(x + 192, y + 204);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x + 122, y + 172, 48, -1.0, 3.9);
        ctx.stroke();
      },
      prohibit: (x, y) => {
        ctx.fillStyle = '#c8202b';
        ctx.fillRect(x, y, cell, cell);
        ctx.fillStyle = '#fff';
        ctx.fillRect(x + 36, y + 104, 184, 48);
      },
      mercat: (x, y) => {
        ctx.fillStyle = '#f3f2ee';
        ctx.fillRect(x, y, cell, cell);
        text('APARCAMENT', x + 128, y + 92, 34, '#1f5fa8');
        text('MERCAT', x + 128, y + 150, 48, '#1f5fa8');
      },
      solar: (x, y) => {
        ctx.fillStyle = '#16263d';
        ctx.fillRect(x, y, cell, cell);
        ctx.strokeStyle = '#8ea3b8';
        ctx.lineWidth = 4;
        for (let k = 0; k <= 4; k += 1) {
          ctx.strokeRect(x + k * 64, y, 1, cell);
          ctx.strokeRect(x, y + k * 64, cell, 1);
        }
      },
      lattice: (x, y) => {
        ctx.fillStyle = '#e4e0d6';
        ctx.fillRect(x, y, cell, cell);
        ctx.fillStyle = '#8f8a80';
        for (let i = 0; i < 4; i += 1) for (let j = 0; j < 4; j += 1) ctx.fillRect(x + i * 64 + 10, y + j * 64 + 10, 44, 44);
      },
      stop: (x, y) => {
        ctx.fillStyle = '#a19d95';
        ctx.fillRect(x, y, cell, cell);
        ctx.save();
        ctx.translate(x + 128, y + 128);
        ctx.scale(1, 2.6);
        text('STOP', 0, 0, 88, '#ecebe6');
        ctx.restore();
      },
      mercat2: (x, y) => {
        ctx.fillStyle = '#f3f2ee';
        ctx.fillRect(x, y, cell, cell);
        text('APARCAMENT', x + 128, y + 56, 34, '#24313a');
        text('MERCAT 2', x + 128, y + 104, 44, '#24313a');
        ctx.fillStyle = '#1f5fa8';
        ctx.fillRect(x + 28, y + 146, 76, 84);
        text('P', x + 66, y + 190, 70, '#fff');
        text('ZONA', x + 176, y + 170, 34, '#1f5fa8');
        text('BLAVA', x + 176, y + 210, 34, '#1f5fa8');
      },
      // Cartell blanc gastat, sense l'anunci que hi havia
      mural: (x, y) => {
        ctx.fillStyle = '#dcdad2';
        ctx.fillRect(x, y, cell, cell);
        ctx.strokeStyle = '#8f9399';
        ctx.lineWidth = 5;
        ctx.strokeRect(x + 5, y + 5, cell - 10, cell - 10);
        ctx.lineWidth = 2;
        for (let k = 1; k < 4; k += 1) {
          ctx.beginPath();
          ctx.moveTo(x + k * 64, y + 6);
          ctx.lineTo(x + k * 64, y + cell - 6);
          ctx.stroke();
        }
      },
    };
    SIGN_CELLS.forEach((name, i) => draw[name]((i % 4) * cell, Math.floor(i / 4) * cell));
  }, false);
  return texture;
}

export interface ContainerRow {
  kind: string;
  from: number[];
  to: number[];
  face: number[];
  colors: string[];
}

export interface CarParkPlan {
  ground: number[][];
  rows: { from: number[]; to: number[]; bays: number; nose: number[]; vans?: number }[];
  arrows: { at: number[]; to: number[] }[];
  crosses: number[][];
  motorbikes: { from: number[]; to: number[]; count: number; nose: number[] };
  lamps: { at: number[]; arm: number[] }[];
  signs: { kind: string; at: number[]; face: number[] }[];
}

/** El que tenen en comú els aparcaments de superfície. Cada un hi afegeix els seus murs i acaba amb `flush`. */
export abstract class CarPark {
  readonly group = new THREE.Group();
  /** Bombetes dels fanals alts: StreetLamps en fa la llum de nit. */
  readonly bulbs: { bulb: THREE.Vector3; groundY: number }[] = [];
  readonly cars: FixedCar[] = [];

  protected readonly ground: Point[];
  private readonly shapes = new Map<Key, Shape>();

  constructor(
    name: string,
    plan: CarParkPlan,
    protected readonly loader: CalellaLoader
  ) {
    this.group.name = name;
    this.ground = plan.ground.map(toWorld);
    loader.setCollision(this.ground, false);
    // Cotxes i motos arriben a la cintura: el que hi ha darrere es veu i es fotografia per sobre
    loader.addOpenView(this.ground);
    this.addAsphalt();
    plan.rows.forEach((row) => this.addRow(row));
    this.addPaint(plan);
    this.addMotorbikes(plan.motorbikes);
    plan.lamps.forEach((lamp) => this.addLamp(toWorld(lamp.at), toWorld(lamp.arm)));
    plan.signs.forEach((sign) => this.addSign(sign.kind, toWorld(sign.at), toWorld(sign.face)));
  }

  protected shape(key: Key): Shape {
    let shape = this.shapes.get(key);
    if (!shape) this.shapes.set(key, (shape = new Shape()));
    return shape;
  }

  protected y([x, z]: Point, lift = 0): number {
    return this.loader.getGroundHeight(x, z) + lift;
  }

  // ---------- Terra ----------

  /** Graella de 2 m retallada al contorn, a l'alçada del relleu. */
  private addAsphalt(): void {
    const T = TUNING;
    const shape = this.shape('asphalt');
    const white = new THREE.Color(1, 1, 1);
    const contour = this.ground.map(([x, z]) => new THREE.Vector2(x, z));
    const triangles = THREE.ShapeUtils.triangulateShape(contour, []).map((t) => t.map((i) => this.ground[i]));
    const at = (p: Point): V3 => [p[0], this.y(p, T.asphaltM), p[1]];
    for (const triangle of triangles) {
      const xs = triangle.map((p) => p[0]);
      const zs = triangle.map((p) => p[1]);
      for (let x = Math.floor(Math.min(...xs) / T.gridM) * T.gridM; x < Math.max(...xs); x += T.gridM) {
        for (let z = Math.floor(Math.min(...zs) / T.gridM) * T.gridM; z < Math.max(...zs); z += T.gridM) {
          const cell: Point[] = [[x, z], [x, z + T.gridM], [x + T.gridM, z + T.gridM], [x + T.gridM, z]];
          const piece = clipToTriangle(cell, triangle);
          for (let k = 1; k + 1 < piece.length; k += 1) {
            for (const p of [piece[0], piece[k], piece[k + 1]]) {
              shape.position.push(...at(p));
              shape.uv.push(p[0], p[1]);
              shape.color.push(white.r, white.g, white.b);
            }
          }
        }
      }
    }
  }

  /** Línia pintada a terra, amb un tram cada 2 m perquè segueixi el pendent. */
  protected line(a: Point, b: Point, width: number, color: number): void {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.ceil(length / TUNING.stepM));
    const [nx, nz] = [(-(b[1] - a[1]) / length) * (width / 2), ((b[0] - a[0]) / length) * (width / 2)];
    const at = (t: number, side: number): V3 => {
      const p: Point = [a[0] + (b[0] - a[0]) * t + nx * side, a[1] + (b[1] - a[1]) * t + nz * side];
      return [p[0], this.y(p, TUNING.paintM), p[1]];
    };
    const zero: UV = [0, 0];
    for (let i = 0; i < steps; i += 1) {
      const [t, u] = [i / steps, (i + 1) / steps];
      this.shape('paint').quad([at(t, 1), at(u, 1), at(u, -1), at(t, -1)], [zero, zero, zero, zero], new THREE.Color(color));
    }
  }

  private addRow(row: CarParkPlan['rows'][number]): void {
    const T = TUNING.bay;
    const [from, to, nose] = [toWorld(row.from), toWorld(row.to), toWorld(row.nose)];
    const n = Math.hypot(...nose);
    const [fx, fz] = [nose[0] / n, nose[1] / n];
    const step: Point = [(to[0] - from[0]) / (row.bays - 1), (to[1] - from[1]) / (row.bays - 1)];
    const unit = Math.hypot(...step);
    const at = (i: number, s: number): Point => [from[0] + step[0] * i + fx * s, from[1] + step[1] * i + fz * s];
    for (let i = 0; i <= row.bays; i += 1) {
      this.line(at(i - 0.5, -T.length / 2), at(i - 0.5, T.length / 2), T.line, COLOR.blue);
      // Cada ratlla acaba en T, a la banda del passadís
      const end = at(i - 0.5, -T.length / 2);
      const tick: Point = [(step[0] / unit) * 0.35, (step[1] / unit) * 0.35];
      this.line([end[0] - tick[0], end[1] - tick[1]], [end[0] + tick[0], end[1] + tick[1]], T.line, COLOR.blue);
    }
    for (let i = 0; i < row.bays; i += 1) {
      const [x, z] = at(i, 0);
      if (placeRandom(x, z, 11) > TUNING.occupied) continue;
      // Ningú no aparca ben bé al mig ni ben bé recte, i un de cada quatre hi entra de cul
      const p = at(i + (placeRandom(x, z, 12) - 0.5) * 0.12, (placeRandom(x, z, 13) - 0.5) * 0.4);
      const turn = (placeRandom(x, z, 14) - 0.5) * 0.09 + (placeRandom(x, z, 15) < 0.25 ? Math.PI : 0);
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      const [dirX, dirZ] = [fx * c - fz * s, fx * s + fz * c];
      this.cars.push({ x: p[0], z: p[1], dirX, dirZ, type: i < (row.vans ?? 0) ? 'furgoneta' : undefined });
      this.loader.setCollision(rectangle(p, [dirX, dirZ], 2.05, 0.9), true);
    }
  }

  private addPaint(plan: CarParkPlan): void {
    const paint = this.shape('paint');
    const zero: UV = [0, 0];
    for (const arrow of plan.arrows) {
      const [p, d] = [toWorld(arrow.at), toWorld(arrow.to)];
      const at = (s: number, n: number): Point => [p[0] + d[0] * s - d[1] * n, p[1] + d[1] * s + d[0] * n];
      this.line(at(-1.4, 0), at(0.4, 0), 0.2, COLOR.white);
      const v = (q: Point): V3 => [q[0], this.y(q, TUNING.paintM), q[1]];
      const [tip, left, right] = [v(at(1.5, 0)), v(at(0.35, -0.5)), v(at(0.35, 0.5))];
      paint.quad([tip, left, right, right], [zero, zero, zero, zero], new THREE.Color(COLOR.white));
    }
    for (const c of plan.crosses) {
      const [x, z] = toWorld(c);
      this.line([x - 1.2, z - 0.55], [x + 1.2, z + 0.55], 0.16, COLOR.white);
      this.line([x - 0.75, z + 1.05], [x + 0.75, z - 1.05], 0.16, COLOR.white);
    }
  }

  // ---------- Murs ----------

  /** Mur que segueix el pendent: caixa d'un tram a l'altre amb la textura mesurada en metres. */
  protected wall(key: Key, a: Point, b: Point, half: number, low: number, high: number, color = 0xffffff): void {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [ux, uz] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
    const steps = Math.max(1, Math.ceil(length / TUNING.stepM));
    const tint = new THREE.Color(color);
    const shape = this.shape(key);
    const at = (s: number, n: number): Point => [a[0] + ux * s - uz * n, a[1] + uz * s + ux * n];
    const lift = (s: number, h: number) => this.y(at(s, 0), h);
    for (let i = 0; i < steps; i += 1) {
      const [s, e] = [(length * i) / steps, (length * (i + 1)) / steps];
      const v = (q: number, n: number, h: number): V3 => {
        const [x, z] = at(q, n);
        return [x, lift(q, h), z];
      };
      shape.quad([v(s, half, low), v(e, half, low), v(e, half, high), v(s, half, high)], [[s, low], [e, low], [e, high], [s, high]], tint);
      shape.quad([v(e, -half, low), v(s, -half, low), v(s, -half, high), v(e, -half, high)], [[e, low], [s, low], [s, high], [e, high]], tint);
      shape.quad([v(s, half, high), v(e, half, high), v(e, -half, high), v(s, -half, high)], [[s, 0], [e, 0], [e, half * 2], [s, half * 2]], tint);
      if (i === 0) shape.quad([v(s, -half, low), v(s, half, low), v(s, half, high), v(s, -half, high)], [[0, low], [half * 2, low], [half * 2, high], [0, high]], tint);
      if (i === steps - 1) shape.quad([v(e, half, low), v(e, -half, low), v(e, -half, high), v(e, half, high)], [[0, low], [half * 2, low], [half * 2, high], [0, high]], tint);
    }
  }

  /** Barra recta de secció rectangular entre dos punts. */
  protected wall3(key: Key, a: V3, b: V3, width: number, height: number, color: number): void {
    const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
    const length = p.distanceTo(q);
    const m = new THREE.Matrix4().lookAt(p, q, new THREE.Vector3(0, 1, 0)).setPosition(p.add(q).multiplyScalar(0.5));
    this.shape(key).add(new THREE.BoxGeometry(width, height, length), m, new THREE.Color(color));
  }

  // ---------- Motos, fanals i senyals ----------

  private addMotorbikes(row: CarParkPlan['motorbikes']): void {
    const { count } = row;
    const [from, to, nose] = [toWorld(row.from), toWorld(row.to), toWorld(row.nose)];
    const paints = [0xe8e8e4, 0x26282b, 0x9a9ea3, 0x8f1f24, 0x2b57a5, 0x35383c];
    for (let i = 0; i < count; i += 1) {
      const p: Point = [from[0] + ((to[0] - from[0]) * i) / (count - 1), from[1] + ((to[1] - from[1]) * i) / (count - 1)];
      const r = (salt: number) => placeRandom(i, salt, 5);
      const yaw = Math.atan2(-nose[1], nose[0]) + (r(1) - 0.5) * 0.3;
      // Recolzada al cavallet: una mica tombada
      const place = new THREE.Matrix4()
        .makeRotationFromEuler(new THREE.Euler(0.13, yaw, 0, 'YXZ'))
        .setPosition(p[0], this.y(p, TUNING.asphaltM), p[1]);
      this.addScooter(place, new THREE.Color(paints[Math.floor(r(2) * paints.length)]), r(3) > 0.45);
    }
    const angle: Point = [to[0] - from[0], to[1] - from[1]];
    const length = Math.hypot(...angle);
    this.loader.addSolidFootprint(
      rectangle([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], [angle[0] / length, angle[1] / length], length / 2 + 0.4, 0.85)
    );
  }

  /** Escúter genèric, sense marca: x endavant, origen a terra. */
  private addScooter(place: THREE.Matrix4, paint: THREE.Color, hasCase: boolean): void {
    const dark = new THREE.Color(COLOR.dark);
    const steel = new THREE.Color(COLOR.steel);
    const part = (key: Key, g: THREE.BufferGeometry, x: number, y: number, z: number, color: THREE.Color, tilt = 0) =>
      this.shape(key).add(g, place.clone().multiply(new THREE.Matrix4().makeRotationZ(tilt).setPosition(x, y, z)), color);
    const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
    const wheel = new THREE.CylinderGeometry(0.25, 0.25, 0.12, 12).rotateX(Math.PI / 2);
    const rim = new THREE.CylinderGeometry(0.15, 0.15, 0.13, 8).rotateX(Math.PI / 2);
    for (const x of [0.66, -0.62]) {
      part('plain', wheel, x, 0.25, 0, new THREE.Color(COLOR.tyre));
      part('metal', rim, x, 0.25, 0, steel);
    }
    part('metal', box(0.3, 0.07, 0.17), 0.68, 0.53, 0, paint, -0.2);
    part('metal', box(0.13, 0.66, 0.36), 0.47, 0.68, 0, paint, 0.32);
    part('metal', box(0.52, 0.12, 0.3), 0.12, 0.33, 0, dark);
    part('metal', box(0.76, 0.36, 0.3), -0.44, 0.55, 0, paint, -0.08);
    part('plain', box(0.78, 0.13, 0.29), -0.38, 0.79, 0, dark, -0.05);
    part('metal', box(0.17, 0.17, 0.24), 0.4, 1.03, 0, paint, 0.32);
    part('metal', box(0.04, 0.04, 0.66), 0.33, 1.08, 0, dark);
    for (const z of [0.3, -0.3]) part('metal', box(0.03, 0.09, 0.14), 0.36, 1.24, z, dark);
    part('metal', box(0.5, 0.1, 0.1), -0.58, 0.32, -0.19, steel, 0.1);
    if (hasCase) part('plain', box(0.36, 0.28, 0.4), -0.86, 1.02, 0, dark);
  }

  /** Fila de contenidors: `bin`, de càrrega lateral; la resta, iglús de recollida selectiva. */
  protected addContainers(row: ContainerRow): void {
    const [from, to, face] = [toWorld(row.from), toWorld(row.to), toWorld(row.face)];
    const yaw = Math.atan2(face[0], face[1]);
    const dark = new THREE.Color(COLOR.dark);
    row.colors.forEach((value, i) => {
      const t = i / (row.colors.length - 1);
      const p: Point = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
      const place = new THREE.Matrix4().makeRotationY(yaw).setPosition(p[0], this.y(p, 0.1), p[1]);
      const part = (g: THREE.BufferGeometry, x: number, y: number, z: number, color: THREE.Color, tilt = 0) =>
        this.shape('plain').add(g, place.clone().multiply(new THREE.Matrix4().makeRotationX(tilt).setPosition(x, y, z)), color);
      const color = new THREE.Color(value);
      if (row.kind === 'bin') {
        // Contenidor de càrrega lateral: cos fosc, més estret de baix, i tapa corba
        const body = new THREE.CylinderGeometry(1.24, 1.06, 1.05, 4, 1).rotateY(Math.PI / 4).scale(1.08, 1, 0.68);
        part(body, 0, 0.7, 0, new THREE.Color(0x4c5557));
        part(new THREE.CylinderGeometry(0.62, 0.62, 1.9, 10, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).scale(1, 0.55, 0.98), 0, 1.22, 0, color);
        for (const x of [-0.7, 0.7]) part(new THREE.BoxGeometry(0.12, 0.2, 1), x, 0.1, 0, dark);
      } else {
        // Iglú de recollida selectiva: vuit cares, la tapa més estreta i les boques
        part(new THREE.CylinderGeometry(0.86, 0.94, 1.15, 8), 0, 0.62, 0, color);
        part(new THREE.CylinderGeometry(0.42, 0.86, 0.5, 8), 0, 1.44, 0, color.clone().multiplyScalar(1.1));
        part(new THREE.BoxGeometry(0.42, 0.2, 0.08), 0, 1.4, 0.64, dark, -0.7);
      }
    });
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const footprint = rectangle([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], [(to[0] - from[0]) / length, (to[1] - from[1]) / length], length / 2 + 0.95, 0.8);
    this.loader.setCollision(footprint, true);
  }

  private addLamp(p: Point, arm: Point): void {
    const T = TUNING;
    const ground = this.y(p);
    const steel = new THREE.Color(COLOR.steel);
    const n = Math.hypot(...arm);
    const dir: Point = [arm[0] / n, arm[1] / n];
    const pole = new THREE.CylinderGeometry(0.055, 0.1, T.lampH, 8);
    this.shape('metal').add(pole, new THREE.Matrix4().makeTranslation(p[0], ground + T.lampH / 2, p[1]), steel);
    this.shape('metal').add(new THREE.CylinderGeometry(0.17, 0.17, 0.3, 8), new THREE.Matrix4().makeTranslation(p[0], ground + 0.2, p[1]), steel);
    const top = ground + T.lampH;
    for (const side of [1, -1]) {
      const tip: V3 = [p[0] + dir[0] * T.lampArm * side, top + 0.12, p[1] + dir[1] * T.lampArm * side];
      this.wall3('metal', [p[0], top - 0.05, p[1]], tip, 0.05, 0.05, COLOR.steel);
      const yaw = new THREE.Matrix4().makeRotationY(Math.atan2(-dir[1], dir[0]));
      this.shape('metal').add(new THREE.BoxGeometry(0.62, 0.1, 0.24), yaw.clone().setPosition(tip[0], tip[1] + 0.05, tip[2]), new THREE.Color(COLOR.dark));
      this.shape('glass').add(new THREE.BoxGeometry(0.44, 0.03, 0.18), yaw.clone().setPosition(tip[0], tip[1] - 0.01, tip[2]), new THREE.Color(1, 1, 1));
      this.bulbs.push({ bulb: new THREE.Vector3(tip[0], tip[1] - 0.05, tip[2]), groundY: ground });
    }
    this.loader.addSolidFootprint(rectangle(p, dir, 0.25, 0.25));
  }

  protected signQuad(cell: SignCell, corners: [V3, V3, V3, V3]): void {
    const i = SIGN_CELLS.indexOf(cell);
    const [u, v] = [(i % 4) / 4, 1 - (Math.floor(i / 4) + 1) / 3];
    const e = 0.004;
    const uv = (a: number, b: number): UV => [u + e + a * (0.25 - 2 * e), v + e + b * (1 / 3 - 2 * e)];
    this.shape('signs').quad(corners, [uv(0, 0), uv(1, 0), uv(1, 1), uv(0, 1)], new THREE.Color(1, 1, 1));
  }

  private addSign(kind: string, p: Point, face: Point): void {
    const n = Math.hypot(...face);
    const [fx, fz] = [face[0] / n, face[1] / n];
    const ground = this.y(p);
    const yaw = new THREE.Matrix4().makeRotationY(Math.atan2(fx, fz));
    const post = (h: number, r: number) =>
      this.shape('metal').add(new THREE.CylinderGeometry(r, r, h, 6), new THREE.Matrix4().makeTranslation(p[0], ground + h / 2, p[1]), new THREE.Color(COLOR.steel));
    /** Placa quadrada que mira cap a `face`; per darrere és de metall. */
    const plate = (cell: SignCell, y: number, size: number, off: number) => {
      const at = (s: number, h: number): V3 => [p[0] + fz * s + fx * off, ground + y + h, p[1] - fx * s + fz * off];
      const k = size / 2;
      this.signQuad(cell, [at(-k, -k), at(k, -k), at(k, k), at(-k, k)]);
      const back = yaw.clone().setPosition(p[0] + fx * (off - 0.02), ground + y, p[1] + fz * (off - 0.02));
      this.shape('metal').add(new THREE.BoxGeometry(size, size, 0.02), back, new THREE.Color(COLOR.steel));
    };
    if (kind === 'meter') {
      this.shape('metal').add(new THREE.BoxGeometry(0.42, 1.6, 0.32), yaw.clone().setPosition(p[0], ground + 0.8, p[1]), new THREE.Color(0x3c464c));
      plate('meter', 1.32, 0.38, 0.19);
    } else if (kind === 'solar') {
      // Fanal petit de plaques: el seu llum no compta com a fanal del carrer
      post(4.6, 0.05);
      const tilt = yaw.clone().multiply(new THREE.Matrix4().makeRotationX(-0.95)).setPosition(p[0], ground + 4.75, p[1]);
      this.shape('metal').add(new THREE.BoxGeometry(0.95, 0.62, 0.04), tilt, new THREE.Color(0x16263d));
      this.shape('metal').add(new THREE.BoxGeometry(0.2, 0.06, 0.7), yaw.clone().setPosition(p[0] + fx * 0.35, ground + 4.3, p[1] + fz * 0.35), new THREE.Color(COLOR.dark));
    } else if (kind === 'mercat2') {
      post(3.7, 0.045);
      plate('mercat2', 3, 1.5, 0.06);
    } else {
      post(2.7, 0.03);
      plate(kind as SignCell, 2.35, 0.6, 0.05);
    }
    this.loader.addSolidFootprint(rectangle(p, [fx, fz], 0.25, 0.25));
  }

  protected flush(): void {
    for (const [key, shape] of this.shapes) {
      const mesh = new THREE.Mesh(shape.geometry(), material(key));
      mesh.name = mesh.material.name;
      mesh.castShadow = !['asphalt', 'paint', 'signs', 'glass'].includes(key);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    this.shapes.clear();
  }
}

const standard = (name: string, options: THREE.MeshStandardMaterialParameters) =>
  new THREE.MeshStandardMaterial({ name: `Calella_Aparcament_${name}`, vertexColors: true, roughness: 0.92, ...options });

const MATERIALS: Record<Key, () => THREE.MeshStandardMaterial> = {
  // El nom acabat en Asfalt fa que les passes hi sonin com al carrer
  asphalt: () => standard('Asfalt', { map: wornAsphalt() }),
  paint: () => standard('Pintura', { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  plain: () => standard('Paret', {}),
  metal: () => standard('Metall', { roughness: 0.5, metalness: 0.25 }),
  blocks: () => standard('Blocs', { map: masonry(2, 10, 0.4, ['#cdb592', '#c3a985', '#d6c09f', '#bba07b', '#c9b08c'], '#a08a6c', 0.18) }),
  brick: () => standard('Mao', { map: masonry(1.8, 24, 0.3, ['#a5674c', '#94573f', '#b67a5d', '#c7a289', '#8a4f3a', '#b8866b'], '#b9a690') }),
  pink: () => standard('Rosa', { map: masonry(2.4, 12, 0.4, ['#dba89f', '#d6a199', '#dfaea6', '#d8a59c'], '#c4928a', 0.1) }),
  worn: () => standard('Arrebossat', { map: wornRender() }),
  hedge: () => standard('Verd', { flatShading: true }),
  signs: () => standard('Senyals', { map: signAtlas(), roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  glass: () => {
    const glass = standard('Llum', { color: 0xfff0d2, emissive: 0xffd9a0, roughness: 0.4 });
    registerNightEmissive(glass, { day: 0, dusk: 1.8, night: 2.8 });
    return glass;
  },
};
const made = new Map<Key, THREE.MeshStandardMaterial>();

/** Tots els aparcaments comparteixen materials i textures. */
function material(key: Key): THREE.MeshStandardMaterial {
  let found = made.get(key);
  if (!found) made.set(key, (found = MATERIALS[key]()));
  return found;
}

/** Rectangle centrat a `p`: `along` metres per banda en la direcció `dir` i `across` de costat. */
export function rectangle(p: Point, dir: Point, along: number, across: number): Point[] {
  return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([s, n]) => [
    p[0] + dir[0] * along * s - dir[1] * across * n,
    p[1] + dir[1] * along * s + dir[0] * across * n,
  ]);
}

/** Retalla un polígon convex a l'interior d'un triangle (Sutherland-Hodgman). */
function clipToTriangle(polygon: Point[], triangle: Point[]): Point[] {
  const cross = (a: Point, b: Point, p: Point) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  const sign = cross(triangle[0], triangle[1], triangle[2]) > 0 ? 1 : -1;
  let out = polygon;
  for (let i = 0; i < 3; i += 1) {
    const [a, b] = [triangle[i], triangle[(i + 1) % 3]];
    const input = out;
    out = [];
    input.forEach((p, k) => {
      const q = input[(k + 1) % input.length];
      const [dp, dq] = [cross(a, b, p) * sign, cross(a, b, q) * sign];
      if (dp >= 0) out.push(p);
      if (dp * dq < 0) {
        const t = dp / (dp - dq);
        out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    });
    if (out.length < 3) return [];
  }
  return out;
}
