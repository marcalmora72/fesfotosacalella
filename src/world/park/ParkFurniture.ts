import * as THREE from 'three';
import type { ParkItem } from './ParkPatch';
import type { ParkKit } from './ParkKit';

/**
 * Peces del Parc Dalmau: fonts, bancs, fanals, jocs, edificis petits i escultures. Cada funció dibuixa la peça
 * amb l'origen al terra, +z cap on mira i x cap a la seva esquerra. Les mides han de quadrar amb les dels
 * obstacles de blender/build_parc_dalmau.py.
 *
 * Aspecte segons fotografies públiques i les de l'usuari, només com a referència visual. PROVISIONAL: mides
 * (± 0,3 m).
 */

const C = {
  crema: 0xe6d5b4,
  pedra: 0xcfc4ac,
  blanc: 0xefece2,
  formigo: 0xb9b2a3,
  teula: 0xb4553c,
  taronja: 0xc8583a,
  fusta: 0xb98a55,
  fustaFosca: 0x8a6238,
  acer: 0x6f8592,
  plata: 0xb9c0c4,
  ferro: 0x3b4044,
  bronze: 0x5d5238,
  verd: 0x3f6d4a,
  granat: 0x7a2a30,
  vermell: 0xc23a2e,
  groc: 0xe0b23a,
  blau: 0x3f78ad,
  heura: 0x55793f,
  glicina: 0x8b78b4,
  terra: 0x7d6446,
  carbo: 0x35342f,
  rajola: 0x2f6a45,
  ocre: 0xd8c196,
  grana: 0xb8604c,
  fustaGrisa: 0x7b6a58,
  castanyer: 0x9c6237,
};

/** Bombeta d’un fanal i alçada del terra a sota (StreetLamps). */
type Bulb = { bulb: THREE.Vector3; groundY: number };
type Build = (k: ParkKit, i: ParkItem, bulbs: Bulb[]) => void;

/** Rotllana de punts. */
const around = (n: number, r: number, from = 0): [number, number][] =>
  Array.from({ length: n }, (_, i) => [Math.cos(from + (i * Math.PI * 2) / n) * r, Math.sin(from + (i * Math.PI * 2) / n) * r]);

/** Pica rodona amb aigua: vora, parets i làmina. */
function basin(k: ParkKit, r: number, h: number, finish: number, water = 0.12): void {
  const ring = new THREE.LatheGeometry(
    [[r - 0.34, 0], [r - 0.34, h], [r + 0.04, h], [r + 0.04, h - 0.12], [r - 0.04, h - 0.14], [r - 0.02, 0.1], [r + 0.06, 0], [r + 0.06, -0.4]]
      .reverse()
      .map(([x, y]) => new THREE.Vector2(x, y)),
    28
  );
  k.add(finish, ring);
  k.cyl('aigua', r - 0.32, r - 0.32, 0.04, 0, h - water - 0.04, 0, 24);
}

function gableRoof(k: ParkKit, w: number, d: number, y: number, rise: number, finish: number): void {
  const [x, z] = [w / 2 + 0.3, d / 2 + 0.3];
  const t: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];
  k.quads(finish, [
    [[-x, y, z], [x, y, z], [x, y + rise, 0], [-x, y + rise, 0]],
    [[x, y, -z], [-x, y, -z], [-x, y + rise, 0], [x, y + rise, 0]],
  ], [t, t]);
  k.quads(0xdcd4c4, [
    [[x, y, -z], [-x, y, -z], [-x, y, z], [x, y, z]].reverse() as THREE.Vector3Tuple[],
    [[-x, y, -z], [-x, y, z], [-x, y + rise, 0], [-x, y + rise, 0]],
    [[x, y, z], [x, y, -z], [x, y + rise, 0], [x, y + rise, 0]],
  ], [t, t, t]);
}

