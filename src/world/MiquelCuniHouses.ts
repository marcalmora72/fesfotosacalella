import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';
import { masonry, wornRender } from './CarPark';
import { claddingTexture, corner, distance, Faces, lerp, outward, shift } from './FacadeFaces';
import { toWorld, type Point } from './MarketCarParkPlan';

/**
 * Cases que envolten l'aparcament de Miquel Cuní, amb les mitgeres que s'hi veuen: la casa de Sant Jaume amb
 * l'arrebossat escrostonat i el tros granat, la del capcer corbat de Sant Josep, i al fons la paret de planxa
 * beix esglaonada sobre maó blanc i la de maó vist de darrere del mur granat.
 *
 * Planta: Catastro INSPIRE, parts 4380-4382, 4385 i 4486-4489. Alçades i trams, amidats sobre sis vistes de carrer
 * de 2022 i 2025 (±0,5 m).
 * PROVISIONAL: teulades, façanes de Sant Josep (obertures a ull) i tot el que no es veu des de l'aparcament.
 */

/** Alçada `h` a `m` metres del principi de l'aresta. */
type Profile = [m: number, h: number][];
type Surface = 'solid' | 'worn' | 'ribbed' | 'brick' | 'pale';
interface Opening { from: number; width: number; low: number; height: number; shut?: number; frame?: number; blind?: number }

const CREAM = 0xf0dcc4;
const RED = 0xc98588;
const SHEET = 0xffefd0;
const TILE = 0xb0623f;
const WHITE = 0xebe7df;

/** Vora de l'aparcament a la banda de mar, del carrer de Miquel Cuní cap a llevant. */
const SEA_LINE = [[74.1, 162.2], [103.3, 181.7]];

export class MiquelCuniHouses {
  readonly group = new THREE.Group();
  private readonly faces: Record<Surface, Faces> = {
    solid: new Faces(), worn: new Faces(), ribbed: new Faces(), brick: new Faces(), pale: new Faces(),
  };

