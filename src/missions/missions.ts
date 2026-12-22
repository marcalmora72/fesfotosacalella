import type { Mission } from './MissionLogic';

/** Catàleg de missions. Totes s'han de poder fer amb l'equip de `minCamera`. */
export const MISSIONS: readonly Mission[] = [
  {
    id: 'mercat_arxiu',
    title: 'El Mercat per a l’Arxiu',
    client: 'Associació FFC',
    brief: 'A l’Arxiu li falta el Mercat Municipal. Fes-ne una vista general i un detall.',
    locationId: 'mercat_municipal',
    shots: [
      {
        id: 'general',
        label: 'Vista general amb 24 mm',
        conditions: { locationId: 'mercat_municipal', lenses: ['24mm'] },
      },
      {
        id: 'detall',
        label: 'Detall amb 50 mm',
        conditions: { locationId: 'mercat_municipal', lenses: ['50mm'] },
      },
    ],
    extra: {
      label: 'Extra: una de les dues, al capvespre',
      conditions: { timeOfDay: ['capvespre'] },
      rewardPoints: 30,
    },
    rewardPoints: 60,
    minCamera: 'mobil_basic',
  },
];
