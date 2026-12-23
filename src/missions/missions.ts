import type { CameraTierId } from '../types';
import type { Mission } from './MissionLogic';

const REFLEX: CameraTierId[] = ['reflex_mirrorless', 'reflex_4_3', 'reflex_medium_format'];

/** Catàleg de missions. Totes s'han de poder fer amb l'equip de `minCamera`. */
export const MISSIONS: readonly Mission[] = [
  {
    id: 'mercat_arxiu',
    title: 'El Mercat per a l’Arxiu',
    client: 'Associació FFC',
    brief: 'A l’Arxiu li falta el Mercat Municipal. Fes-ne una vista general i un detall.',
    hint: 'Per a la general, allunya’t fins que hi càpiga tota la façana. Per al detall, acosta’t a una finestra o un relleu. Al capvespre guanyes l’extra.',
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
    hint: 'Als carrers estrets del nucli antic, el 24 mm t’ajuda a encabir la façana sencera.',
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
    hint: 'Vés-hi al capvespre. A l’Orfeó, la façana il·luminada guanya si ha plogut.',
    zone: 'passeig_litoral',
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
    hint: 'De dia, amb bona llum. Omple el quadre amb una finestra o un relleu i enfoca bé.',
    zone: 'nucli_antic',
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
  // Missions de natura, definides per l'usuari el 23-12-2026. Premis de la 1 a la 3: proposta de Claude.
  {
    id: 'guardians_passeig',
    title: 'Els guardians del Passeig',
    client: 'Associació FFC',
    brief: 'Els plàtans fan ombra al Passeig de Mar des de fa més d’un segle. Fes-ne una vista general des de sota i acosta’t a un per fer-ne un detall.',
    hint: 'Posa’t al mig del Passeig perquè les dues fileres de plàtans facin de marc. Per al detall, a tocar del tronc.',
    locationId: 'passeig_manuel_puigvert',
    shots: [
      {
        id: 'avinguda',
        label: 'L’avinguda amb 24 mm: que s’hi vegin quatre plàtans o més',
        short: 'quatre plàtans, 24 mm',
        conditions: { lenses: ['24mm'], nature: { species: ['platan'], placeId: 'passeig_manuel_puigvert', minCount: 4 } },
      },
      {
        id: 'detall',
        label: 'Detall d’un tronc o d’una capçada amb 50 mm, de prop',
        short: 'detall d’un plàtan, 50 mm',
        conditions: { lenses: ['50mm', '55mm', '85mm', '200mm'], nature: { species: ['platan'], placeId: 'passeig_manuel_puigvert', minSize: 2.2 } },
      },
    ],
    extra: { label: 'Extra: una al capvespre', conditions: { timeOfDay: ['capvespre'] }, rewardPoints: 30 },
    rewardPoints: 60,
    minCamera: 'mobil_basic',
  },
  {
    id: 'ocells_litoral',
    title: 'Ocells del litoral',
    client: 'Associació FFC',
    brief: 'Els corbs marins s’assequen a les roques i les gavines planen sobre Les Torretes. Si corres o hi vas en bici, els de les roques s’espanten: acosta-t’hi a peu.',
    hint: 'De dia o al capvespre, a peu i sense córrer. A les roques, para’t lluny i acosta l’ocell amb l’objectiu.',
    shots: [
      {
        id: 'corbs',
        label: 'Un corb marí a les roques (50 mm o més)',
        short: 'un corb marí, 50 mm o més',
        placeId: 'platja_les_roques',
        conditions: { lenses: ['50mm', '55mm', '85mm', '200mm'], timeOfDay: ['dia', 'capvespre'], nature: { species: ['corb_mari'] } },
      },
      {
        id: 'gavines',
        label: 'Una gavina sobre Les Torretes (50 mm o més)',
        short: 'una gavina, 50 mm o més',
        placeId: 'les_torretes',
        conditions: { lenses: ['50mm', '55mm', '85mm', '200mm'], timeOfDay: ['dia', 'capvespre'], nature: { species: ['gavina'], placeId: 'les_torretes' } },
      },
    ],
    extra: {
      label: 'Extra: una amb 85 o 200 mm, enfocada i a 1/500 o més ràpid',
      conditions: { lenses: ['85mm', '200mm'], sharp: true, maxShutterSec: 1 / 500 },
      rewardPoints: 40,
    },
    rewardPoints: 80,
    minCamera: 'mobil_basic',
  },
  {
    id: 'pulmo_verd',
    title: 'Pulmó verd del Parc Dalmau',
    client: 'Associació FFC',
    brief: 'El Parc Dalmau és el bosc de la vila. Porta’n un pi pinyer o una alzina, i una mallerenga entre les branques. Són petites: busca-les als pins que toquen els camins.',
    hint: 'De dia o al capvespre. Mira les branques dels pins que toquen els camins: les mallerengues són petites.',
    locationId: 'parc_dalmau',
    shots: [
      // Primer la mallerenga: gairebé sempre surt amb un pi, i aquella foto no s'ha de gastar en l'arbre
      {
        id: 'mallerenga',
        label: 'Una mallerenga (50 mm o més)',
        short: 'una mallerenga, 50 mm o més',
        conditions: { cameras: REFLEX, lenses: ['50mm', '55mm', '85mm', '200mm'], timeOfDay: ['dia', 'capvespre'], nature: { species: ['mallerenga'] } },
      },
      {
        id: 'arbre',
        label: 'Un pi pinyer o una alzina',
        short: 'un pi pinyer o una alzina',
        conditions: { cameras: REFLEX, nature: { species: ['pi_pinyer', 'alzina'], placeId: 'parc_dalmau', minSize: 0.5 } },
      },
    ],
    extra: { label: 'Extra: que hi surti un camí o un banc, sense retocar', conditions: { scenery: ['cami', 'banc'], originalOnly: true }, rewardPoints: 40 },
    rewardPoints: 90,
    minCamera: 'reflex_mirrorless',
    gearNote: 'Cal una rèflex, amb l’objectiu de 50 mm o un de més llarg.',
    gearName: 'una rèflex',
  },
  {
    id: 'memoria_sota_els_pins',
    title: 'Memòria sota els pins',
    client: 'Museu-Arxiu',
    brief: 'Sota el Parc Dalmau hi ha el refugi que protegia la gent de Calella dels bombardejos de la Guerra Civil. El Museu-Arxiu en vol una vista de l’entrada entre els pins i un detall.',
    hint: 'Amb 24 mm, deixa que els pins emmarquin l’entrada. Amb cel ennuvolat o pluja guanyes l’extra.',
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
