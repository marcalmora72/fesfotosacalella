import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CalellaLoader } from '../CalellaLoader';
import { stations } from './RieraCanalPlan';
import { BED_SHARE, ReachCut, torrents, type Torrent } from './TorrentPlan';
import { Soup, type V3 } from './Underpasses';

/**
 * Torrents naturals de Calella: el llit de sauló, els marges d'herba, el canyar i, on el torrent passa
 * per sota d'un carrer, el mur amb la boca i la barana. S'hi pot baixar caminant.
 * Dades a src/data/torrents.json. PROVISIONAL: fondària del llit i posició de cada mata.
 */
const TUNING = {
  stepM: 3,
  /** La vora d'herba tapa el tall del terra del nivell. */
  lip: { widthM: 0.7, liftM: 0.1 },
  reeds: { stepM: 1.15, sectorM: 90, offsetM: [0.2, 1.7], scale: [0.75, 1.25] },
  mouth: { widthM: 1.7, heightM: 0.85 },
  parapet: { heightM: 0.35, thickM: 0.35, railM: 1 },
};

const UP: V3 = [0, 1, 0];

export class Torrents {
  readonly group = new THREE.Group();
  private readonly bed = new Soup();
  private readonly bank = new Soup();
  private readonly wall = new Soup();
  private readonly dark = new Soup();
  private readonly rail = new Soup();

  constructor(
    scene: THREE.Scene,
    private readonly loader: CalellaLoader
  ) {
    this.group.name = 'Calella_Torrents';
    const reeds = new Map<string, THREE.Matrix4[]>();
    for (const torrent of torrents) {
      for (const reach of torrent.trams) {
        const cut = new ReachCut(reach, (x, z) => loader.getGroundHeight(x, z));
        loader.addGroundCut(cut);
        this.trench(cut);
        this.plantReeds(cut, reeds);
      }
      this.plantTrees(torrent);
    }
    const add = (name: string, soup: Soup, color: number, roughness = 1, casts = false) => {
      const material = new THREE.MeshStandardMaterial({ name: `Calella_Torrent_${name}`, color, roughness });
      const mesh = soup.mesh(`Calella_Torrent_${name}`, material, casts);
      if (mesh) this.group.add(mesh);
    };
    add('Sorra', this.bed, 0xc2ab84);
    add('Herba', this.bank, 0x7f8f52);
    add('Mur', this.wall, 0xb9b3a6, 0.9, true);
    add('Boca', this.dark, 0x1b1b1a);
    add('Barana', this.rail, 0x8d9194, 0.5, true);
    this.drawReeds(reeds);
    scene.add(this.group);
  }

  private y(x: number, z: number): number {
    return this.loader.getGroundHeight(x, z);
  }

