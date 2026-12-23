/**
 * LiteOffer — Primera pantalla de totes: triar entre la versió 3D i la lite abans de baixar la ciutat.
 *
 * Surt a tothom el primer cop, i al mòbil recomana la lite. Un cop triada la 3D no es torna a preguntar,
 * però la lite continua a la vista a la pantalla de càrrega, a la d'inici i a Configuració.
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

/** Es resol quan el jugador tria la versió 3D (de seguida, si ja l'havia triada abans). */
export function offerLiteVersion(): Promise<void> {
  const root = document.getElementById('ffc-preload');
  if (!root || alreadyChose3D()) return Promise.resolve();

  // Només si el dit és l'entrada principal: un portàtil amb pantalla tàctil no hi compta.
  const isMobile = window.matchMedia('(pointer: coarse)').matches;
  const lite = `<a href="${LITE_URL}" class="${isMobile ? 'is-primary' : ''}">${isMobile ? 'Versió lite (recomanada al mòbil)' : 'Versió lite'}</a>`;
  const full = `<button type="button" class="${isMobile ? '' : 'is-primary'}">Versió 3D</button>`;

  return new Promise((resolve) => {
    const offer = document.createElement('section');
    offer.className = 'lite-offer';
    offer.innerHTML = `
      <h1>Quina versió vols jugar?</h1>
      <p>La versió 3D et deixa passejar per tota Calella, però triga més a carregar. La lite són vuit reptes curts per practicar l'enquadrament.</p>
      ${isMobile ? lite + full : full + lite}`;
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
    offer.querySelector<HTMLElement>('.is-primary')?.focus({ preventScroll: true });
  });
}
