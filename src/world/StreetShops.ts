import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';
import { corner, distance, Faces, lerp, outward, shift } from './FacadeFaces';
import type { Point } from './MarketCarParkPlan';

/**
 * Locals reals dels carrers de Sant Antoni i de Sant Joan, davant dels baixos genèrics: Correus, Wocka's i tres botigues.
 *
 * ADRECES: Correus, Sant Antoni 30 (directoris d'oficines i node 10934980507 d'OSM); Wocka's Cafè-Bar, Sant Antoni 11
 * (Tripadvisor); Macanudo (Sant Joan 79), La Llopa i Sauleda, d'OpenStreetMap (ODbL). Façanes: Catastro INSPIRE.
 * PROVISIONAL: l'amplada del local, la fusteria, els colors (menys el groc de Correus) i la lletra dels rètols.
 */
interface Shop {
  /** Façana, d'esquerra a dreta vista des del carrer. */
  front: [Point, Point];
  /** Metres des de l'extrem esquerre fins al mig del local, i amplada. */
  middle: number;
  width: number;
  text: string;
  board: string;
  ink: string;
  frame: number;
  door: number;
}

const SHOPS: Shop[] = [
  { front: [[332.1, -283.3], [304.7, -268.6]], middle: 22, width: 12, text: 'CORREUS', board: '#ffcd00', ink: '#002e6d', frame: 0x4a5560, door: 0x3f6f9f },
  { front: [[216.5, -228.7], [245.2, -244.2]], middle: 13, width: 7, text: "WOCKA'S  Cafè-Bar", board: '#26231f', ink: '#f3e9d6', frame: 0x2f2a26, door: 0x6b4a32 },
  { front: [[247.4, -153], [234.5, -177.9]], middle: 19.8, width: 8, text: 'MACANUDO', board: '#5a2a1c', ink: '#f6ead2', frame: 0x4b3326, door: 0x7a5236 },
  { front: [[248.7, -165.2], [250.9, -160.7]], middle: 2.5, width: 4.2, text: 'LA LLOPA', board: '#e9e2d2', ink: '#33302b', frame: 0x6a6358, door: 0x6a6358 },
  { front: [[258.8, -130.7], [251.3, -145.2]], middle: 12.6, width: 6.4, text: 'SAULEDA', board: '#f4efe6', ink: '#5b3a24', frame: 0x8a6a4c, door: 0x8a6a4c },
];

const GLASS = 0x5d6d76;
const SIGN_LOW = 2.75;
const SIGN_HIGH = 3.4;
const ROW_PX = 96;
const SHEET_PX = 1024;
/** Cada rètol ocupa una fila del full, a la mateixa escala d'alçada. */
const PX_PER_M = ROW_PX / (SIGN_HIGH - SIGN_LOW);

