/** Habilitats a la pantalla: es milloren a l'Associació FFC i es consulten al full de l'avatar. */
import './skills.css';
import type { PlayerProfile } from '../types';
import { controlRow } from '../ui/rows';
import { SKILLS, SKILL_MAX_LEVEL, nextSkillPrice, skillLevel, type SkillInfo } from './SkillLogic';

const ICON: Record<SkillInfo['id'], string> = { ull_fotograf: 'view', pols_ferm: 'photo', hora_daurada: 'sun', arxiver: 'archive', ciclista: 'mobility' };

const pips = (level: number) =>
  `<span class="skill-pips" role="img" aria-label="Nivell ${level} de ${SKILL_MAX_LEVEL}">${Array.from({ length: SKILL_MAX_LEVEL }, (_, i) => `<i class="${i < level ? 'is-on' : ''}"></i>`).join('')}</span>`;

/** Sempre «abans → després», tret que ja sigui al màxim. */
export function skillEffectText(s: SkillInfo, level: number): string {
  return level >= SKILL_MAX_LEVEL ? `${s.effect(level)} (màxim)` : `${s.effect(level)} → ${s.effect(level + 1)}`;
}

export function skillShopHtml(profile: PlayerProfile, canBuy: boolean): string {
  const rows = SKILLS.map((s) => {
    const level = skillLevel(profile, s.id);
    const price = nextSkillPrice(profile, s.id);
    const button =
      price === null
        ? ''
        : `<button type="button" data-skill-up="${s.id}" ${canBuy && profile.tickets >= price ? '' : 'disabled'}>Millorar · ${price} punts</button>`;
    return controlRow(
      { icon: ICON[s.id], tone: price === null ? 'done' : 'todo', title: s.name, sub: `${s.description}<span class="skill-effect">${skillEffectText(s, level)}${pips(level)}</span>` },
      button
    );
  }).join('');
  return `${canBuy ? '' : '<p class="mission-note">Es milloren a l’Associació FFC: quan hi siguis, podràs prémer els botons.</p>'}${rows}`;
}

/** Ciclista Urbà a Mobilitat: nivell i efecte (es compra a l'Associació FFC). */
export function ridingSkillHtml(profile: PlayerProfile): string {
  const info = SKILLS.find((s) => s.id === 'ciclista');
  if (!info) return '';
  const level = skillLevel(profile, info.id);
  const price = nextSkillPrice(profile, info.id);
  const how = price === null ? '' : ` · ${price} punts a l’Associació FFC`;
  return `<strong>${info.name} ${pips(level)}</strong><span>${skillEffectText(info, level)}${how}</span>`;
}
