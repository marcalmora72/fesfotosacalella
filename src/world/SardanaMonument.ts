import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';
import { paint, seeded } from './PasseigGarden';
import { block, merge } from './PasseigRailings';

/**
 * Monument a la Sardana del Passeig Manuel Puigvert (Manel Traité i Figueras, 1983): sis balladors
 * al voltant d'un foc, damunt d'un pedestal blanc de vuit cares, dins d'una jardinera també de vuit
 * costats amb barana de ferro.
 *
 * Fonts: fitxa 08035-153 dels Mapes de Patrimoni Cultural de la Diputació de Barcelona (text i tres
 * fotos, només com a referència) i ortofoto de 10 cm de 2010 de l'ICGC per al lloc, l'orientació i
 * les amplades. Les alçades surten de les fotos.
 *
 * PROVISIONAL: la cara de l'escut i les dues cares ratllades que no surten a cap foto; el medalló;
 * el dibuix fi dels instruments i de l'emblema de ferro.
 */

/** Centre de la jardinera (ortofoto 2010). Un vèrtex de l'octàgon mira a l'est. */
export const SARDANA_MONUMENT = { lat: 41.6130749, lon: 2.6626196 };

const T = {
  planter: { r: 3.3, wallH: 0.6, copingH: 0.11, copingW: 0.36, tile: 0.18 },
  fence: { h: 0.62, inset: 0.18, tileM: 0.42 },
  pedestal: { r: 1.055, top: 3.05, slabR: 1.153, slabH: 0.17 },
  dancers: { ringR: 0.74, handY: 1.13 },
  sinkM: 0.3,
  /** El sauló va una mica per damunt del relleu (m). */
  sandM: 0.1,
};

const C = {
  white: 0xf3f0e8,
  tile: [0xd9ab62, 0xcf9e55, 0xe0b670],
  coping: 0xcfc6ae,
  soil: 0x6b5238,
  silver: 0x8d9f8c,
  hedge: [0x3f5a31, 0x4a6838, 0x354d2a],
  iron: 0x24262a,
  bronze: 0x4a3229,
};

const STEP = Math.PI / 4;
/** Apotema d'un octàgon a partir del radi als vèrtexs. */
const apothem = (r: number) => r * Math.cos(STEP / 2);

export class SardanaMonument {
  readonly group = new THREE.Group();

  constructor(loader: CalellaLoader) {
    this.group.name = 'Calella_Monument_Sardana';
    const at = loader.latLonToGround(SARDANA_MONUMENT.lat, SARDANA_MONUMENT.lon, 0);
    this.group.position.set(at.x, loader.getGroundHeight(at.x, at.z) + T.sandM, at.z);

    const parts = [...planter(), ...plants(), ...pedestal(), ...reliefs(), ...dancers()];
    const body = this.add('Calella_Sardana_Cos', merge(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }));
    body.castShadow = true;
    // L'escultura té formes arrodonides: es veu millor sense les facetes de la resta de la ciutat
    body.userData.keepSmooth = true;
    this.add('Calella_Sardana_Lletres', merged(panels()), panelMaterial());
    this.add('Calella_Sardana_Barana', fence(), fenceMaterial());

    const r = T.planter.r + 0.1;
    loader.addSolidFootprint(corners(r).map(([x, z]) => [at.x + x, at.z + z]));
  }

  private add(name: string, geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    return mesh;
  }
}

function corners(r: number): [number, number][] {
  return Array.from({ length: 8 }, (_, i) => [r * Math.cos(i * STEP), r * Math.sin(i * STEP)]);
}

/** Porta una peça feta de cara (+z, x a la dreta) a la cara `i` de l'octàgon; la 0 mira a est-sud-est. */
function toFace(geometry: THREE.BufferGeometry, i: number, out: number, y = 0): THREE.BufferGeometry {
  return geometry.translate(0, y, out).rotateY(Math.PI / 2 - (i + 0.5) * STEP);
}

/** Cares del pedestal, en l'ordre de `toFace` (0 = est-sud-est, cap a la dreta del rellotge vist des de dalt). */
const FACE = { instruments: [0, 2], hereu: 1, tarridas: 3, poem: 4, crest: 6, striped: [1, 3, 5, 7] };

