/**
 * LiteOffer — Recomana la versió lite a qui entra amb el mòbil, abans de descarregar la ciutat.
 *
 * És una recomanació, no un bloqueig: es pot triar la versió 3D i no es torna a preguntar.
 * L'enllaç també és a Configuració.
 */
export const LITE_URL = 'https://marcalmora72.github.io/fotochallengevirtualFFC/';
const CHOICE_KEY = 'ffc_versio_mobil_v1';

function alreadyChose3D(): boolean {
  try {
    return localStorage.getItem(CHOICE_KEY) === '3d';
  } catch {
    return false;
  }
}

/** Es resol de seguida a l'ordinador; al mòbil, quan el jugador tria la versió 3D. */
export function offerLiteVersion(): Promise<void> {
  const root = document.getElementById('ffc-preload');
  // Només si el dit és l'entrada principal: un portàtil amb pantalla tàctil no hi compta.
  if (!root || alreadyChose3D() || !window.matchMedia('(pointer: coarse)').matches) return Promise.resolve();

  return new Promise((resolve) => {
    const offer = document.createElement('section');
    offer.className = 'lite-offer';
    offer.innerHTML = `
      <h1>Jugues amb el mòbil?</h1>
      <p>Comença per la versió lite: vuit reptes per practicar l'enquadrament. La versió 3D descarrega tota la ciutat i pot anar més lenta.</p>
      <a href="${LITE_URL}">Versió lite (recomanada al mòbil)</a>
      <button type="button">Jugar igualment a la versió 3D</button>`;
    offer.querySelector('button')!.addEventListener('click', () => {
      try {
        localStorage.setItem(CHOICE_KEY, '3d');
      } catch {
        // Sense emmagatzematge, es tornarà a preguntar.
      }
      offer.remove();
      root.classList.remove('is-lite-offer');
      resolve();
    });
    root.classList.add('is-lite-offer');
    root.prepend(offer);
  });
}
