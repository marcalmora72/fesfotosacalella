import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';
import { masonry, wornRender } from './CarPark';
import { corner, distance, Faces, lerp, offsetRing, outward, shift } from './FacadeFaces';
import { addHouseFront, addHouseShell, type HouseFront } from './HouseFront';
import { toWorld, type Point } from './MarketCarParkPlan';

/**
 * Vorera de llevant del carrer de Sant Josep, davant de la sortida de l'aparcament de Miquel Cuní: la casa blanca
 * de sòcol de pedra i balcons bombats, la botiga d'una planta amb la paret vella al darrere, la casa blanca de la
 * finestra correguda i la crema de teula. I, a Sant Jaume, el bloc blanc sense finestres amb la tanca blanca.
 *
 * Planta: Catastro INSPIRE, parts 4943-4946 i 5120-5128. Alçades i obertures, amidades sobre quatre vistes de carrer
 * de 2022 i 2025 (±0,4 m). La botiga era grisa el 2022; s'ha seguit el 2025, blanca.
 * PROVISIONAL: teulades, façanes de darrere, el pati de rere la tanca i els rètols, sense text.
 */

const WHITE = 0xf1eee8;
const PLASTER = 0xe9d3b4;
const FLAT = 0xc9b8a6;
const TILE = 0xb8684a;
const IRON = 0x4a4d50;
const SHUTTER = { frame: 0xc9c5bb, shut: 1, blind: 0x8a9297 };

/** Plantes, [est, nord], de la façana cap endins. */
const STONE_HOUSE = [[115.7, 232.2], [118.6, 226.9], [125.7, 230.6], [122, 236.2]];
const SHOP = [[118.6, 226.9], [122.3, 220], [127.2, 222.4], [123.5, 229.5]];
const OLD_WALL = [[123.5, 229.5], [127.2, 222.4], [134.4, 226.1], [130.8, 233.2]];
const GLASS_HOUSE = [[122.3, 220], [124.8, 215.3], [144.5, 225.6], [142.2, 230.1]];
const TILE_HOUSE = [[124.8, 215.3], [127.3, 210.5], [140, 217], [137.5, 221.9]];
const TILE_YARD = [[137.5, 221.9], [140, 217], [150.5, 222.4], [147.9, 227.3]];
const TALL = [[126.1, 243.5], [122.9, 241.5], [124.9, 238.1], [128.1, 240.2]];
const LONG = [[135.1, 250.1], [126.1, 243.5], [128.1, 240.2], [137.5, 246.2]];

export class SantJosepHouses {
  readonly group = new THREE.Group();
  private readonly solid = new Faces();
  private readonly thin = new Faces();
  private readonly stone = new Faces();
  private readonly brick = new Faces();
  private readonly worn = new Faces();

