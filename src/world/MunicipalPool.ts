import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CalellaLoader } from '../CalellaLoader';

/**
 * Piscina Municipal Dorly Strobl (Club Natació Calella), entre el Rierany de Valldenguli i la via del tren, amb la placeta de mar.
 *
 * Planta: Catastro INSPIRE 0767001DG7006N (57,8 × 32,5 m). Perfil de la coberta, en V, i cota del terra: LiDAR de l'ICGC 2021-2023.
 * Façanes i placeta: fotos aportades per l'usuari, vistes públiques de Google Maps i ortofoto de l'ICGC, només com a referència visual.
 * PROVISIONAL: façana de l'Escorxador i la del far (no surten a cap foto), els cartells de l'entrada i l'interior, que no es veu.
 * El terreny del joc baixa 2,5 m al llarg de la façana de mar i el real és pla: la graderia de la banda del rierany ho absorbeix.
 */

type GeoPoint = readonly [number, number];
type P3 = readonly [u: number, h: number, v: number];

/** Cantonades de mar segons el Catastro: la del far i la del rierany. */
const CORNER_FAR: GeoPoint = [41.609368, 2.647604];
const CORNER_RIERANY: GeoPoint = [41.609591, 2.648231];

const T = {
  lengthM: 57.8,
  depthM: 32.5,
  /** Cota real del terra (m sobre el mar), del model del terreny de l'ICGC. */
  floorM: 8.15,
  /** Coberta sobre el terra: vora de mar, aiguafons i vora de l'Escorxador. */
  roofSeaM: 8.65,
  roofValleyM: 4.55,
  roofBackM: 5.2,
  valleyV: 21,
  fasciaM: 1.1,
  /** Les parets queden una mica endins de la coberta. */
  insetM: 0.9,
  tileM: 2.6,
  /** On s'acaba la paret de rajola del rierany i comença l'entrada. */
  entryV: 20.6,
  bayM: 5.2,
  steps: 7,
  stepRiseM: 0.17,
  stepRunM: 0.33,
};

function canvasTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void, repeats = false): THREE.CanvasTexture {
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

/** Atzar fix: la rajola surt igual a cada càrrega. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Rajola vidrada de 20 cm en tons d'ambre; una repetició cobreix 3,2 m. */
function glazedTiles(): THREE.CanvasTexture {
  const tones = ['#8a4a1c', '#a65f24', '#6f3714', '#bf7a32', '#94521f', '#7c3f18', '#b06a2a', '#5e2f12'];
  const random = seeded(11);
  return canvasTexture(512, 512, (ctx) => {
    ctx.fillStyle = '#54290f';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 16; i += 1) {
      for (let j = 0; j < 16; j += 1) {
        ctx.fillStyle = tones[Math.floor(random() * tones.length)];
        ctx.fillRect(i * 32 + 1, j * 32 + 1, 30, 30);
        ctx.fillStyle = 'rgba(255, 214, 150, 0.14)';
        ctx.fillRect(i * 32 + 4, j * 32 + 4, 12 + random() * 12, 6);
      }
    }
  }, true);
}

/** Paviment de la placeta: peces clares de 40 cm; una repetició cobreix 3,2 m. */
function paving(tones: string[], joint: string, seed: number): THREE.CanvasTexture {
  const random = seeded(seed);
  return canvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = joint;
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 8; i += 1) {
      for (let j = 0; j < 8; j += 1) {
        ctx.fillStyle = tones[Math.floor(random() * tones.length)];
        ctx.fillRect(i * 32 + 1, j * 32 + 1, 30, 30);
      }
    }
  }, true);
}

function sign(text: string, width: number, height: number, background: string, font: string): THREE.CanvasTexture {
  return canvasTexture(width, height, (ctx) => {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#f6f8fb';
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, width / 2, height / 2 + 2, width - 24);
  });
}

const paint = (color: number, roughness = 0.8, metalness = 0): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });
const textured = (map: THREE.Texture, roughness = 0.85): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ map, roughness });

