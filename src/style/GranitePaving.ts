import * as THREE from 'three';
import { buildSections, type PavingSection, type StreetPaving } from './ChurchStreetPaving';

/**
 * Lloses de granit dels carrers de Sant Joan (de Sant Jaume a Jovara) i de Sant Antoni (de Sant Joan a Sant Pere).
 *
 * FONT: vistes de carrer de Sant Joan (2018) i Sant Antoni (2022), només mirades. Filades de 40-50 cm al llarg del carrer,
 * amb el junt longitudinal seguit i els altres a trencajunt, de façana a façana, sense vorera ni canal.
 * PROVISIONAL: la llargada de la llosa (90 cm) i el to. No hi ha les tapes ni les filades estretes del mig de Sant Antoni.
 */

export const GRANITE_MATERIAL = 'Calella_Paviment_Granit';

const PERIOD_M = 3.6;
/** Vuit filades de 45 cm d'ample, amb lloses de 90 cm al llarg del carrer. */
const COLUMNS = 8;
const ROWS = 4;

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
    [41.6162131, 2.6619825], // 4,5 m més, on acaba el paviment del nivell
  ],
];
/** Fins a sota de les façanes: el carrer fa uns 8 m i no té voreres. */
const HALF_WIDTH_M = 5.5;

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
      const y = (row + (col % 2) * 0.5) * h;
      g.fillStyle = `rgb(${Math.round(196 * tone + warm)}, ${Math.round(193 * tone + warm * 0.6)}, ${Math.round(187 * tone)})`;
      // La llosa que surt per baix torna a entrar per dalt; el junt longitudinal és el més marcat
      for (const oy of [0, -size]) g.fillRect(col * w + joint * 0.75, y + oy + joint / 2, w - joint * 1.5, h - joint);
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
