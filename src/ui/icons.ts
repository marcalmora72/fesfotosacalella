/** Icones de línia compartides pel menú principal i la barra de navegació (mateix traç que el HUD). */
const svg = (d: string): string =>
  `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

export const UI_ICONS = {
  menu: svg('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  map: svg('<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>'),
  photo: svg('<path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.6"/>'),
  character: svg('<circle cx="12" cy="8" r="4"/><path d="M4 20c1-4.5 4-6 8-6s7 1.5 8 6"/>'),
  notebook: svg('<path d="M6 3h13v18H6z"/><path d="M3.5 7H8M3.5 12H8M3.5 17H8M11 8h5M11 12h5"/>'),
  guide: svg('<path d="M12 6c-2-1.7-5-2-9-2v14c4 0 7 .3 9 2 2-1.7 5-2 9-2V4c-4 0-7 .3-9 2z"/><path d="M12 6v14"/>'),
  hq: svg('<path d="M3 9l9-5 9 5z"/><path d="M5 9v9M10 9v9M14 9v9M19 9v9M3 20h18"/>'),
  catalog: svg('<path d="M5 8h14l1 12H4z"/><path d="M8.5 8V7a3.5 3.5 0 0 1 7 0v1"/>'),
  phone: svg('<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/>'),
  carrilet: svg('<rect x="4" y="5" width="16" height="12" rx="2"/><path d="M4 11h16M12 5v6"/><circle cx="8" cy="18.5" r="1.6"/><circle cx="16" cy="18.5" r="1.6"/>'),
  group: svg('<circle cx="9" cy="8" r="3.3"/><path d="M2.5 19c.7-3.8 3-5 6.5-5s5.8 1.2 6.5 5"/><path d="M15.5 5.2a3.3 3.3 0 0 1 0 5.8M18 14.5c2 .7 3 2.1 3.5 4.5"/>'),
  mobility: svg('<circle cx="6" cy="16" r="3.5"/><circle cx="18" cy="16" r="3.5"/><path d="M6 16l4-7h5l3 7M10 9l-1.5-3H6M15 9l-1-3h2"/>'),
  settings: svg('<path d="M4 7h8M18 7h2M4 17h2M12 17h8"/><circle cx="15" cy="7" r="2.8"/><circle cx="9" cy="17" r="2.8"/>'),
  sound: svg('<path d="M4 10v4h3.5L12 18V6L7.5 10z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>'),
  tutorial: svg('<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11.5V16c3.5 3 8.5 3 12 0v-4.5M22 9v6"/>'),
  streets: svg('<path d="M12 3v18M5 6h11l3 2.5L16 11H5z"/>'),
  view: svg('<path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  restart: svg('<path d="M4 12a8 8 0 1 0 2.5-5.8"/><path d="M4 4v5h5"/>'),
  exit: svg('<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>'),
  run: svg('<circle cx="15" cy="4" r="1.9"/><path d="M13.5 8.5l-3 5 3.5 2.5-1 5.5M10.5 13.5l-2 3.5H4M13.5 8.5l-4-.5-2.5 3M13.5 8.5l2.5 3 3.5-.5"/>'),
  crouch: svg('<path d="M12 3v12M7 10l5 5 5-5M5 20h14"/>'),
  jump: svg('<path d="M12 16V4M7 9l5-5 5 5M5 20h14"/>'),
  boost: svg('<path d="M13 2.5L5 13.5h6l-1 8 8-11h-6z"/>'),
  selfie: svg('<rect x="6" y="2.5" width="12" height="19" rx="2.2"/><circle cx="12" cy="10" r="2.4"/><path d="M8.5 17c.6-2.2 1.9-3 3.5-3s2.9.8 3.5 3"/>'),
  points: svg('<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z"/>'),
  photos: svg('<rect x="3" y="7" width="14" height="13" rx="2"/><path d="M7 7V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2M3.5 17l4-4.5 3.5 4 2-2 3.5 3.5"/>'),
  distance: svg('<circle cx="6" cy="18.5" r="2.3"/><path d="M8.3 18.5H16a3.2 3.2 0 0 0 0-6.4H9.5"/><path d="M17.5 9.5s-3.7-3-3.7-5a3.7 3.7 0 0 1 7.4 0c0 2-3.7 5-3.7 5z"/>'),
  medal: svg('<circle cx="12" cy="15" r="5.8"/><path d="M8.6 10.2L5 3h5l2 4.5L14 3h5l-3.6 7.2"/><path d="M12 12.6v4.8"/>'),
  lock: svg('<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>'),
  check: svg('<path d="M4.5 12.5l5 5L19.5 7"/>'),
  prev: svg('<path d="M15 5l-7 7 7 7"/>'),
  next: svg('<path d="M9 5l7 7-7 7"/>'),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  lab: svg('<path d="M9.5 3h5M10.5 3v6.5L5 19a1.4 1.4 0 0 0 1.2 2h11.6a1.4 1.4 0 0 0 1.2-2l-5.5-9.5V3"/><path d="M7.5 15h9"/>'),
  archive: svg('<rect x="3.5" y="4" width="17" height="5" rx="1"/><path d="M5 9v11h14V9M10 13h4"/>'),
  trophy: svg('<path d="M8 4h8v6a4 4 0 0 1-8 0z"/><path d="M8 6H4.5c0 3 1.2 4.6 3.7 4.8M16 6h3.5c0 3-1.2 4.6-3.7 4.8M12 14v4M8 20.5h8M10 18h4"/>'),
  card: svg('<rect x="3" y="5.5" width="18" height="13" rx="2"/><circle cx="8.5" cy="11" r="1.9"/><path d="M5.8 15.8c.5-1.4 1.4-2 2.7-2s2.2.6 2.7 2M14 10h4M14 13.5h4"/>'),
  calendar: svg('<rect x="4" y="5.5" width="16" height="15" rx="2"/><path d="M4 10h16M8.5 3v4M15.5 3v4"/>'),
  sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6"/>'),
  rain: svg('<path d="M7 14.5a4 4 0 0 1 .3-8 5 5 0 0 1 9.5 1A3.6 3.6 0 0 1 17 14.5"/><path d="M8.5 17.5l-1 3M12.5 17.5l-1 3M16.5 17.5l-1 3"/>'),
  waves: svg('<path d="M3 8c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 13c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 18c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/>'),
  leaf: svg('<path d="M5 19C4 10 9 4.5 20 4c.5 10-5 15.5-13 13.5"/><path d="M5 19c2-5 5-8 9-10"/>'),
  moon: svg('<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>'),
  music: svg('<circle cx="7" cy="17.5" r="2.8"/><circle cx="17" cy="15.5" r="2.8"/><path d="M9.8 17.5V6l10-2v11.5"/>'),
} as const;

export type UiIconId = keyof typeof UI_ICONS;

export const uiIcon = (id: string): string => (UI_ICONS as Record<string, string>)[id] ?? '';