function planter(): THREE.BufferGeometry[] {
  const { r, wallH, copingH, copingW, tile } = T.planter;
  const parts: THREE.BufferGeometry[] = [];
  const core = new THREE.CylinderGeometry(r - 0.1, r - 0.1, wallH + T.sinkM, 8).translate(0, (wallH - T.sinkM) / 2, 0);
  parts.push(paint(core, C.soil));
  // Mitges canyes de ceràmica daurada, dretes, a tot el volt
  const side = 2 * (r - 0.06) * Math.sin(STEP / 2);
  const count = Math.floor(side / tile);
  for (let f = 0; f < 8; f++) {
    for (let k = 0; k < count; k++) {
      const half = new THREE.CylinderGeometry(tile / 2 - 0.004, tile / 2 - 0.004, wallH + T.sinkM, 6, 1, true, -Math.PI / 2, Math.PI);
      half.translate((k - (count - 1) / 2) * (side / count), (wallH - T.sinkM) / 2, 0);
      parts.push(paint(toFace(half, f, apothem(r - 0.1)), C.tile[(f * 5 + k * 7) % 3]));
    }
  }
  const ring = new THREE.Shape(corners(r + 0.06).map(([x, z]) => new THREE.Vector2(x, z)));
  ring.holes.push(new THREE.Path(corners(r + 0.06 - copingW).map(([x, z]) => new THREE.Vector2(x, z))));
  const coping = new THREE.ExtrudeGeometry(ring, { depth: copingH, bevelEnabled: false }).rotateX(-Math.PI / 2);
  parts.push(paint(coping.translate(0, wallH, 0), C.coping));
  // Barana: passamans, travesser de baix i un muntant a cada vèrtex; el dibuix dels rulls és una textura
  const { h, inset } = T.fence;
  const railLen = 2 * (r - inset) * Math.sin(STEP / 2) + 0.03;
  for (let f = 0; f < 8; f++) {
    for (const [y, t] of [
      [h, 0.035],
      [0.09, 0.025],
    ]) {
      parts.push(paint(toFace(new THREE.BoxGeometry(railLen, t, t), f, apothem(r - inset), wallH + copingH + y), C.iron));
    }
  }
  for (const [x, z] of corners(r - inset)) parts.push(paint(block(0.035, h, 0.035, wallH + copingH).translate(x, 0, z), C.iron));
  return parts;
}

