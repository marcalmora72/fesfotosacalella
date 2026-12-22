/**
 * Text de «L'última foto», la història que es llegeix mentre es carrega el joc.
 *
 * Cada pantalla és un fragment sencer: mai no canvia sola a mitja lectura.
 * La Remei i en Quim són personatges de ficció. Qui juga no té gènere marcat, perquè el tria.
 */
export interface StoryLine {
  text: string;
  /** `say` = diàleg, `note` = la nota manuscrita de l'àvia. Sense, és narració. */
  kind?: 'say' | 'note';
}

export const STORY_TITLE = "L'última foto";

export const STORY_PAGES: readonly (readonly StoryLine[])[] = [
  [
    { text: "La capsa fa olor de vinagre i de sal. A dins hi ha la càmera de l'àvia Remei, un carret revelat i una nota amb la seva lletra torta:" },
    { text: "«Porta-ho a l'Associació Foto-Film Calella.»", kind: 'note' },
  ],
  [{ text: 'Tornes a Calella i la trobes grisa. La gent passa davant del Mercat sense aixecar els ulls.' }],
  [
    { text: "A l'Associació, en Quim estén el negatiu damunt la taula de llum i compta amb el dit. Vint-i-tres fotos. On hi hauria d'haver l'última, no hi ha res." },
  ],
  [
    { text: "—La Remei deia que un lloc s'esborra quan ningú no se'l mira.", kind: 'say' },
    { text: '—I la vint-i-quatre?', kind: 'say' },
  ],
  [
    { text: "En Quim no respon. Obre un calaix ple de fitxes. Cada una porta el nom d'un lloc; gairebé cap no té foto." },
    { text: "—Cada foto bona torna el color a un lloc i es queda aquí, a l'Arxiu. Te la pagarem en punts.", kind: 'say' },
  ],
  [
    { text: 'Proves la càmera de la Remei. El disparador no baixa.' },
    { text: '—De moment, fes servir el mòbil. Amb els punts tindràs càmeres per arribar on ella no va poder.', kind: 'say' },
    { text: "—I quan l'Arxiu sigui ple?", kind: 'say' },
    { text: '—Aleshores no en quedarà cap de gris.', kind: 'say' },
  ],
  [
    { text: "En Quim t'allarga un carret nou, de vint-i-quatre." },
    { text: '—Comença pel Mercat.', kind: 'say' },
  ],
];

/** Una d'aquestes frases acompanya les càrregues de qui ja coneix la història. */
export const STORY_REMINDERS: readonly string[] = [
  "Un lloc s'esborra quan ningú no se'l mira.",
  'Vint-i-tres fotos. En falta una.',
  "Cada foto bona torna el color a un lloc.",
];
