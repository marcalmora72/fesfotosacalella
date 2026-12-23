import type {
  AvatarPose,
  BagStyle,
  CameraAccessory,
  CameraFinish,
  CameraSupport,
  CharacterCustomization,
  CharacterGender,
  GearCustomization,
  GlassesStyle,
  HairStyle,
  HatStyle,
  LensHood,
  PantsStyle,
  ShoeStyle,
  TopStyle,
  LensRingColor,
  OpticalFilterType,
  PlayerProfile,
} from './types';

/** Tot el que canvia l'aspecte d'una identitat (el nom del fotògraf/a és comú a les tres). */
export type CharacterLook = Omit<CharacterCustomization, 'photographerName' | 'gender'>;

/** Conjunt comú de les làmines de l'usuari (personatgeF i personatgeM, 23-12-2026). */
const SHEET_LOOK: CharacterLook = {
  skinTone: '#e79d70',
  hairStyle: 'curt',
  hairColor: '#573829',
  topStyle: 'explorador',
  jacketColor: '#837a50',
  shirtColor: '#ead8b8',
  pantsStyle: 'cargo',
  pantsColor: '#393b3a',
  shoes: 'botes',
  shoeColor: '#7f5336',
  hat: 'gorra',
  hatColor: '#3f547a',
  glasses: 'cap',
  bag: 'trekking',
  backpackColor: '#9e7f57',
  strapColor: '#5b3d2b',
  pose: 'neutre',
};

/** Aspecte inicial de cada identitat. El neutre no té làmina i en comparteix el conjunt. */
export const IDENTITY_LOOKS: Record<CharacterGender, CharacterLook> = {
  masculi: { ...SHEET_LOOK },
  femeni: { ...SHEET_LOOK, hairStyle: 'cua' },
  neutre: { ...SHEET_LOOK },
};

export const DEFAULT_CHARACTER_CUSTOMIZATION: CharacterCustomization = {
  photographerName: 'Fotògraf/a',
  gender: 'neutre',
  ...IDENTITY_LOOKS.neutre,
};

export const DEFAULT_GEAR_CUSTOMIZATION: GearCustomization = {
  cameraFinish: 'plata_retro',
  gripColor: '#4a2c1d',
  hood: 'cap',
  accessory: 'cap',
  support: 'cap',
  opticalFilter: 'cap',
  lensRing: 'negre_mate',
  reticleColor: '#ffffff',
};

export interface CosmeticOption<T extends string = string> {
  id: T;
  label: string;
  costTickets: number;
  description?: string;
}

export const SKIN_TONES: { id: string; label: string }[] = [
  { id: '#fde2c4', label: 'Clar' },
  { id: '#efb994', label: 'Rosat' },
  { id: '#f1c27d', label: 'Mediterrani' },
  { id: '#e79d70', label: 'Daurat' },
  { id: '#d89b65', label: 'Torrat' },
  { id: '#9c6644', label: 'Fosc' },
  { id: '#5c3a21', label: 'Profund' },
];

export const HAIR_STYLES: CosmeticOption<HairStyle>[] = [
  { id: 'curt', label: 'Cabell curt', costTickets: 0 },
  { id: 'cua', label: 'Cua de cavall', costTickets: 0 },
  { id: 'trena', label: 'Trena', costTickets: 0 },
  { id: 'llarg', label: 'Cabell llarg', costTickets: 0 },
  { id: 'recollit', label: 'Recollit', costTickets: 0 },
  { id: 'rapat', label: 'Rapat', costTickets: 0 },
];

export const HAT_STYLES: CosmeticOption<HatStyle>[] = [
  { id: 'gorra_girada', label: 'Gorra girada', costTickets: 0 },
  { id: 'gorra', label: 'Gorra clàssica', costTickets: 0 },
  { id: 'beanie', label: 'Gorro de punt', costTickets: 0 },
  { id: 'gorra_plana', label: 'Gorra plana', costTickets: 0 },
  { id: 'gorra_bicolor', label: 'Gorra bicolor', costTickets: 0 },
  { id: 'caputxa', label: 'Caputxa posada', costTickets: 0 },
  { id: 'barret_sol', label: 'Barret de sol', costTickets: 15 },
  { id: 'boina', label: 'Boina', costTickets: 25 },
  { id: 'cap', label: 'Sense barret', costTickets: 0 },
];

