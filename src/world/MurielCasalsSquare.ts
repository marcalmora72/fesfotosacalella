import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CalellaLoader } from '../CalellaLoader';
import { FACADE, facadeToWorld, SQUARE, worldToFacade } from './MurielCasalsPlan';
import { seeded } from './PasseigGarden';

/**
 * Plaça de Muriel Casals i Couturier: la plataforma del porxo de la seu amb els graons, el mur baix i la rampa, el
 * mural de la costa, el monument del bombardeig (una placa de ferro a terra) i l'accés a l'escola El Far.
 *
 * Fonts: posició de la placa, node 11771059771 d'OpenStreetMap i fitxa 08035-231 de la Diputació de Barcelona («Placa en
 * record al bombardeig de Calella», Jaume Font Barceló, 2021); mural, fitxa 08035-322. Les mides surten de vistes
 * públiques de Street View (febrer de 2025), que només s'han mirat: el mural i la placa són dibuixos propis.
 * PROVISIONAL: mides ±0,2 m, detall del relleu de la placa i text del plafó, que és un resum propi.
 */

/** u sobre la façana, d cap enfora (m). Les alçades són absolutes, com les del relleu. */
const PLATFORM = { u0: 0, levelU: 14.5, endU: 20.4, d: 6.15, frontD: 8.95, floorM: 11.3, stepM: 0.14, treadM: 0.36, steps: 4 };
const LOW_WALL = { u0: 8.52, u1: 17.3, thickM: 0.3 };
const MURAL = { u: 8.4, d0: 6.0, d1: 10.1, topM: 12.23, baseM: 10.72, thickM: 0.2 };
/** Entrada de l'escola; ha de coincidir amb ESC_* de blender/heroes/llobet_guri.py, que en fa la geometria. */
const SCHOOL = { u0: 21.4, u1: 25.9, landingD: 1.97, treadM: 0.3, steps: 6, floorM: 11.22 };
const PLAQUE = { u: 15.7, d: 7.23, sizeM: 0.62 };
const PANEL = { u: 16.75, centreM: 10.98, widthM: 0.42, heightM: 0.48 };
/** El paviment es dibuixa una mica per sobre del relleu, que hi continua a sota. */
const PAVING_LIFT_M = 0.06;
const RED_BANDS: readonly (readonly [number, number])[] = [[8.7, 10.3], [15.0, 16.9]];
const BANDS_D: readonly [number, number] = [6.2, 14.4];
const TREES: readonly (readonly [number, number])[] = [[9.75, 7.25], [14.3, 7.0]];
const RAILING = { d: 9.0, u0: 23.1, u1: 33.6, bayM: 1.5, heightM: 0.95 };
const SIGN_POST = { u: 27.1, d: 6.45 };

type Bucket = 'formigo' | 'paviment' | 'graons' | 'vermell' | 'escorça' | 'ferro' | 'rovell' | 'gelosia' | 'acer' | 'groc' | 'blau' | 'terra';

/** Es trepitgen: «Formigo» al nom fa que les passes hi sonin com al carrer (SurfaceProbe). */
const GROUND: ReadonlySet<Bucket> = new Set<Bucket>(['paviment', 'vermell', 'graons', 'formigo']);

const COLORS: Record<Bucket, number> = {
  formigo: 0xbdb9ae, paviment: 0xa6a298, graons: 0xc6c2b7, vermell: 0x96685d, escorça: 0x7a6e60, ferro: 0x4a4038, rovell: 0x6d4433,
  gelosia: 0xa97a6c, acer: 0x9aa0a6, groc: 0xe0b11c, blau: 0x2f8fd0, terra: 0x6a5644,
};

function canvasTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void, isColor = true): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx);
  const texture = new THREE.CanvasTexture(canvas);
  if (isColor) texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Relleu de la placa en grisos (clar = surt cap enfora): dues bombes, ones de xoc al voltant d'una roda, engranatges i text. */
