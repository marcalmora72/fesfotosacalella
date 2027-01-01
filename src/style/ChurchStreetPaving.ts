import * as THREE from 'three';

/**
 * Paviment del carrer de l'Església, tram de vianants: de la plaça de l'Ajuntament al carrer de
 * Cervantes.
 *
 * Mesurat sobre Google Street View (maig de 2016 i juny de 2017, números 20, 63, 173 i 238; cap foto
 * copiada): rajola clara de 40 × 40 cm ratllada en cinc tires de 8 cm, posada a junta seguida, amb una
 * greca granat de dotze rajoles d'ample que fa ziga-zaga i es repeteix cada divuit. L'escala surt de
 * suposar la càmera a 2,5 m de terra, que dona justament la mida comercial de 40 cm.
 *
 * El nivell porta tots els carrers de vianants en una sola capa (`Calella_Paviment`). Aquí es retalla
 * la franja d'aquest carrer en carregar cada zona i se li dona material propi, sense tocar cap fitxer
 * generat amb Blender: si es refà el nivell, continua funcionant.
 */

/** Nom del material: conté «Paviment» perquè soni a llambordes i es mulli com la resta. */
export const CHURCH_STREET_MATERIAL = 'Calella_Paviment_Esglesia';

const TILE_M = 0.4;
const STRIPS_PER_TILE = 5;
/** Rajoles de costat que té el dibuix repetit (dues girades de la greca: 7,2 m). */
const REPEAT = 18;
const PERIOD_M = REPEAT * TILE_M;
/** Amplada de la greca, en rajoles; la resta fins a la façana és clara. */
const FRET_COLUMNS = 12;
/**
 * El generador del nivell dibuixa els carrers de vianants de 7 m. El marge recull les restes de la vora i no pot passar
 * de 4,8 m: més enllà el dibuix es repetiria i sortiria una segona greca.
 */
const HALF_WIDTH_M = 4.7;

/** Eix del carrer (lat, lon): vies 210277931 i 297840690, © OpenStreetMap contributors (ODbL). */
const AXIS: readonly [number, number][] = [
  [41.613272, 2.6576385],
  [41.6134462, 2.6581981],
  [41.6136434, 2.6588474],
  [41.6137271, 2.6590884],
  [41.6138664, 2.6595539],
  [41.6142765, 2.6607794],
  [41.6146026, 2.6617162],
  [41.6147715, 2.6622411],
  [41.614947, 2.6627249],
  [41.6152477, 2.663614],
  [41.615632, 2.6646929],
  [41.6159818, 2.6657482],
  [41.6163075, 2.6667711],
  [41.6166702, 2.6677907],
];
// ---------------------------------------------------------------------------
// Textura
// ---------------------------------------------------------------------------

/** Cert si la rajola és granat. `col` va del costat de mar al de muntanya; `row` segueix el carrer. */
export function isFretTile(col: number, row: number): boolean {
  if (col < 0 || col >= FRET_COLUMNS) return false;
  if (col <= 1) return row >= 1 && row <= 9;
  if (col === 2) return row === 1 || row === 9;
  if (col <= 8) return row === 0 || row === 1 || row === 9 || row === 10;
  if (col === 9) return row === 0 || row === 10;
  return row === 0 || row >= 10;
}

let texture: THREE.CanvasTexture | null = null;

function getTexture(): THREE.CanvasTexture {
  if (texture) return texture;
  // Al mòbil, la meitat de resolució: 1,6 MB de memòria gràfica en lloc de 6,2
  const stripPx = window.matchMedia('(pointer: coarse)').matches ? 6 : 12;
  const tilePx = stripPx * STRIPS_PER_TILE;
  const size = tilePx * REPEAT;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d')!;
  // Atzar amb llavor: el terra és igual a cada partida
  let seed = 1789;
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const margin = (REPEAT - FRET_COLUMNS) / 2;
  const line = stripPx / 12;

  for (let row = 0; row < REPEAT; row++) {
    for (let c = 0; c < REPEAT; c++) {
      const x = c * tilePx;
      const y = size - (row + 1) * tilePx; // v = 0 és a baix del llenç
      const red = isFretTile(c - margin, row);
      const base = red ? [140, 96, 92] : [216, 215, 205];
      const tone = 0.96 + rnd() * 0.07;
      for (let s = 0; s < STRIPS_PER_TILE; s++) {
        const t = tone * (0.985 + rnd() * 0.03);
        g.fillStyle = `rgb(${base.map((v) => Math.round(v * t)).join(',')})`;
        g.fillRect(x, y + s * stripPx, tilePx, stripPx);
      }
      // Ratlles de les tires (creuen el carrer) i junta entre columnes, una mica més marcada
      g.fillStyle = red ? 'rgba(70, 42, 40, 0.5)' : 'rgba(92, 88, 78, 0.62)';
      for (let s = 0; s < STRIPS_PER_TILE; s++) g.fillRect(x, y + s * stripPx, tilePx, 1.6 * line);
      g.fillStyle = red ? 'rgba(60, 38, 36, 0.62)' : 'rgba(82, 78, 70, 0.68)';
      g.fillRect(x, y, 2 * line, tilePx);
    }
  }
  // Gra fi de la pedra artificial
  const img = g.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rnd() - 0.5) * 16;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);

  texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

