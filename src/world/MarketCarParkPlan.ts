import * as THREE from 'three';
import { carveGround, type ConvexArea } from '../style/GroundCarving';
import market from '../data/market_car_park.json';
import miquelCuni from '../data/miquel_cuni_car_park.json';
import elRoser from '../data/el_roser_car_park.json';
import bartrina from '../data/bartrina_car_park.json';
import minerva from '../data/minerva_car_park.json';

/**
 * Planta dels aparcaments fets amb dades: els dos del mercat, El Roser, Bartrina i La Minerva. El nivell (blender/street_furniture.py, ParkingLot) hi posa places,
 * cotxes, murets i fanals repartits per norma; aquí es treuen perquè MarketCarPark.ts,
 * MiquelCuniCarPark.ts i WalledCarPark.ts hi posin els de debò. Es fa en carregar: no cal regenerar el nivell.
 */

export type Point = [x: number, z: number];

/** Del fitxer de dades (est, nord) al món (x, z). */
export const toWorld = (p: readonly number[]): Point => [p[0], -p[1]];

const PLANS: { cleared: number[][][]; noLamps: number[][] }[] = [market, miquelCuni, elRoser, bartrina, minerva];
const CLEARED: ConvexArea[] = PLANS.flatMap((plan) => plan.cleared.map((polygon) => polygon.map(toWorld)));
const NO_LAMPS: Point[][] = PLANS.map((plan) => plan.noLamps.map(toWorld));
const INVENTED = /^Calella_(Cotxe_|Vidre_Fosc|Metall_Fosc|Pintura_Blava|Vorada|Asfalt|Paviment$|Facana_Blanc$)/;

export function isInside(polygon: readonly Point[], x: number, z: number): boolean {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, az] = polygon[i];
    const [bx, bz] = polygon[j];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) hit = !hit;
  }
  return hit;
}

/** Cert si un fanal del nivell cauria dins d'un dels aparcaments o de la rampa del pas soterrat. */
export function isInMarketCarParks(x: number, z: number): boolean {
  return NO_LAMPS.some((area) => isInside(area, x, z));
}

/** Treu d'una part de la ciutat el que el generador va posar dins dels aparcaments. Cal fer-ho abans que ParkedCars la llegeixi. */
export function clearMarketCarParks(part: THREE.Object3D): void {
  const meshes: THREE.Mesh[] = [];
  part.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.isMesh && !Array.isArray(mesh.material) && INVENTED.test(mesh.material.name)) meshes.push(mesh);
  });
  for (const mesh of meshes) {
    carveGround(mesh, CLEARED);
    if (mesh.geometry.getIndex()?.count === 0) mesh.removeFromParent();
  }
}
