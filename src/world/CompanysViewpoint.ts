import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CalellaLoader } from '../CalellaLoader';
import { registerWetSurface } from '../style/LowPolyStyle';

/**
 * Mirador Lluís Companys (Calella, 1990): l'esplanada a tocar de la N-II, les escales que hi pugen des de la placeta de la
 * piscina i el tram de carretera entre la rotonda del càmping El Far i el pont de la via, que al joc no hi era.
 *
 * Planta de les escales, del mur i de la calçada: ortofoto de l'ICGC. Alçades: model del terreny LiDAR 50 cm de l'ICGC 2021-2023.
 * Accés («unes escales que hi ha darrera la piscina municipal»), monòlit i faristol: fitxa 08035-179 dels Mapes de Patrimoni Cultural.
 * Monòlit, font i palmera, situats encreuant tres vistes públiques de Google Maps. Cap foto s'ha copiat: són referència visual.
 * PROVISIONAL: mides del mobiliari (±0,3 m), forma dels arbres, i el final de la carretera, que de debò continua cap a Sant Pol. El
 * peu de les escales és 1,5 m més amunt que el real, perquè la placeta del joc fa pendent.
 * El text del faristol és un resum propi.
 */

type Point = readonly [x: number, z: number];

const FLOOR_M = 16.2;

/** Escales: mig del replà de dalt, sentit cap avall, amplada i trams (llargada en m i nombre de graons; 0 = replà). */
const STAIRS = {
  top: [-910.2, 507.6] as Point,
  down: [0.896, -0.444] as Point,
  halfWidthM: 4,
  runs: [[3.8, 8], [2.3, 0], [4.7, 10], [2.6, 0], [4.2, 10], [2.6, 0], [4.8, 11]] as const,
  parapetM: 0.45,
};

/** Vora de l'esplanada: primer el mur de mar, del peu de la carretera al cap de les escales, i després el costat dels arbres. */
const SEA_WALL: Point[] = [[-927.4, 526.6], [-922.3, 525.4], [-917.5, 521.9], [-918.8, 519.8], [-916.5, 518.9], [-910, 516.8], [-906.2, 513.5], [-906.7, 511.3], [-908.4, 511.1]];
const TREE_SIDE: Point[] = [[-912, 504.1], [-909.6, 497], [-911.5, 488.5], [-917.5, 484], [-925.6, 482]];
/** On s'acaba el sauló, a tocar de la vorera de la carretera. */
const SAND_EDGE: Point = [-925.8, 498.5];

/** Eix de la calçada (x, z, cota de l'asfalt), de la rotonda cap a mar. */
const ROAD: readonly (readonly [number, number, number])[] = [
  [-937.2, 409.8, 17.55], [-935.6, 420, 17.35], [-933.6, 435, 17.2], [-932.2, 450, 17.15], [-931.4, 465, 17.15],
  [-931.2, 480, 17.1], [-931.8, 492, 16.85], [-932.8, 505, 16.7], [-934.4, 518, 16.6], [-937.2, 532, 16.5],
];
const LANE_HALF_M = 5;
/** Vorera entre la barrera i el talús. */
const PATH_FROM_M = 5.55;
const PATH_TO_M = 7.3;
/** La barrera comença on la vorera arriba a la rotonda: per allà es passa de la carretera al mirador. */
const BARRIER_FROM_Z = 415;

const BOULDER: Point = [-913.3, 501.7];
const LECTERN: Point = [-911.6, 503.2];
const FOUNTAIN: Point = [-919.5, 493.4];
const PALMS: Point[] = [[-917.3, 504.9], [-919, 487.6], [-924, 487.4]];
const TREES: Point[] = [[-913.6, 494.4], [-914.8, 488.6]];
const BENCHES: readonly (readonly [number, number, number])[] = [[-911.1, 513, 0.45], [-917.6, 516.3, 0.5], [-920.6, 521, 0.5], [-915.6, 498.6, 1.2]];
const LAMPS: Point[] = [[-924.2, 489], [-925, 503.5], [-926.4, 516]];

function canvasTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

const paint = (color: number, roughness = 0.9, metalness = 0): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true });