  constructor(
    scene: THREE.Scene,
    private readonly loader: CalellaLoader
  ) {
    const name = 'Calella_Cases_Sant_Josep';
    this.group.name = name;
    // Primer es treu tot el genèric: les cases es toquen
    for (const plan of [STONE_HOUSE, [SHOP[0], SHOP[1], OLD_WALL[2], OLD_WALL[3]], GLASS_HOUSE, [TILE_HOUSE[0], TILE_HOUSE[1], TILE_YARD[2], TILE_YARD[3]], [LONG[0], TALL[1], TALL[2], LONG[3]]]) {
      loader.removeFalseBuilding(offsetRing(plan.map(toWorld), 0.7));
    }
    this.addStoneHouse();
    this.addShop();
    this.addGlassHouse();
    this.addTileHouse();
    this.addBlindBlock();
    const material = (extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, ...extra });
    this.group.add(
      this.solid.mesh(`${name}_Obra`, material()),
      this.stone.mesh(`${name}_Pedra`, material({ map: masonry(2.2, 8, 0.42, ['#e3d2b4', '#d3bd98', '#ecdfc8', '#cbb189', '#dcc7a6'], '#a8957a') })),
      this.brick.mesh(`${name}_Mao`, material({ map: masonry(1.8, 14, 0.3, ['#cf8468', '#c5785c', '#d79075', '#c98063'], '#bb8b76') })),
      this.worn.mesh(`${name}_Vella`, material({ map: wornRender() }))
    );
    const rails = this.thin.mesh(`${name}_Baranes`, material({ roughness: 0.7, side: THREE.DoubleSide }));
    rails.castShadow = false;
    this.group.add(rails);
    scene.add(this.group);
  }

  private textured(kind: Faces, a: Point, b: Point, low: number, high: number, tint = 0xffffff): void {
    const length = distance(a, b);
    kind.quad([corner(a, low), corner(b, low), corner(b, high), corner(a, high)], [[0, low], [length, low], [length, high], [0, high]], tint);
  }

  /** Cos sencer i façana; torna la cota del terra i la planta en coordenades del joc. */
  private house(plan: number[][], rise: number, side: number, roof: number, face: Omit<HouseFront, 'front' | 'low' | 'ground'>): { ground: number; ring: Point[] } {
    const ring = plan.map(toWorld);
    // Alçades preses des de la calçada, uns 40 cm per sota de la vorera
    const ground = this.loader.getGroundHeight(...lerp(ring[0], ring[1], 0.5)) - 0.4;
    addHouseShell(this.loader, this.solid, ring, ground, face.top, rise, side, roof);
    addHouseFront(this.loader, { ...face, front: plan.slice(0, 2), low: 0, ground }, this.solid, this.thin);
    return { ground, ring };
  }

  private addStoneHouse(): void {
    const { solid } = this;
    const wood = { frame: 0xb99a76, shut: 1, blind: 0xa8703f };
    const { ground, ring: [a, b, c, d] } = this.house(STONE_HOUSE, 0, WHITE, FLAT, {
      top: 9.9, tint: WHITE,
      openings: [
        ...[4.25, 7.2].flatMap((low) => [{ from: 0.75, width: 0.95, low, height: 1.95, shut: 1 }, { from: 2.35, width: 1.45, low, height: 1.95, shut: 0.9 }]),
        { from: 0.95, width: 2.8, low: 0.4, height: 2.6, ...SHUTTER }, { from: 4.4, width: 1.1, low: 0.5, height: 2.5, ...wood },
      ],
    });
    const n = outward(a, b);
    const at = (m: number, off = 0): Point => shift(lerp(a, b, m / distance(a, b)), n, off);
    this.textured(this.stone, at(0, 0.025), at(distance(a, b), 0.025), ground - 1, ground + 4);

    // Balcons de barana bombada
    for (const floor of [4.2, 7.15]) {
      solid.box(at(0.25, 0.65), at(4.05, 0.65), 0.65, ground + floor - 0.2, ground + floor, 0xe4dfd4);
      const y = ground + floor;
      const bulge: [out: number, h: number][] = [[0.6, 0.05], [0.8, 0.3], [0.72, 0.6], [0.6, 0.95]];
      for (let k = 0; k <= 26; k += 1) {
        const m = 0.3 + (k * 3.7) / 26;
        for (let i = 0; i + 1 < bulge.length; i += 1) {
          const [[o1, h1], [o2, h2]] = [bulge[i], bulge[i + 1]];
          this.thin.quad([corner(at(m, o1), y + h1), corner(at(m + 0.03, o1), y + h1), corner(at(m + 0.03, o2), y + h2), corner(at(m, o2), y + h2)], undefined, IRON);
        }
      }
      for (const [p, q] of [[at(0.3, 0), at(0.3, 0.6)], [at(0.3, 0.6), at(4.03, 0.6)], [at(4.03, 0.6), at(4.03, 0)]]) {
        for (const h of [0.05, 0.93]) this.thin.wall(p, q, y + h, y + h + 0.05, IRON);
      }
    }

    // Barana del terrat entre pilars i el cos de dalt
    for (const m of [0, 5.7]) solid.box(at(m), at(m + 0.34), 0.34, ground + 9.9, ground + 11, WHITE);
    solid.box(at(0.34), at(5.7), 0.2, ground + 9.9, ground + 10.15, WHITE);
    solid.box(at(0.34, -0.05), at(5.7, -0.05), 0.08, ground + 10.8, ground + 10.95, WHITE);
    for (let m = 0.5; m < 5.6; m += 0.2) this.thin.wall(at(m, -0.08), at(m + 0.03, -0.08), ground + 10.15, ground + 10.8, IRON);
    solid.box(at(2.6, -3.4), at(5.6, -3.4), 2.6, ground + 9.9, ground + 12.6, WHITE);

    // Mitgera de Sant Jaume: requadre de maó, i la franja crema de baix
    const north = outward(d, a);
    const wall = distance(d, a);
    const on = (m: number, off: number): Point => shift(lerp(d, a, m / wall), north, off);
    solid.wall(on(0, 0.02), on(wall, 0.02), ground - 1, ground + 4.9, PLASTER);
    this.textured(this.brick, on(0.3, 0.03), on(wall - 0.6, 0.03), ground + 7, ground + 10.3);
    solid.box(on(0, 0), on(wall, 0), 0.25, ground + 9.9, ground + 10.8, WHITE);
    // Mitgera de mar, sobre la botiga: arrebossat vell i maó
    const south = outward(b, c);
    const [p, q] = [shift(b, south, 0.03), shift(c, south, 0.03)];
    this.textured(this.worn, lerp(p, q, 0.05), q, ground + 3, ground + 7.4, 0xdcb48c);
    this.textured(this.brick, lerp(p, q, 0.05), q, ground + 7.4, ground + 9.9);
  }

  private addShop(): void {
    const { solid } = this;
    const { ground, ring: [a, b] } = this.house(SHOP, 0, WHITE, 0xbdb3a4, {
      top: 3.3, tint: 0xf0e9dc,
      openings: [
        { from: 0.5, width: 2.55, low: 0.4, height: 2.2, ...SHUTTER }, { from: 3.55, width: 2.5, low: 0.4, height: 2.2, ...SHUTTER },
        { from: 6.7, width: 0.85, low: 0.4, height: 2.1, frame: 0xc9c5bb, shut: 1, blind: 0x5f676c }, { from: 6.55, width: 1.1, low: 2.65, height: 0.4, frame: 0xd8d2c4, glass: 0x9aa6a4 },
      ],
      bands: [{ at: 2.68, height: 0.5, tint: WHITE }],
    });
    const n = outward(a, b);
    solid.box(shift(a, n, 0.45), shift(b, n, 0.45), 0.9, ground + 3.2, ground + 3.6, 0xe6ddcc);

    // Paret vella, reculada, amb una finestreta i la vora de teula
    const ring = OLD_WALL.map(toWorld);
    addHouseShell(this.loader, solid, ring, ground, 8.2, 0.9, PLASTER, TILE);
    this.loader.addSolidFootprint(ring);
    const [l, r] = [shift(ring[0], n, 0.01), shift(ring[1], n, 0.01)];
    this.textured(this.worn, l, r, ground + 3, ground + 8.2, 0xf4d9b4);
    const at = (m: number, off: number): Point => shift(lerp(l, r, m / distance(l, r)), n, off);
    solid.wall(at(4.5, 0.02), at(5.4, 0.02), ground + 4.4, ground + 5.8, 0xcaa680);
    solid.wall(at(4.62, 0.03), at(5.28, 0.03), ground + 4.5, ground + 5.7, 0x5a4334);
    for (const m of [5.9, 6.9]) solid.box(at(m, 1), at(m + 0.75, 1), 0.75, ground + 3.3, ground + 4.6, 0xb59f8a);
  }

  private addGlassHouse(): void {
    const { solid, thin } = this;
    const sash = (from: number, width: number) => [{ from, width, low: 4.35, height: 1.15, glass: 0x9fb0b8 }, { from, width, low: 3.8, height: 0.45, glass: 0x9fb0b8 }];
    const { ground, ring: [a, b] } = this.house(GLASS_HOUSE, 0, WHITE, FLAT, {
      top: 6.35, tint: WHITE,
      openings: [
        ...sash(0.85, 1.8), ...sash(2.75, 1.6),
        { from: 0.75, width: 2.6, low: 0.4, height: 1.95, frame: 0x7a5240, glass: 0x4a3a34 }, { from: 0.75, width: 2.6, low: 2.4, height: 0.25, ...SHUTTER },
        { from: 4.1, width: 0.75, low: 0.4, height: 2.2, frame: 0x6f5a50, glass: 0x4a3a34 },
      ],
      bands: [{ at: 3.2, height: 0.1, tint: 0xdcd7cc }],
    });
    const n = outward(a, b);
    const size = distance(a, b);
    const at = (m: number, off = 0): Point => shift(lerp(a, b, m / size), n, off);
    solid.box(at(0, 0.3), at(size, 0.3), 0.6, ground + 6.2, ground + 6.45, WHITE);
    // Terrat: barana de ferro i tela verda
    for (let m = 0.1; m < size; m += 0.16) thin.wall(at(m, -0.1), at(m + 0.03, -0.1), ground + 6.45, ground + 7.3, IRON);
    thin.wall(at(0, -0.1), at(size, -0.1), ground + 7.25, ground + 7.32, IRON);
    thin.wall(at(0, -0.14), at(size, -0.14), ground + 7.3, ground + 8.3, 0x4f7060);
    thin.wall(at(0, -5), at(0, -0.14), ground + 6.4, ground + 8.2, 0x4f7060);
  }

  private addTileHouse(): void {
    const { ground } = this.house(TILE_HOUSE, 1.2, 0xe4dccf, TILE, {
      top: 6.5, tint: 0xe9e0d0,
      openings: [
        { from: 0.7, width: 1.2, low: 4, height: 1.35, shut: 1 }, { from: 3, width: 1.1, low: 3.7, height: 2.1, shut: 0.6 },
        { from: 0.8, width: 1.3, low: 0.9, height: 1.7, frame: 0x7d7770, glass: 0x565d62 }, { from: 3.2, width: 1, low: 0.4, height: 2.3, frame: 0x9b9184, shut: 1, blind: 0x6d5a4c },
      ],
      balconies: [{ from: 2.6, to: 4.6, floor: 3.65, out: 0.6, rail: 'bars', tint: IRON, slab: 0xe4dccf }],
    });
    addHouseShell(this.loader, this.solid, [TILE_YARD[1], TILE_YARD[2], TILE_YARD[3], TILE_YARD[0]].map(toWorld), ground, 3.4, 0, 0xe4dccf, FLAT);
  }

  /** Bloc blanc de Sant Jaume, tot de parets cegues, i la tanca que hi ha a peu de carrer fins a la casa de pedra. */
  private addBlindBlock(): void {
    const { solid, loader } = this;
    const ground = loader.getGroundHeight(...toWorld([128, 246.5])) - 0.2;
    for (const [plan, top] of [[LONG, 12.2], [TALL, 14.2]] as const) {
      const [a, b, c, d] = plan.map(toWorld);
      addHouseShell(loader, solid, [a, b, c, d], ground, top, 0, WHITE, FLAT);
      solid.wall(a, b, ground - 1.5, ground + top, WHITE);
      solid.box(shift(a, outward(a, b), 0.04), shift(b, outward(a, b), 0.04), 0.3, ground + top, ground + top + 0.12, 0xdcd7cc);
    }
    // Finestres de la cara de ponent
    const [l, r] = [TALL[1], TALL[2]].map(toWorld);
    const west = outward(l, r);
    const at = (m: number, off: number): Point => shift(lerp(l, r, m / distance(l, r)), west, off);
    for (const low of [4.8, 8.1, 11.1]) {
      solid.wall(at(0.9, 0.02), at(2.3, 0.02), ground + low - 0.06, ground + low + 1.16, 0xd2ccc0);
      solid.wall(at(1, 0.03), at(2.2, 0.03), ground + low, ground + low + 1.1, 0xb9b6ae);
    }
    // Tanca
    const line = [LONG[0], TALL[1], STONE_HOUSE[3]].map(toWorld);
    for (let i = 0; i < 2; i += 1) {
      const n = outward(line[i], line[i + 1]);
      const [p, q] = [shift(line[i], n, 0.25), shift(lerp(line[i], line[i + 1], 1.03), n, 0.25)];
      solid.box(p, q, 0.25, ground - 1, ground + 4.2, WHITE);
      solid.box(shift(p, n, 0.06), shift(q, n, 0.06), 0.4, ground + 4.2, ground + 4.32, 0xdcd7cc);
      loader.addSolidFootprint([p, q, shift(q, n, -0.4), shift(p, n, -0.4)]);
    }
  }
}