export const TOP_STYLES: CosmeticOption<TopStyle>[] = [
  { id: 'explorador', label: "Jaqueta d'explorador", costTickets: 0 },
  { id: 'armilla', label: 'Armilla multibutxaques', costTickets: 0 },
  { id: 'parca', label: 'Parca impermeable', costTickets: 0 },
  { id: 'jaqueta', label: 'Jaqueta esportiva', costTickets: 0 },
  { id: 'dessuadora', label: 'Dessuadora', costTickets: 10 },
];

export const BAG_STYLES: CosmeticOption<BagStyle>[] = [
  { id: 'trekking', label: 'Motxilla de trekking', costTickets: 0 },
  { id: 'bandolera', label: 'Bossa bandolera', costTickets: 0 },
  { id: 'sac', label: 'Sac lleuger', costTickets: 0 },
  { id: 'cap', label: 'Sense bossa', costTickets: 0 },
];

export const PANTS_STYLES: CosmeticOption<PantsStyle>[] = [
  { id: 'cargo', label: 'Pantalons cargo', costTickets: 0 },
  { id: 'curts', label: 'Pantalons curts', costTickets: 0 },
  { id: 'llargs', label: 'Pantalons rectes', costTickets: 0 },
];

export const SHOE_STYLES: CosmeticOption<ShoeStyle>[] = [
  { id: 'botes', label: 'Botes de muntanya', costTickets: 0 },
  { id: 'vambes', label: 'Vambes', costTickets: 0 },
];

export const GLASSES_STYLES: CosmeticOption<GlassesStyle>[] = [
  { id: 'cap', label: 'Sense ulleres', costTickets: 0 },
  { id: 'ulleres_vista', label: 'Ulleres de vista', costTickets: 0 },
  { id: 'ulleres_sol', label: 'Ulleres de sol', costTickets: 10 },
];

export const AVATAR_POSES: CosmeticOption<AvatarPose>[] = [
  { id: 'neutre', label: 'Neutre', costTickets: 0 },
  { id: 'somriure', label: 'Somriure', costTickets: 0 },
  { id: 'camera_a_punt', label: 'Càmera a les mans', costTickets: 0 },
  { id: 'pensatiu', label: 'Pensatiu', costTickets: 0 },
  { id: 'salutacio', label: 'Salutació', costTickets: 0 },
];

export const CAMERA_FINISHES: CosmeticOption<CameraFinish>[] = [
  { id: 'negre_classic', label: 'Negre Clàssic', costTickets: 0 },
  { id: 'plata_retro', label: 'Plata Retro', costTickets: 0 },
  { id: 'titani_pro', label: 'Titani Pro', costTickets: 45 },
  { id: 'edicio_festimatge', label: 'Edició Festimatge (Or)', costTickets: 80 },
];

export const LENS_HOODS: CosmeticOption<LensHood>[] = [
  { id: 'cap', label: 'Sense para-sol', costTickets: 0 },
  { id: 'para_sol', label: 'Para-sol de pètals', costTickets: 15, description: 'Redueix reflexos laterals al sol.' },
];

export const CAMERA_ACCESSORIES: CosmeticOption<CameraAccessory>[] = [
  { id: 'cap', label: 'Sense flaix', costTickets: 0 },
  { id: 'flash_extern', label: 'Flaix extern', costTickets: 30, description: 'Il·lumina primers plans de nit.' },
];

export const CAMERA_SUPPORTS: CosmeticOption<CameraSupport>[] = [
  { id: 'cap', label: 'Sense trípode', costTickets: 0 },
  { id: 'tripode_plegat', label: 'Trípode de viatge', costTickets: 40, description: 'Estabilitat extra per a llargues exposicions.' },
];

