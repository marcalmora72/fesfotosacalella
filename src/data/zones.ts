/** Les zones del Quadern. Són de joc: agrupen llocs propers, no barris oficials. */
export type ZoneId = 'nucli_antic' | 'passeig_litoral' | 'fabrica_eixample' | 'parc_dalmau' | 'far_torretes';

export const ZONES: readonly { id: ZoneId; title: string }[] = [
  { id: 'nucli_antic', title: 'Nucli Antic' },
  { id: 'passeig_litoral', title: 'Passeig i Litoral' },
  { id: 'fabrica_eixample', title: 'Fàbrica i Eixample' },
  { id: 'parc_dalmau', title: 'Parc Dalmau' },
  { id: 'far_torretes', title: 'Far i Torretes' },
];

const PLACES: Record<ZoneId, readonly string[]> = {
  nucli_antic: [
    'esglesia_santa_maria', 'can_salvador_placa', 'can_galceran', 'can_basart', 'hostal_vell_can_saleta', 'capella_sant_elm',
    'can_bartrina', 'finestral_can_llort', 'can_rodona', 'museu_arxiu_calella', 'can_mainegre', 'casa_marre', 'capelleta_can_quadras',
    'monolit_barri_pequin', 'casa_del_turisme', 'placa_vicenc_ferrer', 'la_quadra',
  ],
  passeig_litoral: [
    'passeig_manuel_puigvert', 'platja_gran_caseta_barques', 'torre_macaya', 'els_filipinos', 'cal_menuts', 'casa_sant_josep_16', 'can_dalmau',
    'cementiri_vell', 'la_banda_del_mar', 'club_nautic',
  ],
  fabrica_eixample: [
    'museu_del_turisme',
    'fabrica_llobet_guri', 'mercat_municipal', 'biblioteca_costa_fornaguera', 'escola_bressol_el_carrilet', 'teatre_orfeo_calellenc',
    'ca_aleix_serra', 'escola_lestonnac', 'convent_sant_agusti',
    'escola_el_far', 'memoria_bombardeig_llobet_guri', 'refugi_antiaeri_la_granja', 'escola_la_minerva', 'pavello_municipal_esports', 'hospital_sant_jaume', 'tanatori_municipal', 'guardia_civil', 'policia_local',
  ],
  parc_dalmau: [
    'parc_dalmau', 'refugi_antiaeri_parc_dalmau', 'lapida_parc_dalmau', 'pergola_parc_dalmau', 'monument_jaume_dalmau', 'placa_del_brollador',
    'jardi_de_lestany', 'estany_de_les_oques', 'estatua_parc_dalmau', 'escales_del_laberint', 'font_dels_lleons', 'pati_de_los_parc_dalmau', 'escultures_pati_de_los', 'bassa_de_la_pedrera',
  ],
  far_torretes: [
    'far_de_calella', 'les_torretes', 'platja_les_roques', 'roca_grossa', 'mirador_lluis_companys', 'escorxador_municipal', 'hotels_garbi', 'piscina_municipal_dory_strobl',
    'benzineria_cred_calella', 'hotel_htop_jadhe', 'mas_salvador_capaspre',
  ],
};

const ZONE_BY_PLACE = new Map(ZONES.flatMap((z) => PLACES[z.id].map((id) => [id, z.id] as const)));

/** Zona d'un lloc. Un lloc nou que encara no surti a la llista va amb els de la seu. */
export function zoneOf(placeId: string): ZoneId {
  return ZONE_BY_PLACE.get(placeId) ?? 'fabrica_eixample';
}

export function isZoned(placeId: string): boolean {
  return ZONE_BY_PLACE.has(placeId);
}