function plants(): THREE.BufferGeometry[] {
  const random = seeded(1983);
  const parts: THREE.BufferGeometry[] = [];
  const base = T.planter.wallH;
  const bush = (angle: number, dist: number, size: number, y: number, squash: number, color: number) => {
    const g = new THREE.IcosahedronGeometry(size, 1);
    const p = g.getAttribute('position');
    // El mateix vèrtex surt a més d'una cara: el soroll depèn de la posició, no de l'ordre
    for (let i = 0; i < p.count; i++) {
      const [x, yy, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const k = 1 + 0.13 * Math.sin(x * 31 + yy * 47 + z * 23);
      p.setXYZ(i, x * k, yy * k * squash, z * k);
    }
    g.computeVertexNormals();
    parts.push(paint(g.translate(Math.cos(angle) * dist, base + y, Math.sin(angle) * dist), color));
  };
  // Arbustos alts als vèrtexs, tret del davant de l'emblema de ferro (cara 3, entre els vèrtexs 3 i 4)
  for (let i = 0; i < 8; i++) {
    const nudge = i === 3 ? -0.22 : i === 4 ? 0.22 : 0;
    const a = i * STEP + nudge;
    for (let k = 0; k < 3; k++) {
      bush(a + (random() - 0.5) * 0.24, 2 + (random() - 0.5) * 0.3, 0.36 + random() * 0.12, 0.36 + k * 0.32, 1, C.hedge[k % 3]);
    }
  }
  for (let i = 0; i < 34; i++) bush((i / 34) * Math.PI * 2, 2.72 + random() * 0.12, 0.17 + random() * 0.07, 0.06, 0.7, C.silver);
  return parts;
}

function pedestal(): THREE.BufferGeometry[] {
  const { r, top, slabR, slabH } = T.pedestal;
  const y0 = T.planter.wallH;
  const h = top - slabH - y0;
  const parts = [
    paint(new THREE.CylinderGeometry(r, r, h, 8).translate(0, y0 + h / 2, 0), C.white),
    paint(new THREE.CylinderGeometry(slabR, slabR, slabH, 8).translate(0, top - slabH / 2, 0), C.white),
  ];
  // Les quatre barres de Catalunya, en relleu, a les cares alternes
  const side = 2 * r * Math.sin(STEP / 2);
  for (const f of FACE.striped) {
    for (let k = 0; k < 4; k++) parts.push(paint(toFace(block(side / 9, h, 0.05, y0).translate((k - 1.5) * (side / 4.5), 0, 0), f, apothem(r)), C.white));
  }
  // Marc a les cares llises
  for (const f of [...FACE.instruments, FACE.poem, FACE.crest]) {
    for (const s of [-1, 1]) parts.push(paint(toFace(block(0.045, h, 0.04, y0).translate(s * (side / 2 - 0.03), 0, 0), f, apothem(r)), C.white));
  }
  return parts;
}

type P2 = [number, number];

/** Instruments de la cobla, el medalló i l'escut: peces rodones aixafades contra la cara. */
function reliefs(): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  let list: THREE.BufferGeometry[] = [];
  const rod = ([ax, ay]: P2, [bx, by]: P2, r0: number, r1 = r0) => {
    const len = Math.hypot(bx - ax, by - ay);
    const g = new THREE.CylinderGeometry(r1, r0, len, 7);
    list.push(g.rotateZ(-Math.atan2(bx - ax, by - ay)).translate((ax + bx) / 2, (ay + by) / 2, 0));
  };
  const loop = ([x, y]: P2, rx: number, ry: number, r: number, tilt = 0) => {
    list.push(new THREE.TorusGeometry(1, r / Math.sqrt(rx * ry), 6, 20).scale(rx, ry, Math.sqrt(rx * ry)).rotateZ(tilt).translate(x, y, 0));
  };
  const place = (face: number, mirror: boolean) => {
    for (const g of list) {
      // Un gir de mitja volta fa de mirall sense capgirar les cares
      if (mirror) g.rotateY(Math.PI);
      parts.push(paint(toFace(g.scale(1, 1, 0.55), face, apothem(T.pedestal.r)), C.white));
    }
    list = [];
  };

  for (const face of FACE.instruments) {
    // Tible i tenora
    rod([-0.27, 2.62], [-0.25, 2.08], 0.012, 0.022);
    rod([-0.25, 2.08], [-0.245, 1.98], 0.022, 0.05);
    rod([-0.17, 2.74], [-0.14, 2.06], 0.012, 0.022);
    rod([-0.14, 2.06], [-0.135, 1.94], 0.022, 0.055);
    for (let k = 0; k < 6; k++) {
      rod([-0.285, 2.52 - k * 0.07], [-0.24, 2.52 - k * 0.07], 0.011);
      rod([-0.185, 2.6 - k * 0.08], [-0.13, 2.6 - k * 0.08], 0.012);
    }
    // Fiscorn
    loop([0.15, 2.47], 0.075, 0.15, 0.022, -0.12);
    rod([0.07, 2.42], [0.04, 2.68], 0.024, 0.034);
    rod([0.04, 2.68], [0.03, 2.76], 0.034, 0.085);
    for (let k = 0; k < 3; k++) rod([0.12, 2.4 + k * 0.06], [0.185, 2.4 + k * 0.06], 0.016);
    // Trombó
    loop([0.17, 2.08], 0.045, 0.16, 0.014);
    rod([0.09, 1.5], [0.07, 2.02], 0.018, 0.026);
    rod([0.07, 2.02], [0.065, 2.1], 0.026, 0.075);
    rod([0.13, 1.5], [0.13, 2.0], 0.014);
    loop([0.11, 1.5], 0.025, 0.03, 0.013);
    // Trompeta
    loop([-0.15, 1.42], 0.035, 0.13, 0.014, 0.1);
    rod([-0.19, 1.25], [-0.2, 1.6], 0.014, 0.02);
    rod([-0.2, 1.6], [-0.205, 1.68], 0.02, 0.06);
    for (let k = 0; k < 3; k++) rod([-0.19, 1.4 + k * 0.045], [-0.11, 1.4 + k * 0.045], 0.012);
    // Flabiol i tamborí
    rod([-0.03, 1.52], [-0.06, 1.76], 0.018);
    rod([0.0, 1.17], [0.13, 1.2], 0.06);
    loop([0.17, 1.17], 0.05, 0.03, 0.01);
    place(face, face === FACE.instruments[0]);
  }
  // Medalló damunt del poema
  loop([0, 2.52], 0.17, 0.17, 0.014);
  loop([0, 2.52], 0.12, 0.12, 0.008);
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3;
    rod([Math.cos(a) * 0.07, 2.5 + Math.sin(a) * 0.045], [Math.cos(a) * 0.07, 2.56 + Math.sin(a) * 0.045], 0.014, 0.01);
  }
  place(FACE.poem, false);
  // Escut en forma de cairó
  const d: P2[] = [[0, 2.72], [0.17, 2.5], [0, 2.28], [-0.17, 2.5]];
  d.forEach((p, i) => rod(p, d[(i + 1) % 4], 0.016));
  for (const x of [-0.07, 0, 0.07]) rod([x, 2.4 + Math.abs(x) * 0.4], [x, 2.6 - Math.abs(x) * 0.4], 0.014);
  place(FACE.crest, false);
  return parts;
}