export class CompanysViewpoint {
  readonly group = new THREE.Group();
  /** Geometria pendent de fusionar: una malla per material. */
  private readonly parts = new Map<string, THREE.BufferGeometry[]>();
  private readonly materials: Record<string, THREE.Material> = {
    granit: paint(0xb9b1a0),
    contrapetja: paint(0x978d7b),
    mur: paint(0xe9e6dd),
    ferro: paint(0xc3c8ca, 0.45, 0.5),
    sauló: paint(0xcdb48c, 1),
    gespa: paint(0x7d9450, 1),
    asfalt: paint(0x6a6c70, 0.7),
    vorera: paint(0xbdb8ae),
    pintura: paint(0xf1f1ec, 0.6),
    formigo: paint(0xb3aea3),
    pedra: paint(0xb08d6c, 1),
    corten: paint(0x6b3a2a, 0.9),
    tronc: paint(0x6f5a45, 1),
    fulla: paint(0x4f7a36, 1),
    mata: paint(0x44692f, 1),
    palmera: Object.assign(paint(0x5f7f3c, 1), { side: THREE.DoubleSide }),
    placa: new THREE.MeshStandardMaterial({ map: this.plaque(), roughness: 0.6 }),
    faristol: new THREE.MeshStandardMaterial({ map: this.board(), roughness: 0.6 }),
  };
  /** Cota del peu de les escales i graó, ajustats al terra del joc. */
  private readonly footM: number;
  private readonly riserM: number;
  private readonly stairLengthM = STAIRS.runs.reduce((sum, [length]) => sum + length, 0);

  constructor(scene: THREE.Scene, private readonly loader: CalellaLoader) {
    this.group.name = 'Calella_Mirador_Companys';
    this.footM = loader.getGroundHeight(...this.onStairs(this.stairLengthM + 0.3, 0)) + 0.06;
    this.riserM = (FLOOR_M - this.footM) / STAIRS.runs.reduce((sum, [, count]) => sum + count, 0);
    this.addTerrace();
    this.addStairs();
    this.addRoad();
    this.addMonument();
    this.addFountain();
    this.addFurniture();
    this.addPlants();
    registerWetSurface(this.materials.asfalt as THREE.MeshStandardMaterial);
    this.mergeParts();
    scene.add(this.group);
  }

  // --- Peces -------------------------------------------------------------------------------------------------------------

  private push(material: string, geometry: THREE.BufferGeometry): void {
    // Sense índex ni textura (tret dels rètols), perquè es puguin fusionar totes
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    if (material !== 'placa' && material !== 'faristol') flat.deleteAttribute('uv');
    const list = this.parts.get(material);
    if (list) list.push(flat);
    else this.parts.set(material, [flat]);
  }

  /** Triangles solts; `up` els gira perquè mirin amunt. */
  private triangles(material: string, points: THREE.Vector3[], up = false): void {
    const position: number[] = [];
    for (let k = 0; k < points.length; k += 3) {
      const [a, b, c] = points.slice(k, k + 3);
      const down = up && (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z) < 0;
      for (const p of down ? [a, c, b] : [a, b, c]) position.push(p.x, p.y, p.z);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.computeVertexNormals();
    this.push(material, geometry);
  }

  /** Bloc allargat entre dos punts de la planta, amb la base i el cap a cotes pròpies a cada extrem. */
  private beam(material: string, a: Point, b: Point, width: number, bottom: readonly [number, number], top: readonly [number, number], baseWidth = width): void {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 0.01) return;
    const nx = -(b[1] - a[1]) / length / 2;
    const nz = (b[0] - a[0]) / length / 2;
    const corner = (p: Point, side: number, w: number, y: number): THREE.Vector3 => new THREE.Vector3(p[0] + nx * w * side, y, p[1] + nz * w * side);
    const [a0, a1, b0, b1] = [corner(a, -1, baseWidth, bottom[0]), corner(a, 1, baseWidth, bottom[0]), corner(b, -1, baseWidth, bottom[1]), corner(b, 1, baseWidth, bottom[1])];
    const [c0, c1, d0, d1] = [corner(a, -1, width, top[0]), corner(a, 1, width, top[0]), corner(b, -1, width, top[1]), corner(b, 1, width, top[1])];
    this.triangles(material, [
      c0, c1, d1, c0, d1, d0, // damunt
      a1, b1, d1, a1, d1, c1, // costat
      b0, a0, c0, b0, c0, d0, // l'altre costat
      a0, a1, c1, a0, c1, c0, // caps
      b1, b0, d0, b1, d0, d1,
    ]);
  }

