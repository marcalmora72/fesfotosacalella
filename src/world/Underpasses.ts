import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';
import { registerNightEmissive } from '../style/LowPolyStyle';
import { Path } from './PasseigRailings';
import { CapaspreMouth } from './CapaspreMouth';
import { along, buildSites, corners, floorAt, ROAD_WALK, UnderpassWorld, type Piece, type Point, type Site, type Wall } from './UnderpassPlan';

/**
 * Passos soterrats per arribar a la platja per sota de la via (dades: src/data/underpasses.json).
 *
 * Es construeixen en carregar, sense regenerar el nivell: CalellaLoader obre el terra de la ciutat on
 * hi ha els pous i aquí es fan les escales, les rampes, les parets, el sostre i les baranes. El
 * jugador hi baixa gràcies a `world`, que afegeix el pis de sota al terreny de sempre.
 *
 * Els acabats de dins són provisionals: no hi ha cap foto de l'interior dels passos de vianants.
 */

const TUNING = {
  riserM: 0.175,
  /** Quant sobresurt el terra per damunt de la línia que es trepitja (m), a dalt i a baix. */
  liftTopM: 0.1,
  liftM: 0.02,
  wallM: 0.2,
  /** Pas màxim (m) amb què les parets segueixen el pendent del carrer. */
  sampleM: 2,
  railM: 1.0,
  postM: 1.5,
  barM: 0.14,
  tubeM: 0.045,
  handrail: { height: 0.9, off: 0.07, size: 0.05 },
  lamp: { stepM: 3.2, length: 1.3, width: 0.16, height: 0.06 },
  /** Senyal d'alçada màxima: radi i separació de la llinda (m). */
  sign: { radiusM: 0.3, offM: 0.05 },
  step: 0xb9b4a8,
  nosing: 0x6d6a63,
  floor: 0xa8a49a,
  asphalt: 0x6a6c70,
  walk: 0xc9c4b8,
  inside: 0xe4decf,
  dado: 0xb3ab9a,
  ceiling: 0xd3cec2,
  light: 0xfff3d6,
};

export type V3 = [number, number, number];

/** Triangles solts d'un mateix material. */
export class Soup {
  private readonly position: number[] = [];

  /** Quadrilàter que mira cap a `facing`, sigui quin sigui l'ordre dels vèrtexs. */
  quad(a: V3, b: V3, c: V3, d: V3, facing: V3): void {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const ok = n[0] * facing[0] + n[1] * facing[1] + n[2] * facing[2] >= 0;
    if (ok) this.position.push(...a, ...b, ...c, ...a, ...c, ...d);
    else this.position.push(...a, ...c, ...b, ...a, ...d, ...c);
  }

  /** Barra de secció rectangular entre dos punts, amb la cara de dalt horitzontal de costat. */
  bar(a: V3, b: V3, width: number, height: number): void {
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const vertical = len < 1e-4;
    const s: Point = vertical ? [width / 2, 0] : [(-(b[2] - a[2]) / len) * (width / 2), ((b[0] - a[0]) / len) * (width / 2)];
    const ring = (p: V3): V3[] =>
      vertical
        ? [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [p[0] + (i * width) / 2, p[1], p[2] + (j * height) / 2])
        : [
            [p[0] - s[0], p[1] - height / 2, p[2] - s[1]],
            [p[0] + s[0], p[1] - height / 2, p[2] + s[1]],
            [p[0] + s[0], p[1] + height / 2, p[2] + s[1]],
            [p[0] - s[0], p[1] + height / 2, p[2] - s[1]],
          ];
    const [r, t] = [ring(a), ring(b)];
    const mid = (q: V3[]): V3 => [0, 1, 2].map((k) => q.reduce((sum, p) => sum + p[k], 0) / q.length) as V3;
    const centre = mid([...r, ...t]);
    const face = (q: [V3, V3, V3, V3]) => {
      const m = mid(q);
      this.quad(...q, [m[0] - centre[0], m[1] - centre[1], m[2] - centre[2]]);
    };
    for (let k = 0; k < 4; k++) face([r[k], r[(k + 1) % 4], t[(k + 1) % 4], t[k]]);
    face(r as [V3, V3, V3, V3]);
    face(t as [V3, V3, V3, V3]);
  }

  mesh(name: string, material: THREE.Material, casts = true): THREE.Mesh | null {
    if (this.position.length === 0) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.castShadow = casts;
    mesh.receiveShadow = true;
    return mesh;
  }
}

const UP: V3 = [0, 1, 0];
const DOWN: V3 = [0, -1, 0];

