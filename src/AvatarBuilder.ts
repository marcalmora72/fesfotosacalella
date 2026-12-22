import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type {
  CameraTierId,
  CharacterCustomization,
  GearCustomization,
  LensId,
} from './types';

/**
 * Constructor compartit del fotògraf/a low-poly i de la seva càmera.
 * El fan servir tant el PlayerController (avatar al món) com el
 * Full del personatge (previsualització 3D), perquè tots dos mostrin
 * exactament el mateix model.
 *
 * Convenció: l'avatar mira cap a -Z i té els peus a y = 0.
 */

export const FINISH_COLORS: Record<GearCustomization['cameraFinish'], number> = {
  negre_classic: 0x1c1917,
  plata_retro: 0xd6d3d1,
  titani_pro: 0x57534e,
  edicio_festimatge: 0xd97706,
};

export const RING_COLORS: Record<GearCustomization['lensRing'], number> = {
  negre_mate: 0x292524,
  daurat: 0xf59e0b,
  vermell: 0xdc2626,
  blau_mar: 0x0284c7,
};

export const LENS_LENGTH_M: Record<LensId, number> = {
  '12mm': 0.04,
  '18mm': 0.05,
  '22mm': 0.055,
  '24mm': 0.06,
  '45mm': 0.08,
  '50mm': 0.09,
  '55mm': 0.10,
  '85mm': 0.14,
  '200mm': 0.24,
};

const mat = (color: THREE.ColorRepresentation, roughness = 0.8, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true });

const shadowed = <T extends THREE.Object3D>(obj: T): T => {
  obj.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return obj;
};

/** Allibera geometries i materials dels fills (en reconstruir l'avatar). */
export function disposeObject(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || o === root) return;
    mesh.geometry?.dispose();
    const m = mesh.material;
    if (Array.isArray(m)) m.forEach((x) => x.dispose());
    else m?.dispose();
  });
}