  private box(material: string, at: Point, y: number, size: readonly [number, number, number], yaw = 0): void {
    this.push(material, new THREE.BoxGeometry(...size).rotateY(yaw).translate(at[0], y + size[1] / 2, at[1]));
  }

  private solid(at: Point, half: number): void {
    const [x, z] = at;
    this.loader.addSolidFootprint([[x - half, z - half], [x + half, z - half], [x + half, z + half], [x - half, z + half]]);
  }

  /** Franja sòlida prima al llarg d'una vora. */
  private solidEdge(a: Point, b: Point, half = 0.3): void {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = (-(b[1] - a[1]) / length) * half;
    const nz = ((b[0] - a[0]) / length) * half;
    this.loader.addSolidFootprint([[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]]);
  }

  /** Barana metàl·lica entre dos punts, amb la base a cotes pròpies. */
  private railing(a: Point, b: Point, y0: number, y1: number, bars: readonly number[], posts = true): void {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const top = Math.max(...bars);
    for (const h of bars) this.beam('ferro', a, b, h === top ? 0.06 : 0.03, [y0 + h - 0.03, y1 + h - 0.03], [y0 + h, y1 + h]);
    if (!posts) return;
    const count = Math.max(1, Math.round(length / 1.8));
    for (let k = 0; k <= count; k += 1) {
      const t = k / count;
      this.box('ferro', [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], y0 + (y1 - y0) * t, [0.05, top, 0.05]);
    }
  }

  // --- Esplanada ---------------------------------------------------------------------------------------------------------

  private floorAt(x: number, z: number): number {
    return Math.max(FLOOR_M, this.loader.getGroundHeight(x, z) + 0.04);
  }

