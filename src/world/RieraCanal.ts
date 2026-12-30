import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';
import { lodInstances } from '../perf/shadowOnly';
import { canal, quads, stations } from './RieraCanalPlan';
import type { Point } from './UnderpassPlan';
import { Soup, type V3 } from './Underpasses';

/**
 * Canal obert de la riera de Capaspre, al mig de l'avinguda: murs i llera de formigó, i una balustrada
 * de pedra clara amb pilars a banda i banda. Només es mira des de dalt: no s'hi pot baixar.
 * Traçat a src/data/riera_capaspre.json; el terra s'obre en carregar (UnderpassPlan.openAreas).
 * PROVISIONAL: fondària del canal i mides de la balustrada, estimades a ull amb Street View (2025).
 */
const TUNING = {
  stepM: 4,
  /** Vora de pedra sobre la qual seuen els balustres; tapa el tall del terra. */
  kerb: { widthM: 0.42, heightM: 0.3 },
  handrail: { bottomM: 0.92, widthM: 0.26, heightM: 0.13 },
  pillar: { stepM: 4, widthM: 0.36, heightM: 1.14 },
  baluster: { stepM: 0.34, radiusM: 0.075 },
  /** Balustres per tros, i distància (m) a què es passa al model senzill. */
  balusterChunk: 120,
  lodM: 55,
  /** Boques sota el carrer del Pi i als dos caps. */
  mouth: { widthM: 5.6, heightM: 1.35 },
  /** Fil d'aigua al mig de la llera. */
  lowFlow: { widthM: 1.1, liftM: 0.02 },
};

const UP: V3 = [0, 1, 0];

export class RieraCanal {
  readonly group = new THREE.Group();
  private readonly pillars: THREE.Matrix4[] = [];
  private readonly balusters: THREE.Matrix4[] = [];

  constructor(
    scene: THREE.Scene,
    private readonly loader: CalellaLoader
  ) {
    this.group.name = 'Calella_Riera_Canal';
    const [wall, bed, wet, stone, dark] = [new Soup(), new Soup(), new Soup(), new Soup(), new Soup()];
    for (const line of canal.trams) {
      this.section(line, { wall, bed, wet, stone, dark });
      for (const quad of quads(line, canal.widthM / 2 + TUNING.kerb.widthM)) loader.addSolidFootprint(quad);
    }
    const material = (name: string, color: number, roughness = 0.9) => new THREE.MeshStandardMaterial({ name: `Calella_Riera_${name}`, color, roughness });
    const stoneMaterial = material('Balustrada', 0xe9dfc6);
    for (const [name, soup, mat] of [
      ['Mur', wall, material('Mur', 0xb9b3a6)],
      ['Llera', bed, material('Llera', 0x9c988d)],
      ['Aigua', wet, material('Aigua', 0x56635f, 0.25)],
      ['Balustrada', stone, stoneMaterial],
      ['Boca', dark, material('Boca', 0x1b1b1a, 1)],
    ] as const) {
      const mesh = soup.mesh(`Calella_Riera_Canal_${name}`, mat, name === 'Balustrada');
      if (mesh) this.group.add(mesh);
    }
    this.instances(stoneMaterial);
    scene.add(this.group);
  }

