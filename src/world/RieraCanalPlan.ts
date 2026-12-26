import data from '../data/riera_capaspre.json';

type Point = [number, number];

export interface Station {
  left: Point;
  right: Point;
}

/** Eix, amplada i fondària del canal obert de la riera de Capaspre (metres locals x, z; de muntanya a mar). */
export const canal = data as unknown as { widthM: number; depthM: number; trams: Point[][] };

/** Vores esquerra i dreta de la línia, amb les cantonades a biaix. */
function edges(line: Point[], half: number): { left: Point; right: Point }[] {
  const dirs = line.slice(1).map((p, i): Point => {
    const [dx, dz] = [p[0] - line[i][0], p[1] - line[i][1]];
    const len = Math.hypot(dx, dz);
    return [dx / len, dz / len];
  });
  return line.map((p, i) => {
    const [a, b] = [dirs[Math.max(0, i - 1)], dirs[Math.min(dirs.length - 1, i)]];
    const [nx, nz] = [-(a[1] + b[1]), a[0] + b[0]];
    const k = (2 * half) / (nx * nx + nz * nz);
    return { left: [p[0] - nx * k, p[1] - nz * k], right: [p[0] + nx * k, p[1] + nz * k] };
  });
}

/** Seccions del canal cada `step` metres, més o menys. */
export function stations(line: Point[], half: number, step: number): Station[] {
  const e = edges(line, half);
  const out: Station[] = [];
  const mix = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  for (let i = 0; i + 1 < line.length; i++) {
    const len = Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]);
    const n = Math.max(1, Math.round(len / step));
    for (let k = 0; k < n; k++) out.push({ left: mix(e[i].left, e[i + 1].left, k / n), right: mix(e[i].right, e[i + 1].right, k / n) });
  }
  const end = e[e.length - 1];
  out.push({ left: end.left, right: end.right });
  return out;
}

/** Planta d'un tram en quadrilàters convexos, un per tram recte. */
export function quads(line: Point[], half: number): Point[][] {
  const e = edges(line, half);
  return e.slice(1).map((q, i) => [e[i].left, q.left, q.right, e[i].right]);
}

/** On s'ha d'obrir el terra. */
export function canalAreas(): Point[][] {
  return canal.trams.flatMap((line) => quads(line, canal.widthM / 2));
}
