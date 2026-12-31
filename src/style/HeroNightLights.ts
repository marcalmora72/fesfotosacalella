import * as THREE from 'three';
import { registerNightEmissive } from './LowPolyStyle';

/**
 * Finestres i rètols encesos dels edificis singulars, sense afegir cap focus a l'escena.
 * Les façanes dels hotels repeteixen una textura per habitació: aquí se'ls posa a sobre un mapa de 8 x 8
 * habitacions, unes d'enceses i d'altres no. A les cases antigues cada finestra és una peça solta: se'n tria una part
 * i la llum surt pels vidres o per les escletxes de la persiana. PROVISIONAL: quines finestres tenen llum és inventat.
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

/** Finestres soltes de les cases antigues: per on surt la llum. */
const WINDOWS: Record<string, 'vidre' | 'persiana'> = {
  AleixSerra_persiana: 'persiana',
  Biblioteca_fines: 'vidre',
  CalMenuts_persiana: 'persiana',
  CanBartrina_fosca: 'vidre',
  CanBasart_finestra2: 'vidre',
  CanBasart_persiana: 'persiana',
  CanDalmau_persiana: 'persiana',
  CanDalmau_vidre: 'vidre',
  CanGalceran_fosca: 'vidre',
  CanMainegre_finestra: 'vidre',
  CanMarre_finestra: 'vidre',
  CanPedemonte_vidre: 'vidre',
  CanQuadras_persiana: 'persiana',
  CanRodona_persiana: 'persiana',
  CanRodona_vidre: 'vidre',
  CanSalvador_persiana: 'persiana',
  CasaTurisme_balconera: 'vidre',
};
/** Part de les finestres que té llum. */
const LIT = 0.38;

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

/** Meitat esquerra negra (finestra apagada) i meitat dreta amb la llum, treta de la mateixa textura de la finestra. */
function windowLights(map: THREE.Texture, kind: 'vidre' | 'persiana'): THREE.CanvasTexture | null {
  const img = map.image as CanvasImageSource & { width: number; height: number };
  if (!img?.width) return null;
  const w = 64;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w * 2;
  canvas.height = h;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, w * 2, h);
  g.drawImage(img, w, 0, w, h);
  const px = g.getImageData(w, 0, w, h);
  const d = px.data;
  const luma = (i: number) => 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
  let mean = 0;
  for (let i = 0; i < d.length; i += 4) mean += luma(i);
  mean /= d.length / 4;
  for (let i = 0; i < d.length; i += 4) {
    const x = (i / 4) % w;
    const y = Math.floor(i / 4 / w);
    // El vidre és l'única part blavosa; a la persiana, les ratlles fosques entre lames, sense el marc
    const inside = x > 4 && x < w - 5 && Math.abs(x - w / 2) > 3 && y > 5 && y < h - 6;
    const on = kind === 'vidre' ? d[i + 2] - d[i] > 7 && luma(i) > 50 : inside && luma(i) < mean * 0.9;
    d[i] = on ? 255 : 0;
    d[i + 1] = on ? 200 : 0;
    d[i + 2] = on ? 122 : 0;
  }
  g.putImageData(px, w, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.channel = 1;
  return tex;
}

/** Segon joc de coordenades: cada finestra apunta sencera a la meitat encesa o a l'apagada del mapa. */
function chooseWindows(mesh: THREE.Mesh): void {
  const geo = mesh.geometry as THREE.BufferGeometry;
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  if (!uv || geo.getAttribute('uv1')) return;
  const parent = Array.from({ length: pos.count }, (_, i) => i);
  const root = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const n = geo.index ? geo.index.count : pos.count;
  const at = (k: number) => (geo.index ? geo.index.getX(k) : k);
  for (let k = 0; k + 2 < n; k += 3) {
    parent[root(at(k))] = root(at(k + 1));
    parent[root(at(k + 1))] = root(at(k + 2));
  }
  let seed = [...mesh.name].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7);
  const lit = new Map<number, boolean>();
  for (let i = 0; i < pos.count; i++) {
    const r = root(i);
    if (lit.has(r)) continue;
    seed = (seed * 1664525 + 1013904223) >>> 0;
    lit.set(r, seed / 4294967296 < LIT);
  }
  // Cap casa del tot a les fosques
  if (![...lit.values()].includes(true)) lit.set(root(0), true);
  const uv1 = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const on = lit.get(root(i));
    uv1[i * 2] = on ? 0.5 + uv.getX(i) * 0.5 : 0.1;
    uv1[i * 2 + 1] = on ? uv.getY(i) : 0.5;
  }
  geo.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
}

/** Una malla que comparteix el material però no té `uv1` llegeix la cantonada negra i es queda apagada. */
export function lightHeroMesh(mesh: THREE.Mesh, mat: THREE.MeshStandardMaterial): void {
  lightHeroMaterial(mat);
  const kind = WINDOWS[/^Calella_Hero_Heroi_(.+)$/.exec(mat.name)?.[1] ?? ''];
  if (!kind || !mat.map) return;
  if (!mat.userData.heroNight) {
    const lights = windowLights(mat.map, kind);
    if (!lights) return;
    mat.emissive.set(0xffffff);
    mat.emissiveMap = lights;
    registerNightEmissive(mat, { day: 0, dusk: 0.7, night: 1.2 });
    mat.userData.heroNight = true;
    mat.needsUpdate = true;
  }
  chooseWindows(mesh);
}

function lightHeroMaterial(mat: THREE.MeshStandardMaterial): void {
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
