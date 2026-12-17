#!/usr/bin/env node
/**
 * Parteix el nivell de Calella en zones (un fitxer per zona) per carregar primer la zona d'inici.
 *
 * Entrada: blender/export/calella_base_raw.glb (sense comprimir, de build_calella_level.py).
 *          Cada objecte porta a les extras `ffc_zone` ("ti_tj") i, si és un edifici, `ffc_cell`
 *          i `ffc_lod` ("detail" o "far").
 * Sortida: public/models/zones/
 *   - zone_<ti>_<tj>.gltf + .bin           terra, carrers, arbres, mar i caixes LOD dels edificis
 *   - zone_<ti>_<tj>_edificis.gltf + .bin  edificis detallats (façanes i cobertes): només es baixen
 *                                          quan el jugador s'hi acosta (o en segon pla al final)
 *   Tot comprimit amb Draco.
 *   - tex/*.png                   textures de façana compartides per totes les zones
 *                                 (es baixen un sol cop encara que les facin servir moltes zones)
 *   - zones.json                  índex: rectangle de cada zona i cel·la LOD, i mida en bytes
 *
 * Ús: node blender/split_level_zones.mjs   (o `npm run build:level`, que ho fa tot)
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { cloneDocument, draco, prune } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RAW = join(ROOT, 'blender/export/calella_base_raw.glb');
const OUT = join(ROOT, 'public/models/zones');
const LEVEL_JSON = join(ROOT, 'public/models/calella_level.json');

const level = JSON.parse(readFileSync(LEVEL_JSON, 'utf8'));
const grid = level.grid;
if (!grid) throw new Error('calella_level.json no té "grid": torna a executar build_calella_level.py');

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    'draco3d.encoder': await draco3d.createEncoderModule(),
    'draco3d.decoder': await draco3d.createDecoderModule(),
  });

console.log('Llegint', RAW);
const source = await io.read(RAW);

// Textures: un fitxer PNG per imatge, compartit per totes les zones
rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, 'tex'), { recursive: true });
const usedNames = new Set();
const texUri = new Map(); // nom original → uri relativa
for (const tex of source.getRoot().listTextures()) {
  let base = (tex.getName() || tex.getURI() || 'textura').replace(/\.[a-z]+$/i, '').replace(/[^\w-]+/g, '_');
  while (usedNames.has(base)) base += '_';
  usedNames.add(base);
  const ext = tex.getMimeType() === 'image/jpeg' ? 'jpg' : 'png';
  const uri = `tex/${base}.${ext}`;
  writeFileSync(join(OUT, uri), tex.getImage());
  texUri.set(tex.getName() + '|' + tex.getURI(), uri);
}

const zoneOf = (node) => node.getExtras()?.ffc_zone;
const zones = [...new Set(source.getRoot().listNodes().map(zoneOf).filter(Boolean))].sort();

/** Rectangle en coordenades Three (x = est, z = -nord) d'una cel·la de la graella. */
const rect = (i, j, size) => {
  const x0 = grid.x0 + i * size;
  const y0 = grid.y0 + j * size;
  return { minX: x0, maxX: x0 + size, minZ: -(y0 + size), maxZ: -y0 };
};

const isDetail = (node) => node.getExtras()?.ffc_lod === 'detail';

/** Escriu una part d'una zona (base o edificis detallats). Retorna null si és buida. */
async function writePart(id, part) {
  const name = part === 'base' ? `zone_${id}` : `zone_${id}_edificis`;
  const doc = cloneDocument(source);
  const root = doc.getRoot();
  for (const node of root.listNodes()) {
    if (zoneOf(node) !== id || isDetail(node) !== (part === 'edificis')) node.dispose();
  }
  if (root.listNodes().length === 0) return null;
  // Un sol buffer per fitxer i textures apuntant a la carpeta compartida
  const buffer = root.listBuffers()[0];
  for (const b of root.listBuffers().slice(1)) b.dispose();
  for (const acc of root.listAccessors()) acc.setBuffer(buffer);
  buffer.setURI(`${name}.bin`);
  await doc.transform(prune());
  for (const tex of root.listTextures()) {
    const uri = texUri.get(tex.getName() + '|' + tex.getURI());
    if (uri) tex.setURI(uri);
  }
  await doc.transform(draco({ quantizePosition: 16, quantizeNormal: 10, quantizeColor: 8 }));

  const cells = new Set();
  let nodes = 0;
  for (const node of root.listNodes()) {
    nodes++;
    const c = node.getExtras()?.ffc_cell;
    if (c) cells.add(c);
  }
  const gltfPath = join(OUT, `${name}.gltf`);
  // NodeIO escriu el .bin i (de nou) les textures a les seves URI; són idèntiques
  await io.write(gltfPath, doc);
  // JSON compacte (NodeIO l'escriu amb sagnat i pesa el triple)
  writeFileSync(gltfPath, JSON.stringify(JSON.parse(readFileSync(gltfPath, 'utf8'))));
  const bytes = statSync(gltfPath).size + statSync(join(OUT, `${name}.bin`)).size;
  return { url: `${name}.gltf`, bytes, nodes, cells };
}

const index = { version: 1, grid, zones: [] };
let total = 0;
for (const id of zones) {
  const base = await writePart(id, 'base');
  const detail = await writePart(id, 'edificis');
  const cells = new Set([...(base?.cells ?? []), ...(detail?.cells ?? [])]);
  const [ti, tj] = id === 'comu' ? [NaN, NaN] : id.split('_').map(Number);
  index.zones.push({
    id,
    rect: id === 'comu' ? null : rect(ti, tj, grid.tile),
    base: base && { url: base.url, bytes: base.bytes },
    detail: detail && { url: detail.url, bytes: detail.bytes },
    cells: [...cells].sort().map((c) => {
      const [ci, cj] = c.split('_').map(Number);
      return { id: c, rect: rect(ci, cj, grid.tile / grid.lodSplit) };
    }),
  });
  total += (base?.bytes ?? 0) + (detail?.bytes ?? 0);
  const kb = (p) => (p ? `${(p.bytes / 1024).toFixed(0)} kB` : '—');
  console.log(`  zona ${id}: base ${kb(base)}, edificis ${kb(detail)}, ${cells.size} cel·les LOD`);
}
writeFileSync(join(OUT, 'zones.json'), JSON.stringify(index));
const texBytes = [...texUri.values()].reduce((s, u) => s + statSync(join(OUT, u)).size, 0);
console.log(`Fet: ${zones.length} zones, ${(total / 1e6).toFixed(2)} MB + textures ${(texBytes / 1024).toFixed(0)} kB → ${OUT}`);