function drawPlaqueRelief(ctx: CanvasRenderingContext2D, S: number): void {
  ctx.fillStyle = '#6a6a6a';
  ctx.fillRect(0, 0, S, S);
  const wheel = { x: S * 0.6, y: S * 0.62 };
  ctx.lineCap = 'round';
  for (let k = 9; k >= 1; k -= 1) {
    ctx.strokeStyle = k % 2 ? '#a8a8a8' : '#4c4c4c';
    ctx.lineWidth = S * 0.022;
    ctx.beginPath();
    ctx.arc(wheel.x, wheel.y, S * (0.11 + k * 0.042), 0, Math.PI * 2);
    ctx.stroke();
  }
  const gear = (x: number, y: number, r: number, teeth: number, spokes: number) => {
    ctx.fillStyle = '#d2d2d2';
    ctx.beginPath();
    for (let i = 0; i < teeth * 4; i += 1) {
      const a = (i / (teeth * 4)) * Math.PI * 2;
      const rr = i % 4 < 2 ? r : r * 0.86;
      ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.fill();
    ctx.fillStyle = '#3c3c3c';
    ctx.beginPath();
    ctx.arc(x, y, r * 0.66, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d2d2d2';
    ctx.lineWidth = r * 0.15;
    for (let i = 0; i < spokes; i += 1) {
      const a = (i / spokes) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * r * 0.7, y + Math.sin(a) * r * 0.7);
      ctx.stroke();
    }
    ctx.fillStyle = '#e4e4e4';
    ctx.beginPath();
    ctx.arc(x, y, r * 0.2, 0, Math.PI * 2);
    ctx.fill();
  };
  gear(wheel.x, wheel.y, S * 0.135, 18, 6);
  gear(S * 0.86, S * 0.84, S * 0.065, 11, 4);
  gear(S * 0.76, S * 0.92, S * 0.042, 9, 4);
  const bomb = (x: number, y: number, scale: number, tilt: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.scale(scale, scale);
    ctx.fillStyle = '#2f2f2f';
    ctx.beginPath();
    ctx.ellipse(S * 0.012, S * 0.012, S * 0.062, S * 0.155, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f0f0f0';
    ctx.beginPath();
    ctx.ellipse(0, 0, S * 0.056, S * 0.15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-S * 0.018, -S * 0.12);
    ctx.lineTo(-S * 0.062, -S * 0.225);
    ctx.lineTo(S * 0.062, -S * 0.225);
    ctx.lineTo(S * 0.018, -S * 0.12);
    ctx.fill();
    ctx.fillStyle = '#8c8c8c';
    ctx.fillRect(-S * 0.006, -S * 0.225, S * 0.012, S * 0.09);
    ctx.fillRect(-S * 0.055, -S * 0.02, S * 0.11, S * 0.01);
    ctx.restore();
  };
  bomb(S * 0.2, S * 0.33, 1, 0.12);
  bomb(S * 0.4, S * 0.27, 0.82, 0.12);
  ctx.fillStyle = '#ededed';
  ctx.textAlign = 'left';
  ctx.font = `700 ${S * 0.066}px Arial, sans-serif`;
  ctx.fillText('CIUTAT', S * 0.56, S * 0.115, S * 0.38);
  ctx.fillText('BOMBARDEJADA', S * 0.56, S * 0.185, S * 0.38);
  ctx.font = `700 ${S * 0.05}px Arial, sans-serif`;
  ctx.fillText('04-04-1937', S * 0.06, S * 0.7, S * 0.26);
  ctx.fillText('GUERRA CIVIL', S * 0.06, S * 0.77, S * 0.28);
  ctx.font = `${S * 0.032}px Arial, sans-serif`;
  ctx.fillText('Ajuntament de Calella', S * 0.06, S * 0.93, S * 0.34);
  ctx.strokeStyle = '#c8c8c8';
  ctx.lineWidth = S * 0.02;
  ctx.strokeRect(S * 0.018, S * 0.018, S * 0.964, S * 0.964);
}

function plaqueMaterial(): THREE.MeshStandardMaterial {
  const S = 1024;
  const relief = canvasTexture(S, S, (ctx) => drawPlaqueRelief(ctx, S), false);
  // El mateix dibuix, tenyit de bronze fosc: les arestes que sobresurten hi queden més polides
  const map = canvasTexture(S, S, (ctx) => {
    drawPlaqueRelief(ctx, S);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = '#eab488';
    ctx.fillRect(0, 0, S, S);
  });
  return new THREE.MeshStandardMaterial({ name: 'Placa_Bombardeig', map, bumpMap: relief, bumpScale: 3, roughness: 0.5, metalness: 0.1 });
}

/** Plafó «Espais de Memòria» del mur, amb un resum propi dels fets de la fitxa. */
function drawPanel(ctx: CanvasRenderingContext2D, W: number, H: number): void {
  ctx.fillStyle = '#5b2233';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#c4293c';
  ctx.fillRect(0, 0, W, H * 0.12);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 26px Arial, sans-serif';
  ctx.fillText('memorial democràtic', 30, 46);
  ctx.font = '700 44px Arial, sans-serif';
  ctx.fillText('Espais de Memòria', 30, 140);
  ctx.font = '700 28px Arial, sans-serif';
  ctx.fillText('Bombardeig del 4 d’abril de 1937', 30, 205);
  ctx.font = '23px Arial, sans-serif';
  [
    'Una bomba va caure en aquest punt i va fer',
    'danys importants a la fàbrica Llobet-Guri.',
    'No hi va haver cap víctima.',
    '',
    'La peça de terra és de l’artista Jaume Font',
    'i recorda els llocs bombardejats de la vila',
    'durant la Guerra Civil.',
  ].forEach((line, i) => ctx.fillText(line, 30, 258 + i * 32, W - 60));
  ctx.font = '700 22px Arial, sans-serif';
  ctx.fillText('Ajuntament de Calella', 30, H - 34);
}

/** Costa de les Roques vista entre pins: composició pròpia en l'esperit del mural de la plaça. */
function drawMural(ctx: CanvasRenderingContext2D, W: number, H: number): void {
  const random = seeded(1945);
  const sky = ctx.createLinearGradient(0, 0, 0, H * 0.3);
  sky.addColorStop(0, '#8fd0e0');
  sky.addColorStop(1, '#d5ecec');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  const sea = ctx.createLinearGradient(0, H * 0.18, 0, H * 0.8);
  sea.addColorStop(0, '#1c7f9c');
  sea.addColorStop(0.55, '#2ba5b0');
  sea.addColorStop(1, '#7fd0c8');
  ctx.fillStyle = sea;
  ctx.fillRect(0, H * 0.18, W, H);
  // Pinzellades de l'aigua
  for (let i = 0; i < 900; i += 1) {
    const y = H * (0.19 + 0.6 * random());
    ctx.fillStyle = ['rgba(255,255,255,.30)', 'rgba(13,92,122,.35)', 'rgba(120,214,206,.35)'][Math.floor(random() * 3)];
    ctx.fillRect(random() * W, y, 12 + random() * 46 * (y / H), 2 + random() * 3);
  }
  const blob = (x: number, y: number, r: number, color: string, squash = 0.7) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * squash, random() * 0.6 - 0.3, 0, Math.PI * 2);
    ctx.fill();
  };
  const scatter = (count: number, cx: number, cy: number, sx: number, sy: number, r0: number, r1: number, colors: string[], squash?: number) => {
    for (let i = 0; i < count; i += 1) {
      const a = random() * Math.PI * 2;
      const k = Math.sqrt(random());
      blob(cx + Math.cos(a) * sx * k, cy + Math.sin(a) * sy * k, r0 + random() * (r1 - r0), colors[Math.floor(random() * colors.length)], squash);
    }
  };
  const ROCK = ['#c79a80', '#b07f6a', '#8d6456', '#dcb79b', '#75524a'];
  const PINE = ['#1f4a33', '#2d6440', '#3f7d49', '#173a2b', '#5a934f'];
  // Escuma i roques dins de l'aigua
  scatter(120, W * 0.27, H * 0.52, W * 0.1, H * 0.1, 4, 13, ['rgba(255,255,255,.8)', 'rgba(233,247,246,.7)']);
  scatter(120, W * 0.27, H * 0.45, W * 0.055, H * 0.12, 8, 24, ROCK);
  scatter(90, W * 0.4, H * 0.62, W * 0.07, H * 0.1, 8, 24, ROCK);
  // Penya-segat de la dreta, de roca i sotabosc
  scatter(700, W * 0.78, H * 0.88, W * 0.34, H * 0.28, 10, 34, [...ROCK, '#6b4a3c', '#a5563f', '#4c5a38']);
  scatter(240, W * 0.84, H * 0.72, W * 0.2, H * 0.12, 8, 24, ['#7d8f45', '#55703a', '#a5563f', '#c98a52', '#39502f']);
  // Pins inclinats pel vent
  const pine = (x: number, base: number, top: number, lean: number, spread: number) => {
    ctx.strokeStyle = '#4b3329';
    ctx.lineCap = 'round';
    for (const [dx, dy, width] of [[lean, top, 15], [lean - spread * 0.55, top + H * 0.05, 9], [lean + spread * 0.5, top + H * 0.03, 9]]) {
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x, base);
      ctx.quadraticCurveTo(x + lean * 0.2, (base + top) / 2, x + dx, dy);
      ctx.stroke();
    }
    scatter(260, x + lean, top, spread, H * 0.13, 8, 24, PINE, 0.6);
  };
  pine(W * 0.56, H * 0.78, H * 0.24, W * 0.05, W * 0.14);
  pine(W * 0.72, H * 0.72, H * 0.19, W * 0.04, W * 0.12);
  pine(W * 0.93, H * 0.7, H * 0.17, W * 0.02, W * 0.11);
  // Flors del primer terme
  scatter(520, W * 0.18, H * 0.93, W * 0.24, H * 0.14, 5, 17, ['#4d6b3b', '#6f8f4a', '#d98aa8', '#efb2c6', '#b86a94', '#f3e3da', '#8c6fae']);
  scatter(220, W * 0.52, H * 0.97, W * 0.2, H * 0.09, 5, 15, ['#5f7a3e', '#d98aa8', '#efb2c6', '#e8c65f', '#a5563f']);
  // Placa amb el nom de la plaça
  ctx.fillStyle = '#d9d6cc';
  ctx.fillRect(W * 0.025, H * 0.05, W * 0.085, H * 0.13);
  ctx.fillStyle = '#33363a';
  ctx.font = `700 ${H * 0.026}px Arial, sans-serif`;
  ctx.textAlign = 'center';
  ['Plaça', 'Muriel Casals', 'i Couturier', '1945-2016'].forEach((line, i) => ctx.fillText(line, W * 0.0675, H * (0.083 + i * 0.027), W * 0.078));
}

