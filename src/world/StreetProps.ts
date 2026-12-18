import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';

/**
 * Mobiliari urbà petit (fase 3, pas 4): bancs, papereres, jardineres, bicis aparcades i pilones.
 * Posicions a public/data/street_props.json (blender/build_street_props.py, OSM): els elements
 * cartografiats van a la seva coordenada; les pilones tanquen la boca dels carrers de vianants.
 *
 * Tot és low poly i es dibuixa amb un InstancedMesh per peça i material (poques crides de dibuix).
 * No bloquegen el pas: el jugador és un punt i la col·lisió continua sent la graella del nivell.
 */

type PropKind = 'bench' | 'bin' | 'planter' | 'bollard' | 'bikes';

interface PropsFile {
  props: { k: PropKind; lat: number; lon: number; yaw: number; src: string }[];
}

interface Part {
  geom: THREE.BufferGeometry;
  mat: THREE.Material;
  /** Peça dins el model (metres, +Z = cap on mira). */
  offset: THREE.Matrix4;
  shadow: boolean;
  /** Colors per instància (quadre de les bicis). */
  tint?: number[];
}

const mat = (hex: number, roughness = 0.8, metalness = 0): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color: hex, roughness, metalness, flatShading: true });

const M_IRON = mat(0x2f3440, 0.55, 0.3);
const M_WOOD = mat(0xa0703f, 0.85);
const M_BIN = mat(0x3d4a40, 0.7, 0.1);
const M_POT = mat(0xb4653c, 0.9);
const M_GREEN = mat(0x5b7d3a, 0.95);
const M_TYRE = mat(0x1f1f22, 0.9);
const M_FRAME = mat(0xffffff, 0.5, 0.2);
const M_SADDLE = mat(0x3a2a22, 0.8);

const at = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Matrix4 =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);

function benchParts(): Part[] {
  return [
    { geom: box(1.6, 0.06, 0.42), mat: M_WOOD, offset: at(0, 0.45, 0), shadow: true },
    { geom: box(1.6, 0.34, 0.05), mat: M_WOOD, offset: at(0, 0.72, -0.22, -0.18), shadow: true },
    { geom: box(0.06, 0.45, 0.44), mat: M_IRON, offset: at(-0.7, 0.225, 0), shadow: true },
    { geom: box(0.06, 0.45, 0.44), mat: M_IRON, offset: at(0.7, 0.225, 0), shadow: true },
  ];
}

function binParts(): Part[] {
  return [
    { geom: new THREE.CylinderGeometry(0.22, 0.2, 0.75, 8), mat: M_BIN, offset: at(0, 0.375, 0), shadow: true },
    { geom: new THREE.CylinderGeometry(0.24, 0.24, 0.05, 8), mat: M_IRON, offset: at(0, 0.77, 0), shadow: false },
  ];
}

function planterParts(): Part[] {
  return [
    { geom: box(1.0, 0.55, 0.6), mat: M_POT, offset: at(0, 0.275, 0), shadow: true },
    { geom: new THREE.IcosahedronGeometry(0.42, 0), mat: M_GREEN, offset: at(0, 0.72, 0), shadow: true },
  ];
}

function bollardParts(): Part[] {
  return [
    { geom: new THREE.CylinderGeometry(0.08, 0.1, 0.85, 8), mat: M_IRON, offset: at(0, 0.425, 0), shadow: true },
    { geom: new THREE.CylinderGeometry(0.11, 0.11, 0.06, 8), mat: M_IRON, offset: at(0, 0.88, 0), shadow: false },
  ];
}

