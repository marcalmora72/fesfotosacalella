import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CalellaLoader } from '../CalellaLoader';
import { registerNightEmissive } from '../style/LowPolyStyle';

/**
 * Passeig Manuel Puigvert: la balustrada antiga (Jeroni Martorell, 1925), al cantó de mar, i les
 * dues tanques de la via del tren: barana de ferro verd sobre muret al cantó dels carrers i malla
 * verda al cantó del passeig.
 *
 * El traçat (public/data/passeig_railings.json) el genera blender/passeig_puigvert.py, que també en
 * treu les col·lisions. Les tanques de la resta del terme, del túnel del Capaspre a Pineda, són a
 * public/data/rail_fences.json (blender/tanques_via.py), i la col·lisió s'hi posa en carregar.
 * Les mides surten de les fotos de la fitxa 96403 dels Mapes de Patrimoni Cultural de la Diputació
 * de Barcelona: són estimades, no amidades.
 *
 * Rendiment: tot va per trams (el que queda fora de camp no es dibuixa); el que es repeteix és
 * InstancedMesh i, de lluny, es canvia per una versió senzilla.
 */

type Node = [x: number, z: number, kind: 'L' | 'V' | ''];
export type Line = [x: number, z: number][];

interface RailingsFile {
  balustrade: Node[][];
  street: Line[];
  passeig: Line[];
}

/** Tanques fora del passeig, amb les franges de via que tanquen (blender/tanques_via.py). */
interface RailFencesFile {
  street: Line[];
  passeig: Line[];
  solids: Line[];
}

const TUNING = {
  /** Llargada (m) dels trams de les tanques: llargs on tot és senzill, curts on hi ha versió de prop. */
  plainChunkM: 240,
  detailChunkM: 80,
  /** Distància (m) a què es passa a la versió senzilla. */
  lodM: 55,
  /** Quant s'enfonsa a terra (m), perquè no es vegi aire en els desnivells. */
  sinkM: 0.2,
  /** El paviment va una mica per damunt del relleu (m). */
  pavingM: 0.08,
  baluster: { stepM: 0.3, y0: 0.12, y1: 0.62 },
  rail: { bottomH: 0.12, topY: 0.62, topH: 0.13, w: 0.34 },
  pedestal: { w: 0.58, capW: 0.82, h: 1.05 },
  /** Distància mínima (m) entre pilastres perquè n'hi hagi una de llisa al mig. */
  midPilasterMinM: 7,
  street: { stepM: 1.2, wallH: 0.35, wallW: 0.3, height: 1.1 },
  mesh: { stepM: 2.5, height: 1.9 },
  stone: 0xcfb78f,
  wall: 0xd9c8a4,
  green: 0x1f4a33,
  meshGreen: 0x2f6b45,
  iron: 0x1d1b19,
  glass: 0xffe7c2,
  glow: 0xffb066,
};

export class PasseigRailings {
  readonly group = new THREE.Group();
  /** Centre de cada llanterna de la balustrada, amb el terra a sota (per a la llum de nit). */
  readonly bulbs: { bulb: THREE.Vector3; groundY: number }[] = [];

  private readonly stone = new THREE.MeshStandardMaterial({ color: TUNING.stone, roughness: 0.95 });
  private readonly wall = new THREE.MeshStandardMaterial({ color: TUNING.wall, roughness: 0.95 });
  private readonly green = new THREE.MeshStandardMaterial({ color: TUNING.green, roughness: 0.6, metalness: 0.2 });
  private readonly iron = new THREE.MeshStandardMaterial({ color: TUNING.iron, roughness: 0.55, metalness: 0.45 });
  private readonly glass = new THREE.MeshStandardMaterial({ color: TUNING.glass, emissive: TUNING.glow, roughness: 0.25 });
  private readonly wire = wireMaterial();

  constructor(private readonly loader: CalellaLoader) {
    this.group.name = 'Calella_Passeig_Tanques';
    registerNightEmissive(this.glass, { dusk: 1.6, night: 2.6 });
  }

