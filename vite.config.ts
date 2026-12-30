import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { defineConfig, type Plugin } from 'vite';

/** Còpies comprimides dels binaris del nivell que encongeixen molt (les llegeix src/perf/fetchBinary.ts). */
function packLevelBinaries(): Plugin {
  return {
    name: 'ffc-pack-level-binaries',
    apply: 'build',
    generateBundle() {
      for (const file of ['models/calella_collision.bin', 'models/calella_terrain.bin', 'data/parc_dalmau.bin']) {
        this.emitFile({ type: 'asset', fileName: `${file}.gzbin`, source: gzipSync(readFileSync(`public/${file}`), { level: 9 }) });
      }
    },
  };
}

// GitHub Pages serveix el joc a https://<usuari>.github.io/<nom-del-repo>/
// Per això els fitxers s'han de buscar sota aquesta subcarpeta.
export default defineConfig({
  base: process.env.GITHUB_PAGES_BASE ?? '/',
  plugins: [packLevelBinaries()],
  build: {
    // three.js (~680 kB) va en un fitxer propi: no canvia entre versions del joc i el navegador
    // el reutilitza de la memòria cau quan es publica una actualització.
    chunkSizeWarningLimit: 750,
    rollupOptions: {
      output: {
        manualChunks: (id) => (id.includes('/node_modules/three/') ? 'three' : undefined),
      },
    },
  },
});