  constructor(
    scene: THREE.Scene,
    private readonly loader: CalellaLoader
  ) {
    this.group.name = 'Calella_Cases_Miquel_Cuni';
    this.addNorthHouse();
    this.addGableHouse();
    this.addSeaWall();
    const materials: Record<Surface, THREE.MeshStandardMaterialParameters> = {
      solid: {},
      worn: { map: wornRender() },
      ribbed: { map: claddingTexture(), roughness: 0.75 },
      brick: { map: masonry(1.8, 24, 0.3, ['#a5674c', '#94573f', '#b67a5d', '#c08c70', '#8a4f3a', '#ad7355'], '#a08a78') },
      pale: { map: masonry(2.1, 24, 0.3, ['#d9d0c0', '#cfc5b4', '#e2dacb', '#c6bba9', '#d5cbb9'], '#a79a87') },
    };
    for (const key of Object.keys(this.faces) as Surface[]) {
      this.group.add(this.faces[key].mesh(`${this.group.name}_${key}`, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, ...materials[key] })));
    }
    scene.add(this.group);
  }

  /** Paret amb la textura en metres; `low` i `high` poden canviar d'un extrem a l'altre. */
  private panel(kind: Surface, a: Point, b: Point, low: [number, number], high: [number, number], tint: number, start = 0): void {
    const end = start + distance(a, b);
    // La planxa fa peces de 3 m d'alt; la resta de textures ja venen en metres
    const v = (h: number) => (kind === 'ribbed' ? h / 3 : h);
    this.faces[kind].quad(
      [corner(a, low[0]), corner(b, low[1]), corner(b, high[1]), corner(a, high[0])],
      [[start, v(low[0])], [end, v(low[1])], [end, v(high[1])], [start, v(high[0])]],
      tint
    );
  }

  /** Cos amb el capdamunt segons un perfil: `a`-`b` és la cara de davant, d'esquerra a dreta vista des de fora. */
  private body(kind: Surface, a: Point, b: Point, depth: number, ground: number, profile: Profile, tint: number, roof: number): void {
    const n = outward(a, b);
    const length = distance(a, b);
    const at = (m: number, off: number): Point => shift(lerp(a, b, m / length), n, off);
    const low = ground - 1.2;
    for (let i = 0; i + 1 < profile.length; i += 1) {
      const [[m, h], [m2, h2]] = [profile[i], profile[i + 1]];
      if (m2 <= m) {
        // Esglaó cap avall: la paret que queda entre les dues cobertes
        if (h2 < h) this.panel(kind, at(m, 0), at(m, -depth), [ground + h2, ground + h2], [ground + h, ground + h], tint);
        continue;
      }
      this.panel(kind, at(m, 0), at(m2, 0), [low, low], [ground + h, ground + h2], tint, m);
      this.panel('solid', at(m2, -depth), at(m, -depth), [low, low], [ground + h2, ground + h], CREAM);
      this.faces.solid.quad([corner(at(m, 0), ground + h), corner(at(m2, 0), ground + h2), corner(at(m2, -depth), ground + h2), corner(at(m, -depth), ground + h)], undefined, roof);
    }
    const [first, last] = [profile[0], profile[profile.length - 1]];
    this.panel(kind, at(first[0], -depth), at(first[0], 0), [low, low], [ground + first[1], ground + first[1]], tint);
    this.panel(kind, at(last[0], 0), at(last[0], -depth), [low, low], [ground + last[1], ground + last[1]], tint);
    this.loader.addSolidFootprint([at(first[0], 0), at(last[0], 0), at(last[0], -depth), at(first[0], -depth)]);
  }

  private openings(a: Point, b: Point, ground: number, list: Opening[]): void {
    const n = outward(a, b);
    const length = distance(a, b);
    for (const { from, width, low, height, shut = 0, frame = 0xf1eee7, blind = 0xddd6c6 } of list) {
      const part = (m: number, w: number, h: number, tall: number, off: number, tint: number) =>
        this.faces.solid.wall(shift(lerp(a, b, m / length), n, off), shift(lerp(a, b, (m + w) / length), n, off), ground + h, ground + h + tall, tint);
      part(from - 0.12, width + 0.24, low - 0.1, height + 0.22, 0.03, frame);
      part(from, width, low, height, 0.045, 0x46545f);
      part(from + width / 2 - 0.03, 0.06, low, height, 0.055, frame);
      if (shut) part(from, width, low + height * (1 - shut), height * shut, 0.06, blind);
    }
  }

  /** Casa de Sant Jaume: terrat baix amb gelosia, tros granat i la mitgera escrostonada fins a Sant Josep. */
  private addNorthHouse(): void {
    for (const polygon of [
      [[93.1, 217.8], [92.2, 219.5], [94.5, 220.9], [93.3, 223.2], [96.7, 225.2], [98.9, 221.3]],
      [[98.3, 220.9], [96.1, 224.8], [107.4, 231.6], [109.6, 227.7]],
      [[109, 227.3], [106.8, 231.2], [108.9, 232.5], [111.1, 228.5]],
    ]) this.loader.removeFalseBuilding(polygon.map(toWorld));
    const [a, b] = [[93.3, 218.3], [110.6, 228.6]].map(toWorld);
    const n = outward(a, b);
    const length = distance(a, b);
    const at = (m: number, off = 0): Point => shift(lerp(a, b, m / length), n, off);
    const ground = this.loader.getGroundHeight(...at(10));

    this.body('worn', at(0), at(6), 5, ground, [[0, 3.1], [6, 3.1]], CREAM, 0xb98a6c);
    // Barana de gelosia del terrat
    for (let m = 0.1; m < 2.4; m += 0.23) {
      this.faces.solid.box(at(m, -0.05), at(m + 0.07, -0.05), 0.08, ground + 3.1, ground + 3.95, 0x9c7f66);
    }
    for (const h of [3.3, 3.6, 3.9]) this.faces.solid.box(at(0.05, -0.05), at(2.5, -0.05), 0.08, ground + h, ground + h + 0.07, 0x9c7f66);
    this.body('worn', at(2.5, 0.04), at(6, 0.04), 0.35, ground, [[0, 6.4], [3.5, 6.5]], RED, RED);

    const top: Profile = [[6, 10.3], [19.2, 10.3], [19.2, 8.9], [length, 8.2]];
    const main: Profile = top.map(([m, h]) => [m - 6, h]);
    this.body('solid', at(6), at(length), 4.1, ground, main, 0xe6d0b6, TILE);
    // Sota la línia de la teulada de la casa que hi havia adossada, l'arrebossat està escrostonat
    const old: Profile = [[6, 6.4], [9, 6.9], [15.3, 9.1], [18.8, 8.9], [length, 7.9]];
    for (let i = 0; i + 1 < old.length; i += 1) {
      const [[m, h], [m2, h2]] = [old[i], old[i + 1]];
      this.panel('worn', at(m, 0.03), at(m2, 0.03), [ground - 0.8, ground - 0.8], [ground + h, ground + h2], 0xf6e6d0, m);
    }
    for (const m of [11, 15.3]) this.panel('worn', at(m, 0.05), at(m + 0.45, 0.05), [ground - 0.8, ground - 0.8], [ground + 7.5, ground + 7.6], 0xdcc3a6, m);
    this.faces.solid.box(at(8.2, -0.6), at(8.9, -0.6), 0.6, ground + 10.3, ground + 11.2, 0xb79a80);
    this.faces.solid.box(at(9.2, -0.6), at(10.3, -0.6), 0.6, ground + 10.3, ground + 10.9, 0xc9b49c);

    // Cara de ponent, sobre el terrat
    const [w1, w2] = [at(6, -4.1), at(6)];
    this.openings(w1, w2, ground, [{ from: 1.2, width: 1.7, low: 6.9, height: 1.5, shut: 1, blind: 0xbfb8a8 }]);
    // Façana de Sant Josep
    this.openings(at(length), at(length, -4.1), ground, [
      { from: 0.7, width: 0.9, low: 4.6, height: 1.6, shut: 0.4 }, { from: 2.4, width: 0.9, low: 4.6, height: 1.6 },
      { from: 0.7, width: 0.9, low: 1.1, height: 1.6 }, { from: 2.3, width: 1.1, low: 0, height: 2.5, shut: 1, blind: 0x6f5a48 },
    ]);
  }

  /** Casa del capcer corbat, amb el brancal granat i la resta de paret esbocinada de la cantonada. */
  private addGableHouse(): void {
    this.loader.removeFalseBuilding([[105.2, 206.7], [118.6, 214.7], [121.8, 209.1], [108.5, 201.1]].map(toWorld));
    const [a, b] = [[118.5, 214.1], [105.8, 206.6]].map(toWorld);
    const n = outward(a, b);
    const length = distance(a, b);
    const at = (m: number, off = 0): Point => shift(lerp(a, b, m / length), n, off);
    const ground = this.loader.getGroundHeight(...at(7));
    this.body('worn', a, b, 5.7, ground, [[0, 9.7], [1.2, 10.8], [3.3, 11.9], [6.2, 12.6], [9.8, 13], [12.6, 12.9], [length, 12.2]], 0xf6e2c8, TILE);
    // Pilars que marquen la paret
    for (const [m, h] of [[3.4, 11.7], [6.6, 12.4], [10, 12.8]]) this.panel('worn', at(m, 0.05), at(m + 0.35, 0.05), [ground - 0.8, ground - 0.8], [ground + h, ground + h], 0xdcc3a6, m);
    this.body('worn', at(length - 0.8, 0.25), at(length + 0.1, 0.25), 0.6, ground, [[0, 10.6], [0.9, 10.2]], RED, RED);
    this.body('worn', at(0, 1.1), at(0.9, 1.1), 1.1, ground, [[0, 5.4], [0.5, 4.9], [0.9, 3.6]], 0xe2c8aa, 0xc9ad90);

    // Façana blanca de Sant Josep: porta marró, finestra amb reixa i balcó
    const [s, e] = [at(0, -5.7), at(0)];
    const face = outward(s, e);
    this.faces.solid.wall(shift(s, face, 0.02), shift(e, face, 0.02), ground - 1, ground + 9.2, WHITE);
    this.faces.solid.box(shift(s, face, 0.22), shift(e, face, 0.22), 0.3, ground + 9.1, ground + 9.4, 0xd9d2c4);
    const wood = { frame: 0x9c7a58, blind: 0x5d4433 };
    this.openings(shift(s, face, 0.02), shift(e, face, 0.02), ground, [
      { from: 0.7, width: 1.1, low: 0, height: 3.2, shut: 1, ...wood }, { from: 3, width: 1.4, low: 0.8, height: 2.9, frame: 0x8b7a68 },
      { from: 0.8, width: 1, low: 4.9, height: 2.5, shut: 0.7, blind: WHITE }, { from: 3.1, width: 0.95, low: 6, height: 1.7, ...wood, blind: WHITE, shut: 0.5 },
    ]);
    const [l, r] = [lerp(s, e, 0.5 / 5.7), lerp(s, e, 2.1 / 5.7)].map((p) => shift(p, face, 0.75));
    this.faces.solid.box(l, r, 0.75, ground + 4.7, ground + 4.88, 0xd9d2c4);
    for (let k = 0; k <= 11; k += 1) {
      const p = lerp(l, r, k / 11.5);
      this.faces.solid.box(p, lerp(l, r, (k + 0.18) / 11.5), 0.03, ground + 4.88, ground + 5.85, 0x3a3e42);
    }
    this.faces.solid.box(l, r, 0.05, ground + 5.8, ground + 5.88, 0x3a3e42);
  }

  /** Fons de mar: planxa beix esglaonada sobre paret crema i maó blanc, i la de maó vist de darrere del mur granat. */
  private addSeaWall(): void {
    const [a, b] = SEA_LINE.map(toWorld);
    const length = distance(a, b);
    // L'aresta va de ponent a llevant; vista des de l'aparcament, l'esquerra és llevant
    const inward = outward(b, a);
    const at = (s: number, off = 0): Point => shift(lerp(a, b, s / length), inward, off);
    this.loader.removeFalseBuilding([at(-0.6, 1.2), at(23.4, 1.2), at(23.4, -1.35), at(12, -0.85), at(-0.6, -0.4)]);
    const ground = this.loader.getGroundHeight(...at(12, 1));
    const front = 0.05;
    const piece = (kind: Surface, s1: number, s2: number, low: number, high: number, tint: number, off = front) =>
      this.panel(kind, at(s2, off), at(s1, off), [ground + low, ground + low], [ground + high, ground + high], tint, -s2);

    // Planxa, amb dos cossos més alts, i els muntants
    for (const [s1, s2, low, high] of [[0, 6.3, 5, 10.6], [6.3, 11.6, 5, 12.8], [11.6, 18, 6.5, 10.6], [18, 23.2, 6.5, 12.5]]) {
      this.faces.solid.box(at(s2, front - 0.02), at(s1, front - 0.02), 1.6, ground + low, ground + high, 0xd9c9a8);
      piece('ribbed', s1, s2, low, high, SHEET);
    }
    for (const [s, low, high] of [[0.05, 5, 10.6], [6.1, 5, 11], [11.6, 5, 11], [17.4, 6.5, 10.6]]) {
      this.faces.solid.box(at(s + 0.35, 0.17), at(s, 0.17), 0.15, ground + low, ground + high, 0xd6c6a6);
    }
    piece('solid', 7.7, 10.5, 5.6, 7.5, 0xe6d3b9, 0.08);
    // Part baixa
    piece('worn', 0, 4.2, -1, 4.3, RED);
    piece('pale', 4.2, 11.8, -1, 4.6, 0xffffff);
    piece('worn', 11.8, 23.2, -1, 6.5, CREAM);
    piece('worn', 0, 11.8, 4.3, 5, 0xe2c8aa, 0.07);
    this.faces.solid.box(at(22.2, 0.25), at(11.7, 0.25), 0.14, ground + 6.45, ground + 6.6, 0x7f97a3);
    this.loader.addSolidFootprint([at(0, front), at(23.2, front), at(23.2, -1.4), at(0, -1.4)]);

    // Maó vist
    for (const [s1, s2, high] of [[23.2, 26.4, 7.3], [26.4, 34.8, 5.8]]) {
      const [l, r] = [at(s2, -0.2), at(s1, -0.2)];
      this.body('brick', l, r, 0.4, ground, [[0, high], [s2 - s1, high]], 0xffffff, 0xa8705a);
    }
  }
}
