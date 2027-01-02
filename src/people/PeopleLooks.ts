/** Aspecte de la gent del carrer: combinacions de peces del model del protagonista. */
import { DEFAULT_CHARACTER_CUSTOMIZATION, DEFAULT_GEAR_CUSTOMIZATION, SKIN_TONES } from '../CustomizationManager';
import type { CameraTierId, CharacterCustomization, GearCustomization, LensId } from '../types';

/** Colors que canvien d'una persona a l'altra sense haver de fer cap model nou. */
export interface PersonColors {
  skin: string;
  hair: string;
  top: string;
  pants: string;
}

/** Un model: la forma. Tothom que el comparteix es dibuixa d'una sola vegada. */
export interface PersonModel {
  id: string;
  character: CharacterCustomization;
  /** Càmera a les mans (els altres fotògrafs); sense això, res. */
  camera?: { tier: CameraTierId; lens: LensId; gear: GearCustomization };
}

const model = (id: string, look: Partial<CharacterCustomization>): PersonModel => ({
  id,
  character: { ...DEFAULT_CHARACTER_CUSTOMIZATION, shirtColor: '#f1ede2', shoes: 'vambes', hat: 'cap', glasses: 'cap', bag: 'cap', pose: 'neutre', ...look },
});

export const STREET_MODELS: readonly PersonModel[] = [
  model('noia_cua', { gender: 'femeni', hairStyle: 'cua', topStyle: 'dessuadora', pantsStyle: 'llargs' }),
  model('noi_curt', { gender: 'masculi', hairStyle: 'curt', topStyle: 'jaqueta', pantsStyle: 'llargs' }),
  model('noia_llarg', { gender: 'femeni', hairStyle: 'llarg', topStyle: 'jaqueta', pantsStyle: 'curts', glasses: 'ulleres_sol' }),
  model('noi_rapat', { gender: 'masculi', hairStyle: 'rapat', topStyle: 'dessuadora', pantsStyle: 'curts' }),
  model('neutre_recollit', { gender: 'neutre', hairStyle: 'recollit', topStyle: 'jaqueta', pantsStyle: 'llargs', bag: 'bandolera' }),
  model('noi_barret', { gender: 'masculi', hairStyle: 'curt', topStyle: 'armilla', pantsStyle: 'llargs', hat: 'barret_sol', hatColor: '#d8c39a' }),
];

export const TOP_COLORS = ['#e11d48', '#2563eb', '#059669', '#d97706', '#7c3aed', '#475569', '#0e7490', '#f1ede2'] as const;
const PANTS_COLORS = ['#334155', '#3f3a34', '#5b6b7d', '#7a6a55'] as const;
const HAIR_COLORS = ['#2b1b12', '#5b3a1e', '#8a5a2b', '#c9a063', '#9a9a9a'] as const;

export const pickOne = <T>(list: readonly T[], random: () => number = Math.random): T => list[Math.floor(random() * list.length)];

export function randomColors(top?: string): PersonColors {
  return { skin: pickOne(SKIN_TONES).id, hair: pickOne(HAIR_COLORS), top: top ?? pickOne(TOP_COLORS), pants: pickOne(PANTS_COLORS) };
}

/** El personatge complet, amb els colors posats: és el que es fa servir de prop, quan posa. */
export function dressed(m: PersonModel, c: PersonColors): CharacterCustomization {
  return { ...m.character, skinTone: c.skin, hairColor: c.hair, jacketColor: c.top, pantsColor: c.pants };
}

export const NO_CAMERA = { tier: 'mobil_basic' as CameraTierId, lens: '24mm' as LensId, gear: DEFAULT_GEAR_CUSTOMIZATION };
