import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';

/**
 * Elements de memòria històrica que el nivell no té: l'accés al refugi antiaeri del Parc Dalmau amb el seu
 * plafó, i el fragment de làpida del Pati de l'Ós.
 *
 * Posicions: el túnel i el plafó són a OpenStreetMap (way 1268341731 i node 11771052070); la làpida surt de
 * la fitxa 08035-283 de la Diputació de Barcelona. L'aspecte és PROVISIONAL: les fitxes només diuen que el
 * refugi té la boca al marge, parets de blocs de pedra i volta de maó pla. Cal una foto real per ajustar-lo.
 */

type GeoPoint = readonly [number, number];

/** Boca del túnel i punt cap on s'endinsa (OSM). */
const SHELTER_MOUTH: GeoPoint = [41.617213, 2.6594047];
const SHELTER_INNER: GeoPoint = [41.6174816, 2.6598222];
const SHELTER_BOARD: GeoPoint = [41.6171728, 2.6594286];
const SLAB: GeoPoint = [41.61721, 2.65884];

const TUNING = {
  /** El mur queda una mica enrere del punt del catàleg: des del darrere, el turó tapa el lloc. */
  wallSetbackM: 1,
  wallThicknessM: 0.55,
  wallHalfWidthM: 3.2,
  wallHeightM: 3.4,
  wingHalfWidthM: 5.4,
  archHalfWidthM: 0.9,
  archSpringM: 1.5,
  tunnelDepthM: 2.4,
  moundLengthM: 7.5,
  moundHeightM: 2.9,
};

/** Eixos locals d'un element: origen al terra, +z cap a qui el mira. */
interface Frame {
  group: THREE.Group;
  /** Alçada del terra, relativa a l'origen, en un punt local. */
  ground: (x: number, z: number) => number;
  toWorld: (x: number, z: number) => [number, number];
}

function canvasTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Filades de blocs o de maons a trencajunt; una repetició cobreix `sizeM` metres. */
function coursesTexture(rows: number, cols: number, tones: string[], joint: string, sizeM: number): THREE.CanvasTexture {
  const texture = canvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = joint;
    ctx.fillRect(0, 0, 256, 256);
    const h = 256 / rows;
    const w = 256 / cols;
    for (let r = 0; r < rows; r += 1) {
      for (let c = -1; c <= cols; c += 1) {
        ctx.fillStyle = tones[(r * 7 + ((c + cols) % cols) * 3) % tones.length];
        ctx.fillRect((c + (r % 2) / 2) * w + 2, r * h + 2, w - 4, h - 4);
      }
    }
  });
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.setScalar(1 / sizeM);
  return texture;
}

export class MemorySites {
  readonly group = new THREE.Group();

  private readonly stone = new THREE.MeshStandardMaterial({
    name: 'Memoria_Pedra',
    map: coursesTexture(4, 3, ['#a79c88', '#9a8f7b', '#b1a692', '#938974'], '#756c5c', 1.8),
    roughness: 0.95,
  });
  private readonly brick = new THREE.MeshStandardMaterial({
    name: 'Memoria_Mao',
    map: coursesTexture(8, 4, ['#a8674a', '#9c5d42', '#b17152'], '#8a7664', 1),
    roughness: 0.95,
    side: THREE.DoubleSide,
  });
  private readonly iron = new THREE.MeshStandardMaterial({ name: 'Memoria_Ferro', color: 0x2b2f33, roughness: 0.6, metalness: 0.4 });
  private readonly dark = new THREE.MeshBasicMaterial({ name: 'Memoria_Fosc', color: 0x0b0a09 });
  private readonly grass = new THREE.MeshStandardMaterial({ name: 'Memoria_Herba', color: 0x6e8f4e, roughness: 1, flatShading: true });

  constructor(
    scene: THREE.Scene,
    private readonly loader: CalellaLoader
  ) {
    this.group.name = 'Calella_Memory_Sites';
    scene.add(this.group);
    this.addShelter();
    this.addSlab();
  }

