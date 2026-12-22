import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { CameraTierId, GearCustomization, LensId } from './types';

/**
 * Models 3D de les càmeres del joc. Cada càmera té el seu cos, i és el mateix a les mans del
 * personatge, a la pantalla de l'avatar i a les vitrines de la botiga. Són dissenys propis
 * inspirats en tipus reals (telemètrica compacta, rèflex dels setanta, sense mirall 4/3 i mig
 * format modular), sense marques ni logotips.
 *
 * Convenció: l'objectiu mira cap a -Z i el cos és centrat a l'origen. Mides en metres, una mica
 * més grans que les reals perquè es llegeixin a les mans d'un personatge low-poly.
 */

const FINISH_COLORS: Record<GearCustomization['cameraFinish'], number> = {
  negre_classic: 0x242220,
  plata_retro: 0xd6d3d1,
  titani_pro: 0x7a736c,
  edicio_festimatge: 0xd97706,
};

const RING_COLORS: Record<GearCustomization['lensRing'], number> = {
  negre_mate: 0x292524,
  daurat: 0xf59e0b,
  vermell: 0xdc2626,
  blau_mar: 0x0284c7,
};

const LENS_LENGTH_M: Record<LensId, number> = {
  '12mm': 0.04,
  '18mm': 0.05,
  '22mm': 0.055,
  '24mm': 0.06,
  '45mm': 0.08,
  '50mm': 0.08,
  '55mm': 0.10,
  '85mm': 0.14,
  '200mm': 0.24,
};

type Mat = THREE.Material;

const mat = (color: THREE.ColorRepresentation, roughness = 0.8, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

/** Materials d'una càmera: `finish` pinta el metall, `leather` el folre i `accent` l'anell triat. */
interface Paint {
  finish: Mat;
  leather: Mat;
  accent: Mat;
  glass: Mat;
  black: Mat;
  chrome: Mat;
  red: Mat;
  white: Mat;
}

/** On s'enganxen l'objectiu i els accessoris de cada cos. */
interface Body {
  /** Cara on comença l'objectiu, i alçada del seu eix. */
  mountZ: number;
  mountY: number;
  barrelRadius: number;
  /** Sabata del flaix. */
  shoe: [x: number, y: number, z: number];
}

const kit = (group: THREE.Group) => ({
  box(w: number, h: number, d: number, x: number, y: number, z: number, m: Mat, r = 0.004) {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), m);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  },
  /** Dial vertical, amb la base a `y`. */
  knob(radius: number, h: number, x: number, y: number, z: number, m: Mat) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.94, radius, h, 20), m);
    mesh.position.set(x, y + h / 2, z);
    group.add(mesh);
    return mesh;
  },
  /** Cilindre en l'eix de l'objectiu, de `z` cap endavant. */
  tube(radius: number, len: number, y: number, z: number, m: Mat, front = radius, x = 0) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, front, len, 28), m);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(x, y, z - len / 2);
    group.add(mesh);
    return mesh;
  },
  /** Perfil frontal (x, y) extrudit en profunditat: pentaprismes i geperuts. */
  profile(points: [number, number][], depth: number, z: number, m: Mat) {
    const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: 0.0025, bevelThickness: 0.0025, bevelSegments: 2 });
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.z = z - depth / 2;
    group.add(mesh);
    return mesh;
  },
});

/** Compacta: telemètrica petita, folrada, amb finestretes i flaix integrat. */
function compactBody(group: THREE.Group, p: Paint): Body {
  const { box, knob, tube } = kit(group);
  const w = 0.142, h = 0.086;
  box(w, h, 0.05, 0, 0, 0, p.leather, 0.014);
  box(w + 0.002, 0.026, 0.052, 0, h / 2 - 0.013, 0, p.finish, 0.01);
  box(w + 0.002, 0.01, 0.052, 0, -h / 2 + 0.005, 0, p.finish, 0.005);
  box(0.034, 0.017, 0.006, -0.044, h / 2 - 0.013, -0.026, p.white, 0.002);
  box(0.022, 0.013, 0.006, 0.006, h / 2 - 0.013, -0.026, p.black, 0.002);
  box(0.016, 0.008, 0.007, 0.006, h / 2 - 0.013, -0.0265, p.glass, 0.002);
  knob(0.009, 0.007, 0.05, h / 2, 0, p.accent);
  knob(0.013, 0.008, 0.022, h / 2, 0, p.finish);
  tube(0.037, 0.012, -0.006, -0.024, p.finish);
  return { mountZ: -0.036, mountY: -0.006, barrelRadius: 0.031, shoe: [-0.02, h / 2, 0] };
}

