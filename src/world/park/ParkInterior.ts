import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { applyLowPolyStyle, registerNightEmissive } from '../../style/LowPolyStyle';
import { buildParkItem } from './ParkFurniture';
import { ParkKit, type Finish } from './ParkKit';
import type { ParkData, ParkPatch, XYZ } from './ParkPatch';

/**
 * Interior del Parc Dalmau: terra, camins, escales, murs, grades, tanques vegetals i arbres, amb les peces
 * singulars de ParkFurniture.ts. Tot surt de public/data/parc_dalmau.json (blender/build_parc_dalmau.py).
 */

const TUNING = {
  /** Píxels per metre del terra pintat. Al mòbil, la meitat. */
  groundPxPerM: 7,
  skirtM: 1.5,
  riserM: 0.17,
  cheekHeightM: 0.55,
  cheekWidthM: 0.3,
  /** Fins on baixa el muret, per tapar el tall del terreny del costat. */
  cheekDepthM: 3.5,
  copingM: 0.06,
  copingOverhangM: 0.05,
  /** Les peces petites deixen de dibuixar-se a aquesta distància del parc. */
  detailRangeM: 190,
};

const COLOURS = {
  crema: 0xe6d5b4,
  blanc: 0xefece2,
  vermell: 0xb5636a,
  clar: 0xc9c5ba,
  gris: 0x9c988c,
  formigo: 0xbdb6a6,
  escorcaPi: 0x8a5a41,
  escorca: 0x7a6250,
  escorcaPlatan: 0xbdb4a4,
};

const PAINT: Record<string, { fill: string; grain: string[]; edge?: string }> = {
  sauló: { fill: '#dcc79c', grain: ['#cfb888', '#e7d6b0', '#c4ab7c'], edge: '#b39d72' },
  dur: { fill: '#c2bdb2', grain: ['#b7b2a7', '#ccc8be'], edge: '#a29d92' },
  joc: { fill: '#c98f5a', grain: ['#bd8350', '#d49c69'], edge: '#8d6238' },
  sorra: { fill: '#e2cd9f', grain: ['#d5be8d', '#ecdab3'] },
  vivaces: { fill: '#7f8f56', grain: ['#9a86ba', '#8d79ad', '#6d7f49', '#b0a0c8'] },
  verd: { fill: '#6f8f4a', grain: ['#5f8040', '#84a25a', '#7a9a50'] },
  maó: { fill: '#cbb596', grain: ['#bfa988', '#d6c2a5'], edge: '#a88f70' },
};

const LEAVES: Record<string, { material: string; colour: number } | { colour: number; blobs: 'pi' | 'rodó' | 'xiprer' }> = {
  pi: { colour: 0x3f6b3a, blobs: 'pi' },
  alzina: { colour: 0x41603a, blobs: 'rodó' },
  olivera: { colour: 0x8c9a76, blobs: 'rodó' },
  llorer: { colour: 0x4d7440, blobs: 'rodó' },
  xiprer: { colour: 0x2f5637, blobs: 'xiprer' },
  // Els de fulla caduca passen pel calendari (SeasonalTrees), que els reconeix pel nom del material
  platan: { material: 'Calella_Fulla_Platan', colour: 0x4a7c44 },
  lledoner: { material: 'Calella_Fulla_Platan', colour: 0x5a8648 },
  tipuana: { material: 'Calella_Fulla_Platan', colour: 0x7a9e4c },
  arbre_amor: { material: 'Calella_Flor_Rosa', colour: 0xd9699b },
};

