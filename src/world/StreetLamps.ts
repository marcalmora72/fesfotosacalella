import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';

/**
 * Fanals al llarg dels carrers reals de Calella (traçats d'OpenStreetMap a
 * public/data/street_names.json).
 *
 * Rendiment: tots els fanals es dibuixen amb poques crides (InstancedMesh i Points).
 * La llum que fan a terra és «falsejada» amb una taca additiva sota cada fanal;
 * només els més propers al jugador reben un PointLight real (pool de l'EnvironmentController).
 */

interface StreetNamesFile {
  streets: { name: string; highway: string; lines: [number, number][][] }[];
}

/** Distància entre fanals segons el tipus de via. */
const SPACING_M: Record<string, number> = {
  primary: 26,
  secondary: 26,
  tertiary: 28,
  residential: 30,
  living_street: 24,
  pedestrian: 22,
  footway: 34,
  path: 40,
};
/** Separació lateral respecte a l'eix del carrer (alternant costats). */
const SIDE_OFFSET_M: Record<string, number> = {
  primary: 6,
  secondary: 5.5,
  tertiary: 5,
  residential: 3.2,
  living_street: 3,
  pedestrian: 3.5,
  footway: 1.6,
  path: 1.4,
};
const POLE_HEIGHT = 4.2;
const MIN_GAP_M = 9; // evita fanals massa junts (cruïlles, fanals del GLB)

export class StreetLamps {
  readonly group = new THREE.Group();
  readonly positions: THREE.Vector3[] = [];
  private headMat: THREE.MeshStandardMaterial | null = null;
  private poolMat: THREE.MeshBasicMaterial | null = null;
  private haloMat: THREE.PointsMaterial | null = null;
  private level = 0;

  constructor(private readonly loader: CalellaLoader) {
    this.group.name = 'Calella_Street_Lamps_OSM';
  }

  /** Carrega els traçats i crea els fanals. `existing` són fanals que ja hi ha (p. ex. del GLB). */
  async load(existing: THREE.Vector3[] = [], url = import.meta.env.BASE_URL + 'data/street_names.json'): Promise<void> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as StreetNamesFile;

    // Graella espacial per descartar fanals massa propers
    const grid = new Map<string, THREE.Vector3[]>();
    const cell = MIN_GAP_M;
    const keyOf = (x: number, z: number) => `${Math.floor(x / cell)}_${Math.floor(z / cell)}`;
    const tooClose = (p: THREE.Vector3) => {
      const cx = Math.floor(p.x / cell);
      const cz = Math.floor(p.z / cell);
      for (let dx = -1; dx <= 1; dx++)
        for (let dz = -1; dz <= 1; dz++)
          for (const q of grid.get(`${cx + dx}_${cz + dz}`) ?? [])
            if ((q.x - p.x) ** 2 + (q.z - p.z) ** 2 < MIN_GAP_M * MIN_GAP_M) return true;
      return false;
    };
    const addToGrid = (p: THREE.Vector3) => {
      const k = keyOf(p.x, p.z);
      const list = grid.get(k) ?? [];
      list.push(p);
      grid.set(k, list);
    };
    existing.forEach(addToGrid);

    for (const street of data.streets) {
      const spacing = SPACING_M[street.highway] ?? 30;
      const offset = SIDE_OFFSET_M[street.highway] ?? 4;
      for (const line of street.lines) {
        const pts = line.map(([lat, lon]) => {
          const p = this.loader.latLonToLocal(lat, lon, 0);
          return new THREE.Vector2(p.x, p.z);
        });
        let carry = spacing * 0.5;
        let side = 1;
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i];
          const b = pts[i + 1];
          const seg = b.clone().sub(a);
          const len = seg.length();
          if (len < 0.01) continue;
          const dir = seg.divideScalar(len);
          const normal = new THREE.Vector2(-dir.y, dir.x);
          let t = carry;
          while (t <= len) {
            const x = a.x + dir.x * t + normal.x * offset * side;
            const z = a.y + dir.y * t + normal.y * offset * side;
            const p = new THREE.Vector3(x, this.loader.getGroundHeight(x, z), z);
            if (!tooClose(p)) {
              this.positions.push(p);
              addToGrid(p);
            }
            side = -side;
            t += spacing;
          }
          carry = t - len;
        }
      }
    }

    this.build();
  }

  private build(): void {
    const n = this.positions.length;
    if (n === 0) return;

    const poleGeo = new THREE.CylinderGeometry(0.08, 0.13, POLE_HEIGHT, 6);
    poleGeo.translate(0, POLE_HEIGHT / 2, 0);
    const headGeo = new THREE.CylinderGeometry(0.3, 0.16, 0.5, 6);
    headGeo.translate(0, POLE_HEIGHT + 0.25, 0);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x23211f, roughness: 0.6, metalness: 0.4 });
    this.headMat = new THREE.MeshStandardMaterial({ color: 0xffe2b0, emissive: 0xfdba74, emissiveIntensity: 0 });

    const poles = new THREE.InstancedMesh(poleGeo, poleMat, n);
    const heads = new THREE.InstancedMesh(headGeo, this.headMat, n);

    // Taca de llum càlida a terra (llum falsejada, additiva, sense cost d'il·luminació)
    const poolGeo = new THREE.PlaneGeometry(13, 13);
    poolGeo.rotateX(-Math.PI / 2);
    this.poolMat = new THREE.MeshBasicMaterial({
      map: StreetLamps.radialTexture(),
      color: 0xffa452,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: true,
    });
    const pools = new THREE.InstancedMesh(poolGeo, this.poolMat, n);
    pools.renderOrder = 2;

    // Halo al voltant de cada bombeta (Points: una sola crida)
    const haloPos = new Float32Array(n * 3);
    const m = new THREE.Matrix4();
    this.positions.forEach((p, i) => {
      m.makeTranslation(p.x, p.y, p.z);
      poles.setMatrixAt(i, m);
      heads.setMatrixAt(i, m);
      m.makeTranslation(p.x, p.y + 0.12, p.z);
      pools.setMatrixAt(i, m);
      haloPos.set([p.x, p.y + POLE_HEIGHT + 0.2, p.z], i * 3);
    });
    poles.castShadow = true;
    // Els límits de les instàncies són tot el poble: no cal frustum culling per instància
    for (const im of [poles, heads, pools]) im.computeBoundingSphere();

    const haloGeo = new THREE.BufferGeometry();
    haloGeo.setAttribute('position', new THREE.BufferAttribute(haloPos, 3));
    this.haloMat = new THREE.PointsMaterial({
      map: StreetLamps.radialTexture(),
      color: 0xffc27a,
      size: 2.2,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const halos = new THREE.Points(haloGeo, this.haloMat);

    this.group.add(poles, heads, pools, halos);
    this.setLevel(this.level);
  }

  /** 0 = apagats (dia), 1 = plena nit. Es crida contínuament durant la transició. */
  setLevel(level: number): void {
    this.level = level;
    if (this.headMat) this.headMat.emissiveIntensity = level * 3.5;
    if (this.poolMat) {
      this.poolMat.opacity = level * 0.55;
      this.poolMat.visible = level > 0.01;
    }
    if (this.haloMat) {
      this.haloMat.opacity = level * 0.5;
      this.haloMat.visible = level > 0.01;
    }
  }

  private static radialTex: THREE.CanvasTexture | null = null;

  private static radialTexture(): THREE.CanvasTexture {
    if (this.radialTex) return this.radialTex;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.radialTex = tex;
    return tex;
  }
}