// ---------- Balladors i foc ----------

type P3 = [number, number, number];

function limb(a: P3, b: P3, r0: number, r1: number, sides = 9): THREE.BufferGeometry {
  const [va, vb] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const dir = vb.clone().sub(va);
  const g = new THREE.CylinderGeometry(r1, r0, dir.length(), sides);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
  const mid = va.add(vb).multiplyScalar(0.5);
  return g.translate(mid.x, mid.y, mid.z);
}

function ball(r: number, at: P3, scale: P3 = [1, 1, 1]): THREE.BufferGeometry {
  return new THREE.SphereGeometry(r, 12, 9).scale(...scale).translate(...at);
}

function lathe(profile: P2[], sides: number, depth: number): THREE.BufferGeometry {
  // LatheGeometry mira enfora només si el perfil puja
  const up = profile[0][1] <= profile[profile.length - 1][1] ? profile : [...profile].reverse();
  return new THREE.LatheGeometry(up.map(([r, y]) => new THREE.Vector2(r, y)), sides).scale(1, 1, depth);
}

/** Figura d'1,3 m amb els peus a l'origen i la cara cap a +z; les mans es donen a `hands`. */
function dancer(woman: boolean, step: number, hands: P3): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  const shoulder = woman ? 0.135 : 0.16;
  if (woman) {
    parts.push(lathe([[0.001, 1.07], [0.05, 1.06], [0.125, 1.02], [0.13, 0.92], [0.1, 0.78], [0.105, 0.74]], 14, 0.68));
    // Faldilla amb vol: la vora fa ones
    const skirt = lathe([[0.1, 0.77], [0.14, 0.68], [0.18, 0.56], [0.225, 0.4], [0.2, 0.41], [0.02, 0.5]], 28, 0.86);
    const p = skirt.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const flare = THREE.MathUtils.clamp((0.72 - y) / 0.32, 0, 1);
      const k = 1 + 0.09 * flare * Math.sin(Math.atan2(z, x) * 7);
      p.setXYZ(i, x * k, y, z * k);
    }
    skirt.computeVertexNormals();
    parts.push(skirt);
    for (const s of [-1, 1]) {
      const z = s * step * 0.05;
      parts.push(limb([s * 0.055, 0.05, z], [s * 0.065, 0.27, z], 0.03, 0.05), limb([s * 0.065, 0.27, z], [s * 0.06, 0.52, 0], 0.048, 0.062));
      parts.push(ball(0.05, [s * 0.058, 0.035, z + 0.03], [0.75, 0.7, 1.6]));
    }
  } else {
    parts.push(lathe([[0.001, 1.08], [0.05, 1.07], [0.145, 1.03], [0.155, 0.92], [0.12, 0.76], [0.13, 0.66], [0.1, 0.58], [0.001, 0.56]], 14, 0.66));
    // Faixa
    parts.push(lathe([[0.118, 0.7], [0.137, 0.71], [0.134, 0.79], [0.115, 0.8]], 14, 0.7));
    for (const s of [-1, 1]) {
      const z = s * step * 0.07;
      parts.push(limb([s * 0.085, 0.03, z], [s * 0.075, 0.34, z + 0.02], 0.072, 0.066), limb([s * 0.075, 0.33, z + 0.02], [s * 0.06, 0.64, 0], 0.066, 0.088));
      parts.push(ball(0.055, [s * 0.088, 0.035, z + 0.05], [0.8, 0.7, 1.6]));
    }
  }
  // Coll, cap i cabells
  parts.push(limb([0, 1.03, 0], [0, 1.13, 0.01], 0.045, 0.04));
  parts.push(ball(0.08, [0, 1.195, 0.012], [0.9, 1.15, 1]));
  parts.push(ball(0.018, [0, 1.185, 0.095]));
  parts.push(ball(0.088, [0, 1.222, -0.012], [1, 1, 1.02]));
  if (woman) parts.push(ball(0.08, [0, 1.14, -0.045], [1.05, 1.25, 0.7]));
  // Braços: màniga curta, colze una mica caigut i mans enlaire
  for (const s of [-1, 1]) {
    const from: P3 = [s * shoulder, 1.0, 0];
    const to: P3 = [s * hands[0], hands[1], hands[2]];
    const elbow: P3 = [(from[0] + to[0]) / 2 + s * 0.015, (from[1] + to[1]) / 2 - 0.1, (from[2] + to[2]) / 2 - 0.02];
    const cuff: P3 = [from[0] * 0.35 + elbow[0] * 0.65, from[1] * 0.35 + elbow[1] * 0.65, from[2] * 0.35 + elbow[2] * 0.65];
    parts.push(ball(0.058, from), limb(from, cuff, 0.056, 0.058), limb(cuff, elbow, 0.036, 0.034), ball(0.034, elbow), limb(elbow, to, 0.034, 0.024), ball(0.03, to));
  }
  return parts;
}

