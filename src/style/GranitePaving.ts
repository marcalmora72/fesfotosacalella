import * as THREE from 'three';
import { buildSections, type PavingSection, type StreetPaving } from './ChurchStreetPaving';

/**
 * Lloses de granit dels carrers de Sant Joan (de Sant Jaume a Jovara) i de Sant Antoni (de Sant Joan a Sant Pere).
 *
 * FONT: les lloses grans de granit es van veure a Google Street View a la cruïlla de Sant Joan amb l'Església (2016-2017).
 * PROVISIONAL: que el mateix terra segueixi pels dos carrers, la mida de la llosa (90 × 45 cm) i el to exacte.
 */

export const GRANITE_MATERIAL = 'Calella_Paviment_Granit';

const PERIOD_M = 3.6;
/** Lloses de 90 cm a través del carrer i 45 cm al llarg, a trencajunt. */
const COLUMNS = 4;
const ROWS = 8;

/** Eixos (lat, lon): vies 1160883879, 1177248448, 297840692, 297840689 i 1177247282, © OpenStreetMap contributors (ODbL). */
const AXES: readonly (readonly [number, number])[][] = [
  [
    [41.6164167, 2.6604404],
    [41.6163713, 2.6604712],
    [41.6162336, 2.660559],
    [41.616204, 2.6605846],
    [41.6161499, 2.6606297],
    [41.6157643, 2.6608827],
    [41.6151152, 2.6613576],
    [41.6146026, 2.6617162],
    [41.6139244, 2.6621927],
    [41.6134712, 2.6624971],
  ],
  [
    [41.6157643, 2.6608827],
    [41.6160489, 2.6615801],
    [41.6161937, 2.661935],
  ],
];
/** Com a l'Església: 7 m de carrer i un marge per a les restes de la vora. */
const HALF_WIDTH_M = 4.2;

function buildTexture(): THREE.CanvasTexture {
  const size = window.matchMedia('(pointer: coarse)').matches ? 512 : 1024;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  let seed = 1916;
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const [w, h] = [size / COLUMNS, size / ROWS];
  const joint = size / 340;
  g.fillStyle = 'rgb(128, 125, 119)';
  g.fillRect(0, 0, size, size);
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLUMNS; col++) {
      const tone = 0.93 + rnd() * 0.12;
      const warm = rnd() * 6;
      const x = (col + (row % 2) * 0.5) * w;
      g.fillStyle = `rgb(${Math.round(196 * tone + warm)}, ${Math.round(193 * tone + warm * 0.6)}, ${Math.round(187 * tone)})`;
      // La llosa que surt per la dreta torna a entrar per l'esquerra
      for (const ox of [0, -size]) g.fillRect(x + ox + joint / 2, row * h + joint / 2, w - joint, h - joint);
    }
  }
  // Gra del granit: quars clar i mica fosca
  const img = g.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const r = rnd();
    const n = (rnd() - 0.5) * 18 - (r < 0.05 ? 30 : 0) + (r > 0.95 ? 14 : 0);
    for (let k = 0; k < 3; k++) img.data[i + k] += n;
  }
  g.putImageData(img, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

let material: THREE.MeshStandardMaterial | null = null;

export const GRANITE_PAVING: StreetPaving = {
  name: GRANITE_MATERIAL,
  periodM: PERIOD_M,
  material: (source) => {
    if (!material) {
      material = source.clone();
      material.name = GRANITE_MATERIAL;
      material.map = buildTexture();
      // La llum de l'ombra és molt blava: sense aquest to càlid, el granit gris hi surt blau
      material.color.setHex(0xf0dab6);
    }
    return material;
  },
};

export function buildGraniteSections(toLocal: (lat: number, lon: number) => { x: number; z: number }): PavingSection[] {
  return AXES.flatMap((axis) => buildSections(axis.map(([lat, lon]) => toLocal(lat, lon)), HALF_WIDTH_M));
}
