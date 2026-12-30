import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CalellaLoader } from '../CalellaLoader';

/**
 * Escales del lateral de l'Escola La Minerva: pugen del passadís que hi ha entre l'escola i el pavelló al Parc Dalmau.
 *
 * Existeixen segons l'usuari (26-12-2026). El lloc surt del desnivell del LiDAR de l'ICGC (de 9,9 a 15,0 m en 14 m) i del
 * pas que l'ortofoto marca entre les cantonades dels dos edificis. PROVISIONAL: amplada, nombre de graons, replà i barana,
 * que no surten a cap foto. Les cotes s'ajusten al relleu que hi hagi al joc.
 */

const FOOT = new THREE.Vector2(-14, -249.5);
const TOP = new THREE.Vector2(-20, -262);
const HALF_WIDTH_M = 1;
const RISER_M = 0.17;
/** Replà al mig, en metres. */
const LANDING_M = 1.4;
const WALL_M = 0.22;
const RAIL_M = 0.92;

export class SchoolStairs {
  readonly group = new THREE.Group();
  private readonly along = TOP.clone().sub(FOOT);
  private readonly lengthM = this.along.length();
  private readonly footM: number;
  private readonly topM: number;

  constructor(scene: THREE.Scene, private readonly loader: CalellaLoader) {
    this.group.name = 'Calella_Escales_Minerva';
    this.along.normalize();
    this.footM = loader.getGroundHeight(...this.at(-0.4, 0));
    this.topM = loader.getGroundHeight(...this.at(this.lengthM + 0.4, 0)) + 0.03;
    this.build();
    scene.add(this.group);
  }

  /** Punt (x, z) a `d` metres del peu i `side` metres de l'eix. */
  private at(d: number, side: number): [number, number] {
    return [FOOT.x + this.along.x * d - this.along.y * side, FOOT.y + this.along.y * d + this.along.x * side];
  }

  /** Bloc entre dos punts de l'escala, amb la base i el cap a la cota de cada extrem. */
  private block(d0: number, d1: number, side: number, width: number, bottom: [number, number], top: [number, number]): THREE.BufferGeometry {
    const geometry = new THREE.BoxGeometry(width, 1, d1 - d0).toNonIndexed();
    geometry.deleteAttribute('uv');
    const position = geometry.getAttribute('position');
    for (let k = 0; k < position.count; k += 1) {
      const end = position.getZ(k) > 0 ? 1 : 0;
      const [x, z] = this.at(end ? d1 : d0, side + position.getX(k));
      position.setXYZ(k, x, (position.getY(k) > 0 ? top : bottom)[end], z);
    }
    geometry.computeVertexNormals();
    return geometry;
  }

  private build(): void {
    const rise = Math.max(0.2, this.topM - this.footM);
    const perFlight = Math.max(1, Math.round(rise / RISER_M / 2));
    const riser = rise / perFlight / 2;
    const flight = (this.lengthM - LANDING_M) / 2;
    const middle = this.footM + rise / 2;
    const flights = [
      { from: 0, y: this.footM },
      { from: flight + LANDING_M, y: middle },
    ];

    const steps: THREE.BufferGeometry[] = [this.block(flight, flight + LANDING_M, 0, HALF_WIDTH_M * 2, [middle - 1, middle - 1], [middle, middle])];
    const tread = flight / perFlight;
    for (const { from, y } of flights) {
      for (let k = 0; k < perFlight; k += 1) {
        const height = y + riser * (k + 1);
        steps.push(this.block(from + k * tread, from + (k + 1) * tread, 0, HALF_WIDTH_M * 2, [height - 1, height - 1], [height, height]));
      }
    }

    const walls: THREE.BufferGeometry[] = [];
    const rails: THREE.BufferGeometry[] = [];
    const spans = [
      [0, flight, this.footM, middle],
      [flight, flight + LANDING_M, middle, middle],
      [flight + LANDING_M, this.lengthM, middle, this.topM],
    ];
    for (const side of [-1, 1]) {
      const s = side * (HALF_WIDTH_M + WALL_M / 2);
      for (const [d0, d1, y0, y1] of spans) {
        walls.push(this.block(d0, d1, s, WALL_M, [y0 - 2, y1 - 2], [y0 + riser + 0.12, y1 + riser + 0.12]));
        rails.push(this.block(d0, d1, s, 0.05, [y0 + riser + RAIL_M - 0.05, y1 + riser + RAIL_M - 0.05], [y0 + riser + RAIL_M, y1 + riser + RAIL_M]));
        for (const d of [d0 + 0.05, (d0 + d1) / 2]) {
          const y = y0 + ((y1 - y0) * (d - d0)) / (d1 - d0);
          rails.push(this.block(d - 0.025, d + 0.025, s, 0.05, [y, y], [y + riser + RAIL_M, y + riser + RAIL_M]));
        }
      }
      const inner = side * HALF_WIDTH_M;
      const outer = side * (HALF_WIDTH_M + WALL_M);
      this.loader.addSolidFootprint([this.at(0, inner), this.at(this.lengthM, inner), this.at(this.lengthM, outer), this.at(0, outer)]);
    }

    this.add('graons', steps, new THREE.MeshStandardMaterial({ color: 0xb3aea3, roughness: 0.95, flatShading: true }));
    this.add('murs', walls, new THREE.MeshStandardMaterial({ color: 0xa3907a, roughness: 1, flatShading: true }));
    this.add('barana', rails, new THREE.MeshStandardMaterial({ color: 0x24543e, roughness: 0.6, metalness: 0.2 }));

    const w = HALF_WIDTH_M;
    this.loader.addWalkSurface([this.at(0, -w), this.at(this.lengthM, -w), this.at(this.lengthM, w), this.at(0, w)], (x, z) => {
      const d = (x - FOOT.x) * this.along.x + (z - FOOT.y) * this.along.y;
      if (d < flight) return this.footM + (rise / 2) * Math.max(0, d / flight);
      if (d < flight + LANDING_M) return middle;
      return Math.min(this.topM, middle + (rise / 2) * ((d - flight - LANDING_M) / flight));
    });
  }

  private add(name: string, parts: THREE.BufferGeometry[], material: THREE.Material): void {
    const geometry = mergeGeometries(parts);
    parts.forEach((part) => part.dispose());
    if (!geometry) return;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `Calella_Escales_Minerva_${name}`;
    mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh);
  }
}
