import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CalellaLoader } from '../CalellaLoader';

export type Point = readonly [x: number, z: number];

/** Terra, aigua i paviments: reben ombra, però no en fan. */
const NO_SHADOW = new Set(['aigua', 'asfalt', 'vorera', 'llosa', 'terra', 'pintura', 'balast', 'fosc']);

export const paint = (color: number, roughness = 0.9, metalness = 0): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true });

/** Eines comunes de la carretera i dels camins de la costa: peces soltes que al final es fusionen, una malla per material. */
export abstract class CoastBuilder {
  readonly group = new THREE.Group();
  private readonly parts = new Map<string, THREE.BufferGeometry[]>();
  protected abstract readonly materials: Record<string, THREE.Material>;

  constructor(protected readonly loader: CalellaLoader) {}

  protected push(material: string, geometry: THREE.BufferGeometry): void {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    if (!(this.materials[material] as THREE.MeshStandardMaterial).map) flat.deleteAttribute('uv');
    const list = this.parts.get(material);
    if (list) list.push(flat);
    else this.parts.set(material, [flat]);
  }

  protected soup(material: string, position: number[]): void {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.computeVertexNormals();
    this.push(material, geometry);
  }

  /** Bloc allargat entre dos punts de la planta, amb la base i el cap a cotes pròpies a cada extrem. */
  protected beam(material: string, a: Point, b: Point, width: number, bottom: readonly [number, number], top: readonly [number, number], baseWidth = width): void {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 0.01) return;
    const nx = -(b[1] - a[1]) / length / 2;
    const nz = (b[0] - a[0]) / length / 2;
    const corner = (p: Point, side: number, w: number, y: number): number[] => [p[0] + nx * w * side, y, p[1] + nz * w * side];
    const [a0, a1, b0, b1] = [corner(a, -1, baseWidth, bottom[0]), corner(a, 1, baseWidth, bottom[0]), corner(b, -1, baseWidth, bottom[1]), corner(b, 1, baseWidth, bottom[1])];
    const [c0, c1, d0, d1] = [corner(a, -1, width, top[0]), corner(a, 1, width, top[0]), corner(b, -1, width, top[1]), corner(b, 1, width, top[1])];
    this.soup(material, [
      c0, c1, d1, c0, d1, d0, a1, b1, d1, a1, d1, c1, b0, a0, c0, b0, c0, d0, a0, a1, c1, a0, c1, c0, b1, b0, d0, b1, d0, d1,
      a0, b0, b1, a0, b1, a1,
    ].flat());
  }

  protected solidEdge(a: Point, b: Point, half = 0.3): void {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = (-(b[1] - a[1]) / length) * half;
    const nz = ((b[0] - a[0]) / length) * half;
    this.loader.addSolidFootprint([[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]]);
  }

  protected mergeParts(): void {
    for (const [name, list] of this.parts) {
      const geometry = mergeGeometries(list, false);
      if (!geometry) throw new Error(`No s'han pogut fusionar les peces de «${name}»`);
      geometry.computeBoundingSphere();
      const mesh = new THREE.Mesh(geometry, this.materials[name]);
      mesh.name = `${this.group.name}_${name}`;
      mesh.castShadow = !NO_SHADOW.has(name);
      mesh.receiveShadow = name !== 'aigua' && name !== 'fosc';
      this.group.add(mesh);
      for (const part of list) part.dispose();
    }
    this.parts.clear();
  }
}
