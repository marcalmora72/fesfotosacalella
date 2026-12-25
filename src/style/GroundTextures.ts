import * as THREE from 'three';

/**
 * Textures del terra generades al navegador (sense fitxers nous a baixar).
 *
 * Llambordes (fase 3, pas 2): el material `Calella_Paviment` dels carrers de vianants, places i
 * passeig era un color pla. Ara hi posem un empedrat de pedra càlida en fileres desplaçades,
 * amb coordenades de textura del món (x, z): així no cal tornar a generar el nivell a Blender i
 * l'empedrat continua sense costures d'una zona a l'altra.
 */

/** Metres que cobreix una rajola de la textura. */
export const COBBLE_TILE_M = 2;
const PX = 512;
const ROWS = 12; // fileres de ~17 cm

let cobbleTexture: THREE.CanvasTexture | null = null;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Textura de llambordes (sRGB, es repeteix). Valors propers a 1 perquè el color del material mani. */
export function getCobbleTexture(): THREE.CanvasTexture {
  if (cobbleTexture) return cobbleTexture;
  const canvas = document.createElement('canvas');
  canvas.width = PX;
  canvas.height = PX;
  const g = canvas.getContext('2d')!;
  const rnd = mulberry32(1918);
  // Junta (sorra fosca entre pedres)
  g.fillStyle = 'rgb(176, 156, 132)';
  g.fillRect(0, 0, PX, PX);
  const rowH = PX / ROWS;
  const gap = 3;
  for (let r = 0; r < ROWS; r++) {
    const y = r * rowH;
    let x = (r % 2) * rowH * 0.7 + rnd() * 10;
    const start = x;
    while (x < start + PX) {
      const w = rowH * (1.1 + rnd() * 0.8);
      const tone = 0.9 + rnd() * 0.12;
      const warm = 6 + rnd() * 16;
      const fill = `rgb(${Math.round(238 * tone + warm)}, ${Math.round(226 * tone + warm * 0.4)}, ${Math.round(208 * tone)})`;
      // Dibuixem dues vegades perquè la filera es repeteixi sense costura
      for (const ox of [0, -PX]) {
        const sx = x + ox + gap / 2;
        const sy = y + gap / 2;
        const sw = Math.min(w, start + PX - x) - gap;
        const sh = rowH - gap;
        if (sw <= 2) continue;
        g.fillStyle = fill;
        g.beginPath();
        g.roundRect(sx, sy, sw, sh, 6);
        g.fill();
        // Una mica de volum: llum a dalt, ombra a baix
        g.fillStyle = 'rgba(255, 248, 235, 0.18)';
        g.fillRect(sx + 4, sy + 2, sw - 8, 3);
        g.fillStyle = 'rgba(70, 55, 40, 0.16)';
        g.fillRect(sx + 4, sy + sh - 4, sw - 8, 3);
      }
      x += w;
    }
  }
  // Gra fi
  const img = g.getImageData(0, 0, PX, PX);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rnd() - 0.5) * 14;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  cobbleTexture = tex;
  return tex;
}

/** Metres que cobreix la textura de panot: 5 × 5 peces de 20 cm. */
export const PANOT_TILE_M = 1;
const PANOT_PX = 256;
const PANOT_PIECES = 5;

let panotTexture: THREE.CanvasTexture | null = null;

/** Panot gris de les voreres: peces de 20 × 20 cm partides en nou quadres (sRGB, es repeteix). */
export function getPanotTexture(): THREE.CanvasTexture {
  if (panotTexture) return panotTexture;
  const canvas = document.createElement('canvas');
  canvas.width = PANOT_PX;
  canvas.height = PANOT_PX;
  const g = canvas.getContext('2d')!;
  const rnd = mulberry32(1906);
  const piece = PANOT_PX / PANOT_PIECES;
  for (let r = 0; r < PANOT_PIECES; r++) {
    for (let c = 0; c < PANOT_PIECES; c++) {
      const tone = Math.round(255 * (0.9 + rnd() * 0.08));
      g.fillStyle = `rgb(${tone}, ${tone}, ${tone})`;
      g.fillRect(c * piece, r * piece, piece, piece);
      g.fillStyle = 'rgba(60, 58, 54, 0.16)';
      for (let k = 1; k < 3; k++) {
        g.fillRect(c * piece + (k * piece) / 3 - 0.75, r * piece, 1.5, piece);
        g.fillRect(c * piece, r * piece + (k * piece) / 3 - 0.75, piece, 1.5);
      }
      g.fillStyle = 'rgba(60, 58, 54, 0.42)';
      g.fillRect(c * piece, r * piece, 2, piece);
      g.fillRect(c * piece, r * piece, piece, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  panotTexture = tex;
  return tex;
}

/** Posa coordenades de textura del món (x, z en metres / `tileM`) a una malla de terra. */
export function applyWorldUv(mesh: THREE.Mesh, tileM = COBBLE_TILE_M): void {
  const geom = mesh.geometry as THREE.BufferGeometry;
  if (geom.userData.worldUv) return;
  const pos = geom.getAttribute('position') as THREE.BufferAttribute;
  mesh.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    uv[i * 2] = v.x / tileM;
    uv[i * 2 + 1] = v.z / tileM;
  }
  geom.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geom.userData.worldUv = true;
}