export class Underpasses {
  readonly group = new THREE.Group();
  readonly sites: readonly Site[];
  /** Consulta de dos nivells per al jugador. */
  readonly world: UnderpassWorld;

  /** Els noms acabats en Formigo, Paviment i Asfalt fan que les passes hi sonin com al carrer. */
  private readonly materials = {
    step: mat('Calella_Subterrani_Formigo', TUNING.step),
    nosing: mat('Calella_Subterrani_Cantell', TUNING.nosing),
    floor: mat('Calella_Subterrani_Terra_Formigo', TUNING.floor),
    asphalt: mat('Calella_Subterrani_Asfalt', TUNING.asphalt),
    inside: mat('Calella_Subterrani_Paret', TUNING.inside),
    dado: mat('Calella_Subterrani_Socol', TUNING.dado, 0.55),
    ceiling: mat('Calella_Subterrani_Sostre', TUNING.ceiling),
    light: mat('Calella_Subterrani_Llum', TUNING.light),
  };

  constructor(
    scene: THREE.Scene,
    private readonly loader: CalellaLoader
  ) {
    this.group.name = 'Calella_Passos_Soterrats';
    this.sites = buildSites((x, z) => loader.getGroundHeight(x, z));
    this.world = new UnderpassWorld(loader, this.sites);
    const m = this.materials;
    // Cap llum nova a l'escena: les parets de dins fan una mica de llum pròpia, com si els tubs les banyessin
    m.light.emissive.setHex(TUNING.light);
    registerNightEmissive(m.light, { day: 1.4, dusk: 1.8, night: 2.2 });
    for (const lit of [m.inside, m.dado, m.ceiling]) {
      lit.emissive.copy(lit.color);
      registerNightEmissive(lit, { day: 0.12, dusk: 0.28, night: 0.4 });
    }
    m.floor.emissive.copy(m.floor.color);
    registerNightEmissive(m.floor, { day: 0.05, dusk: 0.12, night: 0.2 });

    for (const site of this.sites) {
      this.buildSite(site);
      // Per a la resta (vianants, fanals, mapa) els pous i la via són llocs on no es pot caminar
      for (const p of site.pieces) {
        if (p.covered) continue;
        loader.addSolidFootprint(corners(p));
        loader.addOpenView(corners(p, 0.6));
      }
      if (site.track) loader.addSolidFootprint(site.track);
      if (site.basin) this.group.add(new CapaspreMouth(loader, site, site.basin).group);
    }
    scene.add(this.group);
  }

  private buildSite(site: Site): void {
    const s = {
      step: new Soup(), nosing: new Soup(), floor: new Soup(), asphalt: new Soup(),
      inside: new Soup(), dado: new Soup(), ceiling: new Soup(), light: new Soup(),
      wall: new Soup(), rail: new Soup(),
    };
    for (const p of site.pieces) {
      if (p.kind === 'stairs') this.stairs(p, s.step, s.nosing);
      else this.slab(p, p.road ? s.asphalt : s.floor, s.step);
      if (p.covered) this.ceiling(p, s.ceiling, site.plain ? null : s.light);
    }
    for (const { line, w } of site.approaches) this.approach(line, w / 2, s.asphalt);
    for (const w of site.walls) {
      if (w.piece.deck && w.type === 'lintel') continue; // hi ha el pont del passeig
      if (w.type === 'covered') this.tunnelWall(w, s.inside, site.plain ? s.inside : s.dado);
      else {
        this.wellWall(w, s.wall);
        this.railing(w, s.rail);
        if (w.type === 'lintel' && site.heightSign) this.heightSign(w, site.heightSign);
      }
      if (!site.plain && w.type !== 'lintel' && !w.isEnd && !w.piece.road && w.piece.kind !== 'flat') this.handrail(w, s.rail);
    }
    const wall = mat('Calella_Subterrani_Mur', site.colors.wall);
    const rail = mat('Calella_Subterrani_Barana', site.colors.rail, 0.45, 0.4);
    const m = this.materials;
    const all: [string, Soup, THREE.Material, boolean][] = [
      ['Escales', s.step, m.step, true], ['Cantells', s.nosing, m.nosing, false], ['Terra', s.floor, m.floor, false],
      ['Calcada', s.asphalt, m.asphalt, false], ['Parets', s.inside, m.inside, true], ['Socol', s.dado, m.dado, false],
      ['Sostre', s.ceiling, m.ceiling, true], ['Llums', s.light, m.light, false], ['Murs', s.wall, wall, true], ['Baranes', s.rail, rail, true],
    ];
    for (const [name, soup, material, casts] of all) {
      const mesh = soup.mesh(`Calella_Subterrani_${name}_${site.id}`, material, casts);
      if (mesh) this.group.add(mesh);
    }
  }