  async load(): Promise<void> {
    const [data, rest] = await Promise.all([
      fetchData<RailingsFile>('passeig_railings.json'),
      // Sense aquest fitxer el passeig ha de sortir igualment
      fetchData<RailFencesFile>('rail_fences.json').catch((err) => {
        console.warn('No s\'han pogut carregar les tanques de la via fora del passeig:', err);
        return { street: [], passeig: [], solids: [] } as RailFencesFile;
      }),
    ]);
    this.buildBalustrade(data.balustrade);
    for (const line of [...data.street, ...rest.street]) this.buildStreetFence(line);
    for (const line of [...data.passeig, ...rest.passeig]) for (const part of split(line, TUNING.plainChunkM)) this.buildMeshFence(part);
    for (const solid of rest.solids) this.loader.addSolidFootprint(solid);
  }

  private ground(x: number, z: number): number {
    return this.loader.getGroundHeight(x, z) + TUNING.pavingM;
  }

  // ---------- Balustrada ----------

  private buildBalustrade(runs: Node[][]): void {
    const T = TUNING;
    const near = turned(BALUSTER, 8);
    const far = new THREE.CylinderGeometry(0.075, 0.095, T.baluster.y1 - T.baluster.y0, 4, 1, true);
    far.translate(0, (T.baluster.y0 + T.baluster.y1) / 2, 0);
    const vase = vaseGeometry();
    const post = lampPostGeometry();
    const iron: THREE.BufferGeometry[] = [];
    const glass: THREE.BufferGeometry[] = [];
    const lantern = lanternGeometry();

    for (const run of runs) {
      const solid: THREE.BufferGeometry[] = [];
      const balusters: THREE.Matrix4[] = [];
      const place = (geometry: THREE.BufferGeometry, x: number, z: number, yaw: number) =>
        geometry.clone().applyMatrix4(at(x, this.ground(x, z), z, yaw));

      // Pilastres: les principals (fanal o gerro) i una de llisa al mig de cada tram llarg
      const line: Line = run.map(([x, z]) => [x, z]);
      const path = new Path(line);
      const mains = run.flatMap((n, i) => (n[2] ? [{ d: path.at[i], kind: n[2] }] : []));
      const stops: { d: number; half: number }[] = [];
      mains.forEach(({ d, kind }, i) => {
        const { x, z, yaw } = path.sample(d);
        solid.push(place(pedestalGeometry(), x, z, yaw), place(kind === 'L' ? post : vase, x, z, yaw));
        stops.push({ d, half: T.pedestal.w / 2 });
        if (kind === 'L') {
          iron.push(place(lantern.iron, x, z, yaw));
          glass.push(place(lantern.glass, x, z, yaw));
          const groundY = this.ground(x, z);
          this.bulbs.push({ bulb: new THREE.Vector3(x, groundY + 3.35, z), groundY });
        }
        const next = mains[i + 1];
        if (next && next.d - d > T.midPilasterMinM) {
          const mid = path.sample((d + next.d) / 2);
          solid.push(place(block(0.36, T.rail.topY + T.sinkM, 0.36, -T.sinkM), mid.x, mid.z, mid.yaw));
          stops.push({ d: (d + next.d) / 2, half: 0.18 });
        }
      });

      const dense = path.dense(2.5);
      solid.push(this.sweep(dense, T.rail.w, -T.sinkM, T.rail.bottomH));
      solid.push(this.sweep(dense, T.rail.w, T.rail.topY, T.rail.topY + T.rail.topH));

      stops.sort((a, b) => a.d - b.d);
      for (let i = 0; i + 1 < stops.length; i++) {
        const from = stops[i].d + stops[i].half;
        const len = stops[i + 1].d - stops[i + 1].half - from;
        const count = Math.max(1, Math.round(len / T.baluster.stepM) - 1);
        for (let k = 1; k <= count; k++) {
          const { x, z, yaw } = path.sample(from + (len * k) / (count + 1));
          balusters.push(at(x, this.ground(x, z), z, yaw));
        }
      }
      this.addMesh('Calella_Passeig_Balustrada', merge(solid), this.stone);
      this.addInstances('Calella_Passeig_Balustres', near, far, this.stone, balusters);
    }
    // Ferro i vidre dels 27 fanals: dues malles per a tot el passeig
    this.addMesh('Passeig_Llanternes', merge(iron), this.iron);
    this.addMesh('Passeig_Llanternes_Vidre', merge(glass), this.glass, false);
  }

