// Extracció de teulades i color de coberta per volum del Catastro (LiDAR i ortofoto de l'ICGC).
//
// Per què al navegador: geoserveis.icgc.cat no és accessible des de l'entorn de build al núvol, i el
// WCS de l'ICGC només serveix imatges renderitzades (gris de 8 bits), no els valors en coma flotant.
// Aquest script s'executa a la consola d'una pestanya oberta a https://geoserveis.icgc.cat/ :
//   1) baixa les plantes del bloc (blender/data/icgc/<bloc>_plantes.json) del repositori,
//   2) baixa el model d'alçàries LiDAR 1 m (2021-2023) i l'ortofoto 25 cm 2025 del bbox del bloc,
//   3) calibra gris → metres amb GetFeatureInfo (valors reals) i calcula, per a cada volum,
//      percentils d'alçària, pendent i orientació dominant de la coberta i color mitjà de l'ortofoto.
// El resultat (JSON petit) es desa a blender/data/icgc/<bloc>_teulades.json.
// Fonts: ICGC, Model d'alçàries LiDAR 1 m 2021-2023 i Ortofoto 25 cm 2025 (CC BY 4.0).
async function extractRoofs(block, plantesUrl, minPx = 25) {
  const P = await fetch(plantesUrl).then(r => r.json());
  const [xmin, ymin, xmax, ymax] = P.bbox;
  const W = Math.round(xmax - xmin), H = Math.round(ymax - ymin);
  const bb = `${xmin},${ymin},${xmax},${ymax}`;
  const LAYER = 'model-alcaries-catalunya-lidar-1m-2021-2023';
  const ELEV = '/servei/catalunya/elevacions-territorial/wms?SERVICE=WMS&VERSION=1.3.0';
  const ORTO = '/servei/catalunya/orto-territorial/wms?SERVICE=WMS&VERSION=1.3.0';
  const ORTO_LAYER = 'ortofoto_25cm_color_2025';
  const img = async (url, w, h) => {
    const bmp = await createImageBitmap(await (await fetch(url)).blob());
    const c = new OffscreenCanvas(w, h); const x = c.getContext('2d');
    x.drawImage(bmp, 0, 0); return x.getImageData(0, 0, w, h).data;
  };
  const grey = await img(`${ELEV}&REQUEST=GetMap&LAYERS=${LAYER}&STYLES=&CRS=EPSG:25831&BBOX=${bb}&WIDTH=${W}&HEIGHT=${H}&FORMAT=image/png`, W, H);
  const OS = 2; // ortofoto a 0,5 m
  const orto = await img(`${ORTO}&REQUEST=GetMap&LAYERS=${ORTO_LAYER}&STYLES=&CRS=EPSG:25831&BBOX=${bb}&WIDTH=${W * OS}&HEIGHT=${H * OS}&FORMAT=image/jpeg`, W * OS, H * OS);
  // Calibratge gris → metres amb valors reals del servei (GetFeatureInfo)
  const samples = [];
  for (let k = 0; samples.length < 40 && k < 400; k++) {
    const i = Math.floor(((k * 7919) % 997) / 997 * W), j = Math.floor(((k * 104729) % 991) / 991 * H);
    const g = grey[(j * W + i) * 4];
    if (g < 20 || g > 250) continue;
    const t = await fetch(`${ELEV}&REQUEST=GetFeatureInfo&LAYERS=${LAYER}&QUERY_LAYERS=${LAYER}&STYLES=&CRS=EPSG:25831&BBOX=${bb}&WIDTH=${W}&HEIGHT=${H}&I=${i}&J=${j}&INFO_FORMAT=text/plain`).then(r => r.text());
    const m = t.match(/value_0 = '([^']*)'/); if (m) samples.push([g, parseFloat(m[1])]);
  }
  const n = samples.length, sx = samples.reduce((a, s) => a + s[0], 0), sy = samples.reduce((a, s) => a + s[1], 0);
  const sxx = samples.reduce((a, s) => a + s[0] * s[0], 0), sxy = samples.reduce((a, s) => a + s[0] * s[1], 0);
  const A = (n * sxy - sx * sy) / (n * sxx - sx * sx), B = (sy - A * sx) / n;
  const resid = Math.max(...samples.map(s => Math.abs(A * s[0] + B - s[1])));
  const h = new Float32Array(W * H); let sat = 0;
  for (let p = 0; p < W * H; p++) { const g = grey[p * 4]; h[p] = g === 0 ? 0 : A * g + B; if (g === 255) sat++; }
  const at = (i, j) => h[Math.min(H - 1, Math.max(0, j)) * W + Math.min(W - 1, Math.max(0, i))];
  const pip = (x, y, r) => { let c = false; for (let a = 0, b = r.length - 1; a < r.length; b = a++) { const [xa, ya] = r[a], [xb, yb] = r[b]; if ((ya > y) !== (yb > y) && x < (xb - xa) * (y - ya) / (yb - ya) + xa) c = !c; } return c; };
  const edge = (x, y, r) => { let d = 1e9; for (let a = 0, b = r.length - 1; a < r.length; b = a++) { const [xa, ya] = r[b], [xb, yb] = r[a]; const dx = xb - xa, dy = yb - ya, L = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((x - xa) * dx + (y - ya) * dy) / L)); d = Math.min(d, Math.hypot(x - xa - t * dx, y - ya - t * dy)); } return d; };
  const pct = (a, q) => a.length ? a[Math.min(a.length - 1, Math.floor(q * a.length))] : 0;
  const out = [];
  P.parts.forEach((pt, idx) => {
    const r = pt.r; const xs = r.map(v => v[0]), ys = r.map(v => v[1]);
    const i0 = Math.max(0, Math.floor(Math.min(...xs))), i1 = Math.min(W - 1, Math.ceil(Math.max(...xs)));
    const y0 = Math.max(0, Math.floor(Math.min(...ys))), y1 = Math.min(H - 1, Math.ceil(Math.max(...ys)));
    const hs = []; let c2 = 0, s2 = 0, sw = 0, nsl = 0; const asp = [];
    for (let yy = y0; yy <= y1; yy++) for (let i = i0; i <= i1; i++) {
      const x = i + 0.5, y = yy + 0.5;
      if (!pip(x, y, r) || edge(x, y, r) < 0.8) continue;
      const j = H - 1 - yy; const v = at(i, j); hs.push(v);
      if (edge(x, y, r) < 1.6) continue; // el gradient necessita veïns de la mateixa coberta
      const gx = (at(i + 1, j) - at(i - 1, j)) / 2, gy = (at(i, j - 1) - at(i, j + 1)) / 2; // y cap al nord
      const s = Math.hypot(gx, gy);
      if (s > 0.15 && s < 1.2) { const th = Math.atan2(gy, gx); c2 += Math.cos(2 * th); s2 += Math.sin(2 * th); sw++; asp.push(th); }
      if (s > 0.15) nsl++;
    }
    const px = [];
    for (let yy = y0 * OS; yy <= y1 * OS + 1; yy++) for (let i = i0 * OS; i <= i1 * OS + 1; i++) {
      const x = (i + 0.5) / OS, y = (yy + 0.5) / OS;
      if (!pip(x, y, r) || edge(x, y, r) < 0.8) continue;
      const k = ((H * OS - 1 - yy) * W * OS + i) * 4; px.push([orto[k], orto[k + 1], orto[k + 2]]);
    }
    // color de la coberta: mitjana del 70 % de píxels més clars (les ombres dels ampits i dels veïns enfosqueixen)
    px.sort((a, b) => (b[0] + b[1] + b[2]) - (a[0] + a[1] + a[2]));
    const lit = px.slice(0, Math.max(1, Math.ceil(px.length * 0.7)));
    let rr = 0, gg = 0, bl = 0; const nc = px.length ? lit.length : 0;
    for (const q of lit) { rr += q[0]; gg += q[1]; bl += q[2]; }
    hs.sort((a, b) => a - b);
    const axis = sw ? Math.atan2(s2, c2) / 2 : 0;   // direcció del pendent (eix), radians des de l'est
    const conc = sw ? Math.hypot(c2, s2) / sw : 0;   // 1 = dues aigües perfectes, 0 = sense eix
    let perp = 0; for (const th of asp) { const d = Math.abs(Math.cos(th - axis)); if (d < 0.5) perp++; }
    const f1 = v => Math.round(v * 10) / 10;
    if (hs.length < minPx) return; // volums petits: es queden amb les plantes del Catastro
    out.push([idx, hs.length, f1(pct(hs, 0.1)), f1(pct(hs, 0.25)), f1(pct(hs, 0.5)), f1(pct(hs, 0.75)), f1(pct(hs, 0.9)),
      sw, Math.round(axis * 180 / Math.PI), Math.round(conc * 100), sw ? Math.round(perp / sw * 100) : 0,
      nc ? Math.round(rr / nc) : -1, nc ? Math.round(gg / nc) : -1, nc ? Math.round(bl / nc) : -1]);
  });
  return {
    bloc: block, bbox: P.bbox, font: { alcaries: LAYER, ortofoto: ORTO_LAYER, llicencia: 'ICGC CC BY 4.0' },
    calibratge: { metres_per_gris: Math.round(A * 1e5) / 1e5, desplacament: Math.round(B * 1e3) / 1e3, mostres: n, error_max_m: Math.round(resid * 100) / 100, pixels_saturats: sat },
    camps: ['idx', 'n_px', 'h_p10', 'h_p25', 'h_p50', 'h_p75', 'h_p90', 'n_px_pendent', 'eix_pendent_graus', 'concentracio_eix', 'pct_perpendicular', 'r', 'g', 'b'],
    min_px: minPx,
    volums: out,
  };
}
