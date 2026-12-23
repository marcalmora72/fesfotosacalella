import type { PlayerProfile, VehicleFamily, VehicleSetup, VehicleWheels } from '../types';
import { MOBILITY_MODES, type MobilityConfig } from './MobilityModes';

/**
 * Personalització dels vehicles: només model, rodes i color (decisió de l'usuari).
 * El model marca la base, les rodes la matisen i el color és només visual. El que és de
 * pagament es compra al catàleg de l'Associació FFC; aquí es porta el que ja és teu.
 */

export type VehicleModelId = VehicleSetup['model'];

export interface VehicleModelInfo {
  id: VehicleModelId;
  /** Mode de desplaçament on va: el patinet i el monopatí comparteixen lloc, i les dues bicis també. */
  family: VehicleFamily;
  cost: number;
  tagline: string;
  points: string[];
  /** Diferències respecte al vehicle base del mode. */
  config: Partial<MobilityConfig>;
}

export const VEHICLE_MODELS: readonly VehicleModelInfo[] = [
  {
    id: 'monopati',
    family: 'patinet',
    cost: 50,
    tagline: 'El més lent, però molt àgil',
    points: ['Gira en molt poc espai', 'Salta voreres i esglaons (Espai)'],
    config: {
      icon: '🛹', label: 'Monopatí', desc: 'Àgil i salta · A/D per girar',
      speed: 11, sprintSpeed: 13, accel: 4.6, climbPenalty: 13, rollingResistance: 0.2,
      minTurnRadius: 0.6, corneringRadius: 2.6, corneringBrake: 12, fovBoost: 2, feetOffset: 0.11, canJump: true,
    },
  },
  {
    id: 'patinet_urba',
    family: 'patinet',
    cost: 0,
    tagline: 'Velocitat mitjana-alta i gir tancat',
    points: ['Ideal per als carrers estrets del nucli antic'],
    config: { label: 'Patinet urbà' },
  },
  {
    id: 'bici_passeig',
    family: 'bici',
    cost: 0,
    tagline: 'Ràpida i còmoda',
    points: ['Per moure’s per tot el poble'],
    config: { label: 'Bici de passeig', desc: 'Ràpida i còmoda · A/D per girar' },
  },
  {
    id: 'bici_carretera',
    family: 'bici',
    cost: 150,
    tagline: 'La més ràpida',
    points: ['Per a tirades llargues: Passeig de Mar, el Far o Les Torretes', 'Als revolts afluixa sola perquè no se’n vagi'],
    config: {
      icon: '🚴', label: 'Bici de carretera', desc: 'La més ràpida · A/D per girar',
      speed: 25, sprintSpeed: 29.5, accel: 5.6, brake: 14, climbPenalty: 4.5, coastDecel: 0.3,
      minTurnRadius: 1.8, maxLateralAccel: 13, corneringRadius: 13, corneringBrake: 10, fovBoost: 10,
    },
  },
];

export interface VehicleWheelsInfo {
  id: VehicleWheels;
  label: string;
  cost: number;
  tagline: string;
  /** Increments sobre 1: se sumen (no es multipliquen) amb els de Ciclista Urbà. */
  speed: number;
  grip: number;
  /** Quant es tanca el radi de gir (0,15 = 15 % més tancat). */
  turn: number;
}

export const VEHICLE_WHEELS: readonly VehicleWheelsInfo[] = [
  { id: 'estandard', label: 'Estàndard', cost: 0, tagline: 'Equilibrades per a tot arreu', speed: 0, grip: 0, turn: 0 },
  { id: 'urbanes', label: 'Urbanes', cost: 40, tagline: 'Més adherència i gir a les llambordes', speed: 0, grip: 0.15, turn: 0.15 },
  { id: 'lleugeres', label: 'Lleugeres', cost: 60, tagline: 'Més velocitat punta en asfalt i passeig', speed: 0.06, grip: 0, turn: 0 },
];

export const VEHICLE_COLORS = [
  { id: 'taronja', label: 'Taronja Calella', hex: '#d9652b' },
  { id: 'blau', label: 'Blau mar', hex: '#0e7490' },
  { id: 'negre', label: 'Negre', hex: '#23272e' },
  { id: 'blanc', label: 'Blanc', hex: '#f1ede2' },
  { id: 'vermell', label: 'Vermell', hex: '#c0302b' },
  { id: 'verd', label: 'Verd pi', hex: '#2f5d46' },
] as const;

export const DEFAULT_VEHICLES: PlayerProfile['vehicles'] = {
  patinet: { model: 'patinet_urba', wheels: 'estandard', color: 'taronja' },
  bici: { model: 'bici_passeig', wheels: 'estandard', color: 'blau' },
};

export const vehicleModel = (id: VehicleModelId): VehicleModelInfo => VEHICLE_MODELS.find((m) => m.id === id) ?? VEHICLE_MODELS[1];
export const vehicleWheels = (id: VehicleWheels): VehicleWheelsInfo => VEHICLE_WHEELS.find((w) => w.id === id) ?? VEHICLE_WHEELS[0];
export const vehicleColorHex = (id: string): string => VEHICLE_COLORS.find((c) => c.id === id)?.hex ?? VEHICLE_COLORS[0].hex;
export const vehicleModelLabel = (id: VehicleModelId): string => vehicleModel(id).config.label ?? id;

/** Identificador de la compra dins `unlockedCosmetics`. */
export const vehiclePartKey = (id: VehicleModelId | VehicleWheels): string => `vehicle_${id}`;