export class MunicipalPool {
  readonly group = new THREE.Group();
  /** Geometria pendent de fusionar: una malla per material. */
  private readonly parts = new Map<string, THREE.BufferGeometry[]>();
  private readonly materials: Record<string, THREE.Material> = {
    rajola: textured(glazedTiles(), 0.35),
    vidre: paint(0x4a5a66, 0.18, 0.2),
    fusteria: paint(0xe6e6e1, 0.6),
    faixa: paint(0x12569c, 0.55, 0.05),
    franja: paint(0x2458c4, 0.6),
    fusta: paint(0x7a4a28, 0.85),
    sostre: paint(0x8d8478, 0.95),
    sotacoberta: paint(0x9a9288, 0.95),
    plaques: new THREE.MeshStandardMaterial({ color: 0x26415f, roughness: 0.25, metalness: 0.3, side: THREE.DoubleSide }),
    paret: paint(0xe4ddcd, 0.92),
    granit: paint(0xaeaca6, 0.95),
    bronze: paint(0x54483a, 0.5, 0.5),
    paviment: textured(paving(['#d8c8ae', '#d2c1a5', '#ddcfb8', '#cdbca1'], '#b3a48c', 5), 0.95),
    vermell: textured(paving(['#b9705f', '#b16757', '#c07a69'], '#96594b', 9), 0.95),
    cinta: paint(0x6f747b, 0.95),
    rotol_mar: textured(sign('CLUB NATACIÓ CALELLA', 1024, 96, '#1a4fb4', 'italic 700 76px Arial, sans-serif'), 0.7),
    rotol_rajola: textured(sign('CLUB NATACIÓ CALELLA', 768, 80, '#1a4fb4', 'italic 700 60px Arial, sans-serif'), 0.7),
    rotol_piscina: textured(sign('PISCINA MUNICIPAL', 512, 56, '#5a4334', '700 36px Arial, sans-serif'), 0.8),
    rotol_dorly: textured(sign('DORLY STROBL', 512, 56, '#5a4334', '700 36px Arial, sans-serif'), 0.8),
    cartell: textured(this.poster(), 0.8),
  };
  private readonly ax: number;
  private readonly az: number;
  private readonly ux: number;
  private readonly uz: number;

  constructor(scene: THREE.Scene, private readonly loader: CalellaLoader) {
    const a = loader.latLonToGround(CORNER_FAR[0], CORNER_FAR[1], 0);
    const b = loader.latLonToGround(CORNER_RIERANY[0], CORNER_RIERANY[1], 0);
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    this.ax = a.x;
    this.az = a.z;
    this.ux = (b.x - a.x) / length;
    this.uz = (b.z - a.z) / length;
    this.group.name = 'Calella_Piscina_Municipal';
    // Eixos locals: x al llarg de la façana de mar, y amunt, z cap a mar
    this.group.position.set(a.x, T.floorM, a.z);
    this.group.rotation.y = Math.atan2(-this.uz, this.ux);

    this.addWalls();
    this.addRoof();
    this.addSteps();
    this.addSquare();
    this.mergeParts();
    scene.add(this.group);

    const L = T.lengthM;
    const D = T.depthM;
    // El nivell hi té un bloc de pisos genèric
    loader.removeFalseBuilding([[-1.5, -1.5], [L + 1.5, -1.5], [L + 1.5, D + 1.5], [-1.5, D + 1.5]].map(([u, v]) => this.toWorld(u, v)));
    loader.addSolidFootprint([[0, D], [0, 0], [20, -1], [36, -2.2], [L + 3, -2.8], [L + 2.8, 18], [L + 1.4, D]].map(([u, v]) => this.toWorld(u, v)));
  }

  /** De metres de l'edifici (u al llarg de mar, v cap a muntanya) a (x, z) del joc. */
  private toWorld(u: number, v: number): [number, number] {
    return [this.ax + this.ux * u + this.uz * v, this.az + this.uz * u - this.ux * v];
  }

  /** Alçada del terreny en un punt de la planta, respecte del terra de la piscina. */
  private ground(u: number, v: number): number {
    return this.loader.getGroundHeight(...this.toWorld(u, v)) - T.floorM;
  }

  private roofAt(v: number): number {
    return v < T.valleyV
      ? THREE.MathUtils.mapLinear(v, 0, T.valleyV, T.roofSeaM, T.roofValleyM)
      : THREE.MathUtils.mapLinear(v, T.valleyV, T.depthM, T.roofValleyM, T.roofBackM);
  }

  private push(material: string, geometry: THREE.BufferGeometry): void {
    const list = this.parts.get(material);
    if (list) list.push(geometry);
    else this.parts.set(material, [geometry]);
  }

