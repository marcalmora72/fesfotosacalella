// Generat per blender/build_carrilet_stops.py a partir de blender/carrilet_stops_src.json i OSM.
// No editar a mà: canvia l'origen i torna a executar el script.

export interface CarriletKerbPlacement {
  id: string;
  name: string;
  description: string;
  /** Carrer OSM on s'ha enganxat (buit si la posició ve directament del plànol). */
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
    "name": "Fàbrica Llobet-Guri (Av. del Parc)",
    "description": "Davant la seu de Foto-Film Calella i el Festimatge.",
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
    "name": "Mercat Municipal (Sant Jaume)",
    "description": "Mercat Municipal i Plaça del Rei, a tocar del carrer de Sant Josep.",
    "street": "Carrer de Sant Jaume",
    "highway": "primary",
    "kerbLat": 41.6159573,
    "kerbLon": 2.6597952,
    "faceRoadYaw": 0.6704,
    "roadDirX": 0.7836,
    "roadDirZ": -0.6213,
    "anchorDistM": 0.3
  },
  {
    "id": "parada_estacio_jovara",
    "name": "Estació R1 (C. de Jovara)",
    "description": "Estació de Rodalies R1 i Passeig Manuel Puigvert.",
    "street": "Carrer de Jovara",
    "highway": "residential",
    "kerbLat": 41.6148639,
    "kerbLon": 2.6648514,
    "faceRoadYaw": -2.7177,
    "roadDirX": 0.9115,
    "roadDirZ": -0.4113,
    "anchorDistM": 3.1
  },
  {
    "id": "parada_estacio_clave",
    "name": "Estació R1 (C. d’Anselm Clavé)",
    "description": "Estació de Rodalies R1, Platja Gran i La Fira.",
    "street": "Carrer d'Anselm Clavé",
    "highway": "residential",
    "kerbLat": 41.614457,
    "kerbLon": 2.6651442,
    "faceRoadYaw": -2.309,
    "roadDirX": -0.6729,
    "roadDirZ": 0.7397,
    "anchorDistM": 4.1
  },
  {
    "id": "parada_rierany",
    "name": "Rierany dels Frares",
    "description": "Cap de línia a tocar de Pineda de Mar.",
    "street": "Avinguda Rierany dels Frares",
    "highway": "residential",
    "kerbLat": 41.6180479,
    "kerbLon": 2.6693169,
    "faceRoadYaw": -1.052,
    "roadDirX": 0.4958,
    "roadDirZ": 0.8684,
    "anchorDistM": 20.9
  },
  {
    "id": "parada_riera_capaspre",
    "name": "Riera de Capaspre",
    "description": "Parada principal del plànol: Riera de Capaspre.",
    "street": "Avinguda de la Riera de Capaspre",
    "highway": "living_street",
    "kerbLat": 41.611809,
    "kerbLon": 2.654766,
    "faceRoadYaw": -1.0008,
    "roadDirX": 0.5396,
    "roadDirZ": 0.8419,
    "anchorDistM": 1.3
  },
  {
    "id": "parada_roques_capaspre",
    "name": "Passeig de les Roques (Capaspre)",
    "description": "Front marítim a la desembocadura de la Riera de Capaspre.",
    "street": "Passeig de les Roques",
    "highway": "residential",
    "kerbLat": 41.6111701,
    "kerbLon": 2.6538574,
    "faceRoadYaw": -2.7051,
    "roadDirX": -0.9062,
    "roadDirZ": 0.4228,
    "anchorDistM": 5.4
  },
  {
    "id": "parada_roques_garbi",
    "name": "Passeig de les Roques (Garbí)",
    "description": "Platja de Garbí i Passeig de les Roques.",
    "street": "Passeig de les Roques",
    "highway": "residential",
    "kerbLat": 41.6105443,
    "kerbLon": 2.6517704,
    "faceRoadYaw": 0.3351,
    "roadDirX": 0.9444,
    "roadDirZ": -0.3289,
    "anchorDistM": 1.2
  },
  {
    "id": "parada_roques_oest",
    "name": "Passeig de les Roques (Oest)",
    "description": "Platja de les Roques, camí del Far.",
    "street": "Passeig de les Roques",
    "highway": "residential",
    "kerbLat": 41.6096389,
    "kerbLon": 2.6484763,
    "faceRoadYaw": -2.6919,
    "roadDirX": 0.9006,
    "roadDirZ": -0.4347,
    "anchorDistM": 21.8
  },
  {
    "id": "parada_sant_jaume_oest",
    "name": "Carrer de Sant Jaume (Oest)",
    "description": "Zona hotelera, entrada oest per la N-II.",
    "street": "Carrer de Sant Jaume",
    "highway": "residential",
    "kerbLat": 41.6126656,
    "kerbLon": 2.6517482,
    "faceRoadYaw": -2.657,
    "roadDirX": 0.8849,
    "roadDirZ": -0.4659,
    "anchorDistM": 15.8
  },
  {
    "id": "parada_hotelera_1",
    "name": "Zona Hotelera (rotonda oest)",
    "description": "Rotonda de l’extrem oest de la ruta.",
    "street": "",
    "highway": "residential",
    "kerbLat": 41.6109531,
    "kerbLon": 2.6468736,
    "faceRoadYaw": 1.7301,
    "roadDirX": -0.1586,
    "roadDirZ": -0.9873,
    "anchorDistM": 0.0
  },
  {
    "id": "parada_hotelera_2",
    "name": "Zona Hotelera 2",
    "description": "Hotels del Garbí.",
    "street": "",
    "highway": "residential",
    "kerbLat": 41.611285,
    "kerbLon": 2.6503285,
    "faceRoadYaw": 2.7548,
    "roadDirX": -0.9261,
    "roadDirZ": -0.3772,
    "anchorDistM": 0.0
  },
  {
    "id": "parada_hotelera_3",
    "name": "Zona Hotelera 3",
    "description": "Hotels del Garbí.",
    "street": "",
    "highway": "residential",
    "kerbLat": 41.6119003,
    "kerbLon": 2.6511732,
    "faceRoadYaw": 2.0138,
    "roadDirX": -0.4286,
    "roadDirZ": -0.9035,
    "anchorDistM": 0.0
  },
  {
    "id": "parada_hotelera_4",
    "name": "Zona Hotelera 4",
    "description": "Part alta de la zona hotelera.",
    "street": "",
    "highway": "residential",
    "kerbLat": 41.6146622,
    "kerbLon": 2.6512986,
    "faceRoadYaw": -2.1071,
    "roadDirX": -0.511,
    "roadDirZ": 0.8596,
    "anchorDistM": 0.0
  },
  {
    "id": "parada_hotelera_5",
    "name": "Zona Hotelera 5",
    "description": "Part alta de la zona hotelera.",
    "street": "",
    "highway": "residential",
    "kerbLat": 41.6143204,
    "kerbLon": 2.652599,
    "faceRoadYaw": 2.7378,
    "roadDirX": -0.9196,
    "roadDirZ": -0.3929,
    "anchorDistM": 0.0
  },
  {
    "id": "parada_hotelera_6",
    "name": "Zona Hotelera 6",
    "description": "Part alta de la zona hotelera.",
    "street": "",
    "highway": "residential",
    "kerbLat": 41.6151731,
    "kerbLon": 2.6524961,
    "faceRoadYaw": 2.28,
    "roadDirX": -0.6513,
    "roadDirZ": -0.7589,
    "anchorDistM": 0.0
  },
  {
    "id": "parada_far",
    "name": "Far de Calella",
    "description": "Carretera del Far: penya-segat, cales i animals marins.",
    "street": "",
    "highway": "residential",
    "kerbLat": 41.6079663,
    "kerbLon": 2.6466118,
    "faceRoadYaw": -2.1811,
    "roadDirX": 0.5731,
    "roadDirZ": -0.8195,
    "anchorDistM": 0.0
  },
  {
    "id": "parada_torretes",
    "name": "Les Torretes (peu del turó)",
    "description": "Carretera al peu del turó; a Les Torretes s'hi puja a peu.",
    "street": "",
    "highway": "residential",
    "kerbLat": 41.6068313,
    "kerbLon": 2.6422341,
    "faceRoadYaw": -3.0274,
    "roadDirX": 0.9935,
    "roadDirZ": -0.114,
    "anchorDistM": 0.0
  }
];