export const LENS_RINGS: CosmeticOption<LensRingColor>[] = [
  { id: 'negre_mate', label: 'Anell Negre Mat', costTickets: 0 },
  { id: 'vermell', label: 'Anell Vermell (Pro)', costTickets: 20 },
  { id: 'daurat', label: 'Anell Daurat', costTickets: 35 },
  { id: 'blau_mar', label: 'Anell Blau Mediterrani', costTickets: 25 },
];

export const OPTICAL_FILTERS: CosmeticOption<OpticalFilterType>[] = [
  { id: 'cap', label: 'Sense filtre', costTickets: 0, description: 'Òptica neta sense filtres acoblats.' },
  { id: 'uv_protector', label: 'Filtre UV Protector', costTickets: 10, description: 'Elimina lleugerament la boirina marina.' },
  { id: 'polaritzador_cpl', label: 'Polaritzador Circular (CPL)', costTickets: 35, description: 'Intensifica el blau del cel i redueix reflexos a la platja.' },
  { id: 'nd_densitat_neutra', label: 'Filtre ND (Densitat Neutra)', costTickets: 50, description: 'Permet exposicions llargues (1s–6s) de dia sense cremar la foto.' },
  { id: 'difusor_cinematografic', label: 'Difusor Cinematogràfic', costTickets: 45, description: 'Suavitza els fanals nocturns i el capvespre.' },
];

/** Els quatre colors ràpids de cada bloc, com a la maqueta; la resta, al selector de color. */
export const QUICK_COLORS = {
  hatColor: ['#2f5f9e', '#2a2725', '#c99a2e', '#c8602c', '#7d6440'],
  hairColor: ['#231c1a', '#5a3a22', '#c08a4a', '#a8a29e', '#9f3a1f'],
  jacketColor: ['#a9713a', '#9a9070', '#1e3a5f', '#a63a2a', '#3f7a52'],
  shirtColor: ['#ece8e1', '#2a2725', '#b8653f', '#6f8f9c', '#c99a2e'],
  backpackColor: ['#77713f', '#b04a2a', '#1e3a5f', '#2a2725', '#8b6b43'],
  strapColor: ['#4f3122', '#2a2725', '#a9713a', '#a63a2a', '#77713f'],
  pantsColor: ['#7a7148', '#5b5648', '#1e293b', '#a58a5c', '#2a2725'],
  shoeColor: ['#8a4f2a', '#2a2725', '#6b6250', '#ece8e1', '#a63a2a'],
  gripColor: ['#4a2c1d', '#1c1917', '#7c2d12', '#6b5a3e', '#1e3a5f'],
  reticleColor: ['#ffffff', '#fbbf24', '#f87171', '#4ade80', '#38bdf8'],
} as const satisfies Record<string, readonly string[]>;

/** Aspecte per defecte d'abans del 22-12-2026: qui no l'havia tocat estrena el nou. */
const PREVIOUS_DEFAULT: Record<string, unknown> = {
  skinTone: '#f1c27d',
  hairStyle: 'curt',
  hairColor: '#5a3a22',
  topStyle: 'jaqueta',
  jacketColor: '#1e3a5f',
  shirtColor: '#e7e5e4',
  pantsColor: '#1e293b',
  hat: 'gorra',
  glasses: 'cap',
  hasBackpack: true,
  backpackColor: '#6b5a3e',
  strapColor: '#7c2d12',
};

