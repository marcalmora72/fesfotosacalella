/**
 * Estació de Calella (R1): andana de la via 1, andana central de les vies 2 i 4, marquesines, edifici de
 * viatgers i accés des del carrer d'Anselm Clavé.
 *
 * Plantes i vies: © OpenStreetMap (public/data/station.json, blender/estacio.py). Formes i colors: mirant
 * fotografies de Wikimedia Commons, sense copiar-ne cap. PROVISIONAL: alçades (estimades), façana del
 * carrer, llargada de les marquesines i posició exacta de bancs i rètols. L'interior no es visita i a
 * l'andana central no s'hi arriba: el pas de sota les vies encara no hi és.
 *
 * Dos sistemes de mides: (x, z) del joc i (u, v) de l'edifici, amb u al llarg de la via cap a Blanes i v
 * cap al carrer, des de la cantonada de l'edifici que toca l'andana.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CalellaLoader } from '../CalellaLoader';
import { registerNightEmissive } from '../style/LowPolyStyle';
import { PLATFORM_EDGE_M } from './RodaliesTrain';

type P2 = [number, number];
type P3 = [number, number, number];

interface StationFile {
  tracks: Record<'1' | '2' | '4', P2[]>;
  side: P2[];
  island: P2[];
}

const T = {
  /** Andana per damunt del cap del carril. */
  platformM: 0.76,
  railOverGroundM: 0.45,
  /** Edifici: mides de la planta i gruixos. */
  len: 38.17,
  depth: 11.7,
  /** La paret de vidre de l'andana queda sota el voladís. */
  glassV: 3.5,
  wallM: 3.55,
  slabM: 0.42,
  bayM: 3.8,
  /** Accés: replà al costat de l'edifici, rampa i escales. */
  landingU: -5,
  rampU: -19,
  rampV: [7.6, 9.8] as P2,
  stairV: [4.6, 6.9] as P2,
  steps: 7,
  stepRunM: 0.36,
  forecourtU: -26,
  /** Marquesines. */
  roofM: 3.75,
  frameM: 7.5,
};

const PAINT = {
  cream: 0xe9dcc0,
  ochre: 0xc79a5b,
  eave: 0xf1f0ea,
  frame: 0x2c3137,
  steel: 0x3b4a57,
  roof: 0xd5d9da,
  concrete: 0xb9b5ab,
  coping: 0xecebe4,
  line: 0x33363a,
  tactile: 0xa7a49b,
  yellow: 0xe3b52b,
  orange: 0xee6a1f,
  wood: 0x8a5a36,
  dark: 0x1a1c1f,
  pane: 0x3a4850,
  rail: 0x9aa3a8,
};

/** Capses i cintes amb color de vèrtex, unides en una sola malla. */
class Kit {
  private readonly parts: THREE.BufferGeometry[] = [];

  add(g: THREE.BufferGeometry, color: number): void {
    const geo = g.index ? g.toNonIndexed() : g;
    geo.deleteAttribute('uv');
    const c = new THREE.Color(color);
    const n = geo.getAttribute('position').count;
    const data = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) data.set([c.r, c.g, c.b], i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(data, 3));
    this.parts.push(geo);
  }

  quad(color: number, a: P3, b: P3, c: P3, d: P3): void {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
    g.computeVertexNormals();
    this.add(g, color);
  }

  build(): THREE.BufferGeometry | null {
    return this.parts.length ? mergeGeometries(this.parts) : null;
  }
}

function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, repeat = false): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Terra de l'andana: panot gris de 40 cm amb petites diferències de to. */
function paverTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (ctx) => {
    let seed = 7;
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        seed = (seed * 16807) % 2147483647;
        const l = 168 + (seed % 15);
        ctx.fillStyle = `rgb(${l},${l - 3},${l - 9})`;
        ctx.fillRect(i * 64, j * 64, 64, 64);
        ctx.strokeStyle = 'rgba(90,88,82,0.5)';
        ctx.lineWidth = 2;
        ctx.strokeRect(i * 64, j * 64, 64, 64);
      }
    }
  }, true);
}

export class TrainStation {
  readonly group = new THREE.Group();
  private readonly loader: CalellaLoader;
  private readonly kit = new Kit();
  private readonly glass = new Kit();
  private readonly glow = new Kit();
  private readonly signs: { geo: THREE.BufferGeometry; cell: number }[] = [];
  private readonly eu = new THREE.Vector2();
  private readonly ev = new THREE.Vector2();
  private origin: P2 = [0, 0];
  /** Cota de l'andana (m). La via és plana a l'estació: una sola cota per a tot. */
  private top = 0;

  constructor(loader: CalellaLoader) {
    this.loader = loader;
    this.group.name = 'Calella_Train_Station';
  }