  // ---------- Tanques de la via ----------

  /** Barana de ferro verd: muntants dobles en forma d'U del revés, tres travessers i barrots curts. */
  private buildStreetFence(line: Line): void {
    const T = TUNING.street;
    for (const part of split(line, TUNING.plainChunkM)) {
      this.addMesh('Calella_Tanca_Via_Muret', this.sweep(new Path(part).dense(3), T.wallW, -TUNING.sinkM, T.wallH), this.wall);
    }
    const [near, far] = streetModule();
    for (const part of split(line, TUNING.detailChunkM)) {
      this.addInstances('Calella_Tanca_Via_Barana', near, far, this.green, this.modules(new Path(part), T.stepM, T.wallH));
    }
  }

  /** Malla electrosoldada verda entre pals. */
  private buildMeshFence(line: Line): void {
    const T = TUNING.mesh;
    const path = new Path(line);
    // El mòdul fa 1 m d'ample i s'estira fins al pas entre pals: l'amplada del pal ja hi compta
    const post = block(0.06 / T.stepM, T.height + 0.05, 0.06, 0).translate(-0.5, 0, 0);
    const near = merge([post, block(1, 0.035, 0.035, T.height - 0.04)]);
    this.addInstances('Calella_Tanca_Passeig_Pals', near, near, this.green, this.modules(path, T.stepM, 0));

    const points = path.dense(T.stepM);
    const position: number[] = [];
    const uv: number[] = [];
    let run = 0;
    for (let i = 0; i + 1 < points.length; i++) {
      const [ax, az] = points[i];
      const [bx, bz] = points[i + 1];
      const ay = this.ground(ax, az) + 0.04;
      const by = this.ground(bx, bz) + 0.04;
      const len = Math.hypot(bx - ax, bz - az);
      const h = T.height - 0.08;
      position.push(ax, ay, az, bx, by, bz, bx, by + h, bz, ax, ay, az, bx, by + h, bz, ax, ay + h, az);
      const [u0, u1, v] = [run / WIRE_TILE_M, (run + len) / WIRE_TILE_M, h / WIRE_TILE_M];
      uv.push(u0, 0, u1, 0, u1, v, u0, 0, u1, v, u0, v);
      run += len;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.computeVertexNormals();
    this.addMesh('Calella_Tanca_Passeig_Malla', geometry, this.wire, false);
  }

  /** Mòduls d'1 m estirats fins a omplir la línia, inclinats amb el pendent (els muntants queden drets). */
  private modules(path: Path, stepM: number, baseY: number): THREE.Matrix4[] {
    const count = Math.max(1, Math.round(path.length / stepM));
    const out: THREE.Matrix4[] = [];
    for (let i = 0; i < count; i++) {
      const a = path.sample((path.length * i) / count);
      const b = path.sample((path.length * (i + 1)) / count);
      const ya = this.ground(a.x, a.z) + baseY;
      const yb = this.ground(b.x, b.z) + baseY;
      const [dx, dz] = [b.x - a.x, b.z - a.z];
      const len = Math.hypot(dx, dz) || 1;
      out.push(
        new THREE.Matrix4().set(
          dx, 0, -dz / len, (a.x + b.x) / 2,
          yb - ya, 1, 0, (ya + yb) / 2,
          dz, 0, dx / len, (a.z + b.z) / 2,
          0, 0, 0, 1
        )
      );
    }
    return out;
  }

  // ---------- Peces ----------

  private addMesh(name: string, geometry: THREE.BufferGeometry, material: THREE.Material, castShadow = true): void {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = castShadow;
    this.group.add(mesh);
  }

  private addInstances(
    name: string,
    near: THREE.BufferGeometry,
    far: THREE.BufferGeometry,
    material: THREE.Material,
    matrices: THREE.Matrix4[]
  ): void {
    if (matrices.length === 0) return;
    const centre = new THREE.Vector3();
    for (const m of matrices) centre.add(new THREE.Vector3().setFromMatrixPosition(m));
    centre.divideScalar(matrices.length);
    const lod = new THREE.LOD();
    lod.position.copy(centre);
    const toLocal = new THREE.Matrix4().makeTranslation(-centre.x, -centre.y, -centre.z);
    const local = new THREE.Matrix4();
    const level = (geometry: THREE.BufferGeometry) => {
      const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
      mesh.name = name;
      matrices.forEach((m, i) => mesh.setMatrixAt(i, local.multiplyMatrices(toLocal, m)));
      mesh.computeBoundingSphere();
      mesh.castShadow = mesh.receiveShadow = true;
      return mesh;
    };
    lod.addLevel(level(near), 0);
    if (far !== near) lod.addLevel(level(far), TUNING.lodM);
    this.group.add(lod);
  }

  /** Perfil rectangular que segueix la línia i el terreny, amb les cantonades a biaix. */
  private sweep(points: Line, width: number, y0: number, y1: number): THREE.BufferGeometry {
    const rings = points.map(([x, z], i) => {
      const [px, pz] = points[Math.max(0, i - 1)];
      const [qx, qz] = points[Math.min(points.length - 1, i + 1)];
      const len = Math.hypot(qx - px, qz - pz) || 1;
      const [nx, nz] = [(-(qz - pz) / len) * (width / 2), ((qx - px) / len) * (width / 2)];
      const g = this.ground(x, z);
      return [
        [x - nx, g + y0, z - nz],
        [x - nx, g + y1, z - nz],
        [x + nx, g + y1, z + nz],
        [x + nx, g + y0, z + nz],
      ];
    });
    const out: number[] = [];
    const quad = (a: number[], b: number[], c: number[], d: number[]) => out.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let i = 0; i + 1 < rings.length; i++) {
      const [r, s] = [rings[i], rings[i + 1]];
      for (let k = 0; k < 4; k++) quad(r[k], r[(k + 1) % 4], s[(k + 1) % 4], s[k]);
    }
    const [first, last] = [rings[0], rings[rings.length - 1]];
    quad(first[3], first[2], first[1], first[0]);
    quad(last[0], last[1], last[2], last[3]);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
    geometry.computeVertexNormals();
    return geometry;
  }
}

