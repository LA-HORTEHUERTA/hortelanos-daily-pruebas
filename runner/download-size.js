// Peso de la primera descarga (ROM + núcleo del emulador), para enseñarlo antes de bajarla.
// Solo lógica: las peticiones las hace runner/app.js con las URLs de game-files.js.

import { lang } from '../shared/i18n.js';

export const downloadedKey = (gameId) => `hortelano:${gameId}:downloaded`;

/** Suma los tamaños; si alguno no se conoce (o no es válido) devuelve null: mejor no decir nada que inventarlo. */
export function totalBytes(sizes) {
  if (!Array.isArray(sizes) || !sizes.length) return null;
  if (sizes.some((n) => !Number.isFinite(n) || n <= 0)) return null;
  return sizes.reduce((a, b) => a + b, 0);
}

/** 6 886 123 → «6,6 MB» (mismo MB de 1048576 bytes que la pantalla de carga). */
export function formatMegabytes(bytes) {
  const n = (bytes / 1048576).toFixed(1);
  return `${lang() === 'es' ? n.replace('.', ',') : n} MB`;
}

/** El aviso solo sale en táctil y mientras no se haya descargado ya ese pack en este dispositivo. */
export function needsDownloadNote({ touch, downloaded }) {
  return Boolean(touch) && !downloaded;
}

/**
 * Pide el tamaño de cada URL con HEAD (Content-Length = lo que viaja de verdad, comprimido si lo está).
 * Cualquier fallo o respuesta sin tamaño → null.
 */
export async function measureDownload(urls, fetchFn = globalThis.fetch) {
  try {
    const sizes = await Promise.all(urls.map(async (url) => {
      const res = await fetchFn(url, { method: 'HEAD' });
      if (!res.ok) return NaN;
      return Number(res.headers.get('Content-Length'));
    }));
    return totalBytes(sizes);
  } catch {
    return null;
  }
}