  private trench(cut: ReachCut): void {
    const { eix, widthM, comenca, acaba } = cut.reach;
    const half = widthM / 2;
    const lip = 1 + TUNING.lip.widthM / half;
    const rows = stations(eix, half, TUNING.stepM).map(({ left, right }) => {
      const at = (n: number): V3 => {
        const t = (n + 1) / 2;
        const [x, z] = [left[0] + (right[0] - left[0]) * t, left[1] + (right[1] - left[1]) * t];
        return [x, this.y(x, z) + (Math.abs(n) > BED_SHARE + 0.01 ? TUNING.lip.liftM : 0.05), z];
      };
      return [-lip, -1, -BED_SHARE, BED_SHARE, 1, lip].map(at);
    });
    // Als caps oberts el llit s'allarga una mica per sobre del terra i en tapa el tall
    const beyond = (s: number, inward: 1 | -1): V3[] => {
      const [p, q] = [cut.at(s), cut.at(s + inward)];
      const [dx, dz] = [(p[0] - q[0]) * TUNING.lip.widthM, (p[1] - q[1]) * TUNING.lip.widthM];
      return rows[inward === 1 ? 0 : rows.length - 1].map(([x, , z]): V3 => [x + dx, this.y(x + dx, z + dz) + 0.02, z + dz]);
    };
    const [before, after] = [comenca === 'obert' ? [beyond(0, 1)] : [], acaba === 'obert' ? [beyond(cut.length, -1)] : []];
    rows.unshift(...before);
    rows.push(...after);
    for (let i = 0; i + 1 < rows.length; i++) {
      for (let k = 0; k < 5; k++) {
        (k === 2 ? this.bed : this.bank).quad(rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k], UP);
      }
    }
    if (comenca === 'mur') this.headwall(cut, 0, 1);
    if (acaba === 'mur') this.headwall(cut, cut.length, -1);
  }

  /** Mur de través on el torrent s'enfila sota un carrer, amb la boca fosca i la barana a dalt. */
  private headwall(cut: ReachCut, s: number, inward: 1 | -1): void {
    const p = cut.at(s);
    const q = cut.at(s + inward);
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const [dx, dz] = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
    const half = cut.reach.widthM / 2 + 0.3;
    const top = Math.max(...[-half, 0, half].map((n) => this.y(p[0] - dx * 0.4 - dz * n, p[1] - dz * 0.4 + dx * n))) + TUNING.parapet.heightM;
    const floor = this.y(p[0] + dx * 0.1, p[1] + dz * 0.1);
    const T = TUNING.parapet;
    const at = (n: number, y: number, out: number): V3 => [p[0] + dx * out - dz * n, y, p[1] + dz * out + dx * n];
    const mid = (top + floor - 0.3) / 2;
    this.wall.bar(at(-half, mid, -T.thickM / 2 + 0.05), at(half, mid, -T.thickM / 2 + 0.05), T.thickM, top - floor + 0.3);
    const m = TUNING.mouth;
    this.dark.quad(at(-m.widthM / 2, floor, 0.08), at(m.widthM / 2, floor, 0.08), at(m.widthM / 2, floor + m.heightM, 0.08), at(-m.widthM / 2, floor + m.heightM, 0.08), [dx, 0, dz]);
    for (const h of [0.35, 0.65, T.railM]) this.rail.bar(at(-half, top + h, -0.12), at(half, top + h, -0.12), 0.05, 0.05);
    for (let k = 0; k <= 4; k++) {
      const n = -half + (2 * half * k) / 4;
      this.rail.bar(at(n, top, -0.12), at(n, top + T.railM, -0.12), 0.05, 0.05);
    }
    loaderSolid(this.loader, [at(-half, 0, -T.thickM), at(half, 0, -T.thickM), at(half, 0, 0.1), at(-half, 0, 0.1)]);
  }

  // ---------- Vegetació ----------

  private plantReeds(cut: ReachCut, out: Map<string, THREE.Matrix4[]>): void {
    const T = TUNING.reeds;
    const random = seeded(Math.round(cut.length * 10));
    for (let s = 1; s < cut.length - 1; s += T.stepM) {
      const p = cut.at(s);
      const q = cut.at(s + 0.5);
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      for (const side of [-1, 1]) {
        const roll = random();
        const n = side * (cut.reach.widthM / 2 + T.offsetM[0] + random() * (T.offsetM[1] - T.offsetM[0]));
        const [turn, size] = [random() * Math.PI * 2, T.scale[0] + random() * (T.scale[1] - T.scale[0])];
        // Clarianes cada 40-60 m per poder veure el llit i creuar-lo
        const clearing = Math.sin(s / 8.5) > 0.82;
        const x = p[0] - ((q[1] - p[1]) / len) * n;
        const z = p[1] + ((q[0] - p[0]) / len) * n;
        if (roll > cut.reach.canyes || clearing || this.loader.isBlocked(x, z)) continue;
        const key = `${Math.floor(x / T.sectorM)}_${Math.floor(z / T.sectorM)}`;
        const list = out.get(key) ?? [];
        list.push(new THREE.Matrix4().makeRotationY(turn).scale(new THREE.Vector3(size, size, size)).setPosition(x, this.y(x, z) - 0.05, z));
        out.set(key, list);
      }
    }
  }

  private drawReeds(sectors: Map<string, THREE.Matrix4[]>): void {
    const geometry = reedClump();
    const material = new THREE.MeshStandardMaterial({ name: 'Calella_Torrent_Canyes', color: 0x8fa05c, roughness: 1, side: THREE.DoubleSide });
    for (const [key, list] of sectors) {
      const mesh = new THREE.InstancedMesh(geometry, material, list.length);
      list.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.name = `Calella_Torrent_Canyes_${key}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      this.group.add(mesh);
    }
  }

  private plantTrees(torrent: Torrent): void {
    const [trunks, pines, oaks]: THREE.BufferGeometry[][] = [[], [], []];
    for (const [x, z, kind] of torrent.arbres) {
      const random = seeded(Math.round(x * 31 + z * 17));
      const y = this.y(x, z);
      const pine = kind === 'pi';
      const height = (pine ? 8.5 : 4.2) * (0.85 + random() * 0.3);
      const radius = (pine ? 4 : 3) * (0.85 + random() * 0.3);
      const trunk = new THREE.CylinderGeometry(0.16, 0.28, height, 6, 1, true).toNonIndexed();
      trunk.translate(x, y + height / 2 - 0.2, z);
      trunks.push(trunk);
      const crown = new THREE.IcosahedronGeometry(radius, 1);
      crown.scale(1, pine ? 0.42 : 0.8, 1);
      crown.rotateY(random() * 6);
      crown.translate(x, y + height + (pine ? 0.4 : 0.9), z);
      (pine ? pines : oaks).push(crown);
      loaderSolid(this.loader, [[x - 0.3, 0, z - 0.3], [x + 0.3, 0, z - 0.3], [x + 0.3, 0, z + 0.3], [x - 0.3, 0, z + 0.3]]);
    }
    for (const [name, parts, color] of [['Troncs', trunks, 0x6b5039], ['Pins', pines, 0x3f6334], ['Alzines', oaks, 0x4c6138]] as const) {
      if (parts.length === 0) continue;
      const mesh = new THREE.Mesh(mergeGeometries([...parts]), new THREE.MeshStandardMaterial({ name: `Calella_Torrent_${name}`, color, roughness: 0.95, flatShading: true }));
      mesh.name = `Calella_Torrent_${torrent.id}_${name}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }
}

