/**
 * Tren de Rodalies que passa per la via de Calella: dues unitats de tres cotxes de la sèrie 447
 * (cotxe amb cabina, cotxe del mig, cotxe amb cabina) amb la decoració blanca i taronja.
 *
 * Mides reals de la sèrie: 75,99 m per unitat, 2,94 m d'amplada i uns 4,2 m d'alçada. Tot es
 * dibuixa per codi, sense cap fotografia: carrosseria amb una sola textura i aparells amb colors
 * de vèrtex, de manera que cada cotxe costa dues crides de dibuix.
 *
 * Eixos d'un cotxe: x cap al davant, y amunt des del cap del carril, z cap a la dreta.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { registerNightEmissive } from '../style/LowPolyStyle';

const BODY_M = 24.7;
export const CAR_PITCH_M = 25.33;
const HALF = BODY_M / 2;
/** Distància del centre del cotxe a cada bogi. */
export const BOGIE_M = 8.6;
/** De l'eix de la via a la vora de l'andana (com a blender/estacio.py). */
export const PLATFORM_EDGE_M = 1.68;
export const TRAIN_CARS = 6;
export const TRAIN_LENGTH_M = TRAIN_CARS * CAR_PITCH_M;

const COLORS = {
  white: '#eef0ef',
  orange: '#ee6a1f',
  glass: '#161b20',
  grey: '#8d9296',
  dark: '#2b2e31',
  roof: '#8f8e8a',
  black: '#17181a',
  steel: '#6d7175',
};

/** Perfil de la caixa: [alçada, mitja amplada]. Les primeres files duen textura; la resta és sostre. */
const SIDE: [number, number][] = [
  [0.96, 1.4], [1.14, 1.46], [1.5, 1.465], [1.78, 1.47], [2.2, 1.47], [2.7, 1.47], [3.1, 1.465], [3.24, 1.46], [3.46, 1.41],
];
const ROOF: [number, number][] = [[3.46, 1.41], [3.62, 1.28], [3.74, 0.98], [3.81, 0.5], [3.83, 0]];
const SIDE_Y0 = SIDE[0][0];
const SIDE_Y1 = SIDE[SIDE.length - 1][0];
/** Portes de viatgers (centre, m) i amplada: tres per costat. */
const DOORS = [-8.2, -0.4, 7.4];
const DOOR_W = 1.35;

const ATLAS = { w: 2048, h: 1280, row: 256, front: 512 };
type Row = 0 | 1 | 2;

/** Quant s'endarrereix el frontal a cada alçada: para-xocs dret, parabrisa inclinat. */
function rake(y: number): number {
  if (y < 1.78) return 0;
  if (y < 3.1) return ((y - 1.78) / 1.32) * 0.42;
  return 0.42 + (y - 3.1) * 0.75;
}
const BOW_M = 0.42;

