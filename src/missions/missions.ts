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
        short: 'general 24 mm',
        conditions: { locationId: 'mercat_municipal', lenses: ['24mm'] },
      },
      {
        id: 'detall',
        label: 'Detall amb 50 mm',
        short: 'detall 50 mm',
        conditions: { locationId: 'mercat_municipal', lenses: ['50mm'] },
      },
    ],
    extra: {
      label: 'Extra: una al capvespre',
      conditions: { timeOfDay: ['capvespre'] },
      rewardPoints: 30,
    },
    rewardPoints: 60,
    minCamera: 'mobil_basic',
  },
  {
    id: 'ruta_patrimonial',
    title: 'Ruta patrimonial',
    client: 'Arxiu de Calella',
    brief: 'L’Arxiu vol ampliar la col·lecció. Fotografia tres llocs diferents de la vila. Te’n proposem tres del nucli antic, però valen els que vulguis.',
    route: ['esglesia_santa_maria', 'can_salvador_placa', 'capella_sant_elm'],
    distinctPlaces: true,
    shots: [
      { id: 'primer', label: 'Un lloc de Calella', conditions: {} },
      { id: 'segon', label: 'Un segon lloc', conditions: {} },
      { id: 'tercer', label: 'Un tercer lloc', conditions: {} },
    ],
    rewardPoints: 90,
    minCamera: 'mobil_basic',
  },
  {
    id: 'llum_calella',
    title: 'Llum de Calella',
    client: 'Associació FFC',
    brief: 'La llum del capvespre dura poc. Torna amb dos llocs diferents fotografiats a aquesta hora.',
    route: ['teatre_orfeo_calellenc', 'passeig_manuel_puigvert'],
    distinctPlaces: true,
    shots: [
      { id: 'primer', label: 'Un lloc al capvespre', short: 'al capvespre', conditions: { timeOfDay: ['capvespre'] } },
      { id: 'segon', label: 'Un altre lloc al capvespre', short: 'al capvespre', conditions: { timeOfDay: ['capvespre'] } },
    ],
    rewardPoints: 70,
    minCamera: 'mobil_basic',
  },
  {
    id: 'mirada_detallista',
    title: 'Mirada detallista',
    client: 'Associació FFC',
    brief: 'Finestres, relleus i rètols de prop. Fotografia dos llocs diferents amb un teleobjectiu.',
    route: ['casa_sant_josep_16', 'finestral_can_llort'],
    distinctPlaces: true,
    shots: [
      { id: 'primer', label: 'Un lloc amb 85 o 200 mm', short: 'amb 85 o 200 mm', conditions: { lenses: ['85mm', '200mm'] } },
      { id: 'segon', label: 'Un altre lloc amb 85 o 200 mm', short: 'amb 85 o 200 mm', conditions: { lenses: ['85mm', '200mm'] } },
    ],
    rewardPoints: 80,
    minCamera: 'compacta_bridge',
    gearNote: 'Cal la compacta, o una rèflex amb el teleobjectiu.',
    gearName: 'un teleobjectiu',
  },
  {
    id: 'memoria_sota_els_pins',
    title: 'Memòria sota els pins',
    client: 'Museu-Arxiu',
    brief: 'Sota el Parc Dalmau hi ha el refugi que protegia la gent de Calella dels bombardejos de la Guerra Civil. El Museu-Arxiu en vol una vista de l’entrada entre els pins i un detall.',
    locationId: 'refugi_antiaeri_parc_dalmau',
    shots: [
      {
        id: 'general',
        label: 'L’entrada i el bosc amb 24 mm',
        short: 'general 24 mm',
        conditions: { locationId: 'refugi_antiaeri_parc_dalmau', lenses: ['24mm'] },
      },
      {
        id: 'detall',
        label: 'Detall de l’accés o del plafó amb 50 mm',
        short: 'detall 50 mm',
        conditions: { locationId: 'refugi_antiaeri_parc_dalmau', lenses: ['50mm'] },
      },
    ],
    // L'usuari demanava blanc i negre: el joc encara no té cap manera de fer-ne (el laboratori no té pantalla)
    extra: {
      label: 'Extra: una amb cel ennuvolat o pluja',
      conditions: { weather: ['nuvol', 'plujos'] },
      rewardPoints: 40,
    },
    rewardPoints: 80,
    minCamera: 'mobil_basic',
  },
];

/** Reptes d'abans de les missions (`fotofilm_calella_phase6_claimed_v1`): els ja cobrats no es tornen a pagar. */
export const LEGACY_CHALLENGE_MISSION: Readonly<Record<string, string>> = {
  patrimoni: 'ruta_patrimonial',
  capvespre: 'llum_calella',
  detall: 'mirada_detallista',
};
