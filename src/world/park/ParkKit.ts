import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { stoneTexture } from '../ParkWall';

/** Materials amb textura. La resta de peces van pintades per vèrtex i comparteixen un sol material. */
export type Texture = 'pedra' | 'maó' | 'gelosia' | 'reixa' | 'estaca' | 'aigua' | 'bombeta';
export type Finish = Texture | number;

function repeat(canvas: HTMLCanvasElement, sizeM: number): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.setScalar(1 / sizeM);
  texture.anisotropy = 4;
  return texture;
}

function paint(size: number, draw: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx);
  return canvas;
}

/** Totxo a trencajunt: 8 filades per metre. */
function brickTexture(): THREE.CanvasTexture {
  const tones = ['#b5674a', '#a85c41', '#bf7455', '#ad6348'];
  return repeat(
    paint(256, (ctx) => {
      ctx.fillStyle = '#c9b49a';
      ctx.fillRect(0, 0, 256, 256);
      for (let r = 0; r < 8; r += 1) {
        for (let c = -1; c <= 4; c += 1) {
          ctx.fillStyle = tones[(r * 7 + ((c + 4) % 4) * 3) % 4];
          ctx.fillRect((c + (r % 2) / 2) * 64 + 2, r * 32 + 2, 60, 28);
        }
      }
    }),
    1
  );
}

/** Quadre de gelosia de la balustrada: vuit raigs i un cercle al mig, amb buits de debò. Un quadre = 0,72 m. */
function latticeTexture(): THREE.CanvasTexture {
  return repeat(
    paint(128, (ctx) => {
      ctx.fillStyle = '#d9cbb0';
      ctx.fillRect(0, 0, 128, 128);
      ctx.clearRect(20, 18, 88, 92);
      ctx.strokeStyle = '#d2c3a6';
      ctx.lineWidth = 11;
      for (let i = 0; i < 4; i += 1) {
        const a = (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(64 - Math.cos(a) * 70, 64 - Math.sin(a) * 70);
        ctx.lineTo(64 + Math.cos(a) * 70, 64 + Math.sin(a) * 70);
        ctx.stroke();
      }
      ctx.fillStyle = '#d2c3a6';
      ctx.beginPath();
      ctx.arc(64, 64, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d9cbb0';
      ctx.fillRect(0, 0, 20, 128);
      ctx.fillRect(108, 0, 20, 128);
      ctx.fillRect(0, 0, 128, 18);
      ctx.fillRect(0, 110, 128, 18);
    }),
    0.72
  );
}

/** Rajola calada vermella dels murs blancs. */
function redLatticeTexture(): THREE.CanvasTexture {
  return repeat(
    paint(64, (ctx) => {
      ctx.fillStyle = '#b4553c';
      ctx.fillRect(0, 0, 64, 64);
      for (const [x, y] of [[0, 0], [64, 0], [0, 64], [64, 64], [32, 32]]) {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.beginPath();
        ctx.arc(x, y, 17, 0, Math.PI * 2);
        ctx.fill();
      }
    }),
    0.3
  );
}

/** Tanca d'estaques de fusta: una estaca cada 12,5 cm i 1 m d'alt. */
function picketTexture(): THREE.CanvasTexture {
  return repeat(
    paint(128, (ctx) => {
      for (let i = 0; i < 8; i += 1) {
        ctx.fillStyle = ['#b98e5c', '#ad8250', '#c29a68'][i % 3];
        ctx.beginPath();
        ctx.moveTo(i * 16 + 3, 128);
        ctx.lineTo(i * 16 + 3, 14);
        ctx.lineTo(i * 16 + 8, 2);
        ctx.lineTo(i * 16 + 13, 14);
        ctx.lineTo(i * 16 + 13, 128);
        ctx.fill();
      }
      ctx.fillStyle = '#93693c';
      ctx.fillRect(0, 34, 128, 9);
      ctx.fillRect(0, 92, 128, 9);
    }),
    1
  );
}

function makeMaterials(): Record<Texture | 'pintat', THREE.MeshStandardMaterial> {
  const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.92, ...p });
  const cut = { alphaTest: 0.5, side: THREE.DoubleSide };
  return {
    pintat: std({ vertexColors: true }),
    pedra: std({ map: stoneTexture(2.2) }),
    maó: std({ map: brickTexture() }),
    gelosia: std({ map: latticeTexture(), ...cut }),
    reixa: std({ map: redLatticeTexture(), ...cut }),
    estaca: std({ map: picketTexture(), ...cut }),
    aigua: std({ color: 0x4f8f9c, roughness: 0.18, metalness: 0.1 }),
    bombeta: std({ color: 0xf6f0de, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.4 }),
  };
}