const smoothMat = (color: THREE.ColorRepresentation, roughness = 0.8, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

/**
 * Cos de la càmera segons el disseny triat. `finish` pinta les tapes metàl·liques i `leather`
 * (color del grip) el folre. L'objectiu l'afegeix buildCameraMesh, igual per a tots.
 */
function buildCameraBody(
  group: THREE.Group,
  gear: GearCustomization,
  isReflex: boolean,
  finish: THREE.Material,
  leather: THREE.Material,
  accent: THREE.Material,
  glass: THREE.Material
): { width: number; height: number; topY: number } {
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, r = 0.005) => {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), m);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };
  const knob = (radius: number, h: number, x: number, y: number, m: THREE.Material, z = 0.004) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, h, 16), m);
    mesh.position.set(x, y + h / 2, z);
    group.add(mesh);
    return mesh;
  };
  const mount = (radius: number, m: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.014, 24), m);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.z = -0.036;
    group.add(mesh);
  };
  const style = gear.cameraStyle;

  if (style === 'compacta_retro') {
    // Telemètrica petita: cos folrat, tapa metàl·lica, finestretes i flaix integrat
    const w = 0.142, h = 0.088;
    box(w, h, 0.052, 0, 0, 0, leather, 0.014);
    box(w + 0.002, 0.026, 0.054, 0, h / 2 - 0.013, 0, finish, 0.01);
    box(w + 0.002, 0.010, 0.054, 0, -h / 2 + 0.005, 0, finish, 0.005);
    box(0.030, 0.015, 0.006, 0.040, h / 2 - 0.013, -0.027, new THREE.MeshStandardMaterial({ color: 0xf5f1e6, roughness: 0.3 }), 0.002);
    box(0.020, 0.012, 0.006, -0.004, h / 2 - 0.013, -0.027, glass, 0.002);
    knob(0.009, 0.007, -0.048, h / 2, accent);
    knob(0.013, 0.008, -0.020, h / 2, finish);
    mount(0.038, finish);
    return { width: w, height: h, topY: h / 2 };
  }

  if (style === 'analogica') {
    // Telemètrica de rodet: tapa esglaonada, palanca d'arrossegament i maneta de rebobinat
    const w = 0.176, h = 0.104;
    box(w, h, 0.056, 0, 0, 0, leather, 0.016);
    box(w + 0.002, 0.028, 0.058, 0, h / 2 - 0.014, 0, finish, 0.01);
    box(0.100, 0.012, 0.054, 0.006, h / 2 + 0.004, 0, finish, 0.004);
    box(w + 0.002, 0.012, 0.058, 0, -h / 2 + 0.006, 0, finish, 0.005);
    box(0.026, 0.015, 0.006, 0.040, h / 2 - 0.006, -0.029, glass, 0.002);
    box(0.012, 0.012, 0.006, -0.026, h / 2 - 0.006, -0.029, glass, 0.002);
    knob(0.013, 0.013, 0.070, h / 2, finish);
    box(0.024, 0.004, 0.006, 0.070, h / 2 + 0.016, 0.004, accent, 0.0015);
    knob(0.013, 0.010, -0.058, h / 2, finish);
    knob(0.006, 0.014, -0.058, h / 2, accent);
    box(0.036, 0.005, 0.010, -0.076, h / 2 + 0.006, 0.018, finish, 0.002);
    mount(0.050, finish);
    return { width: w, height: h, topY: h / 2 + 0.010 };
  }

  if (style === 'classica') {
    // Rèflex dels setanta: folre de pell, tapes metàl·liques, pentaprisma i dials
    const w = isReflex ? 0.184 : 0.164, h = isReflex ? 0.108 : 0.096;
    box(w, h, 0.058, 0, 0, 0, leather, 0.012);
    box(w + 0.002, 0.026, 0.060, 0, h / 2 - 0.013, 0, finish, 0.008);
    box(w + 0.002, 0.014, 0.060, 0, -h / 2 + 0.007, 0, finish, 0.005);
    const prism = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.050, 0.034, 4), finish);
    prism.rotation.y = Math.PI / 4;
    prism.position.set(0, h / 2 + 0.015, -0.002);
    group.add(prism);
    box(0.034, 0.018, 0.010, 0, h / 2 + 0.010, -0.032, finish, 0.004);
    knob(0.015, 0.012, 0.066, h / 2, finish);
    knob(0.014, 0.012, -0.052, h / 2, finish);
    knob(0.007, 0.011, -0.076, h / 2, accent);
    box(0.006, 0.026, 0.006, -0.058, 0, -0.031, finish, 0.002);
    mount(isReflex ? 0.052 : 0.044, finish);
    return { width: w, height: h, topY: h / 2 + 0.032 };
  }

  // Moderna: cos negre o del color de l'acabat, amb empunyadura
  const w = isReflex ? 0.18 : 0.14, h = isReflex ? 0.12 : 0.09;
  box(w, h, 0.07, 0, 0, 0, finish, 0.012);
  // El fotògraf mira cap a -Z: la seva dreta és +X
  box(0.046, h * 0.98, 0.094, w / 2 - 0.02, -0.001, -0.004, leather, 0.014);
  if (isReflex) {
    const prism = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.052, 0.040, 4), finish);
    prism.rotation.y = Math.PI / 4;
    prism.position.set(0, h / 2 + 0.016, 0);
    group.add(prism);
  }
  knob(0.010, 0.010, w / 2 - 0.022, h / 2, accent, -0.018);
  knob(0.014, 0.010, w / 2 - 0.045, h / 2, leather, 0.014);
  return { width: w, height: h, topY: h / 2 + (isReflex ? 0.036 : 0) };
}

