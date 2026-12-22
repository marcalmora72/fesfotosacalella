import * as THREE from 'three';
import { buildCameraMesh } from './CameraModels';
import type {
  CameraTierId,
  CharacterCustomization,
  GearCustomization,
  LensId,
} from './types';

/**
 * Constructor compartit del fotògraf/a low-poly de reserva (la càmera és a CameraModels.ts).
 * El fan servir tant el PlayerController (avatar al món) com el
 * Full del personatge (previsualització 3D), perquè tots dos mostrin
 * exactament el mateix model.
 *
 * Convenció: l'avatar mira cap a -Z i té els peus a y = 0.
 */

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
