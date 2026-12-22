import * as THREE from 'three';
import type { WorldQuery } from '../CalellaLoader';
import type { TimeOfDay } from '../types';
import type { ComplementGroup } from './ShopData';

/**
 * Sala de la botiga de Foto-Film Calella dins la Fàbrica Llobet-Guri (dossier §4.1 i §4.2,
 * maqueta docs/referencies/botiga_vitrines_llobet_guri.png): nau industrial de maó amb finestrals,
 * taulell amb el catàleg imprès i dues vitrines il·luminades.
 *
 * La sala es construeix a la mateixa (x, z) que la seu però sota el terreny (`ROOM_DEPTH_Y`), de
 * manera que el minimapa i les coordenades GPS continuen marcant la Llobet-Guri mentre s'hi és a dins.
 * Quan el jugador és fora, el grup és invisible i les seves llums no costen res.
 */

/** Profunditat de la sala respecte a la seu (m). Prou avall perquè cap relleu de Calella hi arribi. */
const ROOM_DEPTH_Y = -260;
const ROOM_W = 20;
const ROOM_D = 16;
const ROOM_H = 8;
/** Distància mínima del jugador a les parets. */
const WALL_MARGIN = 0.7;

export type ShopTarget =
  | { type: 'equipment'; itemId: string; label: string }
  | { type: 'complement'; group: ComplementGroup; optionId: string; label: string };

export type ShopFocus =
  | { kind: 'product'; target: ShopTarget; anchor: THREE.Vector3 }
  | { kind: 'vitrine'; vitrine: 'equipment' | 'complements' }
  | { kind: 'counter' }
  | { kind: 'exit' }
  | null;

interface Box2 {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface ProductSlot {
  target: ShopTarget;
  pick: THREE.Mesh;
  tag: THREE.Mesh;
  tagCanvas: HTMLCanvasElement;
  anchor: THREE.Vector3;
}

// ------------------------------------------------------------------------------ Textures

function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, repeat?: [number, number]): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) draw(ctx);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  return tex;
}

/** Parquet de fusta càlid amb taulons desiguals. */
function woodFloorTexture(): THREE.CanvasTexture {
  return canvasTexture(512, 512, (ctx) => {
    const tones = ['#8a5a34', '#7a4e2c', '#94643b', '#6f4527', '#835631'];
    const plankH = 512 / 8;
    for (let row = 0; row < 8; row++) {
      let x = -((row * 97) % 180);
      while (x < 512) {
        const len = 160 + ((row * 31 + x) % 90);
        ctx.fillStyle = tones[(row + Math.floor(x / 37)) % tones.length];
        ctx.fillRect(x, row * plankH, len, plankH);
        ctx.strokeStyle = 'rgba(40,22,10,0.55)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x, row * plankH, len, plankH);
        ctx.strokeStyle = 'rgba(255,220,170,0.06)';
        for (let g = 0; g < 4; g++) {
          ctx.beginPath();
          ctx.moveTo(x + 6, row * plankH + 10 + g * 12);
          ctx.lineTo(x + len - 6, row * plankH + 12 + g * 12);
          ctx.stroke();
        }
        x += len;
      }
    }
  }, [4, 3]);
}

