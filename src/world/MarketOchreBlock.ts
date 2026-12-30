import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';
import { corner, distance, Faces, lerp, outward, shift } from './FacadeFaces';
import { toWorld, type Point } from './MarketCarParkPlan';

/**
 * Façana ocre del bloc de darrere del cos baix rosa (aparcament del mercat): tres columnes de balcons de
 * cantells escairats, amb el tambor al capdamunt, i finestres a mig aire entre l'una i l'altra.
 *
 * Planta: Catastro INSPIRE, part 5184. Alçades i posició de balcons i finestres, amidades sobre dues vistes
 * de carrer de 2023 (±0,4 m). PROVISIONAL: les plantes de sota, que el cos rosa tapa, i la resta del bloc,
 * que continua sent el genèric del joc.
 */

/** Aresta de la façana, de llevant a ponent, [est, nord]. */
const FRONT = [[247.2, 278.9], [231.5, 270.3]];
const TOP = 20.5;
const FLOORS = [6.8, 9.65, 12.5, 15.35];
/** Sota del tambor que corona cada columna de balcons. */
const CROWN = 18.3;
/** Metres des de l'extrem de llevant. */
const BAYS: { from: number; to: number; rail: number[] }[] = [
  { from: 0.15, to: 3.2, rail: [0x46698a, 0x2d3833, 0x46698a, 0x46698a] },
  { from: 8.7, to: 11.9, rail: [0x3a4248, 0x3a4248, 0x46698a, 0x8a969c] },
  { from: 14.9, to: 17.75, rail: [0x3a4248, 0x3a4248, 0x46698a, 0x3a4248] },
];
/** `shut`: tros de persiana abaixada a cada planta, de baix a dalt. */
const WINDOWS = [
  { from: 4.75, width: 1.15, shut: [0.3, 0.6, 0, 0] },
  { from: 6.95, width: 1.15, shut: [1, 0, 1, 1] },
  { from: 12.5, width: 1.75, shut: [0.3, 0.35, 0.15, 0.3] },
];
const RECESS = 1.3;
const BULGE = 0.7;
const COLOR = {
  wall: 0xe4cda2, shade: 0xd3b88a, slab: 0xdcc295, sill: 0xc4a878, frame: 0xe6e4dd, glass: 0x4a5a66, blind: 0xe3dccb, curtain: 0x2f7a5a,
};

export class MarketOchreBlock {
  readonly group = new THREE.Group();

