import './perf/motion';
import { offerLiteVersion } from './story/LiteOffer';
import { showSafeCover } from './story/SafeCover';

/**
 * Primer codi que s'executa: comprova la màquina abans de baixar el joc i Three.js. Qui no pot fer
 * servir el 3D, o tria la versió lite, no els descarrega.
 */
function hasWebGL2(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}

async function boot(): Promise<void> {
  if (!hasWebGL2()) return showSafeCover('unsupported');
  await offerLiteVersion();
  await import('./main');
}

boot().catch((err) => {
  console.error('No s\'ha pogut baixar el joc:', err);
  showSafeCover('failed', err instanceof Error ? err.message : String(err));
});