export function buildCameraMesh(
  gear: GearCustomization,
  tier: CameraTierId,
  lens: LensId
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Equipped_Camera';
  const bodyMat = mat(
    FINISH_COLORS[gear.cameraFinish],
    0.4,
    gear.cameraFinish === 'negre_classic' ? 0.2 : 0.6
  );
  const gripMat = mat(gear.gripColor, 0.9);
  const ringMat = mat(RING_COLORS[gear.lensRing], 0.35, 0.3);
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x1e3a5f,
    roughness: 0.05,
    metalness: 0.6,
  });

  if (tier === 'mobil_basic') {
    const phone = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.15, 0.014), bodyMat);
    const camBump = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.006), gripMat);
    camBump.position.set(-0.02, 0.05, -0.009);
    const lensDot = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.004, 8), glassMat);
    lensDot.rotation.x = Math.PI / 2;
    lensDot.position.set(-0.02, 0.05, -0.013);
    group.add(phone, camBump, lensDot);
    return shadowed(group);
  }

  const isReflex = tier === 'reflex_mirrorless' || tier === 'reflex_4_3' || tier === 'reflex_medium_format';
  const { topY } = buildCameraBody(group, gear, isReflex, bodyMat, gripMat, ringMat, glassMat);

  // Objectiu amb longitud real segons focal
  const lensLen = LENS_LENGTH_M[lens];
  const compact = gear.cameraStyle === 'compacta_retro';
  const barrelRadius = compact ? 0.031 : isReflex ? 0.045 : 0.037;
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(barrelRadius, barrelRadius, lensLen, 20),
    smoothMat(0x1c1917, 0.45, 0.35)
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.z = -0.04 - lensLen / 2;
  group.add(barrel);

  const accentRing = new THREE.Mesh(
    new THREE.CylinderGeometry(barrelRadius + 0.003, barrelRadius + 0.003, 0.014, 20),
    ringMat
  );
  accentRing.rotation.x = Math.PI / 2;
  accentRing.position.z = -0.04 - lensLen * 0.72;
  group.add(accentRing);

  // Anell platejat a la boca de l'objectiu (dissenys clàssics)
  if (gear.cameraStyle !== 'moderna') {
    const lip = new THREE.Mesh(new THREE.TorusGeometry(barrelRadius * 0.91, barrelRadius * 0.1, 6, 24), smoothMat(0xcfcac0, 0.3, 0.6));
    lip.position.z = -0.04 - lensLen;
    group.add(lip);
  }

  const frontGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(barrelRadius * 0.82, barrelRadius * 0.82, 0.004, 20),
    glassMat
  );
  frontGlass.rotation.x = Math.PI / 2;
  frontGlass.position.z = -0.04 - lensLen - 0.002;
  group.add(frontGlass);

  // Filtre òptic: anell fi de color segons el tipus
  if (gear.opticalFilter !== 'cap') {
    const filterTint: Record<string, number> = {
      uv_protector: 0xa5f3fc,
      polaritzador_cpl: 0x334155,
      nd_densitat_neutra: 0x0c0a09,
      difusor_cinematografic: 0xfef3c7,
    };
    const filter = new THREE.Mesh(
      new THREE.CylinderGeometry(barrelRadius + 0.002, barrelRadius + 0.002, 0.008, 12),
      new THREE.MeshStandardMaterial({
        color: filterTint[gear.opticalFilter] ?? 0x94a3b8,
        roughness: 0.1,
        metalness: 0.3,
        transparent: true,
        opacity: 0.75,
      })
    );
    filter.rotation.x = Math.PI / 2;
    filter.position.z = -0.04 - lensLen - 0.006;
    group.add(filter);
  }

  if (gear.accessory === 'para_sol') {
    const hood = new THREE.Mesh(
      new THREE.CylinderGeometry(barrelRadius + 0.016, barrelRadius + 0.002, 0.05, 8, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x0c0a09, side: THREE.DoubleSide, flatShading: true })
    );
    hood.rotation.x = Math.PI / 2;
    hood.position.z = -0.04 - lensLen - 0.025;
    group.add(hood);
  } else if (gear.accessory === 'flash_extern') {
    const flashBase = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.04), mat(0x1c1917, 0.5));
    flashBase.position.set(0, topY + 0.012, 0);
    const flashHead = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.04, 0.05), mat(0x292524, 0.5));
    flashHead.position.set(0, flashBase.position.y + 0.035, -0.005);
    const flashLens = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.03, 0.004),
      new THREE.MeshStandardMaterial({ color: 0xfffbeb, emissive: 0xfef3c7, emissiveIntensity: 0.3 })
    );
    flashLens.position.set(0, flashHead.position.y, -0.032);
    group.add(flashBase, flashHead, flashLens);
  }

  return shadowed(group);
}