  /** Quadrilàter vist des del costat de `out`. Sense `uv`, la textura va en metres (una repetició = 3,2 m). */
  private quad(material: string, points: readonly [P3, P3, P3, P3], out: P3, uv?: readonly [number, number][]): void {
    const p = points.map(([u, h, v]) => new THREE.Vector3(u, h, -v));
    const normal = p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0])).normalize();
    const flip = normal.dot(new THREE.Vector3(out[0], out[1], -out[2])) < 0;
    if (flip) normal.negate();
    const flat = Math.abs(normal.y) > 0.7;
    const uvs = uv ?? points.map(([u, h, v]): [number, number] => (flat ? [u / 3.2, v / 3.2] : [(Math.abs(normal.x) > 0.7 ? v : u) / 3.2, h / 3.2]));
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(p.flatMap((q) => q.toArray()), 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(p.flatMap(() => normal.toArray()), 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs.flat(), 2));
    geometry.setIndex(flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]);
    this.push(material, geometry);
  }

  private box(material: string, u: readonly [number, number], h: readonly [number, number], v: readonly [number, number]): void {
    const geometry = new THREE.BoxGeometry(u[1] - u[0], h[1] - h[0], v[1] - v[0]).translate((u[0] + u[1]) / 2, (h[0] + h[1]) / 2, -(v[0] + v[1]) / 2);
    const { position, normal, uv } = geometry.attributes;
    for (let k = 0; k < position.count; k += 1) {
      const along = Math.abs(normal.getX(k)) > 0.5 ? position.getZ(k) : position.getX(k);
      uv.setXY(k, along / 3.2, (Math.abs(normal.getY(k)) > 0.5 ? position.getZ(k) : position.getY(k)) / 3.2);
    }
    this.push(material, geometry);
  }

  /** Rètol pla: `along` diu si corre per la façana de mar (u) o per la del rierany (v). */
  private board(material: string, along: 'u' | 'v', at: number, from: number, to: number, h0: number, h1: number): void {
    const p = (s: number, h: number): P3 => (along === 'u' ? [s, h, at] : [at, h, s]);
    this.quad(material, [p(from, h0), p(to, h0), p(to, h1), p(from, h1)], along === 'u' ? [0, 0, -1] : [1, 0, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  }

  private addWalls(): void {
    const { lengthM: L, depthM: D, insetM: i, tileM: tile, entryV, fasciaM, bayM } = T;
    const seaTop = this.roofAt(i) - fasciaM + 0.1;
    const right = L - i;

    // Mar: vidriera fins a baix entre pilars de fusta; només la cantonada del rierany té rajola
    const tileFrom = right - 4.2;
    this.quad('vidre', [[i, -2, i], [right, -2, i], [right, seaTop, i], [i, seaTop, i]], [0, 0, -1]);
    this.box('rajola', [tileFrom, right + 0.04], [-1.5, tile], [i - 0.08, i + 0.1]);
    this.box('franja', [tileFrom, right + 0.08], [tile, tile + 0.17], [i - 0.12, i + 0.1]);
    this.box('fusta', [i, tileFrom], [tile - 0.05, tile + 0.2], [i - 0.1, i]);
    this.box('fusteria', [i, right], [5.1, 5.2], [i - 0.09, i]);
    for (let u = i; u < right + 0.01; u += (right - i) / 33) {
      if (u > tileFrom - 0.2) this.box('fusteria', [u - 0.05, u + 0.05], [tile, seaTop], [i - 0.09, i]);
      else this.box('fusteria', [u - 0.05, u + 0.05], [-1.5, seaTop], [i - 0.09, i]);
    }
    for (let u = tileFrom; u > i - 0.1; u -= bayM) this.addPillar(u, seaTop);

    // Rierany i costat del far: rajola a baix i vidre a dalt seguint el pendent de la coberta
    for (const side of [1, -1]) {
      const x = side === 1 ? right : i;
      const out: P3 = [side, 0, 0];
      const end = D - i;
      for (const [v0, v1] of [[i, T.valleyV], [T.valleyV, end]]) {
        const top = (v: number): number => this.roofAt(v) - fasciaM + 0.1;
        this.quad('vidre', [[x, -1, v0], [x, -1, v1], [x, top(v1), v1], [x, top(v0), v0]], out);
      }
      const tileEnd = side === 1 ? entryV : end;
      const skin = (d: number): [number, number] => (side === 1 ? [x - 0.1, x + d] : [x - d, x + 0.1]);
      this.box('rajola', skin(0.08), [-1.5, tile], [i, tileEnd]);
      this.box('franja', skin(0.12), [tile, tile + 0.17], [i, tileEnd]);
      const posts = 25;
      for (let k = 0; k <= posts; k += 1) {
        const v = THREE.MathUtils.lerp(i, end, k / posts);
        this.box('fusteria', skin(0.1), [v < tileEnd ? tile : -1, this.roofAt(v) - fasciaM + 0.1], [v - 0.05, v + 0.05]);
      }
    }

    // Entrada: cartells, dues portes i la faixa marró amb el nom
    this.box('fusta', [right - 0.05, right + 0.14], [2.62, 2.98], [entryV + 0.1, D - i]);
    this.board('cartell', 'v', right + 0.12, 20.9, 25, 0.25, 2.6);
    this.board('rotol_piscina', 'v', right + 0.15, 25.3, 28.1, 2.65, 2.95);
    this.board('rotol_dorly', 'v', right + 0.15, 28.5, 31.3, 2.65, 2.95);
    for (const [v0, v1] of [[25.4, 27.9], [28.6, 31.1]]) {
      for (const v of [v0, (v0 + v1) / 2, v1]) this.box('fusta', [right - 0.05, right + 0.13], [-0.6, 2.62], [v - 0.07, v + 0.07]);
      this.box('fusta', [right - 0.05, right + 0.13], [-0.6, 0.14], [v0, v1]);
    }
    this.board('rotol_rajola', 'v', right + 0.13, 15, 20.4, 2.16, 2.72);

    // Escorxador (sense foto): paret llisa i finestres altes
    const back = D - i;
    this.quad('vidre', [[i, 0, back], [right, 0, back], [right, 4.2, back], [i, 4.2, back]], [0, 0, 1]);
    this.box('paret', [i, right], [-1.5, 2.8], [back - 0.05, back + 0.08]);
    for (let u = i; u < right + 0.01; u += (right - i) / 24) this.box('fusteria', [u - 0.05, u + 0.05], [2.8, 4.2], [back, back + 0.09]);
  }

  /** Pilar de fusta que s'obre cap a la base. */
  private addPillar(u: number, top: number): void {
    const { insetM: i } = T;
    const w = 0.22;
    const foot = i - 0.95;
    const head = i - 0.3;
    const y0 = -1.6;
    this.quad('fusta', [[u - w, y0, foot], [u + w, y0, foot], [u + w, top, head], [u - w, top, head]], [0, 0, -1]);
    for (const s of [-1, 1]) this.quad('fusta', [[u + s * w, y0, foot], [u + s * w, y0, i], [u + s * w, top, i], [u + s * w, top, head]], [s, 0, 0]);
  }

  private addRoof(): void {
    const { lengthM: L, depthM: D, valleyV, fasciaM } = T;
    for (const [v0, v1] of [[0, valleyV], [valleyV, D]]) {
      const h0 = this.roofAt(v0);
      const h1 = this.roofAt(v1);
      this.quad('sostre', [[0, h0 - 0.08, v0], [L, h0 - 0.08, v0], [L, h1 - 0.08, v1], [0, h1 - 0.08, v1]], [0, 1, 0]);
      this.quad('sotacoberta', [[0, h0 - fasciaM, v0], [L, h0 - fasciaM, v0], [L, h1 - fasciaM, v1], [0, h1 - fasciaM, v1]], [0, -1, 0]);
      for (const [u, s] of [[0, -1], [L, 1]]) {
        this.quad('faixa', [[u, h0 - fasciaM, v0], [u, h1 - fasciaM, v1], [u, h1, v1], [u, h0, v0]], [s, 0, 0]);
        this.quad('faixa', [[u - s * 0.12, h0 - fasciaM, v0], [u - s * 0.12, h1 - fasciaM, v1], [u - s * 0.12, h1, v1], [u - s * 0.12, h0, v0]], [-s, 0, 0]);
        this.quad('faixa', [[u - s * 0.12, h0, v0], [u, h0, v0], [u, h1, v1], [u - s * 0.12, h1, v1]], [0, 1, 0]);
      }
    }
    this.box('faixa', [0, L], [this.roofAt(0) - fasciaM, this.roofAt(0)], [0, 0.12]);
    this.box('faixa', [0, L], [this.roofAt(D) - fasciaM, this.roofAt(D)], [D - 0.12, D]);
    this.box('franja', [40.6, 54.4], [this.roofAt(0) - 0.55, this.roofAt(0) + 0.62], [-0.16, -0.02]);
    this.board('rotol_mar', 'u', -0.17, 40.8, 54.2, this.roofAt(0) - 0.5, this.roofAt(0) + 0.56);

    // Fileres de plaques solars, on el LiDAR marca els ressalts de la coberta
    for (const v of [1.6, 14.6, 22.6, 26.6, 31]) {
      const h = this.roofAt(v);
      const rows = 26;
      for (let k = 0; k < rows; k += 1) {
        const u0 = 1.4 + (k * (L - 2.8)) / rows;
        const u1 = u0 + (L - 2.8) / rows - 0.12;
        this.quad('plaques', [[u0, h + 0.12, v - 0.65], [u1, h + 0.12, v - 0.65], [u1, h + 1.2, v + 0.65], [u0, h + 1.2, v + 0.65]], [0, 1, -0.5]);
      }
      this.box('fusteria', [1.4, L - 1.4], [h + 1.12, h + 1.2], [v + 0.65, v + 0.71]);
    }
  }

  /** Graderia de granit que volta la cantonada del rierany i s'enfonsa on el terreny puja. */
  private addSteps(): void {
    const { lengthM: L, depthM: D, steps, stepRiseM: rise, stepRunM: run } = T;
    for (let k = 0; k < steps; k += 1) {
      this.box('granit', [0.2, L + 1.1 + k * run], [-(k + 1) * rise - 0.02, -k * rise], [-0.8 - k * run, D - 0.2]);
    }
    // Bust de Ròmul Bosch a la cantonada
    this.box('granit', [L - 0.1, L + 0.45], [0, 1.25], [-0.45, 0]);
    const head = new THREE.SphereGeometry(0.16, 10, 8).scale(0.85, 1.2, 1).translate(L + 0.18, 1.56, 0.22);
    const shoulders = new THREE.CylinderGeometry(0.1, 0.2, 0.2, 10).translate(L + 0.18, 1.33, 0.22);
    this.push('bronze', head);
    this.push('bronze', shoulders);
  }

  /** Retall de terra que segueix el terreny. */
  private carpet(material: string, u0: number, u1: number, v0: number, v1: number, lift: number): void {
    const nu = Math.max(1, Math.round(u1 - u0));
    const nv = Math.max(1, Math.round(v1 - v0));
    const geometry = new THREE.PlaneGeometry(1, 1, nu, nv);
    const position = geometry.attributes.position;
    const uv = geometry.attributes.uv;
    for (let k = 0; k < position.count; k += 1) {
      const u = u0 + (position.getX(k) + 0.5) * (u1 - u0);
      const v = v0 + (position.getY(k) + 0.5) * (v1 - v0);
      position.setXYZ(k, u, this.ground(u, v) + lift, -v);
      uv.setXY(k, u / 3.2, v / 3.2);
    }
    geometry.computeVertexNormals();
    this.push(material, geometry);
  }

  /** Placeta entre la piscina i la via, amb els cinc quadres vermells i els bancs de pedra. */
  private addSquare(): void {
    const L = T.lengthM;
    this.carpet('paviment', -1, L + 4, -13, 0.6, 0.06);
    this.carpet('paviment', L, L + 4, 0.6, T.depthM, 0.06);
    this.carpet('cinta', -1, L + 4, -12.2, -11.8, 0.075);
    for (const u of [7.1, 17.7, 28.6, 39.5, 50.4]) {
      this.carpet('vermell', u - 1.6, u + 1.6, -10.4, -7.2, 0.08);
      const at = u + 5.3;
      const y = this.ground(at, -12.6);
      this.box('granit', [at - 1.25, at + 1.25], [y + 0.36, y + 0.5], [-12.9, -12.4]);
      for (const s of [-0.7, 0.7]) this.box('granit', [at + s - 0.2, at + s + 0.2], [y - 0.2, y + 0.36], [-12.85, -12.45]);
    }
  }

  /** Vinils de l'entrada: disseny propi, esquitxos blaus sobre blanc. */
  private poster(): THREE.CanvasTexture {
    const random = seeded(23);
    return canvasTexture(512, 288, (ctx) => {
      ctx.fillStyle = '#eef2f4';
      ctx.fillRect(0, 0, 512, 288);
      for (let k = 0; k < 46; k += 1) {
        ctx.fillStyle = ['#1d6fb8', '#4fa3d8', '#0f4f92', '#8cc9e8'][k % 4];
        ctx.beginPath();
        ctx.ellipse(330 + (random() - 0.5) * 210, 150 + (random() - 0.5) * 190, 8 + random() * 34, 4 + random() * 12, random() * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#c9d2d8';
      for (const x of [168, 340]) ctx.fillRect(x, 0, 5, 288);
    });
  }

  private mergeParts(): void {
    for (const [name, list] of this.parts) {
      const geometry = mergeGeometries(list);
      list.forEach((g) => g.dispose());
      if (!geometry) continue;
      const mesh = new THREE.Mesh(geometry, this.materials[name]);
      // El prefix fa que tota la piscina recuperi el color alhora
      mesh.name = `Hero_Heroi_Piscina_${name}`;
      mesh.castShadow = !['paviment', 'vermell', 'cinta'].includes(name);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    this.parts.clear();
  }
}
