import * as THREE from 'three';
import type { CalellaLoader } from '../CalellaLoader';
import { applyLowPolyStyle, registerWetSurface } from '../style/LowPolyStyle';

/**
 * Rotondes de la N-II al carrer de Sant Jaume (càmping El Far i riera de Capaspre) i el tram de carretera
 * que les uneix, amb els carrers que hi arriben. La geometria la prepara blender/build_roundabouts.py (OSM i ortofoto de l'ICGC) i aquí
 * només s'assenta sobre el relleu: no cal regenerar la ciutat. Els illots es poden trepitjar.
 */
interface RoundaboutsFile {
  /** Triangles per material: x, z i alçada sobre el terra, en centímetres. */
  capes: Record<string, number[]>;
  /** Plantes (x, z) d'edificis que el nivell dibuixa i no existeixen. */
  neteja: [number, number][][];
}

/** Color i rugositat; Asfalt, Vorada, Gespa i Tronc són els mateixos que els del nivell. */
const MATERIALS: Record<string, { color: number; roughness: number; casts?: boolean }> = {
  Asfalt: { color: 0x6a6c70, roughness: 0.7 },
  Vorada: { color: 0xd9d4c9, roughness: 0.85 },
  Gespa: { color: 0x6e8f4e, roughness: 1 },
  Tronc: { color: 0x6b5039, roughness: 0.95, casts: true },
  Pintura_Blanca: { color: 0xf1f1ec, roughness: 0.6 },
  Cami_Terra: { color: 0xd8c59c, roughness: 1 },
  Cami_Sender: { color: 0xcdb88c, roughness: 1 },
  Rotonda_Vermell: { color: 0xa9584a, roughness: 0.9 },
  Rotonda_Blanc: { color: 0xe6e3da, roughness: 0.85 },
  Rotonda_Grava: { color: 0xc9bda6, roughness: 0.95 },
  Rotonda_Sotabosc: { color: 0x8b8d57, roughness: 1 },
  Rotonda_Pi: { color: 0x3f6334, roughness: 0.95, casts: true },
  Rotonda_Mata: { color: 0x4f7338, roughness: 0.95, casts: true },
};

export class Roundabouts {
  readonly group = new THREE.Group();

  constructor(
    scene: THREE.Scene,
    private readonly loader: CalellaLoader
  ) {
    this.group.name = 'Calella_Roundabouts';
    scene.add(this.group);
  }

  /** Si el fitxer no hi és, el joc continua sense les rotondes. */
  async load(url = import.meta.env.BASE_URL + 'data/roundabouts.json'): Promise<void> {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${url} (${res.status})`);
      const data: RoundaboutsFile = await res.json();
      for (const [name, triangles] of Object.entries(data.capes)) this.addLayer(name, triangles);
      for (const area of data.neteja) this.loader.removeFalseBuilding(area);
      applyLowPolyStyle(this.group);
    } catch (err) {
      console.warn("No s'han pogut carregar les rotondes de Sant Jaume.", err);
    }
  }

  private addLayer(name: string, triangles: number[]): void {
    const look = MATERIALS[name];
    if (!look) return;
    const position = new Float32Array(triangles.length);
    for (let i = 0; i < triangles.length; i += 3) {
      const x = triangles[i] / 100;
      const z = triangles[i + 1] / 100;
      position[i] = x;
      position[i + 1] = this.loader.getGroundHeight(x, z) + triangles[i + 2] / 100;
      position[i + 2] = z;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.computeVertexNormals();
    const material = new THREE.MeshStandardMaterial({ name: `Calella_${name}`, color: look.color, roughness: look.roughness });
    if (name === 'Asfalt' || name === 'Vorada') registerWetSurface(material);
    const mesh = new THREE.Mesh(geometry, material);
    // El prefix fa que el color torni per zones, com el terra de la ciutat (WorldColorProgress)
    mesh.name = `Calella_Rotondes_${name}`;
    mesh.castShadow = look.casts ?? false;
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }
}
