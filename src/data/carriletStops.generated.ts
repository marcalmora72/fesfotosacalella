// Generat per blender/build_carrilet_stops.py a partir de blender/carrilet_stops_src.json i OSM.
// No editar a mà: canvia l'origen i torna a executar el script.

export interface CarriletKerbPlacement {
  id: string;
  street: string;
  highway: string;
  kerbLat: number;
  kerbLon: number;
  /** Yaw (convenció PlayerController) mirant cap a la calçada. */
  faceRoadYaw: number;
  roadDirX: number;
  roadDirZ: number;
  anchorDistM: number;
}

export const CARRILET_KERB_PLACEMENTS: CarriletKerbPlacement[] = [
  {
    "id": "parada_fabrica",
    "street": "Avinguda del Parc",
    "highway": "residential",
    "kerbLat": 41.6171465,
    "kerbLon": 2.6612757,
    "faceRoadYaw": 2.2297,
    "roadDirX": 0.6123,
    "roadDirZ": 0.7906,
    "anchorDistM": 0.0
  },
  {
    "id": "parada_mercat",
    "street": "Carrer de Sant Jaume",
    "highway": "primary",
    "kerbLat": 41.6159573,
    "kerbLon": 2.6597952,
    "faceRoadYaw": 0.6704,
    "roadDirX": 0.7836,
    "roadDirZ": -0.6213,
    "anchorDistM": 0.3
  }
];
