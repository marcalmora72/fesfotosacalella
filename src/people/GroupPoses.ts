/** Gestos de la gent de les festes i les trobades. Mateix format que les poses del selfie. */
import type { BodyPose } from '../selfie/SelfieMode';

export const SARDANA: BodyPose = {
  id: 'sardana',
  propped: true,
  mouth: 'rialla',
  gestureArm: 'fora',
  headTiltDeg: 0,
  arm: (t) => ({
    hand: [0.5, 1.5 + 0.03 * Math.sin(t * 5), 0.16],
    elbow: [0.5, 1.1, 0.02],
    fingers: [0.3, 1, 0],
    palm: [0, 0, 1],
  }),
};

/** Estirar la xarxa: les dues mans endavant, que s'acosten al cos. */
export const HAULING: BodyPose = {
  id: 'estirar',
  propped: false,
  mouth: 'somriure',
  gestureArm: 'fora',
  headTiltDeg: 0,
  arm: (t) => ({ hand: [0.08, 1.02, 0.38 + 0.12 * Math.sin(t * 2)], elbow: [0.5, 1.0, -0.15], fingers: [-0.2, 0, 1], palm: [-1, 0, 0] }),
  otherArm: (t) => ({ hand: [0.08, 0.98, 0.3 - 0.12 * Math.sin(t * 2)], elbow: [0.5, 1.0, -0.2], fingers: [-0.2, 0, 1], palm: [-1, 0, 0] }),
};

/** Voleibol: els braços a punt, amunt i davant de la cara. */
export const VOLLEY: BodyPose = {
  id: 'volei',
  propped: true,
  mouth: 'somriure',
  gestureArm: 'fora',
  headTiltDeg: 0,
  arm: (t) => ({ hand: [0.24, 1.72 + 0.1 * Math.sin(t * 2), 0.3], elbow: [0.55, 1.35, 0.15], fingers: [-0.1, 1, 0.1], palm: [-0.3, 0, 1] }),
};

/** Ballar a la rua: un braç amunt i l'altre avall, alternant. */
export const DANCING: BodyPose = {
  id: 'ballar',
  propped: false,
  mouth: 'rialla',
  gestureArm: 'fora',
  headTiltDeg: 4,
  arm: (t) => ({ hand: [0.42, 1.5 + 0.3 * Math.sin(t * 5), 0.12], elbow: [0.55, 1.15, 0], fingers: [0.4, 1, 0.1], palm: [0, 0, 1] }),
  otherArm: (t) => ({ hand: [0.42, 1.5 - 0.3 * Math.sin(t * 5), 0.12], elbow: [0.55, 1.15, 0], fingers: [0.4, 1, 0.1], palm: [0, 0, 1] }),
};