/** Paret arrebossada amb sòcol de maó vist. */
function wallTexture(): THREE.CanvasTexture {
  return canvasTexture(512, 512, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#d9b98c');
    g.addColorStop(0.62, '#cfa878');
    g.addColorStop(0.63, '#7a3b24');
    g.addColorStop(1, '#6b3220');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);
    // Maons al sòcol
    const top = 0.63 * 512;
    const bh = 18;
    for (let y = top, r = 0; y < 512; y += bh, r++) {
      for (let x = r % 2 ? -24 : 0; x < 512; x += 48) {
        ctx.fillStyle = ['#8b4128', '#7c3a24', '#93482c', '#743420'][(r + x / 48) & 3];
        ctx.fillRect(x + 2, y + 2, 44, bh - 3);
      }
    }
    // Taques suaus d'arrebossat
    for (let i = 0; i < 70; i++) {
      ctx.fillStyle = `rgba(${120 + (i % 3) * 20},80,40,${0.03 + (i % 5) * 0.01})`;
      ctx.beginPath();
      ctx.arc((i * 151) % 512, (i * 83) % (top - 20), 10 + (i % 7) * 6, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [4, 1]);
}

function brickTexture(): THREE.CanvasTexture {
  return canvasTexture(128, 256, (ctx) => {
    ctx.fillStyle = '#5c2c1c';
    ctx.fillRect(0, 0, 128, 256);
    for (let y = 0, r = 0; y < 256; y += 16, r++) {
      for (let x = r % 2 ? -32 : 0; x < 128; x += 64) {
        ctx.fillStyle = ['#94482c', '#8a4229', '#9d5133', '#7f3b24'][(r + x / 64) & 3];
        ctx.fillRect(x + 2, y + 2, 60, 13);
      }
    }
  }, [1, 3]);
}

/** Finestral industrial: vidres lluminosos amb la fusteria fosca. */
function windowTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 512, (ctx) => {
    ctx.fillStyle = '#3a2a1e';
    ctx.fillRect(0, 0, 256, 512);
    const cols = 4;
    const rows = 7;
    const pw = (256 - 14) / cols;
    const ph = (512 - 14) / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const g = ctx.createLinearGradient(0, 7 + r * ph, 0, 7 + (r + 1) * ph);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(1, '#f3e6cf');
        ctx.fillStyle = g;
        ctx.fillRect(7 + c * pw + 4, 7 + r * ph + 4, pw - 8, ph - 8);
      }
    }
  });
}

/** Patró de llum de finestral projectat a terra (s'hi suma amb mescla additiva). */
function lightPatchTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 512, (ctx) => {
    ctx.clearRect(0, 0, 256, 512);
    const cols = 4;
    const rows = 7;
    const pw = 256 / cols;
    const ph = 512 / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        ctx.fillStyle = 'rgba(255,200,120,0.85)';
        ctx.fillRect(c * pw + 6, r * ph + 6, pw - 12, ph - 12);
      }
    }
    // Vora esvaïda
    const fade = ctx.createLinearGradient(0, 0, 0, 512);
    fade.addColorStop(0, 'rgba(0,0,0,1)');
    fade.addColorStop(0.15, 'rgba(0,0,0,0)');
    fade.addColorStop(0.85, 'rgba(0,0,0,0)');
    fade.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 256, 512);
  });
}

function signTexture(): THREE.CanvasTexture {
  return canvasTexture(1024, 320, (ctx) => {
    ctx.clearRect(0, 0, 1024, 320);
    ctx.font = '700 132px Georgia, "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(40,24,12,0.65)';
    ctx.fillStyle = '#b8743a';
    ctx.strokeText('FOTO-FILM', 512, 96);
    ctx.fillText('FOTO-FILM', 512, 96);
    ctx.strokeText('CALELLA', 512, 236);
    ctx.fillText('CALELLA', 512, 236);
  });
}

function drawTag(canvas: HTMLCanvasElement, text: string, owned: boolean): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = owned ? '#dcfce7' : '#f8f1e2';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#6b5a3e';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, canvas.width - 6, canvas.height - 6);
  ctx.fillStyle = '#2b1d10';
  ctx.font = 'italic 600 52px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(owned ? `✓ ${text}` : text, canvas.width / 2, canvas.height / 2 + 2);
}

// ------------------------------------------------------------------------------ Productes low-poly

const mat = (color: number, rough = 0.6, metal = 0.1) =>
  new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, flatShading: true });

const M_BODY = mat(0x2a2522, 0.55, 0.25);
const M_BODY_LIGHT = mat(0x5a524b, 0.5, 0.3);
const M_GRIP = mat(0x1c1917, 0.9, 0);
const M_LENS_RING = mat(0x3f3a36, 0.4, 0.5);
const M_GLASS = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.05, metalness: 0.6, emissive: 0x0c1f33, emissiveIntensity: 0.4 });
const M_RED = mat(0xb91c1c, 0.5, 0.2);
const M_SILVER = mat(0xc0c4c8, 0.35, 0.7);