function makeAtlas(): { map: THREE.CanvasTexture; emissive: THREE.CanvasTexture; roughness: THREE.CanvasTexture } {
  // Els reflexos i la llum de les finestres no tenen lletres: a mitja mida gasten la quarta part de memòria
  const layers = [1, 0.5, 0.5].map((scale) => {
    const canvas = document.createElement('canvas');
    canvas.width = ATLAS.w * scale;
    canvas.height = ATLAS.h * scale;
    canvas.getContext('2d')!.scale(scale, scale);
    return canvas;
  });
  const [map, glow, rough] = layers.map((c) => c.getContext('2d')!);
  map.fillStyle = COLORS.white;
  map.fillRect(0, 0, ATLAS.w, ATLAS.h);
  glow.fillStyle = '#000';
  glow.fillRect(0, 0, ATLAS.w, ATLAS.h);
  rough.fillStyle = 'rgb(0,120,0)';
  rough.fillRect(0, 0, ATLAS.w, ATLAS.h);

  /** Vidre: fosc, llis i encès de nit. */
  const glass = (x: number, y: number, w: number, h: number, light = '#ffe2b0', r = 5): void => {
    for (const [ctx, color] of [[map, COLORS.glass], [glow, light], [rough, 'rgb(0,28,0)']] as const) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      ctx.fill();
    }
    const shine = map.createLinearGradient(x, y, x + w * 0.4, y + h);
    shine.addColorStop(0, 'rgba(170,195,210,0.34)');
    shine.addColorStop(0.55, 'rgba(120,140,155,0.06)');
    shine.addColorStop(1, 'rgba(0,0,0,0)');
    map.fillStyle = shine;
    map.beginPath();
    map.roundRect(x, y, w, h, r);
    map.fill();
  };

  const PX = ATLAS.w / BODY_M;
  const PY = ATLAS.row / (SIDE_Y1 - SIDE_Y0);

  /** Costat d'un cotxe. `cab`: extrem on hi ha la cabina (1 dreta, -1 esquerra, 0 cap). */
  const drawSide = (row: Row, cab: -1 | 0 | 1): void => {
    const top = row * ATLAS.row;
    const X = (x: number): number => (x + HALF) * PX;
    const Y = (y: number): number => top + (SIDE_Y1 - y) * PY;
    const rect = (color: string, x0: number, x1: number, y0: number, y1: number): void => {
      map.fillStyle = color;
      map.fillRect(X(x0), Y(y1), (x1 - x0) * PX, (y1 - y0) * PY);
    };
    map.save();
    map.beginPath();
    map.rect(0, top, ATLAS.w, ATLAS.row);
    map.clip();
    rect(COLORS.white, -HALF, HALF, SIDE_Y0, SIDE_Y1);
    // Baixos grisos i filet taronja de dalt
    rect('#a9adaf', -HALF, HALF, SIDE_Y0, 1.16);
    rect(COLORS.orange, -HALF, HALF, 3.2, 3.33);
    // Franja fosca de finestres de punta a punta (fins a la porta de la cabina)
    const bandL = cab === -1 ? -HALF + 2.9 : -HALF + 0.55;
    const bandR = cab === 1 ? HALF - 2.9 : HALF - 0.55;
    rect('#24292e', bandL, bandR, 2.02, 3.04);

    const doors = cab === -1 ? DOORS.map((d) => -d) : DOORS;
    const edges = [bandL, ...[...doors].sort((a, b) => a - b).flatMap((d) => [d - DOOR_W / 2, d + DOOR_W / 2]), bandR];
    for (let i = 0; i < edges.length; i += 2) {
      const a = edges[i] + 0.16;
      const b = edges[i + 1] - 0.16;
      const n = Math.max(1, Math.round((b - a) / 1.55));
      const w = (b - a) / n;
      for (let k = 0; k < n; k++) {
        glass(X(a + k * w + 0.05), Y(2.97), (w - 0.1) * PX, 0.88 * PY);
        // Finestreta abatible de dalt
        map.fillStyle = 'rgba(150,160,168,0.35)';
        map.fillRect(X(a + k * w + 0.05), Y(2.7), (w - 0.1) * PX, 2);
      }
    }
    for (const d of doors) {
      const x0 = d - DOOR_W / 2;
      rect('#5a2c12', x0 - 0.05, x0 + DOOR_W + 0.05, 1.06, 3.14);
      for (const s of [0, 1]) {
        const lx = x0 + (s * DOOR_W) / 2 + 0.015;
        const lw = DOOR_W / 2 - 0.03;
        rect(COLORS.orange, lx, lx + lw, 1.1, 3.1);
        glass(X(lx + 0.1), Y(2.96), (lw - 0.2) * PX, 1.02 * PY, '#ffe2b0', 8);
      }
      // Esglaó i botó d'obertura
      rect('#d8c23a', x0, x0 + DOOR_W, 1.06, 1.1);
      rect('#d9dcdc', x0 + DOOR_W + 0.1, x0 + DOOR_W + 0.18, 1.86, 1.98);
    }
    // Juntes de la xapa
    map.fillStyle = 'rgba(60,66,70,0.16)';
    for (let x = -HALF + 2; x < HALF; x += 2.6) map.fillRect(X(x), Y(2.0), 1.5, 0.84 * PY);
    map.fillRect(0, Y(1.98), ATLAS.w, 2);

    const text = (str: string, x: number, y: number, m: number, color: string, weight = 700): void => {
      map.fillStyle = color;
      map.font = `${weight} ${m * PY}px "Helvetica Neue", Arial, sans-serif`;
      map.textAlign = 'center';
      map.textBaseline = 'middle';
      map.fillText(str, X(x), Y(y));
    };
    const badge = (x: number): void => {
      map.fillStyle = COLORS.orange;
      map.beginPath();
      map.arc(X(x), Y(1.6), 0.24 * PY, 0, Math.PI * 2);
      map.fill();
      text('R', x, 1.585, 0.36, '#fff', 800);
    };
    const mid = (doors[0] + doors[1]) / 2;
    badge(mid - 1.75);
    text('Rodalies de Catalunya', mid + 0.35, 1.6, 0.26, '#3a3f43');
    text('renfe', (doors[1] + doors[2]) / 2, 1.6, 0.3, '#7a2a5b', 800);

    if (cab !== 0) {
      const e = cab * HALF;
      // La testa taronja gira cap al costat, amb el tall inclinat
      map.fillStyle = COLORS.orange;
      map.beginPath();
      map.moveTo(X(e), Y(SIDE_Y1));
      map.lineTo(X(e - cab * 2.5), Y(SIDE_Y1));
      map.lineTo(X(e - cab * 1.55), Y(1.16));
      map.lineTo(X(e), Y(1.16));
      map.fill();
      rect('#3a3d40', Math.min(e, e - cab * 1.3), Math.max(e, e - cab * 1.3), SIDE_Y0, 1.16);
      // Finestra i porta del maquinista
      const wx = e - cab * 1.35;
      glass(X(wx - 0.36), Y(2.95), 0.72 * PX, 0.86 * PY, '#3a2f22');
      const px = e - cab * 2.45;
      map.strokeStyle = 'rgba(40,44,48,0.55)';
      map.lineWidth = 2;
      map.strokeRect(X(px - 0.32), Y(3.12), 0.64 * PX, 2.0 * PY);
      glass(X(px - 0.2), Y(2.92), 0.4 * PX, 0.8 * PY, '#3a2f22');
    }
    // Brutícia suau als baixos
    const dirt = map.createLinearGradient(0, Y(1.75), 0, Y(SIDE_Y0));
    dirt.addColorStop(0, 'rgba(70,58,44,0)');
    dirt.addColorStop(1, 'rgba(70,58,44,0.3)');
    map.fillStyle = dirt;
    map.fillRect(0, Y(1.75), ATLAS.w, 0.8 * PY);
    map.restore();
  };
  drawSide(0, 1);
  drawSide(1, -1);
  drawSide(2, 0);

  // Frontal: 512 × 512 px per a 2,94 m × 2,87 m
  const F = ATLAS.front;
  const oy = ATLAS.row * 3;
  map.save();
  map.translate(0, oy);
  map.fillStyle = COLORS.orange;
  map.fillRect(0, 0, F, F);
  const fy = (y: number): number => ((3.83 - y) / (3.83 - SIDE_Y0)) * F;
  const fx = (z: number): number => ((z + 1.47) / 2.94) * F;
  // Franja blanca de sota i para-xocs gris fosc
  map.fillStyle = COLORS.white;
  map.fillRect(0, fy(1.62), F, fy(1.3) - fy(1.62));
  map.fillStyle = '#3a3d40';
  map.fillRect(0, fy(1.3), F, F);
  map.restore();
  // Parabrisa trapezial
  const shield = (ctx: CanvasRenderingContext2D, color: string | CanvasGradient, grow: number): void => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(fx(-1.12 - grow), oy + fy(3.02 + grow));
    ctx.lineTo(fx(1.12 + grow), oy + fy(3.02 + grow));
    ctx.lineTo(fx(1.24 + grow), oy + fy(2.1 - grow));
    ctx.lineTo(fx(-1.24 - grow), oy + fy(2.1 - grow));
    ctx.closePath();
    ctx.fill();
  };
  shield(map, '#1b1d1f', 0.05);
  shield(map, COLORS.glass, 0);
  shield(rough, 'rgb(0,24,0)', 0);
  shield(glow, '#1d1813', 0);
  const sky = map.createLinearGradient(0, oy + fy(3.02), 0, oy + fy(2.1));
  sky.addColorStop(0, 'rgba(150,180,200,0.42)');
  sky.addColorStop(0.6, 'rgba(90,110,125,0.08)');
  sky.addColorStop(1, 'rgba(0,0,0,0)');
  shield(map, sky, 0);
  map.strokeStyle = '#0b0c0d';
  map.lineWidth = 5;
  for (const s of [-1, 1]) {
    map.beginPath();
    map.moveTo(fx(s * 0.55), oy + fy(2.06));
    map.lineTo(fx(s * 0.2), oy + fy(2.75));
    map.stroke();
  }
  // Rètol de destinació
  map.fillStyle = '#101214';
  map.fillRect(fx(-0.52), oy + fy(3.42), fx(0.52) - fx(-0.52), fy(3.18) - fy(3.42));
  for (const ctx of [map, glow]) {
    ctx.fillStyle = '#ffb43c';
    ctx.font = `700 ${F * 0.062}px "Helvetica Neue", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('R1', fx(0), oy + fy(3.29));
  }
  // R blanca grossa
  map.fillStyle = '#fff';
  map.font = `800 ${F * 0.17}px "Helvetica Neue", Arial, sans-serif`;
  map.textAlign = 'center';
  map.textBaseline = 'middle';
  map.fillText('R', fx(0), oy + fy(1.84));

  const [mapTex, emissiveTex, roughTex] = layers.map((c) => {
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 8;
    return t;
  });
  mapTex.colorSpace = THREE.SRGBColorSpace;
  emissiveTex.colorSpace = THREE.SRGBColorSpace;
  return { map: mapTex, emissive: emissiveTex, roughness: roughTex };
}

/** Malla de files × columnes amb UV. `flip` gira la cara cap a fora. */
function grid(rows: { p: [number, number, number]; uv: [number, number] }[][], flip: boolean): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const cols = rows[0].length;
  for (const row of rows) for (const v of row) (pos.push(...v.p), uv.push(...v.uv));
  for (let r = 0; r + 1 < rows.length; r++) {
    for (let c = 0; c + 1 < cols; c++) {
      const a = r * cols + c;
      const [b, d, e] = [a + 1, a + cols, a + cols + 1];
      if (flip) idx.push(a, d, b, b, d, e);
      else idx.push(a, b, d, b, e, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Front de la caixa a l'alçada `y`: on comença el costat, un cop acabat el morro corbat. */
const sideEnd = (cab: boolean, y: number): number => HALF - (cab ? rake(y) + BOW_M : 0);

function bodyGeometry(cab: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const V = (py: number): number => 1 - py / ATLAS.h;
  for (const s of [1, -1] as const) {
    const row: Row = cab ? (s === 1 ? 0 : 1) : 2;
    const rows = SIDE.map(([y, w]) => {
      const x1 = sideEnd(cab, y);
      const v = V((row + (SIDE_Y1 - y) / (SIDE_Y1 - SIDE_Y0)) * ATLAS.row * 0.996 + 0.5);
      return Array.from({ length: 5 }, (_, i) => {
        const x = THREE.MathUtils.lerp(-HALF, x1, i / 4);
        return { p: [x, y, s * w] as [number, number, number], uv: [0.5 + (s * x) / BODY_M, v] as [number, number] };
      });
    });
    parts.push(grid(rows, s === -1));
  }
  if (cab) {
    const N = 12;
    // Les mateixes alçades que el costat i el sostre, perquè les vores encaixin sense escletxes
    const levels = [...SIDE, ...ROOF.slice(1, -1)];
    const rows = levels.map(([y, w]) => {
      return Array.from({ length: N + 1 }, (_, i) => {
        const t = Math.sin(((i / N) * 2 - 1) * (Math.PI / 2));
        const x = HALF - rake(y) - BOW_M * (1 - Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(t), 3.2))));
        const z = t * w;
        // Vist de cara, la dreta del cotxe queda a l'esquerra de qui mira
        const u = ((-z + 1.47) / 2.94) * ATLAS.front;
        const v = ATLAS.row * 3 + ((3.83 - y) / (3.83 - SIDE_Y0)) * ATLAS.front;
        return { p: [x, y, z] as [number, number, number], uv: [u / ATLAS.w, V(v)] as [number, number] };
      });
    });
    // Última fila recta: tanca el morro corbat contra el començament del sostre
    const crown = rows[rows.length - 1].map(({ p, uv }) => ({ p: [sideEnd(true, 3.83), 3.83, p[2]] as [number, number, number], uv }));
    parts.push(grid([...rows, crown], true));
  }
  return mergeGeometries(parts.map((g) => g.toNonIndexed()))!;
}

/** Recull peces sense textura en una sola malla amb color de vèrtex. */
class Kit {
  private readonly parts: THREE.BufferGeometry[] = [];

  add(g: THREE.BufferGeometry, color: string): void {
    const geo = g.index ? g.toNonIndexed() : g;
    geo.deleteAttribute('uv');
    const c = new THREE.Color(color);
    const n = geo.getAttribute('position').count;
    geo.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
    this.parts.push(geo);
  }

  box(color: string, x: number, y: number, z: number, lx: number, ly: number, lz: number, rotZ = 0): void {
    const g = new THREE.BoxGeometry(lx, ly, lz);
    if (rotZ) g.rotateZ(rotZ);
    this.add(g.translate(x, y, z), color);
  }

  tube(color: string, a: [number, number, number], b: [number, number, number], r: number): void {
    const from = new THREE.Vector3(...a);
    const dir = new THREE.Vector3(...b).sub(from);
    const g = new THREE.CylinderGeometry(r, r, dir.length(), 6);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()));
    g.translate(from.x + dir.x / 2, from.y + dir.y / 2, from.z + dir.z / 2);
    this.add(g, color);
  }

  build(): THREE.BufferGeometry {
    return mergeGeometries(this.parts)!;
  }
}

function gearGeometry(cab: boolean): THREE.BufferGeometry {
  const kit = new Kit();
  // Sostre corbat, fins on comença el morro
  const profile = [...ROOF.map(([y, w]) => [y, w]), ...ROOF.slice(0, -1).reverse().map(([y, w]) => [y, -w])];
  const roof = grid(
    profile.map(([y, w]) => [-HALF, sideEnd(cab, y)].map((x) => ({ p: [x, y, w] as [number, number, number], uv: [0, 0] as [number, number] }))),
    false
  );
  kit.add(roof, COLORS.roof);

  // Testers plans i passadís entre cotxes
  const ends = cab ? [-1] : [-1, 1];
  for (const e of ends) {
    kit.box(COLORS.dark, e * (HALF - 0.02), 2.32, 0, 0.06, 2.72, 2.78);
    kit.box(COLORS.dark, e * (HALF - 0.02), 3.62, 0, 0.06, 0.26, 2.2);
    for (let i = 0; i < 3; i++) kit.box(i % 2 ? '#3b3f43' : COLORS.black, e * (HALF + 0.05 + i * 0.105), 2.25, 0, 0.1, 2.35, 1.3 - (i % 2) * 0.1);
    kit.box(COLORS.black, e * (HALF + 0.16), 0.92, 0, 0.36, 0.2, 0.24);
  }

  // Caixes amb reixetes damunt del sostre
  const boxes: [number, number][] = cab ? [[4.6, 6.4], [-3.9, 5.2]] : [[5.6, 5.6], [-5.6, 5.6]];
  for (const [x, len] of boxes) {
    kit.box('#878b8e', x, 3.94, 0, len, 0.36, 1.75);
    for (let i = 0; i < len / 0.45 - 1; i++) {
      for (const z of [-0.885, 0.885]) kit.box('#54585b', x - len / 2 + 0.4 + i * 0.45, 3.95, z, 0.3, 0.2, 0.02);
    }
  }
  if (cab) {
    // Pantògraf desplegat fins al fil (uns 5,3 m) i aïlladors
    const px = -9.1;
    for (const [dx, z] of [[-0.8, -0.55], [-0.8, 0.55], [0.8, -0.55], [0.8, 0.55]]) kit.box('#7a3b22', px + dx, 3.93, z, 0.12, 0.24, 0.12);
    for (const z of [-0.55, 0.55]) kit.tube(COLORS.steel, [px - 0.95, 4.06, z], [px + 0.95, 4.06, z], 0.035);
    for (const x of [-0.8, 0.8]) kit.tube(COLORS.steel, [px + x, 4.06, -0.55], [px + x, 4.06, 0.55], 0.03);
    kit.tube(COLORS.steel, [px - 0.8, 4.08, 0], [px + 0.75, 4.62, 0], 0.045);
    for (const z of [-0.45, 0.45]) kit.tube(COLORS.steel, [px + 0.75, 4.62, z * 0.4], [px - 0.35, 5.22, z], 0.028);
    for (const x of [-0.5, -0.2]) kit.tube(COLORS.black, [px + x, 5.24, -0.8], [px + x, 5.24, 0.8], 0.03);
  }

  // Sota la caixa: aparells i bogis
  kit.box(COLORS.dark, cab ? -0.3 : 0, 0.93, 0, BODY_M - (cab ? 1.6 : 0.4), 0.1, 2.5);
  for (const [x, len, z] of [[-3.6, 3.2, 0], [0.6, 2.4, 0.35], [3.9, 2.8, -0.25]]) {
    kit.box('#3d4145', x, 0.62, z, len, 0.52, 1.9);
    kit.box('#55595c', x, 0.66, z + (z >= 0 ? 0.96 : -0.96), len * 0.8, 0.3, 0.03);
  }
  for (const b of [-BOGIE_M, BOGIE_M]) {
    for (const z of [-0.98, 0.98]) {
      kit.box('#34383b', b, 0.56, z, 3.3, 0.2, 0.16);
      kit.box('#34383b', b, 0.42, z, 1.2, 0.2, 0.2);
      for (const a of [-1.25, 1.25]) kit.box('#4a4e51', b + a, 0.45, z, 0.36, 0.3, 0.22);
      for (const a of [-0.25, 0.25]) kit.tube('#b4632b', [b + a, 0.62, z], [b + a, 0.9, z], 0.09);
    }
    kit.box('#34383b', b, 0.6, 0, 0.6, 0.24, 1.9);
    for (const a of [-1.25, 1.25]) {
      kit.tube(COLORS.steel, [b + a, 0.445, -0.8], [b + a, 0.445, 0.8], 0.08);
      for (const z of [-0.76, 0.76]) {
        kit.add(new THREE.CylinderGeometry(0.445, 0.445, 0.13, 16).rotateX(Math.PI / 2).translate(b + a, 0.445, z), '#5d5852');
        kit.add(new THREE.CylinderGeometry(0.3, 0.3, 0.15, 12).rotateX(Math.PI / 2).translate(b + a, 0.445, z), '#3b3835');
      }
    }
  }
  if (cab) {
    // Faldó, llevapedres i enganxall
    kit.box('#3a3d40', HALF - 0.42, 0.72, 0, 0.6, 0.5, 2.2);
    kit.box('#2a2c2e', HALF - 0.3, 0.38, 0, 0.12, 0.26, 2.2, 0.3);
    kit.box(COLORS.black, HALF + 0.02, 1.02, 0, 0.44, 0.24, 0.3);
    kit.box('#4c5053', HALF + 0.24, 1.02, 0, 0.12, 0.34, 0.42);
    for (const z of [-0.72, 0.72]) kit.box('#202224', HALF - 0.03, 1.2, z, 0.07, 0.2, 0.42);
  }
  return kit.build();
}

/** Fars o pilots d'una testa: dos als baixos i, si són blancs, dos més damunt del parabrisa. */
function lampGeometry(top: boolean): THREE.BufferGeometry {
  const lamp = (x: number, y: number, z: number, r: number): THREE.BufferGeometry =>
    new THREE.CylinderGeometry(r, r, 0.05, 12).rotateZ(Math.PI / 2).translate(x, y, z);
  const list = [-0.8, 0.8].map((z) => lamp(HALF + 0.02, 1.2, z, 0.08));
  if (top) for (const z of [-0.13, 0.13]) list.push(lamp(HALF - rake(3.52) + 0.02, 3.52, z, 0.085));
  return mergeGeometries(list)!;
}

export class RodaliesTrain {
  readonly group = new THREE.Group();
  /** Cotxes en ordre, del cap que va al davant cap enrere. */
  readonly cars: THREE.Group[] = [];

  constructor() {
    this.group.name = 'Rodalies_R1_Train';
    const atlas = makeAtlas();
    const paint = new THREE.MeshStandardMaterial({
      map: atlas.map, roughnessMap: atlas.roughness, roughness: 1, metalness: 0.05,
      emissiveMap: atlas.emissive, emissive: 0xffffff, emissiveIntensity: 0,
    });
    paint.name = 'Rodalies_Carrosseria';
    registerNightEmissive(paint, { day: 0.05, dusk: 0.9, night: 1.5 });
    const gear = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.15 });
    gear.name = 'Rodalies_Aparells';
    const white = new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xfff0cc, emissiveIntensity: 1.6 });
    registerNightEmissive(white, { day: 1.6, dusk: 4, night: 6 });
    const red = new THREE.MeshStandardMaterial({ color: 0xc01810, emissive: 0xff2010, emissiveIntensity: 1 });
    registerNightEmissive(red, { day: 1, dusk: 3, night: 4 });

    const bodies = { cab: bodyGeometry(true), mid: bodyGeometry(false) };
    const gears = { cab: gearGeometry(true), mid: gearGeometry(false) };
    const headlights = lampGeometry(true);
    const taillights = lampGeometry(false);

    for (let i = 0; i < TRAIN_CARS; i++) {
      const place = i % 3;
      const kind = place === 1 ? 'mid' : 'cab';
      const car = new THREE.Group();
      car.rotation.order = 'YZX';
      const inner = new THREE.Group();
      if (place === 2) inner.rotation.y = Math.PI;
      const body = new THREE.Mesh(bodies[kind], paint);
      const equipment = new THREE.Mesh(gears[kind], gear);
      body.castShadow = equipment.castShadow = true;
      body.receiveShadow = true;
      inner.add(body, equipment);
      if (i === 0) inner.add(new THREE.Mesh(headlights, white));
      if (i === TRAIN_CARS - 1) inner.add(new THREE.Mesh(taillights, red));
      car.add(inner);
      this.group.add(car);
      this.cars.push(car);
    }
  }
}
