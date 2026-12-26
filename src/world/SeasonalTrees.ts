import * as THREE from 'three';
import type { Month } from './SeasonCalendar';

/**
 * Arbres segons el mes. El nivell porta totes les capçades amb fulla d'estiu; en carregar cada zona,
 * les dels arbres de fulla caduca se separen una per una i es tornen a fer com toca al calendari:
 *
 *   novembre a gener   podats: braços curts acabats en un puny, sense fulla
 *   febrer             els arbres petits de carrer i els de l'amor floreixen; els plàtans treuen brots
 *   març i abril       fulla nova, clara i encara petita
 *   octubre            fulla groga i torrada
 *
 * Pins, alzines, palmeres i oliveres no perden la fulla i no es toquen. No cal regenerar el nivell,
 * i els arbres que s'hi afegeixin amb els mateixos materials també canvien.
 */

type Group = 'platan' | 'carrer' | 'ribera' | 'amor';

type Look =
  /** Capçada plena: color (null = el del nivell) i mida respecte de la d'estiu. */
  | { form: 'fulla'; colors: readonly (number | null)[]; scale: number }
  /** Branques amb un pom a cada punta: puny de la poda, brot o ram de flors. */
  | { form: 'branques'; colors: readonly number[]; tuft: number };

const PRUNED: Look = { form: 'branques', colors: [0x85735f], tuft: 0.1 };
const SPROUT: Look = { form: 'branques', colors: [0xa9c46a, 0x9dbb5a], tuft: 0.2 };
const SUMMER: Look = { form: 'fulla', colors: [null], scale: 1 };
const YOUNG: Look = { form: 'fulla', colors: [0x9dbb5a, 0xa9c46a], scale: 0.68 };
const SPRING: Look = { form: 'fulla', colors: [0x86ae4e, 0x7ba548], scale: 0.88 };
const AUTUMN: Look = { form: 'fulla', colors: [0xbb9a52, 0xa98546, 0x9d9a52, 0xb07c44], scale: 0.94 };
const BLOSSOM: Look = { form: 'branques', colors: [0xf6dfe6, 0xf0c3d2, 0xfaf0f0], tuft: 0.42 };
const PINK: Look = { form: 'branques', colors: [0xd9699b, 0xc9789c], tuft: 0.42 };
const JUDAS_LEAF: Look = { form: 'fulla', colors: [0x6f9a4c], scale: 1 };

/** Sense entrada, el mes és d'estiu. Poda al novembre i flor al febrer: decisió de l'usuari (25-12-2026). */
const CALENDAR: Readonly<Record<Group, Partial<Record<Month, Look>>>> = {
  platan: { 11: PRUNED, 12: PRUNED, 1: PRUNED, 2: SPROUT, 3: YOUNG, 4: SPRING, 10: AUTUMN },
  carrer: { 11: PRUNED, 12: PRUNED, 1: PRUNED, 2: BLOSSOM, 3: YOUNG, 4: SPRING, 10: AUTUMN },
  ribera: { 11: PRUNED, 12: PRUNED, 1: PRUNED, 2: SPROUT, 3: YOUNG, 4: SPRING, 10: AUTUMN },
  amor: { 11: PRUNED, 12: PRUNED, 1: PRUNED, 2: PINK, 3: PINK, 4: PINK, 5: JUDAS_LEAF, 6: JUDAS_LEAF, 7: JUDAS_LEAF, 8: JUDAS_LEAF, 9: JUDAS_LEAF, 10: AUTUMN },
};

const GROUP_BY_MATERIAL: Readonly<Record<string, Group>> = {
  Calella_Fulla_Platan: 'platan',
  Calella_Fulla_Generica: 'carrer',
  Calella_Flor_Rosa: 'amor',
};
/** Una capçada molt més alta que ampla és un pollancre o un àlber. */
const TALL_RATIO = 3;
/** Menys punts que això és el tros d'una capçada tallada entre dues zones. */
const MIN_CROWN_POINTS = 10;
const BARK: Readonly<Record<Group, number>> = { platan: 0xbdb4a4, ribera: 0xbdb4a4, carrer: 0x7a6250, amor: 0x7a6250 };
const LIMBS = 6;

interface Crown {
  group: Group;
  /** Triangles de la capçada: posicions seguides, 9 nombres per triangle. */
  tris: Float32Array;
  x: number;
  z: number;
  bottom: number;
  height: number;
  radius: number;
  isWhole: boolean;
  /** 0..1, sempre igual per al mateix arbre. */
  seed: number;
}

interface Foliage {
  root: THREE.Object3D;
  source: THREE.Mesh;
  crowns: Crown[];
  made: THREE.Mesh[];
}

