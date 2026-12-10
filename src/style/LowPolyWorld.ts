import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';
import { registerNightEmissive, registerWetSurface } from './LowPolyStyle';

/**
 * Entorn provisional amb estil low-poly (mentre no hi hagi calella_base.glb):
 * terreny pla del nucli urbà, turó facetat del Capaspre (Far i Les Torretes),
 * mar turquesa animat, sorra, roques, edificis amb teulades de terracota,
 * plàtans del Passeig i fanals. Tot amb materials plans sense textures fotogràfiques.
 */

export interface CoastFrame {
  /** Punt de la línia de costa (Platja Gran). */
  anchor: THREE.Vector3;
  /** Direcció al llarg de la costa (cap al Far, SO). */
  along: THREE.Vector3;
  /** Normal cap al mar (SE). */
  seaward: THREE.Vector3;
  /** Rotació Y perquè l'eix X local segueixi la costa i el +Z local miri al mar. */
  yaw: number;
}

export function getCoastFrame(loader: CalellaLoader): CoastFrame {
  const a = loader.latLonToLocal(41.6132, 2.66366, 0); // Platja Gran
  const b = loader.latLonToLocal(41.60807, 2.64642, 0); // Far de Calella
  const along = new THREE.Vector3(b.x - a.x, 0, b.z - a.z).normalize();
  let seaward = new THREE.Vector3(along.z, 0, -along.x);
  if (seaward.z < 0) seaward = seaward.negate();
  // Desplaça la costa uns metres mar endins respecte a la sorra de la platja
  const anchor = new THREE.Vector3(a.x, 0, a.z).addScaledVector(seaward, 25);
  // Rotació Y tal que el vector local (0,0,1) apunti cap al mar
  const yaw = Math.atan2(seaward.x, seaward.z);
  return { anchor, along, seaward, yaw };
}

/** Distància amb signe a la línia de costa (positiu = dins del mar). */
export function seaDistance(frame: CoastFrame, x: number, z: number): number {
  return (x - frame.anchor.x) * frame.seaward.x + (z - frame.anchor.z) * frame.seaward.z;
}