export class MurielCasalsSquare {
  /** Eixos de la plaça: x al llarg de la façana (u), z cap enfora (d), y alçada absoluta. */
  readonly group = new THREE.Group();
  private readonly buckets = new Map<Bucket, THREE.BufferGeometry[]>();

  constructor(
    scene: THREE.Scene,
    private readonly loader: CalellaLoader
  ) {
    this.group.name = 'Calella_Placa_Muriel_Casals';
    this.group.position.set(FACADE.x, 0, FACADE.z);
    this.group.rotation.y = Math.atan2(-FACADE.dirZ, FACADE.dirX);
    scene.add(this.group);
    this.addPaving();
    this.addPlatform();
    this.addMural();
    this.addMemorial();
    this.addTrees();
    this.addSchoolAccess();
    this.flush();
  }

  private ground(u: number, d: number): number {
    return this.loader.terrainHeight(...facadeToWorld(u, d));
  }

  private rect(u0: number, u1: number, d0: number, d1: number): [number, number][] {
    return [facadeToWorld(u0, d0), facadeToWorld(u1, d0), facadeToWorld(u1, d1), facadeToWorld(u0, d1)];
  }

  /** Atura el jugador però no tapa la vista: s'hi fotografia per sobre. */
  private addLowObstacle(u0: number, u1: number, d0: number, d1: number): void {
    this.loader.addSolidFootprint(this.rect(u0, u1, d0, d1));
    this.loader.addOpenView(this.rect(u0, u1, d0, d1));
  }

