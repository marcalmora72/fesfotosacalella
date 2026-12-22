import * as THREE from 'three';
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
  const bodyWidth = isReflex ? 0.18 : 0.14;
  const bodyHeight = isReflex ? 0.12 : 0.09;

  const body = new THREE.Mesh(new THREE.BoxGeometry(bodyWidth, bodyHeight, 0.08), bodyMat);
  group.add(body);

  // Grip a la dreta del fotògraf (x negativa des del punt de vista de la càmera)
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.045, bodyHeight * 1.02, 0.095), gripMat);
  grip.position.x = -bodyWidth / 2 + 0.022;
  group.add(grip);

  // Visor / pentaprisma
  if (isReflex) {
    const prism = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.045, 0.045, 4), bodyMat);
    prism.rotation.y = Math.PI / 4;
    prism.position.set(0, bodyHeight / 2 + 0.02, 0);
    group.add(prism);
  }

  // Botó d'obturació
  const shutter = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.012, 8), ringMat);
  shutter.position.set(-bodyWidth / 2 + 0.025, bodyHeight / 2 + 0.006, -0.01);
  group.add(shutter);

  // Objectiu amb longitud real segons focal
  const lensLen = LENS_LENGTH_M[lens];
  const barrelRadius = isReflex ? 0.045 : 0.036;
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(barrelRadius, barrelRadius, lensLen, 10),
    mat(0x1c1917, 0.45, 0.35)
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.z = -0.04 - lensLen / 2;
  group.add(barrel);

  const accentRing = new THREE.Mesh(
    new THREE.CylinderGeometry(barrelRadius + 0.003, barrelRadius + 0.003, 0.014, 10),
    ringMat
  );
  accentRing.rotation.x = Math.PI / 2;
  accentRing.position.z = -0.04 - lensLen * 0.72;
  group.add(accentRing);

  const frontGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(barrelRadius * 0.82, barrelRadius * 0.82, 0.004, 12),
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
    flashBase.position.set(0, bodyHeight / 2 + (isReflex ? 0.055 : 0.02), 0);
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
  const shoeMat = mat(0x292524, 0.9);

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
    // Jaqueta: cremallera central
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
  if (c.hat === 'gorra') {
    const crown = new THREE.Mesh(
      new THREE.SphereGeometry(0.192, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.5),
      jacketMat
    );
    crown.position.y = 1.67;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.02, 0.16), jacketMat);
    visor.position.set(0, 1.68, -0.2);
    target.add(crown, visor);
  } else if (c.hat === 'barret_sol') {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.02, 10), strapMat);
    brim.position.y = 1.72;
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.12, 10), strapMat);
    top.position.y = 1.78;
    target.add(brim, top);
  } else if (c.hat === 'boina') {
    const beret = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.19, 0.07, 10), mat(0x44403c, 0.9));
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
  if (c.hasBackpack) {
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
      const chest = new THREE.Mesh(new THREE.SphereGeometry(0.112, 8, 6), chestMat);
      chest.name = `Gender_Femeni_Pit_${x < 0 ? 'L' : 'R'}`;
      chest.position.set(x, 1.145, -0.218);
      chest.scale.set(0.86, 0.70, 0.48);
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
    femeni: new THREE.Vector3(0.94, 1.0, 0.96),
    neutre: new THREE.Vector3(1, 1, 1),
  };
  target.scale.copy(variantScale[c.gender] ?? variantScale.neutre);
  target.userData.modelVariant = `photographer_${c.gender}`;
  return shadowed(target);
}