  async load(): Promise<void> {
    const res = await fetch(`${import.meta.env.BASE_URL}data/station.json`);
    if (!res.ok) throw new Error(`station.json: ${res.status}`);
    this.build((await res.json()) as StationFile);
  }

  private build(file: StationFile): void {
    // Cantonades de la planta que toquen l'andana (OSM): la de ponent i la de llevant
    const sw: P2 = [618.4, -88.7];
    const ne: P2 = [653.5, -104.3];
    this.origin = sw;
    this.eu.set(ne[0] - sw[0], ne[1] - sw[1]).normalize();
    this.ev.set(this.eu.y, -this.eu.x);
    const mid = this.at(T.len / 2, -2);
    this.top = this.loader.terrainHeight(mid[0], mid[1]) + T.railOverGroundM + T.platformM;

    this.platform(file.side, [file.tracks['1']], this.stairWell(-46, 0.4));
    this.platform(file.island, [file.tracks['2'], file.tracks['4']], this.stairWell(-28, -12.2));
    this.access();
    this.building();
    this.canopy(T.len + 2, T.len + 47, 0.5, 4.6);
    this.canopy(-22, T.len + 40, -14.2, -8.8);
    this.furnish();
    this.finish();
  }

  // ── Mides ────────────────────────────────────────────────────────────

  private at(u: number, v: number): P2 {
    return [this.origin[0] + this.eu.x * u + this.ev.x * v, this.origin[1] + this.eu.y * u + this.ev.y * v];
  }

  /** Punt (u, alçada sobre l'andana, v). */
  private p(u: number, h: number, v: number): P3 {
    const [x, z] = this.at(u, v);
    return [x, this.top + h, z];
  }

  private rectangle(u0: number, u1: number, v0: number, v1: number): P2[] {
    return [this.at(u0, v0), this.at(u1, v0), this.at(u1, v1), this.at(u0, v1)];
  }

  /** Capsa alineada amb l'edifici: intervals en u, alçada i v. */
  private box(color: number, u: P2, h: P2, v: P2, kit = this.kit): void {
    const g = new THREE.BoxGeometry(u[1] - u[0], h[1] - h[0], v[1] - v[0]);
    this.place(g, (u[0] + u[1]) / 2, (h[0] + h[1]) / 2, (v[0] + v[1]) / 2);
    kit.add(g, color);
  }

