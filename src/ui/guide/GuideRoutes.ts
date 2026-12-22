/**
 * GuideRoutes — Propostes del Quadern del fotògraf (lògica pura, sense DOM).
 *
 * Per a cada localització de `public/data/locations.json` calcula UNA via suggerida per
 * arribar-hi des de la seu de Foto-Film Calella i fer-hi la foto. Tot surt de les dades
 * reals del catàleg (coordenades WGS84, altitud, consells, objectius, llum i clima
 * recomanats) i de les parades del Carrilet; no s'hi inventa cap geografia.
 * Les distàncies són en línia recta (no seguim carrers), i així es diu al jugador.
 */
import type { CalellaLocation, LensId } from '../../types';

/** Parada del Carrilet (només el que cal per a la proposta). */
export interface GuideStop {
  id: string;
  name: string;
  lat: number;
  lon: number;
}

export type GuideMobility = 'a_peu' | 'bici' | 'carrilet';

export interface RouteSuggestion {
  locationId: string;
  /** Distància en línia recta des de la seu (m). */
  distanceFromHqM: number;
  /** Rumb des de la seu, en català (p. ex. «sud-oest»). */
  directionFromHq: string;
  /** Parada del Carrilet més propera al lloc i la distància a peu fins al lloc. */
  nearestStop: { name: string; distanceM: number } | null;
  mobility: GuideMobility;
  /** Passos curts de «com arribar-hi». */
  howToGetThere: string[];
  /** Passos curts de «com fer la foto». */
  howToShoot: string[];
  /** Esdeveniments o detalls del lloc, ja traduïts. */
  extras: string[];
}

/** Llindars de la proposta (metres en línia recta). */
const WALK_MAX_M = 450;
const BIKE_MAX_M = 1200;
const STOP_NEAR_LOCATION_M = 450;
const HILL_ELEVATION_M = 30;

const DIRECTIONS = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-oest', 'oest', 'nord-oest'];

const LIGHT_LABEL: Record<string, string> = { dia: 'de dia', capvespre: 'al capvespre', nit: 'de nit' };
const WEATHER_LABEL: Record<string, string> = {
  assolellat: 'assolellat',
  nuvol: 'ennuvolat',
  plujos: 'amb pluja',
  temporal_llevant: 'amb llevant',
  boira_matinal: 'amb boira',
};
const LENS_LABEL: Record<LensId, string> = { '12mm': '12 mm', '18mm': '18 mm', '22mm': '22 mm', '24mm': '24 mm', '45mm': '45 mm', '50mm': '50 mm', '55mm': '55 mm', '85mm': '85 mm', '200mm': '200 mm' };

/** Noms llegibles dels `specialEvents` del catàleg. */
const EVENT_LABEL: Record<string, string> = {
  ambient_placa_ajuntament: 'Vida de plaça a l’Ajuntament',
  arxiu_anonim: 'Arxiu anònim de la comunitat',
  banyistes_estiu: 'Banyistes a l’estiu',
  botiga_equipament: 'Botiga d’equipament',
  concurs_torretes: 'Escenari del Concurs Torretes',
  curs_fotografia: 'Curs de fotografia',
  detall_finestral_gotic: 'Detall del finestral gòtic',
  detall_portada_apostols: 'Detall de la Portada dels Apòstols',
  detall_torre_aigua: 'Detall de la torre d’aigua',
  exposicio_la_fira: 'Panells de La Fira',
  feix_lluminos_nocturn: 'Feix del far de nit',
  fotos_grup_mercat: 'Grups al mercat',
  impacte_viu_npcs: 'Els vianants reaccionen a les fotos exposades',
  llarga_exposicio_aigua: 'Llarga exposició amb l’aigua',
  'llums_façana_nit': 'Façana il·luminada de nit',
  marcatge_mirador_360: 'Mirador de 360° per marcar llocs amb el teleobjectiu',
  marcs_naturals_pins: 'Marcs naturals entre pins',
  mega_exposicio_festimatge: 'Exposició del Festimatge',
  pas_tren_r1: 'Pas del tren R1',
  reflex_mar: 'Reflexos al mar',
  reflex_paviment_pluja: 'Reflexos al paviment mullat',
  retrats_model_pati: 'Retrats al pati',
  silenci_carrer_estret: 'Silenci de carrer estret',
  taulell_encarregs: 'Taulell d’encàrrecs',
};

/** Distància en metres entre dos punts WGS84 (aproximació equirectangular, suficient a escala de Calella). */
export function distanceM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const kLat = 111_320;
  const kLon = 111_320 * Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180));
  return Math.hypot((lat2 - lat1) * kLat, (lon2 - lon1) * kLon);
}

/** Rumb de 1 cap a 2 en català (8 punts cardinals). */
export function directionName(lat1: number, lon1: number, lat2: number, lon2: number): string {
  const kLon = Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180));
  const deg = (Math.atan2((lon2 - lon1) * kLon, lat2 - lat1) * 180) / Math.PI;
  return DIRECTIONS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

