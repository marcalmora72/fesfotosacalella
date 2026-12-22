import type { ComplementGroup } from './ShopData';

/**
 * Dibuixos propis de cada objectiu, filtre i accessori del catàleg (els de les càmeres són a
 * ShopIllustrations). Mateix traç a tinta i mateixos colors, perquè el catàleg es vegi d'una peça.
 */
const INK = '#3b2a1a';
const BODY = '#4a3a2c';
const BODY_LIGHT = '#6d5844';
const CREAM = '#e6d2ae';
const BRASS = '#c9a77a';

let uid = 0;

const wrap = (body: (glass: string) => string): string => {
  const id = `ffc-art-${uid++}`;
  return `<svg viewBox="0 0 320 220" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs><radialGradient id="${id}" cx="38%" cy="32%" r="75%">
      <stop offset="0" stop-color="#dbe7ec"/><stop offset="0.4" stop-color="#6b7f8c"/><stop offset="1" stop-color="#1f2c35"/>
    </radialGradient></defs>
    <ellipse cx="160" cy="188" rx="118" ry="13" fill="${BRASS}" opacity="0.35"/>
    <g fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${body(`url(#${id})`)}</g>
  </svg>`;
};

/** Objectiu de perfil: els angulars són curts i amb el vidre bombat; els teles, llargs. */
export function lensArt(mm: number): string {
  const t = Math.min(1, Math.log(mm / 12) / Math.log(200 / 12));
  const len = 74 + t * 146;
  const back = 40;
  const front = mm <= 24 ? 62 - (mm - 12) * 0.9 : mm <= 60 ? 44 : mm < 150 ? 54 : 50;
  const x0 = 160 - len / 2;
  const x1 = x0 + len;
  const y = 116;
  const mid = x0 + len * 0.62;
  const bulge = mm <= 24 ? 24 - (mm - 12) * 0.9 : 9;
  const ribs = (x: number, r: number, n: number) =>
    Array.from({ length: n }, (_, i) => `<path d="M${x + i * 4} ${y - r + 3} v${r * 2 - 6}" stroke="${CREAM}" stroke-width="1" opacity="0.55"/>`).join('');
  return wrap(
    (glass) => `
      <rect x="${x0 - 9}" y="${y - back + 8}" width="11" height="${(back - 8) * 2}" rx="2" fill="${BRASS}"/>
      <path d="M${x1 - 2} ${y - front + 5} q${bulge} ${front - 5} 0 ${(front - 5) * 2} z" fill="${glass}"/>
      <path d="M${x0} ${y - back} H${mid} L${mid + len * 0.12} ${y - front} H${x1} V${y + front} H${mid + len * 0.12} L${mid} ${y + back} H${x0} z" fill="${BODY}"/>
      <path d="M${x0 + 4} ${y - back + 6} H${mid}" stroke="${CREAM}" stroke-width="1.2" opacity="0.5"/>
      <rect x="${x0 + len * 0.16}" y="${y - back - 3}" width="${len * 0.22}" height="${back * 2 + 6}" rx="3" fill="${BODY_LIGHT}"/>
      ${ribs(x0 + len * 0.16 + 5, back + 3, Math.max(3, Math.floor((len * 0.22 - 8) / 4)))}
      <path d="M${mid + len * 0.2} ${y - front} V${y + front}" stroke="${BRASS}" stroke-width="3.5"/>
      ${mm >= 150 ? `<path d="M${x0 + len * 0.44} ${y + back} v22 h34 v-22" fill="${BODY_LIGHT}"/>` : ''}
      <text x="160" y="42" text-anchor="middle" font-family="Georgia, serif" font-size="22" font-weight="700" fill="${INK}" stroke="none">${mm} mm</text>`
  );
}

/** Filtre rodó amb el vidre del color que li toca. */
function filterArt(tint: string, extra: string): string {
  return wrap(
    () => `
      <circle cx="160" cy="108" r="76" fill="${BODY}"/>
      ${Array.from({ length: 36 }, (_, i) => `<path d="M160 33 v6" stroke="${CREAM}" stroke-width="1.2" opacity="0.6" transform="rotate(${i * 10} 160 108)"/>`).join('')}
      <circle cx="160" cy="108" r="63" fill="${tint}"/>
      ${extra}
      <path d="M118 84 q18 -28 50 -26" stroke="#fff" stroke-width="4" opacity="0.75"/>`
  );
}

const COMPLEMENT_ART: Record<string, () => string> = {
  uv_protector: () => filterArt('#d9d3ea', ''),
  polaritzador_cpl: () => filterArt('#5f7f97', '<path d="M118 146 L202 70 M130 158 L212 84 M110 130 L188 58" stroke="#dbe7ec" stroke-width="1.4" opacity="0.5"/>'),
  nd_densitat_neutra: () => filterArt('#3a3d42', ''),
  difusor_cinematografic: () =>
    filterArt('#efe2c6', '<circle cx="160" cy="108" r="40" stroke="#fff" stroke-width="10" opacity="0.5"/><circle cx="160" cy="108" r="17" fill="#fff" stroke="none" opacity="0.8"/>'),
  para_sol: () =>
    wrap(
      () => `<path d="M96 66 Q160 30 224 66 L206 92 Q214 116 206 140 L224 168 Q160 200 96 168 L114 140 Q106 116 114 92 z" fill="${BODY}"/>
      <ellipse cx="160" cy="117" rx="40" ry="43" fill="#241a12"/><ellipse cx="160" cy="117" rx="31" ry="34" stroke="${BRASS}" stroke-width="3"/>`
    ),
  flash_extern: () =>
    wrap(
      (glass) => `<rect x="112" y="34" width="96" height="58" rx="8" fill="${BODY}"/><rect x="122" y="44" width="76" height="36" rx="4" fill="#fff6d8"/>
      <path d="M134 44 v36 M147 44 v36 M160 44 v36 M173 44 v36 M186 44 v36" stroke-width="1" opacity="0.4"/>
      <rect x="126" y="92" width="68" height="76" rx="6" fill="${BODY_LIGHT}"/><rect x="138" y="104" width="44" height="26" rx="3" fill="${glass}"/>
      <circle cx="160" cy="148" r="7" fill="${BRASS}"/><rect x="142" y="168" width="36" height="12" rx="2" fill="${BRASS}"/>`
    ),
  tripode_plegat: () =>
    wrap(
      () => `<path d="M160 74 L104 186 M160 74 L216 186" stroke="${BODY}" stroke-width="10"/><path d="M160 74 V190" stroke="${BODY_LIGHT}" stroke-width="10"/>
      <path d="M133 128 L160 140 L187 128" stroke-width="3"/><rect x="142" y="50" width="36" height="26" rx="5" fill="${BODY}"/><rect x="128" y="38" width="64" height="13" rx="4" fill="${BRASS}"/>
      <path d="M178 62 L214 74" stroke-width="5"/>`
    ),
};

export function complementArt(group: ComplementGroup, id: string): string {
  return COMPLEMENT_ART[id]?.() ?? (group === 'opticalFilter' ? filterArt('#cfd8dc', '') : COMPLEMENT_ART.tripode_plegat());
}
