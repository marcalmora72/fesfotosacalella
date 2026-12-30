import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';
import data from '../data/market_car_park.json';
import { registerNightEmissive } from '../style/LowPolyStyle';
import { isInside, toWorld, type Point } from './MarketCarParkPlan';
import type { FixedCar } from './ParkedCars';

/**
 * Aparcament del costat del Mercat Municipal, com és de debò: files de zona blava, sortida a Sant Jaume,
 * jardinera de blocs, murs de llevant, motos i fanals alts de dos braços.
 *
 * La planta és a src/data/market_car_park.json (fonts i precisió, a la nota del fitxer). El que hi posava
 * el generador del nivell es treu a MarketCarParkPlan.ts; la rampa del pas soterrat és a underpasses.json.
 * PROVISIONAL: alçades dels murs, quines places hi ha buides i el darrere del cos baix rosa.
 *
 * Rendiment: una malla per material; els cotxes van amb els altres aparcats (ParkedCars).
 */

const TUNING = {
  /** L'asfalt i la pintura, per damunt del relleu (m), com els carrers del nivell. */
  asphaltM: 0.1,
  paintM: 0.118,
  gridM: 2,
  bay: { length: 4.7, line: 0.1 },
  /** Part de les places ocupades. */
  occupied: 0.86,
  planter: { wall: 0.55, thick: 0.28, hedge: 1.0 },
  lampH: 8.6,
  lampArm: 0.95,
  sinkM: 0.5,
  stepM: 2,
};