  /** Terra de l'esplanada, en triangles petits perquè segueixi el relleu on puja cap a la carretera. */
  private addFloor(material: string, outline: readonly Point[]): void {
    const contour = outline.map(([x, z]) => new THREE.Vector2(x, z));
    const points: THREE.Vector3[] = [];
    const emit = (a: THREE.Vector2, b: THREE.Vector2, c: THREE.Vector2, depth: number): void => {
      if (depth === 0) {
        for (const p of [a, b, c]) points.push(new THREE.Vector3(p.x, this.floorAt(p.x, p.y), p.y));
        return;
      }
      const ab = a.clone().lerp(b, 0.5);
      const bc = b.clone().lerp(c, 0.5);
      const ca = c.clone().lerp(a, 0.5);
      for (const [p, q, r] of [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]) emit(p, q, r, depth - 1);
    };
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(contour, [])) emit(contour[i], contour[j], contour[k], 4);
    this.triangles(material, points, true);
  }

  private addTerrace(): void {
    const outline = [...SEA_WALL, ...TREE_SIDE];
    // El sauló és a la meitat de mar; la resta és gespa sota els arbres
    this.addFloor('sauló', [...SEA_WALL, ...TREE_SIDE.slice(0, 2), SAND_EDGE]);
    this.addFloor('gespa', [...TREE_SIDE.slice(1), SAND_EDGE]);

    const ground = this.loader.getGroundHeight.bind(this.loader);
    const wall = (line: readonly Point[], material: string, cap: number, rail: boolean): void => {
      for (let k = 0; k + 1 < line.length; k += 1) {
        const [a, b] = [line[k], line[k + 1]];
        const base = Math.min(ground(...a), ground(...b), FLOOR_M) - 1.5;
        this.beam(material, a, b, 0.3, [base, base], [FLOOR_M + cap, FLOOR_M + cap]);
        if (rail) this.railing(a, b, FLOOR_M + cap, FLOOR_M + cap, [0.25, 0.5, 0.75, 1]);
        this.solidEdge(a, b);
      }
    };
    wall(SEA_WALL, 'mur', 0.12, true);
    wall(TREE_SIDE, 'gespa', -0.12, false);
    this.loader.addWalkSurface(outline.map(([x, z]) => [x, z]), () => FLOOR_M);
  }

  // --- Escales -----------------------------------------------------------------------------------------------------------

  /** Punt de la planta a `d` metres del cap de les escales i `side` metres de l'eix (positiu cap a mar). */
  private onStairs(d: number, side: number): [number, number] {
    const { top, down } = STAIRS;
    return [top[0] + down[0] * d - down[1] * side, top[1] + down[1] * d + down[0] * side];
  }

  private stairHeight(d: number): number {
    let y = FLOOR_M;
    let from = 0;
    for (const [length, count] of STAIRS.runs) {
      const t = THREE.MathUtils.clamp((d - from) / length, 0, 1);
      y -= t * count * this.riserM;
      from += length;
    }
    return y;
  }

  private addStairs(): void {
    const w = STAIRS.halfWidthM;
    let d = -0.6;
    let y = FLOOR_M;
    const tread = (from: number, to: number, height: number): void => {
      const a = this.onStairs(from, 0);
      const b = this.onStairs(to, 0);
      this.beam('granit', a, b, w * 2, [height - 0.5, height - 0.5], [height, height]);
      // Contrapetja una mica més fosca, perquè els graons es llegeixin de lluny
      this.beam('contrapetja', this.onStairs(to, 0), this.onStairs(to + 0.012, 0), w * 2, [height - this.riserM, height - this.riserM], [height - 0.03, height - 0.03]);
    };
    // El replà de dalt, un dit per sobre del sauló
    tread(d, 0, y + 0.02);
    d = 0;
    for (const [length, count] of STAIRS.runs) {
      if (count === 0) {
        tread(d, d + length, y);
        d += length;
        continue;
      }
      const run = length / count;
      for (let k = 0; k < count; k += 1) {
        y -= this.riserM;
        tread(d, d + run, y);
        d += run;
      }
    }

    // Ampits blancs, baranes dels costats i passamà doble del mig, tram a tram
    let from = 0;
    for (const [length] of STAIRS.runs) {
      const to = from + length;
      const [y0, y1] = [this.stairHeight(from), this.stairHeight(to)];
      for (const side of [-1, 1]) {
        const s = side * (w + 0.13);
        const [a, b] = [this.onStairs(from, s), this.onStairs(to, s)];
        this.beam('mur', a, b, 0.26, [y0 - 4, y1 - 4], [y0 + STAIRS.parapetM, y1 + STAIRS.parapetM]);
        this.railing(a, b, y0 + STAIRS.parapetM, y1 + STAIRS.parapetM, [0.2, 0.4, 0.6]);
        this.solidEdge(a, b);
      }
      for (const s of [-0.18, 0.18]) this.railing(this.onStairs(from, s), this.onStairs(to, s), y0, y1, [0.92]);
      from = to;
    }

    const end = this.stairLengthM;
    this.loader.addWalkSurface(
      [this.onStairs(-0.6, -w), this.onStairs(end, -w), this.onStairs(end, w), this.onStairs(-0.6, w)],
      (x, z) => this.stairHeight((x - STAIRS.top[0]) * STAIRS.down[0] + (z - STAIRS.top[1]) * STAIRS.down[1])
    );
  }

  // --- Carretera ---------------------------------------------------------------------------------------------------------

  /** Eix de la calçada cada 1,5 m, amb la direcció de cada punt. */
  private roadAxis(): { x: number; y: number; z: number; nx: number; nz: number }[] {
    const curve = new THREE.CatmullRomCurve3(ROAD.map(([x, z, y]) => new THREE.Vector3(x, y, z)));
    const count = Math.round(curve.getLength() / 1.5);
    return Array.from({ length: count + 1 }, (_, k) => {
      const p = curve.getPointAt(k / count);
      const t = curve.getTangentAt(k / count);
      const flat = Math.hypot(t.x, t.z);
      // Normal cap al costat del mirador
      return { x: p.x, y: p.y, z: p.z, nx: t.z / flat, nz: -t.x / flat };
    });
  }

  private addRoad(): void {
    const axis = this.roadAxis();
    const at = (k: number, side: number): Point => [axis[k].x + axis[k].nx * side, axis[k].z + axis[k].nz * side];
    const strip = (material: string, s0: number, s1: number, lift: number, from = 0, to = axis.length - 1): void => {
      const points: THREE.Vector3[] = [];
      for (let k = from; k < to; k += 1) {
        const q = [[k, s0], [k, s1], [k + 1, s1], [k + 1, s0]].map(([i, s]) => new THREE.Vector3(at(i, s)[0], axis[i].y + lift, at(i, s)[1]));
        points.push(q[0], q[1], q[2], q[0], q[2], q[3]);
      }
      this.triangles(material, points, true);
    };
    const last = axis.length - 1;
    strip('asfalt', -LANE_HALF_M, PATH_FROM_M, 0);
    strip('vorera', PATH_FROM_M - 0.1, PATH_TO_M, 0.05);
    strip('pintura', LANE_HALF_M - 0.75, LANE_HALF_M - 0.6, 0.015);
    strip('pintura', -LANE_HALF_M + 0.4, -LANE_HALF_M + 0.55, 0.015);
    for (let k = 2; k + 2 < last; k += 5) strip('pintura', -0.07, 0.07, 0.015, k, k + 2);

    const first = axis.findIndex((p) => p.z >= BARRIER_FROM_Z);
    for (let k = 0; k < last; k += 1) {
      // Mur que aguanta la calçada i la vorera sobre el talús, i murs de peu de la roca a l'altra banda
      const edge = [at(k, PATH_TO_M), at(k + 1, PATH_TO_M)] as const;
      const below = Math.min(this.loader.getGroundHeight(...edge[0]), this.loader.getGroundHeight(...edge[1]), axis[k].y) - 1;
      this.beam('mur', edge[0], edge[1], 0.2, [below, below], [axis[k].y + 0.12, axis[k + 1].y + 0.12]);
      const rock = [at(k, -LANE_HALF_M - 0.2), at(k + 1, -LANE_HALF_M - 0.2)] as const;
      this.beam('formigo', rock[0], rock[1], 0.35, [axis[k].y - 1, axis[k + 1].y - 1], [axis[k].y + 0.9, axis[k + 1].y + 0.9]);
      if (k >= first) {
        // Barrera de formigó entre la calçada i la vorera
        this.beam('formigo', at(k, PATH_FROM_M - 0.3), at(k + 1, PATH_FROM_M - 0.3), 0.18, [axis[k].y, axis[k + 1].y], [axis[k].y + 0.8, axis[k + 1].y + 0.8], 0.5);
      }
      // Barana de la vorera fins que arriba a l'esplanada
      if (axis[k].z < 482) this.railing(edge[0], edge[1], axis[k].y + 0.1, axis[k + 1].y + 0.1, [0.5, 1], k % 2 === 0);
    }
    for (let k = 0; k + 4 <= last; k += 4) {
      if (k >= first) this.solidEdge(at(k, PATH_FROM_M - 0.3), at(k + 4, PATH_FROM_M - 0.3));
      this.solidEdge(at(k, -LANE_HALF_M - 0.2), at(k + 4, -LANE_HALF_M - 0.2));
      if (axis[k].z < 482) this.solidEdge(at(k, PATH_TO_M), at(k + 4, PATH_TO_M));
    }
    // El joc s'acaba aquí: barreres de través abans del pont de la via
    const [a, b] = [at(last, -LANE_HALF_M), at(last, PATH_TO_M)];
    this.beam('formigo', a, b, 0.2, [axis[last].y - 1.5, axis[last].y - 1.5], [axis[last].y + 0.85, axis[last].y + 0.85], 0.55);
    this.solidEdge(a, b, 0.4);
    this.solidEdge(at(last - 4, PATH_TO_M), at(last, PATH_TO_M));

    // Calçada i vorera es trepitgen a la seva cota, tram a tram
    const step = 4;
    for (let k = 0; k < last; k += step) {
      const n = Math.min(k + step, last);
      const [p, q] = [axis[k], axis[n]];
      const length = Math.hypot(q.x - p.x, q.z - p.z);
      this.loader.addWalkSurface(
        [at(k, -LANE_HALF_M), at(k, PATH_TO_M), at(n, PATH_TO_M), at(n, -LANE_HALF_M)].map(([x, z]) => [x, z]),
        (x, z) => p.y + (q.y - p.y) * THREE.MathUtils.clamp(((x - p.x) * (q.x - p.x) + (z - p.z) * (q.z - p.z)) / (length * length), 0, 1)
      );
    }
  }

  // --- Monòlit, font i mobiliari -----------------------------------------------------------------------------------------

  private addMonument(): void {
    const y = this.floorAt(...BOULDER);
    // De cara a l'esplanada: qui el llegeix mira cap a la piscina
    const yaw = -0.75;
    const shape = new THREE.Shape([[-0.62, -0.2], [0.68, -0.2], [0.6, 0.35], [0.47, 0.85], [0.44, 1.3], [0.28, 1.52], [0.06, 1.55], [-0.3, 1.28], [-0.62, 0.95], [-0.55, 0.45]].map(([a, b]) => new THREE.Vector2(a, b)));
    const rock = new THREE.ExtrudeGeometry(shape, { depth: 0.26, bevelEnabled: true, bevelSize: 0.1, bevelThickness: 0.14, bevelSegments: 1 });
    const place = (g: THREE.BufferGeometry, at: Point, h: number, turn: number): THREE.BufferGeometry => g.rotateY(turn).translate(at[0], h, at[1]);
    this.push('pedra', place(rock.translate(0, 0, -0.13), BOULDER, y, yaw));
    this.push('placa', place(new THREE.PlaneGeometry(0.76, 0.6).translate(-0.02, 0.98, 0.285), BOULDER, y, yaw));
    this.solid(BOULDER, 0.5);

    const base = this.floorAt(...LECTERN);
    this.box('corten', LECTERN, base, [0.42, 0.85, 0.16], yaw);
    const tilt = Math.PI / 2 - 0.35;
    this.push('corten', place(new THREE.BoxGeometry(1.24, 0.8, 0.03).rotateX(-tilt), LECTERN, base + 0.97, yaw));
    this.push('faristol', place(new THREE.PlaneGeometry(1.2, 0.76).translate(0, 0, 0.018).rotateX(-tilt), LECTERN, base + 0.97, yaw));
    this.solid(LECTERN, 0.35);
  }

  private addFountain(): void {
    const y = this.floorAt(...FOUNTAIN);
    const lathe = (profile: [number, number][]): THREE.BufferGeometry =>
      new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), 16).translate(FOUNTAIN[0], y, FOUNTAIN[1]);
    this.push('formigo', lathe([[1.3, -0.3], [1.3, 0.5], [1.38, 0.52], [1.38, 0.6], [1.15, 0.6], [1.15, 0.25], [0, 0.25]]));
    // Dues copes en forma de petxina sobre un peu acanalat
    this.push('pedra', lathe([[0.32, 0.25], [0.2, 0.6], [0.26, 1.15], [0.62, 1.35], [0.6, 1.42], [0.2, 1.42], [0.14, 1.75], [0.4, 1.9], [0.38, 1.96], [0.1, 1.96], [0.08, 2.15], [0, 2.18]]));
    this.solid(FOUNTAIN, 1.25);
  }

  private addFurniture(): void {
    for (const [x, z, yaw] of BENCHES) {
      const y = this.floorAt(x, z);
      const along: Point = [Math.cos(yaw), -Math.sin(yaw)];
      this.box('granit', [x, z], y + 0.36, [2, 0.13, 0.55], yaw);
      for (const s of [-0.6, 0.6]) this.box('granit', [x + along[0] * s, z + along[1] * s], y - 0.1, [0.35, 0.46, 0.42], yaw);
    }
    for (const at of LAMPS) {
      const y = this.floorAt(...at);
      this.push('ferro', new THREE.CylinderGeometry(0.05, 0.09, 6.5, 8).translate(at[0], y + 3.25, at[1]));
      this.push('ferro', new THREE.SphereGeometry(0.34, 10, 5).scale(1, 0.4, 1).translate(at[0], y + 6.5, at[1]));
    }
  }

  private addPlants(): void {
    for (const at of PALMS) {
      const y = this.floorAt(...at);
      this.push('tronc', new THREE.CylinderGeometry(0.2, 0.3, 6.4, 8).translate(at[0], y + 3.1, at[1]));
      for (let k = 0; k < 22; k += 1) {
        const lift = k % 2 ? 0.75 : 0.15;
        const frond = new THREE.PlaneGeometry(0.55, 2.7, 1, 4).rotateX(-Math.PI / 2).translate(0, 0, 1.4);
        const p = frond.attributes.position;
        // Palma arquejada: puja i després cau
        for (let i = 0; i < p.count; i += 1) {
          const t = p.getZ(i) / 2.75;
          p.setXYZ(i, p.getX(i) * (1.1 - t), lift * t * 2.4 - 2.2 * t * t - Math.abs(p.getX(i)) * 0.4, p.getZ(i));
        }
        frond.computeVertexNormals();
        this.push('palmera', frond.rotateY((k * Math.PI * 2) / 22).translate(at[0], y + 6.3, at[1]));
      }
      this.solid(at, 0.3);
    }
    for (const [n, at] of TREES.entries()) {
      const y = this.floorAt(...at);
      this.push('tronc', new THREE.CylinderGeometry(0.3, 0.45, 3, 7).translate(at[0], y + 1.4, at[1]));
      for (let k = 0; k < 7; k += 1) {
        const a = k * 0.9 + n;
        const r = k === 6 ? 0 : 1.9;
        this.push('fulla', new THREE.IcosahedronGeometry(1.75, 1).scale(1, 0.75, 1).rotateY(a).translate(at[0] + Math.cos(a) * r, y + (k === 6 ? 5 : 3.9 + (k % 2) * 0.5), at[1] + Math.sin(a) * r));
      }
      this.solid(at, 0.45);
    }
    // Tanca de mates sobre la piscina
    for (let i = 0; i + 1 < TREE_SIDE.length - 1; i += 1) {
      const [a, b] = [TREE_SIDE[i], TREE_SIDE[i + 1]];
      const count = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.3);
      for (let k = i === 0 ? 2 : 0; k < count; k += 1) {
        const x = a[0] + ((b[0] - a[0]) * k) / count;
        const z = a[1] + ((b[1] - a[1]) * k) / count;
        const size = 0.95 + ((k * 7 + i * 3) % 5) * 0.1;
        this.push('mata', new THREE.IcosahedronGeometry(size, 0).scale(1, 0.85, 1).rotateY(k * 1.7).translate(x, FLOOR_M + 0.35, z));
      }
    }
  }

  private plaque(): THREE.CanvasTexture {
    return canvasTexture(512, 404, (ctx) => {
      ctx.fillStyle = '#25282c';
      ctx.fillRect(0, 0, 512, 404);
      ctx.fillStyle = '#e8e6df';
      ctx.textAlign = 'center';
      ctx.font = '700 46px Arial, sans-serif';
      ctx.fillText('MIRADOR DEL', 300, 86);
      ctx.fillText('PRESIDENT', 300, 140);
      ctx.font = '700 36px Arial, sans-serif';
      ctx.fillText('LLUÍS COMPANYS I JOVER', 256, 244, 470);
      ctx.font = '700 28px Arial, sans-serif';
      ctx.fillText('CALELLA, OCTUBRE 1990', 256, 366);
      // Rombe, sense reproduir l'escut
      ctx.beginPath();
      ctx.moveTo(82, 58);
      ctx.lineTo(120, 104);
      ctx.lineTo(82, 150);
      ctx.lineTo(44, 104);
      ctx.fill();
    });
  }

  private board(): THREE.CanvasTexture {
    return canvasTexture(1024, 648, (ctx) => {
      ctx.fillStyle = '#6b2738';
      ctx.fillRect(0, 0, 1024, 648);
      ctx.fillStyle = '#c4452f';
      ctx.fillRect(512, 0, 512, 44);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 40px Arial, sans-serif';
      ctx.fillText('Espais de Memòria', 40, 62);
      ctx.font = '700 32px Arial, sans-serif';
      ctx.fillText('Lluís Companys i Jover', 40, 136);
      ctx.fillText('Defenses de costa', 548, 136);
      ctx.font = '25px Arial, sans-serif';
      ['President de la Generalitat de', 'Catalunya, afusellat a Montjuïc', 'el 15 d’octubre de 1940.', '', 'Calella li va dedicar aquest', 'mirador el 1990.'].forEach((line, k) => ctx.fillText(line, 40, 186 + k * 36));
      ['Durant la Guerra Civil, la vila', 'va reforçar la vigilància del', 'litoral per por d’un atac', 'des del mar.'].forEach((line, k) => ctx.fillText(line, 548, 186 + k * 36));
      // Dibuix esquemàtic del far on el plafó real porta fotografies
      ctx.fillStyle = '#d8c7a4';
      ctx.fillRect(548, 350, 430, 240);
      ctx.fillStyle = '#6d5a40';
      ctx.fillRect(548, 520, 430, 70);
      ctx.fillRect(740, 410, 40, 120);
      ctx.fillRect(730, 396, 60, 16);
    });
  }

  private mergeParts(): void {
    for (const [name, list] of this.parts) {
      const geometry = mergeGeometries(list);
      list.forEach((g) => g.dispose());
      if (!geometry) continue;
      const mesh = new THREE.Mesh(geometry, this.materials[name]);
      // El prefix fa que recuperi el color per posició, com el terreny que l'envolta
      mesh.name = `Calella_Mirador_${name}`;
      mesh.castShadow = !['sauló', 'gespa', 'asfalt', 'vorera', 'pintura', 'placa', 'faristol'].includes(name);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    this.parts.clear();
  }
}