function lottery(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

export class ParkInterior {
  readonly group = new THREE.Group();
  /** Capçades de fulla caduca: van a SeasonalTrees abans de registrar-se enlloc més. */
  readonly foliage = new THREE.Group();
  /** Llums dels fanals del parc. */
  readonly bulbs: { bulb: THREE.Vector3; groundY: number }[] = [];
  private readonly details = new THREE.Group();
  private readonly centre = new THREE.Vector3();
  private readonly radius: number;
  private readonly kit = new ParkKit();

  constructor(
    scene: THREE.Scene,
    private readonly patch: ParkPatch
  ) {
    const { data } = patch;
    this.group.name = 'Calella_Parc_Dalmau';
    this.group.add(this.foliage, this.details);
    this.addGround();
    data.walls.forEach((w) => this.addWall(w));
    data.stairs.forEach((s) => this.addStair(s));
    data.tiers.forEach((t) => this.addTier(t));
    this.kit.flush(this.group, 'Obra');
    data.hedges.forEach((h) => this.addHedge(h));
    for (const item of data.items) buildParkItem(this.kit, item, this.bulbs);
    this.kit.flush(this.details, 'Peces');
    registerNightEmissive(this.kit.bulbMaterial, { day: 0, dusk: 1.6, night: 2.4 });
    this.addTrees(data.trees);
    applyLowPolyStyle(this.group);
    const box = new THREE.Box3().setFromPoints(patch.ring.map(([x, z]) => new THREE.Vector3(x, 0, z)));
    box.getCenter(this.centre);
    this.radius = box.getSize(new THREE.Vector3()).length() / 2;
    scene.add(this.group);
  }

  /** Amaga bancs, jocs i tanques quan el jugador és lluny. */
  update(camera: THREE.Vector3): void {
    const d = Math.hypot(camera.x - this.centre.x, camera.z - this.centre.z);
    this.details.visible = d < this.radius + TUNING.detailRangeM;
  }

  // ---------------------------------------------------------------- terra
  private addGround(): void {
    const { positions, triangles, ring } = this.patch;
    const xs = ring.map((p) => p[0]);
    const zs = ring.map((p) => p[1]);
    const [x0, z0] = [Math.min(...xs) - 1, Math.min(...zs) - 1];
    const [w, d] = [Math.max(...xs) + 1 - x0, Math.max(...zs) + 1 - z0];
    const n = positions.length / 3;

    // Faldó: tanca l'escletxa que pot quedar entre aquesta malla i la del nivell
    const count = new Map<number, [number, number]>();
    for (let t = 0; t < triangles.length; t += 3) {
      for (let k = 0; k < 3; k += 1) {
        const a = triangles[t + k];
        const b = triangles[t + ((k + 1) % 3)];
        const key = Math.min(a, b) * 65536 + Math.max(a, b);
        if (count.has(key)) count.delete(key);
        else count.set(key, [a, b]);
      }
    }
    // La boca del refugi és un forat de debò: allà no hi va faldó
    const { shelter } = this.patch.data;
    const rim = [...count.values()].filter(([a]) => Math.hypot(positions[a * 3] - shelter.x, positions[a * 3 + 2] + shelter.y) > 3);
    const lower = new Map<number, number>();
    for (const e of rim) for (const v of e) if (!lower.has(v)) lower.set(v, n + lower.size);
    const position = new Float32Array((n + lower.size) * 3);
    position.set(positions);
    for (const [v, low] of lower) position.set([position[v * 3], position[v * 3 + 1] - TUNING.skirtM, position[v * 3 + 2]], low * 3);
    const index = Array.from(triangles);
    for (const [a, b] of rim) index.push(a, lower.get(a)!, b, b, lower.get(a)!, lower.get(b)!);

    const uv = new Float32Array((position.length / 3) * 2);
    for (let i = 0; i < position.length / 3; i += 1) {
      uv[i * 2] = (position[i * 3] - x0) / w;
      uv[i * 2 + 1] = 1 - (position[i * 3 + 2] - z0) / d;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const material = new THREE.MeshStandardMaterial({ name: 'Parc_Dalmau_Terra', map: this.paintGround(x0, z0, w, d), roughness: 1 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'Calella_Parc_Dalmau_Terra';
    mesh.receiveShadow = true;
    mesh.userData.keepSmooth = true;
    this.group.add(mesh);
  }

  private paintGround(x0: number, z0: number, w: number, d: number): THREE.CanvasTexture {
    const scale = TUNING.groundPxPerM / (window.matchMedia('(pointer: coarse)').matches ? 2 : 1);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(d * scale);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const random = lottery(1925);
      ctx.setTransform(scale, 0, 0, scale, -x0 * scale, -z0 * scale);
      const dots = (n: number, tones: string[], min: number, max: number): void => {
        for (let i = 0; i < n; i += 1) {
          ctx.fillStyle = tones[Math.floor(random() * tones.length)];
          const r = min + random() * (max - min);
          ctx.beginPath();
          ctx.ellipse(x0 + random() * w, z0 + random() * d, r, r * (0.5 + random() * 0.5), random() * 3, 0, Math.PI * 2);
          ctx.fill();
        }
      };
      // Terra de pineda: herba, pinassa i clarianes
      ctx.fillStyle = '#73874b';
      ctx.fillRect(x0, z0, w, d);
      ctx.globalAlpha = 0.35;
      dots(1500, ['#8a7a4c', '#66803f', '#9a8a58', '#7f9152'], 1, 4.5);
      ctx.globalAlpha = 0.6;
      dots(14000, ['#94794c', '#5f783c', '#87985a', '#a08556'], 0.08, 0.35);
      ctx.globalAlpha = 1;
      for (const [kind, polygons] of this.patch.data.paint) {
        const look = PAINT[kind];
        if (!look || polygons.length === 0) continue;
        const path = new Path2D();
        for (const rings of polygons) {
          for (const r of rings) {
            for (let i = 0; i < r.length; i += 2) path[i === 0 ? 'moveTo' : 'lineTo'](r[i], -r[i + 1]);
            path.closePath();
          }
        }
        ctx.save();
        if (look.edge) {
          ctx.strokeStyle = look.edge;
          ctx.lineWidth = 0.35;
          ctx.stroke(path);
        }
        ctx.fillStyle = look.fill;
        ctx.fill(path, 'evenodd');
        ctx.clip(path, 'evenodd');
        ctx.globalAlpha = 0.28;
        dots(1100, look.grain, 0.8, 3.2);
        ctx.globalAlpha = 0.75;
        dots(16000, look.grain, 0.06, 0.22);
        ctx.restore();
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
  }

  // ---------------------------------------------------------------- obra
  /** Prisma entre dos punts, amb la base i el sostre a l'alçada de cada punta. */
  private prism(finish: Finish, a: XYZ, b: XYZ, topA: number, topB: number, half: number, along = 0): void {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = (-(b[1] - a[1]) / len) * half;
    const ny = ((b[0] - a[0]) / len) * half;
    const p = (q: XYZ, side: number, z: number): THREE.Vector3Tuple => [q[0] + nx * side, z, -(q[1] + ny * side)];
    const s1 = along + len;
    const side = (sg: number, from: XYZ, to: XYZ, tf: number, tt: number): THREE.Vector3Tuple[] => [p(from, sg, from[2]), p(to, sg, to[2]), p(to, sg, tt), p(from, sg, tf)];
    const front: [number, number][] = [[along, a[2]], [s1, b[2]], [s1, topB], [along, topA]];
    const back: [number, number][] = [[s1, b[2]], [along, a[2]], [along, topA], [s1, topB]];
    this.kit.quads(
      finish,
      [
        side(-1, a, b, topA, topB),
        side(1, b, a, topB, topA),
        [p(a, -1, topA), p(b, -1, topB), p(b, 1, topB), p(a, 1, topA)],
        [p(a, 1, a[2]), p(a, -1, a[2]), p(a, -1, topA), p(a, 1, topA)],
        [p(b, -1, b[2]), p(b, 1, b[2]), p(b, 1, topB), p(b, -1, topB)],
      ],
      [
        front,
        back,
        [[along, 0], [s1, 0], [s1, half * 2], [along, half * 2]],
        [[0, a[2]], [half * 2, a[2]], [half * 2, topA], [0, topA]],
        [[0, b[2]], [half * 2, b[2]], [half * 2, topB], [0, topB]],
      ]
    );
  }

  private addWall(wall: ParkData['walls'][number]): void {
    const T = TUNING;
    const finish: Finish = wall.k === 'pedra' ? 'pedra' : wall.k === 'blanc' ? COLOURS.blanc : wall.k === 'vermell' ? COLOURS.vermell : wall.k === 'clar' ? COLOURS.clar : COLOURS.crema;
    this.kit.place(0, 0, 0);
    let s = 0;
    for (let i = 0; i + 1 < wall.p.length; i += 1) {
      const [ax, ay, az, at] = wall.p[i];
      const [bx, by, bz, bt] = wall.p[i + 1];
      this.prism(finish, [ax, ay, az], [bx, by, bz], at, bt, wall.t / 2, s);
      if (wall.c) this.prism(wall.c === 2 ? COLOURS.gris : 'maó', [ax, ay, at], [bx, by, bt], at + T.copingM, bt + T.copingM, wall.t / 2 + T.copingOverhangM, s);
      s += Math.hypot(bx - ax, by - ay);
    }
    if (wall.b) this.addBalustrade(wall.p);
  }

  /** Balustrada clara: quadres calats amb vuit raigs, passamà i pilars de formigó gris. */
  private addBalustrade(points: ParkData['walls'][number]['p']): void {
    let s = 0;
    points.forEach(([x, y, , top], i) => {
      const base = top + TUNING.copingM;
      if (i % 2 === 0 || i === points.length - 1) {
        const [qx, qy] = points[Math.min(i + 1, points.length - 1)];
        const [ox, oy] = points[Math.max(i - 1, 0)];
        this.kit.place(x, base, -y, Math.atan2(qy - oy, qx - ox));
        this.kit.box(0x9d9a90, 0.42, 1, 0.42);
        this.kit.place(0, 0, 0);
      }
      if (i + 1 >= points.length) return;
      const [bx, by, , bt] = points[i + 1];
      const lift = bt + TUNING.copingM;
      const len = Math.hypot(bx - x, by - y);
      const cells = Math.max(1, Math.round(len / 0.72)) * 0.72;
      this.kit.place(0, 0, 0);
      this.kit.quads('gelosia', [[[x, base, -y], [bx, lift, -by], [bx, lift + 0.72, -by], [x, base + 0.72, -y]]], [[[0, 0], [cells, 0], [cells, 0.72], [0, 0.72]]]);
      this.prism(0xd9cbb0, [x, y, base + 0.72], [bx, by, lift + 0.72], base + 0.86, lift + 0.86, 0.15, s);
      s += len;
    });
  }

  private addStair(stair: ParkData['stairs'][number]): void {
    const T = TUNING;
    const tread: Finish = stair.k === 'blanc' ? COLOURS.blanc : stair.k === 'gris' ? COLOURS.gris : 'maó';
    const wallFinish = stair.k === 'blanc' ? COLOURS.blanc : COLOURS.crema;
    const pts = stair.p;
    const lengths = [0];
    for (let i = 1; i < pts.length; i += 1) lengths.push(lengths[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const total = lengths[lengths.length - 1];
    const rise = pts[pts.length - 1][2] - pts[0][2];
    const steps = Math.max(2, Math.round(Math.abs(rise) / T.riserM));
    const at = (s: number): XYZ => {
      let i = 1;
      while (i < lengths.length - 1 && lengths[i] < s) i += 1;
      const t = (s - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1);
      return pts[i].map((v, k) => pts[i - 1][k] + (v - pts[i - 1][k]) * t) as XYZ;
    };
    this.kit.place(0, 0, 0);
    for (let k = 0; k < steps; k += 1) {
      const a = at((total * k) / steps);
      const b = at((total * (k + 1)) / steps);
      const top = pts[0][2] + (rise * (k + 0.5)) / steps + 0.02;
      // Una mica més llarg cap a l'esglaó de sobre, perquè no es vegi cap escletxa als revolts
      const over = 0.12;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const from: XYZ = rise > 0 ? [a[0], a[1], top - 0.4] : [a[0] - dx * over, a[1] - dy * over, top - 0.4];
      const to: XYZ = rise > 0 ? [b[0] + dx * over, b[1] + dy * over, top - 0.4] : [b[0], b[1], top - 0.4];
      this.prism(tread, from, to, top, top, stair.w / 2);
    }
    if (!stair.m) return;
    // Murets esglaonats a banda i banda, amb coronament de maó
    for (const side of [-1, 1]) {
      const off = side * (stair.w / 2 + T.cheekWidthM / 2);
      for (let i = 0; i + 1 < pts.length; i += 1) {
        const [a, b] = [pts[i], pts[i + 1]];
        const edge = (j: number): [number, number] => {
          const p = pts[Math.max(0, j - 1)];
          const q = pts[Math.min(pts.length - 1, j + 1)];
          const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
          return [pts[j][0] - ((q[1] - p[1]) / l) * off, pts[j][1] + ((q[0] - p[0]) / l) * off];
        };
        const [ax, ay] = edge(i);
        const [bx, by] = edge(i + 1);
        const low = Math.min(a[2], b[2]);
        const top = Math.max(a[2], b[2]) + T.cheekHeightM;
        this.prism(wallFinish, [ax, ay, low - T.cheekDepthM], [bx, by, low - T.cheekDepthM], top, top, T.cheekWidthM / 2);
        if (stair.k !== 'blanc') this.prism('maó', [ax, ay, top], [bx, by, top], top + T.copingM, top + T.copingM, T.cheekWidthM / 2 + 0.03);
      }
    }
  }

  private addTier(tier: ParkData['tiers'][number]): void {
    this.kit.place(0, 0, 0);
    for (let i = 0; i + 1 < tier.p.length; i += 1) {
      const [a, b] = [tier.p[i], tier.p[i + 1]];
      this.prism(COLOURS.formigo, [...a, tier.z - 0.9], [...b, tier.z - 0.9], tier.z, tier.z, tier.w / 2);
      // Filada de maó a la vora del seient
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const off = tier.w / 2 - 0.16;
      const shift = (p: number[]): XYZ => [p[0] - ((b[1] - a[1]) / len) * off, p[1] + ((b[0] - a[0]) / len) * off, tier.z - 0.05];
      this.prism('maó', shift(a), shift(b), tier.z + 0.03, tier.z + 0.03, 0.17);
    }
  }

  private addHedge(hedge: ParkData['hedges'][number]): void {
    const tones = [0x52793c, 0x4a7037, 0x5b8343];
    this.kit.place(0, 0, 0);
    for (let i = 0; i + 1 < hedge.p.length; i += 1) {
      const [a, b] = [hedge.p[i], hedge.p[i + 1]];
      const wave = ((i * 37) % 5) * 0.025;
      this.prism(tones[i % 3], [a[0], a[1], a[2] - 0.3], [b[0], b[1], b[2] - 0.3], a[2] + hedge.h + wave, b[2] + hedge.h + wave, hedge.w / 2);
    }
  }

  // ---------------------------------------------------------------- arbres
  private addTrees(trees: ParkData['trees']): void {
    const kinds = new Map<string, ParkData['trees']>();
    for (const t of trees) kinds.set(t[0], [...(kinds.get(t[0]) ?? []), t]);
    const bark = new THREE.MeshStandardMaterial({ name: 'Parc_Dalmau_Arbres', vertexColors: true, roughness: 0.95 });
    const up = new THREE.Vector3(0, 1, 0);
    const deciduous = new Map<string, THREE.BufferGeometry[]>();
    for (const [kind, list] of kinds) {
      const look = LEAVES[kind];
      if (!look) continue;
      // Totes les mides d'una espècie creixen alhora: la peça es fa per a radi 1
      const [, , , z, low, top, r] = list[0];
      const shape = treeGeometry(kind, (low - z) / r, (top - low) / r, 'blobs' in look ? look : null);
      const mesh = new THREE.InstancedMesh(shape, bark, list.length);
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      list.forEach(([, x, y, ground, base, tip, radius], i) => {
        const turn = (x * 12.9898 + y * 78.233) % (Math.PI * 2);
        m.compose(new THREE.Vector3(x, ground, -y), q.setFromAxisAngle(up, turn), new THREE.Vector3(radius, radius, radius));
        mesh.setMatrixAt(i, m);
        if ('material' in look) {
          const crown = new THREE.IcosahedronGeometry(1, 1).scale(radius, (tip - base) / 2, radius).rotateY(turn);
          crown.deleteAttribute('uv');
          const key = `${look.material}/${look.colour}`;
          deciduous.set(key, [...(deciduous.get(key) ?? []), crown.translate(x, (base + tip) / 2, -y)]);
        }
      });
      mesh.name = `Calella_Parc_Dalmau_Arbres_${kind}`;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      this.group.add(mesh);
    }
    for (const [key, crowns] of deciduous) {
      const [name, colour] = key.split('/');
      const geometry = mergeGeometries(crowns, false);
      if (!geometry) continue;
      const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ name, color: Number(colour), roughness: 0.9, flatShading: true }));
      mesh.name = 'Calella_Parc_Dalmau_Fulla';
      mesh.castShadow = mesh.receiveShadow = true;
      this.foliage.add(mesh);
    }
  }
}

/** Tronc (i capçada, si és de fulla perenne) d'un arbre de radi 1, amb el peu a l'origen. */
function treeGeometry(kind: string, low: number, crown: number, leaf: { colour: number; blobs: 'pi' | 'rodó' | 'xiprer' } | null): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const colour = new THREE.Color();
  const random = lottery(kind.length * 7919 + 13);
  const add = (g: THREE.BufferGeometry, hex: number, shade = 1): void => {
    const flat = g.index ? g.toNonIndexed() : g;
    flat.deleteAttribute('uv');
    const n = flat.getAttribute('position').count;
    const data = new Float32Array(n * 3);
    colour.setHex(hex).multiplyScalar(shade);
    for (let i = 0; i < n; i += 1) colour.toArray(data, i * 3);
    flat.setAttribute('color', new THREE.BufferAttribute(data, 3));
    parts.push(flat);
  };
  const limb = (from: THREE.Vector3, to: THREE.Vector3, r0: number, r1: number, hex: number): void => {
    const dir = to.clone().sub(from);
    const g = new THREE.CylinderGeometry(r1, r0, dir.length(), 5, 1, true).translate(0, dir.length() / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
    add(g.translate(from.x, from.y, from.z), hex);
  };
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const hex = kind === 'pi' ? COLOURS.escorcaPi : !leaf && kind !== 'arbre_amor' ? COLOURS.escorcaPlatan : COLOURS.escorca;
  if (kind === 'pi') {
    // Pi pinyer: tronc alt una mica tort, tres braços i capçada de para-sol
    const knee = v(0.07, low * 0.55, 0.03);
    const fork = v(0, low * 0.86, 0);
    limb(v(0, -0.12, 0), knee, 0.085, 0.07, hex);
    limb(v(0.066, low * 0.53, 0.028), fork, 0.072, 0.055, hex);
    for (let i = 0; i < 3; i += 1) {
      const a = (i * Math.PI * 2) / 3 + 0.4;
      limb(fork, v(Math.cos(a) * 0.45, low + crown * 0.4, Math.sin(a) * 0.45), 0.045, 0.02, hex);
    }
  } else limb(v(0, -0.12, 0), v(0, low + crown * (leaf ? 0.35 : 0.12), 0), kind === 'olivera' ? 0.17 : 0.09, 0.055, hex);
  if (leaf) {
    const blob = (x: number, y: number, z: number, r: number, h: number, shade: number): void => {
      const g = new THREE.IcosahedronGeometry(1, 0);
      g.rotateY(random() * 3).scale(r, h, r).translate(x, y, z);
      add(g, leaf.colour, shade);
    };
    if (leaf.blobs === 'pi') {
      blob(0, low + crown * 0.62, 0, 0.72, crown * 0.4, 1.08);
      for (let i = 0; i < 4; i += 1) {
        const a = (i * Math.PI) / 2 + 0.3;
        blob(Math.cos(a) * 0.52, low + crown * (0.36 + (i % 2) * 0.1), Math.sin(a) * 0.52, 0.5, crown * 0.34, 0.9 + (i % 3) * 0.08);
      }
    } else if (leaf.blobs === 'xiprer') {
      blob(0, low + crown * 0.42, 0, 0.98, crown * 0.44, 0.96);
      blob(0, low + crown * 0.66, 0, 0.66, crown * 0.36, 1.06);
    } else {
      blob(0, low + crown * 0.6, 0, 0.76, crown * 0.42, 1.08);
      for (let i = 0; i < 3; i += 1) {
        const a = (i * Math.PI * 2) / 3;
        blob(Math.cos(a) * 0.42, low + crown * (0.36 + i * 0.06), Math.sin(a) * 0.42, 0.6, crown * 0.36, 0.88 + i * 0.08);
      }
    }
  }
  const merged = mergeGeometries(parts, false);
  if (!merged) throw new Error(`No s'ha pogut fer l'arbre ${kind}`);
  return merged;
}
