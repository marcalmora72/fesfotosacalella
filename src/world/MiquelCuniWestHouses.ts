import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';
import { masonry } from './CarPark';
import { offsetRing, corner, distance, Faces, lerp, outward, shift } from './FacadeFaces';
import { addHouseFront, doors, type Balcony, type HouseFront, type Opening } from './HouseFront';
import { toWorld, type Point } from './MarketCarParkPlan';

/**
 * Vorera de ponent del carrer de Miquel Cuní, davant de l'aparcament: el bloc de maó que fa cantonada amb Sant
 * Jaume, la caseta blanca i blava, la casa estreta amb tribuna, la crema de sòcol fosc i la de balcons granats.
 *
 * Planta: Catastro INSPIRE, parts 3774-3775, 3779, 3781-3783, 3785 i 3787. Alçades i obertures, amidades sobre
 * cinc vistes de carrer de 2022, 2023 i 2025 (±0,4 m). La caseta era groga el 2022; s'ha seguit el 2023.
 * PROVISIONAL: teulades, façanes de darrere, el terç de ponent del bloc de maó (repeteix la resta) i la inclinació
 * exacta del xamfrà. Els rètols són franges sense text.
 */

const BRICK = 0xffffff;
const CONCRETE = 0xe2dccf;
const DARK = 0x4a5560;
const SHOP = { frame: 0x3d4650, glass: 0x35424d };
const TILE = 0xb8684a;
const BLUE = 0x3f62b0;
const GARNET = 0xb0686c;
const PARTY = 0xe6cdb6;

/** Façanes dels dos carrers, d'esquerra a dreta vistes des de fora. */
const CUNI = [[58.1, 177.8], [43.5, 200.6]];
const JAUME = [[43.5, 200.6], [-7.3, 168]];
const SMALL = [[72.7, 155], [58.1, 177.8]];
const BLOCK = [[58.1, 177.8], [43.5, 200.6], [-7.3, 168], [4.4, 151.8], [40.1, 173.8], [43.4, 168.9]];
const BLOCK_TOP = 13;
/** Direcció de les mitgeres cap endins, [x, z]: no són ben bé perpendiculars al carrer. */
const INWARD: Point = [-0.865, 0.502];

const along = ([a, b]: number[][], m: number): number[] => {
  const t = m / Math.hypot(b[0] - a[0], b[1] - a[1]);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
};
const wide = (spans: [number, number][], low: number, height: number, rest: Partial<Opening> = {}): Opening[] =>
  spans.map(([from, to], i) => ({ from, width: to - from, low, height, shut: [1, 0.4, 0, 0.7][(i + Math.round(low)) % 4], ...rest }));
const parapets = (spans: [number, number][], floors: number[]): Balcony[] =>
  floors.flatMap((floor) => spans.map(([from, to]) => ({ from, to, floor, out: 1, rail: 'solid' as const, tint: CONCRETE, slab: CONCRETE })));

/** Mòdul de Sant Jaume: simètric a banda i banda del portal, que és a `center`. */
function jaumeModule(center: number, start: number): Pick<Required<HouseFront>, 'openings' | 'balconies'> & { sign: [number, number][] } {
  const both = (from: number, to: number): [number, number][] => [[center - to - start, center - from - start], [center + from - start, center + to - start]];
  return {
    openings: [
      ...[5.3, 8, 10.7].flatMap((low) => [...wide(both(10.4, 11.8), low, 1.25), ...wide(both(1.6, 2.9), low, 1.2)]),
      ...[4.4, 7.1].flatMap((low) => [...wide(both(4.3, 6.4), low, 2.1), ...wide(both(7.2, 9.4), low, 2.1)]),
      ...wide(both(4.2, 6), 10, 1.8), ...wide(both(7.2, 9), 10, 1.8),
      ...wide(both(4, 6.3), 0.5, 2.8, { shut: 0.12, blind: DARK, ...SHOP }), ...wide(both(7, 9.5), 0.5, 2.8, { shut: 0.12, blind: DARK, ...SHOP }),
      ...wide(both(10.4, 11.6), 0.4, 2.6, { shut: 0, ...SHOP }),
      { from: center - 1.2 - start, width: 2.4, low: 0.4, height: 2.9, frame: 0x2c3136, glass: 0x5b6a72 },
    ],
    balconies: parapets(both(3.9, 9.9), [4.4, 7.1]),
    sign: both(3.8, 12.2),
  };
}