function loaderSolid(loader: CalellaLoader, corners: V3[]): void {
  loader.addSolidFootprint(corners.map(([x, , z]) => [x, z]));
}

/** Mata de canya: tiges fines de 3 a 4,5 m amb fulles que cauen cap enfora. */
function reedClump(): THREE.BufferGeometry {
  const random = seeded(1932);
  const v: number[] = [];
  for (let i = 0; i < 12; i++) {
    const a = random() * Math.PI * 2;
    const r = Math.sqrt(random()) * 0.8;
    const [x, z, h] = [Math.cos(a) * r, Math.sin(a) * r, 2.7 + random() * 1.8];
    const [lx, lz] = [Math.cos(a) * h * 0.12, Math.sin(a) * h * 0.12];
    const [sx, sz] = [-Math.sin(a) * 0.04, Math.cos(a) * 0.04];
    v.push(x - sx, 0, z - sz, x + sx, 0, z + sz, x + lx, h, z + lz);
    for (let k = 0; k < 7; k++) {
      const t = 0.22 + k * 0.12;
      const b = a + k * 2.4 + random();
      const [px, py, pz] = [x + lx * t, h * t, z + lz * t];
      const [ox, oz] = [Math.cos(b), Math.sin(b)];
      v.push(px - oz * 0.12, py + 0.3, pz + ox * 0.12, px + oz * 0.12, py + 0.3, pz - ox * 0.12, px + ox * 0.75, py - 0.05, pz + oz * 0.75);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** Atzar repetible: el torrent és sempre el mateix. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
