import {
  CAMERA_ACCESSORIES,
  CAMERA_FINISHES,
  CAMERA_SUPPORTS,
  GLASSES_STYLES,
  HAT_STYLES,
  LENS_HOODS,
  LENS_RINGS,
  OPTICAL_FILTERS,
  TOP_STYLES,
  type CosmeticOption,
} from '../CustomizationManager';
import type { PlayerProfile } from '../types';
import type { GameHud } from '../ui/hud/GameHud';
import type { RevealAnchor } from './RevealGlow';

export interface NewGear {
  name: string;
  anchor: RevealAnchor;
  /** Cert si el jugador ja el porta posat: només llavors s'ensenya al personatge. */
  equipped: boolean;
  /** Què falta per fer-lo servir, si no es pot posar ara. */
  note?: string;
}

export interface GearRevealDeps {
  hud: GameHud;
  chord: () => void;
  showOnAvatar: (anchor: RevealAnchor) => void;
  /** Els punts encara pugen: l'acord i l'estrena van després. */
  isCounting: () => boolean;
  /** Cert quan es veu el carrer (o la sala) sense res al davant: menú, visor, fos… */
  isStageFree: () => boolean;
}

/**
 * Estrena d'equip. L'acord sona quan acaben de pujar els punts; l'avís, la llum al personatge i el pols de la pastilla
 * esperen, a més, que es tanqui el menú, perquè es vegin.
 */
export class GearReveal {
  private queue: NewGear[] = [];
  private chordPending = false;
  /** Càmera i objectiu que hi havia a la pastilla l'última vegada que es veia. */
  private seenCamera: string | null = null;

  constructor(private readonly deps: GearRevealDeps) {}

  add(gear: NewGear): void {
    this.queue.push(gear);
    this.chordPending = true;
  }

  /** Cridat cada fotograma. */
  update(): void {
    if (this.deps.isCounting()) return;
    if (this.chordPending) this.deps.chord();
    this.chordPending = false;
    if (!this.deps.isStageFree()) return;
    const { hud } = this.deps;
    const camera = hud.getSummary().camera;
    const before = this.seenCamera;
    this.seenCamera = camera;
    const list = this.queue;
    this.queue = [];
    const shown = list.filter((g) => g.equipped);
    if ((before && camera !== before) || shown.some((g) => g.anchor === 'camera')) hud.pulseCamera(before);
    if (!list.length) return;
    const names = list.map((g) => g.name);
    const text = names.length > 1 ? `${names.slice(0, -1).join(', ')} i ${names[names.length - 1]}` : names[0];
    const note = list.length === 1 && list[0].note ? ` · ${list[0].note}` : '';
    hud.toast(`✨ Nou equip: ${text}${note}`, { strong: true });
    if (shown.length) this.deps.showOnAvatar((shown.find((g) => g.anchor === 'camera') ?? shown[shown.length - 1]).anchor);
  }
}

/** On es veu cada peça de roba o complement, i on es desa al perfil. */
const PIECES: { list: CosmeticOption[]; target: 'character' | 'gear'; field: string; anchor: RevealAnchor }[] = [
  { list: HAT_STYLES, target: 'character', field: 'hat', anchor: 'head' },
  { list: GLASSES_STYLES, target: 'character', field: 'glasses', anchor: 'head' },
  { list: TOP_STYLES, target: 'character', field: 'topStyle', anchor: 'camera' },
  { list: CAMERA_FINISHES, target: 'gear', field: 'cameraFinish', anchor: 'camera' },
  { list: LENS_RINGS, target: 'gear', field: 'lensRing', anchor: 'camera' },
  { list: CAMERA_ACCESSORIES, target: 'gear', field: 'accessory', anchor: 'camera' },
  { list: LENS_HOODS, target: 'gear', field: 'hood', anchor: 'camera' },
  { list: CAMERA_SUPPORTS, target: 'gear', field: 'support', anchor: 'back' },
  { list: OPTICAL_FILTERS, target: 'gear', field: 'opticalFilter', anchor: 'camera' },
];

/** Peces que van sobre l'objectiu: el mòbil no en té, i no s'hi veuen. */
const NEEDS_LENS = new Set(['lensRing', 'accessory', 'hood', 'opticalFilter']);

/**
 * Peça desbloquejada de pagament, o null si és gratuïta (ja la tenia tothom) o no existeix.
 * Amb `equip`, la posa al perfil; qui crida l'ha d'aplicar al personatge.
 */
export function newPiece(id: string, profile: PlayerProfile, hasLens: boolean, equip: boolean): NewGear | null {
  const piece = PIECES.find((p) => p.list.some((o) => o.id === id && o.costTickets > 0));
  if (!piece) return null;
  const option = piece.list.find((o) => o.id === id) as CosmeticOption;
  if (equip) (profile[piece.target] as unknown as Record<string, string>)[piece.field] = id;
  const isTripod = id === 'tripode_plegat';
  const hidden = isTripod
    ? !['trekking', 'sac'].includes(profile.character.bag)
    : !hasLens && NEEDS_LENS.has(piece.field);
  return {
    name: option.label,
    anchor: piece.anchor,
    equipped: equip && !hidden,
    note: !equip ? 'és a l’avatar (K)' : !hidden ? undefined : isTripod ? 'es veu amb la motxilla posada' : 'es veurà quan portis una càmera',
  };
}
