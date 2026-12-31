import * as THREE from 'three';
import { buildCarGeometry, buildFarCarGeometry, CAR_TYPES, carSize, type CarTypeId } from './cars/CarModels';
import carDirections from '../data/sentit_cotxes.json';

/**
 * Cotxes aparcats amb model propi (src/world/cars/CarModels.ts).
 *
 * El generador del nivell (blender/street_furniture.py) només hi posa caixes: carrosseria i sostre amb
 * el material `Cotxe_<Color>`, vidres `Vidre_Fosc` i rodes `Metall_Fosc`. Quan arriba una part de la
 * ciutat, d'aquelles caixes en traiem el lloc, l'angle i el color de cada cotxe, les traiem de la malla
 * i hi dibuixem el model. Així la col·locació i les col·lisions continuen sortint del nivell.
 *
 * Rendiment: una InstancedMesh per tipus i nivell de detall; de lluny, una de sola per a tots.
 */

const TUNING = {
  /** Fins a aquesta distància (m, corregida pel zoom del visor) es veu el model detallat… */
  detailM: 42,
  /** …i fins a aquesta, el de mitja distància. */
  simpleM: 170,
  /** Màxim de cotxes detallats alhora (amb teleobjectiu, el detall arriba molt més lluny). */
  maxDetailed: 60,
  /** Cada quant (s) es torna a repartir el detall. */
  periodSec: 0.25,
  /** Camp de visió de referència del zoom, com a CityZones. */
  referenceFovDeg: 60,
  /** L'asfalt es dibuixa una mica per damunt del relleu (m). */
  roadLiftM: 0.1,
  /** Un cotxe és d'un carrer amb sentit fix si n'és a menys d'aquesta distància de l'eix (m). */
  directedStreetM: 6,
  /** Pendent màxim que segueix un cotxe. */
  maxSlope: 0.3,
};

/** Mides de les caixes que fa el generador (m). */
const BOX = { length: 4.15, height: 0.62, base: 0.3, roofBackM: 0.2 };

/** Probabilitat de cada tipus: a Calella hi ha sobretot cotxes petits. */
const TYPE_WEIGHTS: Record<CarTypeId, number> = {
  urba: 22, compacte: 30, suv: 20, familiar: 9, berlina: 9, furgoneta: 10,
};

/** Tons de cada color del nivell: dos cotxes «blaus» no són mai el mateix blau. */
const SHADES: Record<string, number[]> = {
  Blanc: [0xf1f0ec, 0xe9e8e3, 0xf4f3f0, 0xe2ddd0],
  Gris: [0x9a9ea3, 0xb7babd, 0x6d7278, 0x4b5057, 0x8d8a84],
  Vermell: [0xa52a24, 0x7d1f24, 0xb8412c],
  Blau: [0x2f4f7f, 0x1f3354, 0x5b86a8, 0x3c6e8f],
  Negre: [0x1b1c1f, 0x26282c, 0x2a2622],
  Groc: [0xd8a83a, 0x7f8b6a, 0xcdbb95, 0xb8652f],
};

interface ParkedCar {
  /** Part de la ciutat d'on ve: el cotxe només es dibuixa mentre la part és a l'escena. Null: hi és sempre. */
  part: THREE.Object3D | null;
  type: CarTypeId;
  color: THREE.Color;
  x: number;
  z: number;
  /** Alçada del terra sota el cotxe, segons el nivell. */
  groundY: number;
  /** Direcció del morro, unitària. */
  dirX: number;
  dirZ: number;
  matrix: THREE.Matrix4 | null;
}

/** Cotxe d'una fila posada a mà (aparcament del mercat): tipus i color surten del lloc si no es diuen. */
export interface FixedCar {
  x: number;
  z: number;
  /** Direcció del morro, unitària. */
  dirX: number;
  dirZ: number;
  type?: CarTypeId;
}

/** Quant surt cada color a les files posades a mà. */
const FIXED_COLORS: [name: string, weight: number][] = [['Blanc', 34], ['Gris', 30], ['Negre', 16], ['Blau', 10], ['Vermell', 7], ['Groc', 3]];

interface BoxPart {
  corners: THREE.Vector3[];
  triangles: number;
  minY: number;
  maxY: number;
}

export type GroundHeight = (x: number, z: number) => number;

