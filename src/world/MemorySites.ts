import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';

/**
 * Elements de memòria històrica que el nivell no té: l'accés al refugi antiaeri del Parc Dalmau amb el seu
 * plafó, el fragment de làpida del Pati de l'Ós i el monòlit del bombardeig del barri de Pequin.
 *
 * Posicions: el túnel i el plafó són a OpenStreetMap (way 1268341731 i node 11771052070); la làpida surt de
 * la fitxa 08035-283 de la Diputació de Barcelona. L'accés segueix les fotos de l'usuari, només com a referència
 * visual: passadís de rajola entre dos murs ocres esglaonats, porta en arc de planxa grisa, galeria il·luminada i dos
 * plafons grana dels Espais de Memòria. El lloc i l'eix surten del plànol del parc i del LiDAR (build_parc_dalmau.py),
 * que també hi obren el talús i hi posen els murs vermells amb banc. PROVISIONAL: les mides (± 0,3 m).
 *
 * El monòlit de Pequin sí que té foto (dues de l'usuari, només com a referència visual): dues planxes d'acer fosc amb peus
 * oberts i un full grana a cada cara. El lloc és el node 11771192769 i el plafó «Espais de Memòria» d'OpenStreetMap,
 * dut a la vorera de mar del carrer de la Riera, on és a la foto. PROVISIONAL: les mides (±0,2 m) i el text petit.
 */

type GeoPoint = readonly [number, number];

/** Boca del túnel i punt cap on s'endinsa (OSM). */
const SHELTER_MOUTH: GeoPoint = [41.617213, 2.6594047];
const SHELTER_INNER: GeoPoint = [41.6174816, 2.6598222];
const SHELTER_BOARD: GeoPoint = [41.6171728, 2.6594286];
const SLAB: GeoPoint = [41.61721, 2.65884];
/** Monòlit de Pequin; ha de coincidir amb `monolit_barri_pequin` a locations.json. */
const STELE: GeoPoint = [41.613281, 2.656197];
/** Direcció del carrer de la Riera cap a l'església (metres locals, OSM): les dues cares hi miren de cara. */
const STELE_STREET = { x: 0.954, z: -0.3 };

const TUNING = {
  /** Sense la peça detallada del parc, la porta queda enrere del punt del catàleg i un turó tapa la galeria. */
  shelterSetbackM: 4.6,
  shelterHalfM: 1.05,
  sideWallM: 0.3,
  /** Murs del passadís, de la porta cap enfora: [llargada, alçada]. */
  sideSteps: [[0.75, 2.5], [0.75, 2.12], [0.9, 1.76], [2.2, 1.4]] as [number, number][],
  archHalfWidthM: 0.92,
  archSpringM: 1.12,
  tunnelDepthM: 9,
  moundLengthM: 11,
  moundHeightM: 3.1,
  steleWidthM: 0.62,
  steleHeightM: 2.3,
  steleGapM: 0.17,
  steleFootM: 0.2,
};

