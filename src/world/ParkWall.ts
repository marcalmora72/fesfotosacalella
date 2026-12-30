import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CalellaLoader } from '../CalellaLoader';
import wallData from '../data/park_wall.json';

/**
 * Mur del Parc Dalmau al carrer de Sant Jaume (N-II): sòcol de pedra irregular amb coronament de maó, pilars
 * de pedra i tela metàl·lica verda, i les dues entrades (la de vehicles i la de vianants) amb pilars alts.
 *
 * El traçat és a src/data/park_wall.json, que també llegeix el generador del nivell (blender/osm_landscape.py)
 * per no posar-hi tanques provisionals. Mides estimades a ull de vistes de carrer: ±0,2 m.
 */

const TUNING = {
  plinthHeightM: 0.75,
  plinthHalfM: 0.2,
  copingHeightM: 0.07,
  copingOverhangM: 0.05,
  pillarHeightM: 1.95,
  pillarWidthM: 0.95,
  pillarDepthM: 0.55,
  tallPillarHeightM: 3.05,
  tallPillarWidthM: 0.85,
  meshHeightM: 1.0,
  meshCellM: 0.11,
  postRadiusM: 0.025,
  /** Quant s'enfonsa a terra, perquè no es vegi el buit al pendent. */
  foundationM: 0.6,
  /** Tram màxim sense tornar a mirar l'alçada del terra. */
  stepM: 1.5,
  /** Mig gruix que atura el jugador: el just perquè no el travessi corrent. */
  solidHalfM: 0.45,
  stoneTextureM: 2.4,
  gateLeafM: 1.65,
  gateHeightM: 1.9,
};

type MaterialKey = 'stone' | 'brick' | 'mesh' | 'green' | 'iron' | 'glass';