/** Nombre pseudoaleatori en [0, 1) que només depèn del lloc: el mateix cotxe surt igual a cada partida. */
function placeRandom(x: number, z: number, salt: number): number {
  const s = Math.sin(Math.round(x) * 127.1 + Math.round(z) * 311.7 + salt * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

function pickType(random: number, colorName: string): CarTypeId {
  // Les furgonetes són gairebé sempre blanques o grises
  const isPlain = colorName === 'Blanc' || colorName === 'Gris';
  const weight = (id: CarTypeId) => (id === 'furgoneta' && !isPlain ? 0 : TYPE_WEIGHTS[id]);
  let left = random * CAR_TYPES.reduce((sum, id) => sum + weight(id), 0);
  for (const id of CAR_TYPES) {
    left -= weight(id);
    if (left < 0) return id;
  }
  return 'compacte';
}

/** Trams dels carrers on tots els cotxes miren cap al mateix costat (blender/build_car_directions.py). */
const DIRECTED = carDirections.carrers.flatMap((street) =>
  street.trams.map(([fromEast, fromNorth, toEast, toNorth]) => {
    const length = Math.hypot(toEast - fromEast, toNorth - fromNorth);
    return { x: fromEast, z: -fromNorth, dirX: (toEast - fromEast) / length, dirZ: (fromNorth - toNorth) / length, length };
  }),
);

/** Cert si el cotxe és en un carrer amb sentit fix i hi mira al revés. */
function facesWrongWay(x: number, z: number, dirX: number, dirZ: number): boolean {
  return DIRECTED.some((s) => {
    const along = (x - s.x) * s.dirX + (z - s.z) * s.dirZ;
    const across = Math.abs((x - s.x) * s.dirZ - (z - s.z) * s.dirX);
    if (along < 0 || along > s.length || across > TUNING.directedStreetM) return false;
    return dirX * s.dirX + dirZ * s.dirZ < -0.8; // els de carrers que creuen no hi compten
  });
}

/** Parteix una malla en caixes: triangles que comparteixen cantonades. */
function splitBoxes(mesh: THREE.Mesh): BoxPart[] {
  const position = mesh.geometry.getAttribute('position');
  const index = mesh.geometry.getIndex();
  const count = index ? index.count : position.count;
  const ids = new Map<string, number>();
  const points: THREE.Vector3[] = [];
  const parent: number[] = [];
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const corners: number[] = [];
  const v = new THREE.Vector3();
  for (let i = 0; i < count; i += 1) {
    v.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
    const key = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = points.push(v.clone()) - 1;
      parent.push(id);
      ids.set(key, id);
    }
    corners.push(id);
    if (i % 3 === 2) {
      parent[find(corners[i - 1])] = find(corners[i - 2]);
      parent[find(corners[i])] = find(corners[i - 2]);
    }
  }
  const parts = new Map<number, BoxPart>();
  points.forEach((p, i) => {
    const root = find(i);
    const part = parts.get(root) ?? { corners: [], triangles: 0, minY: Infinity, maxY: -Infinity };
    part.corners.push(p);
    part.minY = Math.min(part.minY, p.y);
    part.maxY = Math.max(part.maxY, p.y);
    parts.set(root, part);
  });
  for (let i = 0; i < corners.length; i += 3) parts.get(find(corners[i]))!.triangles += 1;
  return [...parts.values()];
}

/** Centre i direcció del costat llarg d'una carrosseria, a partir de les cantonades vistes des de dalt. */
function readFootprint(corners: readonly THREE.Vector3[]): { x: number; z: number; dirX: number; dirZ: number } | null {
  let far = 0;
  let center: THREE.Vector3 | null = null;
  let bestError = 0.3;
  let dir: THREE.Vector3 | null = null;
  for (let i = 0; i < corners.length; i += 1) {
    for (let j = i + 1; j < corners.length; j += 1) {
      const d = corners[j].clone().sub(corners[i]).setY(0);
      const length = d.length();
      if (length > far) {
        far = length;
        center = corners[i].clone().add(corners[j]).multiplyScalar(0.5);
      }
      const error = Math.abs(length - BOX.length);
      if (error < bestError) {
        bestError = error;
        dir = d.divideScalar(length);
      }
    }
  }
  return center && dir ? { x: center.x, z: center.z, dirX: dir.x, dirZ: dir.z } : null;
}

function isInside(object: THREE.Object3D, root: THREE.Object3D): boolean {
  for (let o: THREE.Object3D | null = object; o; o = o.parent) if (o === root) return true;
  return false;
}

export class ParkedCars {
  readonly group = new THREE.Group();
  private cars: ParkedCar[] = [];
  private readonly detailed = new Map<CarTypeId, [THREE.InstancedMesh, THREE.InstancedMesh]>();
  private readonly simple = new Map<CarTypeId, THREE.InstancedMesh>();
  private far: THREE.InstancedMesh | null = null;
  private readonly glossMaterial = new THREE.MeshStandardMaterial({
    name: 'Cotxe_Planxa', vertexColors: true, roughness: 0.32, metalness: 0.15, flatShading: true,
  });
  private readonly trimMaterial = new THREE.MeshStandardMaterial({
    name: 'Cotxe_Peces', vertexColors: true, roughness: 0.55, metalness: 0.1, flatShading: true,
  });
  private timer = Infinity;
  private capacity = 0;
  private groundHeight: GroundHeight | null = null;

  /** `onMeshes` rep el grup cada cop que es creen malles noves (color progressiu). */
  constructor(private readonly onMeshes: (group: THREE.Group) => void) {
    this.group.name = 'Calella_Cotxes_Aparcats';
  }

  /** Canvia les caixes d'una part de la ciutat pels cotxes de debò. Cal cridar-la abans d'ensenyar-la. */
  absorb(part: THREE.Object3D): void {
    part.updateMatrixWorld(true);
    const bodies: THREE.Mesh[] = [];
    const glass: THREE.Mesh[] = [];
    const wheels: THREE.Mesh[] = [];
    part.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || Array.isArray(mesh.material)) return;
      const name = mesh.material.name;
      if (/(^|_)Cotxe_/.test(name)) bodies.push(mesh);
      else if (/Vidre_Fosc$/.test(name)) glass.push(mesh);
      else if (/Metall_Fosc$/.test(name)) wheels.push(mesh);
    });
    const found: ParkedCar[] = [];
    for (const mesh of bodies) {
      const cars = this.readCars(mesh, part);
      // Una malla sense cap carrosseria sencera és el tros d'un cotxe que ja surt a la zona del costat
      found.push(...cars);
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    if (found.length === 0) return;
    this.cars = this.cars.filter((car) => car.part !== part).concat(found);
    for (const mesh of [...glass, ...wheels]) this.removeBoxes(mesh, found);
    this.timer = Infinity;
  }

  /** Afegeix cotxes que no surten del nivell. */
  addFixed(cars: readonly FixedCar[], groundHeight: GroundHeight): void {
    for (const { x, z, dirX, dirZ, type } of cars) {
      let left = placeRandom(x, z, 3) * 100;
      const colorName = type === 'furgoneta' ? 'Blanc' : (FIXED_COLORS.find(([, weight]) => (left -= weight) < 0) ?? FIXED_COLORS[0])[0];
      this.cars.push({
        part: null,
        type: type ?? pickType(placeRandom(x, z, 1), colorName),
        color: this.shadeOf(colorName, x, z),
        x,
        z,
        groundY: groundHeight(x, z),
        dirX,
        dirZ,
        matrix: null,
      });
    }
    this.timer = Infinity;
  }

  /** Cridat cada fotograma. `root` és el grup de la ciutat que hi ha a l'escena. */
  update(deltaSec: number, camera: THREE.PerspectiveCamera, root: THREE.Object3D, groundHeight: GroundHeight): void {
    this.timer += deltaSec;
    if (this.timer < TUNING.periodSec) return;
    this.timer = 0;
    this.groundHeight = groundHeight;
    if (this.cars.length > this.capacity) this.createMeshes(this.cars.length);
    this.distribute(camera, root);
  }

  /** Oblida els cotxes d'una part que ja no tornarà a l'escena (l'espai del tutorial). */
  forget(part: THREE.Object3D): void {
    this.cars = this.cars.filter((car) => car.part !== part);
    this.timer = Infinity;
  }

  getCount(): number {
    return this.cars.length;
  }

  // ---------------------------------------------------------------------------

  private shadeOf(colorName: string, x: number, z: number): THREE.Color {
    const shades = SHADES[colorName] ?? SHADES.Gris;
    return new THREE.Color(shades[Math.floor(placeRandom(x, z, 2) * shades.length)]);
  }

  private readCars(mesh: THREE.Mesh, part: THREE.Object3D): ParkedCar[] {
    const colorName = /Cotxe_([^_.]+)/.exec((mesh.material as THREE.Material).name)?.[1] ?? 'Gris';
    const boxes = splitBoxes(mesh);
    const roofs = boxes.filter((b) => b.maxY - b.minY < 0.2);
    const cars: ParkedCar[] = [];
    for (const box of boxes) {
      // Un cotxe a cavall de dues zones surt partit: se'l queda la que en té la meitat o més
      if (Math.abs(box.maxY - box.minY - BOX.height) > 0.12 || box.triangles < 5) continue;
      const print = readFootprint(box.corners);
      if (!print) continue;
      let { dirX, dirZ } = print;
      // El sostre va tirat enrere: diu cap on mira el morro
      const roof = roofs
        .map((r) => {
          const c = r.corners.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(r.corners.length);
          return { dx: c.x - print.x, dz: c.z - print.z };
        })
        .find((r) => Math.hypot(r.dx, r.dz) < 0.6);
      if (roof && roof.dx * dirX + roof.dz * dirZ > 0) {
        dirX = -dirX;
        dirZ = -dirZ;
      }
      const { x, z } = print;
      if (facesWrongWay(x, z, dirX, dirZ)) {
        dirX = -dirX;
        dirZ = -dirZ;
      }
      cars.push({
        part,
        type: pickType(placeRandom(x, z, 1), colorName),
        color: this.shadeOf(colorName, x, z),
        x,
        z,
        groundY: box.minY - BOX.base,
        dirX,
        dirZ,
        matrix: null,
      });
    }
    return cars;
  }

  /** Treu d'una malla compartida els triangles que queden sencers dins d'algun cotxe (vidres i rodes). */
  private removeBoxes(mesh: THREE.Mesh, cars: readonly ParkedCar[]): void {
    const cell = 8;
    const grid = new Map<string, ParkedCar[]>();
    for (const car of cars) {
      const key = `${Math.floor(car.x / cell)},${Math.floor(car.z / cell)}`;
      const list = grid.get(key);
      if (list) list.push(car);
      else grid.set(key, [car]);
    }
    const holds = (car: ParkedCar, p: THREE.Vector3): boolean => {
      const dx = p.x - car.x;
      const dz = p.z - car.z;
      const y = p.y - car.groundY;
      return (
        Math.abs(dx * car.dirX + dz * car.dirZ) < 1.75 &&
        Math.abs(dz * car.dirX - dx * car.dirZ) < 0.96 &&
        y > -0.06 &&
        y < 1.46
      );
    };
    const position = mesh.geometry.getAttribute('position');
    const index = mesh.geometry.getIndex();
    const count = index ? index.count : position.count;
    const keep: number[] = [];
    const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i < count; i += 3) {
      const ids = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k));
      ids.forEach((id, k) => p[k].fromBufferAttribute(position, id).applyMatrix4(mesh.matrixWorld));
      const cx = Math.floor(p[0].x / cell);
      const cz = Math.floor(p[0].z / cell);
      let isCar = false;
      for (let a = -1; a <= 1 && !isCar; a += 1) {
        for (let b = -1; b <= 1 && !isCar; b += 1) {
          isCar = (grid.get(`${cx + a},${cz + b}`) ?? []).some((car) => p.every((q) => holds(car, q)));
        }
      }
      if (!isCar) keep.push(...ids);
    }
    if (keep.length === count) return;
    if (keep.length === 0) mesh.removeFromParent();
    else mesh.geometry.setIndex(keep);
  }

  private createMeshes(capacity: number): void {
    // Marge perquè les zones que van arribant no obliguin a refer-les cada vegada
    this.capacity = Math.ceil(capacity * 1.5) + 50;
    const old = [...this.group.children] as THREE.InstancedMesh[];
    const make = (name: string, geometry: THREE.BufferGeometry, material: THREE.Material, count: number, castShadow: boolean) => {
      const mesh = new THREE.InstancedMesh(geometry, material, count);
      mesh.name = `Calella_Cotxes_${name}`;
      mesh.count = 0;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      if (material !== this.trimMaterial) mesh.setColorAt(0, new THREE.Color(1, 1, 1));
      this.group.add(mesh);
      return mesh;
    };
    if (this.detailed.size === 0) {
      for (const id of CAR_TYPES) {
        const g = buildCarGeometry(id);
        this.detailed.set(id, [
          make(`${id}_planxa`, g.gloss, this.glossMaterial, TUNING.maxDetailed, true),
          make(`${id}_peces`, g.trim, this.trimMaterial, TUNING.maxDetailed, false),
        ]);
        this.simple.set(id, make(`${id}_mitja`, g.simple, this.glossMaterial, this.capacity, true));
      }
      this.far = make('lluny', buildFarCarGeometry(), this.glossMaterial, this.capacity, true);
    } else {
      // Només creixen els atributs: malles i materials (ja amb el color progressiu) són els mateixos
      for (const mesh of old) {
        if (mesh.instanceMatrix.count >= this.capacity || mesh.instanceMatrix.count === TUNING.maxDetailed) continue;
        mesh.dispose();
        mesh.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(this.capacity * 16), 16);
        mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.capacity * 3), 3);
      }
    }
    this.onMeshes(this.group);
  }

  private matrixOf(car: ParkedCar): THREE.Matrix4 {
    if (car.matrix) return car.matrix;
    const h = this.groundHeight!;
    const { x, z, dirX, dirZ } = car;
    const half = 1.3;
    const side = 0.75;
    const slope = (dx: number, dz: number, d: number) =>
      THREE.MathUtils.clamp((h(x + dx * d, z + dz * d) - h(x - dx * d, z - dz * d)) / (2 * d), -TUNING.maxSlope, TUNING.maxSlope);
    const forward = new THREE.Vector3(dirX, slope(dirX, dirZ, half), dirZ).normalize();
    const right = new THREE.Vector3(-dirZ, slope(-dirZ, dirX, side), dirX).normalize();
    const up = right.clone().cross(forward).normalize();
    right.crossVectors(forward, up);
    car.matrix = new THREE.Matrix4().makeBasis(forward, up, right).setPosition(x, car.groundY + TUNING.roadLiftM, z);
    return car.matrix;
  }

  private distribute(camera: THREE.PerspectiveCamera, root: THREE.Object3D): void {
    if (!this.far) return;
    const half = (Math.min(Math.max(camera.fov, 1), 179) * Math.PI) / 360;
    const zoom = Math.max(1, Math.tan((TUNING.referenceFovDeg * Math.PI) / 360) / Math.tan(half));
    const forward = camera.getWorldDirection(new THREE.Vector3());
    const eye = camera.position;
    const parts = new Map<THREE.Object3D, boolean>();
    const near: { car: ParkedCar; d: number }[] = [];
    const rest: { car: ParkedCar; d: number }[] = [];
    for (const car of this.cars) {
      if (car.part) {
        let isShown = parts.get(car.part);
        if (isShown === undefined) parts.set(car.part, (isShown = isInside(car.part, root)));
        if (!isShown) continue;
      }
      const dx = car.x - eye.x;
      const dz = car.z - eye.z;
      const metres = Math.hypot(dx, car.groundY - eye.y, dz);
      // El zoom només acosta el que hi ha davant: els del darrere no gasten detall
      const isAhead = dx * forward.x + dz * forward.z > 0;
      const d = isAhead ? metres / zoom : metres;
      (d < TUNING.detailM ? near : rest).push({ car, d });
    }
    near.sort((a, b) => a.d - b.d);
    rest.push(...near.splice(TUNING.maxDetailed));

    const all = this.group.children as THREE.InstancedMesh[];
    for (const mesh of all) mesh.count = 0;
    const put = (mesh: THREE.InstancedMesh, matrix: THREE.Matrix4, color: THREE.Color | null) => {
      const i = mesh.count;
      mesh.count += 1;
      mesh.setMatrixAt(i, matrix);
      if (color) mesh.setColorAt(i, color);
    };
    for (const { car } of near) {
      const [gloss, trim] = this.detailed.get(car.type)!;
      put(gloss, this.matrixOf(car), car.color);
      put(trim, this.matrixOf(car), null);
    }
    const stretched = new THREE.Matrix4();
    const scale = new THREE.Vector3();
    for (const { car, d } of rest) {
      if (d < TUNING.simpleM) put(this.simple.get(car.type)!, this.matrixOf(car), car.color);
      else {
        const size = carSize(car.type);
        stretched.copy(this.matrixOf(car)).scale(scale.set(size.length, size.height, size.width));
        put(this.far, stretched, car.color);
      }
    }
    for (const mesh of all) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      // El descart per pantalla i l'autofocus fan servir l'esfera de totes les còpies
      mesh.computeBoundingSphere();
    }
  }
}