function dancers(): THREE.BufferGeometry[] {
  const { ringR, handY } = T.dancers;
  const top = T.pedestal.top;
  const parts: THREE.BufferGeometry[] = [];
  // Les mans es troben a mig camí entre dos balladors: punt mig de la corda, vist des de cada figura
  const reach = (ringR * Math.sin(Math.PI / 3)) / 2;
  const inward = (ringR * (1 - Math.cos(Math.PI / 3))) / 2;
  for (let i = 0; i < 6; i++) {
    const angle = (i * Math.PI) / 3 + Math.PI / 12;
    const facing = Math.atan2(-Math.sin(angle), -Math.cos(angle));
    for (const g of dancer(i % 2 === 0, i % 3 === 0 ? -1 : 1, [reach, handY, inward])) {
      parts.push(g.rotateY(facing).translate(Math.sin(angle) * ringR, top, Math.cos(angle) * ringR));
    }
  }
  // Peveter amb el foc
  parts.push(lathe([[0.001, 0], [0.2, 0], [0.24, 0.05], [0.29, 0.13], [0.33, 0.15], [0.33, 0.2], [0.29, 0.22], [0.001, 0.2]], 24, 1).translate(0, top, 0));
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2;
    const h = k % 2 ? 0.34 : 0.44;
    const tongue = lathe([[0.001, 0], [0.06, 0.03], [0.075, 0.12], [0.045, 0.26], [0.001, 0.42]], 9, 0.8).scale(1, h / 0.42, 1);
    const p = tongue.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      p.setX(i, p.getX(i) + 0.035 * Math.sin(y * 14 + k));
      p.setZ(i, p.getZ(i) + 0.03 * Math.cos(y * 12 + k * 2));
    }
    tongue.computeVertexNormals();
    parts.push(tongue.translate(Math.cos(a) * 0.085, top + 0.19, Math.sin(a) * 0.085));
  }
  return parts.map((g) => paint(g, C.white));
}

