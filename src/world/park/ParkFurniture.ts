import * as THREE from 'three';
import type { ParkItem } from './ParkPatch';
import type { ParkKit } from './ParkKit';

/**
 * Peces del Parc Dalmau: fonts, bancs, fanals, jocs, edificis petits i escultures. Cada funció dibuixa la peça
 * amb l'origen al terra, +z cap on mira i x cap a la seva esquerra. Les mides han de quadrar amb les dels
 * obstacles de blender/build_parc_dalmau.py.
 *
 * Aspecte segons fotografies públiques, només com a referència visual. PROVISIONAL: mides (± 0,3 m) i el
 * detall dels jocs nous.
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
};

/** Bombeta d’un fanal i alçada del terra a sota (StreetLamps). */
type Bulb = { bulb: THREE.Vector3; groundY: number };
type Build = (k: ParkKit, i: ParkItem, bulbs: Bulb[]) => void;

/** Rotllana de punts. */
const around = (n: number, r: number, from = 0): [number, number][] =>
  Array.from({ length: n }, (_, i) => [Math.cos(from + (i * Math.PI * 2) / n) * r, Math.sin(from + (i * Math.PI * 2) / n) * r]);

/** Parament amb el coronament corbat al mig. */
const curvedTop = (half: number, low: number, high: number): [number, number][] => {
  const top: [number, number][] = [];
  for (let i = 0; i <= 14; i += 1) {
    const x = half - (i / 14) * half * 2;
    const t = Math.abs(x) / half;
    top.push([x, t > 0.62 ? low : low + (high - low) * Math.cos(((t / 0.62) * Math.PI) / 2)]);
  }
  return [[-half, 0], [half, 0], ...top];
};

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
  banc: (k) => {
    k.box(C.pedra, 1.9, 0.14, 0.52, 0, 0.38, 0);
    for (const x of [-0.62, 0.62]) k.box(C.formigo, 0.26, 0.5, 0.4, x, -0.12, 0);
  },
  fanal: (k, i, bulbs) => {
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
  parterre: (k) => {
    k.cyl(C.pedra, 1.3, 1.35, 0.4, 0, -0.18, 0, 16);
    k.cyl(0x6f8a45, 1.15, 1.15, 0.05, 0, 0.21, 0, 14);
    const tones = [0xd64f63, 0xe9c14a, 0xe8e3d5, 0xa965b5, 0x628444];
    for (const [n, [x, z]] of [...around(9, 0.8), ...around(5, 0.4, 0.5)].entries()) k.ball(tones[n % 5], 0.2, x, 0.32, z, 0.8, 0);
  },

  // ------------------------------------------------------------ fonts i pèrgola
  font_lleons: (k) => {
    // Cos de pedra, dues pilastres dentades, dos lleons, fornícula verda i cornisa clara corbada al mig
    k.box('pedra', 4.6, 2.7, 0.9, 0, -0.7, -0.1);
    k.plate(C.crema, curvedTop(2.45, 0.3, 0.85).map(([x, y]) => [x, y + 1.95] as [number, number]), 1.1, -0.1);
    k.plate(C.blanc, curvedTop(2.6, 0.1, 0.12).map(([x, y]) => [x, y + 1.93] as [number, number]), 1.25, -0.1);
    for (const x of [-1.35, 1.35]) {
      for (let n = 0; n < 9; n += 1) k.box(C.taronja, n % 2 ? 0.42 : 0.56, 0.2, 0.14, x, 0.12 + n * 0.2, 0.4);
      k.ball(C.crema, 0.24, x, 1.25, 0.56, 1);
      k.ball(0xd9c49b, 0.32, x, 1.27, 0.47, 1.05);
      k.box(0xd9c49b, 0.17, 0.15, 0.2, x, 1.08, 0.72);
      k.bar(C.plata, 0.022, [x, 1.1, 0.7], [x, 1.04, 0.9]);
    }
    const arch: [number, number][] = [[-0.5, 0.45], [0.5, 0.45]];
    for (let n = 0; n <= 8; n += 1) arch.push([Math.cos((n * Math.PI) / 8) * 0.5, 1.3 + Math.sin((n * Math.PI) / 8) * 0.5]);
    k.plate(C.crema, arch.map(([x, y]) => [x * 1.24, y * 1.08 - 0.05] as [number, number]), 0.1, 0.38);
    k.plate(0x4f8b6c, arch, 0.06, 0.44);
    k.bar(C.plata, 0.022, [0, 1.0, 0.44], [0, 0.95, 0.68]);
    // Pica escacada verda i blanca
    k.box(C.crema, 3.9, 0.08, 0.9, 0, 0.47, 0.75);
    for (let r = 0; r < 3; r += 1) for (let c = 0; c < 24; c += 1) k.box((r + c) % 2 ? 0x4f8b6c : 0xe9e6da, 0.16, 0.16, 0.03, -1.84 + c * 0.16, r * 0.16 - 0.01, 1.17);
    k.box(C.pedra, 3.86, 0.62, 0.72, 0, -0.15, 0.78);
    k.box('aigua', 3.5, 0.02, 0.6, 0, 0.55, 0.78);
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
    basin(k, 2.9, 0.55, C.pedra);
    k.cyl(C.pedra, 0.28, 0.42, 1.15, 0, 0, 0, 10);
    k.add(C.pedra, new THREE.LatheGeometry([[0.16, 1.1], [0.55, 1.2], [0.95, 1.42], [0.98, 1.5], [0.86, 1.5], [0.2, 1.36]].map(([x, y]) => new THREE.Vector2(x, y)), 18));
    k.cyl('aigua', 0.86, 0.86, 0.02, 0, 1.44, 0, 16);
    k.cyl(C.pedra, 0.07, 0.14, 0.42, 0, 1.4, 0, 8);
    k.add('aigua', new THREE.ConeGeometry(0.06, 0.8, 6).translate(0, 2.15, 0));
    for (const [x, z] of around(6, 0.9)) k.bar('aigua', 0.02, [x, 1.46, z], [x * 1.25, 0.46, z * 1.25], 4);
  },
  estany: (k) => {
    basin(k, 2.85, 0.42, C.pedra);
    k.cyl(C.pedra, 0.35, 0.5, 0.5, 0, 0, 0, 9);
    k.add('aigua', new THREE.ConeGeometry(0.08, 1.1, 6).translate(0, 1, 0));
    for (const [x, z] of around(5, 1.7, 0.4)) k.cyl(0x5f8a4b, 0.28, 0.28, 0.02, x, 0.31, z, 8);
  },
  font_jordi: (k) => {
    k.plate('maó', [[-1.1, -0.3], [1.1, -0.3], [1.1, 2], [0, 2.7], [-1.1, 2]], 0.6, -0.2);
    for (const s of [-1, 1]) k.bar(C.crema, 0.08, [s * 1.2, 1.98, -0.2], [0, 2.76, -0.2], 4);
    // Plafó en relleu amb el cavaller i el drac, esquemàtics
    k.box(C.crema, 1, 0.95, 0.08, 0, 1.05, 0.12);
    k.box(0xd2bf98, 0.84, 0.79, 0.06, 0, 1.13, 0.15);
    k.ball(C.crema, 0.17, -0.06, 1.46, 0.2, 0.7);
    k.ball(C.crema, 0.09, -0.02, 1.7, 0.2);
    k.bar(C.crema, 0.02, [-0.28, 1.78, 0.22], [0.3, 1.24, 0.22]);
    k.ball(C.crema, 0.12, 0.2, 1.25, 0.2, 0.6);
    k.add(C.pedra, new THREE.CylinderGeometry(0.72, 0.6, 0.5, 14, 1, false, -Math.PI / 2, Math.PI).translate(0, 0.25, 0.1));
    k.add('aigua', new THREE.CylinderGeometry(0.62, 0.62, 0.02, 14, 1, false, -Math.PI / 2, Math.PI).translate(0, 0.51, 0.1));
    k.bar(C.plata, 0.022, [0, 0.82, 0.1], [0, 0.78, 0.36]);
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
  capelleta: (k) => {
    k.box('pedra', 0.8, 1.15, 0.6, 0, -0.2, 0);
    k.plate(C.crema, [[-0.45, 0.95], [0.45, 0.95], [0.45, 1.75], [0, 2.15], [-0.45, 1.75]], 0.55, 0, [[[-0.25, 1.08], [0.25, 1.08], [0.25, 1.55], [0, 1.78], [-0.25, 1.55]]]);
    k.box(0x5f87a8, 0.6, 0.75, 0.05, 0, 1.02, -0.22);
    k.cyl(0xf0ece0, 0.05, 0.12, 0.42, 0, 1.08, 0, 7);
    k.ball(0xf0ece0, 0.06, 0, 1.54, 0);
    for (const s of [-1, 1]) k.bar(C.teula, 0.06, [s * 0.52, 1.74, 0], [0, 2.22, 0], 4);
  },
  torxa: (k) => {
    k.box(0xa8412f, 0.9, 0.5, 0.9);
    k.cyl(C.verd, 0.2, 0.26, 1.7, 0, 0.5, 0, 12);
    k.cyl(C.verd, 0.32, 0.2, 0.14, 0, 2.2, 0, 12);
    // Figura dreta amb la torxa enlaire
    for (const s of [-0.08, 0.08]) k.bar(C.bronze, 0.06, [s, 2.34, 0], [s * 0.8, 2.86, 0], 6);
    k.cyl(C.bronze, 0.16, 0.12, 0.45, 0, 2.84, 0, 7);
    k.ball(C.bronze, 0.1, 0, 3.42, 0, 1.2);
    k.bar(C.bronze, 0.045, [0.15, 3.24, 0], [0.36, 3.72, 0.06]);
    k.bar(C.bronze, 0.045, [-0.15, 3.24, 0], [-0.26, 2.86, 0.06]);
    k.cyl(C.bronze, 0.08, 0.03, 0.28, 0.37, 3.7, 0.06, 7);
    k.add(C.groc, new THREE.ConeGeometry(0.08, 0.24, 6).translate(0.37, 4.08, 0.06));
  },
  escultura: (k, i) => {
    const tone = i.var ? 0x2d2d2f : 0xd8cdb6;
    k.box(C.blanc, 1.05, 0.95, 1.05, 0, -0.1, 0);
    // Formes orgàniques buides pel mig, com les de Jaume Font
    k.add(tone, new THREE.TorusGeometry(0.4, 0.17, 8, 16).scale(1, 1.25, 1).rotateY(i.var ? 0.5 : -0.3).translate(0, 1.5, 0));
    k.add(tone, new THREE.IcosahedronGeometry(0.3, 1).scale(1.3, 0.8, 0.8).translate(i.var ? 0.16 : -0.2, 2.06, 0));
    k.ball(tone, 0.26, 0, 0.98, 0, 0.7);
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
    // Plataforma, paret de maó al fons, tres pilars i marquesina blanca inclinada amb nervis
    k.box('maó', 10.4, 2.9, 0.3, 0, -0.1, -3);
    k.box(C.crema, 10.5, 0.1, 0.4, 0, 2.8, -3);
    for (const x of [-4.4, 0, 4.4]) k.box(C.crema, 0.42, 3.5, 0.42, x, -0.1, 3);
    const slope = 0.085;
    k.box(C.blanc, 11, 0.14, 7.5, 0, 3.08, 0.2, 0, -slope);
    for (let x = -5; x <= 5; x += 1.25) k.box(C.blanc, 0.12, 0.22, 7.3, x, 2.88, 0.2, 0, -slope);
    k.box(C.pedra, 7, 0.42, 0.45, 0, 0, -2.55);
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
  casetajoc: (k) => {
    for (const x of [-1.3, 1.3]) for (const z of [-0.95, 0.95]) k.cyl(C.fusta, 0.07, 0.08, 1.75, x, 0, z, 6);
    k.box(C.fustaFosca, 2.8, 0.1, 2.1, 0, 0.3, 0);
    k.box(C.groc, 2.6, 0.85, 0.06, 0, 0.4, -0.95);
    for (const x of [-1.3, 1.3]) k.box(C.blau, 0.06, 0.6, 1.9, x, 0.4, 0);
    k.box(C.vermell, 0.9, 0.6, 0.06, -0.85, 0.4, 0.95);
    gableRoof(k, 2.8, 2.1, 1.75, 0.75, C.vermell);
    k.box(C.plata, 0.5, 0.05, 1.3, 0.7, 0.05, 1.5, 0, 0.32);
  },
  gronxador: (k) => {
    for (const x of [-1.7, 1.7]) for (const z of [-0.85, 0.85]) k.bar(C.fusta, 0.07, [x, -0.1, z], [x * 0.94, 2.3, 0], 6);
    k.bar(C.fusta, 0.08, [-1.8, 2.3, 0], [1.8, 2.3, 0], 8);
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