let material: THREE.MeshStandardMaterial | null = null;

function getMaterial(source: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  if (material) return material;
  material = source.clone();
  material.name = CHURCH_STREET_MATERIAL;
  material.map = getTexture();
  material.color.setHex(0xffffff);
  return material;
}

// ---------------------------------------------------------------------------
// Retall de la franja
// ---------------------------------------------------------------------------

/** Vèrtex: posició i normal locals (0-5) i posició al món (x, z) (6-7). */
type Vert = number[];
/** Semiplà a·x + b·z + c ≥ 0, en coordenades del món. */
type Plane = [number, number, number];

export interface PavingSection {
  planes: Plane[];
  /** Origen, direcció i metres de carrer recorreguts a l'origen. */
  x: number;
  z: number;
  dx: number;
  dz: number;
  start: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Trams del carrer. No s'interromp a cap cruïlla: hi mana aquest terra (petició de l'usuari, 31-12-2026). */
export function buildChurchStreetSections(toLocal: (lat: number, lon: number) => { x: number; z: number }): PavingSection[] {
  return buildSections(AXIS.map(([lat, lon]) => toLocal(lat, lon)), HALF_WIDTH_M);
}

/** Trams d'un eix en coordenades locals, tallats per la bisectriu perquè no se superposin als girs. */
export function buildSections(pts: readonly { x: number; z: number }[], halfWidth: number): PavingSection[] {
  const dirs = pts.slice(1).map((p, i) => {
    const l = Math.hypot(p.x - pts[i].x, p.z - pts[i].z);
    return { x: (p.x - pts[i].x) / l, z: (p.z - pts[i].z) / l, l };
  });
  const sections: PavingSection[] = [];
  let start = 0;
  dirs.forEach((d, i) => {
    const a = pts[i];
    const b = pts[i + 1];
    const prev = dirs[i - 1] ?? d;
    const next = dirs[i + 1] ?? d;
    const inX = d.x + prev.x;
    const inZ = d.z + prev.z;
    const outX = d.x + next.x;
    const outZ = d.z + next.z;
    const side = d.x * a.z - d.z * a.x;
    sections.push({
      planes: [
        [inX, inZ, -(inX * a.x + inZ * a.z)],
        [-outX, -outZ, outX * b.x + outZ * b.z],
        [d.z, -d.x, side + halfWidth],
        [-d.z, d.x, -side + halfWidth],
      ],
      x: a.x,
      z: a.z,
      dx: d.x,
      dz: d.z,
      start,
      minX: Math.min(a.x, b.x) - halfWidth,
      maxX: Math.max(a.x, b.x) + halfWidth,
      minZ: Math.min(a.z, b.z) - halfWidth,
      maxZ: Math.max(a.z, b.z) + halfWidth,
    });
    start += d.l;
  });
  return sections;
}

/** Parteix un polígon convex per un semiplà. */
function split(poly: Vert[], [a, b, c]: Plane): { inside: Vert[]; outside: Vert[] } {
  const inside: Vert[] = [];
  const outside: Vert[] = [];
  const dist = poly.map((v) => a * v[6] + b * v[7] + c);
  poly.forEach((v, i) => {
    const j = (i + 1) % poly.length;
    if (dist[i] >= 0) inside.push(v);
    if (dist[i] <= 0) outside.push(v);
    if (dist[i] * dist[j] < 0) {
      const t = dist[i] / (dist[i] - dist[j]);
      const cut = v.map((n, k) => n + (poly[j][k] - n) * t);
      inside.push(cut);
      outside.push(cut);
    }
  });
  return { inside: inside.length > 2 ? inside : [], outside: outside.length > 2 ? outside : [] };
}

