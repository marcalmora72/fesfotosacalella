import type { IllustrationId } from './ShopData';

/**
 * Il·lustracions del catàleg imprès: dibuix a tinta sèpia amb aiguada suau, com un gravat de
 * catàleg antic. SVG en línia (sense fitxers externs) perquè carregui a l'instant.
 */

const INK = '#3b2a1a';
const WASH = '#c9a77a';
const WASH_LIGHT = '#e6d2ae';
const GLASS = '#6b7f8c';

const wrap = (body: string) =>
  `<svg viewBox="0 0 320 220" xmlns="http://www.w3.org/2000/svg" role="img" aria-hidden="true">
    <defs>
      <radialGradient id="ffc-wash" cx="50%" cy="78%" r="60%">
        <stop offset="0" stop-color="${WASH}" stop-opacity="0.45"/>
        <stop offset="1" stop-color="${WASH}" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="ffc-glass" cx="40%" cy="35%" r="70%">
        <stop offset="0" stop-color="#d9e4ea"/>
        <stop offset="0.45" stop-color="${GLASS}"/>
        <stop offset="1" stop-color="#22303a"/>
      </radialGradient>
    </defs>
    <ellipse cx="160" cy="186" rx="130" ry="22" fill="url(#ffc-wash)"/>
    <g fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${body}</g>
  </svg>`;

