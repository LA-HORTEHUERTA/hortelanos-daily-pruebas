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

// Un nombre guardado del tipo «#123» es un hueco, no un nombre.
const saved = (name) => (typeof name === 'string' && name && !/^#\d+$/.test(name) ? name : null);

/**
 * Nombres para mostrar un Pokémon guardado ({ id, name, item, moves }).
 * item: nombre, false (sin objeto) o null (no se sabe); moves: [nombre] o null.
 */
export function monNamesEs(mon, table) {
  if (!mon || !Number.isInteger(mon.id)) return null;
  const item = mon.item === false ? false
    : mon.item ? (itemNameEs(table, mon.item.id) ?? saved(mon.item.name)) : null;
  const moves = Array.isArray(mon.moves)
    ? mon.moves.map((m) => moveNameEs(table, m.id) ?? saved(m.name))
    : null;
  return {
    species: speciesNameEs(table, mon.id) ?? saved(mon.name),
    item,
    moves,
  };
}