function toGeometry(polys: { verts: Vert[]; uv: (v: Vert) => [number, number] }[]): THREE.BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (const { verts, uv: uvOf } of polys) {
    const first = position.length / 3;
    for (const v of verts) {
      position.push(v[0], v[1], v[2]);
      normal.push(v[3], v[4], v[5]);
      uv.push(...uvOf(v));
    }
    for (let k = 1; k < verts.length - 1; k++) index.push(first, first + k, first + k + 1);
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geom.setIndex(index);
  return geom;
}

/** Terra propi d'un carrer: nom del material, metres que cobreix una repetició i com es fa el material. */
export interface StreetPaving {
  name: string;
  periodM: number;
  material: (source: THREE.MeshStandardMaterial) => THREE.MeshStandardMaterial;
}

export const CHURCH_STREET_PAVING: StreetPaving = { name: CHURCH_STREET_MATERIAL, periodM: PERIOD_M, material: getMaterial };

/**
 * Separa d'una malla `Calella_Paviment` la part que és dins d'un carrer i la retorna com una malla germana
 * amb el seu paviment. Retorna null si la malla no toca el carrer.
 */
export function carveStreet(mesh: THREE.Mesh, sections: readonly PavingSection[], paving: StreetPaving): THREE.Mesh | null {
  mesh.updateWorldMatrix(true, false);
  const box = new THREE.Box3().setFromObject(mesh);
  const near = sections.filter((s) => s.maxX > box.min.x && s.minX < box.max.x && s.maxZ > box.min.z && s.minZ < box.max.z);
  if (near.length === 0) return null;

  const source = mesh.geometry as THREE.BufferGeometry;
  const pos = source.getAttribute('position');
  const nor = source.getAttribute('normal');
  const idx = source.getIndex();
  const w = new THREE.Vector3();
  const vert = (i: number): Vert => {
    w.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    return [pos.getX(i), pos.getY(i), pos.getZ(i), nor?.getX(i) ?? 0, nor?.getY(i) ?? 1, nor?.getZ(i) ?? 0, w.x, w.z];
  };
  const worldUv = (): [number, number] => [0, 0]; // les posa després applyWorldUv
  const street: { verts: Vert[]; uv: (v: Vert) => [number, number] }[] = [];
  const rest: typeof street = [];

  const count = idx ? idx.count : pos.count;
  for (let t = 0; t < count; t += 3) {
    let pending: Vert[][] = [[0, 1, 2].map((k) => vert(idx ? idx.getX(t + k) : t + k))];
    for (const s of near) {
      const left: Vert[][] = [];
      for (const poly of pending) {
        const xs = poly.map((v) => v[6]);
        const zs = poly.map((v) => v[7]);
        if (Math.min(...xs) > s.maxX || Math.max(...xs) < s.minX || Math.min(...zs) > s.maxZ || Math.max(...zs) < s.minZ) {
          left.push(poly);
          continue;
        }
        const outside: Vert[][] = [];
        let inside = poly;
        for (const plane of s.planes) {
          const parts = split(inside, plane);
          if (parts.outside.length) outside.push(parts.outside);
          inside = parts.inside;
          if (!inside.length) break;
        }
        if (!inside.length) {
          left.push(poly); // no toca la franja: es queda sencer, sense talls inútils
          continue;
        }
        left.push(...outside);
        street.push({
          verts: inside,
          uv: (v) => {
            const x = v[6] - s.x;
            const z = v[7] - s.z;
            const across = x * s.dz - z * s.dx; // positiu cap a muntanya
            const along = s.start + x * s.dx + z * s.dz;
            return [across / paving.periodM + 0.5, along / paving.periodM];
          },
        });
      }
      pending = left;
    }
    for (const verts of pending) rest.push({ verts, uv: worldUv });
  }
  if (street.length === 0) return null;

  mesh.geometry = toGeometry(rest);
  source.dispose();
  const surface = new THREE.Mesh(toGeometry(street), paving.material(mesh.material as THREE.MeshStandardMaterial));
  surface.name = `${paving.name}_${mesh.name}`;
  surface.position.copy(mesh.position);
  surface.quaternion.copy(mesh.quaternion);
  surface.scale.copy(mesh.scale);
  surface.userData = { ...mesh.userData };
  return surface;
}
