import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';
import { at, block, merge, Path, type Line } from './PasseigRailings';

/**
 * Passeig Manuel Puigvert, entre el Turisme i l'estació: escocells i gelosies de les quatre fileres
 * de plàtans, vorada i arbustos del parterre de la via, i bancs de fusta.
 *
 * Les posicions (public/data/passeig_garden.json) les escriu blender/passeig_arbrat.py; el terra de
 * sauló, els arbres i els fanals ja venen dins del nivell. Les mides de les peces són estimades
 * a partir de fotos.
 *
 * Rendiment: les peces d'un mateix tram van en una sola malla amb color per vèrtex.
 */

type Bench = [x: number, z: number, yaw: number, seats: 1 | 2];

interface GardenFile {
  rows: { id: string; strips: Line[]; trees: Line; benches: Bench[] }[];
  beds: Line[];
}

const TUNING = {
  chunkM: 130,
  /** Alçada (m) del sauló damunt del relleu, com al generador del nivell. */
  sandM: 0.1,
  sinkM: 0.12,
  slab: { w: 1.3, h: 0.035, hole: 0.62 },
  /** La gelosia i la vorada paren abans de cada escocell. */
  lattice: { w: 0.45, h: 0.022, tileM: 0.45 },
  kerb: { w: 0.22, h: 0.2 },
  shrub: { stepM: 1.5, edgeM: 0.6, keep: 0.85, min: 0.32, max: 0.62 },
};

const COLOR = {
  slab: 0xa9a69c,
  hole: 0x5d4a35,
  kerb: 0xbdb29c,
  wood: 0x8c4b2e,
  iron: 0x8d9092,
  shrubs: [0x4c6f3c, 0x5f8447, 0x3f5f38, 0x7d9150],
  flower: 0xb9606c,
};

interface Chunk {
  flat: THREE.BufferGeometry[];
  solid: THREE.BufferGeometry[];
  lattice: { position: number[]; uv: number[] };
}