/** Pedra irregular rejuntada (cel·les de Voronoi que encaixen en repetir-se). */
export function stoneTexture(sizeM: number): THREE.CanvasTexture {
  const size = 256;
  const cells = 7;
  let seed = 1918;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const tones = [
    [214, 199, 168],
    [201, 180, 142],
    [222, 210, 184],
    [190, 170, 136],
    [208, 184, 138],
    [178, 163, 138],
  ];
  const sites = Array.from({ length: cells * cells }, (_, i) => ({
    x: ((i % cells) + 0.15 + random() * 0.7) / cells,
    y: (Math.floor(i / cells) + 0.15 + random() * 0.7) / cells,
    tone: tones[Math.floor(random() * tones.length)],
    shade: 0.93 + random() * 0.12,
  }));
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const image = ctx.createImageData(size, size);
    for (let py = 0; py < size; py += 1) {
      for (let px = 0; px < size; px += 1) {
        const x = px / size;
        const y = py / size;
        const cx = Math.floor(x * cells);
        const cy = Math.floor(y * cells);
        let near = 9;
        let second = 9;
        let site = sites[0];
        for (let j = -2; j <= 2; j += 1) {
          for (let i = -2; i <= 2; i += 1) {
            const s = sites[((cy + j + cells) % cells) * cells + ((cx + i + cells) % cells)];
            const dx = Math.abs(x - s.x);
            const dy = Math.abs(y - s.y);
            const d = Math.hypot(Math.min(dx, 1 - dx), Math.min(dy, 1 - dy));
            if (d < near) {
              second = near;
              near = d;
              site = s;
            } else if (d < second) second = d;
          }
        }
        const joint = second - near < 0.014;
        const at = (py * size + px) * 4;
        for (let c = 0; c < 3; c += 1) image.data[at + c] = joint ? [158, 146, 124][c] : site.tone[c] * site.shade;
        image.data[at + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.setScalar(1 / sizeM);
  texture.anisotropy = 4;
  return texture;
}

/** Tela metàl·lica: un rombe de filferro que es repeteix cada `cellM` metres. */
function wireTexture(cellM: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.strokeStyle = '#5d7364';
    ctx.lineWidth = 5;
    for (const o of [-64, 0, 64]) {
      ctx.beginPath();
      ctx.moveTo(o, 0);
      ctx.lineTo(o + 64, 64);
      ctx.moveTo(o + 64, 0);
      ctx.lineTo(o, 64);
      ctx.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.setScalar(1 / cellM);
  texture.anisotropy = 8;
  return texture;
}

/** Eix d'un tram: (metres al llarg, metres cap al parc) → món. */
interface Axis {
  length: number;
  yaw: number;
  at: (along: number, inward: number) => [number, number];
}

export class ParkWall {
  readonly group = new THREE.Group();
  private readonly parts = new Map<MaterialKey, THREE.BufferGeometry[]>();

  constructor(
    scene: THREE.Scene,
    private readonly loader: CalellaLoader
  ) {
    this.group.name = 'Calella_Parc_Dalmau_Mur';
    for (const run of wallData.runs) this.addRun(run);
    this.flush();
    scene.add(this.group);
  }

  private addRun(run: (typeof wallData.runs)[number]): void {
    const T = TUNING;
    const from = this.loader.latLonToGround(run.from[0], run.from[1], 0);
    const to = this.loader.latLonToGround(run.to[0], run.to[1], 0);
    const length = Math.hypot(to.x - from.x, to.z - from.z);
    const ux = (to.x - from.x) / length;
    const uz = (to.z - from.z) / length;
    const axis: Axis = {
      length,
      yaw: Math.atan2(-uz, ux),
      // El mur va d'oest a est: el parc queda a l'esquerra (nord, -z)
      at: (s, n) => [from.x + ux * s + uz * n, from.z + uz * s - ux * n],
    };
    const pillars = run.pillars.map((s) => Math.min(s, length));
    const isTall = (i: number) => run.tall.includes(run.pillars[i]);
    const halfWidth = (i: number) => (isTall(i) ? T.tallPillarWidthM : T.pillarWidthM) / 2;

    pillars.forEach((s, i) => this.addPillar(axis, s, isTall(i)));
    for (let i = 0; i + 1 < pillars.length; i += 1) {
      this.addBay(axis, pillars[i] + halfWidth(i), pillars[i + 1] - halfWidth(i + 1));
    }

    const a = -halfWidth(0);
    const b = length + halfWidth(pillars.length - 1);
    this.addSolid(axis, a, b, -T.solidHalfM, T.solidHalfM);
    // Porta de vianants (c. de Sant Jaume amb Sant Josep): una fulla a cada pilar, oberta cap al parc
    if (run.id === 'centre') this.addGateLeaf(axis, b);
    if (run.id === 'est') this.addGateLeaf(axis, a);
  }

  private groundAt(axis: Axis, s: number, n = 0): number {
    return this.loader.getGroundHeight(...axis.at(s, n));
  }

  private push(key: MaterialKey, geometry: THREE.BufferGeometry): void {
    const plain = geometry.index ? geometry.toNonIndexed() : geometry;
    const list = this.parts.get(key);
    if (list) list.push(plain);
    else this.parts.set(key, [plain]);
  }

  /** Caixa centrada a (s, n) amb la base a `y`; la textura es mesura en metres. */
  private box(key: MaterialKey, axis: Axis, s: number, n: number, y: number, w: number, h: number, d: number): void {
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv;
    const normal = g.attributes.normal;
    for (let i = 0; i < uv.count; i += 1) {
      const across = Math.abs(normal.getX(i)) > 0.5 ? d : w;
      const up = Math.abs(normal.getY(i)) > 0.5 ? d : h;
      uv.setXY(i, uv.getX(i) * across + s, uv.getY(i) * up);
    }
    const [x, z] = axis.at(s, n);
    this.push(key, g.rotateY(axis.yaw).translate(x, y + h / 2, z));
  }

  /** Prisma que segueix el pendent entre s0 i s1, amb la base i el sostre a l'alçada donada a cada punta. */
  private sloped(
    key: MaterialKey,
    axis: Axis,
    s0: number,
    s1: number,
    half: number,
    low: [number, number],
    high: [number, number]
  ): void {
    const p = (s: number, n: number, y: number) => {
      const [x, z] = axis.at(s, n);
      return [x, y, z];
    };
    const position: number[] = [];
    const uv: number[] = [];
    const quad = (c: number[][], t: number[][]) => {
      for (const i of [0, 1, 2, 0, 2, 3]) {
        position.push(...c[i]);
        uv.push(...t[i]);
      }
    };
    const side = [[s0, low[0]], [s1, low[1]], [s1, high[1]], [s0, high[0]]];
    // Cara del carrer, cara del parc i sostre (les puntes queden dins dels pilars o del tram del costat)
    quad(side.map(([s, y]) => p(s, -half, y)), side);
    const back = [side[1], side[0], side[3], side[2]];
    quad(back.map(([s, y]) => p(s, half, y)), back);
    if (half > 0) {
      quad(
        [p(s0, -half, high[0]), p(s1, -half, high[1]), p(s1, half, high[1]), p(s0, half, high[0])],
        [[s0, -half], [s1, -half], [s1, half], [s0, half]]
      );
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    this.push(key, g);
  }

  private addBay(axis: Axis, s0: number, s1: number): void {
    const T = TUNING;
    const steps = Math.max(1, Math.ceil((s1 - s0) / T.stepM));
    const at = (i: number) => s0 + ((s1 - s0) * i) / steps;
    for (let i = 0; i < steps; i += 1) {
      const a = at(i);
      const b = at(i + 1);
      const ga = this.groundAt(axis, a);
      const gb = this.groundAt(axis, b);
      const lift = (h: number): [number, number] => [ga + h, gb + h];
      const top = T.plinthHeightM;
      const cap = top + T.copingHeightM;
      this.sloped('stone', axis, a, b, T.plinthHalfM, lift(-T.foundationM), lift(top));
      this.sloped('brick', axis, a, b, T.plinthHalfM + T.copingOverhangM, lift(top), lift(cap));
      this.sloped('mesh', axis, a, b, 0, lift(cap), lift(cap + T.meshHeightM));
      this.sloped('green', axis, a, b, 0.012, lift(cap + T.meshHeightM - 0.02), lift(cap + T.meshHeightM));
    }
    const posts = Math.max(1, Math.round((s1 - s0) / 2.3) - 1);
    for (let i = 1; i <= posts; i += 1) {
      const s = s0 + ((s1 - s0) * i) / (posts + 1);
      const h = T.copingHeightM + T.meshHeightM + 0.05;
      const [x, z] = axis.at(s, 0);
      const y = this.groundAt(axis, s) + T.plinthHeightM + h / 2;
      this.push('green', new THREE.CylinderGeometry(T.postRadiusM, T.postRadiusM, h, 6).translate(x, y, z));
    }
  }

  private addPillar(axis: Axis, s: number, tall: boolean): void {
    const T = TUNING;
    const w = tall ? T.tallPillarWidthM : T.pillarWidthM;
    const d = tall ? T.tallPillarWidthM : T.pillarDepthM;
    const h = tall ? T.tallPillarHeightM : T.pillarHeightM;
    const y = this.groundAt(axis, s);
    this.box('stone', axis, s, 0, y - T.foundationM, w, h + T.foundationM, d);
    this.box('brick', axis, s, 0, y + h, w + 0.08, 0.07, d + 0.08);
    if (!tall) return;
    // Barret de maó de dues filades i un fanal de forja (sense llum pròpia: vegeu rendiment.md)
    this.box('brick', axis, s, 0, y + h + 0.07, w + 0.18, 0.1, d + 0.18);
    this.box('brick', axis, s, 0, y + h + 0.17, w - 0.05, 0.07, d - 0.05);
    const [x, z] = axis.at(s, 0);
    const base = y + h + 0.24;
    this.push('iron', new THREE.CylinderGeometry(0.03, 0.05, 0.25, 6).translate(x, base + 0.125, z));
    this.push('glass', new THREE.CylinderGeometry(0.19, 0.11, 0.38, 4).translate(x, base + 0.44, z));
    this.push('iron', new THREE.CylinderGeometry(0.03, 0.25, 0.16, 4).translate(x, base + 0.71, z));
  }

  /** Fulla de ferro verd oberta del tot, perpendicular al mur. */
  private addGateLeaf(axis: Axis, s: number): void {
    const T = TUNING;
    const start = T.tallPillarWidthM / 2;
    const y = this.groundAt(axis, s, start + T.gateLeafM / 2) + 0.12;
    const middle = start + T.gateLeafM / 2;
    for (const h of [0, T.gateHeightM / 2, T.gateHeightM]) this.box('green', axis, s, middle, y + h, 0.05, 0.05, T.gateLeafM);
    const bars = 9;
    for (let i = 0; i <= bars; i += 1) {
      this.box('green', axis, s, start + (T.gateLeafM * i) / bars, y, 0.03, T.gateHeightM, 0.03);
    }
    this.addSolid(axis, s - 0.2, s + 0.2, 0, start + T.gateLeafM);
  }

  private addSolid(axis: Axis, s0: number, s1: number, n0: number, n1: number): void {
    this.loader.addSolidFootprint([axis.at(s0, n0), axis.at(s1, n0), axis.at(s1, n1), axis.at(s0, n1)]);
  }

  /** Una sola malla per material: sis crides de dibuix per a tot el mur. */
  private flush(): void {
    const materials: Record<MaterialKey, THREE.MeshStandardMaterial> = {
      stone: new THREE.MeshStandardMaterial({ map: stoneTexture(TUNING.stoneTextureM), roughness: 0.95 }),
      brick: new THREE.MeshStandardMaterial({ color: 0xb26a4b, roughness: 0.95 }),
      mesh: new THREE.MeshStandardMaterial({
        map: wireTexture(TUNING.meshCellM),
        transparent: true,
        depthWrite: false,
        roughness: 0.7,
      }),
      green: new THREE.MeshStandardMaterial({ color: 0x2f6b4a, roughness: 0.6, side: THREE.DoubleSide }),
      iron: new THREE.MeshStandardMaterial({ color: 0x23282b, roughness: 0.6, metalness: 0.4 }),
      glass: new THREE.MeshStandardMaterial({ color: 0xf3ead2, roughness: 0.4 }),
    };
    for (const [key, list] of this.parts) {
      const geometry = mergeGeometries(list, false);
      if (!geometry) throw new Error(`No s'ha pogut ajuntar la geometria del mur (${key})`);
      list.forEach((g) => g.dispose());
      const material = materials[key];
      material.name = `Mur_Dalmau_${key}`;
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = `Calella_Mur_Dalmau_${key}`;
      mesh.castShadow = key !== 'mesh';
      mesh.receiveShadow = key !== 'mesh';
      this.group.add(mesh);
    }
    this.parts.clear();
  }
}