export class SeasonalTrees {
  private readonly foliage: Foliage[] = [];
  private readonly leafMaterial = new THREE.MeshStandardMaterial({ name: 'Calella_Fulla_Estacio', vertexColors: true, roughness: 0.9, flatShading: true });
  private readonly branchGeometry = new Map<string, THREE.BufferGeometry>();

  /** `onMesh` i `onRemove`: el color progressiu ha de conèixer cada malla nova i oblidar les tretes. */
  constructor(
    private month: Month,
    private readonly onMesh: (mesh: THREE.Mesh) => void,
    private readonly onRemove: (mesh: THREE.Mesh) => void
  ) {}

  /** Una part de la ciutat acabada de carregar. Cal cridar-ho abans de registrar-la enlloc més. */
  addPart(root: THREE.Object3D): void {
    const sources: THREE.Mesh[] = [];
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && !Array.isArray(mesh.material) && GROUP_BY_MATERIAL[mesh.material.name]) sources.push(mesh);
    });
    for (const source of sources) {
      const item: Foliage = { root, source, crowns: splitCrowns(source), made: [] };
      this.foliage.push(item);
      this.rebuild(item);
    }
  }

  /** Part de la ciutat que ja no es fa servir (l'espai del tutorial). */
  removePart(root: THREE.Object3D): void {
    for (let i = this.foliage.length - 1; i >= 0; i--) if (this.foliage[i].root === root) this.foliage.splice(i, 1);
  }

  setMonth(month: Month): boolean {
    if (month === this.month) return false;
    this.month = month;
    for (const item of this.foliage) this.rebuild(item);
    return true;
  }

  private rebuild(item: Foliage): void {
    const { source, crowns } = item;
    // La malla del nivell només es fa servir de motlle: el seu lloc l'ocupen les del mes
    const parent = item.made[0]?.parent ?? source.parent;
    if (!parent) return;
    source.removeFromParent();
    for (const mesh of item.made) {
      mesh.removeFromParent();
      this.onRemove(mesh);
      (mesh as THREE.InstancedMesh).dispose?.();
    }
    const baseColor = (source.material as THREE.MeshStandardMaterial).color;
    const leafy: { crown: Crown; look: Extract<Look, { form: 'fulla' }> }[] = [];
    const bare = new Map<string, { look: Extract<Look, { form: 'branques' }>; group: Group; crowns: Crown[] }>();
    for (const crown of crowns) {
      const look = CALENDAR[crown.group][this.month] ?? SUMMER;
      if (look.form === 'fulla') leafy.push({ crown, look });
      else if (crown.isWhole) {
        const color = pick(look.colors, crown.seed);
        const key = `${color}/${look.tuft}/${BARK[crown.group]}`;
        const batch = bare.get(key) ?? { look: { ...look, colors: [color] }, group: crown.group, crowns: [] };
        batch.crowns.push(crown);
        bare.set(key, batch);
      }
    }
    item.made = [];
    if (leafy.length) item.made.push(new THREE.Mesh(leafGeometry(leafy, baseColor), this.leafMaterial));
    for (const [key, b] of bare) item.made.push(this.branches(key, b.look, b.group, b.crowns));
    item.made.forEach((mesh, i) => {
      mesh.name = `Calella_Arbres_Estacio_${i}`;
      mesh.position.copy(source.position);
      mesh.quaternion.copy(source.quaternion);
      mesh.scale.copy(source.scale);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      this.onMesh(mesh);
    });
  }

  private branches(key: string, look: Extract<Look, { form: 'branques' }>, group: Group, crowns: Crown[]): THREE.InstancedMesh {
    let shape = this.branchGeometry.get(key);
    if (!shape) this.branchGeometry.set(key, (shape = branchGeometry(BARK[group], look.colors[0], look.tuft)));
    // Còpia pròpia: qui treu una malla n'allibera la geometria
    const mesh = new THREE.InstancedMesh(shape.clone(), this.leafMaterial, crowns.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    crowns.forEach((c, i) => {
      q.setFromAxisAngle(UP, c.seed * Math.PI * 2);
      m.compose(new THREE.Vector3(c.x, c.bottom, c.z), q, new THREE.Vector3(c.radius, c.height, c.radius));
      mesh.setMatrixAt(i, m);
    });
    mesh.computeBoundingSphere();
    return mesh;
  }
}

const UP = new THREE.Vector3(0, 1, 0);

function pick<T>(list: readonly T[], seed: number): T {
  return list[Math.min(list.length - 1, Math.floor(seed * list.length))];
}