async function fetchData<T>(file: string): Promise<T> {
  const res = await fetch(`${import.meta.env.BASE_URL}data/${file}`);
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** Línia amb distàncies: punt i orientació a qualsevol lloc del recorregut. */
export class Path {
  readonly at: number[] = [0];
  readonly length: number;

  constructor(private readonly points: Line) {
    for (let i = 1; i < points.length; i++) {
      this.at.push(this.at[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
    }
    this.length = this.at[this.at.length - 1];
  }

  /** `yaw` posa l'eix X local al llarg de la línia; als vèrtexs, la bisectriu. */
  sample(d: number): { x: number; z: number; yaw: number } {
    const point = (t: number): [number, number] => {
      const c = THREE.MathUtils.clamp(t, 0, this.length);
      let i = 1;
      while (i < this.at.length - 1 && this.at[i] < c) i++;
      const k = (c - this.at[i - 1]) / (this.at[i] - this.at[i - 1] || 1);
      const [a, b] = [this.points[i - 1], this.points[i]];
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    };
    const [x, z] = point(d);
    const [ax, az] = point(d - 0.1);
    const [bx, bz] = point(d + 0.1);
    return { x, z, yaw: Math.atan2(-(bz - az), bx - ax) };
  }

  /** Els mateixos vèrtexs i punts entremig, per seguir el pendent. */
  dense(stepM: number): Line {
    const out: Line = [this.points[0]];
    for (let i = 1; i < this.points.length; i++) {
      const [a, b] = [this.points[i - 1], this.points[i]];
      const n = Math.max(1, Math.ceil((this.at[i] - this.at[i - 1]) / stepM));
      for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
    return out;
  }
}

function split(line: Line, chunkM: number): Line[] {
  const path = new Path(line);
  const count = Math.max(1, Math.round(path.length / chunkM));
  const out: Line[] = [];
  for (let i = 0; i < count; i++) {
    const [from, to] = [(path.length * i) / count, (path.length * (i + 1)) / count];
    const [a, b] = [path.sample(from), path.sample(to)];
    out.push([[a.x, a.z], ...line.filter((_, k) => path.at[k] > from + 0.05 && path.at[k] < to - 0.05), [b.x, b.z]]);
  }
  return out;
}

export function at(x: number, y: number, z: number, yaw: number): THREE.Matrix4 {
  return new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
}

export function merge(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const ready = list.map((g) => {
    const out = g.index ? g.toNonIndexed() : g;
    out.deleteAttribute('uv');
    return out;
  });
  const merged = mergeGeometries(ready, false);
  if (!merged) throw new Error("No s'han pogut fusionar les peces del passeig");
  return merged;
}

export function block(w: number, h: number, d: number, y0: number): THREE.BufferGeometry {
  return new THREE.BoxGeometry(w, h, d).translate(0, y0 + h / 2, 0);
}

/** Tronc de piràmide de base quadrada, amb les cares paral·leles als eixos. */
function taper(wBottom: number, wTop: number, h: number, y0: number): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(wTop / Math.SQRT2, wBottom / Math.SQRT2, h, 4)
    .toNonIndexed()
    .rotateY(Math.PI / 4)
    .translate(0, y0 + h / 2, 0);
}

function turned(profile: readonly (readonly [radius: number, y: number])[], sides: number): THREE.BufferGeometry {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), sides);
}

/** Balustre: sòcol, panxa baixa, coll prim i àbac. */
const BALUSTER = [
  [0.09, 0.12],
  [0.09, 0.18],
  [0.055, 0.2],
  [0.095, 0.29],
  [0.085, 0.36],
  [0.042, 0.48],
  [0.05, 0.54],
  [0.08, 0.56],
  [0.08, 0.62],
] as const;

function pedestalGeometry(): THREE.BufferGeometry {
  const { w, capW, h } = TUNING.pedestal;
  const parts = [
    block(w + 0.12, 0.16 + TUNING.sinkM, w + 0.12, -TUNING.sinkM),
    block(w, h - 0.16 - 0.14, w, 0.16),
    block(capW - 0.1, 0.05, capW - 0.1, h - 0.14),
    block(capW, 0.09, capW, h - 0.09),
  ];
  // Marc en relleu a les dues cares llargues, que deixa el plafó enfonsat
  const [y0, y1, half] = [0.26, h - 0.24, w / 2 - 0.05];
  for (const side of [-1, 1]) {
    const z = side * (w / 2 + 0.012);
    for (const x of [-half, half]) parts.push(block(0.08, y1 - y0, 0.03, y0).translate(x, 0, z));
    for (const y of [y0, y1 - 0.08]) parts.push(block(w - 0.1, 0.08, 0.03, y).translate(0, 0, z));
  }
  return merge(parts);
}

/** Fanal de pedra: bulb estriat, fust quadrat que s'aprima i capitell. */
function lampPostGeometry(): THREE.BufferGeometry {
  const y = TUNING.pedestal.h;
  const bulb = turned(
    [
      [0.24, 0],
      [0.33, 0.1],
      [0.34, 0.24],
      [0.27, 0.42],
      [0.21, 0.5],
    ],
    24
  );
  flute(bulb, 12, 0.07);
  return merge([
    block(0.5, 0.06, 0.5, y),
    bulb.translate(0, y + 0.05, 0),
    block(0.46, 0.06, 0.46, y + 0.54),
    taper(0.38, 0.24, 1.1, y + 0.6),
    taper(0.24, 0.36, 0.07, y + 1.7),
    block(0.36, 0.05, 0.36, y + 1.77),
  ]);
}

function vaseGeometry(): THREE.BufferGeometry {
  const y = TUNING.pedestal.h;
  const cup = turned(
    [
      [0.17, 0.08],
      [0.1, 0.16],
      [0.08, 0.22],
      [0.16, 0.28],
      [0.25, 0.4],
      [0.27, 0.52],
      [0.24, 0.58],
    ],
    24
  );
  flute(cup, 12, 0.06);
  const lip = turned(
    [
      [0.24, 0.58],
      [0.33, 0.64],
      [0.33, 0.7],
      [0.22, 0.73],
      [0.22, 0.79],
      [0.13, 0.82],
      [0.12, 0.88],
      [0.05, 0.9],
      [0.07, 0.95],
      [0.0, 1.02],
    ],
    16
  );
  return merge([block(0.42, 0.08, 0.42, y), cup.translate(0, y, 0), lip.translate(0, y, 0)]);
}

/** Estries verticals: enfonsa un de cada dos vèrtexs del voltant. */
function flute(geometry: THREE.BufferGeometry, lobes: number, depth: number): void {
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const [x, z] = [position.getX(i), position.getZ(i)];
    const k = 1 - depth * (1 - Math.cos(Math.atan2(z, x) * lobes)) * 0.5;
    position.setXYZ(i, x * k, position.getY(i), z * k);
  }
  geometry.computeVertexNormals();
}

