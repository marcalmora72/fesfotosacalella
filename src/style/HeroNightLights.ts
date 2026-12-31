import * as THREE from 'three';
import { registerNightEmissive } from './LowPolyStyle';

/**
 * Finestres i rètols encesos dels edificis singulars, sense afegir cap focus a l'escena.
 * Les façanes dels hotels repeteixen una textura per habitació: aquí se'ls posa a sobre un mapa de 8 x 8
 * habitacions, unes d'enceses i d'altres no. PROVISIONAL: quines habitacions tenen llum és inventat.
 */

/** Amplada de la vidriera dins de la textura i nombre de fulles (vegeu `tex_room` a blender/heroes/hotels_garbi.py). */
const ROOMS: Record<string, [door: number, leaves: number]> = {
  HotelAmaika_hab: [0.62, 2],
  HotelAmaika_finestral: [0.86, 3],
  HotelPalmeres_hab: [0.8, 2],
  HotelPalmeres_finestral: [0.9, 3],
  HotelMaritim_hab: [0.78, 2],
  HotelGarbi_hab: [0.7, 2],
  HotelGarbi_finestral: [0.9, 4],
  HotelJadhe_hab: [0.6, 2],
  HotelJadhe_finestral: [0.74, 3],
};

/** Peces que brillen senceres: intensitat al capvespre i de nit. */
const PANELS: Record<string, [dusk: number, night: number]> = {
  Benzinera_llum: [2, 3],
  Benzinera_sostre: [0.25, 0.5],
  Benzinera_aparador: [0.7, 1.1],
  Benzinera_preus: [0.6, 0.9],
  Benzinera_taronja: [0.4, 0.7],
  Policia_retol: [0.7, 1.1],
  Policia_vidre: [0.9, 1.6],
  Policia_porta_v: [0.9, 1.6],
};

const TILES = 8;
const W = 64;
const H = 56;

function roomLights(key: string): THREE.CanvasTexture {
  const [door, leaves] = ROOMS[key];
  const canvas = document.createElement('canvas');
  canvas.width = W * TILES;
  canvas.height = H * TILES;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, canvas.width, canvas.height);
  const publicFloor = key.endsWith('_finestral');
  // Seqüència pròpia i fixa: no toca Math.random i cada edifici surt sempre igual
  let seed = [...key].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
  const next = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const w = W * door;
  const x0 = (W - w) / 2;
  for (let j = 0; j < TILES; j++) {
    for (let i = 0; i < TILES; i++) {
      const lit = next() < (publicFloor ? 0.8 : 0.42);
      const level = 0.6 + next() * 0.4;
      const curtain = next() < 0.4;
      if (!lit) continue;
      for (let k = 0; k < leaves; k++) {
        const a = i * W + x0 + 1.5 + (k * w) / leaves;
        const l = level * (k === 0 || curtain ? 0.7 : 1);
        g.fillStyle = `rgb(${Math.round(255 * l)},${Math.round(205 * l)},${Math.round(130 * l)})`;
        g.fillRect(a, j * H + 13, w / leaves - 2.5, 41);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false; // com les textures del GLB
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1 / TILES, 1 / TILES);
  tex.anisotropy = 4;
  return tex;
}

export function lightHeroMaterial(mat: THREE.MeshStandardMaterial): void {
  const key = /^Calella_Hero_Heroi_(.+)$/.exec(mat.name)?.[1];
  if (!key || mat.userData.heroNight) return;
  const panel = PANELS[key];
  if (panel) {
    if (mat.map) {
      mat.emissive.set(0xffe2b8);
      mat.emissiveMap = mat.map;
    } else {
      mat.emissive.copy(mat.color);
    }
    registerNightEmissive(mat, { day: 0, dusk: panel[0], night: panel[1] });
  } else if (ROOMS[key] && mat.map) {
    mat.emissive.set(0xffffff);
    mat.emissiveMap = roomLights(key);
    registerNightEmissive(mat, { day: 0, dusk: 0.8, night: 1.3 });
  } else return;
  mat.userData.heroNight = true;
  mat.needsUpdate = true;
}