export function formatMeters(m: number): string {
  if (m >= 1000) return `${(m / 1000).toFixed(1).replace('.', ',')} km`;
  return `${Math.round(m / 10) * 10} m`;
}

function joinOr(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} o ${items[items.length - 1]}`;
}

export function eventLabel(id: string): string {
  return EVENT_LABEL[id] ?? id.replace(/_/g, ' ');
}

/**
 * Localització de la primera sortida del tutorial: la més propera a la seu que sigui
 * a una distància que valgui la pena caminar i de dificultat baixa.
 */
export function pickFirstOutingLocation(locations: CalellaLocation[], minDistanceM = 150): CalellaLocation | null {
  const hq = locations.find((l) => l.isHQ);
  if (!hq) return null;
  let best: CalellaLocation | null = null;
  let bestD = Infinity;
  for (const l of locations) {
    if (l.isHQ || l.difficulty > 2) continue;
    // des del centre de l'edifici (lat/lon de la seu marquen l'entrada exterior)
    const d = distanceM(hq.interiorLat ?? hq.lat, hq.interiorLon ?? hq.lon, l.lat, l.lon);
    if (d >= minDistanceM && d < bestD) {
      bestD = d;
      best = l;
    }
  }
  return best;
}

/** Calcula la via suggerida per a una localització. */
export function suggestRoute(loc: CalellaLocation, hq: CalellaLocation, stops: GuideStop[]): RouteSuggestion {
  const distanceFromHqM = distanceM(hq.lat, hq.lon, loc.lat, loc.lon);
  const directionFromHq = directionName(hq.lat, hq.lon, loc.lat, loc.lon);

  let nearest: { stop: GuideStop; d: number } | null = null;
  for (const s of stops) {
    const d = distanceM(s.lat, s.lon, loc.lat, loc.lon);
    if (!nearest || d < nearest.d) nearest = { stop: s, d };
  }
  const hqStop = stops.reduce<{ stop: GuideStop; d: number } | null>((acc, s) => {
    const d = distanceM(s.lat, s.lon, hq.lat, hq.lon);
    return !acc || d < acc.d ? { stop: s, d } : acc;
  }, null);

  const howToGetThere: string[] = [];
  let mobility: GuideMobility;
  const far = formatMeters(distanceFromHqM);

  if (loc.isHQ) {
    mobility = 'a_peu';
    howToGetThere.push('És la seu: aquí comences i aquí tornes a entregar les fotos a l’Associació FFC (H).');
  } else if (distanceFromHqM <= WALK_MAX_M) {
    mobility = 'a_peu';
    howToGetThere.push(`Surt de la seu a peu: és a uns ${far} cap al ${directionFromHq}, en línia recta.`);
  } else if (
    distanceFromHqM > BIKE_MAX_M &&
    nearest &&
    nearest.d <= STOP_NEAR_LOCATION_M &&
    nearest.stop.id !== hqStop?.stop.id
  ) {
    mobility = 'carrilet';
    howToGetThere.push(
      `És lluny (uns ${far} cap al ${directionFromHq}). Pren el Carrilet (B) fins a «${nearest.stop.name}» i fes a peu els últims ${formatMeters(nearest.d)}.`
    );
    howToGetThere.push(
      'Una parada només serveix per viatjar-hi quan ja hi has passat una vegada: la primera visita la fas en bici o a peu.'
    );
  } else {
    mobility = 'bici';
    howToGetThere.push(
      `Agafa la bici o el patinet (X): uns ${far} cap al ${directionFromHq}, en línia recta.`
    );
  }

  if (!loc.isHQ && loc.elevationM >= HILL_ELEVATION_M) {
    howToGetThere.push(
      `Hi ha pujada: el lloc és a ${Math.round(loc.elevationM)} m sobre el mar. Deixa el vehicle aparcat on calgui i acaba a peu.`
    );
  }
  if (!loc.isHQ) {
    howToGetThere.push('Marca’l al mapa i segueix el rombe ◆ de la brúixola i del minimapa.');
  }

  const howToShoot: string[] = [];
  howToShoot.push(loc.photoTips);
  if (loc.recommendedLenses.length) {
    howToShoot.push(`Objectiu: ${joinOr(loc.recommendedLenses.map((l) => LENS_LABEL[l] ?? l))}.`);
  }
  const light = loc.recommendedLight.map((l) => LIGHT_LABEL[l] ?? l);
  const weather = loc.recommendedWeather.map((w) => WEATHER_LABEL[w] ?? w);
  if (light.length || weather.length) {
    const parts = [light.length ? joinOr(light) : '', weather.length ? `amb temps ${joinOr(weather)}` : '']
      .filter(Boolean)
      .join(', ');
    howToShoot.push(`Quan: ${parts}.`);
  }
  return {
    locationId: loc.id,
    distanceFromHqM,
    directionFromHq,
    nearestStop: nearest ? { name: nearest.stop.name, distanceM: nearest.d } : null,
    mobility,
    howToGetThere,
    howToShoot,
    extras: (loc.specialEvents ?? []).map(eventLabel),
  };
}