  /** Alçada del terra que es veu: a dalt s'enrasa amb el paviment, que va una mica per damunt del relleu. */
  private lift(depth: number): number {
    return TUNING.liftM + (TUNING.liftTopM - TUNING.liftM) * Math.max(0, 1 - depth * 4);
  }

  private stairs(p: Piece, step: Soup, nosing: Soup): void {
    const rise = p.yb - p.ya;
    const n = Math.max(2, Math.round(Math.abs(rise) / TUNING.riserM));
    const run = p.length / n;
    const at = (s: number, side: number, y: number): V3 => [
      p.a[0] + p.dir[0] * s - p.dir[1] * side,
      y,
      p.a[1] + p.dir[1] * s + p.dir[0] * side,
    ];
    const down = rise < 0 ? 1 : -1;
    const facing: V3 = [p.dir[0] * down, 0, p.dir[1] * down];
    const h = p.half;
    const level = (i: number) => {
      const t = THREE.MathUtils.clamp((i + 0.5) / n, 0, 1);
      return p.ya + rise * t + this.lift(p.from + (p.to - p.from) * t);
    };
    const end = (t: number) => p.ya + rise * t + this.lift(p.from + (p.to - p.from) * t);
    const riser = (s: number, y0: number, y1: number) => step.quad(at(s, -h, y0), at(s, h, y0), at(s, h, y1), at(s, -h, y1), facing);
    riser(0, end(0), level(0));
    for (let i = 0; i < n; i++) {
      const [s0, s1, y] = [i * run, (i + 1) * run, level(i)];
      step.quad(at(s0, -h, y), at(s1, -h, y), at(s1, h, y), at(s0, h, y), UP);
      riser(s1, y, i + 1 < n ? level(i + 1) : end(1));
      // Tira fosca antilliscant al cantell de cada graó
      const edge = down > 0 ? s1 - 0.06 : s0 + 0.01;
      nosing.quad(at(edge, -h, y + 0.004), at(edge + 0.05, -h, y + 0.004), at(edge + 0.05, h, y + 0.004), at(edge, h, y + 0.004), UP);
    }
  }

  private slab(p: Piece, floor: Soup, walk: Soup): void {
    const n = Math.max(1, Math.ceil(p.length / 4));
    const inner = p.road ? p.half - ROAD_WALK.widthM : p.half;
    const at = (t: number, side: number, probe: number): V3 => {
      const x = p.a[0] + p.dir[0] * p.length * t;
      const z = p.a[1] + p.dir[1] * p.length * t;
      const y = floorAt(p, x - p.dir[1] * probe, z + p.dir[0] * probe) + this.lift(p.from + (p.to - p.from) * t);
      return [x - p.dir[1] * side, y, z + p.dir[0] * side];
    };
    for (let i = 0; i < n; i++) {
      const [t0, t1] = [i / n, (i + 1) / n];
      floor.quad(at(t0, -inner, 0), at(t1, -inner, 0), at(t1, inner, 0), at(t0, inner, 0), UP);
      if (!p.road) continue;
      for (const k of [-1, 1]) {
        const [e, o] = [inner * k, p.half * k];
        walk.quad(at(t0, e, o), at(t1, e, o), at(t1, o, o), at(t0, o, o), UP);
        walk.quad(at(t0, e, 0), at(t1, e, 0), at(t1, e, o), at(t0, e, o), [p.dir[1] * k, 0, -p.dir[0] * k]);
      }
    }
  }

  /** Calçada estesa damunt del relleu. */
  private approach(line: Point[], half: number, soup: Soup): void {
    const path = new Path(line).dense(TUNING.sampleM);
    const across = 4;
    const rings = path.map(([x, z], i) => {
      const [p, q] = [path[Math.max(0, i - 1)], path[Math.min(path.length - 1, i + 1)]];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const [nx, nz] = [-(q[1] - p[1]) / len, (q[0] - p[0]) / len];
      return Array.from({ length: across + 1 }, (_, k): V3 => {
        const side = half * ((2 * k) / across - 1);
        const [vx, vz] = [x + nx * side, z + nz * side];
        return [vx, this.loader.getGroundHeight(vx, vz) + TUNING.liftTopM + 0.02, vz];
      });
    });
    for (let i = 0; i + 1 < rings.length; i++) {
      for (let k = 0; k < across; k++) soup.quad(rings[i][k], rings[i + 1][k], rings[i + 1][k + 1], rings[i][k + 1], UP);
    }
  }

