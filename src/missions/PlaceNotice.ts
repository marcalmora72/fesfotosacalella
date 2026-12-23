/** Què val la pena dir en passar a prop d'un lloc: lògica pura. Si no hi queda res pendent, silenci. */
import type { TimeOfDay } from '../types';
import type { Mission, MissionShot, MissionStatus } from './MissionLogic';

export interface PlaceNoticeContext {
  placeId: string;
  placeName: string;
  /** Ja se n'ha fet alguna foto. */
  photographed: boolean;
  timeOfDay: TimeOfDay;
  /** Missió en curs, les fotos que li falten i els llocs que ja té coberts. */
  active: { mission: Mission; openShots: readonly MissionShot[]; usedPlaces: ReadonlySet<string>; hasGear: boolean } | null;
  missions: readonly { mission: Mission; status: MissionStatus }[];
  /** Com es treu la càmera: «F» o «botó de càmera». */
  photoKey: string;
}

export interface PlaceNoticeText {
  text: string;
  kind: 'mission' | 'hint';
}

/** Temps mínim entre dos avisos del mateix lloc, perquè voltar-hi no els encadeni. */
export const PLACE_NOTICE_COOLDOWN_MS = 90_000;

const placesOf = (mission: Mission): (string | undefined)[] => [mission.locationId, ...mission.shots.map((s) => s.placeId)];

export function placeNotice(c: PlaceNoticeContext): PlaceNoticeText | null {
  if (c.active?.hasGear) {
    const { mission, openShots, usedPlaces } = c.active;
    const count = openShots.filter((s) => {
      const times = s.conditions.timeOfDay;
      if (times && !times.includes(c.timeOfDay)) return false;
      return mission.distinctPlaces ? !usedPlaces.has(c.placeId) : (s.placeId ?? mission.locationId) === c.placeId;
    }).length;
    if (count > 0) {
      const what = mission.distinctPlaces ? `et val per a «${mission.title}»` : count === 1 ? 'hi falta 1 foto de la missió' : `hi falten ${count} fotos de la missió`;
      return { text: `${c.placeName}: ${what} · ${c.photoKey}`, kind: 'mission' };
    }
  }
  const offered = c.missions.find((m) => m.status === 'available' && placesOf(m.mission).includes(c.placeId));
  if (offered) return { text: `${c.placeName}: hi ha una missió al Quadern, «${offered.mission.title}»`, kind: 'mission' };
  return c.photographed ? null : { text: `${c.placeName}: encara no en tens cap foto · ${c.photoKey}`, kind: 'hint' };
}
