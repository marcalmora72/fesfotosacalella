import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Nau de maó on hi ha el banc del taller. És un decorat: la llum va pintada a les textures i als
 * colors, sense cap llum pròpia, i amb pocs objectes. L'origen és el centre del banc, a la fusta.
 */

const HALF = 2.3; // del centre a cada paret (m)
const FLOOR = -0.95;
const CEILING = 1.45;
const WALL_H = CEILING - FLOOR;
const TEX_W = 1024;
const TEX_H = 512;

/** Atzar sempre igual: el taller no canvia cada vegada que s'obre. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function paint(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Taca de llum càlida o d'ombra. */
function glow(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, squash = 1): void {
  c.save();
  c.translate(x, y);
  c.scale(1, squash);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g;
  c.fillRect(-r, -r, r * 2, r * 2);
  c.restore();
}

function drawWall(c: CanvasRenderingContext2D, kind: 'eines' | 'finestra'): void {
  const rnd = seeded(kind === 'eines' ? 7 : 23);
  c.fillStyle = '#1d1512';
  c.fillRect(0, 0, TEX_W, TEX_H);
  const bw = 44, bh = 15;
  for (let row = 0; row * bh < TEX_H; row++) {
    for (let x = row % 2 ? -bw / 2 : 0; x < TEX_W; x += bw) {
      c.fillStyle = `hsl(${12 + rnd() * 9}, ${34 + rnd() * 14}%, ${17 + rnd() * 9}%)`;
      c.fillRect(x + 1, row * bh + 1, bw - 2, bh - 2);
    }
  }
  // Llum dels fanals damunt del maó
  c.globalCompositeOperation = 'lighter';
  glow(c, TEX_W * 0.27, 225, 260, 'rgba(176,104,52,0.62)', 0.75);
  glow(c, TEX_W * 0.72, 235, 200, 'rgba(160,92,44,0.42)', 0.75);
  c.globalCompositeOperation = 'source-over';

  if (kind === 'eines') {
    // Plafó d'eines penjades
    const px = 270, py = 172, pw = 250, ph = 112;
    c.fillStyle = '#4a4d4c';
    c.fillRect(px, py, pw, ph);
    glow(c, px + 110, py + 10, 170, 'rgba(255,196,130,0.4)', 0.7);
    c.fillStyle = 'rgba(0,0,0,0.35)';
    for (let x = px + 8; x < px + pw; x += 10) for (let y = py + 8; y < py + ph; y += 10) c.fillRect(x, y, 2, 2);
    c.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const x = px + 22 + i * 26, y = py + 20, len = 34 + (i % 4) * 9;
      const wood = i % 3 === 0;
      c.strokeStyle = wood ? '#a5672f' : '#b9bdbd';
      c.lineWidth = wood ? 6 : 4;
      c.beginPath();
      c.moveTo(x, y + 6);
      c.lineTo(x, y + len);
      c.stroke();
      if (wood) {
        c.fillStyle = '#8d9292';
        c.fillRect(x - 11, y - 2, 22, 9);
      } else {
        c.beginPath();
        c.arc(x, y + 2, 6, 0.4, Math.PI * 1.9);
        c.stroke();
      }
    }
  } else {
    // Finestral de vespre
    const arch = (x: number, y: number, w: number, h: number) => {
      c.beginPath();
      c.moveTo(x, y + h);
      c.lineTo(x, y + 30);
      c.quadraticCurveTo(x + w / 2, y - 34, x + w, y + 30);
      c.lineTo(x + w, y + h);
      c.closePath();
    };
    for (const x of [120, 700]) {
      arch(x - 9, 71, 218, 258);
      c.fillStyle = '#17110e';
      c.fill();
      arch(x, 80, 200, 240);
      const g = c.createLinearGradient(0, 70, 0, 320);
      g.addColorStop(0, '#23364f');
      g.addColorStop(1, '#6d6470');
      c.fillStyle = g;
      c.fill();
      c.save();
      c.clip();
      c.strokeStyle = '#15110f';
      c.lineWidth = 6;
      c.beginPath();
      for (let i = 1; i < 4; i++) {
        c.moveTo(x + i * 50, 40);
        c.lineTo(x + i * 50, 330);
      }
      for (let y = 118; y < 320; y += 52) {
        c.moveTo(x, y);
        c.lineTo(x + 200, y);
      }
      c.stroke();
      c.restore();
    }
  }
  // A baix i a dalt, penombra
  const shade = c.createLinearGradient(0, 0, 0, TEX_H);
  shade.addColorStop(0, 'rgba(8,7,8,0.86)');
  shade.addColorStop(0.32, 'rgba(8,7,8,0.12)');
  shade.addColorStop(0.62, 'rgba(8,7,8,0.25)');
  shade.addColorStop(1, 'rgba(8,7,8,0.9)');
  c.fillStyle = shade;
  c.fillRect(0, 0, TEX_W, TEX_H);
}