  private ceiling(p: Piece, ceiling: Soup, light: Soup | null): void {
    const y = p.site.ceilingY;
    const c = corners(p).map(([x, z]): V3 => [x, y, z]);
    ceiling.quad(c[0], c[1], c[2], c[3], DOWN);
    if (!light) return;
    const L = TUNING.lamp;
    const n = Math.max(1, Math.round(p.length / L.stepM));
    for (let i = 0; i < n; i++) {
      const s = ((i + 0.5) / n) * p.length;
      const at = (d: number): V3 => [p.a[0] + p.dir[0] * (s + d), y - L.height / 2, p.a[1] + p.dir[1] * (s + d)];
      light.bar(at(-L.length / 2), at(L.length / 2), L.width, L.height);
    }
  }

  /** Paret de dins del túnel, amb un sòcol pintat. */
  private tunnelWall(w: Wall, inside: Soup, dado: Soup): void {
    const y0 = w.piece.site.floorY;
    const y2 = w.piece.site.ceilingY;
    const y1 = y0 + 1.05;
    const facing: V3 = [-w.out[0], 0, -w.out[1]];
    const up = (p: Point, y: number): V3 => [p[0], y, p[1]];
    dado.quad(up(w.a, y0), up(w.b, y0), up(w.b, y1), up(w.a, y1), facing);
    inside.quad(up(w.a, y1), up(w.b, y1), up(w.b, y2), up(w.a, y2), facing);
  }

  /** Punts al llarg de la paret, prou seguits per acompanyar el pendent del carrer. */
  private samples(w: Wall): Point[] {
    const length = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
    const n = Math.max(1, Math.ceil(length / TUNING.sampleM));
    return Array.from({ length: n + 1 }, (_, i): Point => [w.a[0] + ((w.b[0] - w.a[0]) * i) / n, w.a[1] + ((w.b[1] - w.a[1]) * i) / n]);
  }

  private topAt([x, z]: Point, w: Wall): number {
    return this.loader.getGroundHeight(x, z) + TUNING.liftTopM + w.piece.site.curbM;
  }

  /** Mur del pou, o mur de damunt de la boca: del terra (o el sostre) fins a la vorada del carrer. */
  private wellWall(w: Wall, soup: Soup): void {
    const T = TUNING.wallM;
    const out: Point = w.type === 'lintel' ? [-w.out[0], -w.out[1]] : w.out;
    const facing: V3 = [-out[0], 0, -out[1]];
    const pts = this.samples(w);
    // Els murs dels extrems s'allarguen el gruix del mur per tancar les cantonades
    if (w.isEnd) {
      const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
      const [ux, uz] = [((w.b[0] - w.a[0]) / len) * T, ((w.b[1] - w.a[1]) / len) * T];
      pts[0] = [pts[0][0] - ux, pts[0][1] - uz];
      const last = pts.length - 1;
      pts[last] = [pts[last][0] + ux, pts[last][1] + uz];
    }
    const bottom = (p: Point) => (w.type === 'lintel' ? w.piece.site.ceilingY : floorAt(w.piece, p[0], p[1]) - 0.05);
    const outer = (p: Point): Point => [p[0] + out[0] * T, p[1] + out[1] * T];
    const v = (p: Point, y: number): V3 => [p[0], y, p[1]];
    for (let i = 0; i + 1 < pts.length; i++) {
      const [p, q] = [pts[i], pts[i + 1]];
      const [po, qo] = [outer(p), outer(q)];
      const [tp, tq] = [this.topAt(p, w), this.topAt(q, w)];
      soup.quad(v(p, bottom(p)), v(q, bottom(q)), v(q, tq), v(p, tp), facing);
      soup.quad(v(p, tp), v(q, tq), v(qo, tq), v(po, tp), UP);
      soup.quad(v(po, tp - 0.7), v(qo, tq - 0.7), v(qo, tq), v(po, tp), [out[0], 0, out[1]]);
      if (w.type === 'lintel') soup.quad(v(p, bottom(p)), v(q, bottom(q)), v(qo, bottom(q)), v(po, bottom(p)), DOWN);
    }
    const [f, l] = [pts[0], pts[pts.length - 1]];
    const axis: V3 = [l[0] - f[0], 0, l[1] - f[1]];
    for (const [p, k] of [[f, -1], [l, 1]] as const) {
      const t = this.topAt(p, w);
      soup.quad(v(p, t - 0.7), v(outer(p), t - 0.7), v(outer(p), t), v(p, t), [axis[0] * k, 0, axis[2] * k]);
    }
  }

