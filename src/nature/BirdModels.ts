/** Ocells low-poly fets amb codi: cos i ala per separat, amb els colors als vèrtexs. Miren cap a +Z. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type Vec = [number, number, number];

function paint(geo: THREE.BufferGeometry, color: number, pos: Vec, scale: Vec = [1, 1, 1], rot: Vec = [0, 0, 0]): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  g.applyMatrix4(
    new THREE.Matrix4().compose(
      new THREE.Vector3(...pos),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
      new THREE.Vector3(...scale)
    )
  );
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

const ball = () => new THREE.IcosahedronGeometry(1, 1);
const bill = () => new THREE.ConeGeometry(1, 1, 4).rotateX(Math.PI / 2);

/** Ala plana des de l'espatlla (x = 0) cap a +X, amb la punta d'un altre color. */
function wing(span: number, chord: number, color: number, tip: number): THREE.BufferGeometry {
  const quad = (x0: number, x1: number, c0: number, c1: number, sweep0: number, sweep1: number, col: number) => {
    const g = new THREE.BufferGeometry();
    const a: Vec = [x0, 0, c0 / 2 - sweep0];
    const b: Vec = [x1, 0, c1 / 2 - sweep1];
    const c: Vec = [x1, 0, -c1 / 2 - sweep1];
    const d: Vec = [x0, 0, -c0 / 2 - sweep0];
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
    g.computeVertexNormals();
    return paint(g, col, [0, 0, 0]);
  };
  return mergeGeometries([
    quad(0, span * 0.5, chord, chord * 0.9, 0, -chord * 0.12, color),
    quad(span * 0.5, span * 0.82, chord * 0.9, chord * 0.55, -chord * 0.12, chord * 0.18, color),
    quad(span * 0.82, span, chord * 0.55, chord * 0.12, chord * 0.18, chord * 0.5, tip),
  ])!;
}

export interface BirdModel {
  body: THREE.BufferGeometry;
  wing: THREE.BufferGeometry;
  /** Espatlla: on s'enganxen les ales. */
  shoulder: Vec;
  /** Llargada visible (m), per saber quin tros de la foto ocupa. */
  sizeM: number;
}

export function gullModel(): BirdModel {
  const parts = [
    paint(ball(), 0xf8fafc, [0, 0, 0], [0.13, 0.12, 0.3]),
    paint(ball(), 0xf8fafc, [0, 0.07, 0.3], [0.085, 0.085, 0.1]),
    paint(bill(), 0xf5b70a, [0, 0.055, 0.43], [0.028, 0.03, 0.11]),
    paint(new THREE.BoxGeometry(0.15, 0.015, 0.2), 0xf8fafc, [0, 0, -0.35]),
  ];
  return { body: mergeGeometries(parts)!, wing: wing(0.72, 0.24, 0xd3dae2, 0x1f2937), shoulder: [0.08, 0.06, 0.06], sizeM: 1.1 };
}

/** Dret, amb el coll llarg. Les ales obertes són la postura d'assecar-se. */
export function cormorantModel(): BirdModel {
  const parts = [
    paint(ball(), 0x2b373b, [0, 0.36, 0], [0.13, 0.27, 0.15], [0.35, 0, 0]),
    paint(new THREE.CylinderGeometry(0.045, 0.07, 0.34, 5), 0x2b373b, [0, 0.7, 0.1], [1, 1, 1], [0.2, 0, 0]),
    paint(ball(), 0x2b373b, [0, 0.88, 0.17], [0.06, 0.055, 0.09]),
    paint(ball(), 0xe8e4d8, [0, 0.855, 0.2], [0.045, 0.035, 0.05]),
    paint(bill(), 0xc9a24a, [0, 0.87, 0.31], [0.022, 0.022, 0.14]),
    paint(new THREE.BoxGeometry(0.11, 0.03, 0.26), 0x1b2326, [0, 0.08, -0.16], [1, 1, 1], [-0.7, 0, 0]),
    paint(new THREE.BoxGeometry(0.05, 0.16, 0.05), 0x1b2326, [0.05, 0.08, 0]),
    paint(new THREE.BoxGeometry(0.05, 0.16, 0.05), 0x1b2326, [-0.05, 0.08, 0]),
    paint(new THREE.BoxGeometry(0.2, 0.03, 0.14), 0x1b2326, [0, 0, 0.04]),
  ];
  return { body: mergeGeometries(parts)!, wing: wing(0.62, 0.3, 0x37464b, 0x1b2326), shoulder: [0.09, 0.52, 0.03], sizeM: 0.95 };
}

/** El doble de gran que una de real (15 cm), perquè es trobi entre les branques. */
export function titModel(): BirdModel {
  const parts = [
    paint(ball(), 0xf2cf2e, [0, 0.12, 0.02], [0.085, 0.095, 0.11]),
    paint(ball(), 0x6b8a4e, [0, 0.145, -0.03], [0.08, 0.08, 0.11]),
    paint(ball(), 0x14181c, [0, 0.24, 0.07], [0.068, 0.065, 0.07]),
    paint(ball(), 0xffffff, [0.04, 0.225, 0.09], [0.035, 0.03, 0.04]),
    paint(ball(), 0xffffff, [-0.04, 0.225, 0.09], [0.035, 0.03, 0.04]),
    paint(new THREE.BoxGeometry(0.025, 0.11, 0.03), 0x14181c, [0, 0.125, 0.118]),
    paint(bill(), 0x14181c, [0, 0.235, 0.155], [0.014, 0.014, 0.045]),
    paint(new THREE.BoxGeometry(0.05, 0.012, 0.15), 0x4f6d86, [0, 0.1, -0.19], [1, 1, 1], [0.25, 0, 0]),
  ];
  return { body: mergeGeometries(parts)!, wing: wing(0.2, 0.13, 0x5d7f9c, 0x3d5468), shoulder: [0.06, 0.16, 0], sizeM: 0.36 };
}
