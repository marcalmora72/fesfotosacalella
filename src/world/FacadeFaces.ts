import * as THREE from 'three';
import type { Point } from './MarketCarParkPlan';

/** Peces per aixecar façanes a partir d'una planta: parets, prismes i malles d'un sol material. */

/** Punt de la planta a una alçada. */
export const corner = ([x, z]: Point, y: number): number[] => [x, y, z];
export const lerp = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const distance = (a: Point, b: Point): number => Math.hypot(b[0] - a[0], b[1] - a[1]);
/** Cap enfora d'una paret que va d'esquerra (`a`) a dreta (`b`) vista des de fora. */
export const outward = (a: Point, b: Point): Point => {
  const length = distance(a, b);
  return [-(b[1] - a[1]) / length, (b[0] - a[0]) / length];
};
export const shift = (p: Point, n: Point, m: number): Point => [p[0] + n[0] * m, p[1] + n[1] * m];

/** Cares d'un mateix material; `uv` i `color` només si el material els fa servir. */
export class Faces {
  readonly position: number[] = [];
  readonly uv: number[] = [];
  readonly color: number[] = [];

  /** Cantonades en ordre antihorari vistes des de fora. */
  quad(corners: number[][], uv: number[][] = [[0, 0], [1, 0], [1, 1], [0, 1]], tint = 0xffffff): void {
    const color = new THREE.Color(tint).toArray();
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.position.push(...corners[i]);
      this.uv.push(...uv[i]);
      this.color.push(...color);
    }
  }

  wall(a: Point, b: Point, low: number, high: number, tint?: number): void {
    this.quad([corner(a, low), corner(b, low), corner(b, high), corner(a, high)], undefined, tint);
  }

  /** Prisma vertical: `front` és l'aresta d'esquerra a dreta vista des de fora; `depth`, cap endins. */
  box(a: Point, b: Point, depth: number, low: number, high: number, tint: number): void {
    const n = outward(a, b);
    const [c, d] = [shift(b, n, -depth), shift(a, n, -depth)];
    for (const [p, q] of [[a, b], [b, c], [c, d], [d, a]]) this.wall(p, q, low, high, tint);
    this.quad([corner(a, high), corner(b, high), corner(c, high), corner(d, high)], undefined, tint);
    this.quad([corner(d, low), corner(c, low), corner(b, low), corner(a, low)], undefined, tint);
  }

  mesh(name: string, material: THREE.MeshStandardMaterial): THREE.Mesh {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    if (material.map) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (material.vertexColors) geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    geometry.computeVertexNormals();
    material.name = name;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}

/** Planxa ondulada: 1 × 3 m, amb la junta horitzontal. */
export function claddingTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#b4b0a7';
    ctx.fillRect(0, 0, 64, 192);
    for (let x = 0; x < 64; x += 16) {
      ctx.fillStyle = '#a29e95';
      ctx.fillRect(x, 0, 5, 192);
      ctx.fillStyle = '#c0bcb3';
      ctx.fillRect(x + 9, 0, 4, 192);
    }
    ctx.fillStyle = '#8b877f';
    ctx.fillRect(0, 0, 64, 3);
  }
  const texture = asTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

export function asTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Polígon engrandit `margin` metres (negatiu, encongit) amb les cantonades a biaix; serveix en tots dos sentits de gir. */
export function offsetRing(polygon: Point[], margin: number): Point[] {
  const count = polygon.length;
  let area = 0;
  for (let i = 0; i < count; i += 1) {
    const [p, q] = [polygon[i], polygon[(i + 1) % count]];
    area += p[0] * q[1] - q[0] * p[1];
  }
  const side = Math.sign(area);
  const normal = (p: Point, q: Point): Point => {
    const length = distance(p, q);
    return [((q[1] - p[1]) / length) * side, (-(q[0] - p[0]) / length) * side];
  };
  return polygon.map((p, i) => {
    const [n1, n2] = [normal(polygon[(i + count - 1) % count], p), normal(p, polygon[(i + 1) % count])];
    const k = margin / (1 + n1[0] * n2[0] + n1[1] * n2[1]);
    return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k];
  });
}
