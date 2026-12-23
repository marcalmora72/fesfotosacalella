/**
 * Baixa un fitxer binari. A la versió publicada n'hi ha una còpia comprimida (la genera
 * vite.config.ts, amb el sufix `.gzbin`): la màscara de col·lisions passa d'1,37 MB a 0,1 MB.
 * Si el navegador no sap descomprimir o la còpia no hi és, es baixa l'original.
 */
export async function fetchBinary(url: string): Promise<ArrayBuffer> {
  if (import.meta.env.PROD && typeof DecompressionStream === 'function') {
    try {
      const res = await fetch(`${url}.gzbin`);
      const packed = res.ok ? await res.arrayBuffer() : null;
      const head = packed && new Uint8Array(packed, 0, Math.min(2, packed.byteLength));
      // Un servidor pot respondre amb una pàgina HTML: es comprova que sigui gzip de debò
      if (packed && head?.[0] === 0x1f && head[1] === 0x8b) {
        return await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      }
    } catch (err) {
      console.warn(`No s'ha pogut llegir la còpia comprimida de ${url}; es baixa l'original.`, err);
    }
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} (${res.status})`);
  return res.arrayBuffer();
}
