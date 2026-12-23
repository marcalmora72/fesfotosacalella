import type { CameraTierId, LensId } from '../types';

/** Noms i descripcions de l'equip, compartits per l'Avatar i el Taller de càmeres. */
export const CAMERA_INFO: Record<CameraTierId, { label: string; spec: string }> = {
  mobil_basic: {
    label: 'Mòbil bàsic',
    spec: 'Zoom digital limitat i soroll de nit. Suficient per a les 16 pràctiques del curs.',
  },
  compacta_bridge: {
    label: 'Compacta / Bridge',
    spec: "Zoom òptic moderat, compensació d'exposició i obturació esglaonada.",
  },
  reflex_mirrorless: {
    label: 'Rèflex / Mirrorless Full Frame',
    spec: "Triangle d'exposició complet (1/2000 a 6 s), focus manual i sensor net de nit.",
  },
  reflex_4_3: {
    label: 'Rèflex Micro Quatre Terços',
    spec: 'Cos lleuger i versàtil, amb sensor 4/3 i bon abast per a carrers i natura.',
  },
  reflex_medium_format: {
    label: 'Rèflex de mig format',
    spec: 'Sensor gran, màxim detall i profunditat de color per a façanes i textures.',
  },
};

export const LENS_INFO: Record<LensId, { label: string; spec: string }> = {
  '12mm': { label: 'Ultra gran angular 12 mm', spec: 'Perspectives molt àmplies per a places, platja i arquitectura.' },
  '18mm': { label: 'Gran angular 18 mm', spec: 'Carrers estrets, edificis sencers i escenes urbanes.' },
  '22mm': { label: 'Gran angular 22 mm', spec: 'Equilibri entre amplitud i proporció en façanes.' },
  '24mm': { label: 'Gran angular 24 mm', spec: 'Places estretes i panoràmiques des dels miradors.' },
  '45mm': { label: 'Fix natural 45 mm', spec: 'Perspectiva natural amb una mica més d’abast.' },
  '50mm': { label: 'Fix estàndard 50 mm', spec: 'Perspectiva natural per a façanes modernistes.' },
  '55mm': { label: 'Fix estàndard 55 mm', spec: 'Detall quotidià i retrats amb proporcions naturals.' },
  '85mm': { label: 'Retrat 85 mm', spec: 'Bokeh i nota màxima en retrats.' },
  '200mm': { label: 'Teleobjectiu 200 mm', spec: 'Detalls elevats i marcatge des de Les Torretes.' },
};

export const ALL_CAMERAS: CameraTierId[] = ['mobil_basic', 'compacta_bridge', 'reflex_mirrorless', 'reflex_4_3', 'reflex_medium_format'];
export const ALL_LENSES: LensId[] = ['12mm', '18mm', '22mm', '24mm', '45mm', '50mm', '55mm', '85mm', '200mm'];

/** Càmeres amb peces intercanviables: les úniques que es poden obrir al Taller. */
export const WORKSHOP_TIERS: readonly CameraTierId[] = ['reflex_mirrorless', 'reflex_4_3', 'reflex_medium_format'];