  private place(g: THREE.BufferGeometry, u: number, h: number, v: number): void {
    // u, amunt i v formen una base orientada: gira la geometria i la porta a lloc
    const basis = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(this.eu.x, 0, this.eu.y),
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(-this.ev.x, 0, -this.ev.y)
    );
    g.applyMatrix4(basis);
    g.translate(...this.p(u, h, v));
  }

  private bar(color: number, a: P3, b: P3, r: number): void {
    const from = new THREE.Vector3(...a);
    const dir = new THREE.Vector3(...b).sub(from);
    const g = new THREE.CylinderGeometry(r, r, dir.length(), 6);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()));
    g.translate(from.x + dir.x / 2, from.y + dir.y / 2, from.z + dir.z / 2);
    this.kit.add(g, color);
  }

  // ── Andanes ──────────────────────────────────────────────────────────

  private readonly paved: THREE.BufferGeometry[] = [];

  /** Forat de les escales del pas de sota: dona el rectangle i en fa els graons i la barana de vidre. */
  private stairWell(u0: number, v0: number): P2[] {
    const [u1, v1] = [u0 + 4.6, v0 + 1.7];
    const deep = -1.15;
    for (let i = 0; i < 5; i++) this.box(PAINT.concrete, [u0 + i * 0.36, u0 + (i + 1) * 0.36], [deep, -0.19 * (i + 1)], [v0, v1]);
    this.box(PAINT.dark, [u0 + 1.8, u1], [deep - 0.1, deep], [v0, v1]);
    this.box(PAINT.concrete, [u0, u1], [deep, 0], [v0 - 0.02, v0]);
    this.box(PAINT.concrete, [u0, u1], [deep, 0], [v1, v1 + 0.02]);
    this.box(PAINT.dark, [u1 - 0.02, u1], [deep, 0], [v0, v1]);
    for (const v of [v0 - 0.06, v1 + 0.06]) {
      this.box(PAINT.steel, [u0, u1], [0.98, 1.04], [v - 0.03, v + 0.03]);
      this.box(PAINT.eave, [u0, u1], [0.12, 0.96], [v - 0.012, v + 0.012], this.glass);
      for (let u = u0; u <= u1 + 0.01; u += (u1 - u0) / 4) this.box(PAINT.steel, [u - 0.03, u + 0.03], [0, 1], [v - 0.03, v + 0.03]);
    }
    this.box(PAINT.steel, [u1, u1 + 0.06], [0, 1.04], [v0 - 0.06, v1 + 0.06]);
    const hole = this.rectangle(u0, u1, v0, v1);
    this.loader.addSolidFootprint(this.rectangle(u0, u1 + 0.1, v0 - 0.1, v1 + 0.1));
    return hole;
  }

  private platform(outline: P2[], tracks: P2[][], hole: P2[]): void {
    const ring = outline.slice(0, -1);
    const inside = (x: number, z: number): boolean => {
      let hit = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [a, b] = [ring[i], ring[j]];
        if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
      }
      return hit;
    };
    const vec = (r: P2[]): THREE.Vector2[] => r.map(([x, z]) => new THREE.Vector2(x, z));
    const contour = vec(ring);
    if (!THREE.ShapeUtils.isClockWise(contour)) contour.reverse();
    const well = vec(hole);
    if (THREE.ShapeUtils.isClockWise(well)) well.reverse();
    const verts = [...contour, ...well];
    const pos: number[] = [];
    const uv: number[] = [];
    for (const tri of THREE.ShapeUtils.triangulateShape(contour, [well])) {
      const [a, b, c] = tri.map((i) => verts[i]);
      const up = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) < 0;
      for (const q of up ? [a, b, c] : [a, c, b]) {
        pos.push(q.x, this.top, q.y);
        const du = (q.x - this.origin[0]) * this.eu.x + (q.y - this.origin[1]) * this.eu.y;
        const dv = (q.x - this.origin[0]) * this.ev.x + (q.y - this.origin[1]) * this.ev.y;
        uv.push(du / 1.6, dv / 1.6);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    this.paved.push(g);

    // Cantells de formigó fins al balast
    for (let i = 0; i < contour.length; i++) {
      const [a, b] = [contour[i], contour[(i + 1) % contour.length]];
      const low = this.top - 1.35;
      this.kit.quad(PAINT.concrete, [a.x, low, a.y], [b.x, low, b.y], [b.x, this.top, b.y], [a.x, this.top, a.y]);
      this.kit.quad(PAINT.concrete, [b.x, low, b.y], [a.x, low, a.y], [a.x, this.top, a.y], [b.x, this.top, b.y]);
    }
    for (const track of tracks) this.edgeBands(track, inside);
    this.loader.addWalkable(ring, () => this.top);
  }

  /** Vora blanca amb dos filets, franja de botons i ratlla groga, paral·leles a la via. */
  private edgeBands(track: P2[], inside: (x: number, z: number) => boolean): void {
    const bands: [number, number, number, number][] = [
      [0, 0.42, 0.02, PAINT.coping], [0.1, 0.13, 0.024, PAINT.line], [0.2, 0.23, 0.024, PAINT.line],
      [0.5, 0.9, 0.02, PAINT.tactile], [0.98, 1.08, 0.02, PAINT.yellow],
    ];
    const samples: { x: number; z: number; nx: number; nz: number }[] = [];
    for (let i = 1; i < track.length; i++) {
      const [a, b] = [track[i - 1], track[i]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.max(1, Math.round(len / 2));
      for (let k = i === 1 ? 0 : 1; k <= n; k++) {
        samples.push({
          x: a[0] + ((b[0] - a[0]) * k) / n, z: a[1] + ((b[1] - a[1]) * k) / n,
          nx: -(b[1] - a[1]) / len, nz: (b[0] - a[0]) / len,
        });
      }
    }
    for (const side of [-1, 1]) {
      const at = (s: (typeof samples)[number], d: number): P2 => [s.x + s.nx * side * d, s.z + s.nz * side * d];
      for (let i = 1; i < samples.length; i++) {
        const [a, b] = [samples[i - 1], samples[i]];
        if (!inside(...at(a, PLATFORM_EDGE_M + 0.6)) || !inside(...at(b, PLATFORM_EDGE_M + 0.6))) continue;
        for (const [d0, d1, h, color] of bands) {
          const c = [at(a, PLATFORM_EDGE_M + d0), at(b, PLATFORM_EDGE_M + d0), at(b, PLATFORM_EDGE_M + d1), at(a, PLATFORM_EDGE_M + d1)];
          const q = c.map(([x, z]) => [x, this.top + h, z] as P3);
          if (side === 1) this.kit.quad(color, q[3], q[2], q[1], q[0]);
          else this.kit.quad(color, q[0], q[1], q[2], q[3]);
        }
      }
    }
  }

  // ── Accés des del carrer ─────────────────────────────────────────────

  private access(): void {
    const street = this.at(T.rampU, 10);
    const low = this.loader.terrainHeight(street[0], street[1]) + 0.32 - this.top;
    const { landingU: L, rampU: R, rampV, stairV, depth } = T;
    // Esplanada fins a la vorera
    const court = this.rectangle(T.forecourtU, 0, 3.2, depth + 2.2);
    const q = court.map(([x, z]) => [x, this.top + low, z] as P3);
    this.pave([q[0], q[1], q[2], q[3]]);
    this.loader.addWalkable(court, () => this.top + low);

    // Replà a la cota de l'andana
    this.box(PAINT.concrete, [L, 0], [low - 0.6, -0.01], [2.6, depth]);
    this.pave([this.p(L, 0, 2.6), this.p(0, 0, 2.6), this.p(0, 0, depth), this.p(L, 0, depth)]);
    this.loader.addWalkable(this.rectangle(L - 0.01, 0.05, 2.4, depth), () => this.top);

    // Rampa
    const alongU = (x: number, z: number): number => (x - this.origin[0]) * this.eu.x + (z - this.origin[1]) * this.eu.y;
    const rampH = (u: number): number => THREE.MathUtils.clamp(THREE.MathUtils.mapLinear(u, R, L, low, 0), low, 0);
    this.pave([this.p(R, low + 0.01, rampV[0]), this.p(L, 0, rampV[0]), this.p(L, 0, rampV[1]), this.p(R, low + 0.01, rampV[1])]);
    for (const v of rampV) {
      const face: P3[] = [this.p(R, low, v), this.p(L, low, v), this.p(L, 0, v), this.p(R, low, v)];
      this.kit.quad(PAINT.concrete, face[0], face[1], face[2], face[3]);
      this.kit.quad(PAINT.concrete, face[3], face[2], face[1], face[0]);
      this.railing((u) => rampH(u), R, L, v);
      this.loader.addSolidFootprint(this.rectangle(R, L, v - 0.12, v + 0.12));
    }
    this.loader.addWalkable(this.rectangle(R, L, rampV[0], rampV[1]), (x, z) => this.top + rampH(alongU(x, z)));

    // Escales
    const from = L - T.steps * T.stepRunM;
    const rise = -low / T.steps;
    for (let i = 0; i < T.steps; i++) {
      const u = from + i * T.stepRunM;
      this.box(PAINT.concrete, [u, L], [low - 0.3, low + rise * (i + 1) - 0.001], stairV);
      this.box(PAINT.line, [u, u + 0.05], [low + rise * (i + 1) - 0.001, low + rise * (i + 1) + 0.004], stairV);
    }
    const stairH = (u: number): number => THREE.MathUtils.clamp(THREE.MathUtils.mapLinear(u, from, L - T.stepRunM, low + rise, 0), low, 0);
    this.loader.addWalkable(this.rectangle(from, L, stairV[0], stairV[1]), (x, z) => this.top + stairH(alongU(x, z)));
    for (const v of stairV) {
      this.railing(stairH, from, L, v);
      this.loader.addSolidFootprint(this.rectangle(from, L, v - 0.1, v + 0.1));
    }
    // Barana del replà allà on no hi ha ni rampa ni escales, i entre l'esplanada i l'andana
    for (const [v0, v1] of [[2.4, stairV[0]], [stairV[1], rampV[0]], [rampV[1], depth]]) {
      this.railingAcross(L, v0, v1);
      this.loader.addSolidFootprint(this.rectangle(L - 0.12, L + 0.12, v0, v1));
    }
    this.railing(() => 0, L, 0, depth - 0.1);
    this.loader.addSolidFootprint(this.rectangle(L, 0, depth - 0.2, depth + 0.1));
    this.railing(() => 0, T.forecourtU, L, 2.9);
    this.loader.addSolidFootprint(this.rectangle(T.forecourtU - 3, L, 2.75, 3.3));
  }

  /** Barana d'acer amb plafons, seguint l'alçada `h` del terra. */
  private railing(h: (u: number) => number, u0: number, u1: number, v: number): void {
    const n = Math.max(1, Math.round((u1 - u0) / 1.6));
    for (let i = 0; i <= n; i++) {
      const u = u0 + ((u1 - u0) * i) / n;
      this.bar(PAINT.rail, this.p(u, h(u) - 0.05, v), this.p(u, h(u) + 1, v), 0.03);
      if (i === n) break;
      const w = u0 + ((u1 - u0) * (i + 1)) / n;
      this.bar(PAINT.rail, this.p(u, h(u) + 1, v), this.p(w, h(w) + 1, v), 0.035);
      this.panel([u + 0.08, h(u) + 0.14, v], [w - 0.08, h(w) + 0.14, v]);
    }
  }

  private railingAcross(u: number, v0: number, v1: number): void {
    if (v1 - v0 < 0.2) return;
    for (const v of [v0, v1]) this.bar(PAINT.rail, this.p(u, -0.05, v), this.p(u, 1, v), 0.03);
    this.bar(PAINT.rail, this.p(u, 1, v0), this.p(u, 1, v1), 0.035);
    this.panel([u, 0.14, v0 + 0.06], [u, 0.14, v1 - 0.06]);
  }

  private panel(a: P3, b: P3): void {
    const q: P3[] = [this.p(...a), this.p(...b), this.p(b[0], b[1] + 0.74, b[2]), this.p(a[0], a[1] + 0.74, a[2])];
    this.kit.quad(0xaeb5b8, q[0], q[1], q[2], q[3]);
    this.kit.quad(0xaeb5b8, q[3], q[2], q[1], q[0]);
  }

  private pave(q: P3[]): void {
    const g = new THREE.BufferGeometry();
    const order = [q[0], q[1], q[2], q[0], q[2], q[3]];
    const n = new THREE.Vector3().crossVectors(new THREE.Vector3(...q[1]).sub(new THREE.Vector3(...q[0])), new THREE.Vector3(...q[2]).sub(new THREE.Vector3(...q[0])));
    if (n.y < 0) order.reverse();
    g.setAttribute('position', new THREE.Float32BufferAttribute(order.flat(), 3));
    const uv = order.flatMap(([x, , z]) => [
      ((x - this.origin[0]) * this.eu.x + (z - this.origin[1]) * this.eu.y) / 1.6,
      ((x - this.origin[0]) * this.ev.x + (z - this.origin[1]) * this.ev.y) / 1.6,
    ]);
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    this.paved.push(g);
  }

  // ── Edifici de viatgers ──────────────────────────────────────────────

  private building(): void {
    const { len, depth, glassV: g, wallM: h, slabM, bayM } = T;
    const i = 0.3;
    const foot = -1.5;
    this.loader.addSolidFootprint(this.rectangle(0, len, g - 0.15, depth));

    // Paret del carrer i testers
    this.box(PAINT.cream, [i, len - i], [foot, h], [depth - 0.45, depth - 0.15]);
    this.box(PAINT.cream, [len - i - 0.3, len - i], [foot, h], [g, depth - 0.15]);
    this.box(PAINT.ochre, [i - 0.03, len - i + 0.03], [foot, -0.75], [g + 0.2, depth - 0.11]);
    // Coberta plana amb la vora blanca que surt cap a l'andana
    this.box(PAINT.eave, [-0.5, len + 0.5], [h, h + slabM], [0.32, depth + 0.35]);
    this.box(PAINT.frame, [-0.5, len + 0.5], [h - 0.06, h], [0.34, depth + 0.3]);
    this.box(0xb4afa4, [0, len], [h + slabM, h + slabM + 0.03], [0.8, depth]);
    this.box(PAINT.eave, [i, len - i], [h + slabM, h + slabM + 0.35], [g, g + 0.25]);
    for (const [u, w, d] of [[8, 2.2, 1.5], [15.5, 1.4, 1.4], [27, 2.6, 1.6]]) this.box(0x9b9f9f, [u, u + w], [h + slabM, h + slabM + 0.95], [6.5, 6.5 + d]);

    // Façana de l'andana: pilastres ocre i vidrieres de marc fosc
    const n = Math.round((len - 2 * i) / bayM);
    const w = (len - 2 * i) / n;
    for (let k = 0; k <= n; k++) {
      const u = i + k * w;
      this.box(PAINT.ochre, [Math.max(i, u - 0.28), Math.min(len - i, u + 0.28)], [0, h], [g - 0.12, g + 0.28]);
      if (k === n) break;
      this.glazing([u + 0.28, u + w - 0.28], g + 0.05, k % 3 === 1);
    }
    // Pilars prims sota el voladís
    for (let k = 0; k <= n; k += 2) this.bar(PAINT.steel, this.p(i + k * w, 0, 1.55), this.p(i + k * w, h, 1.55), 0.07);

    // Entrada, al tester de ponent
    this.box(PAINT.cream, [i, i + 0.3], [foot, h], [g, 5.1]);
    this.box(PAINT.cream, [i, i + 0.3], [foot, h], [9.2, depth - 0.15]);
    this.box(PAINT.cream, [i, i + 0.3], [2.65, h], [5.1, 9.2]);
    this.box(PAINT.frame, [i + 0.1, i + 0.16], [0, 2.65], [5.1, 9.2]);
    for (let k = 0; k < 4; k++) {
      const v = 5.1 + k * 1.025;
      this.box(PAINT.pane, [i + 0.05, i + 0.1], [0.1, 2.15], [v + 0.05, v + 0.975], this.glass);
      this.box(PAINT.pane, [i + 0.05, i + 0.1], [2.22, 2.6], [v + 0.05, v + 0.975], this.glass);
      if (k === 1 || k === 2) this.box(PAINT.rail, [i, i + 0.05], [0.9, 1.35], [k === 1 ? v + 0.86 : v + 0.12, k === 1 ? v + 0.9 : v + 0.16]);
    }
    this.sign(1, [i - 0.03, 3.1, 7.15], 4.6, 0.72, 'west');

    // Finestres altes cap al carrer i rètol
    for (let k = 0; k < n; k++) {
      const u = i + k * w + w / 2;
      this.box(PAINT.frame, [u - 1.05, u + 1.05], [1.35, 2.75], [depth - 0.16, depth - 0.12]);
      for (const s of [-1, 0]) this.box(PAINT.pane, [u + s * 1 + 0.03, u + s * 1 + 0.97], [1.42, 2.68], [depth - 0.13, depth - 0.08], this.glass);
    }
    this.sign(1, [len / 2, 3.15, depth - 0.1], 4.6, 0.72, 'street');
    this.sign(2, [i + 1.95 * w, 3.05, g - 0.2], 2.6, 0.5, 'track');
  }

  private glazing(u: P2, v: number, door: boolean): void {
    const h = 2.95;
    this.box(PAINT.cream, [u[0], u[1]], [h, T.wallM], [v - 0.05, v + 0.15]);
    this.box(PAINT.frame, u, [0, h], [v + 0.04, v + 0.1]);
    if (!door) this.box(PAINT.cream, u, [0, 0.5], [v - 0.03, v + 0.05]);
    const n = 3;
    const w = (u[1] - u[0]) / n;
    for (let k = 0; k < n; k++) {
      this.box(PAINT.pane, [u[0] + k * w + 0.05, u[0] + (k + 1) * w - 0.05], [door ? 0.1 : 0.56, 2.2], [v, v + 0.05], this.glass);
      this.box(PAINT.pane, [u[0] + k * w + 0.05, u[0] + (k + 1) * w - 0.05], [2.28, h - 0.06], [v, v + 0.05], this.glass);
    }
  }

  // ── Marquesines i mobiliari ──────────────────────────────────────────

  /** Marquesina de doble voladís: pals d'acer que sobresurten de la coberta, amb tirants. */
  private canopy(u0: number, u1: number, v0: number, v1: number): void {
    const n = Math.max(1, Math.round((u1 - u0 - 4) / T.frameM));
    const mid = (v0 + v1) / 2;
    const edge = T.roofM + 0.28;
    const low = T.roofM;
    const height = (v: number): number => low + (Math.abs(v - mid) / ((v1 - v0) / 2)) * (edge - low);
    for (const [a, b] of [[v0, mid], [mid, v1]]) {
      const q: P3[] = [this.p(u0, height(a), a), this.p(u1, height(a), a), this.p(u1, height(b), b), this.p(u0, height(b), b)];
      const up = q.map(([x, y, z]) => [x, y + 0.07, z] as P3);
      this.kit.quad(PAINT.roof, up[0], up[1], up[2], up[3]);
      this.kit.quad(PAINT.eave, q[3], q[2], q[1], q[0]);
      // Nervis de la xapa
      for (let u = u0 + 0.6; u < u1; u += 1.2) this.bar(0xbfc5c7, this.p(u, height(a) + 0.08, a), this.p(u, height(b) + 0.08, b), 0.025);
    }
    for (const v of [v0, v1]) this.box(PAINT.steel, [u0, u1], [edge - 0.08, edge + 0.12], [v - 0.04, v + 0.04]);
    for (const u of [u0, u1]) for (const [a, b] of [[v0, mid], [mid, v1]]) this.bar(PAINT.steel, this.p(u, height(a), a), this.p(u, height(b), b), 0.06);
    for (let k = 0; k <= n; k++) {
      const u = u0 + 2 + ((u1 - u0 - 4) * k) / n;
      for (const s of [-0.28, 0.28]) this.bar(PAINT.steel, this.p(u + s, 0, mid), this.p(u + s, 5.05, mid), 0.075);
      this.box(PAINT.steel, [u - 0.36, u + 0.36], [4.95, 5.05], [mid - 0.09, mid + 0.09]);
      this.box(PAINT.concrete, [u - 0.5, u + 0.5], [0, 0.12], [mid - 0.22, mid + 0.22]);
      for (const v of [v0 + 0.15, v1 - 0.15]) {
        this.bar(PAINT.steel, this.p(u, low - 0.12, mid), this.p(u, height(v) - 0.05, v), 0.065);
        this.bar(PAINT.steel, this.p(u, 4.95, mid), this.p(u, height(v) + 0.1, mid + (v - mid) * 0.72), 0.022);
      }
      this.loader.addSolidFootprint(this.rectangle(u - 0.45, u + 0.45, mid - 0.2, mid + 0.2));
      if (k < n) {
        const next = (u1 - u0 - 4) / n;
        this.box(0xfff4dc, [u + next / 2 - 0.9, u + next / 2 + 0.9], [low - 0.1, low - 0.04], [mid - 0.08, mid + 0.08], this.glow);
      }
    }
  }

  private bench(u: number, v: number): void {
    for (let k = 0; k < 3; k++) this.box(PAINT.wood, [u - 0.9, u + 0.9], [0.42, 0.46], [v - 0.22 + k * 0.15, v - 0.1 + k * 0.15]);
    for (let k = 0; k < 2; k++) this.box(PAINT.wood, [u - 0.9, u + 0.9], [0.6 + k * 0.17, 0.72 + k * 0.17], [v + 0.24, v + 0.28]);
    for (const s of [-0.7, 0.7]) {
      this.box(PAINT.steel, [u + s - 0.03, u + s + 0.03], [0, 0.42], [v - 0.2, v + 0.24]);
      this.box(PAINT.steel, [u + s - 0.03, u + s + 0.03], [0.42, 0.9], [v + 0.27, v + 0.31]);
    }
    this.loader.addSolidFootprint(this.rectangle(u - 0.95, u + 0.95, v - 0.25, v + 0.32));
  }

  private bin(u: number, v: number): void {
    const g = new THREE.CylinderGeometry(0.2, 0.17, 0.75, 10);
    this.place(g, u, 0.42, v);
    this.kit.add(g, PAINT.steel);
    this.loader.addSolidFootprint(this.rectangle(u - 0.2, u + 0.2, v - 0.2, v + 0.2));
  }

  /** Ascensor de vidre i acer del pas de sota. */
  private lift(u: number, v: number): void {
    const [a, b, h] = [1.05, 0.95, 3.4];
    for (const s of [-1, 1]) for (const t of [-1, 1]) this.box(PAINT.steel, [u + s * a - 0.06, u + s * a + 0.06], [0, h], [v + t * b - 0.06, v + t * b + 0.06]);
    for (const y of [0.06, 2.3, h]) {
      for (const t of [-1, 1]) this.box(PAINT.steel, [u - a, u + a], [y - 0.06, y + 0.06], [v + t * b - 0.05, v + t * b + 0.05]);
      for (const s of [-1, 1]) this.box(PAINT.steel, [u + s * a - 0.05, u + s * a + 0.05], [y - 0.06, y + 0.06], [v - b, v + b]);
    }
    this.box(0x6f8792, [u - a + 0.05, u + a - 0.05], [0.1, h - 0.1], [v - b + 0.02, v + b - 0.02], this.glass);
    this.box(PAINT.roof, [u - a - 0.2, u + a + 0.2], [h + 0.06, h + 0.18], [v - b - 0.2, v + b + 0.2]);
    this.loader.addSolidFootprint(this.rectangle(u - a - 0.1, u + a + 0.1, v - b - 0.1, v + b + 0.1));
  }

  private furnish(): void {
    const { len } = T;
    // Andana 1, a la vora del carrer
    for (const u of [6, 15, 24, 33]) this.bench(u, 2.75);
    for (const u of [10.5, 28.5]) this.bin(u, 2.9);
    for (const u of [len + 7, len + 22, len + 37]) this.bench(u, 3.55);
    this.lift(-39, 1.2);
    // Andana central
    const mid = -11.5;
    for (const u of [-16.3, -1.5, 13.3, 28.1, 42.9, 57.7]) this.bench(u, mid);
    for (const u of [-6.5, 23.2, 52.8]) this.bin(u, mid);
    this.lift(-34, -11.3);

    // Nom de l'estació i números de via
    for (const [u, v] of [[-12, 1.9], [len + 52, 3.2], [-9.8, mid], [len + 27.5, mid]]) this.nameBoard(u, v);
    for (const [cell, u, v] of [[3, 12, 1.2], [3, len + 14.5, 1.2], [4, 9, -9.8], [4, 39, -9.8], [5, 9, -13.2], [5, 39, -13.2]]) this.hanging(cell, u, v);
  }

  /** Tauler amb el nom de l'estació, llegible des dels dos costats. */
  private nameBoard(u: number, v: number): void {
    for (const s of [-1.25, 1.25]) this.bar(PAINT.steel, this.p(u + s, 0, v), this.p(u + s, 2.65, v), 0.05);
    this.box(PAINT.steel, [u - 1.3, u + 1.3], [1.98, 2.62], [v - 0.03, v + 0.03]);
    this.sign(0, [u, 2.3, v - 0.04], 2.5, 0.56, 'track');
    this.sign(0, [u, 2.3, v + 0.04], 2.5, 0.56, 'street');
    this.loader.addSolidFootprint(this.rectangle(u - 1.35, u + 1.35, v - 0.08, v + 0.08));
  }

  private hanging(cell: number, u: number, v: number): void {
    for (const s of [-0.3, 0.3]) this.bar(PAINT.steel, this.p(u, 2.95, v + s), this.p(u, 3.8, v + s), 0.015);
    this.box(PAINT.dark, [u - 0.04, u + 0.04], [2.5, 2.98], [v - 0.55, v + 0.55]);
    this.sign(cell, [u - 0.05, 2.74, v], 1.06, 0.44, 'west');
    this.sign(cell, [u + 0.05, 2.74, v], 1.06, 0.44, 'east');
  }

  /** Rètol pla: `face` diu cap on mira (via, carrer, ponent o llevant). */
  private sign(cell: number, at: P3, w: number, h: number, face: 'track' | 'street' | 'west' | 'east'): void {
    const g = new THREE.PlaneGeometry(w, h);
    const turn = { track: 0, street: Math.PI, west: -Math.PI / 2, east: Math.PI / 2 }[face];
    g.rotateY(turn);
    this.place(g, ...at);
    this.signs.push({ geo: g, cell });
  }

  // ── Tancament ────────────────────────────────────────────────────────

  private finish(): void {
    const add = (geo: THREE.BufferGeometry | null, mat: THREE.Material, shadow: boolean): void => {
      if (!geo) return;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    };
    const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.05 });
    paint.name = 'Estacio_Pintura';
    add(this.kit.build(), paint, true);

    const pavers = new THREE.MeshStandardMaterial({ map: paverTexture(), roughness: 0.92 });
    pavers.name = 'Estacio_Panot';
    add(mergeGeometries(this.paved), pavers, false);

    const glass = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.12, metalness: 0.25, transparent: true, opacity: 0.72, emissive: 0xffd9a0, emissiveIntensity: 0,
    });
    glass.name = 'Estacio_Vidre';
    registerNightEmissive(glass, { day: 0.03, dusk: 0.35, night: 0.6 });
    add(this.glass.build(), glass, false);

    const light = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0xfff0d0, emissiveIntensity: 0 });
    light.name = 'Estacio_Llums';
    registerNightEmissive(light, { day: 0.1, dusk: 2, night: 3 });
    add(this.glow.build(), light, false);

    const board = new THREE.MeshStandardMaterial({ map: this.signAtlas(), roughness: 0.6 });
    board.emissiveMap = board.map;
    board.emissive.set(0xffffff);
    board.name = 'Estacio_Retols';
    registerNightEmissive(board, { day: 0, dusk: 0.35, night: 0.55 });
    for (const { geo, cell } of this.signs) {
      const uv = geo.getAttribute('uv');
      for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - (cell + 1 - uv.getY(k)) / 6);
    }
    add(mergeGeometries(this.signs.map((s) => s.geo)), board, false);
  }

  /** Sis rètols, un per fila: nom, entrada, sortida i vies 1, 2 i 4. */
  private signAtlas(): THREE.CanvasTexture {
    return canvasTexture(1024, 1536, (ctx) => {
      const orange = `#${PAINT.orange.toString(16)}`;
      const row = (i: number, bg: string): void => {
        ctx.fillStyle = bg;
        ctx.fillRect(0, i * 256, 1024, 256);
      };
      const text = (s: string, x: number, i: number, px: number, color: string, align: CanvasTextAlign = 'left', weight = 700, dy = 0): void => {
        ctx.fillStyle = color;
        ctx.textAlign = align;
        ctx.textBaseline = 'middle';
        ctx.font = `${weight} ${px}px "Helvetica Neue", Arial, sans-serif`;
        ctx.fillText(s, x, i * 256 + 132 + dy);
      };
      const badge = (x: number, i: number, r: number): void => {
        ctx.fillStyle = orange;
        ctx.beginPath();
        ctx.arc(x, i * 256 + 128, r, 0, Math.PI * 2);
        ctx.fill();
        text('R', x, i, r * 1.5, '#fff', 'center', 800);
      };
      row(0, '#f6f5f0');
      badge(130, 0, 88);
      text('Calella', 270, 0, 170, '#2b2f33');
      row(1, '#f6f5f0');
      badge(74, 1, 52);
      ctx.save();
      ctx.scale(0.62, 1);
      text('Rodalies de Catalunya', 235, 1, 88, '#2b2f33');
      text('Calella', 1215, 1, 110, '#2b2f33');
      ctx.restore();
      ctx.fillStyle = '#c9c7bf';
      ctx.fillRect(722, 256 + 60, 3, 136);
      row(2, '#23272c');
      text('Sortida', 512, 2, 150, '#f4f2ea', 'center');
      for (const [i, via] of [[3, '1'], [4, '2'], [5, '4']] as const) {
        row(i, '#23272c');
        text('via', 400, i, 120, '#f4f2ea', 'right', 500);
        text(via, 460, i, 210, '#ffffff', 'left', 800);
      }
    });
  }
}