/**
 * Munta peces petites i les ajunta en una sola malla per material. Les mides són en metres i les caixes,
 * els cilindres i les cares s'apoien a `y`.
 */
export class ParkKit {
  private readonly parts = new Map<Texture | 'pintat', THREE.BufferGeometry[]>();
  private readonly materials = makeMaterials();
  private frame = new THREE.Matrix4();
  private readonly colour = new THREE.Color();

  /** Peces següents relatives a (x, y, z), amb +z cap on mira la peça. */
  place(x: number, y: number, z: number, yaw = 0): this {
    this.frame.makeRotationY(yaw).setPosition(x, y, z);
    return this;
  }

  add(finish: Finish, geometry: THREE.BufferGeometry): void {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.applyMatrix4(this.frame);
    const key = typeof finish === 'number' ? 'pintat' : finish;
    if (typeof finish === 'number') {
      this.colour.setHex(finish);
      const n = g.getAttribute('position').count;
      const data = new Float32Array(n * 3);
      for (let i = 0; i < n; i += 1) this.colour.toArray(data, i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(data, 3));
      g.deleteAttribute('uv');
    }
    const list = this.parts.get(key);
    if (list) list.push(g);
    else this.parts.set(key, [g]);
  }

  box(finish: Finish, w: number, h: number, d: number, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0): void {
    const g = new THREE.BoxGeometry(w, h, d);
    if (typeof finish !== 'number') {
      const { uv, normal } = g.attributes;
      for (let i = 0; i < uv.count; i += 1) {
        const across = Math.abs(normal.getX(i)) > 0.5 ? d : w;
        const up = Math.abs(normal.getY(i)) > 0.5 ? d : h;
        uv.setXY(i, uv.getX(i) * across, uv.getY(i) * up);
      }
    }
    this.add(finish, g.translate(0, h / 2, 0).rotateX(rx).rotateZ(rz).rotateY(ry).translate(x, y, z));
  }

  cyl(finish: Finish, top: number, bottom: number, h: number, x = 0, y = 0, z = 0, sides = 8, rx = 0, rz = 0): void {
    this.add(finish, new THREE.CylinderGeometry(top, bottom, h, sides).translate(0, h / 2, 0).rotateX(rx).rotateZ(rz).translate(x, y, z));
  }

  ball(finish: Finish, r: number, x: number, y: number, z: number, squash = 1, detail = 1): void {
    this.add(finish, new THREE.IcosahedronGeometry(r, detail).scale(1, squash, 1).translate(x, y, z));
  }

  /** Barra entre dos punts. */
  bar(finish: Finish, r: number, a: THREE.Vector3Tuple, b: THREE.Vector3Tuple, sides = 5): void {
    const from = new THREE.Vector3(...a);
    const dir = new THREE.Vector3(...b).sub(from);
    const g = new THREE.CylinderGeometry(r, r, dir.length(), sides).translate(0, dir.length() / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
    this.add(finish, g.translate(from.x, from.y, from.z));
  }

  /** Placa retallada (x, y) amb gruix `d`, dreta i centrada a z. */
  plate(finish: Finish, outline: [number, number][], d: number, z = 0, holes: [number, number][][] = []): void {
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    for (const h of holes) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
    this.add(finish, new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false }).translate(0, 0, z - d / 2));
  }

  /** Quadrilàters solts; `t` són les coordenades de textura en metres. */
  quads(finish: Finish, corners: THREE.Vector3Tuple[][], t: [number, number][][]): void {
    const position: number[] = [];
    const uv: number[] = [];
    corners.forEach((c, q) => {
      for (const i of [0, 1, 2, 0, 2, 3]) {
        position.push(...c[i]);
        uv.push(...t[q][i]);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    this.add(finish, g);
  }

  /** Una malla per material. Buida el que hi havia acumulat. */
  flush(group: THREE.Group, name: string): void {
    for (const [key, list] of this.parts) {
      const geometry = mergeGeometries(list, false);
      if (!geometry) throw new Error(`No s'ha pogut ajuntar la geometria del parc (${key})`);
      list.forEach((g) => g.dispose());
      const material = this.materials[key];
      material.name = `Parc_Dalmau_${key}`;
      const mesh = new THREE.Mesh(geometry, material);
      // El prefix «Calella_» fa que recuperi el color per posició, com el terreny
      mesh.name = `Calella_Parc_Dalmau_${name}_${key}`;
      mesh.castShadow = key !== 'aigua';
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    this.parts.clear();
  }

  get bulbMaterial(): THREE.MeshStandardMaterial {
    return this.materials.bombeta;
  }
}