export class PasseigGarden {
  readonly group = new THREE.Group();
  private readonly painted = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true });
  private readonly lattice = latticeMaterial();
  private readonly chunks = new Map<number, Chunk>();

  constructor(private readonly loader: CalellaLoader) {
    this.group.name = 'Calella_Passeig_Jardi';
  }

  async load(url = import.meta.env.BASE_URL + 'data/passeig_garden.json'): Promise<void> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as GardenFile;
    const [single, double] = [benchGeometry(1), benchGeometry(2)];
    for (const row of data.rows) {
      for (const strip of row.strips) this.buildRow(strip, row.trees, row.id === 'A');
      for (const [x, z, yaw, seats] of row.benches) {
        this.chunk(x).solid.push((seats === 2 ? double : single).clone().applyMatrix4(at(x, this.ground(x, z), z, yaw)));
      }
    }
    for (const bed of data.beds) this.plantBed(bed);
    for (const c of this.chunks.values()) {
      if (c.flat.length) this.add('Calella_Passeig_Escocells', merge(c.flat), this.painted, false);
      if (c.solid.length) this.add('Calella_Passeig_Bancs_i_Plantes', merge(c.solid), this.painted, true);
      if (c.lattice.position.length) this.add('Calella_Passeig_Gelosies', latticeGeometry(c.lattice), this.lattice, false);
    }
    this.chunks.clear();
  }

  private ground(x: number, z: number): number {
    return this.loader.getGroundHeight(x, z) + TUNING.sandM;
  }

  private chunk(x: number): Chunk {
    const key = Math.floor(x / TUNING.chunkM);
    let c = this.chunks.get(key);
    if (!c) this.chunks.set(key, (c = { flat: [], solid: [], lattice: { position: [], uv: [] } }));
    return c;
  }

  private add(name: string, geometry: THREE.BufferGeometry, material: THREE.Material, castShadow: boolean): void {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  /** Escocells als arbres i, entremig, gelosia (o vorada de pedra a la filera del parterre). */
  private buildRow(strip: Line, trees: Line, kerb: boolean): void {
    const { slab } = TUNING;
    const path = new Path(strip);
    const stops: number[] = [];
    for (const [x, z] of trees) {
      const d = nearest(strip, path.at, x, z);
      if (d === null) continue;
      stops.push(d);
      const { yaw } = path.sample(d);
      const m = at(x, this.ground(x, z), z, yaw);
      const c = this.chunk(x);
      c.flat.push(paint(block(slab.w, slab.h + TUNING.sinkM, slab.w, -TUNING.sinkM), COLOR.slab).applyMatrix4(m));
      c.flat.push(paint(new THREE.PlaneGeometry(slab.hole, slab.hole).rotateX(-Math.PI / 2).translate(0, slab.h + 0.012, 0), COLOR.hole).applyMatrix4(m));
    }
    stops.sort((a, b) => a - b);
    const half = slab.w / 2;
    let from = 0;
    for (const d of [...stops, path.length + half]) {
      const to = Math.min(path.length, d - half);
      if (to - from > 0.3) this.buildLink(path, from, to, kerb);
      from = d + half;
    }
  }

  private buildLink(path: Path, from: number, to: number, kerb: boolean): void {
    const n = Math.max(1, Math.ceil((to - from) / 3));
    for (let i = 0; i < n; i++) {
      const a = path.sample(from + ((to - from) * i) / n);
      const b = path.sample(from + ((to - from) * (i + 1)) / n);
      const [dx, dz] = [b.x - a.x, b.z - a.z];
      const len = Math.hypot(dx, dz);
      const [ya, yb] = [this.ground(a.x, a.z), this.ground(b.x, b.z)];
      const c = this.chunk(a.x);
      if (kerb) {
        const { w, h } = TUNING.kerb;
        // Cada tros s'inclina amb el pendent; les juntes es veuen, com a la pedra
        const m = new THREE.Matrix4().set(
          dx, 0, -dz / len, (a.x + b.x) / 2,
          yb - ya, 1, 0, (ya + yb) / 2,
          dz, 0, dx / len, (a.z + b.z) / 2,
          0, 0, 0, 1
        );
        c.solid.push(paint(block(1 - 0.02 / len, h + TUNING.sinkM, w, -TUNING.sinkM), COLOR.kerb).applyMatrix4(m));
        continue;
      }
      const { w, h, tileM } = TUNING.lattice;
      const [nx, nz] = [((-dz / len) * w) / 2, ((dx / len) * w) / 2];
      const p = [
        [a.x - nx, ya + h, a.z - nz],
        [b.x - nx, yb + h, b.z - nz],
        [b.x + nx, yb + h, b.z + nz],
        [a.x + nx, ya + h, a.z + nz],
      ];
      // Un nombre enter de peces per tros, perquè el dibuix no es talli
      const u = Math.max(1, Math.round(len / tileM));
      c.lattice.position.push(...p[0], ...p[2], ...p[1], ...p[0], ...p[3], ...p[2]);
      c.lattice.uv.push(0, 0, u, 1, u, 0, 0, 0, 0, 1, u, 1);
    }
  }

  /** Arbustos baixos repartits pel parterre, sempre iguals d'una partida a l'altra. */
  private plantBed(bed: Line): void {
    const T = TUNING.shrub;
    const [xs, zs] = [bed.map((p) => p[0]), bed.map((p) => p[1])];
    const random = seeded(1925);
    for (let gx = Math.min(...xs); gx < Math.max(...xs); gx += T.stepM) {
      for (let gz = Math.min(...zs); gz < Math.max(...zs); gz += T.stepM) {
        const [x, z] = [gx + random() * T.stepM, gz + random() * T.stepM];
        const [keep, size, tone] = [random(), T.min + random() * (T.max - T.min), random()];
        if (keep > T.keep || !inside(bed, x, z) || edgeDistance(bed, x, z) < T.edgeM) continue;
        const color = tone > 0.93 ? COLOR.flower : COLOR.shrubs[Math.floor(tone * COLOR.shrubs.length)];
        const bush = new THREE.IcosahedronGeometry(size, 0).scale(1.15, 0.85, 1).translate(0, size * 0.55, 0);
        this.chunk(x).solid.push(paint(bush, color).applyMatrix4(at(x, this.ground(x, z), z, tone * 40)));
      }
    }
  }
}