  /** Marc local amb l'origen a `at` i el davant girat cap a (dirX, dirZ). */
  private frame(at: THREE.Vector3, dirX: number, dirZ: number): Frame {
    const group = new THREE.Group();
    group.position.copy(at);
    group.rotation.y = Math.atan2(dirX, dirZ);
    this.group.add(group);
    const cos = Math.cos(group.rotation.y);
    const sin = Math.sin(group.rotation.y);
    const toWorld = (x: number, z: number): [number, number] => [at.x + x * cos + z * sin, at.z - x * sin + z * cos];
    const ground = (x: number, z: number) => this.loader.getGroundHeight(...toWorld(x, z)) - at.y;
    return { group, ground, toWorld };
  }

  private add(parent: THREE.Object3D, name: string, geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private addShelter(): void {
    const T = TUNING;
    const mouth = this.loader.latLonToGround(SHELTER_MOUTH[0], SHELTER_MOUTH[1], 0);
    const inner = this.loader.latLonToGround(SHELTER_INNER[0], SHELTER_INNER[1], 0);
    const len = Math.hypot(inner.x - mouth.x, inner.z - mouth.z);
    const inX = (inner.x - mouth.x) / len;
    const inZ = (inner.z - mouth.z) / len;
    const x = mouth.x + inX * T.wallSetbackM;
    const z = mouth.z + inZ * T.wallSetbackM;
    const f = this.frame(new THREE.Vector3(x, this.loader.getGroundHeight(x, z), z), -inX, -inZ);

    // Mur de pedra amb la boca en arc i dues ales que baixen seguint el pendent
    const W = T.wallHalfWidthM;
    const A = T.wingHalfWidthM;
    const r = T.archHalfWidthM;
    const base = Math.min(f.ground(-A, 0), f.ground(A, 0)) - 0.6;
    const wall = new THREE.Shape();
    wall.moveTo(-A, base);
    wall.lineTo(-r, base);
    wall.lineTo(-r, T.archSpringM);
    wall.absarc(0, T.archSpringM, r, Math.PI, 0, true);
    wall.lineTo(r, base);
    wall.lineTo(A, base);
    wall.lineTo(A, f.ground(A, 0) + 0.35);
    wall.lineTo(W, f.ground(W, 0) + 2.2);
    wall.lineTo(W, T.wallHeightM);
    wall.lineTo(-W, T.wallHeightM);
    wall.lineTo(-W, f.ground(-W, 0) + 2.2);
    wall.lineTo(-A, f.ground(-A, 0) + 0.35);
    const wallGeometry = new THREE.ExtrudeGeometry(wall, { depth: T.wallThicknessM, bevelEnabled: false, curveSegments: 10 });
    this.add(f.group, 'Memoria_Refugi_Mur', wallGeometry.translate(0, 0, -T.wallThicknessM), this.stone);
    this.add(f.group, 'Memoria_Refugi_Coronament', new THREE.BoxGeometry(W * 2 + 0.3, 0.18, T.wallThicknessM + 0.2), this.stone)
      .position.set(0, T.wallHeightM + 0.09, -T.wallThicknessM / 2);

    // Rosca de maó al voltant de l'arc
    const ring = new THREE.Shape();
    ring.absarc(0, T.archSpringM, r + 0.26, 0, Math.PI, false);
    ring.absarc(0, T.archSpringM, r, Math.PI, 0, true);
    this.add(f.group, 'Memoria_Refugi_Arc', new THREE.ExtrudeGeometry(ring, { depth: 0.06, bevelEnabled: false, curveSegments: 10 }), this.brick);

    // Primer tram de la galeria: parets de pedra, volta de maó i el fons, fosc
    const depth = T.tunnelDepthM;
    const vault = new THREE.CylinderGeometry(r, r, depth, 12, 1, true, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2);
    this.add(f.group, 'Memoria_Refugi_Volta', vault, this.brick).position.set(0, T.archSpringM, -T.wallThicknessM - depth / 2);
    const back = -T.wallThicknessM - depth;
    for (const side of [-1, 1]) {
      this.add(f.group, 'Memoria_Refugi_Paret', new THREE.BoxGeometry(0.2, T.archSpringM + 1, depth), this.stone)
        .position.set(side * (r + 0.1), (T.archSpringM - 1) / 2, -T.wallThicknessM - depth / 2);
    }
    this.add(f.group, 'Memoria_Refugi_Fons', new THREE.PlaneGeometry(r * 2 + 0.4, 3.4), this.dark).position.set(0, 1.2, back + 0.02);
    this.add(f.group, 'Memoria_Refugi_Llindar', new THREE.BoxGeometry(r * 2, 0.6, depth + T.wallThicknessM), this.stone)
      .position.set(0, -0.06, -(depth + T.wallThicknessM) / 2);

    // Reixa tancada: al joc no s'hi entra
    const bars: [number, number, number, number][] = [
      [r * 2, 0.06, 0, 0.42],
      [r * 2, 0.06, 0, T.archSpringM],
    ];
    for (let i = -3; i <= 3; i += 1) {
      const bx = i * 0.24;
      const top = T.archSpringM + Math.sqrt(r * r - bx * bx);
      bars.push([0.035, top - 0.24, bx, (top + 0.24) / 2]);
    }
    for (const [w, h, bx, by] of bars) {
      this.add(f.group, 'Memoria_Refugi_Reixa', new THREE.BoxGeometry(w, h, 0.04), this.iron).position.set(bx, by, -0.3);
    }

    this.addMound(f);
    this.addBoard(-inX, -inZ);

    const outline = (halfW: number, front: number, rear: number): [number, number][] =>
      [f.toWorld(-halfW, front), f.toWorld(halfW, front), f.toWorld(halfW, rear), f.toWorld(-halfW, rear)];
    this.loader.addSolidFootprint(outline(A, 0, -T.wallThicknessM));
    this.loader.addSolidFootprint(outline(W, 0, -T.moundLengthM * 0.65));
  }

  /** Terra que cobreix la galeria darrere del mur; segueix el pendent i s'hi fon. */
  private addMound(f: Frame): void {
    const T = TUNING;
    const cols = 10;
    const rows = 8;
    const positions: number[] = [];
    const index: number[] = [];
    for (let j = 0; j <= rows; j += 1) {
      const t = j / rows;
      const z = -T.wallThicknessM * 0.5 - t * T.moundLengthM;
      for (let i = 0; i <= cols; i += 1) {
        const s = (i / cols) * 2 - 1;
        const x = s * T.wingHalfWidthM;
        const rise = T.moundHeightM * (1 - s * s) * Math.cos((t * Math.PI) / 2);
        positions.push(x, f.ground(x, z) + rise - 0.05, z);
      }
    }
    for (let j = 0; j < rows; j += 1) {
      for (let i = 0; i < cols; i += 1) {
        const a = j * (cols + 1) + i;
        const b = a + cols + 1;
        index.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    // El prefix «Calella_» fa que recuperi el color per posició, com el terreny que l'envolta
    this.add(f.group, 'Calella_Memoria_Refugi_Turo', geometry, this.grass);
  }

  private addBoard(dirX: number, dirZ: number): void {
    const at = this.loader.latLonToGround(SHELTER_BOARD[0], SHELTER_BOARD[1], 0);
    const f = this.frame(new THREE.Vector3(at.x, at.y, at.z), dirX, dirZ);
    for (const side of [-0.55, 0.55]) {
      this.add(f.group, 'Memoria_Refugi_Plafo_Peu', new THREE.BoxGeometry(0.07, 2.1, 0.07), this.iron).position.set(side, 0.85, 0);
    }
    const face = new THREE.MeshStandardMaterial({
      name: 'Memoria_Refugi_Plafo',
      roughness: 0.7,
      map: canvasTexture(768, 640, (ctx) => {
        ctx.fillStyle = '#efe9dc';
        ctx.fillRect(0, 0, 768, 640);
        ctx.fillStyle = '#3b3a36';
        ctx.fillRect(0, 0, 768, 20);
        ctx.font = '700 64px Georgia, serif';
        ctx.fillText('Refugi antiaeri', 48, 130);
        ctx.fillText('del Parc', 48, 204);
        ctx.font = '38px Georgia, serif';
        ['Obert el 1937 per protegir', 'la població civil dels', 'bombardejos.', '', '4 d’abril de 1937', '24 de novembre de 1938'].forEach((line, i) =>
          ctx.fillText(line, 48, 296 + i * 54)
        );
      }),
    });
    this.add(f.group, 'Memoria_Refugi_Plafo_Marc', new THREE.BoxGeometry(1.26, 1.06, 0.05), this.iron).position.set(0, 1.45, 0.03);
    this.add(f.group, 'Memoria_Refugi_Plafo_Cara', new THREE.PlaneGeometry(1.2, 1), face).position.set(0, 1.45, 0.06);
  }

  /** Tram del mur de contenció del Pati de l'Ós amb el fragment de làpida reaprofitat. */
  private addSlab(): void {
    const at = this.loader.latLonToGround(SLAB[0], SLAB[1], 0);
    // De cara al pendent avall, com un mur de contenció
    const d = 6;
    const h = (x: number, z: number) => this.loader.getGroundHeight(at.x + x, at.z + z);
    const slopeX = h(-d, 0) - h(d, 0);
    const slopeZ = h(0, -d) - h(0, d);
    const slope = Math.hypot(slopeX, slopeZ) || 1;
    // Mig metre enrere del punt del catàleg, perquè es vegi des del davant i no des del darrere
    const back = new THREE.Vector3(at.x - (slopeX / slope) * 0.5, 0, at.z - (slopeZ / slope) * 0.5);
    back.y = this.loader.getGroundHeight(back.x, back.z);
    const f = this.frame(back, slopeX / slope, slopeZ / slope);
    this.add(f.group, 'Memoria_Lapida_Mur', new THREE.ExtrudeGeometry(
      new THREE.Shape([new THREE.Vector2(-3.5, -0.8), new THREE.Vector2(3.5, -0.8), new THREE.Vector2(3.5, 1.5), new THREE.Vector2(-3.5, 1.5)]),
      { depth: 0.5, bevelEnabled: false }
    ).translate(0, 0, -0.5), this.stone);
    const slab = new THREE.Shape([[-0.62, 0.42], [0.4, 0.42], [0.52, 0.7], [0.36, 1.1], [-0.62, 1.1]].map(([x, y]) => new THREE.Vector2(x, y)));
    const inscription = canvasTexture(512, 306, (ctx) => {
      ctx.fillStyle = '#cfc7b6';
      ctx.fillRect(0, 0, 512, 306);
      ctx.fillStyle = '#5d564a';
      ctx.font = '600 56px Georgia, serif';
      ['SEPU', 'AROMIR', 'LA VILA DE C'].forEach((line, i) => ctx.fillText(line, 26, 92 + i * 76, 420));
    });
    // Coordenades de textura en metres → el fragment ocupa la imatge sencera
    inscription.repeat.set(1 / 1.14, 1 / 0.68);
    inscription.offset.set(0.62 / 1.14, -0.42 / 0.68);
    inscription.wrapS = inscription.wrapT = THREE.ClampToEdgeWrapping;
    const slabMaterial = new THREE.MeshStandardMaterial({ name: 'Memoria_Lapida', map: inscription, roughness: 0.9 });
    this.add(f.group, 'Memoria_Lapida_Fragment', new THREE.ShapeGeometry(slab).translate(0, 0, 0.02), slabMaterial);
    this.loader.addSolidFootprint([f.toWorld(-3.5, 0), f.toWorld(3.5, 0), f.toWorld(3.5, -0.8), f.toWorld(-3.5, -0.8)]);
  }
}