function cylinderX(r: number, len: number, m: THREE.Material, seg = 14): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), m);
  mesh.rotation.z = Math.PI / 2;
  return mesh;
}

function cylinderZ(r: number, len: number, m: THREE.Material, seg = 14): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), m);
  mesh.rotation.x = Math.PI / 2;
  return mesh;
}

/** Model de cada article, mirant cap a +z (cap al passadís). Mides reals aproximades x1,6. */
function buildProduct(kind: string): THREE.Group {
  const g = new THREE.Group();
  switch (kind) {
    case 'compacta': {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.16), M_BODY_LIGHT);
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.2), M_GRIP);
      grip.position.set(0.14, -0.005, 0.02);
      const lens = cylinderZ(0.075, 0.14, M_LENS_RING);
      lens.position.set(-0.03, -0.01, 0.13);
      const glass = cylinderZ(0.055, 0.01, M_GLASS);
      glass.position.set(-0.03, -0.01, 0.205);
      const flash = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.1), M_BODY);
      flash.position.set(-0.04, 0.13, 0);
      g.add(body, grip, lens, glass, flash);
      break;
    }
    case 'reflex': {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.26, 0.16), M_BODY);
      const prism = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.11, 0.1, 4), M_BODY);
      prism.rotation.y = Math.PI / 4;
      prism.position.set(0, 0.17, 0);
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.26, 0.22), M_GRIP);
      grip.position.set(0.17, -0.01, 0.03);
      const lens = cylinderZ(0.1, 0.2, M_LENS_RING);
      lens.position.set(-0.02, -0.02, 0.17);
      const ring = cylinderZ(0.106, 0.03, M_RED);
      ring.position.set(-0.02, -0.02, 0.24);
      const glass = cylinderZ(0.078, 0.01, M_GLASS);
      glass.position.set(-0.02, -0.02, 0.275);
      const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 10), M_SILVER);
      dial.position.set(0.13, 0.145, 0);
      g.add(body, prism, grip, lens, ring, glass, dial);
      break;
    }
    case 'lens85': {
      const barrel = cylinderZ(0.1, 0.26, M_LENS_RING);
      const grip = cylinderZ(0.106, 0.1, M_GRIP);
      grip.position.z = 0.02;
      const glass = cylinderZ(0.082, 0.01, M_GLASS);
      glass.position.z = 0.135;
      g.add(barrel, grip, glass);
      g.rotation.x = -Math.PI / 2; // dret sobre el prestatge, com a la maqueta
      g.position.y = 0.03;
      break;
    }
    case 'tele200': {
      const barrel = cylinderX(0.11, 0.62, M_SILVER);
      const hood = cylinderX(0.14, 0.22, M_BODY, 16);
      hood.position.x = 0.4;
      const ring = cylinderX(0.116, 0.05, M_RED);
      ring.position.x = 0.2;
      const grip = cylinderX(0.118, 0.12, M_GRIP);
      grip.position.x = -0.12;
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 0.05), M_BODY);
      foot.position.set(0, -0.14, 0);
      g.add(barrel, hood, ring, grip, foot);
      g.position.y = 0.04;
      break;
    }
    case 'filtre': {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.014, 6, 20), M_BODY);
      const glass = new THREE.Mesh(
        new THREE.CircleGeometry(0.1, 20),
        new THREE.MeshStandardMaterial({ color: 0x9fb4c0, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.65, side: THREE.DoubleSide })
      );
      const stand = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.08), M_BODY);
      stand.position.y = -0.11;
      g.add(rim, glass, stand);
      g.rotation.x = -0.25;
      g.position.y = 0.1;
      break;
    }
    case 'para_sol': {
      const petals = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.1, 0.12, 8, 1, true), mat(0x1c1917, 0.8, 0));
      (petals.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      petals.rotation.x = Math.PI / 2;
      petals.position.y = 0.12;
      g.add(petals);
      break;
    }
    case 'flash_extern': {
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 0.08), M_BODY);
      base.position.y = 0.08;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.1), M_BODY_LIGHT);
      head.position.y = 0.2;
      const diff = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.01), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff7e0, emissiveIntensity: 0.4 }));
      diff.position.set(0, 0.2, 0.055);
      g.add(base, head, diff);
      break;
    }
    case 'tripode_plegat': {
      for (let i = 0; i < 3; i++) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.5, 6), M_SILVER);
        const a = (i / 3) * Math.PI * 2;
        leg.position.set(Math.cos(a) * 0.04, 0.25, Math.sin(a) * 0.04);
        leg.rotation.set(Math.sin(a) * 0.08, 0, -Math.cos(a) * 0.08);
        g.add(leg);
      }
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.08), M_BODY);
      head.position.y = 0.52;
      g.add(head);
      break;
    }
  }
  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = false;
  });
  return g;
}