function signSheet(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = SHEET_PX;
  canvas.height = 512;
  const g = canvas.getContext('2d');
  if (g) {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    SHOPS.forEach(({ text, board, ink }, i) => {
      g.fillStyle = board;
      g.fillRect(0, i * ROW_PX, SHEET_PX, ROW_PX);
      g.fillStyle = ink;
      g.font = `700 ${ROW_PX * 0.62}px Georgia, 'Times New Roman', serif`;
      if (i === 0) g.font = `800 ${ROW_PX * 0.66}px Arial, Helvetica, sans-serif`;
      g.fillText(text, SHEET_PX / 2, (i + 0.53) * ROW_PX);
    });
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export class StreetShops {
  readonly group = new THREE.Group();
  private readonly solid = new Faces();
  private readonly signs = new Faces();

  constructor(
    scene: THREE.Scene,
    private readonly loader: CalellaLoader
  ) {
    const name = 'Calella_Locals_Sant_Antoni_Sant_Joan';
    this.group.name = name;
    SHOPS.forEach((shop, i) => this.addShop(shop, i));
    this.addPostBox(SHOPS[0]);
    this.group.add(
      this.solid.mesh(`${name}_Obra`, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 })),
      this.signs.mesh(`${name}_Retols`, new THREE.MeshStandardMaterial({ map: signSheet(), vertexColors: true, roughness: 0.7 }))
    );
    scene.add(this.group);
  }

  private along({ front: [a, b] }: Shop): { at: (m: number, off?: number) => Point; ground: (m: number) => number } {
    const [n, length] = [outward(a, b), distance(a, b)];
    const at = (m: number, off = 0): Point => shift(lerp(a, b, m / length), n, off);
    return { at, ground: (m) => this.loader.getGroundHeight(...at(m, 0.5)) };
  }

  /** Vidriera amb porta al mig i rètol a sobre. La base és la cota més alta i el sòcol baixa fins a terra. */
  private addShop(shop: Shop, row: number): void {
    const { solid } = this;
    const { at, ground } = this.along(shop);
    const [from, to] = [shop.middle - shop.width / 2, shop.middle + shop.width / 2];
    const [low, high] = [Math.min(ground(from), ground(to)), Math.max(ground(from), ground(to))];
    const y = high + 0.05;
    solid.box(at(from, 0.1), at(to, 0.1), 0.1, low - 0.3, y + SIGN_LOW, shop.frame);
    const door = 1.1;
    const panes = Math.max(1, Math.round((shop.width - door) / 2 / 1.9));
    for (const [start, end] of [[from + 0.12, shop.middle - door / 2 - 0.08], [shop.middle + door / 2 + 0.08, to - 0.12]]) {
      const step = (end - start) / panes;
      for (let k = 0; k < panes; k += 1) solid.wall(at(start + k * step + 0.04, 0.12), at(start + (k + 1) * step - 0.04, 0.12), y + 0.5, y + 2.6, GLASS);
    }
    solid.wall(at(shop.middle - door / 2, 0.12), at(shop.middle + door / 2, 0.12), low, y + 2.25, shop.door);
    solid.wall(at(shop.middle - door / 2 + 0.14, 0.13), at(shop.middle + door / 2 - 0.14, 0.13), y + 0.35, y + 2.1, GLASS);

    solid.box(at(from, 0.2), at(to, 0.2), 0.2, y + SIGN_LOW, y + SIGN_HIGH, Number(shop.board.replace('#', '0x')));
    const half = Math.min(0.5, (shop.width * PX_PER_M) / SHEET_PX / 2);
    const wide = (half * 2 * SHEET_PX) / PX_PER_M / 2;
    const [top, bottom] = [1 - (row * ROW_PX + 2) / 512, 1 - ((row + 1) * ROW_PX - 2) / 512];
    const [p, q] = [at(shop.middle - wide, 0.215), at(shop.middle + wide, 0.215)];
    this.signs.quad(
      [corner(p, y + SIGN_LOW), corner(q, y + SIGN_LOW), corner(q, y + SIGN_HIGH), corner(p, y + SIGN_HIGH)],
      [[0.5 - half, bottom], [0.5 + half, bottom], [0.5 + half, top], [0.5 - half, top]]
    );
  }

  /** Bústia groga a tocar de la façana de Correus. */
  private addPostBox(shop: Shop): void {
    const { at, ground } = this.along(shop);
    const m = shop.middle - shop.width / 2 - 0.9;
    const y = ground(m);
    this.solid.box(at(m - 0.28, 0.75), at(m + 0.28, 0.75), 0.5, y - 0.2, y + 1.25, 0xffcd00);
    this.solid.box(at(m - 0.31, 0.78), at(m + 0.31, 0.78), 0.56, y + 1.25, y + 1.35, 0xf2bf00);
    this.solid.wall(at(m - 0.2, 0.76), at(m + 0.2, 0.76), y + 0.98, y + 1.04, 0x26282b);
    this.loader.addSolidFootprint([at(m - 0.31, 0.78), at(m + 0.31, 0.78), at(m + 0.31, 0.2), at(m - 0.31, 0.2)]);
  }
}
