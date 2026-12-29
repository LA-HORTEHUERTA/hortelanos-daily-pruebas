// Nombres en español de España de especies, objetos y movimientos, calculados desde los ids
// guardados en el historial. La tabla se elige, por orden:
//   1. un pack v2: el `archive/names-es.json` de la versión con la que se jugó el día (el día
//      guarda `pack.namesHash`; la caché de names guarda cada tabla por ese hash) o el del pack v2
//      con la misma ROM (`day.rom`);
//   2. las tablas legadas (runner/legacy/names-es-data.js), congeladas:
//      - "gen3-party" (Red, Gold): tabla oficial de Rojo Fuego ES-ES (ids de Rojo Fuego).
//      - "steven-archive" (Steven, Cintia): tabla sacada de la propia ROM, por SHA-256 de la ROM o,
//        mientras el historial no lo guarde (paso 8), por juego y versión del pack;
//   3. el `names-es.json` del pack v2 actual del juego.
// Si un id no está en la tabla se usa el nombre guardado; si tampoco hay, null. No se inventa.
// Con la página en inglés, encima van los nombres ingleses (ver más abajo).
// Ver docs/names-es.md.

import { EXPANSION_NAMES_ES, GEN3_NAMES_ES } from './legacy/names-es-data.js';
import { SAME_TEXT_AS } from './legacy/names-same-text.js';
import { packForGame, packForRom } from './pack-v2.js';
import { knownNames } from './names-cache.js';
import { lang } from '../shared/i18n.js';
import { NAMES_EN } from './names-en-data.js';
import { speciesKey } from './species-id.js';
import { itemKey } from './item-id.js';
import { NATURES as NATURES_ES } from './steven-archive.js';
import { NATURES as NATURES_EN } from './party-decode.js';

const isTable = (t) => Boolean(t) && typeof t === 'object' && t.species && t.moves && t.items;

// --- Inglés -----------------------------------------------------------------------------------
// La misma tabla con encima los nombres ingleses (runner/names-en-data.js, numeración de la
// expansión). Lo que no tenga nombre inglés se queda en español.
const KINDS = ['species', 'moves', 'items'];
// Rojo Fuego numera distinto Hoenn y los objetos; 252-276 son huecos (los Unown antiguos).
const GEN3_ID = {
  species: (id) => (id >= 252 && id <= 276 ? null : speciesKey('gen3-party', id)),
  moves: (id) => id,
  items: (id) => itemKey('gen3-party', id),
};
const englishCache = new WeakMap();

function english(table, reader) {
  if (!table) return table;
  if (englishCache.has(table)) return englishCache.get(table);
  const out = { ...table };
  for (const kind of KINDS) {
    if (reader !== 'gen3-party') { out[kind] = { ...table[kind], ...NAMES_EN[kind] }; continue; }
    out[kind] = { ...table[kind] };
    for (const id of Object.keys(table[kind])) {
      const name = NAMES_EN[kind][GEN3_ID[kind](Number(id))];
      if (name) out[kind][id] = name;
    }
  }
  englishCache.set(table, out);
  return out;
}

const STAT_LABELS_EN = ['HP', 'Attack', 'Defense', 'Speed', 'Sp. Atk', 'Sp. Def'];

/**
 * Ficha del archivo de equipos leída de una ROM de la expansión, en el idioma de la página. La ROM
 * da el texto en español: en inglés se cambia por id (y la habilidad, por su texto). Solo para
 * pintarla: la ficha leída es la que se guarda en la caché.
 */
export function summaryInLang(mon) {
  if (lang() !== 'en') return mon;
  return {
    ...mon,
    name: NAMES_EN.species[mon.species] ?? mon.name,
    nature: NATURES_EN[NATURES_ES.indexOf(mon.nature)] ?? mon.nature,
    ability: NAMES_EN.abilities[mon.ability] ?? mon.ability,
    heldItem: NAMES_EN.items[mon.heldItemId] ?? mon.heldItem,
    statLabels: STAT_LABELS_EN,
    moves: mon.moves.map((m) => ({ ...m, name: NAMES_EN.moves[m.id] ?? m.name })),
  };
}

/**
 * Tabla de nombres para un equipo, o null si no hay ninguna para esa ROM.
 * `pack`: la referencia que guardó el día (`day.pack`, solo en días de un pack v2).
 */
export function namesTableFor(query = {}) {
  const table = spanishTableFor(query);
  return lang() === 'en' ? english(table, query.reader) : table;
}

function spanishTableFor({ reader, game = null, content = null, romSha256 = null, pack = null } = {}) {
  // 1. Pack v2: la tabla de esa versión (por hash) o la del pack v2 con esa ROM.
  const v2 = knownNames(pack?.namesHash) ?? packForRom(romSha256)?.names ?? null;
  if (isTable(v2)) return v2;
  // 2. Tablas legadas.
  if (reader === 'gen3-party') return GEN3_NAMES_ES;
  if (reader !== 'steven-archive') return null;
  let legacy = null;
  if (romSha256) {
    const known = SAME_TEXT_AS[romSha256] ?? romSha256;
    legacy = EXPANSION_NAMES_ES.find((t) => t.romSha256 === known) ?? null;
  } else if (game && content) {
    legacy = EXPANSION_NAMES_ES.find((t) => t.game === game && t.content === content) ?? null;
  }
  if (legacy) return legacy;
  // 3. Pack v2 actual del juego.
  const current = packForGame(game)?.names ?? null;
  return isTable(current) ? current : null;
}

function lookup(table, kind, id) {
  if (!table || !Number.isInteger(id) || id <= 0) return null;
  return table[kind][id] ?? null;
}

export const speciesNameEs = (table, id) => lookup(table, 'species', id);
export const moveNameEs = (table, id) => lookup(table, 'moves', id);
export const itemNameEs = (table, id) => lookup(table, 'items', id);

// Sin nombre en español: el texto en inglés que da la ROM o la fuente (respaldo).
function fallbackName(table, kind, id) {
  if (!table?.fallback || !Number.isInteger(id) || id <= 0) return null;
  return table.fallback[kind][id] ?? null;
}

// Orden: español de la tabla → lo que guardó v1 → inglés → «#id». Nunca un hueco.
function shown(table, kind, id, legacyName) {
  return lookup(table, kind, id) ?? legacyName ?? fallbackName(table, kind, id) ?? `#${id}`;
}

/**
 * Nombres para mostrar un Pokémon del historial (v2: { id, item: id|false|null, moves: [id]|null,
 * legacy? }). Cada nombre es, por orden: el español de la tabla, el que guardó v1 (`legacy`), el
 * inglés de la ROM o de la fuente, o el número («#234»). Nunca queda en blanco.
 * item: nombre, false (sin objeto) o null (no se sabe); moves: [nombre] o null (no se leyeron).
 */
export function monNamesEs(mon, table) {
  if (!mon || !Number.isInteger(mon.id)) return null;
  const legacy = mon.legacy || {};
  let item = null;
  if (mon.item === false) item = false;
  else if (Number.isInteger(mon.item)) item = shown(table, 'items', mon.item, legacy.item);
  const moves = Array.isArray(mon.moves)
    ? mon.moves.map((id, i) => shown(table, 'moves', id, legacy.moves?.[i]))
    : null;
  return {
    species: shown(table, 'species', mon.id, legacy.name),
    item,
    moves,
  };
}