/** Textos propis dels plafons: resums dels fets de les fitxes, no la transcripció dels reals. */
const STELE_TEXT = {
  pequin: {
    title: ['Bombardeig del 24 de', 'novembre de 1938 a Calella'],
    text: ['Les bombes van caure sobre el barri', 'de Pequin, el barri dels pescadors.', 'Hi van morir tres persones i n’hi va', 'haver diverses de ferides.', '', 'Unes quaranta cases van quedar', 'malmeses.'],
  },
  bombardejos: {
    title: ['Bombardeigs contra', 'la població civil'],
    text: ['Durant la Guerra Civil, la vila va', 'obrir refugis per protegir la gent', 'dels atacs des de l’aire.', '', 'El refugi del Parc es va fer', 'l’any 1937.'],
  },
  refugi: {
    title: ['Refugi Antiaeri', 'del Parc'],
    text: ['Obert el 1937 per protegir la', 'població civil dels bombardejos.', '', 'La galeria principal fa', 'seixanta-sis metres.'],
  },
  ruta: {
    title: ['Ruta dels Espais de', 'Memòria de Calella'],
    text: ['Els llocs de la vila que recorden', 'la Guerra Civil: refugis, barris', 'bombardejats i memorials.'],
  },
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
  /** Ocre amb regalims i taques d'humitat. */
  private readonly ochre = new THREE.MeshStandardMaterial({
    name: 'Memoria_Ocre',
    roughness: 0.95,
    map: this.stained(),
  });
  private readonly ochreCap = new THREE.MeshStandardMaterial({ name: 'Memoria_Ocre_Coronament', color: 0xc79c68, roughness: 0.95 });
  private readonly tile = new THREE.MeshStandardMaterial({
    name: 'Memoria_Rajola',
    map: coursesTexture(3, 3, ['#b4674c', '#a85c43', '#bb7357'], '#9c7f68', 1.2),
    roughness: 0.9,
  });
  private readonly concrete = new THREE.MeshStandardMaterial({ name: 'Memoria_Formigo', color: 0xb9b3a5, roughness: 0.95 });
  private readonly door = new THREE.MeshStandardMaterial({ name: 'Memoria_Planxa', color: 0x8b8a88, roughness: 0.55, metalness: 0.2 });
  /** Dins la galeria no hi arriba el sol: els materials porten una mica de llum càlida pròpia. */
  private readonly vault = new THREE.MeshStandardMaterial({
    name: 'Memoria_Volta',
    map: coursesTexture(5, 3, ['#a98663', '#9d7a58', '#b3906d'], '#6d5540', 1.4),
    emissive: 0x3a2412,
    roughness: 0.95,
    side: THREE.DoubleSide,
  });
  private readonly lamp = new THREE.MeshBasicMaterial({ name: 'Memoria_Llum', color: 0xffe3b0 });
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
    this.addStele();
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

  /** Arrebossat ocre envellit; una repetició cobreix 3 m. */
  private stained(): THREE.CanvasTexture {
    const map = canvasTexture(256, 256, (ctx) => {
      ctx.fillStyle = '#dcb074';
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 90; i += 1) {
        const x = (i * 97) % 256;
        const y = (i * 53) % 256;
        ctx.globalAlpha = 0.1 + (i % 4) * 0.04;
        ctx.fillStyle = ['#b98a50', '#ebcb94', '#9a835c', '#d3a05c'][i % 4];
        ctx.fillRect(x, y, 6 + (i % 5) * 5, 24 + (i % 7) * 14);
      }
    });
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.setScalar(1 / 3);
    return map;
  }

  /** Caixa apoiada a `y`, amb la textura en metres. */
  private block(parent: THREE.Object3D, name: string, material: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number): THREE.Mesh {
    const geometry = new THREE.BoxGeometry(w, h, d);
    const { uv, normal } = geometry.attributes;
    for (let i = 0; i < uv.count; i += 1) {
      const across = Math.abs(normal.getX(i)) > 0.5 ? d : w;
      const up = Math.abs(normal.getY(i)) > 0.5 ? d : h;
      uv.setXY(i, uv.getX(i) * across, uv.getY(i) * up);
    }
    const mesh = this.add(parent, name, geometry, material);
    mesh.position.set(x, y + h / 2, z);
    return mesh;
  }

  private addShelter(): void {
    const T = TUNING;
    const real = this.loader.getParkPatch()?.data.shelter;
    let f: Frame;
    if (real) {
      const a = THREE.MathUtils.degToRad(real.r);
      f = this.frame(new THREE.Vector3(real.x, real.z, -real.y), Math.cos(a), -Math.sin(a));
    } else {
      const mouth = this.loader.latLonToGround(SHELTER_MOUTH[0], SHELTER_MOUTH[1], 0);
      const inner = this.loader.latLonToGround(SHELTER_INNER[0], SHELTER_INNER[1], 0);
      const len = Math.hypot(inner.x - mouth.x, inner.z - mouth.z);
      const [inX, inZ] = [(inner.x - mouth.x) / len, (inner.z - mouth.z) / len];
      const x = mouth.x + inX * T.shelterSetbackM;
      const z = mouth.z + inZ * T.shelterSetbackM;
      f = this.frame(new THREE.Vector3(x, this.loader.getGroundHeight(mouth.x, mouth.z), z), -inX, -inZ);
    }
    const g = f.group;
    const half = real?.half ?? T.shelterHalfM;
    const outer = half + T.sideWallM;
    const r = T.archHalfWidthM;
    const spring = T.archSpringM;

    // Paret del fons amb la boca en arc, llinda sortida i dos daus a les puntes
    const wall = new THREE.Shape();
    wall.moveTo(-outer, -0.6);
    wall.lineTo(-r, -0.6);
    wall.lineTo(-r, spring);
    wall.absarc(0, spring, r, Math.PI, 0, true);
    wall.lineTo(r, -0.6);
    wall.lineTo(outer, -0.6);
    wall.lineTo(outer, 2.5);
    wall.lineTo(-outer, 2.5);
    this.add(g, 'Memoria_Refugi_Mur', new THREE.ExtrudeGeometry(wall, { depth: 0.35, bevelEnabled: false, curveSegments: 12 }).translate(0, 0, -0.35), this.ochre);
    this.block(g, 'Memoria_Refugi_Cornisa', this.ochreCap, outer * 2 + 0.1, 0.07, 0.5, 0, 2.3, -0.12);
    this.block(g, 'Memoria_Refugi_Llinda', this.ochre, outer * 2, 0.36, 0.42, 0, 2.5, -0.16);
    for (const side of [-1, 1]) this.block(g, 'Memoria_Refugi_Dau', this.ochre, 0.44, 0.56, 0.46, side * (outer - 0.2), 2.46, -0.16);

    // Murs del passadís, que baixen a graons cap enfora
    for (const side of [-1, 1]) {
      let from = 0;
      for (const [len, height] of T.sideSteps) {
        const x = side * (half + T.sideWallM / 2);
        this.block(g, 'Memoria_Refugi_Mur', this.ochre, T.sideWallM, height + 0.6, len, x, -0.6, from + len / 2);
        this.block(g, 'Memoria_Refugi_Coronament', this.ochreCap, T.sideWallM + 0.08, 0.06, len + 0.04, x, height, from + len / 2);
        from += len;
      }
    }
    const reach = T.sideSteps.reduce((sum, [len]) => sum + len, 0);
    this.block(g, 'Memoria_Refugi_Rajola', this.tile, half * 2, 0.5, reach, 0, -0.46, reach / 2);
    this.block(g, 'Memoria_Refugi_Llindar', this.concrete, outer * 2 + 0.3, 0.5, 0.35, 0, -0.47, reach + 0.15);

    // Portes de planxa grisa, obertes i arrambades als murs
    for (const side of [-1, 1]) {
      const leaf = new THREE.Shape();
      leaf.moveTo(0, 0.06);
      leaf.lineTo(r - 0.02, 0.06);
      leaf.lineTo(r - 0.02, spring + r);
      leaf.absarc(r - 0.02, spring, r, Math.PI / 2, Math.PI, false);
      const door = this.add(g, 'Memoria_Refugi_Porta', new THREE.ExtrudeGeometry(leaf, { depth: 0.04, bevelEnabled: false, curveSegments: 8 }), this.door);
      door.position.set(side * r, 0, 0.03);
      door.rotation.y = side > 0 ? -Math.PI / 2 + 0.1 : -Math.PI / 2 - 0.1;
    }

    this.addGallery(g, r, spring);
    if (real) {
      real.boards.forEach(([x, y, z, facing], i) => this.addBoard(new THREE.Vector3(x, z, -y), facing, i === 0));
      return;
    }
    this.addMound(f, outer);
    const board = this.loader.latLonToGround(SHELTER_BOARD[0], SHELTER_BOARD[1], 0);
    this.addBoard(new THREE.Vector3(board.x, board.y, board.z), -130, true);
    for (const side of [-1, 1]) {
      this.loader.addSolidFootprint([f.toWorld(side * half, 0), f.toWorld(side * outer, 0), f.toWorld(side * outer, reach), f.toWorld(side * half, reach)]);
    }
    this.loader.addSolidFootprint([f.toWorld(-outer, 0.1), f.toWorld(outer, 0.1), f.toWorld(outer, -T.moundLengthM * 0.65), f.toWorld(-outer, -T.moundLengthM * 0.65)]);
  }

  /** Galeria: parets de pedra, volta de peces, plafons vermells, llums i la reixa. Al joc no s'hi entra. */
  private addGallery(g: THREE.Object3D, r: number, spring: number): void {
    const depth = TUNING.tunnelDepthM;
    const middle = -0.35 - depth / 2;
    const vault = new THREE.CylinderGeometry(r, r, depth, 14, 1, true, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2);
    const { uv } = vault.attributes;
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getY(i) * depth, uv.getX(i) * Math.PI * r);
    this.add(g, 'Memoria_Refugi_Volta', vault, this.vault).position.set(0, spring, middle);
    const wall = this.stone.clone();
    wall.name = 'Memoria_Galeria_Pedra';
    wall.emissive.setHex(0x2a1c10);
    const floor = new THREE.MeshStandardMaterial({ name: 'Memoria_Galeria_Terra', color: 0x9b8160, emissive: 0x24180c, roughness: 1 });
    const board = new THREE.MeshStandardMaterial({ name: 'Memoria_Galeria_Plafo', color: 0xa3283a, emissive: 0x2c0a10, roughness: 0.7 });
    for (const side of [-1, 1]) {
      this.block(g, 'Memoria_Refugi_Paret', wall, 0.2, spring + 0.5, depth, side * (r + 0.1), -0.5, middle);
      for (let i = 0; i < 4; i += 1) {
        const panel = this.add(g, 'Memoria_Refugi_Plafo_Galeria', new THREE.BoxGeometry(0.03, 0.62, 1.2), board);
        panel.position.set(side * (r - 0.17), spring + 0.35, -1.9 - i * 1.9);
        panel.rotation.z = side * 0.5;
      }
    }
    this.block(g, 'Memoria_Refugi_Terra', floor, r * 2, 0.3, depth + 0.35, 0, -0.28, middle + 0.17);
    for (let i = 0; i < 4; i += 1) {
      this.add(g, 'Memoria_Refugi_Llum', new THREE.IcosahedronGeometry(0.055, 1), this.lamp).position.set(0, spring + r - 0.12, -1.2 - i * 2.2);
    }
    this.add(g, 'Memoria_Refugi_Fons', new THREE.PlaneGeometry(r * 2 + 0.4, 3.2), this.dark).position.set(0, 1.1, -0.3 - depth);
    // Reixa de barres amb el passamà travesser
    for (let i = -5; i <= 5; i += 1) {
      const x = (i * r) / 5.5;
      const top = spring + Math.sqrt(r * r - x * x) - 0.02;
      this.block(g, 'Memoria_Refugi_Reixa', this.iron, 0.025, top, 0.025, x, 0, -1.1);
    }
    for (const y of [0.12, 1.05]) this.block(g, 'Memoria_Refugi_Reixa', this.iron, r * 2, 0.045, 0.045, 0, y, -1.1);
  }

  /** Terra que cobreix la galeria darrere del mur; segueix el pendent i s'hi fon. */
  private addMound(f: Frame, halfWidth: number): void {
    const T = TUNING;
    const cols = 10;
    const rows = 8;
    const positions: number[] = [];
    const index: number[] = [];
    for (let j = 0; j <= rows; j += 1) {
      const t = j / rows;
      const z = -0.2 - t * T.moundLengthM;
      for (let i = 0; i <= cols; i += 1) {
        const s = (i / cols) * 2 - 1;
        const x = s * (halfWidth + 3);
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

  /** Plafó dels Espais de Memòria: full grana damunt d'una planxa d'acer rovellat. `facing` en graus, 0 = est. */
  private addBoard(at: THREE.Vector3, facing: number, shelter: boolean): void {
    const a = THREE.MathUtils.degToRad(facing);
    const f = this.frame(at, Math.cos(a), -Math.sin(a));
    const steel = new THREE.MeshStandardMaterial({ name: 'Memoria_Acer', color: 0x4d3a36, roughness: 0.85 });
    for (const z of [-0.08, 0.08]) this.block(f.group, 'Memoria_Refugi_Plafo_Planxa', steel, 0.62, 2.45, 0.035, 0, -0.15, z);
    this.block(f.group, 'Memoria_Refugi_Plafo_Anima', steel, 0.5, 2.3, 0.13, 0, -0.15, 0);
    for (const side of [1, -1]) {
      const face = this.add(f.group, 'Memoria_Refugi_Plafo_Cara', new THREE.PlaneGeometry(0.58, 1.42), this.stelePanel(shelter ? 'refugi' : 'ruta'));
      face.position.set(0, 1.56, side * 0.099);
      if (side < 0) face.rotation.y = Math.PI;
    }
  }

  /** Tram del mur de contenció del Pati de l'Ós amb el fragment de làpida reaprofitat. */
  private addSlab(): void {
    const real = this.loader.getParkPatch()?.data.slab;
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
    // Amb el parc detallat el mur ja hi és, de cara a l'est; si no, se'n fa un tram
    const f = real ? this.frame(new THREE.Vector3(real.x, real.z, -real.y), 1, 0) : this.frame(back, slopeX / slope, slopeZ / slope);
    if (!real) this.add(f.group, 'Memoria_Lapida_Mur', new THREE.ExtrudeGeometry(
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
    if (!real) this.loader.addSolidFootprint([f.toWorld(-3.5, 0), f.toWorld(3.5, 0), f.toWorld(3.5, -0.8), f.toWorld(-3.5, -0.8)]);
  }

  /** Monòlit del bombardeig del barri de Pequin: dues planxes d'acer separades, amb el plafó dels Espais de Memòria. */
  private addStele(): void {
    const { steleWidthM: w, steleHeightM: h, steleGapM: gap, steleFootM: foot } = TUNING;
    const steel = new THREE.MeshStandardMaterial({ name: 'Memoria_Acer', color: 0x6e453a, roughness: 0.8 });
    const at = this.loader.latLonToGround(STELE[0], STELE[1], 0);
    const f = this.frame(new THREE.Vector3(at.x, at.y, at.z), -STELE_STREET.x, -STELE_STREET.z);
    const plateH = h - foot;
    for (const side of [-1, 1]) {
      const plate = this.add(f.group, 'Memoria_Pequin_Planxa', new THREE.BoxGeometry(w, plateH, 0.035), steel);
      plate.position.set(0, foot + plateH / 2, side * (gap / 2));
      // Peus: xapes que s'obren cap enfora des de la vora de la planxa
      for (const x of [-w / 2 + 0.02, w / 2 - 0.02]) {
        const shape = new THREE.Shape([[0, foot + 0.22], [side * 0.05, foot + 0.05], [side * 0.13, -0.1], [side * 0.03, -0.1], [0, foot]].map(([a, b]) => new THREE.Vector2(a, b)));
        const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.035, bevelEnabled: false }).rotateY(-Math.PI / 2);
        this.add(f.group, 'Memoria_Pequin_Peu', geometry, steel).position.set(x + 0.0175, 0, side * (gap / 2));
      }
      const face = this.add(f.group, 'Memoria_Pequin_Plafo', new THREE.PlaneGeometry(w - 0.04, 1.42), this.stelePanel(side === 1 ? 'pequin' : 'bombardejos'));
      face.position.set(0, h - 0.73, side * (gap / 2 + 0.021));
      if (side === -1) face.rotation.y = Math.PI;
    }
    this.add(f.group, 'Memoria_Pequin_Anima', new THREE.BoxGeometry(w - 0.12, plateH - 0.1, gap - 0.02), steel).position.set(0, foot + plateH / 2, 0);
    const hw = w / 2;
    this.loader.addSolidFootprint([f.toWorld(-hw, 0.2), f.toWorld(hw, 0.2), f.toWorld(hw, -0.2), f.toWorld(-hw, -0.2)]);
  }

  /** Full grana del monòlit. El text és un resum propi dels fets de la fitxa, no la transcripció del plafó real. */
  private stelePanel(kind: 'pequin' | 'bombardejos' | 'refugi' | 'ruta'): THREE.MeshStandardMaterial {
    const front = kind === 'pequin';
    const sheet = STELE_TEXT[kind];
    const W = 580;
    const H = 1420;
    const map = canvasTexture(W, H, (ctx) => {
      ctx.fillStyle = '#6b2738';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#c4293c';
      ctx.fillRect(0, 0, W, 92);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 34px Arial, sans-serif';
      ctx.fillText('memorial', 40, 42);
      ctx.fillText('democràtic', 40, 76);
      ctx.fillRect(40, 140, 92, 92);
      ctx.font = '700 52px Arial, sans-serif';
      ctx.fillText('Espais', 158, 180);
      ctx.fillText('de Memòria', 158, 232);
      ctx.fillStyle = '#6b2738';
      for (const y of [156, 180, 204]) ctx.fillRect(58, y, 56, 12);
      ctx.fillRect(58, 156, 12, 60);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 33px Arial, sans-serif';
      sheet.title.forEach((l, i) => ctx.fillText(l, 40, 320 + i * 40));
      ctx.font = '25px Arial, sans-serif';
      sheet.text.forEach((l, i) => ctx.fillText(l, 40, 430 + i * 35));
      // Dues vistes de carrer esquemàtiques, en sèpia: el plafó real hi porta fotografies antigues
      for (const [x, y] of front ? [[40, 800], [300, 800]] : [[40, 740], [300, 980]]) {
        const pw = 240;
        const ph = 200;
        ctx.fillStyle = '#d8c7a4';
        ctx.fillRect(x, y, pw, ph);
        ctx.fillStyle = '#6d5a40';
        ctx.beginPath();
        ctx.moveTo(x, y + 20); ctx.lineTo(x + 95, y + 88); ctx.lineTo(x + 95, y + 122); ctx.lineTo(x, y + 180);
        ctx.fill();
        ctx.fillStyle = '#8b7452';
        ctx.beginPath();
        ctx.moveTo(x + pw, y + 40); ctx.lineTo(x + 140, y + 92); ctx.lineTo(x + 140, y + 122); ctx.lineTo(x + pw, y + 172);
        ctx.fill();
        ctx.fillRect(x + 104, y + 60, 16, 60);
        ctx.fillStyle = '#ffffff';
      }
      ctx.font = '700 26px Arial, sans-serif';
      ctx.fillText('Ajuntament de Calella', 40, H - 60);
    });
    return new THREE.MeshStandardMaterial({ name: 'Memoria_Pequin_Full', map, roughness: 0.6 });
  }
}