/** Full frame: rèflex dels setanta, com la de les làmines del personatge. Pentaprisma i folre de color. */
function fullFrameBody(group: THREE.Group, p: Paint): Body {
  const { box, knob, tube, profile } = kit(group);
  const w = 0.184, h = 0.104;
  box(w, h, 0.054, 0, 0, 0, p.leather, 0.01);
  box(w + 0.002, 0.03, 0.056, 0, h / 2 - 0.015, 0, p.finish, 0.008);
  box(w + 0.002, 0.014, 0.056, 0, -h / 2 + 0.007, 0, p.finish, 0.005);
  const y = h / 2;
  profile([[-0.046, y - 0.03], [0.046, y - 0.03], [0.044, y + 0.002], [0.022, y + 0.03], [0.012, y + 0.035], [-0.012, y + 0.035], [-0.022, y + 0.03], [-0.044, y + 0.002]], 0.052, -0.006, p.finish);
  box(0.024, 0.005, 0.026, 0, y + 0.039, 0.002, p.black, 0.001);
  // Dreta del fotògraf (+X): dispar, velocitats i palanca. Esquerra: rebobinat
  knob(0.014, 0.012, 0.064, y, 0.002, p.finish);
  knob(0.006, 0.014, 0.041, y, -0.012, p.chrome);
  box(0.034, 0.005, 0.009, 0.08, y + 0.007, 0.02, p.black, 0.002);
  knob(0.016, 0.008, -0.066, y, 0.002, p.black);
  knob(0.011, 0.016, -0.066, y, 0.002, p.chrome);
  // Palanca de l'autodisparador i pilot vermell, a la cara de davant
  tube(0.007, 0.006, 0.008, -0.026, p.chrome, 0.007, 0.064);
  box(0.007, 0.03, 0.005, 0.064, -0.006, -0.031, p.chrome, 0.002);
  box(0.012, 0.005, 0.004, 0.07, y - 0.012, -0.028, p.red, 0.0015);
  for (const s of [-1, 1]) tube(0.006, 0.006, y - 0.02, 0.003, p.chrome, 0.006, s * (w / 2 + 0.003));
  tube(0.05, 0.012, -0.008, -0.026, p.chrome);
  return { mountZ: -0.038, mountY: -0.008, barrelRadius: 0.044, shoe: [0, y + 0.041, 0.002] };
}

/** Micro quatre terços: petita i moderna, d'arestes marcades, amb empunyadura i dos dials. */
function microBody(group: THREE.Group, p: Paint): Body {
  const { box, knob, tube, profile } = kit(group);
  const w = 0.146, h = 0.084, y = h / 2;
  box(w, h, 0.042, 0, 0, 0, p.finish, 0.006);
  box(w * 0.99, 0.048, 0.044, 0, -0.012, 0, p.leather, 0.004);
  // Empunyadura a la mà dreta, amb el dispar inclinat a dalt
  box(0.034, h * 0.96, 0.034, w / 2 - 0.016, -0.001, -0.026, p.leather, 0.013);
  box(0.034, 0.012, 0.034, w / 2 - 0.016, y - 0.005, -0.026, p.finish, 0.005);
  knob(0.0075, 0.006, w / 2 - 0.016, y, -0.032, p.accent);
  // Visor electrònic: gepa baixa i angulosa
  profile([[-0.03, y - 0.004], [0.03, y - 0.004], [0.024, y + 0.02], [0.018, y + 0.024], [-0.018, y + 0.024], [-0.024, y + 0.02]], 0.05, 0.004, p.finish);
  box(0.03, 0.014, 0.012, 0, y + 0.012, 0.034, p.black, 0.004);
  box(0.02, 0.004, 0.022, 0, y + 0.027, 0.004, p.black, 0.001);
  knob(0.0135, 0.011, 0.046, y, 0.006, p.black);
  knob(0.0105, 0.009, -0.052, y, 0.004, p.black);
  box(0.09, 0.052, 0.006, -0.018, -0.008, 0.022, p.glass, 0.002); // pantalla posterior
  box(0.006, 0.006, 0.004, -0.05, 0.026, -0.021, p.red, 0.002);
  tube(0.037, 0.01, -0.004, -0.02, p.chrome);
  return { mountZ: -0.03, mountY: -0.004, barrelRadius: 0.032, shoe: [0, y + 0.029, 0.004] };
}