export class MiquelCuniWestHouses {
  readonly group = new THREE.Group();
  private readonly solid = new Faces();
  private readonly thin = new Faces();
  private readonly brick = new Faces();
  private readonly tan = new Faces();

  constructor(
    scene: THREE.Scene,
    private readonly loader: CalellaLoader
  ) {
    const name = 'Calella_Cases_Ponent_Miquel_Cuni';
    this.group.name = name;
    // Primer es treu tot el genèric: les cases es toquen
    loader.removeFalseBuilding(offsetRing(BLOCK.map(toWorld), 0.7));
    for (const [from, to, depth] of [[21.7, 27.07, 14.8], [16.3, 21.7, 21], [10.8, 16.3, 14.3], [0, 10.8, 42]]) {
      const [a, b] = [along(SMALL, from), along(SMALL, to)].map(toWorld);
      loader.removeFalseBuilding(offsetRing([a, b, shift(b, INWARD, depth), shift(a, INWARD, depth)], 0.6));
    }
    this.addBlock();
    this.addSmallHouses();
    const material = (extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, ...extra });
    this.group.add(
      this.solid.mesh(`${name}_Obra`, material()),
      this.brick.mesh(`${name}_Mao`, material({ map: masonry(1.8, 24, 0.3, ['#c9775a', '#c06e52', '#d18366', '#bb694e', '#cc7c60'], '#b98d78') })),
      this.tan.mesh(`${name}_Mao_Clar`, material({ map: masonry(1.8, 24, 0.3, ['#dfc095', '#d6b688', '#e6c9a0', '#d2b083'], '#c4a985') }))
    );
    const rails = this.thin.mesh(`${name}_Baranes`, material({ roughness: 0.7, side: THREE.DoubleSide }));
    rails.castShadow = false;
    this.group.add(rails);
    scene.add(this.group);
  }

  private textured(kind: Faces, a: Point, b: Point, low: number, high: number, tint = BRICK): void {
    const length = distance(a, b);
    kind.quad([corner(a, low), corner(b, low), corner(b, high), corner(a, high)], [[0, low], [length, low], [length, high], [0, high]], tint);
  }

  private addBlock(): void {
    const { loader, solid, thin, brick } = this;
    const corner1 = 24;
    const start = 1.2;
    const end = Math.hypot(50.8, 32.6);
    // Les alçades s'han pres des de la calçada, uns 40 cm per sota de la vorera
    const ground = loader.getGroundHeight(...toWorld(along(JAUME, 14))) - 0.4;
    const cuni: HouseFront = {
      front: [CUNI[0], along(CUNI, corner1)], low: 0, top: BLOCK_TOP, tint: BRICK, ground,
      bands: [{ at: 3.25, height: 0.2, tint: 0xc9bfae }],
      openings: [
        ...wide([[2, 3.2], [3.7, 4.9]], 10.3, 2), ...wide([[6.3, 8.5], [9.7, 11.7], [16.4, 18.4]], 10.3, 2),
        ...wide([[12.7, 13.7], [14.2, 15.1], [20.2, 21.3]], 10.3, 2.1, { shut: 1 }),
        ...[4.5, 7.4].flatMap((low) => [...wide([[2, 3.2], [3.7, 4.9]], low, 2.1), ...wide([[12.7, 13.7], [14.2, 15.1], [20.2, 21.3]], low, 2.1, { shut: 1 })]),
        ...[4.4, 7.3].flatMap((low) => wide([[6.4, 8.8], [9.5, 12], [16.3, 18.9]], low, 2.2)),
        // Garatge, porta, reixes i porta blava
        { from: 0.9, width: 4.4, low: 0.3, height: 2.85, frame: 0x8e8478, glass: 0x23272b },
        { from: 6.4, width: 1.4, low: 0.4, height: 2.75, ...SHOP, glass: 0x5f7076 },
        { from: 9.7, width: 2.4, low: 2.6, height: 0.55, ...SHOP }, { from: 12.7, width: 2.4, low: 2.6, height: 0.55, ...SHOP },
        { from: 17.4, width: 1.3, low: 0.4, height: 2.75, ...SHOP, glass: 0x3f7f9c },
      ],
      balconies: parapets([[6, 12.3], [15.9, 19.4]], [4.4, 7.3]),
      awnings: [[6.2, 8.9, 9.6], [9.4, 12.2, 9.6], [9.4, 12.2, 6.6], [16, 19.3, 9.5]].map(([from, to, high]) => ({ from, to, high, out: 1, colors: [0xeae2d2, 0xe3dac8] })),
    };
    const modules = [jaumeModule(15.2, start), jaumeModule(43.2, start)];
    const jaume: HouseFront = {
      front: [along(JAUME, start), JAUME[1]], low: 0, top: BLOCK_TOP, tint: BRICK, ground,
      bands: [{ at: 3.3, height: 0.12, tint: 0xc9bfae }],
      openings: modules.flatMap((m) => m.openings), balconies: modules.flatMap((m) => m.balconies),
    };
    for (const house of [cuni, jaume]) addHouseFront(loader, house, solid, thin, brick);

    // Rètols: franja fosca que gira la cantonada
    const sign = (line: number[][], from: number, to: number) => {
      const [a, b] = [along(line, from), along(line, to)].map(toWorld);
      const n = outward(a, b);
      solid.box(shift(a, n, 0.12), shift(b, n, 0.12), 0.1, ground + 3.42, ground + 4.05, DARK);
      [0xd9903f, 0x4d9fc0, 0x9a4358, 0x86b04a].forEach((tint, k) => {
        const [p, q] = [0.9 + k * 0.42, 1.28 + k * 0.42].map((m) => shift(lerp(a, b, m / distance(a, b)), n, 0.13));
        solid.wall(p, q, ground + 3.56, ground + 3.9, tint);
      });
    };
    sign(CUNI, 6.3, corner1);
    const [first, ...others] = modules.flatMap((m) => m.sign);
    sign(JAUME, start, first[1] + start);
    for (const [from, to] of others) sign(JAUME, from + start, to + start);

    // Xamfrà, amb una finestra per planta i l'entrada de sota
    const chamfer = [along(CUNI, corner1), along(JAUME, start)];
    addHouseFront(loader, {
      front: chamfer, low: 0, top: BLOCK_TOP, tint: BRICK, ground,
      openings: [...[5, 7.8, 10.6].map((low, i) => ({ from: 1.1, width: 1.2, low, height: 1.4, shut: [0, 0.8, 0.2][i] })), { from: 0.4, width: 2.5, low: 0.4, height: 2.8, ...SHOP }],
      bands: [{ at: 3.42, height: 0.63, tint: DARK }],
    }, solid, thin, brick);

    // Testera de ponent i cares de darrere
    const ring = BLOCK.map(toWorld);
    for (let i = 2; i < ring.length; i += 1) this.textured(brick, ring[i], ring[(i + 1) % ring.length], ground - 1.5, ground + BLOCK_TOP);
    loader.addSolidFootprint([toWorld(chamfer[0]), toWorld(chamfer[1]), ...ring.slice(2), ring[0]]);

    // Baixants i teulada de quatre vessants, amb el ràfec
    for (const [line, m] of [[CUNI, 23.7], [JAUME, 28.4], [JAUME, 30.1]] as const) {
      const [a, b] = [along(line, m), along(line, m + 0.12)].map(toWorld);
      solid.box(shift(a, outward(a, b), 0.12), shift(b, outward(a, b), 0.12), 0.1, ground + 4.1, ground + BLOCK_TOP, 0xd9d4ca);
    }
    const [eave, ridge] = [offsetRing(ring, 0.45), offsetRing(ring, -5.2)];
    const y = ground + BLOCK_TOP;
    for (let i = 0; i < ring.length; i += 1) {
      const k = (i + 1) % ring.length;
      solid.quad([corner(eave[i], y), corner(eave[k], y), corner(ridge[k], y + 1.7), corner(ridge[i], y + 1.7)], undefined, TILE);
      solid.wall(eave[i], eave[k], y - 0.12, y, 0xb9afa0);
      solid.quad([corner(ring[i], y - 0.12), corner(ring[k], y - 0.12), corner(eave[k], y - 0.12), corner(eave[i], y - 0.12)], undefined, 0xb9afa0);
    }
    // Sota del ràfec, al triangle que deixa el xamfrà
    solid.quad([toWorld(chamfer[1]), ring[1], toWorld(chamfer[0]), toWorld(chamfer[0])].map((v) => corner(v, y - 0.12)), undefined, 0xb9afa0);
    const flat = ridge.map(([x, z]) => new THREE.Vector2(x, -z));
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(flat, [])) {
      const [p, q, r] = [ridge[a], ridge[b], ridge[c]].map((v) => corner(v, y + 1.7));
      const up = (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]) > 0;
      solid.quad(up ? [p, q, r, r] : [p, r, q, q], undefined, TILE);
    }
    // Xemeneies: posició i alçada segons la vista de l'aparcament
    for (const [m, back, width, high] of [[7.6, 4, 0.5, 2.9], [12.6, 3, 1.1, 3.3], [13.9, 3, 0.7, 4.6], [16.2, 4, 0.6, 2.4], [17, 4, 0.9, 2.8], [18.6, 3, 0.7, 4], [20, 3, 0.6, 2.9]]) {
      const [a, b] = [along(CUNI, m), along(CUNI, m + width)].map(toWorld);
      const n = outward(a, b);
      const [l, r] = [shift(a, n, -back), shift(b, n, -back)];
      solid.box(l, r, 0.6, y, y + high, 0xd07a5c);
      solid.box(shift(l, n, 0.05), shift(r, n, 0.05), 0.7, y + high, y + high + 0.35, 0x57504a);
    }
  }

  /** Cos de darrere d'una façana: costats, fons i teulada de dos vessants o terrat pla. */
  private shell(from: number, to: number, depth: number, ground: number, top: number, rise: number, tint: number, roof: number): void {
    const { solid } = this;
    const [a, b] = [along(SMALL, from), along(SMALL, to)].map(toWorld);
    const n = outward(a, b);
    const [c, d] = [shift(b, INWARD, depth), shift(a, INWARD, depth)];
    const low = ground - 1.5;
    const y = ground + top;
    for (const [p, q] of [[b, c], [c, d], [d, a]]) solid.wall(p, q, low, y, tint);
    this.loader.addSolidFootprint([a, b, c, d]);
    if (!rise) {
      solid.quad([corner(a, y), corner(b, y), corner(c, y), corner(d, y)], undefined, roof);
      return;
    }
    const [ma, mb] = [shift(a, INWARD, depth / 2), shift(b, INWARD, depth / 2)];
    const over = (p: Point, side: number) => shift(p, n, 0.45 * side);
    const drop = (0.9 * rise) / depth;
    solid.quad([corner(b, y), corner(c, y), corner(mb, y + rise), corner(mb, y + rise)], undefined, tint);
    solid.quad([corner(d, y), corner(a, y), corner(ma, y + rise), corner(ma, y + rise)], undefined, tint);
    solid.quad([corner(over(a, 1), y - drop + 0.1), corner(over(b, 1), y - drop + 0.1), corner(mb, y + rise + 0.1), corner(ma, y + rise + 0.1)], undefined, roof);
    solid.quad([corner(over(c, -1), y - drop + 0.1), corner(over(d, -1), y - drop + 0.1), corner(ma, y + rise + 0.1), corner(mb, y + rise + 0.1)], undefined, roof);
    solid.wall(over(a, 1), over(b, 1), y - drop - 0.08, y - drop + 0.1, roof);
    solid.quad([corner(a, y - 0.1), corner(b, y - 0.1), corner(over(b, 1), y - drop - 0.08), corner(over(a, 1), y - drop - 0.08)], undefined, 0xc9a184);
  }

  private addSmallHouses(): void {
    const { loader, solid, thin } = this;
    const ground = loader.getGroundHeight(...toWorld(along(SMALL, 14))) - 0.3;
    const front = (from: number, to: number): number[][] => [along(SMALL, from), along(SMALL, to)];

    // Casa de balcons granats
    this.shell(0, 10.8, 20.4, ground, 12.6, 1.7, PARTY, TILE);
    // Pati cobert d'una planta de darrere
    const yard = [[55.5, 144.8], [50, 154.2], [31.8, 143.5], [37.3, 134.1]].map(toWorld);
    yard.forEach((p, i) => solid.wall(p, yard[(i + 1) % 4], ground - 1.5, ground + 3.4, PARTY));
    solid.quad(yard.map((p) => corner(p, ground + 3.4)), undefined, 0xc48a72);
    loader.addSolidFootprint(yard);
    const garnet = (from: number, to: number, floors: number[]): Balcony[] => floors.map((floor) => ({ from, to, floor, out: 1.1, rail: 'solid', tint: GARNET, slab: 0xe8cf95 }));
    addHouseFront(loader, {
      front: front(0, 10.8), low: 0, top: 12.6, tint: BRICK, ground,
      bands: [{ at: 0, height: 3.1, tint: 0xe3c897 }, { at: 3.1, height: 0.3, tint: 0xecd49c }, { at: 6.2, height: 0.25, tint: 0xecd49c }, { at: 9.3, height: 0.25, tint: 0xecd49c }],
      balconies: [...garnet(0.8, 4.8, [6.5, 9.6]), ...garnet(5.9, 10.2, [6.5, 9.6]), ...garnet(0.8, 10.2, [3.4])],
      openings: [
        ...doors([3.4, 6.5, 9.6], [[1.6, 1.6], [3.7, 0.9], [6.3, 1], [7.8, 2.1]], [0, 0.3, 1, 0, 0.6]),
        { from: 0.6, width: 1.1, low: 0.3, height: 2.3, frame: 0xc7ab7d, glass: 0x4b3b30 }, { from: 2.2, width: 2.9, low: 0.3, height: 2.4, frame: 0xc7ab7d, glass: 0x2b2723 },
        { from: 5.9, width: 4.4, low: 0.3, height: 2.5, frame: 0xc7ab7d, glass: 0x2b2723 },
      ],
      awnings: [[1.4, 4.4, 9.2], [5.9, 9.8, 9.2]].map(([from, to, high]) => ({ from, to, high, out: 1.3, colors: [0xb5585c, 0xefe6dc] })),
    }, solid, thin, this.tan);

    // Casa crema de sòcol fosc
    const slate = { frame: 0x6a6d6e };
    this.shell(10.8, 16.3, 14.3, ground, 8.3, 1.4, 0xe6d8c4, TILE);
    addHouseFront(loader, {
      front: front(10.8, 16.3), low: 0, top: 8.3, tint: 0xeee0cc, ground,
      bands: [{ at: 0, height: 3.1, tint: 0x6f7274 }],
      openings: [
        { from: 0.8, width: 1.2, low: 7.1, height: 0.85, ...slate }, { from: 3.6, width: 1.4, low: 7.1, height: 0.85, ...slate },
        { from: 0.8, width: 1.2, low: 3.7, height: 2.2, ...slate }, { from: 3.6, width: 1.4, low: 4.5, height: 1.4, ...slate },
        { from: 0.7, width: 1.1, low: 0.3, height: 2, frame: 0x55585a, glass: 0x33383c }, { from: 2.4, width: 2.7, low: 0.3, height: 2.1, frame: 0x55585a, shut: 1, blind: 0x66727c },
      ],
      balconies: [{ from: 0.4, to: 2.4, floor: 3.65, out: 0.55, rail: 'bars', tint: 0x3a3e42, slab: 0xb9ae9f }],
    }, solid, thin);

    this.addBayHouse(ground, front(16.3, 21.7));

    // Caseta blanca i blava
    this.shell(21.7, 27.07, 14.8, ground, 7.1, 1.4, 0xe6dccb, TILE);
    const trim = { frame: BLUE };
    addHouseFront(loader, {
      front: front(21.7, 27.07), low: 0, top: 7.1, tint: 0xf1eee8, ground,
      bands: [{ at: 6.85, height: 0.25, tint: BLUE }, { at: 6.35, height: 0.08, tint: 0xd8d4cb }],
      openings: [
        { from: 0.95, width: 1.3, low: 3.85, height: 2.15, shut: 0.5 }, { from: 3.2, width: 1.3, low: 3.85, height: 2.15, shut: 0.3 },
        { from: 0.35, width: 1.25, low: 0.3, height: 2.4, ...trim, glass: 0xa9b4b8 }, { from: 2.85, width: 1.2, low: 0.6, height: 2.2, glass: 0x7c8890 },
        { from: 4.45, width: 0.75, low: 0.3, height: 2, ...trim, glass: 0x4b3b30 },
      ],
      balconies: [{ from: 0.2, to: 5, floor: 3.75, out: 0.7, rail: 'bars', tint: 0x3a3e42, slab: BLUE }],
    }, solid, thin);
  }

  /** Casa estreta: tribuna crema de tres plantes i, al costat, balcons sobre rajola granat. */
  private addBayHouse(ground: number, line: number[][]): void {
    const { solid } = this;
    this.shell(16.3, 21.7, 21, ground, 14.2, 0, PARTY, 0xc48a72);
    const wood = { frame: 0xb8a890, shut: 1, blind: 0x9a6a48 };
    const cream = 0xeadfca;
    addHouseFront(this.loader, {
      front: line, low: 0, top: 14.2, tint: cream, ground,
      openings: [
        { from: 0.4, width: 1.4, low: 0.3, height: 2.3, ...wood }, { from: 2.8, width: 2, low: 0.3, height: 2.35, ...wood },
      ],
    }, solid, this.thin);
    const [left, right] = line.map(toWorld);
    const n = outward(left, right);
    const at = (m: number, off = 0): Point => shift(lerp(left, right, m / distance(left, right)), n, off);
    // Rajola granat darrere dels balcons
    solid.wall(at(2.9, 0.02), at(4.85, 0.02), ground + 3.6, ground + 13.9, 0xb5776a);
    const faces: [Point, Point][] = [[at(0.1), at(0.8, 0.9)], [at(0.8, 0.9), at(2.9, 0.9)], [at(2.9, 0.9), at(2.9)]];
    for (const [i, [p, q]] of faces.entries()) {
      solid.wall(p, q, ground + 3.5, ground + 14.5, i === 2 ? 0xd2a08c : cream);
      if (i === 2) continue;
      const m = outward(p, q);
      const size = distance(p, q);
      for (const floor of [4.3, 7.4, 10.5]) {
        const span = (from: number, to: number, low: number, high: number, off: number, tint: number) =>
          solid.wall(shift(lerp(p, q, from / size), m, off), shift(lerp(p, q, to / size), m, off), ground + floor + low, ground + floor + high, tint);
        span(0.2, size - 0.15, 0, 1.75, 0.02, 0xf1eee7);
        span(0.27, size - 0.22, 0.07, 1.68, 0.03, 0x46545f);
        span(0.27, size - 0.22, i ? 0.3 : 0.8, 1.68, 0.04, 0xe2dccf);
      }
    }
    for (const y of [3.5, 14.5]) solid.quad([at(0.1), at(0.8, 0.9), at(2.9, 0.9), at(2.9)].map((p) => corner(p, ground + y))[y > 4 ? 'slice' : 'reverse'](), undefined, cream);
    for (const [i, floor] of [3.9, 7, 10.1].entries()) {
      solid.box(at(2.9, 0.85), at(4.9, 0.85), 0.85, ground + floor - 0.25, ground + floor, cream);
      solid.wall(at(3.4, 0.04), at(4.7, 0.04), ground + floor, ground + floor + 2.15, 0xf1eee7);
      solid.wall(at(3.47, 0.05), at(4.63, 0.05), ground + floor, ground + floor + 2.08, i === 1 ? 0x46545f : 0xe2dccf);
      const rail = [at(2.95, 0.82), at(4.87, 0.82), at(4.87, 0)];
      for (let k = 0; k < 2; k += 1) {
        const [p, q] = [rail[k], rail[k + 1]];
        for (const h of [0.08, 0.95]) this.thin.wall(p, q, ground + floor + h, ground + floor + h + 0.05, 0xefece5);
        const bars = Math.round(distance(p, q) / 0.14);
        for (let j = 0; j < bars; j += 1) this.thin.wall(lerp(p, q, j / bars), lerp(p, q, (j + 0.17) / bars), ground + floor + 0.08, ground + floor + 0.95, 0xefece5);
      }
    }
    // Capdamunt de la tribuna i baixant
    solid.box(at(4.98, 0.1), at(5.1, 0.1), 0.1, ground + 3, ground + 13, 0xe8e4da);
  }
}
