/** Tria del jugador: posar-se l'equip nou en aconseguir-lo. Per defecte, sí. És del navegador, no de la partida. */
const KEY = 'ffc_posa_equip_nou_v1';

export function getAutoEquip(): boolean {
  try {
    return localStorage.getItem(KEY) !== '0';
  } catch {
    return true;
  }
}

export function setAutoEquip(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    /* navegació privada: la tria no es recorda */
  }
}