const COLOR = {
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

type Key = 'asphalt' | 'paint' | 'plain' | 'metal' | 'blocks' | 'brick' | 'pink' | 'hedge' | 'signs' | 'glass';
type V3 = [number, number, number];
type UV = [number, number];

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
function placeRandom(x: number, z: number, salt: number): number {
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
function masonry(widthM: number, rows: number, pieceM: number, tones: string[], joint: string, relief = 0): THREE.CanvasTexture {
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

const SIGN_CELLS = ['meter', 'motos', 'adaptat', 'prohibit', 'mercat', 'solar', 'lattice', 'stop'] as const;
type SignCell = (typeof SIGN_CELLS)[number];

/** Tots els senyals en una sola textura de 4 × 2 caselles. */
function signAtlas(): THREE.CanvasTexture {
  const cell = 256;
  const texture = canvasTexture(cell * 4, cell * 2, (ctx) => {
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
    };
    SIGN_CELLS.forEach((name, i) => draw[name]((i % 4) * cell, Math.floor(i / 4) * cell));
  }, false);
  return texture;
}

export class MarketCarPark {
  readonly group = new THREE.Group();
  /** Bombetes dels fanals alts: StreetLamps en fa la llum de nit. */
  readonly bulbs: { bulb: THREE.Vector3; groundY: number }[] = [];
  readonly cars: FixedCar[] = [];

  private readonly shapes = new Map<Key, Shape>();
  private readonly ground = data.ground.map(toWorld);

  constructor(
    scene: THREE.Scene,
    private readonly loader: CalellaLoader
  ) {
    this.group.name = 'Calella_Aparcament_Mercat';
    loader.setCollision(this.ground, false);
    // Cotxes, motos i jardinera arriben a la cintura: el mercat es veu i es fotografia per sobre
    loader.addOpenView(this.ground);
    loader.addOpenView(data.planter.map(toWorld));
    this.addAsphalt();
    data.rows.forEach((row) => this.addRow(row));
    this.addPaint();
    this.addPlanter();
    data.walls.forEach((wall) => this.addWall(wall));
    this.addPinkShed();
    this.addMotorbikes();
    data.lamps.forEach((lamp) => this.addLamp(toWorld(lamp.at), toWorld(lamp.arm)));
    data.signs.forEach((sign) => this.addSign(sign.kind, toWorld(sign.at), toWorld(sign.face)));
    this.flush();
    scene.add(this.group);
  }

  private shape(key: Key): Shape {
    let shape = this.shapes.get(key);
    if (!shape) this.shapes.set(key, (shape = new Shape()));
    return shape;
  }

  private y([x, z]: Point, lift = 0): number {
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
  private line(a: Point, b: Point, width: number, color: number): void {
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

  private addRow(row: (typeof data.rows)[number]): void {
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
      this.cars.push({ x: p[0], z: p[1], dirX, dirZ, type: 'vans' in row && i < (row.vans ?? 0) ? 'furgoneta' : undefined });
      this.loader.setCollision(rectangle(p, [dirX, dirZ], 2.05, 0.9), true);
    }
  }

  private addPaint(): void {
    const paint = this.shape('paint');
    const zero: UV = [0, 0];
    for (const arrow of data.arrows) {
      const [p, d] = [toWorld(arrow.at), toWorld(arrow.to)];
      const at = (s: number, n: number): Point => [p[0] + d[0] * s - d[1] * n, p[1] + d[1] * s + d[0] * n];
      this.line(at(-1.4, 0), at(0.4, 0), 0.2, COLOR.white);
      const v = (q: Point): V3 => [q[0], this.y(q, TUNING.paintM), q[1]];
      const [tip, left, right] = [v(at(1.5, 0)), v(at(0.35, -0.5)), v(at(0.35, 0.5))];
      paint.quad([tip, left, right, right], [zero, zero, zero, zero], new THREE.Color(COLOR.white));
    }
    for (const c of data.crosses) {
      const [x, z] = toWorld(c);
      this.line([x - 1.2, z - 0.55], [x + 1.2, z + 0.55], 0.16, COLOR.white);
      this.line([x - 0.75, z + 1.05], [x + 0.75, z - 1.05], 0.16, COLOR.white);
    }
    // Cantoneres grogues de les parades del mercat setmanal
    for (const m of data.market) {
      const [x, z] = toWorld(m);
      this.line([x - 0.45, z - 0.26], [x + 0.45, z + 0.26], 0.1, COLOR.yellow);
      this.line([x, z], [x - 0.16, z + 0.28], 0.1, COLOR.yellow);
    }
    const [a, b] = data.stop.line.map(toWorld);
    this.line(a, b, 0.4, COLOR.white);
    this.line(toWorld([192.6, 296.6]), toWorld([196.9, 287.2]), 0.1, COLOR.white);
    // «STOP» pintat, llegit des de dins
    const [p, d] = [toWorld(data.stop.text), toWorld(data.stop.dir)];
    const corner = (s: number, n: number): V3 => {
      const q: Point = [p[0] + d[0] * s - d[1] * n, p[1] + d[1] * s + d[0] * n];
      return [q[0], this.y(q, TUNING.paintM), q[1]];
    };
    this.signQuad('stop', [corner(-0.95, -1), corner(-0.95, 1), corner(0.95, 1), corner(0.95, -1)]);
  }

  // ---------- Murs i jardinera ----------

  /** Mur que segueix el pendent: caixa d'un tram a l'altre amb la textura mesurada en metres. */
  private wall(key: Key, a: Point, b: Point, half: number, low: number, high: number, color = 0xffffff): void {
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

  private addPlanter(): void {
    const T = TUNING.planter;
    const polygon = data.planter.map(toWorld);
    polygon.forEach((p, i) => this.wall('blocks', p, polygon[(i + 1) % polygon.length], T.thick / 2, -TUNING.sinkM, T.wall));
    const flat = new THREE.Color(COLOR.soil);
    for (const t of THREE.ShapeUtils.triangulateShape(polygon.map(([x, z]) => new THREE.Vector2(x, z)), [])) {
      const v = t.map((i): V3 => [polygon[i][0], this.y(polygon[i], T.wall - 0.08), polygon[i][1]]);
      const up = (v[1][2] - v[0][2]) * (v[2][0] - v[0][0]) - (v[1][0] - v[0][0]) * (v[2][2] - v[0][2]) > 0;
      const [a, b, c] = up ? v : [v[0], v[2], v[1]];
      this.shape('plain').quad([a, b, c, c], [[0, 0], [0, 0], [0, 0], [0, 0]], flat);
    }
    this.loader.addSolidFootprint(polygon);

    // Arbustos: boles irregulars i, per sobre, flors roses i vermelles
    const greens = [0x5c7d36, 0x6d8f3f, 0x4c6b2f, 0x83984a, 0x5f8544];
    const flowers = [0xd9607e, 0xc94a4a, 0xe58ba0];
    const ball = new THREE.IcosahedronGeometry(1, 1);
    const bud = new THREE.OctahedronGeometry(1);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const box = new THREE.Box2().setFromPoints(polygon.map(([x, z]) => new THREE.Vector2(x, z)));
    for (let x = box.min.x; x < box.max.x; x += 1.15) {
      for (let z = box.min.y; z < box.max.y; z += 1.05) {
        const r = (salt: number) => placeRandom(x, z, salt);
        const p: Point = [x + (r(1) - 0.5) * 0.7, z + (r(2) - 0.5) * 0.7];
        const fits = [[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]].every(([dx, dz]) => isInside(polygon, p[0] + dx, p[1] + dz));
        if (!fits) continue;
        const height = T.hedge * (0.75 + r(3) * 0.5);
        const wide = 0.72 + r(4) * 0.25;
        const base = this.y(p, T.wall);
        q.setFromEuler(new THREE.Euler(r(5) * 0.4, r(6) * 6.28, r(7) * 0.4));
        m.compose(new THREE.Vector3(p[0], base + height * 0.42, p[1]), q, new THREE.Vector3(wide, height * 0.62, wide));
        this.shape('hedge').add(ball, m, new THREE.Color(greens[Math.floor(r(8) * greens.length)]));
        for (let k = 0; k < 5; k += 1) {
          const angle = r(20 + k) * 6.28;
          const up = 0.25 + r(30 + k) * 0.7;
          const out = Math.sqrt(1 - up * up) * wide;
          m.makeScale(0.07, 0.06, 0.07).setPosition(p[0] + Math.cos(angle) * out, base + height * (0.42 + 0.62 * up), p[1] + Math.sin(angle) * out);
          this.shape('hedge').add(bud, m, new THREE.Color(flowers[k % flowers.length]));
        }
      }
    }
  }

  private addWall(wall: (typeof data.walls)[number]): void {
    const [a, b] = [toWorld(wall.from), toWorld(wall.to)];
    const half = 0.12;
    const key: Key = wall.style === 'brick' ? 'brick' : 'plain';
    const color = wall.style === 'grey' ? COLOR.grey : key === 'plain' ? COLOR.render : 0xffffff;
    this.wall(key, a, b, half, -TUNING.sinkM, wall.height, color);
    this.wall('plain', a, b, half + 0.05, wall.height, wall.height + 0.07, wall.style === 'brick' ? COLOR.terracotta : COLOR.coping);
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dir: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
    this.loader.addSolidFootprint(rectangle([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], dir, length / 2, 0.4));
    // La cara que mira a l'aparcament (els murs de llevant van de nord a sud)
    const inward: Point = [-dir[1], dir[0]];
    const face = (s: number, w: number, y0: number, y1: number): [V3, V3, V3, V3] => {
      const v = (q: number, h: number): V3 => {
        const p: Point = [a[0] + dir[0] * q + inward[0] * (half + 0.02), a[1] + dir[1] * q + inward[1] * (half + 0.02)];
        return [p[0], this.y([a[0] + dir[0] * s, a[1] + dir[1] * s], h), p[1]];
      };
      return [v(s - w / 2, y0), v(s + w / 2, y0), v(s + w / 2, y1), v(s - w / 2, y1)];
    };
    if (wall.style === 'render') this.signQuad('mercat', face(5.2, 2.2, 1.15, 2.1));
    if (wall.style === 'lattice') {
      for (let s = 1.2; s < length - 0.6; s += 1.9) this.signQuad('lattice', face(s, 1.2, 1.5, 2.45));
      // Torretes amb plantes dalt del mur
      const pot = new THREE.CylinderGeometry(0.16, 0.11, 0.25, 8);
      const leaf = new THREE.IcosahedronGeometry(0.24, 0);
      for (let s = 0.8; s < length; s += 1.45) {
        const p: Point = [a[0] + dir[0] * s, a[1] + dir[1] * s];
        const top = this.y(p, wall.height + 0.07);
        this.shape('plain').add(pot, new THREE.Matrix4().makeTranslation(p[0], top + 0.125, p[1]), new THREE.Color(COLOR.terracotta));
        this.shape('hedge').add(leaf, new THREE.Matrix4().makeTranslation(p[0], top + 0.4, p[1]), new THREE.Color(COLOR.vine));
      }
    }
  }

  /** Cos baix de maó pintat de rosa, amb finestres i heures pintades: la paret on aparquen els de ponent. */
  private addPinkShed(): void {
    const { height } = data.pinkShed;
    this.loader.removeFalseBuilding(data.pinkShed.replaced.map(toWorld));
    const c = data.pinkShed.corners.map(toWorld);
    const base = Math.min(...c.map((p) => this.y(p)));
    const top = base + height;
    const v = (p: Point, y: number): V3 => [p[0], y, p[1]];
    const white = new THREE.Color(1, 1, 1);
    c.forEach((a, i) => {
      const b = c[(i + 1) % c.length];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const low = base - 1;
      this.shape('pink').quad([v(b, low), v(a, low), v(a, top), v(b, top)], [[length, -1], [0, -1], [0, height], [length, height]], white);
      this.wall3('plain', v(a, top), v(b, top), 0.3, 0.12, COLOR.terracotta);
      // Façanes de l'aparcament: finestres de quadrícula blava i heura, tot pintat
      const windows = data.pinkShed.windows.find((w) => w.wall === i);
      if (!windows) return;
      const out: Point = [(a[1] - b[1]) / length, (b[0] - a[0]) / length];
      const at = (s: number, h: number, off: number): V3 => [
        a[0] + ((b[0] - a[0]) * s) / length - out[0] * off, base + h, a[1] + ((b[1] - a[1]) * s) / length - out[1] * off,
      ];
      const panel = (s: number, w: number, h: number, tall: number, color: number, off: number) =>
        this.shape('plain').quad(
          [at(s + w, h, off), at(s, h, off), at(s, h + tall, off), at(s + w, h + tall, off)],
          [[0, 0], [0, 0], [0, 0], [0, 0]],
          new THREE.Color(color)
        );
      const { w, h, sill } = windows;
      for (const s of windows.at) {
        panel(s, w, sill, h, COLOR.mural, 0.02);
        for (let k = 1; k < 6; k += 1) panel(s + (w * k) / 6, 0.03, sill, h, 0x9cc6e4, 0.03);
        for (let k = 1; k < 4; k += 1) panel(s, w, sill + (h * k) / 4, 0.03, 0x9cc6e4, 0.03);
        for (let k = 0; k < 24; k += 1) {
          const wave = s - 1 + Math.sin(k * 0.5) * 0.4 + placeRandom(k, s, 1) * 0.3;
          panel(Math.min(Math.max(wave, 0.2), length - 0.4), 0.24, 0.2 + k * 0.17, 0.15, k % 3 ? COLOR.vine : 0x78ad5e, 0.025);
        }
      }
    });
    this.shape('plain').quad([v(c[0], top), v(c[3], top), v(c[2], top), v(c[1], top)], [[0, 0], [0, 0], [0, 0], [0, 0]], new THREE.Color(COLOR.roof));
    this.loader.addSolidFootprint(c);
  }

  /** Barra recta de secció rectangular entre dos punts. */
  private wall3(key: Key, a: V3, b: V3, width: number, height: number, color: number): void {
    const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
    const length = p.distanceTo(q);
    const m = new THREE.Matrix4().lookAt(p, q, new THREE.Vector3(0, 1, 0)).setPosition(p.add(q).multiplyScalar(0.5));
    this.shape(key).add(new THREE.BoxGeometry(width, height, length), m, new THREE.Color(color));
  }

  // ---------- Motos, fanals i senyals ----------

  private addMotorbikes(): void {
    const { count } = data.motorbikes;
    const [from, to, nose] = [toWorld(data.motorbikes.from), toWorld(data.motorbikes.to), toWorld(data.motorbikes.nose)];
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

  private signQuad(cell: SignCell, corners: [V3, V3, V3, V3]): void {
    const i = SIGN_CELLS.indexOf(cell);
    const [u, v] = [(i % 4) / 4, 1 - (Math.floor(i / 4) + 1) / 2];
    const e = 0.004;
    const uv = (a: number, b: number): UV => [u + e + a * (0.25 - 2 * e), v + e + b * (0.5 - 2 * e)];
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
    } else {
      post(2.7, 0.03);
      plate(kind as SignCell, 2.35, 0.6, 0.05);
    }
    this.loader.addSolidFootprint(rectangle(p, [fx, fz], 0.25, 0.25));
  }

  private flush(): void {
    const standard = (name: string, options: THREE.MeshStandardMaterialParameters) =>
      new THREE.MeshStandardMaterial({ name: `Calella_Aparcament_${name}`, vertexColors: true, roughness: 0.92, ...options });
    const glass = standard('Llum', { color: 0xfff0d2, emissive: 0xffd9a0, roughness: 0.4 });
    registerNightEmissive(glass, { day: 0, dusk: 1.8, night: 2.8 });
    const materials: Record<Key, THREE.MeshStandardMaterial> = {
      // El nom acabat en Asfalt fa que les passes hi sonin com al carrer
      asphalt: standard('Asfalt', { map: wornAsphalt() }),
      paint: standard('Pintura', { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      plain: standard('Paret', {}),
      metal: standard('Metall', { roughness: 0.5, metalness: 0.25 }),
      blocks: standard('Blocs', { map: masonry(2, 10, 0.4, ['#cdb592', '#c3a985', '#d6c09f', '#bba07b', '#c9b08c'], '#a08a6c', 0.18) }),
      brick: standard('Mao', { map: masonry(1.8, 24, 0.3, ['#a5674c', '#94573f', '#b67a5d', '#c7a289', '#8a4f3a', '#b8866b'], '#b9a690') }),
      pink: standard('Rosa', { map: masonry(2.4, 12, 0.4, ['#dba89f', '#d6a199', '#dfaea6', '#d8a59c'], '#c4928a', 0.1) }),
      hedge: standard('Verd', { flatShading: true }),
      signs: standard('Senyals', { map: signAtlas(), roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      glass,
    };
    for (const [key, shape] of this.shapes) {
      const mesh = new THREE.Mesh(shape.geometry(), materials[key]);
      mesh.name = materials[key].name;
      mesh.castShadow = !['asphalt', 'paint', 'signs', 'glass'].includes(key);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    this.shapes.clear();
  }
}

/** Rectangle centrat a `p`: `along` metres per banda en la direcció `dir` i `across` de costat. */
function rectangle(p: Point, dir: Point, along: number, across: number): Point[] {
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