// ---------- Lletres, plaques i emblema: una sola textura ----------

const ATLAS = 1024;
/** Requadres de la textura (px) i mida real (m). */
const PANELS = {
  hereu: { px: [0, 0, 512, 300], w: 0.6, h: 0.35, y: 2.42 },
  tarridas: { px: [512, 0, 512, 170], w: 0.72, h: 0.24, y: 2.42 },
  poem: { px: [0, 310, 420, 640], w: 0.66, h: 1.0, y: 1.72 },
  crest: { px: [430, 310, 290, 440], w: 0.6, h: 0.91, y: 1.72 },
  emblem: { px: [730, 180, 294, 844], w: 0.52, h: 1.49, y: T.planter.wallH + 0.75 },
} as const;

function panels(): THREE.BufferGeometry[] {
  const wall = apothem(T.pedestal.r);
  const make = (key: keyof typeof PANELS, face: number, out: number) => {
    const { px, w, h, y } = PANELS[key];
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (px[0] + uv.getX(i) * px[2]) / ATLAS, 1 - (px[1] + (1 - uv.getY(i)) * px[3]) / ATLAS);
    return toFace(g, face, out, y);
  };
  return [
    make('hereu', FACE.hereu, wall + 0.05),
    make('tarridas', FACE.tarridas, wall + 0.05),
    make('poem', FACE.poem, wall + 0.008),
    make('crest', FACE.crest, wall + 0.008),
    make('emblem', FACE.tarridas, 2.15),
  ];
}

function merged(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const [position, normal, uv]: [number[], number[], number[]] = [[], [], []];
  for (const g of list.map((x) => x.toNonIndexed())) {
    position.push(...g.getAttribute('position').array);
    normal.push(...g.getAttribute('normal').array);
    uv.push(...g.getAttribute('uv').array);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return out;
}

function panelMaterial(): THREE.MeshStandardMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ATLAS;
  const ctx = canvas.getContext('2d')!;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const plaque = (key: 'hereu' | 'tarridas', lines: [string, number, number][]) => {
    const [x, y, w, h] = PANELS[key].px;
    ctx.fillStyle = '#4a3229';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#7a5a48';
    ctx.lineWidth = 6;
    ctx.strokeRect(x + 5, y + 5, w - 10, h - 10);
    ctx.fillStyle = '#d2bfa6';
    for (const [text, size, ty] of lines) {
      ctx.font = `600 ${size}px Georgia, serif`;
      ctx.fillText(text, x + w / 2, y + ty, w - 40);
    }
  };
  plaque('hereu', [['PUBILLA I HEREU', 50, 62], ['DE CATALUNYA', 50, 124], ['CALELLA 2012', 50, 214]]);
  plaque('tarridas', [
    ['EN EL CENTENARI DEL MESTRE COMPOSITOR', 25, 36],
    ['JOSEP M. TARRIDAS I BARRI', 30, 74],
    ['1903 - 2003', 28, 108],
    ['CALELLA, SETEMBRE 2003', 20, 140],
  ]);

  // Lletres en relleu, blanques sobre blanc: les dibuixa l'ombra
  const relief = (key: 'poem' | 'crest', lines: [string, number, number][]) => {
    const [x, y, w] = PANELS[key].px;
    for (const [dx, dy, color] of [[3, 4, '#8f8a7e'], [0, 0, '#fbf9f3']] as const) {
      ctx.fillStyle = color;
      for (const [text, size, ty] of lines) {
        ctx.font = `700 ${size}px Georgia, serif`;
        ctx.fillText(text, x + w / 2 + dx, y + ty + dy, w - 16);
      }
    }
  };
  relief('poem', [
    ['ÉS LA DANSA SENCERA', 38, 60],
    ["D'UN POBLE", 38, 165],
    ['QUE ESTIMA I AVANÇA', 38, 270],
    ['DONANT-SE LES MANS', 38, 375],
    ['JOAN MARAGALL', 34, 560],
  ]);
  relief('crest', [['CALELLA', 52, 50], ['A LA', 40, 125], ['SARDANA', 52, 200], ['JUNY DE', 40, 300], ['1983', 52, 375]]);

  drawEmblem(ctx);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map, transparent: true, alphaTest: 0.08, side: THREE.DoubleSide, roughness: 0.8 });
}