/** Aspectes inicials del 22-12-2026: qui no els havia tocat rep els de les làmines. */
const PREVIOUS_IDENTITY_LOOKS: Record<CharacterGender, CharacterLook> = {
  masculi: {
    skinTone: '#efb994',
    hairStyle: 'curt',
    hairColor: '#231c1a',
    topStyle: 'explorador',
    jacketColor: '#a9713a',
    shirtColor: '#ece8e1',
    pantsStyle: 'cargo',
    pantsColor: '#5b5648',
    shoes: 'botes',
    shoeColor: '#7a4526',
    hat: 'gorra',
    hatColor: '#2f5f9e',
    glasses: 'cap',
    bag: 'trekking',
    backpackColor: '#8a7a3e',
    strapColor: '#4f3122',
    pose: 'neutre',
  },
  femeni: {
    skinTone: '#efb994',
    hairStyle: 'trena',
    hairColor: '#231c1a',
    topStyle: 'explorador',
    jacketColor: '#3f7a52',
    shirtColor: '#b8653f',
    pantsStyle: 'cargo',
    pantsColor: '#6b6250',
    shoes: 'botes',
    shoeColor: '#8a4f2a',
    hat: 'gorra_bicolor',
    hatColor: '#c8602c',
    glasses: 'cap',
    bag: 'trekking',
    backpackColor: '#b04a2a',
    strapColor: '#4a2c22',
    pose: 'neutre',
  },
  neutre: {
    skinTone: '#efb994',
    hairStyle: 'curt',
    hairColor: '#231c1a',
    topStyle: 'explorador',
    jacketColor: '#a9713a',
    shirtColor: '#ece8e1',
    pantsStyle: 'cargo',
    pantsColor: '#7a7148',
    shoes: 'botes',
    shoeColor: '#8a4f2a',
    hat: 'gorra_plana',
    hatColor: '#7d6440',
    glasses: 'cap',
    bag: 'trekking',
    backpackColor: '#77713f',
    strapColor: '#4f3122',
    pose: 'neutre',
  },
};

const GENDERS: CharacterGender[] = ['masculi', 'femeni', 'neutre'];
const VALID_STYLES: Partial<Record<keyof CharacterLook, CosmeticOption[]>> = {
  hairStyle: HAIR_STYLES,
  hat: HAT_STYLES,
  topStyle: TOP_STYLES,
  bag: BAG_STYLES,
  pantsStyle: PANTS_STYLES,
  shoes: SHOE_STYLES,
  glasses: GLASSES_STYLES,
  pose: AVATAR_POSES,
};

/** Llegeix un aspecte desat (també dels formats antics) i omple o corregeix el que falti. */
export function readLook(raw: unknown, base: CharacterLook): CharacterLook {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ...base };
  const r = raw as Record<string, unknown>;
  const isOld = !('bag' in r) && 'hasBackpack' in r;
  if (isOld && Object.entries(PREVIOUS_DEFAULT).every(([k, v]) => r[k] === v)) {
    return { ...base, pose: readLook({ pose: r.pose }, base).pose };
  }
  const untouched = Object.values(PREVIOUS_IDENTITY_LOOKS).some((look) =>
    Object.entries(look).every(([k, v]) => k === 'pose' || r[k] === v)
  );
  if (untouched) return { ...base, pose: readLook({ pose: r.pose }, base).pose };
  const out = { ...base } as Record<string, string>;
  if (isOld) {
    // El model antic: pantalons rectes, sabates baixes i barret del color de la jaqueta o la corretja
    out.bag = r.hasBackpack === false ? 'cap' : 'trekking';
    out.pantsStyle = 'llargs';
    out.shoes = 'vambes';
    out.shoeColor = '#2a2725';
    const hatColor = r.hat === 'barret_sol' ? r.strapColor : r.hat === 'boina' ? '#44403c' : r.jacketColor;
    if (typeof hatColor === 'string') out.hatColor = hatColor;
  }
  for (const key of Object.keys(base) as (keyof CharacterLook)[]) {
    const v = r[key];
    if (typeof v !== 'string') continue;
    const styles = VALID_STYLES[key];
    if (styles ? styles.some((o) => o.id === v) : /^#[0-9a-f]{6}$/i.test(v)) out[key] = v;
  }
  return out as unknown as CharacterLook;
}

/** Personatge complet i vàlid a partir de dades desades de qualsevol versió. */
export function readCharacter(raw: unknown, fallback: CharacterCustomization): CharacterCustomization {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const gender = GENDERS.includes(r.gender as CharacterGender) ? (r.gender as CharacterGender) : fallback.gender;
  const base = gender === fallback.gender ? fallback : IDENTITY_LOOKS[gender];
  return {
    photographerName: typeof r.photographerName === 'string' ? r.photographerName : fallback.photographerName,
    gender,
    ...readLook(raw, lookOf(base)),
  };
}