// ------------------------------------------------------------------------------ Sala

export class ShopInterior {
  readonly group = new THREE.Group();
  /** Centre de la seu (x, z) i alçada del terra de la sala. */
  private readonly origin: THREE.Vector3;
  private readonly floorY: number;
  private readonly obstacles: Box2[] = [];
  private readonly slots: ProductSlot[] = [];
  private readonly vitrineCenters: { vitrine: 'equipment' | 'complements'; x: number; z: number }[] = [];
  private readonly counterPoint: THREE.Vector3;
  private readonly windowMat: THREE.MeshStandardMaterial;
  private readonly patchMat: THREE.MeshBasicMaterial;
  private readonly lamps: THREE.PointLight[] = [];
  private readonly fill: THREE.HemisphereLight;
  private readonly raycaster = new THREE.Raycaster();

  readonly query: WorldQuery;

  constructor(scene: THREE.Scene, hqCenter: THREE.Vector3, targets: { equipment: ShopTarget[]; complements: ShopTarget[] }) {
    this.origin = new THREE.Vector3(hqCenter.x, hqCenter.y + ROOM_DEPTH_Y, hqCenter.z);
    this.floorY = this.origin.y;
    this.group.name = 'Botiga_FotoFilm_LlobetGuri';
    this.group.position.copy(this.origin);
    this.group.visible = false;
    scene.add(this.group);

    this.windowMat = new THREE.MeshStandardMaterial({
      map: windowTexture(),
      emissive: 0xffffff,
      emissiveMap: windowTexture(),
      emissiveIntensity: 1.6,
      roughness: 1,
    });
    this.patchMat = new THREE.MeshBasicMaterial({
      map: lightPatchTexture(),
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });

    this.buildShell();
    this.counterPoint = this.buildCounter();
    this.buildVitrine('equipment', -4.2, 0.6, targets.equipment);
    this.buildVitrine('complements', 4.6, 0.6, targets.complements);

    // Llum: dues làmpades penjades càlides i un emplenat suau (només actius dins la sala)
    this.fill = new THREE.HemisphereLight(0xffe2b8, 0x5a3a22, 1.1);
    this.group.add(this.fill);
    for (const x of [-4.5, 4.5]) {
      const lamp = new THREE.PointLight(0xffc98a, 38, 16, 1.6);
      lamp.position.set(x, ROOM_H - 2.2, 0);
      this.lamps.push(lamp);
      this.group.add(lamp);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.4, 10, 1, true), mat(0x2f3b2f, 0.6, 0.3));
      (shade.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      shade.position.set(x, ROOM_H - 2, 0);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe6b0 }));
      bulb.position.set(x, ROOM_H - 2.2, 0);
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.8, 4), M_GRIP);
      cord.position.set(x, ROOM_H - 0.9, 0);
      this.group.add(shade, bulb, cord);
    }

    const self = this;
    this.query = {
      getGroundHeight: () => self.floorY,
      isBlocked: (x, z) => self.isBlockedWorld(x, z),
    };
  }

  // ---------------------------------------------------------------- API

  setVisible(v: boolean): void {
    this.group.visible = v;
  }

  /** On apareix el jugador en entrar (just davant la porta, mirant cap al taulell). */
  getEntryPosition(eyeHeight: number): { pos: THREE.Vector3; yaw: number } {
    return { pos: new THREE.Vector3(this.origin.x, this.floorY + eyeHeight, this.origin.z + ROOM_D / 2 - 2.2), yaw: 0 };
  }

  /** Ambient segons l'hora: els finestrals passen de llum de dia a posta i a nit blava. */
  setTimeOfDay(tod: TimeOfDay): void {
    const look = {
      dia: { win: 0xfff2dc, glass: 0xffffff, winI: 1.7, patch: 0.55, lamp: 30, fill: 1.15 },
      capvespre: { win: 0xffb36b, glass: 0xffd2a0, winI: 1.5, patch: 0.45, lamp: 42, fill: 0.85 },
      nit: { win: 0x2c4a7a, glass: 0x1a2540, winI: 0.6, patch: 0.0, lamp: 60, fill: 0.45 },
    }[tod];
    this.windowMat.color.setHex(look.glass);
    this.windowMat.emissive.setHex(look.win);
    this.windowMat.emissiveIntensity = look.winI;
    this.patchMat.opacity = look.patch;
    this.patchMat.visible = look.patch > 0;
    this.lamps.forEach((l) => (l.intensity = look.lamp));
    this.fill.intensity = look.fill;
  }

  /** Actualitza les etiquetes de preu (✓ quan ja és teu). */
  refreshTags(isOwned: (t: ShopTarget) => boolean): void {
    for (const s of this.slots) {
      drawTag(s.tagCanvas, s.target.label, isOwned(s.target));
      const m = s.tag.material as THREE.MeshStandardMaterial;
      if (m.map) m.map.needsUpdate = true;
    }
  }

  /**
   * Què mira o té a l'abast el jugador: un article (amb el raig del centre de la pantalla),
   * una vitrina, el taulell o la porta de sortida.
   */
  getFocus(playerPos: THREE.Vector3, camera: THREE.Camera): ShopFocus {
    const lx = playerPos.x - this.origin.x;
    const lz = playerPos.z - this.origin.z;
    // Trepitjar el llindar de la porta: es surt al carrer
    if (lz > ROOM_D / 2 - WALL_MARGIN - 0.35 && Math.abs(lx) < 1.2) return { kind: 'exit' };

    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
    this.raycaster.far = 12;
    const hits = this.raycaster.intersectObjects(this.slots.map((s) => s.pick), false);
    for (const h of hits) {
      const slot = this.slots.find((s) => s.pick === h.object);
      if (slot && slot.anchor.distanceTo(new THREE.Vector3(playerPos.x, slot.anchor.y, playerPos.z)) < 3.4) {
        return { kind: 'product', target: slot.target, anchor: slot.anchor };
      }
    }

    const toCounter = Math.hypot(playerPos.x - this.counterPoint.x, playerPos.z - this.counterPoint.z);
    if (toCounter < 2.6) return { kind: 'counter' };

    for (const v of this.vitrineCenters) {
      if (Math.hypot(playerPos.x - v.x, playerPos.z - v.z) < 3.0) return { kind: 'vitrine', vitrine: v.vitrine };
    }
    return null;
  }

  /** Cert si (x, z) del món és fora de la sala o dins un moble. */
  private isBlockedWorld(x: number, z: number): boolean {
    const lx = x - this.origin.x;
    const lz = z - this.origin.z;
    if (Math.abs(lx) > ROOM_W / 2 - WALL_MARGIN || Math.abs(lz) > ROOM_D / 2 - WALL_MARGIN) return true;
    return this.obstacles.some((b) => lx > b.minX && lx < b.maxX && lz > b.minZ && lz < b.maxZ);
  }

  private addObstacle(cx: number, cz: number, w: number, d: number, pad = 0.35): void {
    this.obstacles.push({ minX: cx - w / 2 - pad, maxX: cx + w / 2 + pad, minZ: cz - d / 2 - pad, maxZ: cz + d / 2 + pad });
  }

  // ---------------------------------------------------------------- Construcció

  private buildShell(): void {
    const g = this.group;
    // Terra
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_W, ROOM_D), new THREE.MeshStandardMaterial({ map: woodFloorTexture(), roughness: 0.8 }));
    floor.rotation.x = -Math.PI / 2;
    g.add(floor);
    // Sostre amb bigues
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_W, ROOM_D), mat(0x4a3424, 0.95, 0));
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = ROOM_H;
    g.add(ceiling);
    for (let z = -ROOM_D / 2 + 2; z < ROOM_D / 2; z += 3) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(ROOM_W, 0.4, 0.3), mat(0x3a2818, 0.9, 0));
      beam.position.set(0, ROOM_H - 0.2, z);
      g.add(beam);
    }

    // Parets: només la cara interior (si la càmera de 3a persona surt, la paret no la tapa)
    const wallMat = (repeatX: number) => {
      const tex = wallTexture();
      tex.repeat.set(repeatX, 1);
      return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 });
    };
    const back = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_W, ROOM_H), wallMat(4));
    back.position.set(0, ROOM_H / 2, -ROOM_D / 2);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_W, ROOM_H), wallMat(4));
    front.rotation.y = Math.PI;
    front.position.set(0, ROOM_H / 2, ROOM_D / 2);
    const left = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_D, ROOM_H), wallMat(3));
    left.rotation.y = Math.PI / 2;
    left.position.set(-ROOM_W / 2, ROOM_H / 2, 0);
    const right = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_D, ROOM_H), wallMat(3));
    right.rotation.y = -Math.PI / 2;
    right.position.set(ROOM_W / 2, ROOM_H / 2, 0);
    g.add(back, front, left, right);

    // Pilastres de maó
    const brick = new THREE.MeshStandardMaterial({ map: brickTexture(), roughness: 0.9 });
    const pilaster = (x: number, z: number, rotY: number) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.9, ROOM_H, 0.35), brick);
      p.position.set(x, ROOM_H / 2, z);
      p.rotation.y = rotY;
      g.add(p);
    };
    for (const z of [-5.4, 0, 5.4]) {
      pilaster(ROOM_W / 2 - 0.17, z, Math.PI / 2);
      pilaster(-ROOM_W / 2 + 0.17, z, Math.PI / 2);
    }
    for (const x of [-6.7, 6.7]) pilaster(x, -ROOM_D / 2 + 0.17, 0);

    // Finestrals: tres a la dreta (sol de tarda), dos a l'esquerra, alts com a la nau real
    const winGeo = new THREE.PlaneGeometry(2.6, 4.6);
    const addWindow = (x: number, z: number, rotY: number) => {
      const w = new THREE.Mesh(winGeo, this.windowMat);
      w.position.set(x, 4.3, z);
      w.rotation.y = rotY;
      g.add(w);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.12, 0.3), mat(0x8a6a4a, 0.8, 0));
      sill.position.set(x - Math.sin(rotY) * 0.1, 1.95, z - Math.cos(rotY) * 0.1);
      sill.rotation.y = rotY;
      g.add(sill);
    };
    for (const z of [-2.7, 2.7]) {
      addWindow(ROOM_W / 2 - 0.02, z, -Math.PI / 2);
      addWindow(-ROOM_W / 2 + 0.02, z, Math.PI / 2);
    }
    addWindow(-3.4, -ROOM_D / 2 + 0.02, 0);
    addWindow(3.4, -ROOM_D / 2 + 0.02, 0);

    // Taques de sol dels finestrals de la dreta, allargades cap al centre de la sala
    for (const z of [-2.7, 2.7]) {
      const patch = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 6.5), this.patchMat);
      patch.rotation.x = -Math.PI / 2;
      patch.rotation.z = Math.PI / 2 + 0.35;
      patch.position.set(ROOM_W / 2 - 4.4, 0.01, z + 1.0);
      g.add(patch);
    }

    // Porta d'entrada (llum del carrer) amb marc de fusta
    const doorGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.4, 3.4),
      new THREE.MeshStandardMaterial({ color: 0xfff1d6, emissive: 0xffe2b0, emissiveIntensity: 1.2 })
    );
    doorGlow.rotation.y = Math.PI;
    doorGlow.position.set(0, 1.7, ROOM_D / 2 - 0.02);
    g.add(doorGlow);
    const frameMat = mat(0x5a3a22, 0.8, 0);
    for (const x of [-1.3, 1.3]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.6, 0.25), frameMat);
      post.position.set(x, 1.8, ROOM_D / 2 - 0.1);
      g.add(post);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.25, 0.25), frameMat);
    lintel.position.set(0, 3.55, ROOM_D / 2 - 0.1);
    g.add(lintel);
    const mat_ = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.2), mat(0x7c2d12, 1, 0));
    mat_.rotation.x = -Math.PI / 2;
    mat_.position.set(0, 0.012, ROOM_D / 2 - 1);
    g.add(mat_);

    // Rètol FOTO-FILM CALELLA a la paret del fons, sobre el taulell
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(6, 1.9),
      new THREE.MeshStandardMaterial({ map: signTexture(), transparent: true, roughness: 0.6, metalness: 0.2 })
    );
    sign.position.set(0, 4.4, -ROOM_D / 2 + 0.05);
    g.add(sign);
  }

  /** Taulell amb el catàleg obert i una caixa enregistradora. Retorna el punt d'interacció (món). */
  private buildCounter(): THREE.Vector3 {
    const g = this.group;
    const cz = -ROOM_D / 2 + 2.6;
    const wood = new THREE.MeshStandardMaterial({ map: woodFloorTexture(), color: 0xc8a27a, roughness: 0.7 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(6.4, 1.05, 1.1), wood);
    body.position.set(0, 0.525, cz);
    const top = new THREE.Mesh(new THREE.BoxGeometry(6.7, 0.08, 1.3), mat(0x5a3a22, 0.5, 0.05));
    top.position.set(0, 1.09, cz);
    g.add(body, top);
    // Catàleg obert sobre el taulell
    const paper = mat(0xf4ead3, 0.95, 0);
    for (const s of [-1, 1]) {
      const page = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.03, 0.55), paper);
      page.position.set(-0.8 + s * 0.22, 1.15, cz + 0.2);
      page.rotation.z = s * -0.06;
      g.add(page);
    }
    const cover = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.02, 0.6), mat(0x6b3a1c, 0.7, 0));
    cover.position.set(-0.8, 1.135, cz + 0.2);
    g.add(cover);
    // Caixa / pantalla del taulell
    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 0.08), M_BODY);
    screen.position.set(1.6, 1.45, cz - 0.1);
    screen.rotation.x = -0.15;
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.3, 0.1), M_BODY);
    stand.position.set(1.6, 1.25, cz - 0.1);
    g.add(screen, stand);
    // Prestatgeria del fons amb caixes de pel·lícula
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.2, 0.5), mat(0x4a3020, 0.85, 0));
    shelf.position.set(-7.4, 1.1, -ROOM_D / 2 + 0.4);
    g.add(shelf);
    const boxColors = [0xf59e0b, 0xdc2626, 0x2563eb, 0x16a34a, 0xfacc15];
    for (let i = 0; i < 14; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.22), mat(boxColors[i % boxColors.length], 0.7, 0));
      b.position.set(-9.3 + (i % 7) * 0.6, 0.85 + Math.floor(i / 7) * 0.9, -ROOM_D / 2 + 0.55);
      g.add(b);
    }
    this.addObstacle(-7.4, -ROOM_D / 2 + 0.4, 4.6, 0.5);

    this.addObstacle(0, cz, 6.7, 1.3);
    return new THREE.Vector3(this.origin.x, this.floorY, this.origin.z + cz + 1.2);
  }

  /** Vitrina de fusta i vidre amb dos prestatges; els articles miren cap al passadís central. */
  private buildVitrine(kind: 'equipment' | 'complements', cx: number, cz: number, targets: ShopTarget[]): void {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    this.group.add(g);
    const W = 3.4;
    const D = 1.5;
    const baseH = 0.95;
    const glassH = 1.25;
    const wood = mat(0x7a4e2c, 0.65, 0.05);
    const base = new THREE.Mesh(new THREE.BoxGeometry(W, baseH, D), wood);
    base.position.y = baseH / 2;
    g.add(base);
    // Marc de fusta del vidre
    for (const [x, z] of [[-W / 2, -D / 2], [W / 2, -D / 2], [-W / 2, D / 2], [W / 2, D / 2]]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, glassH, 0.08), wood);
      post.position.set(x, baseH + glassH / 2, z);
      g.add(post);
    }
    const lid = new THREE.Mesh(new THREE.BoxGeometry(W + 0.08, 0.08, D + 0.08), wood);
    lid.position.y = baseH + glassH;
    g.add(lid);
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(W, glassH, D),
      new THREE.MeshStandardMaterial({ color: 0xe6f0f2, transparent: true, opacity: 0.12, roughness: 0.02, metalness: 0.1, depthWrite: false })
    );
    glass.position.y = baseH + glassH / 2;
    g.add(glass);
    const shelfY = baseH + 0.62;
    const shelf = new THREE.Mesh(
      new THREE.BoxGeometry(W - 0.1, 0.03, D - 0.1),
      new THREE.MeshStandardMaterial({ color: 0xdff1f5, transparent: true, opacity: 0.35, roughness: 0.05, depthWrite: false })
    );
    shelf.position.y = shelfY;
    g.add(shelf);
    // Tub de llum de la vitrina
    const tube = new THREE.Mesh(new THREE.BoxGeometry(W - 0.3, 0.04, 0.08), new THREE.MeshBasicMaterial({ color: 0xfff3d6 }));
    tube.position.set(0, baseH + glassH - 0.08, 0);
    g.add(tube);
    const bed = new THREE.Mesh(new THREE.BoxGeometry(W - 0.1, 0.02, D - 0.1), mat(0xe8dcc4, 1, 0));
    bed.position.y = baseH + 0.01;
    g.add(bed);

    // Articles: els dos primers al prestatge de dalt, la resta a baix
    const kindOf = (t: ShopTarget): string => {
      if (t.type === 'equipment') {
        return { cam_compacta: 'compacta', cam_reflex: 'reflex', lens_85: 'lens85', lens_200: 'tele200' }[t.itemId] ?? 'reflex';
      }
      return t.group === 'opticalFilter' ? 'filtre' : t.optionId;
    };
    const upper = targets.slice(0, Math.ceil(targets.length / 2));
    const lower = targets.slice(upper.length);
    const place = (row: ShopTarget[], y: number) => {
      row.forEach((t, i) => {
        const x = (i - (row.length - 1) / 2) * ((W - 0.6) / Math.max(1, row.length));
        const product = buildProduct(kindOf(t));
        product.position.x += x;
        product.position.y += y + 0.13;
        product.position.z += -0.05;
        g.add(product);
        // Etiqueta de preu
        const tagCanvas = document.createElement('canvas');
        tagCanvas.width = 320;
        tagCanvas.height = 110;
        const tagTex = new THREE.CanvasTexture(tagCanvas);
        tagTex.colorSpace = THREE.SRGBColorSpace;
        const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.125), new THREE.MeshStandardMaterial({ map: tagTex, roughness: 0.9 }));
        tag.position.set(x, y + 0.08, D / 2 - 0.22);
        tag.rotation.x = -0.6;
        g.add(tag);
        // Caixa invisible per apuntar-hi amb el raig del centre de la pantalla
        const pick = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 0.7), new THREE.MeshBasicMaterial({ visible: false }));
        pick.position.set(x, y + 0.25, 0);
        g.add(pick);
        const anchor = new THREE.Vector3(this.origin.x + cx + x, this.floorY + y + 0.35, this.origin.z + cz);
        this.slots.push({ target: t, pick, tag, tagCanvas, anchor });
        drawTag(tagCanvas, t.label, false);
        tagTex.needsUpdate = true;
      });
    };
    place(upper, shelfY);
    place(lower, baseH);

    this.addObstacle(cx, cz, W, D);
    this.vitrineCenters.push({ vitrine: kind, x: this.origin.x + cx, z: this.origin.z + cz });
  }
}