  private section(line: Point[], out: Record<'wall' | 'bed' | 'wet' | 'stone' | 'dark', Soup>): void {
    const st = stations(line, canal.widthM / 2, TUNING.stepM);
    const ground = (p: Point) => this.loader.getGroundHeight(p[0], p[1]);
    // La llera baixa sempre cap a mar, encara que el relleu de 10 m faci sots
    let low = Infinity;
    const floor = st.map(({ left, right }) => (low = Math.min(low, Math.min(ground(left), ground(right)) - canal.depthM)));
    const at = (p: Point, y: number): V3 => [p[0], y, p[1]];
    const mix = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const flow = 0.5 - TUNING.lowFlow.widthM / 2 / canal.widthM;
    for (let i = 0; i + 1 < st.length; i++) {
      const [p, q, y0, y1] = [st[i], st[i + 1], floor[i], floor[i + 1]];
      out.bed.quad(at(p.left, y0), at(q.left, y1), at(q.right, y1), at(p.right, y0), UP);
      const f = TUNING.lowFlow.liftM;
      out.wet.quad(at(mix(p.left, p.right, flow), y0 + f), at(mix(q.left, q.right, flow), y1 + f), at(mix(q.left, q.right, 1 - flow), y1 + f), at(mix(p.left, p.right, 1 - flow), y0 + f), UP);
      for (const [a, b, c] of [[p.left, q.left, p.right], [p.right, q.right, p.left]] as const) {
        out.wall.quad(at(a, y0), at(b, y1), at(b, ground(b) + 0.05), at(a, ground(a) + 0.05), [c[0] - a[0], 0, c[1] - a[1]]);
      }
    }
    this.balustrade(st.map((s) => s.left), out.stone);
    this.balustrade(st.map((s) => s.right), out.stone);

    // Els dos caps: mur, boca fosca i balustrada de través
    for (const [i, j] of [[0, 1], [st.length - 1, st.length - 2]]) {
      const { left, right } = st[i];
      const inward: V3 = [st[j].left[0] - left[0], 0, st[j].left[1] - left[1]];
      const len = Math.hypot(inward[0], inward[2]);
      out.wall.quad(at(left, floor[i]), at(right, floor[i]), at(right, ground(right) + 0.05), at(left, ground(left) + 0.05), inward);
      const t = (1 - TUNING.mouth.widthM / canal.widthM) / 2;
      const shift = (p: Point): Point => [p[0] + (inward[0] / len) * 0.03, p[1] + (inward[2] / len) * 0.03];
      const [a, b] = [shift(mix(left, right, t)), shift(mix(left, right, 1 - t))];
      out.dark.quad(at(a, floor[i]), at(b, floor[i]), at(b, floor[i] + TUNING.mouth.heightM), at(a, floor[i] + TUNING.mouth.heightM), inward);
      this.balustrade([left, mix(left, right, 0.5), right], out.stone);
    }
  }

  private balustrade(line: Point[], stone: Soup): void {
    const T = TUNING;
    const y = (p: Point) => this.loader.getGroundHeight(p[0], p[1]);
    const place = (p: Point, yaw: number) => new THREE.Matrix4().makeRotationY(yaw).setPosition(p[0], y(p), p[1]);
    for (let i = 0; i + 1 < line.length; i++) {
      const [a, b] = [line[i], line[i + 1]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]);
      const bar = (centre: number, width: number, height: number) => stone.bar([a[0], y(a) + centre, a[1]], [b[0], y(b) + centre, b[1]], width, height);
      // La vora s'enfonsa 25 cm perquè no hi quedi cap escletxa amb el terra
      bar((T.kerb.heightM - 0.25) / 2, T.kerb.widthM, T.kerb.heightM + 0.25);
      bar(T.handrail.bottomM + T.handrail.heightM / 2, T.handrail.widthM, T.handrail.heightM);
      const n = Math.max(2, Math.round(len / T.baluster.stepM));
      for (let k = 1; k < n; k++) {
        const t = k / n;
        const p: Point = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        const m = place(p, yaw);
        // Sobre la recta entre els dos pilars, com la vora i el passamà
        m.elements[13] = y(a) + (y(b) - y(a)) * t;
        this.balusters.push(m);
      }
      this.pillars.push(place(a, yaw));
      if (i + 2 === line.length) this.pillars.push(place(b, yaw));
    }
  }

  private instances(material: THREE.Material): void {
    const { pillar, baluster, kerb, handrail } = TUNING;
    const box = new THREE.BoxGeometry(pillar.widthM, pillar.heightM + 0.25, pillar.widthM);
    box.translate(0, (pillar.heightM - 0.25) / 2, 0);
    const [y0, y1, r] = [kerb.heightM, handrail.bottomM, baluster.radiusM];
    const profile = [[0.8, 0], [0.8, 0.1], [0.55, 0.14], [1.05, 0.38], [0.5, 0.75], [0.8, 0.9], [0.8, 1]];
    const turned = new THREE.LatheGeometry(profile.map(([k, t]) => new THREE.Vector2(r * k, y0 + (y1 - y0) * t)), 6);
    const add = (name: string, geometry: THREE.BufferGeometry, list: THREE.Matrix4[]) => {
      const mesh = new THREE.InstancedMesh(geometry, material, list.length);
      list.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.name = `Calella_Riera_Canal_${name}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      this.group.add(mesh);
    };
    add('Pilars', box, this.pillars);
    // De lluny i a l'ombra, cada balustre és un prisma de quatre cares
    const plain = new THREE.CylinderGeometry(r * 0.75, r * 0.85, y1 - y0, 4, 1, true).translate(0, (y0 + y1) / 2, 0);
    for (let i = 0; i < this.balusters.length; i += TUNING.balusterChunk) {
      const matrices = this.balusters.slice(i, i + TUNING.balusterChunk);
      this.group.add(lodInstances({ name: 'Calella_Riera_Canal_Balustres', near: turned, far: plain, lodM: TUNING.lodM, material, matrices }));
    }
  }
}
