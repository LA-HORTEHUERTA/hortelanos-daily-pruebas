// ¿Puede la ROM instalada dar el equipo de una fecha pasada?
//
// El archivo de días pasados no guarda equipos: arranca la ROM con la semilla de esa fecha y lee lo
// que sale. Eso solo vale si ese día se jugaba con la misma ROM. Daily Red y Daily Gold cambiaron
// de motor: con la semilla de un día anterior, la ROM nueva da SEIS POKÉMON DISTINTOS de los que
// se jugaron. Para esas fechas no se genera nada: se enseña el equipo guardado en el historial o
// se dice que no está disponible.

import { daysOf, isValidDate } from './history.js';
import { legacyReaderFor, teamReaderFor, teamReaderForDay } from './history-team.js';

/**
 * ¿Es de otra ROM el daily de esa fecha?
 * - Si el jugador lo jugó, lo dice su día guardado (sin referencia `pack`: la ROM antigua).
 * - Si no lo jugó, la fecha: antes de `since` (catálogo, `archiveSince`: primer día con la ROM
 *   nueva en la web) era la antigua. Sin ese dato, desde el primer día que jugó con la nueva; y si
 *   tampoco hay, todas las fechas pasadas cuentan como antiguas. En la duda no se enseña un equipo.
 * Un juego que no ha cambiado de familia de ROM (Steven, Cintia, o Red y Gold con el pack antiguo
 * aún instalado) da siempre false.
 */
export function isFromPreviousRom(date, { history = null, manifest, since = null }) {
  const now = teamReaderFor(manifest);
  const days = daysOf(history);
  if (days[date]) return teamReaderForDay(days[date], manifest) !== now;
  const legacy = legacyReaderFor(manifest?.id);
  if (!legacy || legacy === now) return false;
  const from = isValidDate(since) ? since
    : Object.keys(days).sort().find((d) => teamReaderForDay(days[d], manifest) === now);
  return !from || date < from;
}

/** Lo que se dice en pantalla de una fecha de la ROM anterior. `saved`: hay equipo en el historial. */
export function previousRomText(date, gameName, saved) {
  const gone = `la versión anterior de ${gameName}, que ya no está disponible`;
  return saved
    ? `Tu equipo del ${date}, guardado en tu historial. Se jugó con ${gone}: no se puede repetir el combate.`
    : `El combate del ${date} es de ${gone}: no se puede recuperar el equipo de ese día ni repetirlo.`;
}

const CACHE_PREFIX = (gameId) => `hortelano:${gameId}:archive-party-`;

/**
 * Clave de la caché de equipos del archivo: una por ROM, para no enseñar tras actualizar los que
 * generó la anterior. Sin el SHA de la ROM en los símbolos, por versión del pack y archivo de ROM.
 */
export function archiveCacheKey(manifest, symbols) {
  const sha = symbols?.romSha256;
  const rom = /^[a-f0-9]{64}$/.test(sha ?? '') ? sha : `${manifest.contentVersion ?? '?'}:${manifest.rom?.path ?? '?'}`;
  return `${CACHE_PREFIX(manifest.id)}v3:${rom}`;
}

/** Quita las cachés de equipos de otras ROM de este juego. Se vuelven a generar; no son historial. */
export function dropOldArchiveCaches(gameId, keep, storage = globalThis.localStorage) {
  try {
    const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i));
    for (const key of keys) if (key?.startsWith(CACHE_PREFIX(gameId)) && key !== keep) storage.removeItem(key);
  } catch { /* sin almacenamiento: no hay caché que quitar */ }
}
