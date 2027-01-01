import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';
import { masonry } from './CarPark';
import { claddingTexture, corner, distance, Faces, lerp, offsetRing, outward, shift } from './FacadeFaces';
import { addHouseFront, type Opening } from './HouseFront';
import type { Point } from './MarketCarParkPlan';

/**
 * Llocs reconeixibles de Sant Antoni i Sant Joan: Correus, el Wocka's i la casa de sobre, Macanudo, La Llopa i Sauleda.
 *
 * FONTS: plantes, Catastro INSPIRE; aspecte, vistes de carrer (Correus, 2022 i 2025; Wocka's, 2022; Macanudo, 2018;
 * La Llopa i Sauleda, 2017), només mirades i mesurades a ull (±20 %). Situació de les botigues, OpenStreetMap (ODbL).
 * PROVISIONAL: el repartiment de finestres i balcons on no es va comptar, els altres baixos de la casa del Wocka's i la
 * lletra dels rètols, que no copia cap logotip.
 */

const CORREUS_WALL = 0xd6b896;
const BLUE = 0x1f2f66;
const ALU = 0xa9adac;
const GREENISH = 0x6f8a80;
const GREY_BLIND = { shut: 1, blind: 0x9a9b98, frame: 0xc8c4ba };

/** Planta de Correus, girant de Sant Antoni a Sant Pere. */
const CORREUS: Point[] = [
  [332.1, -283.3], [304.7, -268.6], [304.1, -265.1], [307.5, -257.8], [309.8, -258.9], [315.2, -261.6],
  [313.5, -265.2], [316.4, -266.7], [315, -269.7], [320.7, -272.9], [322.2, -269.9], [335.3, -276.9],
];
const WOCKAS: [Point, Point] = [[216.5, -228.7], [245.2, -244.2]];
const WOCKAS_CORNER: [Point, Point] = [[214.1, -229.1], [216.5, -228.7]];
const MACANUDO: [Point, Point] = [[247.4, -153], [234.5, -177.9]];
const LLOPA: [Point, Point] = [[248.7, -165.2], [250.9, -160.7]];
const SAULEDA_JOAN: [Point, Point] = [[258.8, -130.7], [251.3, -145.2]];
const SAULEDA_BRUGUERA: [Point, Point] = [[249.3, -145.7], [243.2, -142.8]];

/** Full de rètols: una fila de 128 px per rètol. */
type Sign = 'correus' | 'wockas' | 'flag' | 'slate' | 'macanudo' | 'llopa' | 'sauleda';
const ROW = 128;
const SHEET_W = 1024;
const SHEET_H = 1024;
const SIGNS: Record<Sign, { row: number; width: number; board: string; lines: { text: string; ink: string; font: string; y: number; x?: number }[] }> = {
  correus: { row: 0, width: 520, board: '#ffcd00', lines: [{ text: 'CORREOS', ink: '#1f2f66', font: '800 78px Arial, Helvetica, sans-serif', y: 0.54 }] },
  wockas: {
    row: 1, width: 1024, board: '#f1eee6', lines: [
      { text: "Wocka's", ink: '#2b2723', font: 'italic 700 58px Georgia, serif', y: 0.55, x: 0.24 },
      { text: 'Estrella Damm', ink: '#b3202a', font: '700 58px Georgia, serif', y: 0.55, x: 0.68 },
    ],
  },
  flag: { row: 2, width: 128, board: '#1d1b1a', lines: [{ text: 'W', ink: '#e98a2e', font: '700 100px Georgia, serif', y: 0.55 }] },
  slate: { row: 3, width: 128, board: '#24282a', lines: [{ text: 'Vermut', ink: '#f0ede4', font: 'italic 34px Georgia, serif', y: 0.4 }] },
  macanudo: {
    row: 4, width: 640, board: '#eadfc4', lines: [
      { text: 'Macanudo', ink: '#3a2a20', font: '700 66px Georgia, serif', y: 0.36 },
      { text: 'Sabor argentino', ink: '#6a4a34', font: 'italic 34px Georgia, serif', y: 0.8 },
    ],
  },
  llopa: { row: 5, width: 768, board: '#6b1f33', lines: [{ text: 'La Llopa', ink: '#eba7b6', font: '700 82px Georgia, serif', y: 0.53 }] },
  sauleda: { row: 6, width: 640, board: '#dccaa8', lines: [{ text: 'S. Sauleda', ink: '#5a3520', font: "italic 700 84px 'Palatino Linotype', Georgia, serif", y: 0.53 }] },
};

