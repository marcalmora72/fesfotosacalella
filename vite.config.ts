import { defineConfig } from 'vite';

// GitHub Pages serveix el joc a https://<usuari>.github.io/<nom-del-repo>/
// Per això els fitxers s'han de buscar sota aquesta subcarpeta.
export default defineConfig({
  base: process.env.GITHUB_PAGES_BASE ?? '/',
});
