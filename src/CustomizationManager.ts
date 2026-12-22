import type {
  AvatarPose,
  CameraAccessory,
  CameraFinish,
  CharacterCustomization,
  GearCustomization,
  GlassesStyle,
  HairStyle,
  HatStyle,
  TopStyle,
  LensRingColor,
  OpticalFilterType,
  PlayerProfile,
} from './types';

// Valors per defecte segons la guia d'estil oficial (full_personatge_protagonista):
// jaqueta blau marí #1e3a5f, pantalons pissarra #1e293b i motxilla fotogràfica.
export const DEFAULT_CHARACTER_CUSTOMIZATION: CharacterCustomization = {
  photographerName: 'Fotògraf/a',
  gender: 'neutre',
  skinTone: '#f1c27d',
  hairStyle: 'curt',
  hairColor: '#5a3a22',
  topStyle: 'jaqueta',
  jacketColor: '#1e3a5f',
  shirtColor: '#e7e5e4',
  pantsColor: '#1e293b',
  hat: 'gorra', // fase 3: gorra de la referència d'estil (només perfils nous; es pot canviar al Full del personatge)
  glasses: 'cap',
  hasBackpack: true,
  backpackColor: '#6b5a3e',
  strapColor: '#7c2d12',
  pose: 'neutre',
};

export const DEFAULT_GEAR_CUSTOMIZATION: GearCustomization = {
  cameraFinish: 'negre_classic',
  gripColor: '#1c1917',
  accessory: 'cap',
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
  { id: '#f1c27d', label: 'Mediterrani' },
  { id: '#d89b65', label: 'Torrat' },
  { id: '#9c6644', label: 'Fosc' },
  { id: '#5c3a21', label: 'Profund' },
];

export const HAIR_STYLES: CosmeticOption<HairStyle>[] = [
  { id: 'curt', label: 'Curt clàssic', costTickets: 0 },
  { id: 'llarg', label: 'Llarg', costTickets: 0 },
  { id: 'recollit', label: 'Recollit', costTickets: 0 },
  { id: 'rapat', label: 'Rapat', costTickets: 0 },
];

export const HAT_STYLES: CosmeticOption<HatStyle>[] = [
  { id: 'cap', label: 'Sense barret', costTickets: 0 },
  { id: 'gorra', label: 'Gorra urbana', costTickets: 0 },
  { id: 'barret_sol', label: 'Barret de sol (Platja)', costTickets: 15 },
  { id: 'boina', label: 'Boina de fotògraf', costTickets: 25 },
  { id: 'caputxa', label: 'Caputxa posada', costTickets: 0 },
];

export const TOP_STYLES: CosmeticOption<TopStyle>[] = [
  { id: 'jaqueta', label: 'Jaqueta', costTickets: 0 },
  { id: 'armilla', label: 'Armilla de fotògraf', costTickets: 0, description: 'Butxaques per a targetes i filtres.' },
  { id: 'dessuadora', label: 'Dessuadora', costTickets: 10, description: 'Per a les matinades de llevant.' },
];

/** Paletes càlides (estil low-poly de la portada) per als selectors de color. */
export const CLOTHING_PALETTE: string[] = [
  '#8a7a55', '#6b5a3e', '#a16207', '#7c2d12', '#b45309', '#9a3412',
  '#3f6212', '#365314', '#1e3a5f', '#1e293b', '#0e7490', '#3b4a5a', '#44403c',
  '#1c1917', '#e7e5e4', '#fde68a', '#be123c',
];

export const HAIR_PALETTE: string[] = [
  '#1c1917', '#3b2416', '#5a3a22', '#8b5a2b', '#c08a4a', '#e5c07b', '#a8a29e', '#9f1239',
];

export const GLASSES_STYLES: CosmeticOption<GlassesStyle>[] = [
  { id: 'cap', label: 'Sense ulleres', costTickets: 0 },
  { id: 'ulleres_vista', label: 'Ulleres de vista', costTickets: 0 },
  { id: 'ulleres_sol', label: 'Ulleres de sol', costTickets: 10 },
];

export const AVATAR_POSES: CosmeticOption<AvatarPose>[] = [
  { id: 'neutre', label: 'Neutre', costTickets: 0 },
  { id: 'somriure', label: 'Somriure', costTickets: 0 },
  { id: 'pensatiu', label: 'Enquadrant', costTickets: 0 },
  { id: 'salutacio', label: 'Salutació', costTickets: 0 },
];

export const CAMERA_FINISHES: CosmeticOption<CameraFinish>[] = [
  { id: 'negre_classic', label: 'Negre Clàssic', costTickets: 0 },
  { id: 'plata_retro', label: 'Plata Retro', costTickets: 20 },
  { id: 'titani_pro', label: 'Titani Pro', costTickets: 45 },
  { id: 'edicio_festimatge', label: 'Edició Festimatge (Or)', costTickets: 80 },
];

export const CAMERA_ACCESSORIES: CosmeticOption<CameraAccessory>[] = [
  { id: 'cap', label: 'Sense accessori', costTickets: 0 },
  { id: 'para_sol', label: 'Para-sol de pètals', costTickets: 15, description: 'Redueix reflexos laterals al sol.' },
  { id: 'flash_extern', label: 'Flaix extern', costTickets: 30, description: 'Il·lumina primers plans de nit.' },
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

const STORAGE_KEY = 'fotofilm_calella_customization_v1';

export class CustomizationManager {
  loadSaved(profile: PlayerProfile): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        character?: Partial<CharacterCustomization>;
        gear?: Partial<GearCustomization>;
        unlockedCosmetics?: string[];
      };
      if (parsed.character) {
        profile.character = { ...profile.character, ...parsed.character };
      }
      if (parsed.gear) {
        profile.gear = { ...profile.gear, ...parsed.gear };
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
        message: `Et falten ${costTickets - profile.tickets} tiquets per desbloquejar aquesta opció.`,
      };
    }

    profile.tickets -= costTickets;
    profile.unlockedCosmetics.push(optionId);
    applyFn();
    this.save(profile);
    return { ok: true, message: `Desbloquejat i equipat (-${costTickets} 🎟️)!` };
  }
}