  constructor(scene: THREE.Scene, loader: CalellaLoader) {
    this.group.name = 'Calella_Bloc_Ocre_Mercat';
    const [left, right] = FRONT.map(toWorld);
    const out = outward(left, right);
    // Només es treu la paret de l'aparcament del bloc genèric, que és a sobre d'aquesta línia
    loader.removeFalseBuilding([shift(left, out, 0.35), shift(right, out, 0.35), shift(right, out, -0.35), shift(left, out, -0.35)]);
    loader.addSolidFootprint([left, right, shift(right, out, -1.5), shift(left, out, -1.5)]);
    const ground = loader.getGroundHeight(...toWorld([239, 277]));
    const length = distance(left, right);
    const at = (m: number, off = 0): Point => shift(lerp(left, right, m / length), out, off);
    const solid = new Faces();
    const thin = new Faces();
    /** Plafó pla enganxat a una paret paral·lela a la façana. */
    const panel = (from: number, to: number, low: number, high: number, off: number, tint: number) =>
      solid.wall(at(from, off), at(to, off), ground + low, ground + high, tint);

    // Paret: trams sencers entre columnes, i a les columnes només per sota de l'últim balcó
    let cursor = 0;
    for (const { from, to } of BAYS) {
      panel(cursor, from, -1.5, TOP, 0, COLOR.wall);
      panel(from, to, -1.5, FLOORS[0], 0, COLOR.wall);
      cursor = to;
    }
    panel(cursor, length, -1.5, TOP, 0, COLOR.wall);
    solid.box(at(0), at(length), 0.2, ground + TOP - 0.06, ground + TOP + 0.06, COLOR.slab);
    solid.wall(at(length, -0.2), at(0, -0.2), ground + 18.5, ground + TOP, COLOR.shade);

    for (const { from, to, rail } of BAYS) this.addBay(solid, thin, at, ground, from, to, rail);

    for (const { from, width, shut } of WINDOWS) {
      FLOORS.forEach((floor, i) => {
        const [low, high] = [floor + 1.2, floor + 2.7];
        panel(from - 0.08, from + width + 0.08, low - 0.1, low, 0.05, COLOR.sill);
        panel(from, from + width, low, high, 0.015, COLOR.frame);
        for (const k of [0, 1]) {
          const start = from + 0.06 + (k * (width - 0.06)) / 2;
          panel(start, start + (width - 0.06) / 2 - 0.06, low + 0.07, high - 0.07, 0.025, COLOR.glass);
        }
        if (shut[i]) panel(from + 0.02, from + width - 0.02, high - (high - low) * shut[i], high, 0.035, COLOR.blind);
      });
    }

    this.group.add(solid.mesh('Calella_Bloc_Ocre_Mercat_Obra', new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93 })));
    const railing = thin.mesh('Calella_Bloc_Ocre_Mercat_Baranes', new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }));
    railing.castShadow = false;
    this.group.add(railing);
    scene.add(this.group);
  }

  /** Columna de balcons: nínxol de dalt a baix, una llosa per planta i el tambor que la corona. */
  private addBay(
    solid: Faces, thin: Faces, at: (m: number, off?: number) => Point, ground: number, from: number, to: number, rail: number[]
  ): void {
    const [low, high] = [ground + FLOORS[0], ground + CROWN];
    solid.wall(at(from, -RECESS), at(to, -RECESS), low, high, COLOR.shade);
    solid.wall(at(from), at(from, -RECESS), low, high, COLOR.shade);
    solid.wall(at(to, -RECESS), at(to), low, high, COLOR.shade);
    /** Contorn que surt de la façana, amb els cantells escairats. */
    const edge = (grow: number): Point[] => [
      at(from - grow, 0), at(from - grow, 0.25 + grow), at(from + 0.45, BULGE + grow), at(to - 0.45, BULGE + grow), at(to + grow, 0.25 + grow), at(to + grow, 0),
    ];
    const drum = (contour: Point[], bottom: number, top: number, tint: number) => {
      for (let i = 0; i + 1 < contour.length; i += 1) solid.wall(contour[i], contour[i + 1], bottom, top, tint);
      const ring = [...contour, at(to, -RECESS), at(from, -RECESS)];
      const flat = ring.map(([x, z]) => new THREE.Vector2(x, z));
      for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(flat, [])) {
        // Un triangle és un quadrilàter amb l'última cantonada repetida; `p, q, r` mira amunt
        const isUp = (ring[b][1] - ring[a][1]) * (ring[c][0] - ring[a][0]) > (ring[b][0] - ring[a][0]) * (ring[c][1] - ring[a][1]);
        const [p, q, r] = isUp ? [ring[a], ring[b], ring[c]] : [ring[c], ring[b], ring[a]];
        solid.quad([corner(p, top), corner(q, top), corner(r, top), corner(r, top)], undefined, tint);
        solid.quad([corner(r, bottom), corner(q, bottom), corner(p, bottom), corner(p, bottom)], undefined, tint);
      }
    };
    FLOORS.forEach((floor, i) => {
      const y = ground + floor;
      drum(edge(0), y - 0.28, y, COLOR.slab);
      // Porta de dues fulles al fons
      const [a, b] = [from + 0.55, Math.min(from + 2.35, to - 0.4)];
      solid.wall(at(a, 0.02 - RECESS), at(b, 0.02 - RECESS), y, y + 2.15, COLOR.frame);
      for (const k of [0, 1]) {
        const start = a + 0.07 + (k * (b - a - 0.07)) / 2;
        solid.wall(at(start, 0.03 - RECESS), at(start + (b - a - 0.07) / 2 - 0.07, 0.03 - RECESS), y + 0.05, y + 2.05, COLOR.glass);
      }
      // Cortina verda plegada en un costat, com a la realitat en gairebé totes les plantes
      if (from < 12) thin.wall(at(to - 0.32, 0.05), at(to - 0.04, 0.05), y, y + 2.3, COLOR.curtain);
      const line = edge(-0.05);
      for (let k = 0; k + 1 < line.length; k += 1) {
        const [p, q] = [line[k], line[k + 1]];
        for (const h of [0.1, 1]) thin.wall(p, q, y + h, y + h + 0.05, rail[i]);
        const bars = Math.max(1, Math.round(distance(p, q) / 0.14));
        for (let n = 0; n < bars; n += 1) thin.wall(lerp(p, q, n / bars), lerp(p, q, (n + 0.16) / bars), y + 0.1, y + 1, rail[i]);
      }
    });
    drum(edge(0), high, ground + TOP + 0.1, COLOR.wall);
  }
}