/** Anells concèntrics d'un objectiu vist de cara. */
function lensFront(cx: number, cy: number, r: number): string {
  return `
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="${WASH_LIGHT}"/>
    <circle cx="${cx}" cy="${cy}" r="${r * 0.82}" fill="#5b4632"/>
    <circle cx="${cx}" cy="${cy}" r="${r * 0.62}" fill="url(#ffc-glass)"/>
    <circle cx="${cx}" cy="${cy}" r="${r * 0.36}" stroke-width="1.2" opacity="0.6"/>
    <path d="M${cx - r * 0.35} ${cy - r * 0.3} q${r * 0.15} ${-r * 0.18} ${r * 0.35} ${-r * 0.16}" stroke="#f8fafc" stroke-width="2.4" opacity="0.8"/>
    ${Array.from({ length: 18 }, (_, i) => {
      const a = (i / 18) * Math.PI * 2;
      const x1 = cx + Math.cos(a) * r * 0.86;
      const y1 = cy + Math.sin(a) * r * 0.86;
      const x2 = cx + Math.cos(a) * r * 0.97;
      const y2 = cy + Math.sin(a) * r * 0.97;
      return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke-width="1"/>`;
    }).join('')}`;
}

/** Objectiu vist de perfil (barril amb anells estriats). */
function lensBarrel(x: number, y: number, len: number, r: number, rings: number[]): string {
  const ringLines = rings
    .map((t) => {
      const rx = x + len * t;
      return Array.from({ length: 7 }, (_, k) => `<line x1="${rx + k * 3}" y1="${y - r + 2}" x2="${rx + k * 3}" y2="${y + r - 2}" stroke-width="1"/>`).join('');
    })
    .join('');
  return `
    <rect x="${x}" y="${y - r}" width="${len}" height="${r * 2}" rx="6" fill="${WASH_LIGHT}"/>
    <rect x="${x + len * 0.06}" y="${y - r}" width="${len * 0.1}" height="${r * 2}" fill="#5b4632" stroke-width="1.4"/>
    ${ringLines}
    <ellipse cx="${x + len}" cy="${y}" rx="${r * 0.32}" ry="${r}" fill="url(#ffc-glass)"/>
    <ellipse cx="${x}" cy="${y}" rx="${r * 0.22}" ry="${r * 0.82}" fill="#5b4632"/>`;
}

const ILLUSTRATIONS: Record<IllustrationId, string> = {
  compacta: wrap(`
    <rect x="70" y="70" width="180" height="104" rx="18" fill="${WASH_LIGHT}"/>
    <path d="M70 98 h180" stroke-width="1.2" opacity="0.5"/>
    <rect x="86" y="56" width="44" height="16" rx="4" fill="${WASH}"/>
    <rect x="200" y="58" width="30" height="12" rx="5" fill="#5b4632"/>
    <rect x="214" y="82" width="22" height="14" rx="3" fill="url(#ffc-glass)"/>
    ${lensFront(150, 126, 42)}
    <path d="M78 150 q-6 -30 6 -56" stroke-width="1.2" opacity="0.6"/>
    <text x="236" y="166" font-family="Georgia, serif" font-size="9" fill="${INK}" stroke="none">BRIDGE</text>`),
  reflex: wrap(`
    <path d="M60 92 h56 l14 -26 h66 l14 26 h50 a12 12 0 0 1 12 12 v68 a12 12 0 0 1 -12 12 h-188 a12 12 0 0 1 -12 -12 v-68 a12 12 0 0 1 12 -12 z" fill="${WASH_LIGHT}"/>
    <path d="M60 92 a12 12 0 0 0 -12 12 v68 a12 12 0 0 0 12 12 h22 v-92 z" fill="#5b4632"/>
    <rect x="138" y="72" width="50" height="14" rx="3" fill="${WASH}"/>
    <circle cx="230" cy="82" r="10" fill="${WASH}"/>
    <circle cx="96" cy="84" r="7" fill="${WASH}"/>
    <path d="M232 78 v8 M226 82 h8" stroke-width="1"/>
    ${lensFront(165, 140, 46)}
    <rect x="240" y="104" width="16" height="10" rx="2" fill="#b91c1c" stroke-width="1"/>
    <text x="68" y="178" font-family="Georgia, serif" font-size="9" fill="#fdf6e3" stroke="none">FFC</text>`),
  lens85: wrap(`
    ${lensBarrel(66, 120, 150, 46, [0.32, 0.62])}
    <path d="M66 74 v-14 M96 74 v-10" stroke-width="1.2" opacity="0.6"/>
    <text x="150" y="104" font-family="Georgia, serif" font-size="12" fill="${INK}" stroke="none">85 mm</text>`),
  tele200: wrap(`
    ${lensBarrel(34, 122, 222, 38, [0.18, 0.5, 0.74])}
    <rect x="240" y="78" width="44" height="88" rx="8" fill="${WASH}" opacity="0.8"/>
    <ellipse cx="284" cy="122" rx="12" ry="44" fill="url(#ffc-glass)"/>
    <path d="M120 160 v20 h30 v-20" fill="#5b4632"/>
    <text x="96" y="104" font-family="Georgia, serif" font-size="12" fill="${INK}" stroke="none">200 mm</text>`),
  filtre: wrap(`
    <circle cx="124" cy="118" r="62" fill="${WASH_LIGHT}"/>
    <circle cx="124" cy="118" r="52" fill="url(#ffc-glass)" opacity="0.85"/>
    <path d="M92 96 q20 -22 52 -16" stroke="#f8fafc" stroke-width="3" opacity="0.8"/>
    <circle cx="214" cy="132" r="46" fill="${WASH_LIGHT}"/>
    <circle cx="214" cy="132" r="38" fill="#7d8b93" opacity="0.75"/>
    <path d="M190 116 l48 32" stroke-width="1.2" opacity="0.6"/>
    <text x="96" y="200" font-family="Georgia, serif" font-size="11" fill="${INK}" stroke="none">UV · CPL · ND</text>`),
  accessori: wrap(`
    <path d="M160 52 l-52 132 M160 52 l52 132 M160 52 v136" stroke-width="3"/>
    <rect x="138" y="40" width="44" height="16" rx="4" fill="${WASH}"/>
    <path d="M124 140 l72 0" stroke-width="1.4"/>
    <path d="M232 96 q22 -20 44 0 v34 h-44 z" fill="${WASH_LIGHT}"/>
    <rect x="250" y="70" width="20" height="26" rx="3" fill="#5b4632"/>
    <text x="236" y="150" font-family="Georgia, serif" font-size="10" fill="${INK}" stroke="none">flaix</text>`),
};

export function illustrationSvg(id: IllustrationId): string {
  return ILLUSTRATIONS[id];
}