function signSheet(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = SHEET_W;
  canvas.height = SHEET_H;
  const g = canvas.getContext('2d');
  if (g) {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const { row, width, board, lines } of Object.values(SIGNS)) {
      g.fillStyle = board;
      g.fillRect(0, row * ROW, width, ROW);
      for (const { text, ink, font, y, x = 0.5 } of lines) {
        g.fillStyle = ink;
        g.font = font;
        g.fillText(text, width * x, (row + y) * ROW, width * 0.94);
      }
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

type Along = (metres: number, off?: number) => Point;
const alongWall = ([a, b]: readonly [Point, Point]): Along => {
  const [n, length] = [outward(a, b), distance(a, b)];
  return (m, off = 0) => shift(lerp(a, b, m / length), n, off);
};
/** HouseFront vol [est, nord]. */
const asPlan = (points: readonly Point[]): number[][] => points.map(([x, z]) => [x, -z]);

export class StreetShops {
  readonly group = new THREE.Group();
  private readonly solid = new Faces();
  private readonly thin = new Faces();
  private readonly signs = new Faces();
  private readonly stone = new Faces();
  private readonly tile = new Faces();
  private readonly metal = new Faces();

  constructor(
    scene: THREE.Scene,
    private readonly loader: CalellaLoader
  ) {
    const name = 'Calella_Locals_Sant_Antoni_Sant_Joan';
    this.group.name = name;
    this.addPostOffice();
    this.addWockas();
    this.addMacanudo();
    this.addLlopa();
    this.addSauleda();
    const material = (extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, ...extra });
    const thin = this.thin.mesh(`${name}_Baranes`, material({ side: THREE.DoubleSide }));
    thin.castShadow = false;
    this.group.add(
      this.solid.mesh(`${name}_Obra`, material()),
      this.signs.mesh(`${name}_Retols`, material({ map: signSheet() })),
      this.stone.mesh(`${name}_Pedra`, material({ map: masonry(2.4, 9, 0.4, ['#8a6a4c', '#7a5c42', '#9b7b5a', '#6d533d', '#a08465'], '#5a4636') })),
      this.tile.mesh(`${name}_Rajola`, material({ map: masonry(2, 10, 0.2, ['#c98a4a', '#c07f41', '#d29655', '#b97a3e'], '#94643a') })),
      this.metal.mesh(`${name}_Xapa`, material({ map: claddingTexture() })),
      thin
    );
    scene.add(this.group);
  }

  private ground(at: Along, m: number): number {
    return this.loader.getGroundHeight(...at(m, 0.8));
  }

  private sign(id: Sign, a: Point, b: Point, low: number, high: number): void {
    const { row, width } = SIGNS[id];
    const u = (width - 2) / SHEET_W;
    const [bottom, top] = [1 - ((row + 1) * ROW - 2) / SHEET_H, 1 - (row * ROW + 2) / SHEET_H];
    this.signs.quad([corner(a, low), corner(b, low), corner(b, high), corner(a, high)], [[0.002, bottom], [u, bottom], [u, top], [0.002, top]]);
  }

  private textured(kind: Faces, a: Point, b: Point, low: number, high: number, tint = 0xffffff): void {
    const length = distance(a, b);
    kind.quad([corner(a, low), corner(b, low), corner(b, high), corner(a, high)], [[0, low], [length, low], [length, high], [0, high]], tint);
  }

  /** Planta baixa i un pis de color beix rosat, amb la franja groga que dobla el xamfrà. */
  private addPostOffice(): void {
    const { loader, solid } = this;
    const antoni: [Point, Point] = [CORREUS[0], CORREUS[1]];
    const chamfer: [Point, Point] = [CORREUS[1], CORREUS[2]];
    const pere: [Point, Point] = [CORREUS[2], CORREUS[3]];
    const ground = this.ground(alongWall(antoni), 16);
    const top = 7;
    // Per sobre del terrat, les parets són de les cases del costat
    loader.removeFalseBuilding(offsetRing(CORREUS, 0.7), ground + 9);
    const roof = THREE.ShapeUtils.triangulateShape(CORREUS.map(([x, z]) => new THREE.Vector2(x, z)), []);
    for (const face of roof) {
      const [a, b, c] = face.map((i) => corner(CORREUS[i], ground + top));
      // Els triangles poden venir en els dos sentits: la cara bona mira amunt
      const up = (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]) < 0;
      if (up) solid.quad([a, b, c, c], undefined, 0xb9b1a4);
      else solid.quad([a, c, b, b], undefined, 0xb9b1a4);
    }
    CORREUS.forEach((p, i) => {
      if (i > 2) solid.wall(p, CORREUS[(i + 1) % CORREUS.length], ground - 1.5, ground + top, CORREUS_WALL);
    });

    const length = distance(...antoni);
    const door = length - 12;
    const shop: Opening[] = [0, 1, 2, 3, 4, 5].map((k) => ({ from: 0.5 + k * 3.05, width: 2.75, low: 0.35, height: 2.5, frame: ALU, glass: GREENISH }));
    const upper = [1.6, 6, 10.4, 14.8, 19.2, 23.6, 27.6].map((from) => ({ from, width: 1.7, low: 4.85, height: 1.15, ...GREY_BLIND }));
    const house = { low: 0, top, tint: CORREUS_WALL, ground };
    addHouseFront(loader, {
      ...house, front: asPlan(antoni),
      openings: [...shop, ...upper, { from: door, width: 1.5, low: 0.1, height: 2.6, frame: 0x7f8485, glass: 0x5d676a }, { from: door + 4.6, width: 2.5, low: 1, height: 1.6, frame: 0xc4c7c6 }],
    }, solid, this.thin);
    addHouseFront(loader, { ...house, front: asPlan(chamfer) }, solid, this.thin);
    addHouseFront(loader, {
      ...house, front: asPlan(pere),
      openings: [1.2, 3.4, 5.6].flatMap((from) => [{ from, width: 0.8, low: 1, height: 1.5, frame: 0xc4c7c6 }, { from: from - 0.1, width: 1, low: 4.9, height: 1.05, ...GREY_BLIND }]),
    }, solid, this.thin);

    // Franja volada: d'alumini fins a la porta i groga fins al final de Sant Pere
    const out = 0.6;
    const [low, high] = [ground + 3.1, ground + 3.8];
    const front = alongWall(antoni);
    solid.box(front(0, out), front(door, out), out, low, high, ALU);
    const elbow = (p: [Point, Point], q: [Point, Point]): Point => {
      // Trobada de les dues cares volades, perquè el groc no quedi obert a la cantonada
      const [n1, n2] = [outward(...p), outward(...q)];
      const k = out / (1 + n1[0] * n2[0] + n1[1] * n2[1]);
      return [p[1][0] + (n1[0] + n2[0]) * k, p[1][1] + (n1[1] + n2[1]) * k];
    };
    const line = [front(door, out), elbow(antoni, chamfer), elbow(chamfer, pere), alongWall(pere)(distance(...pere), out)];
    const inner = [front(door), antoni[1], chamfer[1], pere[1]];
    for (let i = 0; i < 3; i += 1) {
      const [a, b] = [line[i], line[i + 1]];
      solid.wall(a, b, low, high, 0xffcd00);
      solid.wall(a, b, low - 0.12, low, BLUE);
      solid.quad([corner(a, high), corner(b, high), corner(inner[i + 1], high), corner(inner[i], high)], undefined, 0xe0b400);
      solid.quad([corner(inner[i], low - 0.12), corner(inner[i + 1], low - 0.12), corner(b, low - 0.12), corner(a, low - 0.12)], undefined, 0xb9b1a4);
      const n = outward(a, b);
      const span = distance(a, b);
      const count = Math.max(1, Math.floor(span / 3));
      const wide = ((high - low) * SIGNS.correus.width) / ROW;
      for (let k = 0; k < count; k += 1) {
        const middle = ((k + 0.5) * span) / count;
        const [p, q] = [middle - wide / 2, middle + wide / 2].map((m) => shift(lerp(a, b, m / span), n, 0.012));
        this.sign('correus', p, q, low, high);
      }
    }
    solid.wall(inner[3], line[3], low - 0.12, high, 0xffcd00);

    // Mitgera de xapa vermella de la casa alta del darrere
    this.textured(this.metal, [315.15, -261.72], [307.45, -257.92], ground + 6.9, ground + 15.6, 0xa04438);
  }

  /** Casa beix de balcons ocres, amb l'altell envidrat i el Wocka's als baixos. */
  private addWockas(): void {
    const { loader, solid, thin } = this;
    const at = alongWall(WOCKAS);
    const ground = this.ground(at, 13);
    const [beige, ochre] = [0xdccbae, 0xb9803f];
    const [left, right] = [11, 15];
    const floors = [5.9, 8.75, 11.6, 14.45];
    const spans: [number, number][] = [[1.2, 9.4], [11.6, 20.6], [22.8, 31.2]];
    const windows = spans.flatMap(([from, to]) => {
      const step = (to - from) / 3;
      return floors.flatMap((low, f) => [0, 1, 2].map((k) => ({ from: from + step * k + 0.5, width: step - 1, low, height: 2.15, shut: (f + k) % 3 === 0 ? 0.6 : 0.15, blind: 0xe6dcc6 })));
    });
    const mezzanine: Opening[] = Array.from({ length: 12 }, (_, k) => ({ from: 0.4 + k * 2.66, width: 2.4, low: 3.55, height: 1.85, frame: 0x8b8a84, glass: 0x5b6a70 }));
    const others: Opening[] = [0.6, 4, 7.4, 18.6, 22, 25.4, 28.8].map((from) => ({ from, width: 3, low: 0.3, height: 2.6, frame: 0x6d6a64, glass: 0x4b555a }));
    addHouseFront(loader, {
      front: asPlan(WOCKAS), low: 0, top: 17.6, tint: beige, ground,
      openings: [...windows, ...mezzanine, ...others],
      balconies: floors.flatMap((floor) => spans.map(([from, to]) => ({ from, to, floor, out: 1, rail: 'solid' as const, tint: ochre }))),
      bands: [{ at: 3.1, height: 0.35, tint: 0xcdbfa6 }, { at: 5.45, height: 0.3, tint: 0xcdbfa6 }],
    }, solid, thin);
    addHouseFront(loader, { front: asPlan(WOCKAS_CORNER), low: 0, top: 17.6, tint: beige, ground, openings: floors.map((low) => ({ from: 0.6, width: 1.2, low, height: 2.15, shut: 0.3 })) }, solid, thin);
    // Barana blava sobre l'ampit
    for (const floor of floors) {
      for (const [from, to] of spans) {
        const y = ground + floor;
        for (const h of [1.12, 1.26]) thin.wall(at(from + 0.04, 0.96), at(to - 0.04, 0.96), y + h, y + h + 0.05, 0x3f6fa8);
        for (let m = from + 0.1; m < to; m += 1.45) thin.wall(at(m, 0.96), at(m + 0.05, 0.96), y + 1, y + 1.3, 0x3f6fa8);
      }
    }

    // El local: dos trams entre pilars de pedra clara, taronja per dins
    const y = ground;
    for (const m of [left - 0.45, right]) solid.box(at(m, 0.12), at(m + 0.45, 0.12), 0.12, y - 0.6, y + 3.1, 0xd9d0bd);
    solid.wall(at(left, 0.03), at(right, 0.03), y - 0.6, y + 3.1, 0xd9772c);
    for (const m of [left + 0.12, left + 2.08]) {
      this.textured(this.tile, at(m, 0.05), at(m + 1.8, 0.05), y - 0.6, y + 0.75, 0xe09a78);
      solid.wall(at(m, 0.05), at(m + 1.8, 0.05), y + 0.75, y + 2.6, 0x2f2622);
      solid.wall(at(m + 0.1, 0.06), at(m + 0.86, 0.06), y + 0.85, y + 2.5, 0x8f5a2e);
      solid.wall(at(m + 0.94, 0.06), at(m + 1.7, 0.06), y + 0.85, y + 2.5, 0x8f5a2e);
    }
    solid.box(at(left + 1.92, 0.1), at(left + 2.08, 0.1), 0.1, y - 0.6, y + 2.6, 0x2f2622);
    // Tendal blanc amb els noms al faldó
    const [from, to, out] = [left - 1, right + 1, 1.7];
    thin.quad([corner(at(from, out), y + 2.75), corner(at(to, out), y + 2.75), corner(at(to, 0.06), y + 3.15), corner(at(from, 0.06), y + 3.15)], undefined, 0xf1eee6);
    thin.wall(at(from, out), at(to, out), y + 2.4, y + 2.75, 0xf1eee6);
    this.sign('wockas', at(13 - 1.5, out + 0.012), at(13 + 1.5, out + 0.012), y + 2.39, y + 2.76);
    // Rètol de bandera a l'esquerra i tendal vertical blau a la dreta
    const flag: [Point, Point] = [at(left - 1.3, 0.95), at(left - 1.3, 0.15)];
    solid.box(...flag, 0.1, y + 3.6, y + 4.4, 0x1d1b1a);
    this.sign('flag', shift(flag[0], outward(...flag), 0.012), shift(flag[1], outward(...flag), 0.012), y + 3.6, y + 4.4);
    const back: [Point, Point] = [shift(flag[1], outward(...flag), -0.112), shift(flag[0], outward(...flag), -0.112)];
    this.sign('flag', ...back, y + 3.6, y + 4.4);
    thin.wall(at(right + 1.1, 0.5), at(right + 3.2, 0.5), y + 0.5, y + 2.9, 0x2f5f9e);

    // Terrassa: tres taules amb cadires blaves i la pissarra
    for (const m of [left - 0.2, left + 2, left + 4.2]) {
      const seat = (dm: number, off: number, size: number, low: number, high: number, tint: number) =>
        solid.box(at(m + dm - size / 2, off + size / 2), at(m + dm + size / 2, off + size / 2), size, y + low, y + high, tint);
      seat(0, 1.15, 0.7, 0.71, 0.75, 0xb9bdbf);
      seat(0, 1.15, 0.07, 0, 0.71, 0x8d9294);
      for (const side of [-0.65, 0.65]) {
        seat(side, 1.15, 0.42, 0.42, 0.47, 0x2f63a8);
        for (const leg of [-0.17, 0.17]) seat(side + leg, 1.15, 0.04, 0, 0.42, 0x8d9294);
        solid.box(at(m + side * 1.3 - 0.02, 1.36), at(m + side * 1.3 + 0.02, 1.36), 0.42, y + 0.47, y + 0.86, 0x2f63a8);
      }
      loader.addSolidFootprint([at(m - 0.85, 1.5), at(m + 0.85, 1.5), at(m + 0.85, 0.75), at(m - 0.85, 0.75)]);
    }
    const slate: [Point, Point] = [at(right + 0.55, 0.62), at(right + 1.05, 0.62)];
    solid.box(...slate, 0.08, y, y + 0.95, 0x6b4a32);
    this.sign('slate', shift(slate[0], outward(...slate), 0.012), shift(slate[1], outward(...slate), 0.012), y + 0.3, y + 0.9);
  }

  /** Paret de pedra marró, ràfec de teula, persiana grisa i balcó de forja a sobre. */
  private addMacanudo(): void {
    const { solid, thin } = this;
    const at = alongWall(MACANUDO);
    const [from, to] = [16, 23.6];
    const y = Math.max(this.ground(at, from), this.ground(at, to));
    this.stoneFront(this.stone, at, from, to, y - 0.6, y + 3.6);
    for (const [a, b] of [[17, 19.6], [20.6, 22.8]]) {
      solid.wall(at(a - 0.08, 0.13), at(b + 0.08, 0.13), y, y + 2.45, 0x3b3029);
      for (let h = 0.05; h < 2.35; h += 0.12) solid.wall(at(a, 0.14), at(b, 0.14), y + h, y + h + 0.1, 0x9b9c99);
    }
    this.sign('macanudo', at(18.4, 0.14), at(21.4, 0.14), y + 2.62, y + 3.22);
    thin.quad([corner(at(from, 0.75), y + 3.45), corner(at(to, 0.75), y + 3.45), corner(at(to, 0.05), y + 3.85), corner(at(from, 0.05), y + 3.85)], undefined, 0xb8684a);
    thin.wall(at(from, 0.75), at(to, 0.75), y + 3.36, y + 3.46, 0x9c5439);
    this.ironBalcony(at, 18.2, 21.6, y + 3.95);
  }

  private stoneFront(kind: Faces, at: Along, from: number, to: number, low: number, high: number): void {
    this.textured(kind, at(from, 0.12), at(to, 0.12), low, high);
    this.textured(kind, at(from, 0), at(from, 0.12), low, high);
    this.textured(kind, at(to, 0.12), at(to, 0), low, high);
  }

  private ironBalcony(at: Along, from: number, to: number, y: number): void {
    const iron = 0x2f3133;
    this.solid.box(at(from, 0.7), at(to, 0.7), 0.7, y - 0.12, y, 0xcbbd9f);
    const line = [at(from + 0.04, 0), at(from + 0.04, 0.66), at(to - 0.04, 0.66), at(to - 0.04, 0)];
    for (let i = 0; i < 3; i += 1) {
      const [p, q] = [line[i], line[i + 1]];
      for (const h of [0.06, 0.96]) this.thin.wall(p, q, y + h, y + h + 0.04, iron);
      const count = Math.round(distance(p, q) / 0.13);
      for (let k = 0; k < count; k += 1) this.thin.wall(lerp(p, q, k / count), lerp(p, q, (k + 0.16) / count), y + 0.06, y + 1, iron);
    }
  }

  /** Rajola ocre, rètol granat i la llibreria oberta amb prestatges vermells. */
  private addLlopa(): void {
    const { solid } = this;
    const at = alongWall(LLOPA);
    const [from, to] = [0.2, 4.8];
    const y = Math.max(this.ground(at, from), this.ground(at, to));
    this.stoneFront(this.tile, at, from, to, y - 0.6, y + 3.5);
    solid.wall(at(0.7, 0.13), at(4.3, 0.13), y, y + 2.55, 0x4a2c24);
    // Prestatges plens de llibres, a banda i banda de la porta
    const spines = [0xd8c7a0, 0x3f6f8f, 0xc24a3a, 0x6f8f4f, 0xe0b050, 0x7a4a6f, 0xf0ece0];
    for (const start of [0.8, 3.05]) {
      for (let shelf = 0; shelf < 5; shelf += 1) {
        const h = y + 0.25 + shelf * 0.44;
        solid.wall(at(start, 0.145), at(start + 1.15, 0.145), h, h + 0.05, 0xb5262b);
        for (let k = 0; k < 14; k += 1) solid.wall(at(start + 0.02 + k * 0.08, 0.14), at(start + 0.09 + k * 0.08, 0.14), h + 0.05, h + 0.27 + ((k * 7 + shelf * 3) % 5) * 0.02, spines[(k * 3 + shelf * 2) % spines.length]);
      }
    }
    solid.wall(at(2.1, 0.14), at(2.9, 0.14), y, y + 2.4, 0x6a5a4a);
    this.sign('llopa', at(0.7, 0.14), at(4.3, 0.14), y + 2.72, y + 3.32);
  }

  /** Cantonada corba de pedra beix, amb la cornisa sobre mènsules i la porta d'arc. Els pisos queden com eren. */
  private addSauleda(): void {
    const { solid, thin } = this;
    const [joan, bruguera] = [alongWall(SAULEDA_JOAN), alongWall(SAULEDA_BRUGUERA)];
    const [face, joanEnd, brugueraEnd] = [0.14, distance(...SAULEDA_JOAN), 6.4];
    // Punt on es trobarien les dues façanes sense xamfrà
    const [a, b] = [joan(0, face), joan(joanEnd, face)];
    const [c, d] = [bruguera(0, face), bruguera(brugueraEnd, face)];
    const [ux, uz, vx, vz] = [b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]];
    const t = ((c[0] - a[0]) * vz - (c[1] - a[1]) * vx) / (ux * vz - uz * vx);
    const tip: Point = [a[0] + ux * t, a[1] + uz * t];
    const [start, end] = [lerp(tip, a, 2 / distance(tip, a)), lerp(tip, d, 2 / distance(tip, d))];
    const line: Point[] = [joan(joanEnd - 6.5, face)];
    for (let i = 0; i <= 10; i += 1) line.push(lerp(lerp(start, tip, i / 10), lerp(tip, end, i / 10), i / 10));
    this.loader.addSolidFootprint(line.slice(1));
    line.push(d);

    const y = Math.max(...line.map(([x, z]) => this.loader.getGroundHeight(x, z)));
    const [stone, trim] = [0xdccaa8, 0xcdb991];
    for (let i = 0; i + 1 < line.length; i += 1) {
      const [p, q] = [line[i], line[i + 1]];
      solid.wall(p, q, y - 0.6, y + 3.6, stone);
      const n = outward(p, q);
      // Sòcol i junts de carreu
      solid.wall(shift(p, n, 0.03), shift(q, n, 0.03), y - 0.6, y + 0.55, trim);
      for (const h of [1.1, 1.65, 2.2, 2.75]) solid.wall(shift(p, n, 0.008), shift(q, n, 0.008), y + h, y + h + 0.025, 0xb39f78);
      solid.box(shift(p, n, 0.45), shift(q, n, 0.45), 0.6, y + 3.6, y + 3.85, 0xe4d6b8);
      const corbels = Math.max(1, Math.round(distance(p, q) / 0.9));
      for (let k = 0; k < corbels; k += 1) {
        const m = shift(lerp(p, q, (k + 0.5) / corbels), n, 0.32);
        const [ex, ez] = [(q[0] - p[0]) / distance(p, q) * 0.07, (q[1] - p[1]) / distance(p, q) * 0.07];
        solid.box([m[0] - ex, m[1] - ez], [m[0] + ex, m[1] + ez], 0.32, y + 3.3, y + 3.6, trim);
      }
    }
    // Tapes dels extrems, fins a la façana
    solid.wall(joan(joanEnd - 6.5), line[0], y - 0.6, y + 3.85, stone);
    solid.wall(d, bruguera(brugueraEnd), y - 0.6, y + 3.85, stone);

    const arch = (at: Along, middle: number, width: number, low: number, spring: number) => {
      const r = width / 2;
      for (const [grow, off, tint] of [[0.16, 0.02, trim], [0, 0.035, 0x40332a]]) {
        const [w, o] = [r + grow, face + off];
        solid.wall(at(middle - w, o), at(middle + w, o), y + low, y + spring, tint);
        for (let k = 0; k < 10; k += 1) {
          const [h1, h2] = [k, k + 1].map((i) => (i * Math.PI) / 10);
          const [p, q] = [h2, h1].map((h) => corner(at(middle + Math.cos(h) * w, o), y + spring + Math.sin(h) * w));
          const centre = corner(at(middle, o), y + spring);
          solid.quad([centre, q, p, p], undefined, tint);
        }
      }
      // Reixa
      for (let m = -r + 0.1; m < r; m += 0.14) thin.wall(at(middle + m, face + 0.05), at(middle + m + 0.025, face + 0.05), y + low, y + spring + Math.sqrt(Math.max(0, r * r - m * m)), 0x1f1c1a);
    };
    arch(joan, joanEnd - 4.6, 1.5, 0.05, 1.75);
    arch(bruguera, 4.4, 1.5, 0.75, 1.75);
    this.sign('sauleda', joan(joanEnd - 6, face + 0.03), joan(joanEnd - 3.2, face + 0.03), y + 2.68, y + 3.24);
    this.sign('sauleda', bruguera(3, face + 0.03), bruguera(5.8, face + 0.03), y + 2.68, y + 3.24);
  }
}