/** Capçades d'una malla: triangles units per la posició dels vèrtexs. */
function splitCrowns(mesh: THREE.Mesh): Crown[] {
  const group = GROUP_BY_MATERIAL[(mesh.material as THREE.Material).name];
  const pos = mesh.geometry.getAttribute('position');
  const index = mesh.geometry.getIndex();
  const corners = index ? index.count : pos.count;
  const ids = new Map<string, number>();
  const parent: number[] = [];
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const point = new Int32Array(corners);
  for (let c = 0; c < corners; c++) {
    const v = index ? index.getX(c) : c;
    const key = `${Math.round(pos.getX(v) * 20)},${Math.round(pos.getY(v) * 20)},${Math.round(pos.getZ(v) * 20)}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = parent.length;
      ids.set(key, id);
      parent.push(id);
    }
    point[c] = id;
  }
  for (let c = 0; c < corners; c += 3) {
    const a = find(point[c]);
    parent[find(point[c + 1])] = a;
    parent[find(point[c + 2])] = a;
  }
  const parts = new Map<number, { corners: number[]; points: Set<number> }>();
  for (let c = 0; c < corners; c++) {
    const r = find(point[c]);
    const part = parts.get(r) ?? { corners: [], points: new Set<number>() };
    part.corners.push(c);
    part.points.add(point[c]);
    parts.set(r, part);
  }
  return [...parts.values()].map((part) => {
    const tris = new Float32Array(part.corners.length * 3);
    const box = new THREE.Box3();
    const p = new THREE.Vector3();
    part.corners.forEach((c, i) => {
      p.fromBufferAttribute(pos, index ? index.getX(c) : c);
      p.toArray(tris, i * 3);
      box.expandByPoint(p);
    });
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(p);
    const radius = Math.max(size.x, size.z) / 2;
    const wave = Math.sin(center.x * 12.9898 + center.z * 78.233) * 43758.5453;
    return {
      group: group === 'carrer' && size.y / radius > TALL_RATIO ? 'ribera' : group,
      tris,
      x: center.x,
      z: center.z,
      bottom: box.min.y,
      height: size.y,
      radius,
      isWhole: part.points.size >= MIN_CROWN_POINTS,
      seed: wave - Math.floor(wave),
    };
  });
}

/** Capçades amb fulla en una sola malla. Creixen des de la base, on hi ha el tronc. */
function leafGeometry(items: { crown: Crown; look: Extract<Look, { form: 'fulla' }> }[], base: THREE.Color): THREE.BufferGeometry {
  const total = items.reduce((n, i) => n + i.crown.tris.length, 0);
  const position = new Float32Array(total);
  const color = new Float32Array(total);
  const c = new THREE.Color();
  let o = 0;
  for (const { crown, look } of items) {
    const hex = pick(look.colors, crown.seed);
    if (hex === null) c.copy(base);
    else c.setHex(hex);
    for (let i = 0; i < crown.tris.length; i += 3, o += 3) {
      position[o] = crown.x + (crown.tris[i] - crown.x) * look.scale;
      position[o + 1] = crown.bottom + (crown.tris[i + 1] - crown.bottom) * look.scale;
      position[o + 2] = crown.z + (crown.tris[i + 2] - crown.z) * look.scale;
      c.toArray(color, o);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  g.computeVertexNormals();
  return g;
}

/** Braços oberts des del tronc, dins d'una capçada de radi 1 i alçada 1, amb un pom a cada punta. */
function branchGeometry(bark: number, tuftColor: number, tuft: number): THREE.BufferGeometry {
  const position: number[] = [];
  const color: number[] = [];
  const add = (g: THREE.BufferGeometry, hex: number): void => {
    const flat = g.index ? g.toNonIndexed() : g;
    const c = new THREE.Color(hex);
    const p = flat.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      position.push(p.getX(i), p.getY(i), p.getZ(i));
      color.push(c.r, c.g, c.b);
    }
  };
  // L'alçada d'una capçada és més o menys 1,5 radis: es compensa perquè els poms quedin rodons
  const flatten = 1 / 1.5;
  for (let i = 0; i < LIMBS; i++) {
    const angle = (i / LIMBS) * Math.PI * 2;
    const inner = i % 2 === 1;
    const from = new THREE.Vector3(0, -0.12, 0);
    const to = new THREE.Vector3(Math.cos(angle) * (inner ? 0.32 : 0.62), inner ? 0.66 : 0.46, Math.sin(angle) * (inner ? 0.32 : 0.62));
    const dir = to.clone().sub(from);
    const limb = new THREE.CylinderGeometry(0.035, 0.06, dir.length(), 4, 1, true);
    limb.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize()));
    limb.translate(from.x + dir.x / 2, from.y + dir.y / 2, from.z + dir.z / 2);
    add(limb, bark);
    // Un puny de la poda és petit: amb vuit cares n’hi ha prou
    const pom = tuft < 0.15 ? new THREE.OctahedronGeometry(tuft, 0) : new THREE.IcosahedronGeometry(tuft, 0);
    pom.rotateY(angle * 1.7);
    pom.scale(1, flatten, 1);
    pom.translate(to.x, to.y, to.z);
    add(pom, tuftColor);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.computeVertexNormals();
  return g;
}