export function paint(geometry: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const color = new THREE.Color(hex);
  const count = geometry.getAttribute('position').count;
  const data = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) color.toArray(data, i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(data, 3));
  return geometry;
}

/** Banc de llistons de fusta amb potes i braços de ferro gris; el doble en són dos d'esquena. */
function benchGeometry(seats: 1 | 2): THREE.BufferGeometry {
  const length = 1.8;
  const wood = (w: number, h: number, d: number, x: number, y: number, z: number, tilt = 0) =>
    paint(new THREE.BoxGeometry(w, h, d).rotateX(tilt).translate(x, y, z), COLOR.wood);
  const iron = (w: number, h: number, d: number, x: number, y: number, z: number, tilt = 0) =>
    paint(new THREE.BoxGeometry(w, h, d).rotateX(tilt).translate(x, y, z), COLOR.iron);
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) parts.push(wood(length, 0.035, 0.09, 0, 0.44, 0.16 + i * 0.112));
  for (let i = 0; i < 3; i++) parts.push(wood(length, 0.095, 0.03, 0, 0.56 + i * 0.125, 0.085 - i * 0.022, -0.17));
  for (const x of [-0.78, 0.78]) {
    parts.push(
      iron(0.05, 0.86, 0.05, x, 0.42, 0.06, -0.12),
      iron(0.05, 0.62, 0.05, x, 0.31, 0.5),
      iron(0.05, 0.04, 0.44, x, 0.4, 0.29),
      iron(0.06, 0.035, 0.5, x, 0.63, 0.28)
    );
  }
  const one = merge(parts);
  if (seats === 1) return one;
  return merge([one, one.clone().rotateY(Math.PI)]);
}

function latticeGeometry(data: Chunk['lattice']): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(data.uv, 2));
  geometry.computeVertexNormals();
  return geometry;
}

/** Gelosia prefabricada de color terrós: quadrícula de forats plens de terra. */
function latticeMaterial(): THREE.MeshStandardMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#9c6448';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#5b412f';
  for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) ctx.fillRect(i * 32 + 7, k * 32 + 7, 18, 18);
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map, roughness: 0.95 });
}

/** Distància al llarg de la línia del punt més proper, o null si l'arbre és d'un altre tros. */
function nearest(line: Line, at: readonly number[], x: number, z: number): number | null {
  let best = { d: 0, gap: Infinity };
  for (let i = 1; i < line.length; i++) {
    const { t, gap } = toSegment(line[i - 1], line[i], x, z);
    if (gap < best.gap) best = { d: at[i - 1] + (at[i] - at[i - 1]) * t, gap };
  }
  return best.gap < 0.8 ? best.d : null;
}

function toSegment([ax, az]: Line[number], [bx, bz]: Line[number], x: number, z: number): { t: number; gap: number } {
  const [dx, dz] = [bx - ax, bz - az];
  const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return { t, gap: Math.hypot(ax + dx * t - x, az + dz * t - z) };
}

function inside(ring: Line, x: number, z: number): boolean {
  let odd = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [[ax, az], [bx, bz]] = [ring[i], ring[j]];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) odd = !odd;
  }
  return odd;
}

function edgeDistance(ring: Line, x: number, z: number): number {
  return Math.min(...ring.map((p, i) => toSegment(ring[(i || ring.length) - 1], p, x, z).gap));
}

export function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}
