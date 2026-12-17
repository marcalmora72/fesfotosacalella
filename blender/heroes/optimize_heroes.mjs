#!/usr/bin/env node
/**
 * Aprima public/models/calella_heroes.glb per a la web: les textures dels edificis singulars passen
 * de PNG a JPEG (qualitat 85) i s'eliminen les imatges repetides. El fitxer passa de ~2,5 MB a
 * menys d'1 MB i el joc arrenca abans. Les textures no tenen transparència, així que no es perd res.
 *
 * Ús (després de export_heroes.py i reseat_heroes.py): node blender/heroes/optimize_heroes.mjs
 * Es pot executar diverses vegades: si ja són JPEG no les torna a comprimir.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, textureCompress } from '@gltf-transform/functions';
import { statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const GLB = join(ROOT, 'public/models/calella_heroes.glb');
const before = statSync(GLB).size;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(GLB);
await doc.transform(
  dedup(),
  textureCompress({ encoder: sharp, targetFormat: 'jpeg', quality: 85, slots: /.*/ }),
  prune()
);
await io.write(GLB, doc);
console.log(`calella_heroes.glb: ${(before / 1e6).toFixed(2)} MB → ${(statSync(GLB).size / 1e6).toFixed(2)} MB`);