export function ownsVehiclePart(profile: Pick<PlayerProfile, 'unlockedCosmetics'>, part: { id: VehicleModelId | VehicleWheels; cost: number }): boolean {
  return part.cost === 0 || profile.unlockedCosmetics.includes(vehiclePartKey(part.id));
}

/** Vehicles desats: el que no es reconegui o no sigui comprat torna al de sèrie. */
export function readVehicles(raw: unknown, unlockedCosmetics: string[]): PlayerProfile['vehicles'] {
  const all = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, Partial<VehicleSetup> | undefined>;
  const read = (family: VehicleFamily): VehicleSetup => {
    const r = all[family] ?? {};
    const def = DEFAULT_VEHICLES[family];
    const model = VEHICLE_MODELS.find((m) => m.id === r.model && m.family === family && ownsVehiclePart({ unlockedCosmetics }, m));
    const wheels = VEHICLE_WHEELS.find((w) => w.id === r.wheels && ownsVehiclePart({ unlockedCosmetics }, w));
    const color = VEHICLE_COLORS.find((c) => c.id === r.color);
    return { model: model?.id ?? def.model, wheels: wheels?.id ?? def.wheels, color: color?.id ?? def.color };
  };
  return { patinet: read('patinet'), bici: read('bici') };
}

/** Conducció final: model base, més rodes i Ciclista Urbà sumats (així no es disparen junts). */
export function tuneVehicle(setup: VehicleSetup, skill: { accel: number; speed: number; grip: number }): MobilityConfig {
  const model = vehicleModel(setup.model);
  const wheels = vehicleWheels(setup.wheels);
  const base: MobilityConfig = { ...MOBILITY_MODES[model.family], ...model.config };
  const speed = 1 + skill.speed + wheels.speed;
  return {
    ...base,
    accel: base.accel * (1 + skill.accel),
    speed: base.speed * speed,
    sprintSpeed: base.sprintSpeed * speed,
    maxLateralAccel: base.maxLateralAccel * (1 + skill.grip + wheels.grip),
    minTurnRadius: base.minTurnRadius * (1 - wheels.turn),
    corneringRadius: base.corneringRadius * (1 - wheels.turn),
  };
}

/** Dibuix de línia de cada model, pintat del color triat (Mobilitat i catàleg). */
export function vehicleArt(id: VehicleModelId, colorHex: string, wheels: VehicleWheels = 'estandard'): string {
  const tyre = { estandard: 5, urbanes: 8, lleugeres: 2.5 }[wheels];
  const wheel = (x: number, y: number, r: number) =>
    `<circle cx="${x}" cy="${y}" r="${r}" stroke="#3a4250" stroke-width="${r < 12 ? tyre * 0.8 + 2 : tyre}"/><circle cx="${x}" cy="${y}" r="2.5" fill="#aeb4bd" stroke="none"/>`;
  const p = (d: string, w = 6, c = colorHex) => `<path d="${d}" stroke="${c}" stroke-width="${w}"/>`;
  const steel = '#aeb4bd';
  const body: Record<VehicleModelId, string> = {
    monopati: `${wheel(56, 86, 8)}${wheel(124, 86, 8)}${p('M56 78 V74 M124 78 V74', 5, steel)}${p('M28 62 Q36 71 48 71 H132 Q144 71 152 62', 9)}`,
    patinet_urba: `${wheel(46, 88, 11)}${wheel(136, 88, 11)}${p('M46 84 H112 L128 72')}${p('M136 86 L118 20', 5)}${p('M100 20 H132', 5, steel)}`,
    bici_passeig: `${wheel(42, 78, 25)}${wheel(138, 78, 25)}${p('M42 78 L70 42 L86 78 H42 M86 78 L124 44 M138 78 L120 28', 5)}${p('M60 40 H80 M104 26 Q112 22 120 28', 5, '#7a5238')}<path d="M126 28 h22 l-4 16 h-15 z" fill="#C9A472" stroke="#a07f50" stroke-width="2"/>`,
    bici_carretera: `${wheel(42, 78, 25)}${wheel(138, 78, 25)}${p('M42 78 L72 36 L86 78 H42 M72 36 H122 L86 78 M138 78 L121 30', 4)}${p('M60 30 H82', 4, '#1f2937')}${p('M121 30 h14 q12 4 4 14 h-7', 4, steel)}`,
  };
  return `<svg viewBox="0 0 180 112" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g fill="none" stroke-linecap="round" stroke-linejoin="round">${body[id]}</g></svg>`;
}

/** Dibuix d'una roda per al catàleg. */
export function wheelArt(id: VehicleWheels): string {
  const tyre = { estandard: 14, urbanes: 24, lleugeres: 7 }[id];
  const spokes = { estandard: 8, urbanes: 6, lleugeres: 12 }[id];
  const treads = id === 'urbanes' ? '<circle cx="90" cy="56" r="42" stroke="#7b8494" stroke-width="4" stroke-dasharray="6 7"/>' : '';
  return `<svg viewBox="0 0 180 112" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g fill="none">
    <circle cx="90" cy="56" r="40" stroke="#3a4250" stroke-width="${tyre}"/>${treads}
    ${Array.from({ length: spokes }, (_, i) => `<path d="M90 56 V${20 + tyre / 2}" stroke="#aeb4bd" stroke-width="2" transform="rotate(${(i * 360) / spokes} 90 56)"/>`).join('')}
    <circle cx="90" cy="56" r="6" fill="#aeb4bd"/></g></svg>`;
}