/** Mig format: cub modular amb visor de caputxa, maneta lateral i respatller de pel·lícula. */
function mediumFormatBody(group: THREE.Group, p: Paint): Body {
  const { box, knob, tube } = kit(group);
  const w = 0.124, h = 0.124, y = h / 2;
  box(w, h, 0.088, 0, 0, -0.006, p.leather, 0.006);
  // Marc metàl·lic a les arestes de davant i de darrere
  for (const z of [-0.047, 0.035]) {
    for (const s of [-1, 1]) {
      box(0.008, h + 0.004, 0.01, s * (w / 2 - 0.002), 0, z, p.finish, 0.002);
      box(w + 0.004, 0.008, 0.01, 0, s * (y - 0.002), z, p.finish, 0.002);
    }
  }
  // Respatller de pel·lícula, separat pel seu junt
  box(w - 0.004, h - 0.006, 0.006, 0, 0, 0.043, p.chrome, 0.002);
  box(w, h - 0.002, 0.044, 0, 0, 0.068, p.finish, 0.012);
  box(w + 0.002, h - 0.034, 0.03, 0, 0, 0.07, p.leather, 0.006);
  // Visor de caputxa obert: quatre pantalles al voltant del vidre
  box(w - 0.016, 0.006, 0.078, 0, y + 0.003, -0.006, p.finish, 0.002);
  box(w - 0.03, 0.003, 0.062, 0, y + 0.0065, -0.006, p.glass, 0.001);
  const flap = (fw: number, fh: number, fd: number, x: number, z: number, rx: number, rz: number) => {
    const m = box(fw, fh, fd, x, y + 0.004 + fh / 2, z, p.black, 0.001);
    m.rotation.set(rx, 0, rz);
  };
  flap(w - 0.022, 0.046, 0.003, 0, -0.044, -0.1, 0);
  flap(w - 0.022, 0.03, 0.003, 0, 0.032, 0.1, 0);
  flap(0.003, 0.036, 0.07, -(w / 2 - 0.012), -0.006, 0, 0.1);
  flap(0.003, 0.036, 0.07, w / 2 - 0.012, -0.006, 0, -0.1);
  // Maneta d'arrossegament, a la dreta
  const hub = knob(0.02, 0.014, 0, 0, 0, p.chrome);
  hub.rotation.z = -Math.PI / 2;
  hub.position.set(w / 2 + 0.007, -0.008, 0.004);
  box(0.006, 0.012, 0.05, w / 2 + 0.016, -0.008, -0.014, p.chrome, 0.003);
  const crank = knob(0.007, 0.016, 0, 0, 0, p.black);
  crank.rotation.z = -Math.PI / 2;
  crank.position.set(w / 2 + 0.025, -0.008, -0.034);
  // Dispar, a baix i al davant
  tube(0.008, 0.008, -y + 0.016, -0.05, p.accent, 0.008, w / 2 - 0.018);
  tube(0.053, 0.012, 0, -0.049, p.chrome);
  return { mountZ: -0.061, mountY: 0, barrelRadius: 0.049, shoe: [-(w / 2 + 0.012), 0.03, 0] };
}

const BODIES: Record<Exclude<CameraTierId, 'mobil_basic'>, (group: THREE.Group, p: Paint) => Body> = {
  compacta_bridge: compactBody,
  reflex_mirrorless: fullFrameBody,
  reflex_4_3: microBody,
  reflex_medium_format: mediumFormatBody,
};

/** Mòbil: marc de metall clar i pantalla fosca, com a les làmines del personatge. */
function phone(group: THREE.Group, p: Paint): void {
  const { box, tube } = kit(group);
  box(0.08, 0.152, 0.012, 0, 0, 0, p.finish, 0.0055);
  box(0.07, 0.122, 0.002, 0, 0.001, 0.0058, p.glass, 0.001);
  box(0.014, 0.0025, 0.002, 0, 0.069, 0.0058, p.black, 0.001);
  tube(0.005, 0.002, -0.069, 0.0072, p.black);
  box(0.03, 0.03, 0.004, -0.02, 0.054, -0.007, p.leather, 0.002);
  tube(0.009, 0.003, 0.054, -0.0085, p.glass, 0.009, -0.02);
}