export function lookOf(c: CharacterLook | CharacterCustomization): CharacterLook {
  const look = {} as Record<string, string>;
  for (const key of Object.keys(IDENTITY_LOOKS.neutre) as (keyof CharacterLook)[]) look[key] = c[key];
  return look as unknown as CharacterLook;
}

/**
 * Equip vàlid a partir de dades desades de qualsevol versió. Fins al 23-12-2026 el para-sol, el
 * flaix i el trípode compartien el camp `accessory`: el que es portava passa al seu lloc nou.
 */
export function readGear(raw: unknown, fallback: GearCustomization): GearCustomization {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const out: Record<string, string> = { ...fallback };
  for (const key of Object.keys(fallback)) if (typeof r[key] === 'string') out[key] = r[key];
  if (r.accessory === 'para_sol') out.hood = 'para_sol';
  if (r.accessory === 'tripode_plegat') out.support = 'tripode_plegat';
  if (!CAMERA_ACCESSORIES.some((o) => o.id === out.accessory)) out.accessory = 'cap';
  return out as unknown as GearCustomization;
}

const STORAGE_KEY = 'fotofilm_calella_customization_v1';

export class CustomizationManager {
  /** Cada identitat recorda el seu vestuari: la targeta ensenya exactament el que et posaràs. */
  private readonly wardrobe = new Map<CharacterGender, CharacterLook>();

  getIdentityLook(gender: CharacterGender, profile: PlayerProfile): CharacterLook {
    if (gender === profile.character.gender) return lookOf(profile.character);
    return { ...(this.wardrobe.get(gender) ?? IDENTITY_LOOKS[gender]) };
  }

  switchIdentity(gender: CharacterGender, profile: PlayerProfile): void {
    if (gender === profile.character.gender) return;
    const next = this.getIdentityLook(gender, profile);
    this.wardrobe.set(profile.character.gender, lookOf(profile.character));
    Object.assign(profile.character, next, { gender });
    this.save(profile);
  }

  loadSaved(profile: PlayerProfile): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        character?: Partial<CharacterCustomization>;
        gear?: Partial<GearCustomization>;
        unlockedCosmetics?: string[];
        wardrobe?: Record<string, unknown>;
      };
      if (parsed.character) {
        profile.character = readCharacter(parsed.character, profile.character);
      }
      if (parsed.gear) {
        profile.gear = readGear(parsed.gear, profile.gear);
      }
      for (const g of GENDERS) {
        const saved = parsed.wardrobe?.[g];
        if (saved) this.wardrobe.set(g, readLook(saved, IDENTITY_LOOKS[g]));
      }
      if (Array.isArray(parsed.unlockedCosmetics)) {
        profile.unlockedCosmetics = Array.from(
          new Set([...profile.unlockedCosmetics, ...parsed.unlockedCosmetics])
        );
      }
    } catch {
      // Ignora errors de localStorage en entorns restringits
    }
  }

  save(profile: PlayerProfile): void {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          character: profile.character,
          gear: profile.gear,
          unlockedCosmetics: profile.unlockedCosmetics,
          wardrobe: Object.fromEntries(this.wardrobe),
        })
      );
    } catch {
      // Ignora errors de quota
    }
  }

  isUnlocked(optionId: string, costTickets: number, profile: PlayerProfile): boolean {
    if (costTickets <= 0) return true;
    return profile.unlockedCosmetics.includes(optionId);
  }

  unlockOrEquipOption(
    optionId: string,
    costTickets: number,
    profile: PlayerProfile,
    applyFn: () => void
  ): { ok: boolean; message: string } {
    if (this.isUnlocked(optionId, costTickets, profile)) {
      applyFn();
      this.save(profile);
      return { ok: true, message: 'Personalització aplicada.' };
    }

    if (profile.tickets < costTickets) {
      return {
        ok: false,
        message: `Et falten ${costTickets - profile.tickets} punts per desbloquejar aquesta opció.`,
      };
    }

    profile.tickets -= costTickets;
    profile.unlockedCosmetics.push(optionId);
    applyFn();
    this.save(profile);
    return { ok: true, message: `Desbloquejat i equipat (-${costTickets} punts)!` };
  }
}