function drawWood(c: CanvasRenderingContext2D): void {
  const rnd = seeded(5);
  for (let i = 0; i < 6; i++) {
    const x = (i * TEX_W) / 6;
    c.fillStyle = `hsl(${24 + rnd() * 4}, 45%, ${20 + rnd() * 6}%)`;
    c.fillRect(x, 0, TEX_W / 6, TEX_H);
    for (let k = 0; k < 46; k++) {
      c.fillStyle = `rgba(${rnd() > 0.5 ? '18,8,2' : '176,112,58'},${0.05 + rnd() * 0.12})`;
      c.fillRect(x + rnd() * (TEX_W / 6), 0, 1 + rnd() * 3, TEX_H);
    }
    c.fillStyle = 'rgba(0,0,0,0.55)';
    c.fillRect(x, 0, 2, TEX_H);
  }
  glow(c, TEX_W / 2, TEX_H / 2, 520, 'rgba(255,176,100,0.2)', 0.7);
}

function drawMat(c: CanvasRenderingContext2D): void {
  const rnd = seeded(11);
  c.fillStyle = '#2b2d30';
  c.fillRect(0, 0, 512, 256);
  c.lineWidth = 1;
  for (let i = 0; i < 70; i++) {
    c.strokeStyle = `rgba(210,215,220,${0.02 + rnd() * 0.06})`;
    const x = rnd() * 512, y = rnd() * 256;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + (rnd() - 0.5) * 130, y + (rnd() - 0.5) * 60);
    c.stroke();
  }
  glow(c, 256, 128, 300, 'rgba(255,200,150,0.14)', 0.5);
  c.strokeStyle = '#17181a';
  c.lineWidth = 6;
  c.strokeRect(3, 3, 506, 250);
}

/** Acumula peces de color pla, més clares per dalt i fosques per sota, i les ajunta en una sola malla. */
class Props {
  private readonly parts: THREE.BufferGeometry[] = [];

