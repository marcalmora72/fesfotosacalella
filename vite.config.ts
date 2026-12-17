import { defineConfig } from 'vite';

// GitHub Pages serveix el joc a https://<usuari>.github.io/<nom-del-repo>/
// Per això els fitxers s'han de buscar sota aquesta subcarpeta.
export default defineConfig({
  base: process.env.GITHUB_PAGES_BASE ?? '/',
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