  private railing(w: Wall, soup: Soup): void {
    const T = TUNING;
    const side = w.type === 'lintel' ? -T.wallM / 2 : T.wallM / 2;
    const length = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
    const at = (t: number, y: number): V3 => {
      const p: Point = [w.a[0] + (w.b[0] - w.a[0]) * t, w.a[1] + (w.b[1] - w.a[1]) * t];
      return [p[0] + w.out[0] * side, this.topAt(p, w) + y, p[1] + w.out[1] * side];
    };
    const spans = Math.max(1, Math.round(length / T.postM));
    const H = T.railM;
    for (let i = 0; i <= spans; i++) soup.bar(at(i / spans, 0), at(i / spans, H), 0.05, 0.05);
    for (let i = 0; i < spans; i++) {
      const [u, v] = [i / spans, (i + 1) / spans];
      soup.bar(at(u, H), at(v, H), 0.06, T.tubeM);
      if (w.piece.site.rail === 'tubes') {
        for (const y of [0.35, 0.67]) soup.bar(at(u, H * y), at(v, H * y), 0.035, 0.035);
        continue;
      }
      soup.bar(at(u, 0.1), at(v, 0.1), 0.035, 0.035);
      const bars = Math.round(length / spans / T.barM);
      for (let k = 1; k < bars; k++) {
        const t = u + ((v - u) * k) / bars;
        soup.bar(at(t, 0.1), at(t, H - 0.02), 0.018, 0.018);
      }
    }
  }

  /** Senyal rodó d'alçada màxima al mig de la llinda, mirant cap a qui hi entra. */
  private heightSign(w: Wall, metres: string): void {
    const { radiusM, offM } = TUNING.sign;
    const sign = new THREE.Mesh(new THREE.CircleGeometry(radiusM, 28), signMaterial(metres));
    sign.name = `Calella_Subterrani_Senyal_${w.piece.site.id}`;
    const y = w.piece.site.ceilingY + radiusM * 0.95;
    sign.position.set((w.a[0] + w.b[0]) / 2 + w.out[0] * offM, y, (w.a[1] + w.b[1]) / 2 + w.out[1] * offM);
    sign.rotation.y = Math.atan2(w.out[0], w.out[1]);
    this.group.add(sign);
  }

  /** Passamà a la paret, al llarg de l'escala, la rampa o el túnel. */
  private handrail(w: Wall, soup: Soup): void {
    const { height, off, size } = TUNING.handrail;
    const at = (p: Point, y = height): V3 => [p[0] - w.out[0] * off, floorAt(w.piece, p[0], p[1]) + y, p[1] - w.out[1] * off];
    soup.bar(at(w.a), at(w.b), size, size);
    const [s0] = along(w.piece, ...w.a);
    const [s1] = along(w.piece, ...w.b);
    const n = Math.max(1, Math.round(Math.abs(s1 - s0) / 2));
    for (let i = 0; i <= n; i++) {
      const t = Math.min(0.97, Math.max(0.03, i / n));
      const p: Point = [w.a[0] + (w.b[0] - w.a[0]) * t, w.a[1] + (w.b[1] - w.a[1]) * t];
      const [x, y, z] = at(p, height - 0.04);
      soup.bar([x, y, z], [x + w.out[0] * off, y, z + w.out[1] * off], 0.03, 0.03);
    }
  }
}

function mat(name: string, color: number, roughness = 0.9, metalness = 0): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ name, color, roughness, metalness });
}

/** Senyal R-205 (alçada màxima), dibuixat aquí mateix. */
function signMaterial(metres: string): THREE.MeshStandardMaterial {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#c4161c';
  c.fillRect(0, 0, size, size);
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.arc(size / 2, size / 2, size * 0.39, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#16181b';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = `bold ${size * 0.34}px sans-serif`;
  c.fillText(`${metres} m`, size / 2, size * 0.52);
  // Triangles de dalt i de baix, que marquen que és l'alçada
  for (const k of [-1, 1]) {
    c.beginPath();
    c.moveTo(size * 0.42, size * (0.5 + 0.35 * k));
    c.lineTo(size * 0.58, size * (0.5 + 0.35 * k));
    c.lineTo(size * 0.5, size * (0.5 + 0.24 * k));
    c.fill();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ name: 'Calella_Subterrani_Senyal', map, roughness: 0.6 });
}
