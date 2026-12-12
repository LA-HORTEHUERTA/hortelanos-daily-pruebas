// Nombres en español de España de especies, objetos y movimientos, calculados desde los ids
// guardados en el historial. Igual en los cuatro dailies: la tabla se elige por el lector del
// equipo (history-team.js) y, en la expansión, por la ROM exacta.
// - "gen3-party" (Red, Gold): tabla oficial de Rojo Fuego ES-ES (ids de Rojo Fuego).
// - "steven-archive" (Steven, Cintia): tabla sacada de la propia ROM, por SHA-256 de la ROM o,
//   mientras el historial no lo guarde (paso 8), por juego y versión del pack.
// Si un id no está en la tabla se usa el nombre guardado; si tampoco hay, null. No se inventa.
// Ver docs/names-es.md.

import { EXPANSION_NAMES_ES, GEN3_NAMES_ES } from './names-es-data.js';

/** Tabla de nombres para un equipo, o null si no hay ninguna para esa ROM. */
export function namesTableFor({ reader, game = null, content = null, romSha256 = null } = {}) {
  if (reader === 'gen3-party') return GEN3_NAMES_ES;
  if (reader !== 'steven-archive') return null;
  if (romSha256) return EXPANSION_NAMES_ES.find((t) => t.romSha256 === romSha256) ?? null;
  if (game && content) return EXPANSION_NAMES_ES.find((t) => t.game === game && t.content === content) ?? null;
  return null;
}

function lookup(table, kind, id) {
  if (!table || !Number.isInteger(id) || id <= 0) return null;
  return table[kind][id] ?? null;
}

export const speciesNameEs = (table, id) => lookup(table, 'species', id);
export const moveNameEs = (table, id) => lookup(table, 'moves', id);
export const itemNameEs = (table, id) => lookup(table, 'items', id);

/**
 * Nombres para mostrar un Pokémon del historial (v2: { id, item: id|false|null, moves: [id]|null,
 * legacy? }). Si la tabla no tiene un id se usa el nombre que guardó v1 (`legacy`); si tampoco
 * hay, null. item: nombre, false (sin objeto) o null (no se sabe); moves: [nombre|null] o null.
 */
export function monNamesEs(mon, table) {
  if (!mon || !Number.isInteger(mon.id)) return null;
  const legacy = mon.legacy || {};
  let item = null;
  if (mon.item === false) item = false;
  else if (Number.isInteger(mon.item)) item = itemNameEs(table, mon.item) ?? legacy.item ?? null;
  const moves = Array.isArray(mon.moves)
    ? mon.moves.map((id, i) => moveNameEs(table, id) ?? legacy.moves?.[i] ?? null)
    : null;
  return {
    species: speciesNameEs(table, mon.id) ?? legacy.name ?? null,
    item,
    moves,
  };
}