// RNG determinista perquè el poble sigui sempre igual
function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export class LowPolyWorld {
  readonly group = new THREE.Group();
  readonly coast: CoastFrame;
  private readonly bumps: { x: number; z: number; h: number; s: number }[];
  private readonly seaUniforms = { uTime: { value: 0 } };

  constructor(
    private readonly scene: THREE.Scene,
    private readonly loader: CalellaLoader
  ) {
    this.group.name = 'Calella_LowPoly_Placeholder';
    this.coast = getCoastFrame(loader);

    const far = loader.latLonToLocal(41.60807, 2.64642, 0);
    const torretes = loader.latLonToLocal(41.60783, 2.64181, 0);
    this.bumps = [
      { x: torretes.x, z: torretes.z, h: 66, s: 150 },
      { x: far.x, z: far.z, h: 38, s: 85 },
      { x: (far.x + torretes.x) / 2 - 120, z: (far.z + torretes.z) / 2 - 220, h: 42, s: 230 },
    ];

    this.buildGround();
    this.buildSea();
    this.buildBeach();
    this.buildCapaspre();
    this.buildLighthouse(far);
    this.buildTorretes(torretes);
    this.buildRocks();
    this.buildTown();
    this.buildPasseigTrees();

    scene.add(this.group);
  }

  /** Alçada del terreny (m) en un punt; el jugador la fa servir per caminar pel Capaspre. */
  heightAt(x: number, z: number): number {
    let h = 0;
    for (const b of this.bumps) {
      const dx = x - b.x;
      const dz = z - b.z;
      h += b.h * Math.exp(-(dx * dx + dz * dz) / (2 * b.s * b.s));
    }
    if (h < 0.05) return 0;
    // Penya-segat: el turó cau de cop quan entra al mar
    const sd = seaDistance(this.coast, x, z);
    const cliff = 1 - THREE.MathUtils.smoothstep(sd, -10, 25);
    return h * cliff;
  }

  update(elapsedSec: number): void {
    this.seaUniforms.uTime.value = elapsedSec;
  }

  // ---------------------------------------------------------------------------

  private buildGround(): void {
    const mat = new THREE.MeshStandardMaterial({ color: 0x3b4252, roughness: 0.65 });
    registerWetSurface(mat);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(3600, 3000), mat);
    ground.name = 'Calella_Ground';
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.group.add(ground);
  }

  private buildSea(): void {
    const geo = new THREE.PlaneGeometry(4200, 1800, 70, 30);
    geo.rotateX(-Math.PI / 2);
    // Desplaça perquè la vora nord coincideixi amb la línia de costa
    geo.translate(0, 0, 900);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x0e7490,
      roughness: 0.15,
      metalness: 0.18,
      flatShading: true,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.seaUniforms.uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float edge = smoothstep(0.0, 60.0, position.z);
           float wave = sin(position.x * 0.045 + uTime * 0.9) * 0.9
                      + cos(position.z * 0.06 + uTime * 0.7) * 0.7
                      + sin((position.x + position.z) * 0.11 + uTime * 1.6) * 0.35;
           transformed.y += edge * (1.3 + wave * 0.6);`
        );
    };
    const sea = new THREE.Mesh(geo, mat);
    sea.name = 'Calella_Sea_LowPoly';
    sea.position.set(this.coast.anchor.x, 0.15, this.coast.anchor.z);
    sea.rotation.y = this.coast.yaw;
    sea.receiveShadow = true;
    this.group.add(sea);
  }

  private buildBeach(): void {
    const mat = new THREE.MeshStandardMaterial({ color: 0xe3c48f, roughness: 0.95 });
    const geo = new THREE.PlaneGeometry(4200, 45, 60, 2);
    geo.rotateX(-Math.PI / 2);
    const beach = new THREE.Mesh(geo, mat);
    beach.name = 'Calella_Beach';
    beach.position.set(this.coast.anchor.x, 0.06, this.coast.anchor.z).addScaledVector(this.coast.seaward, -18);
    beach.rotation.y = this.coast.yaw;
    beach.receiveShadow = true;
    this.group.add(beach);
  }

  private buildCapaspre(): void {
    const far = this.bumps[1];
    const size = 1100;
    const seg = 56;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const cx = far.x - 260;
    const cz = far.z - 160;
    geo.translate(cx, 0, cz);

    const rnd = mulberry32(7);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + (rnd() - 0.5) * 8;
      const z = pos.getZ(i) + (rnd() - 0.5) * 8;
      const h = this.heightAt(x, z);
      pos.setXYZ(i, x, h > 0.4 ? h + (rnd() - 0.5) * 2.2 : -0.4, z);
    }
    const flat = geo.toNonIndexed();
    flat.computeVertexNormals();

    // Colors per facetes: herba al cim, roca ocre als pendents forts
    const grass = new THREE.Color(0x6f8f4a);
    const grassDark = new THREE.Color(0x56733a);
    const rock = new THREE.Color(0xa47c58);
    const p = flat.getAttribute('position') as THREE.BufferAttribute;
    const n = flat.getAttribute('normal') as THREE.BufferAttribute;
    const colors = new Float32Array(p.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i += 3) {
      const ny = (n.getY(i) + n.getY(i + 1) + n.getY(i + 2)) / 3;
      const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
      if (ny < 0.8 || y < 3) c.copy(rock).offsetHSL(0, 0, (rnd() - 0.5) * 0.06);
      else c.copy(rnd() > 0.5 ? grass : grassDark).offsetHSL(0, 0, (rnd() - 0.5) * 0.04);
      for (let k = 0; k < 3; k++) c.toArray(colors, (i + k) * 3);
    }
    flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });
    const hill = new THREE.Mesh(flat, mat);
    hill.name = 'Capaspre_Hill';
    hill.receiveShadow = true;
    hill.castShadow = true;
    this.group.add(hill);
  }

  private buildLighthouse(far: { x: number; z: number }): void {
    const base = this.heightAt(far.x, far.z);
    const g = new THREE.Group();
    g.name = 'Far_de_Calella_LowPoly';
    g.position.set(far.x, base, far.z);

    const white = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.75 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x3d3a40, roughness: 0.6 });

    const house = new THREE.Mesh(new THREE.BoxGeometry(16, 5, 10), white);
    house.position.set(0, 2.5, 6);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.3, 12, 8), white);
    tower.position.y = 6;
    const gallery = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 0.4, 8), dark);
    gallery.position.y = 12.2;
    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xfff1c4,
      emissive: 0xffd27a,
      emissiveIntensity: 0.4,
    });
    registerNightEmissive(lanternMat, { day: 0.4, dusk: 4, night: 7 });
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 1.8, 8), lanternMat);
    lantern.position.y = 13.3;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(1.6, 1.4, 8), dark);
    cap.position.y = 14.9;

    for (const m of [house, tower, gallery, lantern, cap]) {
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
    }
    this.group.add(g);
  }

  private buildTorretes(t: { x: number; z: number }): void {
    const stone = new THREE.MeshStandardMaterial({ color: 0xc9a472, roughness: 0.85 });
    for (const off of [-14, 14]) {
      const x = t.x + off;
      const z = t.z + off * 0.3;
      const tower = new THREE.Mesh(new THREE.BoxGeometry(4.5, 9, 4.5), stone);
      tower.position.set(x, this.heightAt(x, z) + 4, z);
      tower.castShadow = true;
      tower.receiveShadow = true;
      this.group.add(tower);
    }
  }

  private buildRocks(): void {
    const rnd = mulberry32(21);
    const geo = new THREE.IcosahedronGeometry(1, 0);
    const mats = [0xa07a55, 0x8b6a4f, 0xb88f66, 0x7a6455].map(
      (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 })
    );
    const far = this.bumps[1];
    for (let i = 0; i < 70; i++) {
      // Al voltant del Far, arran de mar (cales de Roca Grossa i la Vinyeta)
      const t = (rnd() - 0.45) * 420;
      const off = -4 + rnd() * 30;
      const x = far.x + this.coast.along.x * t + this.coast.seaward.x * off;
      const z = far.z + this.coast.along.z * t + this.coast.seaward.z * off;
      const s = 1.2 + rnd() * rnd() * 5;
      const rock = new THREE.Mesh(geo, mats[Math.floor(rnd() * mats.length)]);
      rock.scale.set(s * (0.8 + rnd() * 0.6), s * (0.6 + rnd() * 0.7), s * (0.8 + rnd() * 0.6));
      rock.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
      rock.position.set(x, Math.max(this.heightAt(x, z), 0) + s * 0.2, z);
      rock.castShadow = true;
      rock.receiveShadow = true;
      this.group.add(rock);
    }
  }

  private buildTown(): void {
    const rnd = mulberry32(1931);
    const wallColors = [0xefe5d1, 0xc9a472, 0xe8d6b4, 0xf4f1ea, 0xdcc196, 0xefe5d1];
    const wallMats = wallColors.map((c) => this.makeFacadeMaterial(c));
    const heroMat = this.makeFacadeMaterial(0xc9a472, 0.85);
    const hqMat = this.makeFacadeMaterial(0xefe5d1);
    const roofMat = new THREE.MeshStandardMaterial({ color: 0xb85a3a, roughness: 0.78 });
    const box = new THREE.BoxGeometry(1, 1, 1);
    const roof = new THREE.ConeGeometry(0.75, 1, 4);
    roof.rotateY(Math.PI / 4);

    const spawn = this.loader.getSpawnPosition();
    const placed: { x: number; z: number; r: number }[] = [];
    const collides = (x: number, z: number, r: number) =>
      placed.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + r) ||
      Math.hypot(spawn.x - x, spawn.z - z) < r + 6;

    const addBuilding = (x: number, z: number, w: number, d: number, h: number, mat: THREE.Material, yaw: number) => {
      const baseY = this.heightAt(x, z);
      const body = new THREE.Mesh(box, mat);
      body.scale.set(w, h, d);
      body.position.set(x, baseY + h / 2, z);
      body.rotation.y = yaw;
      body.castShadow = true;
      body.receiveShadow = true;
      const top = new THREE.Mesh(roof, roofMat);
      top.scale.set(w * 0.98, Math.min(w, d) * 0.35, d * 0.98);
      top.position.set(x, baseY + h + Math.min(w, d) * 0.175, z);
      top.rotation.y = yaw;
      top.castShadow = true;
      this.group.add(body, top);
      placed.push({ x, z, r: Math.max(w, d) * 0.6 });
    };

    const yaw = Math.atan2(this.coast.along.x, this.coast.along.z);
    const locations = this.loader.getLocations();
    for (const loc of locations) {
      if (loc.id === 'far_de_calella' || loc.id === 'les_torretes') continue;
      const p = this.loader.latLonToLocal(loc.lat, loc.lon, 0);
      if (seaDistance(this.coast, p.x, p.z) > -20) continue;
      const w = loc.isHeroAsset ? 20 : 14;
      const h = loc.isHeroAsset ? 16 : 11 + rnd() * 5;
      addBuilding(p.x, p.z, w, w * 0.8, h, loc.isHQ ? hqMat : loc.isHeroAsset ? heroMat : wallMats[Math.floor(rnd() * wallMats.length)], yaw);
    }

    // Illes de cases al voltant de cada punt per donar sensació de carrer
    for (const loc of locations) {
      const p = this.loader.latLonToLocal(loc.lat, loc.lon, 0);
      if (seaDistance(this.coast, p.x, p.z) > -40) continue;
      for (let k = 0; k < 7; k++) {
        const ang = rnd() * Math.PI * 2;
        const dist = 26 + rnd() * 40;
        const x = p.x + Math.cos(ang) * dist;
        const z = p.z + Math.sin(ang) * dist;
        const w = 8 + rnd() * 7;
        const d = 8 + rnd() * 6;
        if (seaDistance(this.coast, x, z) > -35 || collides(x, z, Math.max(w, d) * 0.6 + 4)) continue;
        addBuilding(x, z, w, d, 7 + rnd() * 9, wallMats[Math.floor(rnd() * wallMats.length)], yaw + (rnd() > 0.7 ? Math.PI / 2 : 0));
      }
    }
  }

  /** Façana plana amb finestres emissives que s'encenen al capvespre i de nit. */
  private makeFacadeMaterial(color: number, roughness = 0.82): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness,
      emissive: 0xfdba74,
      emissiveIntensity: 0,
      emissiveMap: LowPolyWorld.windowTexture(),
    });
    registerNightEmissive(mat, { day: 0, dusk: 1.5, night: 2.5 });
    return mat;
  }

  private static windowTex: THREE.CanvasTexture | null = null;

  private static windowTexture(): THREE.CanvasTexture {
    if (this.windowTex) return this.windowTex;
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 64, 64);
    const rnd = mulberry32(5);
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 4; col++) {
        const lit = rnd() > 0.45;
        ctx.fillStyle = lit ? '#ffffff' : '#140c06';
        ctx.fillRect(5 + col * 15, 6 + row * 20, 8, 12);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    this.windowTex = tex;
    return tex;
  }

  private buildPasseigTrees(): void {
    const trunkGeo = new THREE.CylinderGeometry(0.35, 0.5, 4, 5);
    trunkGeo.translate(0, 2, 0);
    const crownGeo = new THREE.IcosahedronGeometry(3.6, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7a5c44, roughness: 0.9 });
    const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });

    const spots: THREE.Vector3[] = [];
    // Plàtans del Passeig Manuel Puigvert, en paral·lel a la costa
    const passeig = this.coast.anchor.clone().addScaledVector(this.coast.seaward, -55);
    for (let i = -18; i <= 18; i++) {
      for (const row of [0, 9]) {
        spots.push(
          passeig.clone().addScaledVector(this.coast.along, i * 13).addScaledVector(this.coast.seaward, -row)
        );
      }
    }
    // Bosc del Parc Dalmau
    const rnd = mulberry32(99);
    const dalmau = this.loader.latLonToLocal(41.61746, 2.6588, 0);
    for (let i = 0; i < 45; i++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * 110;
      spots.push(new THREE.Vector3(dalmau.x + Math.cos(a) * r, 0, dalmau.z + Math.sin(a) * r));
    }

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, spots.length);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, spots.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const c = new THREE.Color();
    spots.forEach((p, i) => {
      const y = this.heightAt(p.x, p.z);
      const k = 0.85 + rnd() * 0.4;
      m.compose(new THREE.Vector3(p.x, y, p.z), q, s.set(k, k, k));
      trunks.setMatrixAt(i, m);
      q.setFromEuler(new THREE.Euler(rnd(), rnd() * 6, rnd()));
      m.compose(new THREE.Vector3(p.x, y + 5.5 * k, p.z), q, s.set(k * 1.1, k * 0.9, k * 1.1));
      crowns.setMatrixAt(i, m);
      crowns.setColorAt(i, c.setHex(rnd() > 0.5 ? 0x4a7c44 : 0x2d5a36).offsetHSL((rnd() - 0.5) * 0.03, 0, (rnd() - 0.5) * 0.05));
      q.identity();
    });
    for (const im of [trunks, crowns]) {
      im.castShadow = true;
      im.receiveShadow = true;
      this.group.add(im);
    }
  }
}