export function buildPhotographerAvatar(
  c: CharacterCustomization,
  gear: GearCustomization,
  tier: CameraTierId,
  lens: LensId,
  target: THREE.Group = new THREE.Group()
): THREE.Group {
  disposeObject(target);
  target.clear();
  target.name = 'Player_Photographer_Avatar';

  const jacketMat = mat(c.jacketColor, 0.78);
  const shirtMat = mat(c.shirtColor, 0.85);
  const pantsMat = mat(c.pantsColor, 0.88);
  const skinMat = mat(c.skinTone, 0.65);
  const hairMat = mat(c.hairColor, 0.85);
  const strapMat = mat(c.strapColor, 0.8);
  const shoeMat = mat(c.shoeColor, 0.9);

  // Cames i sabates
  const legGeo = new THREE.CapsuleGeometry(0.1, 0.55, 2, 6);
  const leftLeg = new THREE.Mesh(legGeo, pantsMat);
  leftLeg.position.set(-0.12, 0.4, 0);
  const rightLeg = new THREE.Mesh(legGeo, pantsMat);
  rightLeg.position.set(0.12, 0.4, 0);
  const shoeGeo = new THREE.BoxGeometry(0.15, 0.08, 0.26);
  const leftShoe = new THREE.Mesh(shoeGeo, shoeMat);
  leftShoe.position.set(-0.12, 0.04, -0.04);
  const rightShoe = new THREE.Mesh(shoeGeo, shoeMat);
  rightShoe.position.set(0.12, 0.04, -0.04);

  // Tors: samarreta interior + peça superior (jaqueta, armilla o dessuadora)
  const torsoGeo = new THREE.CapsuleGeometry(0.23, 0.5, 2, 8);
  const torso = new THREE.Mesh(torsoGeo, c.topStyle === 'armilla' ? shirtMat : jacketMat);
  torso.position.y = 1.07;
  target.add(torso);

  if (c.topStyle === 'armilla') {
    // Armilla de fotògraf amb butxaques al davant
    const vest = new THREE.Mesh(new THREE.CapsuleGeometry(0.245, 0.42, 2, 8), jacketMat);
    vest.position.y = 1.04;
    vest.scale.set(1, 1, 0.98);
    const pocketGeo = new THREE.BoxGeometry(0.11, 0.1, 0.04);
    const pocketMat = mat(new THREE.Color(c.jacketColor).multiplyScalar(0.8), 0.85);
    const pocketL = new THREE.Mesh(pocketGeo, pocketMat);
    pocketL.position.set(-0.11, 0.92, -0.225);
    const pocketR = new THREE.Mesh(pocketGeo, pocketMat);
    pocketR.position.set(0.11, 0.92, -0.225);
    const chestPocket = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.04), pocketMat);
    chestPocket.position.set(-0.1, 1.18, -0.215);
    target.add(vest, pocketL, pocketR, chestPocket);
  } else if (c.topStyle === 'dessuadora') {
    // Butxaca canguru i cordons
    const kangaroo = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.12, 0.04),
      mat(new THREE.Color(c.jacketColor).multiplyScalar(0.85), 0.9)
    );
    kangaroo.position.set(0, 0.9, -0.225);
    target.add(kangaroo);
  } else {
    // Jaquetes i parca: cremallera central
    const zip = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.5, 0.02), mat(0x78716c, 0.4, 0.5));
    zip.position.set(0, 1.05, -0.235);
    target.add(zip);
  }

  // Braços (el posat canvia el braç dret)
  const sleeveMat = c.topStyle === 'armilla' ? shirtMat : jacketMat;
  const armGeo = new THREE.CapsuleGeometry(0.075, 0.42, 2, 6);
  const leftArm = new THREE.Mesh(armGeo, sleeveMat);
  leftArm.position.set(-0.31, 1.08, 0);
  leftArm.rotation.z = 0.08;
  const rightArm = new THREE.Mesh(armGeo, sleeveMat);
  if (c.pose === 'salutacio') {
    rightArm.position.set(0.36, 1.42, -0.06);
    rightArm.rotation.z = -2.5;
  } else if (c.pose === 'pensatiu') {
    rightArm.position.set(0.24, 1.25, -0.2);
    rightArm.rotation.x = -0.9;
  } else {
    rightArm.position.set(0.31, 1.08, 0);
    rightArm.rotation.z = -0.08;
  }

  // Coll i cap
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.08, 6), skinMat);
  neck.position.y = 1.44;
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.175, 1), skinMat);
  head.position.y = 1.62;
  head.scale.set(1, 1.06, 1);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.05, 4), skinMat);
  nose.rotation.x = -Math.PI / 2;
  nose.position.set(0, 1.6, -0.18);

  // Ulls i expressió (somriure)
  const eyeMat = mat(0x1c1917, 0.5);
  const eyeGeo = new THREE.BoxGeometry(0.025, 0.03, 0.01);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.06, 1.65, -0.165);
  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.06, 1.65, -0.165);
  target.add(leftEye, rightEye);
  if (c.pose === 'somriure') {
    const smile = new THREE.Mesh(
      new THREE.TorusGeometry(0.04, 0.008, 4, 8, Math.PI),
      mat(0x7f1d1d, 0.6)
    );
    smile.rotation.z = Math.PI;
    smile.position.set(0, 1.56, -0.165);
    target.add(smile);
  }

  // Pentinat
  if (c.hairStyle !== 'rapat' && c.hat !== 'caputxa') {
    const capHair = new THREE.Mesh(
      new THREE.SphereGeometry(0.188, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55),
      hairMat
    );
    capHair.position.y = 1.645;
    capHair.rotation.x = 0.18;
    target.add(capHair);

    if (c.hairStyle === 'llarg') {
      const backHair = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.12), hairMat);
      backHair.position.set(0, 1.5, 0.13);
      target.add(backHair);
    } else if (c.hairStyle === 'recollit') {
      const bun = new THREE.Mesh(new THREE.IcosahedronGeometry(0.08, 0), hairMat);
      bun.position.set(0, 1.7, 0.18);
      target.add(bun);
    }
  } else if (c.hairStyle === 'rapat' && c.hat !== 'caputxa') {
    const buzz = new THREE.Mesh(
      new THREE.SphereGeometry(0.179, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.45),
      hairMat
    );
    buzz.position.y = 1.635;
    buzz.rotation.x = 0.18;
    target.add(buzz);
  }

  // Barrets i caputxa
  const hatMat = mat(c.hatColor, 0.88);
  if (c.hat.startsWith('gorra') || c.hat === 'beanie') {
    const crown = new THREE.Mesh(
      new THREE.SphereGeometry(0.192, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.5),
      hatMat
    );
    crown.position.y = 1.67;
    target.add(crown);
    if (c.hat !== 'beanie') {
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.02, 0.16), hatMat);
      visor.position.set(0, 1.68, c.hat === 'gorra_girada' ? 0.2 : -0.2);
      target.add(visor);
    }
  } else if (c.hat === 'barret_sol') {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.02, 10), hatMat);
    brim.position.y = 1.72;
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.12, 10), hatMat);
    top.position.y = 1.78;
    target.add(brim, top);
  } else if (c.hat === 'boina') {
    const beret = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.19, 0.07, 10), hatMat);
    beret.position.set(0.02, 1.77, 0);
    beret.rotation.z = -0.12;
    target.add(beret);
  } else if (c.hat === 'caputxa') {
    // Caputxa de la peça superior, oberta per davant
    const hood = new THREE.Mesh(
      new THREE.SphereGeometry(0.215, 10, 6, Math.PI * 0.3, Math.PI * 1.4, 0, Math.PI * 0.72),
      new THREE.MeshStandardMaterial({
        color: c.jacketColor,
        roughness: 0.9,
        flatShading: true,
        side: THREE.DoubleSide,
      })
    );
    // Obertura cap a -Z (la cara)
    hood.rotation.y = -Math.PI / 2;
    hood.position.set(0, 1.63, 0.015);
    target.add(hood);
  }

  // Ulleres
  if (c.glasses !== 'cap') {
    const glassMat = new THREE.MeshStandardMaterial({
      color: c.glasses === 'ulleres_sol' ? 0x0c0a09 : 0xbae6fd,
      roughness: 0.15,
      metalness: 0.4,
      transparent: c.glasses !== 'ulleres_sol',
      opacity: c.glasses === 'ulleres_sol' ? 1 : 0.55,
    });
    const frameMat = mat(0x292524, 0.5);
    const leftLens = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.05, 0.012), glassMat);
    leftLens.position.set(-0.062, 1.65, -0.178);
    const rightLens = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.05, 0.012), glassMat);
    rightLens.position.set(0.062, 1.65, -0.178);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.01, 0.01), frameMat);
    bridge.position.set(0, 1.665, -0.18);
    target.add(leftLens, rightLens, bridge);
  }

  // Motxilla fotogràfica amb solapa, butxaques i tirants
  if (c.bag === 'trekking' || c.bag === 'sac') {
    const packMat = mat(c.backpackColor, 0.9);
    const packDark = mat(new THREE.Color(c.backpackColor).multiplyScalar(0.75), 0.9);
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.46, 0.2), packMat);
    pack.position.set(0, 1.1, 0.27);
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.16, 0.21), packDark);
    flap.position.set(0, 1.28, 0.275);
    const frontPocket = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 0.06), packDark);
    frontPocket.position.set(0, 0.98, 0.39);
    const sideGeo = new THREE.BoxGeometry(0.05, 0.2, 0.14);
    const sideL = new THREE.Mesh(sideGeo, packDark);
    sideL.position.set(-0.2, 1.0, 0.27);
    const sideR = new THREE.Mesh(sideGeo, packDark);
    sideR.position.set(0.2, 1.0, 0.27);
    const buckleMat = mat(0xa8a29e, 0.4, 0.5);
    const buckleL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.01), buckleMat);
    buckleL.position.set(-0.08, 1.21, 0.385);
    const buckleR = buckleL.clone();
    buckleR.position.x = 0.08;
    target.add(pack, flap, frontPocket, sideL, sideR, buckleL, buckleR);

    // Tirants que passen per sobre les espatlles
    const shoulderGeo = new THREE.BoxGeometry(0.06, 0.5, 0.03);
    for (const x of [-0.14, 0.14]) {
      const front = new THREE.Mesh(shoulderGeo, packDark);
      front.position.set(x, 1.12, -0.225);
      front.rotation.x = 0.06;
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.48), packDark);
      top.position.set(x, 1.38, 0.02);
      target.add(front, top);
    }

    if (gear.accessory === 'tripode_plegat') {
      const tripod = new THREE.Mesh(
        new THREE.CylinderGeometry(0.025, 0.025, 0.52, 6),
        mat(0x78716c, 0.35, 0.6)
      );
      tripod.position.set(0.23, 1.12, 0.3);
      target.add(tripod);
    }
  }

  // Variant femenina: volum de pit i pelvis subtil, estil low-poly i amb la mateixa roba.
  // Es construeix com a geometria pròpia perquè també funcioni mentre el GLB encara carrega.
  if (c.gender === 'femeni') {
    const chestMat = mat(c.jacketColor, 0.78);
    for (const x of [-0.105, 0.105]) {
      const chest = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), chestMat);
      chest.name = `Gender_Femeni_Pit_${x < 0 ? 'L' : 'R'}`;
      chest.position.set(x, 1.18, -0.29);
      chest.scale.set(0.95, 0.78, 0.70);
      target.add(chest);
    }
    const hips = new THREE.Mesh(new THREE.CapsuleGeometry(0.255, 0.18, 2, 8), pantsMat);
    hips.name = 'Gender_Femeni_Malucs';
    hips.position.set(0, 0.86, 0.025);
    hips.scale.set(1.08, 0.56, 0.78);
    target.add(hips);
  }

  // Corretja de la càmera al coll
  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.014, 4, 14), strapMat);
  strap.position.set(0, 1.24, -0.02);
  strap.rotation.x = Math.PI / 2.6;

  const cameraGroup = buildCameraMesh(gear, tier, lens);
  cameraGroup.position.set(0, 1.18, -0.29);

  target.add(
    leftLeg,
    rightLeg,
    leftShoe,
    rightShoe,
    leftArm,
    rightArm,
    neck,
    head,
    nose,
    strap,
    cameraGroup
  );
  // Variants visuals del mateix model base: cada gènere té una silueta pròpia,
  // però conserva roba, càmera, animacions i personalització.
  const variantScale: Record<CharacterCustomization['gender'], THREE.Vector3> = {
    masculi: new THREE.Vector3(1.06, 1.02, 1.04),
    femeni: new THREE.Vector3(0.90, 1.0, 0.98),
    neutre: new THREE.Vector3(1, 1, 1),
  };
  target.scale.copy(variantScale[c.gender] ?? variantScale.neutre);
  target.userData.modelVariant = `photographer_${c.gender}`;
  return shadowed(target);
}