/** Tres bicis l'una al costat de l'altra, perpendiculars al carrer. */
function bikeParts(rackCount: number): Part[] {
  const parts: Part[] = [];
  const colors = [0x2f6db5, 0xc23b2e, 0x2f8f6a, 0xe0b23a, 0xf2efe8, 0x23262c];
  const tint: number[] = [];
  for (let i = 0; i < rackCount; i++) tint.push(colors[(i * 7 + 3) % colors.length]);
  for (const bx of [-0.7, 0, 0.7]) {
    const wheel = new THREE.TorusGeometry(0.33, 0.03, 4, 14);
    parts.push({ geom: wheel, mat: M_TYRE, offset: at(bx, 0.34, 0.52, 0, Math.PI / 2), shadow: true });
    parts.push({ geom: wheel, mat: M_TYRE, offset: at(bx, 0.34, -0.52, 0, Math.PI / 2), shadow: true });
    parts.push({ geom: box(0.04, 0.04, 0.62), mat: M_FRAME, offset: at(bx, 0.74, 0.02), shadow: true, tint });
    parts.push({ geom: box(0.04, 0.04, 0.7), mat: M_FRAME, offset: at(bx, 0.52, 0.1, -0.75), shadow: true, tint });
    parts.push({ geom: box(0.04, 0.5, 0.04), mat: M_FRAME, offset: at(bx, 0.55, -0.26, 0.25), shadow: true, tint });
    parts.push({ geom: box(0.04, 0.04, 0.5), mat: M_FRAME, offset: at(bx, 0.34, -0.3), shadow: false, tint });
    parts.push({ geom: box(0.04, 0.4, 0.04), mat: M_IRON, offset: at(bx, 0.62, 0.48, -0.25), shadow: false });
    parts.push({ geom: box(0.46, 0.035, 0.035), mat: M_IRON, offset: at(bx, 0.95, 0.42), shadow: false });
    parts.push({ geom: box(0.12, 0.05, 0.24), mat: M_SADDLE, offset: at(bx, 0.84, -0.32), shadow: false });
  }
  return parts;
}

export class StreetProps {
  readonly group = new THREE.Group();
  private counts: Partial<Record<PropKind, number>> = {};

  constructor(private readonly loader: CalellaLoader) {
    this.group.name = 'Calella_StreetProps';
  }

  async load(url = import.meta.env.BASE_URL + 'data/street_props.json'): Promise<void> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as PropsFile;
    const byKind = new Map<PropKind, THREE.Matrix4[]>();
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    for (const p of data.props) {
      const pos = this.loader.latLonToLocal(p.lat, p.lon);
      // Mai dins d'un edifici o fora del nivell (coordenades d'OSM poc precises)
      if (this.loader.isBlocked(pos.x, pos.z)) continue;
      const y = this.loader.getGroundHeight(pos.x, pos.z);
      q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, p.yaw);
      const m = new THREE.Matrix4().compose(new THREE.Vector3(pos.x, y, pos.z), q, one);
      const list = byKind.get(p.k) ?? [];
      list.push(m);
      byKind.set(p.k, list);
    }
    const partsFor = (k: PropKind, n: number): Part[] =>
      k === 'bench' ? benchParts() : k === 'bin' ? binParts() : k === 'planter' ? planterParts() : k === 'bollard' ? bollardParts() : bikeParts(n);
    const tmp = new THREE.Matrix4();
    const color = new THREE.Color();
    for (const [kind, mats] of byKind) {
      this.counts[kind] = mats.length;
      for (const part of partsFor(kind, mats.length)) {
        const mesh = new THREE.InstancedMesh(part.geom, part.mat, mats.length);
        mats.forEach((m, i) => {
          mesh.setMatrixAt(i, tmp.multiplyMatrices(m, part.offset));
          if (part.tint) mesh.setColorAt(i, color.setHex(part.tint[i]));
        });
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.computeBoundingSphere();
        mesh.castShadow = part.shadow;
        mesh.receiveShadow = true;
        mesh.name = `StreetProp_${kind}`;
        this.group.add(mesh);
      }
    }
  }

  getCounts(): Partial<Record<PropKind, number>> {
    return { ...this.counts };
  }
}