  add(geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, light = 1): this {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    g.deleteAttribute('uv');
    g.translate(x, y, z);
    const normal = g.attributes.normal;
    const base = new THREE.Color(color);
    const colors = new Float32Array(normal.count * 3);
    for (let i = 0; i < normal.count; i++) {
      const k = light * (0.62 + 0.38 * normal.getY(i) + 0.12 * Math.abs(normal.getX(i)));
      colors.set([base.r * k, base.g * k, base.b * k], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.deleteAttribute('normal');
    this.parts.push(g);
    return this;
  }

  box(w: number, h: number, d: number, color: number, x: number, y: number, z: number, light = 1): this {
    return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, light);
  }

  mesh(): THREE.Mesh {
    const geo = mergeGeometries(this.parts);
    for (const p of this.parts) p.dispose();
    return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
  }
}

/** Encavallada de ferro: dos cordons i les diagonals. */
function truss(props: Props, along: 'x' | 'z', at: number): void {
  const iron = 0x3a3634;
  const len = HALF * 2;
  const bar = (l: number, u: number, y: number, tilt: number) => {
    const g = new THREE.BoxGeometry(l, 0.025, 0.03);
    g.rotateZ(tilt);
    g.translate(u, 0, 0);
    if (along === 'z') g.rotateY(Math.PI / 2);
    props.add(g, iron, along === 'x' ? 0 : at, y, along === 'x' ? at : 0);
  };
  bar(len, 0, 0.98, 0);
  bar(len, 0, 1.2, 0);
  const n = 16;
  const step = len / n;
  for (let i = 0; i < n; i++) bar(Math.hypot(step, 0.22), -HALF + step * (i + 0.5), 1.09, (i % 2 ? -1 : 1) * Math.atan2(0.22, step));
}

export function buildWorkshopRoom(): THREE.Group {
  const room = new THREE.Group();
  const flat = (map: THREE.Texture) => new THREE.MeshBasicMaterial({ map, toneMapped: false });
  const add = (geo: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, rotY = 0) => {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    m.rotation.y = rotY;
    room.add(m);
    return m;
  };

  const tools = flat(paint(TEX_W, TEX_H, (c) => drawWall(c, 'eines')));
  const windows = flat(paint(TEX_W, TEX_H, (c) => drawWall(c, 'finestra')));
  const wall = new THREE.PlaneGeometry(HALF * 2, WALL_H);
  const midY = (FLOOR + CEILING) / 2;
  add(wall, tools, -HALF, midY, 0, Math.PI / 2);
  add(wall, windows, 0, midY, HALF);
  room.children[1].rotation.y = Math.PI;
  add(wall, tools, HALF, midY, 0, -Math.PI / 2);
  add(wall, windows, 0, midY, -HALF);

  const props = new Props();
  props.box(HALF * 2, 0.02, HALF * 2, 0x1b1716, 0, FLOOR, 0);
  props.box(HALF * 2, 0.02, HALF * 2, 0x171516, 0, CEILING, 0);
  truss(props, 'z', -1.35);
  truss(props, 'z', 1.35);
  truss(props, 'x', -1.1);
  truss(props, 'x', 1.1);

  // Banc: vora de la fusta i potes de ferro
  props.box(0.98, 0.05, 1.5, 0x5a361e, 0, -0.028, 0, 1.1);
  for (const x of [-0.42, 0.42]) for (const z of [-0.68, 0.68]) props.box(0.06, 0.88, 0.06, 0x2c3440, x, -0.49, z);
  props.box(0.8, 0.05, 1.3, 0x252a32, 0, -0.62, 0);

  // Bancs laterals i prestatgeries amb caixes, sota els plafons d'eines
  const rnd = seeded(41);
  const cardboard = [0x9a6a3c, 0x7d5430, 0x35383c, 0x5d3b2a, 0x47525c];
  for (const s of [-1, 1]) {
    const x = s * (HALF - 0.24);
    props.box(0.46, 0.05, 2.1, 0x7a4a28, x, -0.18, -1.05 * s, 1.15);
    props.box(0.4, 0.66, 0.6, 0x2f3b48, x, -0.55, -1.5 * s);
    props.box(0.4, 0.66, 0.5, 0x26303b, x, -0.55, -0.6 * s);
    for (let i = 0; i < 6; i++) props.box(0.1 + rnd() * 0.1, 0.07 + rnd() * 0.1, 0.1 + rnd() * 0.12, cardboard[i % 5], x + s * 0.05, -0.09, s * (-1.95 + i * 0.34 + rnd() * 0.06), 1.2);
    const z = s * 0.62;
    for (let shelf = 0; shelf < 4; shelf++) {
      const y = -0.5 + shelf * 0.36;
      props.box(0.36, 0.025, 1.1, 0x4c4a48, x, y, z);
      for (let i = 0; i < 4; i++) {
        const h = 0.12 + rnd() * 0.13;
        if (rnd() > 0.15) props.box(0.22, h, 0.15 + rnd() * 0.08, cardboard[Math.floor(rnd() * 5)], x, y + h / 2 + 0.013, z - 0.4 + i * 0.27, 1.05);
      }
    }
    for (const dz of [-0.55, 0.55]) props.box(0.03, 1.5, 0.03, 0x35322f, x - s * 0.17, -0.2, z + dz);
  }
  // Filtres i un tap damunt del banc
  for (const [x, z, r, c] of [[-0.33, -0.34, 0.03, 0x9aa0a4], [-0.36, -0.47, 0.036, 0x26282b], [-0.24, -0.5, 0.026, 0x6d7276], [0.34, 0.5, 0.034, 0x26282b]] as const) {
    props.add(new THREE.CylinderGeometry(r, r, 0.014, 24), c, x, 0.007, z, 1.2);
    props.add(new THREE.CylinderGeometry(r * 0.8, r * 0.8, 0.002, 24), 0x1a2028, x, 0.0145, z, 1.2);
  }

  // Llums penjants
  const bulbs: THREE.BufferGeometry[] = [];
  for (const [x, z] of [[-1.35, -0.75], [-1.5, 0.75], [1.35, 0.75], [1.5, -0.75]]) {
    const y = 0.62;
    props.add(new THREE.ConeGeometry(0.16, 0.12, 24, 1, true), 0x4a4440, x, y, z);
    props.box(0.012, 0.6, 0.012, 0x221f1d, x, y + 0.34, z);
    const b = new THREE.SphereGeometry(0.045, 14, 10);
    b.translate(x, y - 0.05, z);
    bulbs.push(b);
  }
  room.add(props.mesh());
  const light = mergeGeometries(bulbs);
  for (const b of bulbs) b.dispose();
  room.add(new THREE.Mesh(light, new THREE.MeshBasicMaterial({ color: 0xffdca6, toneMapped: false })));

  const top = add(new THREE.PlaneGeometry(1.5, 0.98), flat(paint(TEX_W, TEX_H, drawWood)), 0, -0.002, 0);
  top.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
  const mat = add(new THREE.BoxGeometry(0.92, 0.5, 0.003), flat(paint(512, 256, drawMat)), 0, 0, 0);
  mat.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
  return room;
}

/** Allibera geometries, materials i textures del decorat. */
export function disposeWorkshopRoom(room: THREE.Object3D): void {
  room.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    const material = m.material as THREE.MeshBasicMaterial;
    material.map?.dispose();
    material.dispose();
  });
}