/** Objectiu amb la llargada de la seva focal: muntura, anell d'enfocament estriat, anell de color i vidre. */
function lens(group: THREE.Group, p: Paint, body: Body, id: LensId, gear: GearCustomization): void {
  const { box, tube } = kit(group);
  const { mountZ, mountY: y, barrelRadius: r } = body;
  const len = LENS_LENGTH_M[id];
  const front = mountZ - len;
  tube(r, len, y, mountZ, p.black);
  // Estries de l'anell d'enfocament
  const ribs = 26;
  const ribLen = Math.min(len * 0.36, 0.06);
  const ribZ = mountZ - len * 0.18 - ribLen / 2;
  const rib = new THREE.InstancedMesh(new THREE.BoxGeometry(0.0045, 0.003, ribLen), p.black, ribs);
  const at = new THREE.Object3D();
  for (let i = 0; i < ribs; i++) {
    const a = (i / ribs) * Math.PI * 2;
    at.position.set(Math.sin(a) * (r + 0.001), y + Math.cos(a) * (r + 0.001), ribZ);
    at.rotation.z = -a;
    at.updateMatrix();
    rib.setMatrixAt(i, at.matrix);
  }
  group.add(rib);
  tube(r + 0.002, 0.008, y, mountZ - len * 0.66, p.accent);
  box(0.003, 0.002, 0.006, 0, y + r + 0.001, mountZ - len * 0.1, p.white, 0.0005);

  // Boca: anell clar, con interior i vidre enfonsat
  const lip = new THREE.Mesh(new THREE.TorusGeometry(r * 0.92, r * 0.09, 8, 32), p.chrome);
  lip.position.set(0, y, front);
  group.add(lip);
  tube(r * 0.84, 0.003, y, front + 0.001, p.black);
  tube(r * 0.66, 0.003, y, front, p.glass);
  const glint = new THREE.Mesh(new THREE.CircleGeometry(r * 0.13, 12), p.white);
  glint.rotation.y = Math.PI;
  glint.position.set(r * 0.26, y + r * 0.26, front - 0.0036);
  group.add(glint);

  if (gear.opticalFilter !== 'cap') {
    const tint = { uv_protector: 0xa5f3fc, polaritzador_cpl: 0x334155, nd_densitat_neutra: 0x0c0a09, difusor_cinematografic: 0xfef3c7 }[gear.opticalFilter];
    tube(r + 0.002, 0.008, y, front - 0.004, new THREE.MeshStandardMaterial({ color: tint ?? 0x94a3b8, roughness: 0.1, metalness: 0.3, transparent: true, opacity: 0.75 }));
  }
  if (gear.accessory === 'para_sol') {
    const hood = new THREE.Mesh(
      new THREE.CylinderGeometry(r + 0.002, r + 0.016, 0.05, 8, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x0c0a09, side: THREE.DoubleSide, flatShading: true })
    );
    hood.rotation.x = Math.PI / 2;
    hood.position.set(0, y, front - 0.025);
    group.add(hood);
  }
}

function flash(group: THREE.Group, p: Paint, [x, y, z]: Body['shoe']): void {
  const { box } = kit(group);
  box(0.044, 0.034, 0.036, x, y + 0.017, z, p.black);
  box(0.07, 0.042, 0.05, x, y + 0.052, z - 0.005, p.black, 0.006);
  box(0.06, 0.03, 0.004, x, y + 0.052, z - 0.031, new THREE.MeshStandardMaterial({ color: 0xfffbeb, emissive: 0xfef3c7, emissiveIntensity: 0.3 }), 0.001);
}

/** Càmera completa: cos propi de cada tipus, objectiu muntat, filtre i accessori. */
export function buildCameraMesh(gear: GearCustomization, tier: CameraTierId, lensId: LensId): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Equipped_Camera';
  const metal = gear.cameraFinish === 'negre_classic' ? 0.2 : 0.55;
  const p: Paint = {
    finish: mat(FINISH_COLORS[gear.cameraFinish], 0.4, metal),
    leather: mat(gear.gripColor, 0.9),
    accent: mat(RING_COLORS[gear.lensRing], 0.35, 0.3),
    glass: mat(0x1e3a5f, 0.06, 0.6),
    black: mat(0x1c1917, 0.5, 0.25),
    chrome: mat(0xcfcac0, 0.3, 0.6),
    red: mat(0xc0281f, 0.4),
    white: mat(0xf5f1e6, 0.3),
  };
  if (tier === 'mobil_basic') phone(group, p);
  else {
    const body = BODIES[tier](group, p);
    lens(group, p, body, lensId, gear);
    if (gear.accessory === 'flash_extern') flash(group, p, body.shoe);
  }
  group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true;
  });
  return group;
}