/** Emblema de ferro de davant del pedestal: cairó amb quatre barres, muntanyes, arbre i ull. */
function drawEmblem(ctx: CanvasRenderingContext2D): void {
  const [x0, y0, w, h] = PANELS.emblem.px;
  const line = (points: P2[], width: number, close = false) => {
    ctx.lineWidth = width;
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x0 + x * w, y0 + y * h) : ctx.moveTo(x0 + x * w, y0 + y * h)));
    if (close) ctx.closePath();
    ctx.stroke();
  };
  ctx.strokeStyle = ctx.fillStyle = '#1c1c1e';
  for (const x of [0.27, 0.42, 0.58, 0.73]) line([[x, 0.02], [x, 0.98]], 11);
  for (const x of [0.27, 0.58]) ctx.fillRect(x0 + x * w, y0 + 0.06 * h, 0.15 * w, 0.09 * h);
  line([[0.27, 0.06], [0.73, 0.06], [0.96, 0.25], [0.5, 0.76], [0.04, 0.25]], 15, true);
  line([[0.05, 0.25], [0.32, 0.15], [0.5, 0.1], [0.66, 0.17], [0.76, 0.13], [0.95, 0.25]], 8);
  line([[0.05, 0.255], [0.95, 0.255]], 6);
  ctx.beginPath();
  ctx.arc(x0 + 0.27 * w, y0 + 0.17 * h, 0.11 * w, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(x0 + 0.24 * w, y0 + 0.18 * h, 0.06 * w, 0.08 * h);
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.ellipse(x0 + 0.5 * w, y0 + 0.29 * h, 0.11 * w, 0.02 * h, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.font = `900 ${Math.round(0.1 * h)}px Impact, "Arial Narrow", sans-serif`;
  ctx.fillText('VALDEROURE', x0 + 0.5 * w, y0 + 0.385 * h, 0.68 * w);
  ctx.fillText('CALELLA', x0 + 0.5 * w, y0 + 0.51 * h, 0.42 * w);
  ctx.fillRect(x0 + 0.08 * w, y0 + 0.87 * h, 0.84 * w, 0.07 * h);
}

// ---------- Barana de rulls ----------

function fence(): THREE.BufferGeometry {
  const { r, wallH, copingH } = T.planter;
  const { h, inset, tileM } = T.fence;
  const side = 2 * (r - inset) * Math.sin(STEP / 2);
  const list = Array.from({ length: 8 }, (_, f) => {
    const g = new THREE.PlaneGeometry(side, h);
    const uv = g.getAttribute('uv');
    const repeats = Math.round(side / tileM);
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * repeats);
    return toFace(g, f, apothem(r - inset), wallH + copingH + h / 2);
  });
  return merged(list);
}

function fenceMaterial(): THREE.MeshStandardMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 384;
  const ctx = canvas.getContext('2d')!;
  ctx.strokeStyle = ctx.fillStyle = '#24262a';
  ctx.lineCap = 'round';
  for (const x of [0, 246]) ctx.fillRect(x, 0, 10, 384);
  ctx.lineWidth = 7;
  // Quatre volutes simètriques per plafó, com a la reixa real
  for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
    ctx.save();
    ctx.translate(128, 176);
    ctx.scale(sx, sy);
    ctx.beginPath();
    ctx.moveTo(-122, 0);
    ctx.bezierCurveTo(-112, 60, -92, 78, -46, 84);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-40, 58, 26, Math.PI * 0.6, Math.PI * 2.35);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-96, 132, 26, Math.PI * 0.75, Math.PI * 2.2);
    ctx.stroke();
    ctx.restore();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.6 });
}