  private push(bucket: Bucket, geometry: THREE.BufferGeometry): void {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    flat.deleteAttribute('uv');
    this.buckets.set(bucket, [...(this.buckets.get(bucket) ?? []), flat]);
  }

  private box(bucket: Bucket, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number): void {
    this.push(bucket, new THREE.BoxGeometry(u1 - u0, y1 - y0, d1 - d0).translate((u0 + u1) / 2, (y0 + y1) / 2, (d0 + d1) / 2));
  }

  /** Barra de secció quadrada entre dos punts (u, y, d). */
  private bar(bucket: Bucket, a: THREE.Vector3Tuple, b: THREE.Vector3Tuple, width: number): void {
    const from = new THREE.Vector3(...a);
    const dir = new THREE.Vector3(...b).sub(from);
    const geometry = new THREE.BoxGeometry(width, dir.length(), width);
    geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()));
    this.push(bucket, geometry.translate(from.x + dir.x / 2, from.y + dir.y / 2, from.z + dir.z / 2));
  }

  private mesh(name: string, geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `Placa_Muriel_Casals_${name}`;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    return mesh;
  }

  private flush(): void {
    for (const [bucket, parts] of this.buckets) {
      const geometry = mergeGeometries(parts);
      parts.forEach((part) => part.dispose());
      if (!geometry) continue;
      const isMetal = bucket === 'acer' || bucket === 'ferro';
      const material = new THREE.MeshStandardMaterial({ name: `Placa_Muriel_Casals_${GROUND.has(bucket) ? 'Formigo_' : ''}${bucket}`, color: COLORS[bucket], roughness: isMetal ? 0.45 : 0.92, metalness: isMetal ? 0.4 : 0 });
      this.mesh(material.name.replace('Placa_Muriel_Casals_', ''), geometry, material).castShadow = bucket !== 'paviment' && bucket !== 'vermell' && bucket !== 'terra';
    }
    this.buckets.clear();
  }

  /** Tapet sobre el relleu, tallat cada mig metre perquè no s'hi enfonsi. */
  private drape(bucket: Bucket, u0: number, u1: number, d0: number, edge: (u: number) => number, liftM: number): void {
    const nu = Math.max(1, Math.ceil((u1 - u0) / 0.5));
    const nd = Math.max(1, Math.ceil((edge(u0) - d0) / 0.5));
    const geometry = new THREE.PlaneGeometry(u1 - u0, 1, nu, nd).rotateX(-Math.PI / 2).translate((u0 + u1) / 2, 0, 0.5);
    const position = geometry.getAttribute('position');
    for (let i = 0; i < position.count; i += 1) {
      const u = position.getX(i);
      const d = THREE.MathUtils.lerp(d0, edge(u), position.getZ(i));
      position.setXYZ(i, u, this.ground(u, d) + liftM, d);
    }
    geometry.computeVertexNormals();
    this.push(bucket, geometry);
  }

  private addPaving(): void {
    for (const { u0, u1, near, far } of SQUARE) this.drape('paviment', u0, u1, near, (u) => THREE.MathUtils.mapLinear(u, u0, u1, far[0], far[1]), PAVING_LIFT_M);
    for (const [u0, u1] of RED_BANDS) this.drape('vermell', u0, u1, BANDS_D[0], () => BANDS_D[1], PAVING_LIFT_M + 0.015);
  }

  /** Alçada de la plataforma sobre la façana: plana al porxo i rampa fins al terra de la plaça. */
  private platformHeight(u: number): number {
    const P = PLATFORM;
    if (u <= P.levelU) return P.floorM;
    return THREE.MathUtils.lerp(P.floorM, this.ground(P.endU, P.d / 2) + 0.05, Math.min(1, (u - P.levelU) / (P.endU - P.levelU)));
  }

  private addPlatform(): void {
    const P = PLATFORM;
    const low = this.ground(P.endU, P.d) - 0.8;
    const wedge = (u0: number, u1: number, d0: number, d1: number) => {
      const geometry = new THREE.BoxGeometry(u1 - u0, 1, d1 - d0).translate((u0 + u1) / 2, 0, (d0 + d1) / 2);
      const position = geometry.getAttribute('position');
      for (let i = 0; i < position.count; i += 1) position.setY(i, position.getY(i) > 0 ? this.platformHeight(position.getX(i)) : low);
      geometry.computeVertexNormals();
      this.push('graons', geometry);
    };
    wedge(5.85, P.levelU, 0, P.d - 0.02);
    wedge(P.levelU, P.endU, 0, P.d - 0.02);
    wedge(P.u0, MURAL.u, 5.75, P.frontD);
    for (let k = 1; k < P.steps; k += 1) {
      const d = P.frontD + (k - 1) * P.treadM;
      this.box('graons', P.u0, MURAL.u, low, P.floorM - k * P.stepM, d, d + P.treadM);
    }
    const frontEnd = P.frontD + (P.steps - 1) * P.treadM;
    this.loader.addWalkSurface(this.rect(5.8, P.endU, -0.2, P.d), (x, z) => this.platformHeight(worldToFacade(x, z)[0]));
    this.loader.addWalkSurface(this.rect(P.u0, MURAL.u, 5.6, frontEnd), (x, z) => {
      const [, d] = worldToFacade(x, z);
      return P.floorM - P.stepM * (d < P.frontD ? 0 : 1 + Math.floor((d - P.frontD) / P.treadM));
    });

    const W = LOW_WALL;
    this.box('formigo', W.u0, W.u1, low, P.floorM + 0.02, P.d - W.thickM, P.d);
    this.addLowObstacle(W.u0, W.u1, P.d - W.thickM, P.d);
  }

  private addMural(): void {
    const M = MURAL;
    const low = this.ground(M.u, M.d1) - 0.5;
    this.box('formigo', M.u - M.thickM / 2, M.u + M.thickM / 2, low, M.topM, M.d0, M.d1);
    const W = 2048;
    const H = Math.round((W * (M.topM - M.baseM)) / (M.d1 - M.d0));
    const material = new THREE.MeshStandardMaterial({ name: 'Mural_Muriel_Casals', map: canvasTexture(W, H, (ctx) => drawMural(ctx, W, H)), roughness: 0.9 });
    const face = this.mesh('Mural', new THREE.PlaneGeometry(M.d1 - M.d0, M.topM - M.baseM), material);
    face.rotation.y = Math.PI / 2;
    face.position.set(M.u + M.thickM / 2 + 0.012, (M.topM + M.baseM) / 2, (M.d0 + M.d1) / 2);
    this.loader.addSolidFootprint(this.rect(M.u - M.thickM / 2, M.u + M.thickM / 2, M.d0, M.d1));
  }

  /** El monument: la placa de ferro encastada al paviment vermell i el plafó informatiu del mur. */
  private addMemorial(): void {
    const { u, d, sizeM } = PLAQUE;
    const slab = new THREE.Group();
    slab.position.set(u, this.ground(u, d) + PAVING_LIFT_M, d);
    const slope = new THREE.Vector3(this.ground(u - 0.5, d) - this.ground(u + 0.5, d), 1, this.ground(u, d - 0.5) - this.ground(u, d + 0.5));
    slab.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), slope.normalize());
    this.group.add(slab);
    const rim = new THREE.Mesh(new THREE.BoxGeometry(sizeM + 0.07, 0.03, sizeM + 0.07), new THREE.MeshStandardMaterial({ color: 0xc9bb98, roughness: 1 }));
    rim.name = 'Placa_Muriel_Casals_Morter';
    rim.position.y = -0.01;
    rim.receiveShadow = true;
    slab.add(rim);
    const plaque = this.mesh('Placa', new THREE.PlaneGeometry(sizeM, sizeM), plaqueMaterial());
    plaque.rotation.x = -Math.PI / 2;
    plaque.position.y = 0.022;
    slab.add(plaque);

    const w = PANEL.widthM;
    const h = PANEL.heightM;
    const frame = 0.035;
    this.box('rovell', PANEL.u - w / 2 - frame, PANEL.u + w / 2 + frame, PANEL.centreM - h / 2 - frame, PANEL.centreM + h / 2 + frame, PLATFORM.d, PLATFORM.d + 0.03);
    const W = 640;
    const H = Math.round((W * h) / w);
    const panel = this.mesh('Plafo', new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: canvasTexture(W, H, (ctx) => drawPanel(ctx, W, H)), roughness: 0.6 }));
    panel.position.set(PANEL.u, PANEL.centreM, PLATFORM.d + 0.034);
  }

  /** Arbres joves de tronc prim, sense fulla, com a les vistes de febrer. */
  private addTrees(): void {
    TREES.forEach(([u, d], i) => {
      const random = seeded(37 + i);
      const y = this.ground(u, d);
      this.drape('terra', u - 0.5, u + 0.5, d - 0.45, () => d + 0.45, PAVING_LIFT_M + 0.02);
      const top = y + 6.4 - i * 0.5;
      this.push('escorça', new THREE.CylinderGeometry(0.03, 0.085, top - y, 7).translate(u, (top + y) / 2, d));
      for (let k = 0; k < 17; k += 1) {
        const from = THREE.MathUtils.lerp(y + 2.3, top - 0.3, k / 16);
        const yaw = k * 2.4 + random();
        const length = (0.55 + random() * 0.7) * (1.25 - (k / 16) * 0.6);
        const tip: THREE.Vector3Tuple = [u + Math.cos(yaw) * length, from + length * 0.75, d + Math.sin(yaw) * length];
        this.bar('escorça', [u, from, d], tip, 0.026);
        this.bar('escorça', [(u + tip[0]) / 2, (from + tip[1]) / 2, (d + tip[2]) / 2], [tip[0] + (random() - 0.5) * 0.5, tip[1] + 0.25, tip[2] + (random() - 0.5) * 0.5], 0.016);
      }
      this.loader.addSolidFootprint(this.rect(u - 0.12, u + 0.12, d - 0.12, d + 0.12));
    });
  }

  /** Escala de l'escola El Far (la geometria és al GLB), barana de gelosia de la vorera i pal del camí escolar. */
  private addSchoolAccess(): void {
    const S = SCHOOL;
    const foot = S.landingD + S.treadM * (S.steps - 1);
    const base = this.ground((S.u0 + S.u1) / 2, foot + 0.2);
    this.loader.addWalkSurface(this.rect(S.u0, S.u1, -0.2, foot), (x, z) => {
      const [, d] = worldToFacade(x, z);
      const k = d < S.landingD ? 0 : 1 + Math.floor((d - S.landingD) / S.treadM);
      return S.floorM - ((S.floorM - base) / S.steps) * k;
    });

    const R = RAILING;
    const bays = Math.round((R.u1 - R.u0) / R.bayM);
    const top: THREE.Vector3Tuple[] = [];
    for (let i = 0; i <= bays; i += 1) {
      const u = R.u0 + i * R.bayM;
      const y = this.ground(u, R.d) + 0.05;
      // Muntant amb el cap corbat cap a la vorera
      this.bar('gelosia', [u, y - 0.2, R.d], [u, y + R.heightM - 0.18, R.d], 0.045);
      this.bar('gelosia', [u, y + R.heightM - 0.18, R.d], [u, y + R.heightM, R.d - 0.12], 0.045);
      top.push([u, y + R.heightM, R.d - 0.12]);
      if (i === 0) continue;
      const [pu, py] = [top[i - 1][0], top[i - 1][1] - R.heightM];
      this.bar('acer', top[i - 1], top[i], 0.055);
      const at = (t: number, h: number, lift: number): THREE.Vector3Tuple => [THREE.MathUtils.lerp(pu, u, t), THREE.MathUtils.lerp(py, y, t) + h, R.d + lift];
      const [y0, y1] = [0.1, 0.72];
      this.bar('gelosia', at(0, y0, 0), at(1, y0, 0), 0.035);
      this.bar('gelosia', at(0, y1, 0), at(1, y1, 0), 0.035);
      const strips = 9;
      const slant = (y1 - y0) / R.bayM;
      for (const side of [1, -1]) {
        for (let k = 0; k < strips; k += 1) {
          const t0 = (k + 0.5) / strips - slant / 2;
          const clip = [Math.max(0, t0), Math.min(1, t0 + slant)].map((t) => [t, y0 + ((t - t0) / slant) * (y1 - y0)]);
          const ends = clip.map(([t, h]) => at(side === 1 ? t : 1 - t, h, side * 0.012));
          this.bar('gelosia', ends[0], ends[1], 0.05);
        }
      }
    }
    this.addLowObstacle(R.u0, R.u1, R.d - 0.14, R.d + 0.06);

    const p = SIGN_POST;
    const y = this.ground(p.u, p.d);
    this.box('groc', p.u - 0.045, p.u + 0.045, y - 0.2, y + 2.9, p.d - 0.045, p.d + 0.045);
    this.box('ferro', p.u + 0.045, p.u + 0.075, y - 0.2, y + 2.9, p.d - 0.045, p.d + 0.045);
    this.box('graons', p.u - 0.32, p.u + 0.32, y + 2.0, y + 2.42, p.d + 0.05, p.d + 0.07);
    this.box('blau', p.u - 0.32, p.u + 0.32, y + 2.3, y + 2.42, p.d + 0.071, p.d + 0.075);
  }
}
