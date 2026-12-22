/**
 * Text de «L'última foto», la història que es llegeix mentre es carrega el joc.
 *
 * Cada pantalla és un fragment sencer: mai no canvia sola a mitja lectura.
 * Text de l'usuari (22-12-2026). L'àvia i el soci no tenen nom i són de ficció. Qui juga no té gènere marcat, perquè el tria.
 */
export interface StoryLine {
  text: string;
  /** `say` = diàleg, `note` = la nota manuscrita de l'àvia. Sense, és narració. */
  kind?: 'say' | 'note';
}

export const STORY_TITLE = "L'última foto";

export const STORY_PAGES: readonly (readonly StoryLine[])[] = [
  [
    { text: 'Has vingut a Calella, on vivia la teva àvia, i trobes la ciutat grisa i trista. La gent passa per davant de llocs fantàstics sense aixecar els ulls. Ho trobes estrany.' },
  ],
  [
    { text: 'A casa seva hi ha una capsa que fa olor de vinagre i de sal. A dins, una càmera de fotografiar, unes fotos malmeses, uns negatius i una nota amb la seva lletra que diu:' },
    { text: "«Porta-ho a l'Associació de Foto-Film Calella.»", kind: 'note' },
  ],
  [
    { text: "Vas a la fàbrica on hi ha l'Associació. Un dels socis estén els negatius damunt d'una taula de llum i compta amb el dit. Hi ha vint-i-tres fotos que podem revelar. On hi hauria d'haver l'última, no hi ha res." },
  ],
  [
    { text: "—La meva àvia sempre deia que un lloc s'esborra quan ningú no se'l mira. Segur que no hi ha res a la foto vint-i-quatre?", kind: 'say' },
  ],
  [
    { text: "El soci no respon. Obre un calaix ple de fitxes. Cada una porta el nom d'un lloc; gairebé cap no porta foto." },
    { text: "—Mira, amb les poques fotos de la teva àvia ampliarem aquestes fitxes, però no en farem prou per a l'Arxiu. Si me'n portes més, t'abonarem el lliurament amb punts, que podràs bescanviar per material fotogràfic.", kind: 'say' },
  ],
  [
    { text: '—Però la càmera no funciona. El disparador no baixa —dius tu.', kind: 'say' },
    { text: '—De moment, fes servir el teu mòbil. Només et caldrà portar-les aquí.', kind: 'say' },
    { text: '—I a què faig fotos?', kind: 'say' },
    { text: '—Al que creguis interessant. La vila és com tu la veus.', kind: 'say' },
  ],
  [
    { text: 'El soci et dona unes propostes.' },
    { text: "—Però, com a exercici, comença pel Mercat. Ens falten fotos de l'edifici. Ja me les portaràs.", kind: 'say' },
  ],
];

/** Una d'aquestes frases acompanya les càrregues de qui ja coneix la història. */
export const STORY_REMINDERS: readonly string[] = [
  "Un lloc s'esborra quan ningú no se'l mira.",
  'Vint-i-tres fotos. En falta una.',
  'La vila és com tu la veus.',
];