const BUILD: Record<string, Build> = {
  // ------------------------------------------------------------ mobiliari
  banc: (k, i) => {
    if (i.var) {
      // Banc de llistons amb peus de ferro
      for (let n = 0; n < 4; n += 1) k.box(C.fusta, 1.8, 0.04, 0.1, 0, 0.42, -0.17 + n * 0.125);
      for (let n = 0; n < 4; n += 1) k.box(C.fusta, 1.8, 0.1, 0.035, 0, 0.52 + n * 0.115, -0.25 - n * 0.03);
      for (const x of [-0.78, 0.78]) {
        k.bar(C.ferro, 0.025, [x, 0, 0.24], [x, 0.62, 0.24], 5);
        k.bar(C.ferro, 0.025, [x, 0, -0.24], [x, 0.98, -0.36], 5);
        k.bar(C.ferro, 0.025, [x, 0.62, 0.24], [x, 0.62, -0.3], 5);
      }
      return;
    }
    k.box(C.pedra, 1.9, 0.14, 0.52, 0, 0.38, 0);
    for (const x of [-0.62, 0.62]) k.box(C.formigo, 0.26, 0.5, 0.4, x, -0.12, 0);
  },
  fanal: (k, i, bulbs) => {
    if (i.var) {
      // Fanal negre del jardí de l'Estany: bàcul acabat en rotllana i campana penjada
      k.cyl(C.carbo, 0.07, 0.11, 0.9, 0, 0, 0);
      k.cyl(C.carbo, 0.045, 0.06, 3.2, 0, 0.9, 0);
      k.add(C.carbo, new THREE.TorusGeometry(0.3, 0.035, 5, 18, Math.PI * 1.6).rotateZ(-Math.PI * 0.1).translate(0.12, 4.32, 0));
      k.cyl(C.carbo, 0.05, 0.34, 0.24, 0.2, 3.78, 0, 12);
      k.ball('bombeta', 0.13, 0.2, 3.76, 0);
      const side = THREE.MathUtils.degToRad(i.r - 90);
      bulbs.push({ bulb: new THREE.Vector3(i.x - Math.cos(side) * 0.2, i.z + 3.76, -i.y + Math.sin(side) * 0.2), groundY: i.z });
      return;
    }
    // Bàcul blau grisós amb la corba cap al camí, capell de disc i globus
    k.cyl(C.acer, 0.1, 0.14, 0.5, 0, 0, 0);
    const bend = Array.from({ length: 8 }, (_, n): THREE.Vector3Tuple => {
      const t = n / 7;
      return [0, 3.3 + Math.sin((t * Math.PI) / 2) * 0.75, (1 - Math.cos((t * Math.PI) / 2)) * 0.75];
    });
    k.bar(C.acer, 0.055, [0, 0.4, 0], bend[0], 6);
    for (let n = 0; n < 7; n += 1) k.bar(C.acer, 0.045, bend[n], bend[n + 1]);
    k.cyl(C.acer, 0.12, 0.42, 0.12, 0, 3.94, 0.8, 12);
    k.ball('bombeta', 0.2, 0, 3.8, 0.8);
    const a = THREE.MathUtils.degToRad(i.r);
    bulbs.push({ bulb: new THREE.Vector3(i.x + Math.cos(a) * 0.8, i.z + 3.8, -i.y - Math.sin(a) * 0.8), groundY: i.z });
  },
  pilona: (k) => {
    k.cyl(C.ferro, 0.08, 0.09, 0.85, 0, 0, 0);
    k.ball(C.ferro, 0.1, 0, 0.88, 0);
  },
  retol: (k) => {
    for (const x of [-0.44, 0.44]) k.box(C.granat, 0.08, 2.05, 0.08, x, 0, 0);
    k.box(C.granat, 0.96, 0.24, 0.07, 0, 1.8, 0);
    k.box(C.crema, 0.8, 0.98, 0.04, 0, 0.78, 0);
    k.box(0x7fa05a, 0.68, 0.5, 0.05, 0, 1.18, 0);
    for (let n = 0; n < 4; n += 1) k.box(C.ferro, 0.62 - n * 0.09, 0.035, 0.05, -n * 0.045, 1.06 - n * 0.075, 0);
  },
  picnic: (k) => {
    k.box(C.fusta, 1.8, 0.07, 0.75, 0, 0.7, 0);
    for (const z of [-0.65, 0.65]) k.box(C.fusta, 1.8, 0.06, 0.28, 0, 0.42, z);
    for (const x of [-0.65, 0.65]) {
      k.box(C.fustaFosca, 0.09, 0.08, 1.5, x, 0.35, 0);
      for (const s of [-1, 1]) k.bar(C.fustaFosca, 0.045, [x, -0.05, s * 0.6], [x, 0.72, s * 0.25], 4);
    }
  },
  font: (k) => {
    k.cyl(C.verd, 0.13, 0.17, 0.9, 0, 0, 0, 10);
    k.cyl(C.verd, 0.22, 0.12, 0.1, 0, 0.9, 0, 10);
    k.bar(C.plata, 0.02, [0, 0.72, 0.1], [0, 0.7, 0.24]);
    k.cyl(C.formigo, 0.28, 0.28, 0.08, 0, 0, 0.34, 10);
  },
  estacada: (k, i) => {
    k.place(0, 0, 0);
    let s = 0;
    (i.p ?? []).forEach(([x, y, z], n, all) => {
      k.box(C.fustaFosca, 0.1, 1.05, 0.1, x, z - 0.1, -y);
      const next = all[n + 1];
      if (!next) return;
      const len = Math.hypot(next[0] - x, next[1] - y);
      k.quads('estaca', [[[x, z, -y], [next[0], next[2], -next[1]], [next[0], next[2] + 0.95, -next[1]], [x, z + 0.95, -y]]], [[[s, 0], [s + len, 0], [s + len, 1], [s, 1]]]);
      s += len;
    });
  },
  pilar: (k) => {
    k.box('pedra', 0.7, 2.2, 0.7, 0, -0.2, 0);
    k.box(C.pedra, 0.86, 0.14, 0.86, 0, 2, 0);
    k.ball(C.pedra, 0.24, 0, 2.35, 0);
  },
  parterre: (k, i) => {
    // Gespa amb vora de maó, com al jardí de l'Estany
    k.place(0, 0, 0);
    const p = i.p ?? [];
    p.forEach(([x, y, z], n) => {
      const [bx, by, bz] = p[(n + 1) % p.length];
      const len = Math.hypot(bx - x, by - y);
      const g = new THREE.BoxGeometry(len + 0.18, 0.55, 0.2);
      g.rotateY(Math.atan2(by - y, bx - x)).translate((x + bx) / 2, Math.max(z, bz) - 0.02, -(y + by) / 2);
      k.add('maó', g);
    });
    const [cx, cy, cz] = p.reduce((s, q) => s.map((v, n) => v + q[n] / p.length), [0, 0, 0]);
    const lift = 0.14;
    k.quads(
      0x7fa04f,
      p.map(([x, y, z], n) => {
        const [bx, by, bz] = p[(n + 1) % p.length];
        const flip = (x - cx) * (by - cy) - (bx - cx) * (y - cy) < 0;
        const a: THREE.Vector3Tuple = [x, z + lift, -y];
        const b: THREE.Vector3Tuple = [bx, bz + lift, -by];
        const c: THREE.Vector3Tuple = [cx, cz + lift + 0.06, -cy];
        return flip ? [c, b, a, a] : [c, a, b, b];
      }),
      p.map(() => [[0, 0], [1, 0], [1, 1], [1, 1]] as [number, number][])
    );
    for (const [n, [x, z]] of around(5, 0.9, cx).entries()) k.ball(n % 2 ? 0x5f8a45 : 0xc9b36a, 0.17, cx + x, cz + 0.24, -cy + z, 0.9, 0);
  },

  // ------------------------------------------------------------ fonts i pèrgola
  font_lleons: (k) => {
    // Cos blanc amb cornisa mixtilínia, dues pilastres vermelles amb esgrafiat i cap de lleó, i fornícula verda
    k.box(C.blanc, 2.9, 0.62, 0.95, 0, -0.1, 0);
    k.box(C.blanc, 2.7, 1.5, 0.6, 0, 0.5, -0.12);
    for (const x of [-0.92, 0.92]) {
      k.box(C.grana, 0.76, 1.2, 0.12, x, 0.62, 0.2);
      k.box(C.blanc, 0.3, 1.06, 0.03, x, 0.69, 0.27);
      for (let n = 0; n < 6; n += 1) k.box(C.blanc, 0.4, 0.09, 0.03, x, 0.74 + n * 0.17, 0.27);
      k.ball(C.pedra, 0.13, x, 1.56, 0.3, 1.1);
      k.box(C.pedra, 0.1, 0.09, 0.12, x, 1.45, 0.4);
    }
    // Arc lobulat de rajola verda, amb els brolladors
    const arch: [number, number][] = [[-0.5, 0.62], [0.5, 0.62], [0.5, 1.5], [0.38, 1.6], [0.2, 1.74], [0, 1.8], [-0.2, 1.74], [-0.38, 1.6], [-0.5, 1.5]];
    k.plate(C.rajola, arch, 0.05, 0.24);
    for (let n = 1; n < 5; n += 1) k.box(0x4c8a5e, 0.012, 0.92, 0.01, -0.5 + n * 0.2, 0.62, 0.27);
    for (let n = 1; n < 5; n += 1) k.box(0x4c8a5e, 1, 0.012, 0.01, 0, 0.62 + n * 0.2, 0.27);
    for (const x of [-0.28, 0, 0.28]) k.bar(C.plata, 0.018, [x, 0.98, 0.26], [x, 0.93, 0.42]);
    // Pica: sanefa blava i blanca i frontal verd
    k.box('aigua', 0.98, 0.02, 0.2, 0, 0.53, 0.36);
    for (let n = 0; n < 12; n += 1) k.box(n % 2 ? 0x5f93a0 : C.blanc, 0.115, 0.15, 0.02, -0.63 + n * 0.115, 0.37, 0.48);
    k.box(C.rajola, 0.92, 0.36, 0.02, 0, 0, 0.48);
    // Cornisa i coronament corbat
    k.box(C.blanc, 3.0, 0.1, 0.8, 0, 1.94, -0.05);
    k.box(C.blanc, 3.14, 0.12, 0.9, 0, 2.04, -0.05);
    k.plate(C.blanc, [[-1.05, 2.16], [1.05, 2.16], [1.0, 2.26], [0.72, 2.3], [0.62, 2.42], [0.32, 2.52], [0, 2.55], [-0.32, 2.52], [-0.62, 2.42], [-0.72, 2.3], [-1.0, 2.26]], 0.6, -0.05);
  },
  jardinera: (k) => {
    // Jardinera blanca arrodonida amb boix retallat
    k.cyl(C.blanc, 0.62, 0.56, 0.5, 0, 0, 0, 16);
    k.cyl(C.blanc, 0.67, 0.67, 0.08, 0, 0.5, 0, 16);
    k.box(0x476f36, 1.0, 0.5, 0.62, 0, 0.5, 0);
  },
  escocell: (k) => {
    // Taronger jove dins d'un escocell rodó de maó
    const ring = new THREE.LatheGeometry([[0.62, -0.1], [0.62, 0.2], [0.42, 0.2], [0.42, -0.1]].map(([x, y]) => new THREE.Vector2(x, y)), 18);
    k.add('maó', ring);
    k.cyl(C.terra, 0.44, 0.44, 0.1, 0, 0, 0, 14);
    k.bar(0x7a6250, 0.03, [0, 0.05, 0], [0.04, 1.2, 0], 5);
    k.ball(0x5f8f3f, 0.42, 0.04, 1.5, 0, 1.05);
    k.ball(0x6f9d49, 0.28, -0.2, 1.75, 0.1);
  },
  banc_gerro: (k) => {
    // Banc arrebossat amb respatller corbat, dos graons de maó i un pilar amb plafó de rajola i gerro
    k.box('maó', 4.7, 0.2, 1.7, -0.1, -0.05, 0.3);
    k.box(C.crema, 3.5, 0.5, 0.75, -0.55, 0.1, 0);
    k.box('maó', 3.5, 0.08, 0.85, -0.55, 0.6, 0.02);
    k.plate(C.crema, [[-2.3, 0.6], [1.2, 0.6], [1.2, 1.02], [0.75, 1.06], [0.3, 1.32], [-0.55, 1.46], [-1.4, 1.32], [-1.85, 1.06], [-2.3, 1.02]], 0.22, -0.3);
    k.box(C.crema, 0.22, 1.02, 0.9, -2.35, 0.05, 0);
    // El pilar és a la punta de la font
    k.box(C.formigo, 0.86, 0.72, 0.86, 1.7, -0.05, -0.05);
    k.box(C.grana, 0.78, 1.25, 0.78, 1.7, 0.67, -0.05);
    k.box(0xb9cdb4, 0.36, 1.05, 0.03, 1.7, 0.77, 0.35);
    for (let n = 0; n < 5; n += 1) k.box(0xb9cdb4, 0.48, 0.1, 0.03, 1.7, 0.86 + n * 0.19, 0.35);
    for (let n = 0; n < 4; n += 1) k.box(0x7f9f8d, 0.16, 0.16, 0.02, 1.7, 0.86 + n * 0.24, 0.375, 0, 0, Math.PI / 4);
    k.box(C.blanc, 0.94, 0.12, 0.94, 1.7, 1.92, -0.05);
    k.box(C.blanc, 1.08, 0.12, 1.08, 1.7, 2.04, -0.05);
    k.add(C.formigo, new THREE.LatheGeometry([[0.2, 0], [0.1, 0.1], [0.1, 0.18], [0.3, 0.34], [0.36, 0.55], [0.4, 0.62], [0.3, 0.62], [0, 0.5]].map(([x, y]) => new THREE.Vector2(x, y)), 14).translate(1.7, 2.16, -0.05));
    k.ball(0x668c49, 0.26, 1.7, 2.84, -0.05, 0.6, 0);
  },
  columna: (k) => {
    k.box(C.pedra, 0.5, 0.25, 0.5, 0, -0.1, 0);
    k.cyl(C.blanc, 0.11, 0.14, 1.5, 0, 0.15, 0, 10);
    k.box(C.blanc, 0.36, 0.1, 0.36, 0, 1.65, 0);
    k.box(C.blanc, 0.26, 0.42, 0.26, 0, 1.75, 0);
    k.add(C.blanc, new THREE.ConeGeometry(0.24, 0.2, 4).rotateY(Math.PI / 4).translate(0, 2.27, 0));
  },
  facana_rajoles: (k) => {
    // Testera amb teulada de dos vessants: tres arcs de maó amb els plafons de majòlica i els versos
    const half = 3.3;
    k.plate(C.crema, [[-half, -0.5], [half, -0.5], [half, 2.15], [0, 3.35], [-half, 2.15]], 0.4, -0.05);
    for (const s of [-1, 1]) {
      for (let n = 0; n < 6; n += 1) k.box(n % 2 ? 0xb4ab98 : 0xa79e8b, 0.42, 0.33, 0.46, s * (half - 0.16), n * 0.34, -0.05);
      const a = Math.atan2(1.2, half);
      k.box(C.teula, 3.85, 0.14, 0.85, s * 1.78, 2.76, 0.02, 0, 0, -s * a);
      for (let n = 0; n < 12; n += 1) {
        const x = 0.15 + n * 0.31;
        k.bar(n % 2 ? 0x9c4a33 : 0x8a4230, 0.07, [s * x, 3.43 - (x * 1.2) / half, -0.42], [s * x, 3.43 - (x * 1.2) / half, 0.47], 5);
      }
      k.cyl(C.teula, 0.13, 0.13, 0.03, s * 1.15, 2.42, 0.17, 12, Math.PI / 2);
    }
    const arch = (x: number, w: number, spring: number): void => {
      const line = (r: number): [number, number][] => Array.from({ length: 13 }, (_, n) => [x + Math.cos((n * Math.PI) / 12) * r, spring + Math.sin((n * Math.PI) / 12) * r]);
      k.plate(C.taronja, [[x - w, 0], [x - w + 0.1, 0], ...line(w - 0.1).reverse(), [x + w - 0.1, 0], [x + w, 0], ...line(w)], 0.06, 0.17);
    };
    arch(0, 0.82, 1.45);
    for (const s of [-1, 1]) {
      arch(s * 2.05, 0.45, 1.05);
      k.box(C.blanc, 0.46, 0.75, 0.03, s * 2.05, 0.62, 0.17);
      k.box(0x3f6fa8, 0.4, 0.69, 0.02, s * 2.05, 0.65, 0.18);
      k.box(C.blanc, 0.34, 0.63, 0.02, s * 2.05, 0.68, 0.19);
      k.cyl(0xc77f3a, 0.09, 0.06, 0.18, s * 2.05, 0.74, 0.205, 8);
      for (const [n, [x, y]] of around(6, 0.1).entries()) k.ball([0xc23a2e, 0xe0b23a, 0x3f78ad][n % 3], 0.045, s * 2.05 + x, 1.08 + y, 0.21, 1, 0);
    }
    k.box(0x9fb4c4, 0.86, 0.9, 0.03, 0, 0.6, 0.17);
    k.box(C.blanc, 0.78, 0.82, 0.02, 0, 0.64, 0.18);
    for (let n = 0; n < 11; n += 1) k.box(0x6f8296, 0.4 + ((n * 7) % 4) * 0.06, 0.02, 0.01, 0, 1.36 - n * 0.065, 0.195);
    k.box(0x5f93c0, 0.56, 0.3, 0.02, 0, 1.68, 0.18);
    k.box(C.blanc, 0.48, 0.1, 0.02, 0, 1.79, 0.19);
    // Parterre de maó al peu, amb quatre mates
    k.box('maó', 2.4, 0.25, 0.7, 0, -0.08, 0.5);
    for (const x of [-0.8, -0.3, 0.35, 0.85, -2.05, 2.05]) k.ball(0x5b8343, 0.24, x, 0.3, 0.45, 1, 0);
  },
  pergola: (k, i) => {
    const half = (i.l ?? 26) / 2;
    const side = (i.w ?? 3.1) / 2 - 0.1;
    for (let n = 0; n < 9; n += 1) {
      const z = -12.6 + n * 3.15;
      for (const x of [-side, side]) {
        k.box('maó', 0.42, 2.75, 0.42, x, -0.35, z);
        k.box(C.crema, 0.54, 0.09, 0.54, x, 2.4, z);
      }
    }
    for (const x of [-side, side]) k.box(C.fustaFosca, 0.14, 0.18, half * 2, x, 2.49, 0);
    for (let n = 0; n <= 26; n += 1) k.box(C.fustaFosca, side * 2 + 0.9, 0.12, 0.08, 0, 2.67, -half + n);
    // Glicina enfilada, amb algun gotim penjat
    for (let n = 0; n < 34; n += 1) {
      const x = Math.sin(n * 2.4) * (side + 0.2);
      const z = -half + ((n + 0.5) * half * 2) / 34;
      k.ball(n % 3 ? C.heura : 0x668c49, 0.62 + (n % 4) * 0.1, x, 2.92 + (n % 3) * 0.06, z, 0.38, 0);
      if (n % 2) k.add(C.glicina, new THREE.ConeGeometry(0.1, 0.42, 5).rotateX(Math.PI).translate(x * 0.8, 2.42, z));
    }
  },
  brollador: (k) => {
    // Pica gran de pedra ocre, peu gruixut amb columnes i una sola copa
    basin(k, 2.9, 0.72, C.ocre);
    k.cyl(C.ocre, 0.5, 0.58, 0.55, 0, 0, 0, 12);
    k.cyl(C.ocre, 0.26, 0.26, 1.2, 0, 0.55, 0, 10);
    for (const [x, z] of around(8, 0.27)) k.cyl(0xe2cda5, 0.075, 0.075, 1.15, x, 0.55, z, 6);
    k.add(C.ocre, new THREE.LatheGeometry([[0.3, 1.7], [0.6, 1.76], [1.0, 1.9], [1.16, 2.04], [1.18, 2.12], [1.04, 2.12], [0.2, 1.98]].map(([x, y]) => new THREE.Vector2(x, y)), 20));
    k.cyl('aigua', 1.04, 1.04, 0.02, 0, 2.06, 0, 18);
    k.add(C.ocre, new THREE.ConeGeometry(0.12, 0.5, 8).translate(0, 2.3, 0));
    k.add('aigua', new THREE.ConeGeometry(0.05, 0.6, 6).translate(0, 2.8, 0));
    for (const [x, z] of around(6, 1.16)) k.bar('aigua', 0.018, [x, 2.08, z], [x * 1.15, 0.62, z * 1.15], 4);
  },
  estany: (k) => {
    basin(k, 2.85, 0.42, C.pedra);
    k.cyl(C.pedra, 0.35, 0.5, 0.5, 0, 0, 0, 9);
    k.add('aigua', new THREE.ConeGeometry(0.08, 1.1, 6).translate(0, 1, 0));
    for (const [x, z] of around(5, 1.7, 0.4)) k.cyl(0x5f8a4b, 0.28, 0.28, 0.02, x, 0.31, z, 8);
  },
  /**
   * Estany de les Oques, com a les fotos de l'usuari (sense aigua). Origen al mig de la paret de davant, al terra de
   * la plaça; l'estany va cap a -z i el passeig queda a dalt, darrere.
   */
  estany_oques: (k) => {
    const [W, D, T] = [2.45, 5.6, 0.26];
    const stucco = 0xe3d3bd;
    const top = 2.0;
    const arc = (w: number, out: number, n = 10): [number, number][] =>
      Array.from({ length: n + 1 }, (_, i) => [w * (1 - (2 * i) / n), -D - out * (1 - (1 - (2 * i) / n) ** 2)]);
    // Paret de davant amb ampit de maó i reixa verda
    k.box(stucco, W * 2 + T, 1.2, T, 0, -0.3, 0);
    k.box(0xa9654c, W * 2 - T, 0.06, T + 0.08, 0, 0.9, 0);
    for (const y of [1.0, 1.66]) k.bar(0x2f6b4f, 0.018, [-W + T / 2, y, 0], [W - T / 2, y, 0], 4);
    for (let x = -W + 0.24; x < W - 0.15; x += 0.16) k.bar(0x2f6b4f, 0.011, [x, 0.96, 0], [x, 1.7, 0], 4);
    // Parets dels costats, llises i altes
    for (const s of [-1, 1]) k.box(stucco, T, top + 0.3, D + T, s * W, -0.3, -D / 2);
    // Paret del fons, corbada, amb gelosia clara i coronament granat
    const wall = arc(W, 0.95);
    let run = 0;
    wall.slice(1).forEach(([bx, bz], n) => {
      const [ax, az] = wall[n];
      const len = Math.hypot(bx - ax, bz - az);
      const ry = Math.atan2(-(bz - az), bx - ax);
      k.box(stucco, len + 0.06, top + 0.3, T, (ax + bx) / 2, -0.3, (az + bz) / 2, ry);
      k.quads('gelosia', [[[ax, top, az], [bx, top, bz], [bx, top + 0.66, bz], [ax, top + 0.66, az]]], [[[run, 0.03], [run + len, 0.03], [run + len, 0.69], [run, 0.69]]]);
      k.box(0x7c3034, len + 0.1, 0.11, 0.42, (ax + bx) / 2, top + 0.66, (az + bz) / 2, ry);
      run += len;
    });
    for (const s of [-1, 1]) {
      k.box(stucco, 0.34, 0.78, 0.34, s * W, top, -D);
      k.box(stucco, 0.42, 0.07, 0.42, s * W, top + 0.78, -D);
    }
    // Vora interior de rajola, faixa blava i fons d'argila amb fulles seques
    const inner: [number, number][] = [[W - T / 2, -T / 2], ...arc(W - T / 2, 0.82), [-W + T / 2, -T / 2]];
    const rim: [number, number][] = [[W - 0.5, -0.5], ...arc(W - 0.5, 0.5).map(([x, z]): [number, number] => [x, z + 0.38]), [-W + 0.5, -0.5]];
    const lay = (finish: number, outline: [number, number][], y: number, hole?: [number, number][]) => {
      const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
      if (hole) shape.holes.push(new THREE.Path(hole.map(([x, z]) => new THREE.Vector2(x, -z))));
      k.add(finish, new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, y, 0));
    };
    lay(0xb08468, inner, 0.82, rim);
    lay(0xc39a78, rim, 0.3);
    rim.forEach(([ax, az], n) => {
      const [bx, bz] = rim[(n + 1) % rim.length];
      k.quads(0x3f95c9, [[[ax, 0.3, az], [bx, 0.3, bz], [bx, 0.82, bz], [ax, 0.82, az]]], [[[0, 0], [1, 0], [1, 1], [0, 1]]]);
    });
    for (let n = 0; n < 26; n += 1) {
      const [u, v] = [((n * 37) % 26) / 26, ((n * 17) % 26) / 26];
      k.box(n % 3 ? 0x8a5a34 : 0xa5743c, 0.13, 0.012, 0.09, (u - 0.5) * 2 * (W - 0.7), 0.305, -0.8 - v * (D - 1.2), n);
    }
    // Caseta: arc de maó a la paret del fons, amb el pilaret blau al davant
    const back = -D - 0.95 + T / 2;
    const ring = (r: number, y: number): [number, number][] => Array.from({ length: 11 }, (_, i) => [Math.cos((i * Math.PI) / 10) * r, y + Math.sin((i * Math.PI) / 10) * r]);
    k.plate('maó', [[0.44, 0.82], ...ring(0.44, 1.36), [-0.44, 0.82]], 0.1, back + 0.05, [[[0.3, 0.82], ...ring(0.3, 1.36), [-0.3, 0.82]]]);
    k.box(0x8fc0da, 0.42, 0.5, 0.9, 0, 0.3, -D + 0.1);
    k.box(stucco, 0.46, 0.05, 0.94, 0, 0.8, -D + 0.1);
    // Medalló del cap de lleó, a la paret de la banda de les escales
    const mx = W - T / 2;
    k.add(0xd8c7ae, new THREE.CylinderGeometry(0.25, 0.25, 0.05, 18).rotateZ(Math.PI / 2).translate(mx - 0.02, 1.5, -2.2));
    k.add(0x8c8272, new THREE.TorusGeometry(0.2, 0.035, 6, 18).rotateY(Math.PI / 2).translate(mx - 0.05, 1.5, -2.2));
    k.ball(0x746b5d, 0.12, mx - 0.08, 1.52, -2.2, 1.1);
    k.ball(0x746b5d, 0.06, mx - 0.18, 1.47, -2.2);
  },
  /** Font de Sant Jordi: pilar arrebossat a baix i d'obra vista a dalt, capelleta amb la placa de bronze i pica de mig cercle. */
  font_jordi: (k) => {
    k.box(C.crema, 0.8, 0.95, 0.55, 0, -0.2, -0.15);
    k.box('maó', 0.72, 1.0, 0.48, 0, 0.75, -0.15);
    k.plate('maó', [[-0.36, 1.75], [0.36, 1.75], [0.36, 2.05], [0, 2.35], [-0.36, 2.05]], 0.48, -0.15);
    for (const s of [-1, 1]) k.bar(C.teula, 0.06, [s * 0.46, 2.0, -0.15], [0, 2.43, -0.15], 4);
    k.box(C.crema, 0.52, 0.56, 0.03, 0, 1.32, 0.1);
    k.box(C.bronze, 0.42, 0.46, 0.03, 0, 1.37, 0.12);
    k.ball(0x7a6c4a, 0.08, -0.03, 1.56, 0.14, 0.8);
    k.ball(0x7a6c4a, 0.045, -0.02, 1.69, 0.14);
    k.ball(0x7a6c4a, 0.07, 0.07, 1.44, 0.14, 0.6);
    k.bar(0x7a6c4a, 0.01, [-0.15, 1.74, 0.15], [0.13, 1.45, 0.15]);
    k.add(C.pedra, new THREE.CylinderGeometry(0.42, 0.34, 0.45, 14, 1, false, -Math.PI / 2, Math.PI).translate(0, 0.22, 0.1));
    k.add('aigua', new THREE.CylinderGeometry(0.35, 0.35, 0.02, 14, 1, false, -Math.PI / 2, Math.PI).translate(0, 0.45, 0.1));
    k.bar(C.plata, 0.022, [0, 0.95, 0.06], [0, 0.9, 0.3]);
  },
  bassa: (k, i) => {
    k.place(0, 0, 0);
    const pts = (i.p ?? []).map(([x, y]) => new THREE.Vector2(x, y));
    k.add('aigua', new THREE.ShapeGeometry(new THREE.Shape(pts)).rotateX(-Math.PI / 2).translate(0, i.z, 0));
    const [cx, cy] = i.i ?? [0, 0];
    k.place(cx, i.z, -cy);
    k.ball(0x8d8370, 1.2, 0, 0, 0, 0.55, 0);
    k.ball(0x6f8f4a, 0.8, 0.1, 0.55, 0, 0.5, 0);
    for (const [n, [x, z]] of around(11, 0.95).entries()) k.bar(0x7c9150, 0.03, [x, 0, z], [x * 1.2, 1 + (n % 3) * 0.25, z * 1.2], 3);
  },
  roca: (k, i) => {
    const s = i.s ?? 1;
    k.ball([0xa39a88, 0x958b78, 0xb0a794][Math.round(i.x * 7) & 1], s, 0, s * 0.18, 0, 0.72, 0);
  },

  // ------------------------------------------------------------ monuments
  monolit: (k) => {
    k.add(0xa79d8a, new THREE.CylinderGeometry(0.3, 0.5, 1.9, 6).scale(1, 1, 0.55).translate(0, 0.85, 0));
    k.box(C.bronze, 0.42, 0.3, 0.04, 0, 1.0, 0.24, 0, -0.06);
  },
  noia: (k) => {
    BUILD.banc(k, {} as ParkItem, []);
    // Noia de bronze asseguda, amb un llibre a la falda
    k.cyl(C.bronze, 0.13, 0.19, 0.5, 0.2, 0.5, -0.02, 8);
    k.ball(C.bronze, 0.115, 0.2, 1.16, 0.02, 1.15);
    k.ball(C.bronze, 0.13, 0.2, 1.17, -0.04, 1.05);
    for (const s of [-0.09, 0.09]) {
      k.bar(C.bronze, 0.075, [0.2 + s, 0.58, 0], [0.2 + s, 0.56, 0.42], 6);
      k.bar(C.bronze, 0.05, [0.2 + s, 0.56, 0.42], [0.2 + s, 0.05, 0.46], 6);
      k.box(C.bronze, 0.08, 0.06, 0.2, 0.2 + s, 0, 0.52);
      k.bar(C.bronze, 0.04, [0.2 + s * 1.8, 0.94, 0], [0.2 + s * 1.4, 0.7, 0.28], 5);
    }
    k.box(0x7a6c4a, 0.3, 0.03, 0.2, 0.2, 0.68, 0.32, 0, 0.3);
  },
  bust: (k, i) => {
    const stone = i.var ? 0xc9b793 : 0xb8b1a2;
    k.box(C.formigo, 0.7, 0.2, 0.7);
    k.box(stone, 0.46, 1.2, 0.46, 0, 0.2, 0);
    k.box(stone, 0.58, 0.1, 0.58, 0, 1.4, 0);
    k.ball(C.bronze, 0.24, 0, 1.6, 0, 0.7);
    k.cyl(C.bronze, 0.07, 0.09, 0.2, 0, 1.66, 0, 7);
    k.ball(C.bronze, 0.135, 0, 1.95, 0.01, 1.25);
    k.box(C.bronze, 0.32, 0.18, 0.03, 0, 0.85, 0.23);
  },
  dalmau: (k) => {
    // Monument a Jaume Dalmau: base vuitavada de maó, pilar de granit que s'aprima i cap de pedra
    k.add('maó', new THREE.CylinderGeometry(0.98, 0.98, 0.34, 8).rotateY(Math.PI / 8).translate(0, 0.1, 0));
    k.add(0xb9ab95, new THREE.CylinderGeometry(0.42, 0.5, 1.75, 4).rotateY(Math.PI / 4).scale(1, 1, 0.75).translate(0, 1.14, 0));
    k.box(0xc5b8a2, 0.74, 0.08, 0.6, 0, 2.0, 0);
    k.box(0x9d988f, 0.34, 0.14, 0.3, 0, 2.08, 0);
    k.cyl(0x86817a, 0.08, 0.1, 0.12, 0, 2.2, 0, 8);
    k.ball(0x86817a, 0.17, 0, 2.46, 0.01, 1.3);
    k.box(0x86817a, 0.05, 0.08, 0.06, 0, 2.4, 0.17);
    // Les sis ratlles de la inscripció
    [0.3, 0.38, 0.34, 0.38, 0.14, 0.4].forEach((w, n) => k.box(0x6f6454, w, 0.055, 0.012, 0, 1.72 - n * 0.115, 0.232 + n * 0.005));
  },
  capelleta: (k) => {
    k.box('pedra', 0.8, 1.15, 0.6, 0, -0.2, 0);
    k.plate(C.crema, [[-0.45, 0.95], [0.45, 0.95], [0.45, 1.75], [0, 2.15], [-0.45, 1.75]], 0.55, 0, [[[-0.25, 1.08], [0.25, 1.08], [0.25, 1.55], [0, 1.78], [-0.25, 1.55]]]);
    k.box(0x5f87a8, 0.6, 0.75, 0.05, 0, 1.02, -0.22);
    k.cyl(0xf0ece0, 0.05, 0.12, 0.42, 0, 1.08, 0, 7);
    k.ball(0xf0ece0, 0.06, 0, 1.54, 0);
    for (const s of [-1, 1]) k.bar(C.teula, 0.06, [s * 0.52, 1.74, 0], [0, 2.22, 0], 4);
  },
  /** Estàtua de ferro: figura femenina amb el braç enlaire sobre una columna blava de fosa, com a la foto de l'usuari. */
  torxa: (k) => {
    const [blue, light, dark] = [0x2b6a8c, 0x3c82a4, 0x46524b];
    const octagon = (finish: number, hi: number, lo: number, h: number, y: number) =>
      k.add(finish, new THREE.CylinderGeometry(hi, lo, h, 8).rotateY(Math.PI / 8).translate(0, y + h / 2, 0));
    k.box('maó', 1.05, 0.5, 1.05, 0, -0.38, 0);
    octagon(blue, 0.38, 0.4, 0.1, 0.12);
    octagon(light, 0.3, 0.37, 0.14, 0.22);
    octagon(blue, 0.28, 0.28, 0.06, 0.36);
    octagon(blue, 0.18, 0.25, 0.12, 0.42);
    octagon(blue, 0.165, 0.185, 1.66, 0.54);
    // Sanefes en relleu a les vuit cares
    for (let n = 0; n < 8; n += 1) {
      const a = (n * Math.PI) / 4;
      for (let j = 0; j < 9; j += 1) {
        const r = 0.172 - j * 0.0018;
        k.box(light, 0.05, 0.13, 0.014, Math.sin(a) * r, 0.62 + j * 0.172, Math.cos(a) * r, a, 0, 0);
      }
    }
    octagon(light, 0.2, 0.17, 0.05, 2.2);
    octagon(blue, 0.19, 0.19, 0.18, 2.25);
    octagon(0x6b3c38, 0.27, 0.2, 0.08, 2.43);
    octagon(blue, 0.28, 0.28, 0.04, 2.51);
    // Figura: túnica fins als peus, mantell creuat, un braç plegat i l'altre enlaire
    k.cyl(dark, 0.2, 0.22, 0.07, 0, 2.55, 0, 14);
    const robe = [[0.001, 0], [0.15, 0], [0.145, 0.12], [0.125, 0.4], [0.14, 0.62], [0.135, 0.72], [0.105, 0.84], [0.13, 0.98], [0.145, 1.08], [0.06, 1.17], [0.045, 1.24]];
    k.add(dark, new THREE.LatheGeometry(robe.map(([r, y]) => new THREE.Vector2(r, y)), 12).scale(1, 1, 0.8).translate(0, 2.62, 0));
    for (let n = 0; n < 9; n += 1) {
      const a = (n * Math.PI * 2) / 9 + 0.2;
      k.bar(n % 2 ? 0x55635a : 0x3b4640, 0.018, [Math.sin(a) * 0.145, 2.63, Math.cos(a) * 0.118], [Math.sin(a) * 0.12, 3.28, Math.cos(a) * 0.1], 4);
    }
    for (let n = 0; n < 4; n += 1) k.bar(0x55635a, 0.022, [-0.13, 3.12 + n * 0.065, 0.07], [0.12, 3.34 + n * 0.05, 0.09], 4);
    k.bar(dark, 0.05, [0.13, 3.34, 0.02], [0.17, 2.95, 0.0], 5);
    k.ball(dark, 0.088, 0, 3.94, 0.01, 1.25);
    k.ball(0x3b4640, 0.085, 0, 3.98, -0.04, 0.95);
    k.bar(dark, 0.04, [-0.14, 3.66, 0], [-0.17, 3.43, 0.07], 6);
    k.bar(dark, 0.034, [-0.17, 3.43, 0.07], [0.06, 3.47, 0.13], 6);
    k.bar(dark, 0.042, [0.14, 3.66, 0], [0.27, 3.88, 0.02], 6);
    k.bar(dark, 0.035, [0.27, 3.88, 0.02], [0.17, 4.16, 0.03], 6);
    k.ball(dark, 0.045, 0.165, 4.19, 0.03);
  },
  escultura: (k, i) => {
    // Bloc de pedra sobre un cercle de còdols amb vora de maó
    k.cyl(0xb7ad98, 0.92, 0.92, 0.12, 0, 0, 0, 20);
    k.add('maó', new THREE.TorusGeometry(0.98, 0.09, 5, 22).rotateX(Math.PI / 2).translate(0, 0.07, 0));
    if (i.var) {
      // Cap de perfil, amb els cabells en ones i una espiral al coll
      const tone = 0x7d7c74;
      k.box(0x8b897f, 0.72, 0.85, 0.72, 0, 0.1, 0);
      k.cyl(tone, 0.24, 0.32, 0.25, 0, 0.94, 0, 10);
      k.add(tone, new THREE.TorusGeometry(0.2, 0.09, 6, 14).rotateY(Math.PI / 2).translate(0.2, 1.2, 0.1));
      k.ball(tone, 0.4, 0, 1.62, 0, 1.15);
      for (let n = 0; n < 5; n += 1) k.add(n % 2 ? tone : 0x6c6b64, new THREE.TorusGeometry(0.3 + n * 0.02, 0.075, 5, 12, Math.PI).rotateX(-0.5 - n * 0.28).translate(0, 1.6 + n * 0.06, -0.06 - n * 0.05));
      k.box(tone, 0.12, 0.3, 0.12, 0, 1.42, 0.4);
      return;
    }
    // Bloc a mig desbastar amb un cilindre ajagut al capdamunt
    const tone = 0xc3bdac;
    k.box(tone, 0.56, 1.2, 0.62, -0.1, 0.1, 0, 0.1);
    k.box(0xb3ad9c, 0.32, 1.16, 0.56, 0.26, 0.1, 0.02, -0.06);
    k.box(tone, 0.6, 0.35, 0.5, 0, 1.28, 0);
    k.add(0xcbc5b4, new THREE.CylinderGeometry(0.3, 0.3, 0.78, 14).rotateX(Math.PI / 2).rotateY(0.35).translate(0, 1.78, 0));
    k.add(0xa39d8c, new THREE.TorusGeometry(0.17, 0.03, 5, 14).rotateY(0.35).translate(0.135, 1.78, 0.37));
  },
  contrafort: (k, i) => {
    // Contrafort de pedra que s'obre cap avall amb una corba
    const top = (i.top ?? i.z + 5) - i.z - 0.1;
    const profile: [number, number][] = [[1.75, -0.6], [1.75, 0.15]];
    for (let n = 0; n <= 10; n += 1) {
      const t = n / 10;
      profile.push([1.55 - t * 2.6, 0.15 + (top - 0.15) * Math.pow(t, 1.9)]);
    }
    profile.push([-1.95, top], [-1.95, -0.6]);
    const shape = new THREE.Shape(profile.map(([z, y]) => new THREE.Vector2(-z, y)));
    k.add('pedra', new THREE.ExtrudeGeometry(shape, { depth: 1.3, bevelEnabled: false }).translate(0, 0, -0.65).rotateY(Math.PI / 2));
    k.box(C.crema, 1.45, 0.12, 0.95, 0, top, -1.5);
  },

  // ------------------------------------------------------------ edificis petits
  serveis: (k) => {
    k.box(C.blanc, 15, 3.1, 4.2, 0, -0.6, 0);
    gableRoof(k, 15, 4.2, 2.5, 0.95, C.teula);
    for (const x of [-5.6, -2.4, 2.4, 5.6]) k.box(C.verd, 0.95, 2.05, 0.06, x, 0, 2.1);
    k.box(C.verd, 1.8, 1, 0.06, 0, 1, 2.1);
    for (const x of [-6.9, -4, 4, 6.9]) k.box(0x8fa7a8, 0.6, 0.5, 0.05, x, 1.6, 2.1);
    k.box('maó', 15.04, 0.4, 4.24, 0, -0.35, 0);
  },
  casa: (k) => {
    k.box(C.blanc, 7, 3.6, 4, 0, -0.8, 0);
    gableRoof(k, 7, 4, 2.8, 1.1, C.teula);
    k.box(C.verd, 1, 2.1, 0.06, -1.4, 0, 2);
    for (const x of [0.8, 2.4]) {
      k.box(0x7f9aa0, 0.8, 1, 0.05, x, 1, 2);
      k.box(C.verd, 0.94, 0.07, 0.16, x, 0.93, 2.03);
    }
  },
  torre: (k) => {
    k.cyl(C.blanc, 1.8, 1.8, 6.4, 0, -1.2, 0, 20);
    k.cyl(C.crema, 1.95, 1.95, 0.16, 0, 5.1, 0, 20);
    k.add(C.teula, new THREE.ConeGeometry(2.15, 1.35, 20).translate(0, 5.94, 0));
    for (const [x, z] of around(4, 1.79, 0.6)) {
      k.box(C.verd, 0.42, 0.8, 0.1, x, 3.5, z, Math.atan2(x, z));
      k.box(C.verd, 0.42, 0.6, 0.1, -z, 1.4, x, Math.atan2(-z, x));
    }
  },
  porxo: (k) => {
    // Sis pilars en filera i una visera que s'aixeca cap endavant i cap enrere, amb els nervis al damunt
    const z0 = -0.6;
    for (let n = 0; n < 6; n += 1) k.box(C.crema, 0.42, 3.3, 0.42, -4.5 + n * 1.8, -0.1, z0);
    const wing = (dir: number, reach: number, rise: number): void => {
      const [y, y2, w] = [3.16, 3.16 + rise, 5.6];
      const [a, b] = [z0, z0 + dir * reach];
      const face = (q: THREE.Vector3Tuple[]): THREE.Vector3Tuple[] => (dir > 0 ? q : [...q].reverse());
      const t: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];
      const [th, te] = [0.32, 0.14];
      k.quads(C.crema, [
        face([[-w, y, a], [w, y, a], [w, y2, b], [-w, y2, b]]),
        face([[-w, y2, b], [w, y2, b], [w, y2 + te, b], [-w, y2 + te, b]]),
        face([[w, y, a], [w, y + th, a], [w, y2 + te, b], [w, y2, b]]),
        face([[-w, y + th, a], [-w, y, a], [-w, y2, b], [-w, y2 + te, b]]),
      ], [t, t, t, t]);
      k.quads(0xb5b0a4, [face([[-w, y2 + te, b], [w, y2 + te, b], [w, y + th, a], [-w, y + th, a]])], [t]);
      for (let n = 0; n < 6; n += 1) k.bar(0xbdb8ac, 0.16, [-4.5 + n * 1.8, y + th + 0.08, a], [-4.5 + n * 1.8, y2 + te + 0.06, b - dir * 0.05], 4);
    };
    wing(1, 4.3, 0.75);
    wing(-1, 3.1, 0.5);
  },
  barana: (k, i) => {
    // Quatre llistons de fusta fosca i pals quadrats
    k.place(0, 0, 0);
    (i.p ?? []).forEach(([x, y, z], n, all) => {
      k.box(C.fustaGrisa, 0.11, 1.2, 0.11, x, z - 0.05, -y);
      const next = all[n + 1];
      if (next) for (const h of [0.3, 0.55, 0.8, 1.05]) k.bar(C.fustaGrisa, 0.045, [x, z + h, -y], [next[0], next[2] + h, -next[1]], 4);
    });
  },
  castanyer: (k, i) => {
    // Tanca rústica d'estelles de castanyer lligades amb filferro
    k.place(0, 0, 0);
    const p = i.p ?? [];
    p.forEach(([x, y, z], n) => {
      k.cyl(C.castanyer, 0.06, 0.07, 1.35, x, z - 0.1, -y, 6);
      const next = p[n + 1];
      if (!next) return;
      const count = Math.round(Math.hypot(next[0] - x, next[1] - y) / 0.13);
      for (let m = 1; m < count; m += 1) {
        const t = m / count;
        const h = 1.02 + ((m * 7 + n * 3) % 5) * 0.045;
        k.box(m % 3 ? C.castanyer : 0x86512c, 0.035, h, 0.055, x + (next[0] - x) * t, z + (next[2] - z) * t, -(y + (next[1] - y) * t), 0, 0, (((m * 5) % 7) - 3) * 0.012);
      }
      for (const h of [0.3, 0.85]) k.bar(C.ferro, 0.01, [x, z + h, -y], [next[0], next[2] + h, -next[1]], 3);
    });
  },
  passera: (k) => {
    // Graons de formigó i passera de fusta amb baranes de ferro, i els brolladors al fons de la bassa
    for (let n = 0; n < 3; n += 1) k.box(0xc9c5ba, 2.1, 0.2 + n * 0.2, 0.42, 0, -0.05, 1.5 - n * 0.4);
    for (let n = 0; n < 16; n += 1) k.box(n % 2 ? 0xa58a6a : 0x9a7f60, 1.8, 0.06, 0.18, 0, 0.62, 0.4 - n * 0.19);
    for (const x of [-0.92, 0.92]) {
      k.box(C.fustaFosca, 0.1, 0.18, 3.1, x, 0.46, -1.0);
      for (const h of [0.72, 1.62]) k.bar(C.plata, 0.022, [x, h, 0.45], [x, h, -2.55], 5);
      for (let n = 0; n <= 20; n += 1) k.bar(C.plata, 0.01, [x, 0.72, 0.45 - n * 0.15], [x, 1.62, 0.45 - n * 0.15], 3);
    }
    for (const x of [-1.9, -0.7, 0.5, 1.7]) k.add('aigua', new THREE.ConeGeometry(0.09, 2.5, 6).translate(x, 1.9, -12));
  },
  paperera: (k) => {
    k.cyl(C.carbo, 0.24, 0.22, 0.8, 0, 0.04, 0, 12);
    for (const [x, z] of around(16, 0.27)) k.box(0x5a5140, 0.07, 0.82, 0.025, x, 0.03, z, Math.atan2(x, z));
  },
  pedris: (k, i) => {
    // Banc corregut: frontal clar i seient de maó vermellós, o tot de pedra
    k.place(0, 0, 0);
    const p = i.p ?? [];
    const [w, h] = [i.w ?? 0.42, i.s ?? 0.45];
    p.forEach(([x, y, z], n) => {
      const next = p[n + 1];
      if (!next) return;
      const len = Math.hypot(next[0] - x, next[1] - y) + 0.14;
      const turn = Math.atan2(next[1] - y, next[0] - x);
      const [cx, cy, cz] = [(x + next[0]) / 2, (y + next[1]) / 2, Math.max(z, next[2])];
      k.box(i.var ? C.blanc : 'pedra', len, h + 0.25, w, cx, cz - 0.25, -cy, turn);
      k.box(i.var ? 0xa9504a : 'maó', len, 0.07, w + 0.06, cx, cz + h, -cy, turn);
    });
  },

  // ------------------------------------------------------------ jocs
  multijoc: (k) => {
    // Torres de fusta unides per passarel·les; la del tub és la de l'esquerra
    const tower = (x: number, z: number, deck: number, roof: number): void => {
      for (const a of [-0.8, 0.8]) for (const b of [-0.8, 0.8]) k.cyl(C.fusta, 0.08, 0.09, deck + 2.1, x + a, -0.05, z + b, 6);
      k.box(C.fustaFosca, 1.8, 0.1, 1.8, x, deck - 0.1, z);
      k.add(roof, new THREE.ConeGeometry(1.45, 0.95, 4).rotateY(Math.PI / 4).translate(x, deck + 2.5, z));
    };
    const rail = (ax: number, az: number, bx: number, bz: number, y: number): void => {
      for (const h of [0.35, 0.65, 0.95]) k.bar(C.fusta, 0.035, [ax, y + h, az], [bx, y + h, bz], 5);
    };
    tower(3.04, 1.4, 2.0, C.verd);
    tower(-0.6, 0.2, 1.5, C.vermell);
    tower(-3.5, -1.2, 2.4, C.groc);
    k.bar(C.plata, 0.42, [3.04, 2.42, 2.1], [3.04, 2.4, 4.15], 12);
    rail(3.84, 0.6, 3.84, 2.2, 2.0);
    rail(2.24, 0.6, 3.84, 0.6, 2.0);
    rail(-1.4, 1.0, 0.2, 1.0, 1.5);
    rail(-4.3, -2.0, -2.7, -2.0, 2.4);
    rail(-4.3, -2.0, -4.3, -0.4, 2.4);
    // Pont penjant i passarel·la inclinada
    const bridge = (a: THREE.Vector3Tuple, b: THREE.Vector3Tuple): void => {
      for (let n = 0; n < 9; n += 1) {
        const t = (n + 0.5) / 9;
        k.box(C.fusta, 0.16, 0.05, 0.9, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * 0.12, a[2] + (b[2] - a[2]) * t, Math.atan2(a[2] - b[2], b[0] - a[0]));
      }
      for (const s of [-0.45, 0.45]) k.bar(C.ferro, 0.025, [a[0], a[1] + 0.8, a[2] + s], [b[0], b[1] + 0.8, b[2] + s], 4);
    };
    bridge([0.2, 1.5, 0.4], [2.24, 2.0, 1.2]);
    bridge([-2.7, 2.4, -0.9], [-1.4, 1.5, -0.1]);
    // Rocòdrom, xarxa i barra de bombers
    k.box(C.fusta, 1.5, 1.95, 0.08, -0.6, -0.05, -1.05, 0, 0.28);
    for (let n = 0; n < 9; n += 1) k.ball([C.vermell, C.groc, C.blau][n % 3], 0.07, -1.1 + (n % 3) * 0.5, 0.3 + Math.floor(n / 3) * 0.5, -1.05 + Math.floor(n / 3) * 0.14, 1, 0);
    for (let n = 0; n <= 5; n += 1) {
      k.bar(C.blau, 0.018, [-4.2 + n * 0.28, 0, 0.9], [-4.2 + n * 0.28, 2.35, -0.4], 3);
      k.bar(C.blau, 0.018, [-4.2, n * 0.45, 0.9 - n * 0.25], [-2.8, n * 0.45, 0.9 - n * 0.25], 3);
    }
    k.bar(C.plata, 0.035, [-3.5, 0, -2.4], [-3.5, 3.6, -2.4], 6);
    k.bar(C.plata, 0.03, [-3.5, 3.6, -2.4], [-3.5, 3.6, -2], 5);
  },
  tub: (k, i) => {
    k.place(0, 0, 0);
    const [ex, ey, ez] = i.to ?? [i.x, i.y, i.z];
    const [dx, dy] = [ex - i.x, ey - i.y];
    const bend = 0.7;
    const len = Math.hypot(dx, dy) || 1;
    const curve = new THREE.CatmullRomCurve3(
      [0, 0.2, 0.45, 0.7, 0.9, 1].map((t, n) => {
        const drop = [0, 0.12, 0.42, 0.75, 0.97, 1][n];
        const off = Math.sin(t * Math.PI * 2) * bend;
        return new THREE.Vector3(i.x + dx * t - (dy / len) * off, i.z + (ez - i.z) * drop + 0.05, -(i.y + dy * t + (dx / len) * off));
      })
    );
    const tube = new THREE.TubeGeometry(curve, 26, 0.42, 12, false);
    k.add(C.plata, tube);
    for (let n = 1; n < 12; n += 1) {
      const p = curve.getPoint(n / 12);
      const q = curve.getTangent(n / 12);
      const ring = new THREE.TorusGeometry(0.43, 0.035, 5, 14);
      ring.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), q));
      k.add(C.acer, ring.translate(p.x, p.y, p.z));
    }
    for (const t of [0.3, 0.65]) {
      const p = curve.getPoint(t);
      k.bar(C.acer, 0.06, [p.x, p.y - 3, p.z], [p.x, p.y - 0.4, p.z], 6);
    }
    const end = curve.getPoint(0.985);
    k.ball(0x1f2326, 0.4, end.x, end.y, end.z, 1, 1);
  },
  castell: (k) => {
    // Conjunt de fusta de dalt: dues torres amb teulada, pont, tub vermell, rocòdrom i tobogan taronja
    const tower = (x: number, z: number, deck: number): void => {
      for (const a of [-0.75, 0.75]) for (const b of [-0.75, 0.75]) k.cyl(C.fustaGrisa, 0.08, 0.09, deck + 2.05, x + a, -0.05, z + b, 6);
      k.box(C.fustaFosca, 1.7, 0.1, 1.7, x, deck - 0.1, z);
      for (const h of [0.3, 0.6, 0.9]) k.bar(C.fustaGrisa, 0.03, [x - 0.75, deck + h, z - 0.75], [x + 0.75, deck + h, z - 0.75], 4);
      k.add(0x9a8a74, new THREE.ConeGeometry(1.35, 0.7, 4).rotateY(Math.PI / 4).translate(x, deck + 2.3, z));
    };
    tower(-3, 0, 2.1);
    tower(1.2, -0.3, 1.6);
    const red = 0xd0432c;
    const curve = new THREE.CatmullRomCurve3([[-3, 2.55, 0.6], [-3, 2.5, 1.2], [-3.3, 1.9, 1.75], [-3.35, 1.1, 1.95], [-3, 0.55, 2.3], [-2.4, 0.42, 2.9]].map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    k.add(red, new THREE.TubeGeometry(curve, 22, 0.4, 12, false));
    for (let n = 1; n < 11; n += 1) {
      const p = curve.getPoint(n / 11);
      const ring = new THREE.TorusGeometry(0.41, 0.03, 5, 14).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), curve.getTangent(n / 11)));
      k.add(0xb03522, ring.translate(p.x, p.y, p.z));
    }
    const mouth = curve.getPoint(0.99);
    const out = curve.getTangent(1);
    k.add(0x3a1510, new THREE.CircleGeometry(0.37, 14).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), out)).translate(mouth.x + out.x * 0.05, mouth.y + out.y * 0.05, mouth.z + out.z * 0.05));
    // Rampa amb travessers i pont penjant
    k.box(C.fusta, 1.0, 0.07, 2.5, -1.35, 0.9, 1.0, 0, 0.75);
    for (let n = 0; n < 6; n += 1) k.box(C.fustaFosca, 1.0, 0.05, 0.07, -1.35, 0.28 + n * 0.29, 1.78 - n * 0.31);
    for (let n = 0; n < 11; n += 1) {
      const t = (n + 0.5) / 11;
      k.box(C.fusta, 0.2, 0.05, 0.9, -2.25 + 2.7 * t, 2.1 - 0.5 * t - Math.sin(t * Math.PI) * 0.18, -0.15);
    }
    for (const z of [-0.6, 0.3]) k.bar(C.ferro, 0.025, [-2.25, 2.95, z], [0.45, 2.4, z], 4);
    // Rocòdrom gris i tobogan recte
    k.box(0x7f8b93, 1.2, 2.3, 0.16, 2.75, 0, 0.1, 0.25);
    for (let n = 0; n < 9; n += 1) k.ball([red, C.groc, C.blau][n % 3], 0.06, 2.35 + (n % 3) * 0.38, 0.45 + Math.floor(n / 3) * 0.65, 0.3 - (n % 3) * 0.09, 1, 0);
    k.bar(C.fustaGrisa, 0.06, [1.95, 1.6, 0.1], [2.4, 1.6, 0.2], 5);
    const slope = Math.atan2(1.35, 2.6);
    const slide = (w: number, h: number, z: number, y: number): void => k.box(0xe0602c, 2.95, h, w, 3.3, 0.88 + y, z, 0, 0, -slope);
    slide(0.5, 0.05, -0.85, 0);
    slide(0.05, 0.2, -1.1, 0);
    slide(0.05, 0.2, -0.6, 0);
  },
  casetajoc: (k) => {
    for (const x of [-1.3, 1.3]) for (const z of [-0.95, 0.95]) k.cyl(C.fusta, 0.07, 0.08, 1.75, x, 0, z, 6);
    k.box(C.fustaFosca, 2.8, 0.1, 2.1, 0, 0.3, 0);
    k.box(C.groc, 2.6, 0.85, 0.06, 0, 0.4, -0.95);
    for (const x of [-1.3, 1.3]) k.box(C.blau, 0.06, 0.6, 1.9, x, 0.4, 0);
    k.box(C.vermell, 0.9, 0.6, 0.06, -0.85, 0.4, 0.95);
    gableRoof(k, 2.8, 2.1, 1.75, 0.75, C.vermell);
    k.box(C.plata, 0.5, 0.05, 1.3, 0.7, 0.05, 1.5, 0, 0.32);
  },
  gronxador: (k, i) => {
    for (const x of [-1.7, 1.7]) for (const z of [-0.85, 0.85]) k.bar(C.fusta, 0.07, [x, -0.1, z], [x * 0.94, 2.3, 0], 6);
    k.bar(C.fusta, 0.08, [-1.8, 2.3, 0], [1.8, 2.3, 0], 8);
    if (i.var) {
      // Roda penjada de tres cadenes
      k.add(0x2a2a2a, new THREE.TorusGeometry(0.36, 0.13, 7, 16).rotateX(Math.PI / 2).translate(0, 0.6, 0));
      for (const [x, z] of around(3, 0.36)) k.bar(C.ferro, 0.014, [x, 0.66, z], [0, 2.25, 0], 3);
      return;
    }
    for (const c of [-0.8, 0.8]) {
      for (const s of [-0.2, 0.2]) k.bar(C.ferro, 0.012, [c + s, 2.25, 0], [c + s, 0.5, 0], 3);
      k.box(c < 0 ? C.ferro : C.blau, 0.44, 0.05, 0.2, c, 0.46, 0);
      if (c > 0) k.box(C.blau, 0.44, 0.28, 0.04, c, 0.48, -0.12);
    }
  },
  molla: (k, i) => {
    const tone = [C.vermell, C.blau, C.groc][i.c ?? 0];
    for (let n = 0; n < 4; n += 1) k.add(C.ferro, new THREE.TorusGeometry(0.11, 0.022, 4, 10).rotateX(Math.PI / 2).translate(0, 0.06 + n * 0.09, 0));
    k.box(C.fusta, 0.24, 0.06, 0.5, 0, 0.42, 0);
    k.add(tone, new THREE.CapsuleGeometry(0.17, 0.42, 3, 8).rotateX(Math.PI / 2).translate(0, 0.6, 0));
    k.ball(tone, 0.17, 0, 0.92, 0.32, 1.1);
    k.bar(tone, 0.09, [0, 0.62, 0.22], [0, 0.9, 0.3], 6);
    k.bar(C.ferro, 0.02, [-0.2, 0.82, 0.18], [0.2, 0.82, 0.18]);
  },
  balanci: (k) => {
    k.cyl(C.ferro, 0.12, 0.16, 0.5, 0, 0, 0, 8);
    k.box(C.fusta, 0.2, 0.09, 2.6, 0, 0.5, 0, 0, 0.12);
    for (const s of [-1, 1]) {
      k.box(C.vermell, 0.32, 0.05, 0.3, 0, 0.61 - s * 0.13, s * 1.12, 0, 0.12);
      k.bar(C.ferro, 0.02, [-0.14, 0.85 - s * 0.1, s * 0.85], [0.14, 0.85 - s * 0.1, s * 0.85]);
      k.bar(C.ferro, 0.02, [0, 0.55 - s * 0.1, s * 0.85], [0, 0.85 - s * 0.1, s * 0.85]);
    }
  },
  cistella: (k) => {
    // Gronxador de niu
    for (const x of [-1.5, 1.5]) for (const z of [-0.9, 0.9]) k.bar(C.fusta, 0.07, [x, -0.1, z], [x * 0.92, 2.4, 0], 6);
    k.bar(C.fusta, 0.08, [-1.6, 2.4, 0], [1.6, 2.4, 0], 8);
    k.add(C.blau, new THREE.TorusGeometry(0.55, 0.07, 6, 18).rotateX(Math.PI / 2).translate(0, 0.5, 0));
    for (let n = -2; n <= 2; n += 1) {
      const h = Math.sqrt(0.3 - (n * 0.2) ** 2);
      k.bar(C.ferro, 0.015, [n * 0.2, 0.47, -h], [n * 0.2, 0.47, h], 3);
      k.bar(C.ferro, 0.015, [-h, 0.47, n * 0.2], [h, 0.47, n * 0.2], 3);
    }
    for (const [x, z] of around(4, 0.55, Math.PI / 4)) k.bar(C.ferro, 0.012, [x, 0.5, z], [Math.sign(x) * 0.55, 2.4, 0], 3);
  },
  dinosaure: (k) => {
    // El dinosaure verd de sempre, amb el tobogan taronja al llom
    const green = 0x5c9a4c;
    k.add(green, new THREE.IcosahedronGeometry(1, 1).scale(0.75, 0.75, 1.35).translate(0, 1.35, -0.2));
    for (const x of [-0.45, 0.45]) for (const z of [-0.95, 0.55]) k.cyl(green, 0.2, 0.24, 1.1, x, -0.1, z, 7);
    k.bar(green, 0.3, [0, 1.6, 0.8], [0, 2.75, 1.65], 8);
    k.ball(green, 0.36, 0, 2.95, 1.8, 0.85);
    k.box(green, 0.36, 0.26, 0.5, 0, 2.72, 2.1);
    for (const s of [-0.17, 0.17]) {
      k.ball(0xf4f1e6, 0.075, s * 1.4, 3.1, 2.02);
      k.ball(0x222222, 0.04, s * 1.5, 3.11, 2.08);
    }
    k.bar(green, 0.24, [0, 1.35, -1.2], [0, 0.55, -2.3], 7);
    for (let n = 0; n < 6; n += 1) k.add(C.groc, new THREE.ConeGeometry(0.14, 0.3, 4).translate(0, 2.18 - Math.abs(n - 2.5) * 0.08, -1.1 + n * 0.32));
    k.box(C.taronja, 0.56, 0.06, 2.2, -1.15, 0.9, 0.35, -Math.PI / 2, 0.62);
    for (const z of [0.06, 0.64]) k.box(C.taronja, 0.05, 0.22, 2.2, -1.15, 0.92, z, -Math.PI / 2, 0.62);
    for (let n = 0; n < 5; n += 1) k.box(C.fusta, 0.18, 0.06, 0.5, 1.35 - n * 0.14, 0.2 + n * 0.28, 0.35);
  },
};

/** Dibuixa una peça i apunta'n la bombeta, si és un fanal. */
export function buildParkItem(kit: ParkKit, item: ParkItem, bulbs: Bulb[]): void {
  const build = BUILD[item.k];
  if (!build) {
    console.warn(`Peça del parc desconeguda: ${item.k}`);
    return;
  }
  const a = THREE.MathUtils.degToRad(item.r);
  kit.place(item.x, item.z, -item.y, Math.atan2(Math.cos(a), -Math.sin(a)));
  build(kit, item, bulbs);
}