/** Llanterna de ferro de quatre vidres damunt del fanal de pedra. */
function lanternGeometry(): { iron: THREE.BufferGeometry; glass: THREE.BufferGeometry } {
  const y = 2.87;
  const iron = [taper(0.12, 0.3, 0.14, y), taper(0.54, 0.5, 0.05, y + 0.6), taper(0.52, 0.1, 0.2, y + 0.65), block(0.05, 0.09, 0.05, y + 0.83)];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const bar = block(0.03, 0.48, 0.03, 0);
      bar.applyMatrix4(new THREE.Matrix4().makeShear(0, 0, (sx * 0.09) / 0.48, (sz * 0.09) / 0.48, 0, 0));
      iron.push(bar.translate(sx * 0.15, y + 0.13, sz * 0.15));
    }
  }
  return { iron: merge(iron), glass: merge([taper(0.27, 0.45, 0.47, y + 0.135)]) };
}

/** Un mòdul (1 m, s'estira a 1,2) de la barana verda, de prop i de lluny. */
function streetModule(): [near: THREE.BufferGeometry, far: THREE.BufferGeometry] {
  const { height, stepM } = TUNING.street;
  const w = (m: number) => m / stepM; // amplades en metres reals un cop estirat
  const half = w(0.1);
  const bars = (sides: number) =>
    [0.1, 0.6, 0.75].map((y) =>
      new THREE.CylinderGeometry(0.02, 0.02, 1, sides, 1, true).toNonIndexed().rotateZ(Math.PI / 2).translate(0, y, 0)
    );
  const upright = (x: number, y0: number, y1: number, r: number, sides: number) =>
    new THREE.CylinderGeometry(r, r, y1 - y0, sides, 1, true)
      .toNonIndexed()
      .scale(w(1), 1, 1)
      .translate(x, (y0 + y1) / 2, 0);
  const post = -0.5 + half;
  const near = [...bars(4), upright(post - half, 0, height - 0.1, 0.025, 5), upright(post + half, 0, height - 0.1, 0.025, 5)];
  const arch = new THREE.TorusGeometry(0.1, 0.025, 4, 6, Math.PI).toNonIndexed().scale(w(1), 1, 1);
  near.push(arch.translate(post, height - 0.1, 0));
  for (const x of [0.02, 0.3]) near.push(upright(x, 0.1, 0.6, 0.012, 4));
  const far = [...bars(3), upright(post - half, 0, height, 0.03, 3), upright(post + half, 0, height, 0.03, 3)];
  return [merge(near), merge(far)];
}

/** Costat (m) de la rajola de textura: vuit malles d'amplada i quatre d'alçada. */
const WIRE_TILE_M = 0.4;

function wireMaterial(): THREE.MeshStandardMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  for (let i = 0; i < 8; i++) ctx.fillRect(i * 16, 0, 2, 128);
  for (let i = 0; i < 4; i++) ctx.fillRect(0, i * 32, 128, 2);
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return new THREE.MeshStandardMaterial({
    color: TUNING.meshGreen,
    map,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    roughness: 0.7,
  });
}
