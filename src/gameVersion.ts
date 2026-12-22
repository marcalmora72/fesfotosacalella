import { STORY_TITLE } from './story/introText';

/**
 * Versió visible de Foto-Film Calella 3D. L'edició actual porta el nom de la seva història.
 * Regla de projecte (no es mostra al joc): cada bloc de 20 canvis publicats incrementa la versió.
 * 8.0.0: 22-12-2026. 9.0.0: 22-12-2026, amb 22 propostes fusionades des de l'anterior (de la 66 a la 87).
 */
export const GAME_VERSION = '9.0.0';
export const VERSION_CHANGE_BATCH = 20;
export const GAME_VERSION_TEXT = `Versió ${GAME_VERSION}`;
/** «L'última foto · Versió X», per a qualsevol pantalla que hagi d'ensenyar la versió. */
export const GAME_EDITION_TEXT = `${STORY_TITLE} · ${GAME_VERSION_TEXT}`;
