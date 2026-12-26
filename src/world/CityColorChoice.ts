/** Com es veu la ciutat: tota a color, o grisa fins que se'n fotografien els llocs. */
export type CityColor = 'whole' | 'photographed';

const STORAGE_KEY = 'ffc_color_ciutat_v1';

export function loadCityColor(): CityColor {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'whole' ? 'whole' : 'photographed';
  } catch {
    return 'photographed';
  }
}

export function saveCityColor(choice: CityColor): void {
  try {
    localStorage.setItem(STORAGE_KEY, choice);
  } catch {
    /* navegació privada: la tria només dura la sessió */
  }
}
