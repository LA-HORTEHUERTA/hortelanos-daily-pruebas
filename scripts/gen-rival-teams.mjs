#!/usr/bin/env node
/**
 * Genera runner/rival-teams-data.js (los equipos posibles del rival de cada daily) a partir de los
 * .party de hortelanos-rooms, leídos con `git show` (no se toca su árbol ni su rama).
 *
 *   node scripts/gen-rival-teams.mjs <ruta hortelanos-rooms> [--ref origin/main]
 *
 * - Lista cerrada de archivos y bloques (GAMES): de cada .party no se mira ningún otro bloque.
 * - Con variantes en el manifiesto, cada equipo tiene que coincidir por especies con una variante
 *   visible (y cada variante visible con un equipo); si no, falla.
 * - Nombres en español: especies, movimientos y objetos, los de games/<id>/archive/names-es.json
 *   (sacados de la ROM); habilidades y naturalezas, los de rooms/engine/locale/es.
 * - Sin sexo en el .party no se pone ninguno: en esos la ROM lo sortea en cada partida.
 * - La versión contrastada sale de scripts/rival-teams-rom.json (lo escribe verify-rival-teams).
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = new URL('../', import.meta.url);
const OUT = new URL('runner/rival-teams-data.js', ROOT);
const ROM_RECORD = new URL('scripts/rival-teams-rom.json', ROOT);
const LOCALE = 'engine/locale/es';

// `teams`: lo que se enseña. Cada equipo tiene un bloque del .party; `split` lo parte en grupos.
// `combos` (juegos con variantes): los trozos que juntos forman cada combate posible.
const GAMES = {
  dailyred: {
    file: 'rooms/red/overlay/data/dailymax_rivals.party',
    teams: [{ id: 'red', title: 'RED', block: 'TRAINER_HOL_RED' }],
  },
  dailygold: {
    file: 'rooms/gold/overlay/data/dailymax_rivals.party',
    teams: [{ id: 'gold', title: 'GOLD', block: 'TRAINER_HOL_ETHAN' }],
  },
  dailysteven: {
    file: 'rooms/steven/_legacy/overlay/data/dailymax_rivals.party',
    teams: [
      { id: 'steven', title: 'STEVEN', block: 'TRAINER_HOL_STEVEN', split: [[0, 3], [3, 6]] },
      { id: 'aura', title: 'AURA', block: 'TRAINER_HOL_MAY' },
      { id: 'blasco', title: 'BLASCO', block: 'TRAINER_HOL_WALLY' },
    ],
    combos: [
      [['TRAINER_HOL_STEVEN', 0, 3], ['TRAINER_HOL_MAY']],
      [['TRAINER_HOL_STEVEN', 3, 6], ['TRAINER_HOL_WALLY']],
    ],
  },
  dailycintia: {
    file: 'rooms/cintia/_legacy/overlay/data/dailymax_rivals.party',
    // Sin id ni título: los pone la variante del manifiesto con las mismas especies.
    teams: [{ block: 'TRAINER_HOL_CYNTHIA' }, { block: 'TRAINER_HOL_CYNTHIA_2' }, { block: 'TRAINER_HOL_CYNTHIA_3' }],
    combos: [[['TRAINER_HOL_CYNTHIA']], [['TRAINER_HOL_CYNTHIA_2']], [['TRAINER_HOL_CYNTHIA_3']]],
  },
};

const args = process.argv.slice(2);
const refFlag = args.indexOf('--ref');
const ref = refFlag >= 0 ? args.splice(refFlag, 2)[1] : 'origin/main';
const rooms = args[0];
if (!rooms) {
  console.error('Uso: node scripts/gen-rival-teams.mjs <ruta hortelanos-rooms> [--ref origin/main]');
  process.exit(2);
}

const git = (...a) => execFileSync('git', ['-C', rooms, ...a], { encoding: 'utf8', maxBuffer: 32 << 20 });
const commit = git('rev-parse', `${ref}^{commit}`).trim();
const show = (path) => git('show', `${commit}:${path}`);
const json = (url) => JSON.parse(readFileSync(url, 'utf8'));
const fail = (msg) => { throw new Error(msg); };

/** Nombre para comparar: sin acentos, espacios ni signos (salvo ♂ y ♀). */
const plain = (s) => s.normalize('NFD').replace(/[^A-Za-z0-9♂♀]/g, '').toUpperCase();
const constant = (prefix, english) => prefix + english.toUpperCase().replace(/['’.]/g, '').replace(/[^A-Z0-9]+/g, '_');

// --- Textos en español de rooms -------------------------------------------------------------

const header = (path, prefix) => Object.fromEntries(
  [...show(`${LOCALE}/${path}`).matchAll(new RegExp(`\\[(${prefix}\\w+)\\]\\s*=\\s*_\\("([^"]*)"\\)`, 'g'))].map((m) => [m[1], m[2]]),
);
const gen4 = JSON.parse(show(`${LOCALE}/gen4/textos.json`));
const byEnglish = (table) => Object.fromEntries(Object.values(table).filter((v) => v.en && v.name).map((v) => [v.en, v.name]));
const speciesH = header('src/data/text/species_names.h', 'SPECIES_');
const movesH = header('src/data/text/move_names.h', 'MOVE_');
const movesFull = JSON.parse(show(`${LOCALE}/moves_full_es.json`));
const abilitiesH = header('src/data/text/abilities.h', 'ABILITY_');
const items = Object.fromEntries(JSON.parse(show(`${LOCALE}/src/data/items.json`)).items.map((i) => [i.itemId, i.english]));
const natures = Object.fromEntries(
  [...show(`${LOCALE}/src/data/text/nature_names.h`).matchAll(/s(\w+)NatureName\[\]\s*=\s*_\("([^"]*)"\)/g)].map((m) => [m[1], m[2]]),
);
const gen4Species = byEnglish(gen4.species);
const gen4Moves = byEnglish(gen4.moves);
const gen4Abilities = byEnglish(gen4.abilities);
const gen4Items = byEnglish(gen4.items);

/** { id, en, es } con el id y el texto de la tabla de la ROM; las candidatas solo sirven para buscarlo. */
function fromRom(table, english, candidates, what) {
  for (const name of candidates.filter(Boolean)) {
    const hit = Object.entries(table).find(([, es]) => plain(es) === plain(name));
    if (hit) return { id: Number(hit[0]), en: english, es: hit[1] };
  }
  return fail(`${what} sin nombre en names-es.json: ${english}`);
}

// --- .party ----------------------------------------------------------------------------------

const STATS = { HP: 'hp', Atk: 'atk', Def: 'def', SpA: 'spa', SpD: 'spd', Spe: 'spe' };

function spread(text, fill) {
  const out = Object.fromEntries(Object.values(STATS).map((k) => [k, fill]));
  for (const part of text.split('/')) {
    const m = part.trim().match(/^(\d+) (\w+)$/);
    if (!m || !STATS[m[2]]) fail(`EVs/IVs ilegibles: ${text}`);
    out[STATS[m[2]]] = Number(m[1]);
  }
  return out;
}

/** Los Pokémon de UN bloque del .party. */
function block(text, name) {
  const parts = text.replace(/\/\*[\s\S]*?\*\//g, '').split(/^=== (\w+) ===\s*$/m);
  const at = parts.indexOf(name);
  if (at < 0) fail(`Falta el bloque ${name}`);
  // El primer párrafo es la ficha del entrenador.
  return parts[at + 1].trim().split(/\r?\n\s*\r?\n/).slice(1).map((chunk) => {
    const [first, ...lines] = chunk.trim().split(/\r?\n/).map((l) => l.trim());
    const head = first.match(/^(.+?)(?: \((M|F)\))?(?: @ (.+))?$/);
    const mon = { species: head[1], gender: head[2] ?? null, item: head[3] ?? null, level: 100, shiny: false, moves: [], ivs: spread('31 HP', 31), evs: spread('0 HP', 0) };
    for (const line of lines) {
      let m;
      if ((m = line.match(/^Ability: (.+)$/))) mon.ability = m[1];
      else if ((m = line.match(/^(\w+) Nature$/))) mon.nature = m[1];
      else if ((m = line.match(/^Level: (\d+)$/))) mon.level = Number(m[1]);
      else if ((m = line.match(/^Shiny: (Yes|No)$/))) mon.shiny = m[1] === 'Yes';
      else if ((m = line.match(/^IVs: (.+)$/))) mon.ivs = spread(m[1], 31);
      else if ((m = line.match(/^EVs: (.+)$/))) mon.evs = spread(m[1], 0);
      else if ((m = line.match(/^- (.+)$/))) mon.moves.push(m[1]);
      else fail(`Línea no prevista en ${name}: ${line}`);
    }
    if (!mon.ability || !mon.nature || !mon.moves.length) fail(`Faltan datos en ${name}: ${mon.species}`);
    return mon;
  });
}

function withNames(mon, names) {
  const species = mon.species;
  const sp = constant('SPECIES_', species);
  return {
    species: fromRom(names.species, species, [speciesH[sp], gen4Species[species]], 'Especie'),
    gender: mon.gender,
    item: mon.item && fromRom(names.items, mon.item, [items[constant('ITEM_', mon.item)], gen4Items[mon.item]], 'Objeto'),
    ability: {
      en: mon.ability,
      es: gen4Abilities[mon.ability] ?? abilitiesH[constant('ABILITY_', mon.ability)] ?? fail(`Habilidad sin traducción: ${mon.ability}`),
    },
    nature: { en: mon.nature, es: natures[mon.nature] ?? fail(`Naturaleza sin traducción: ${mon.nature}`) },
    level: mon.level,
    shiny: mon.shiny,
    ivs: mon.ivs,
    evs: mon.evs,
    moves: mon.moves.map((move) => {
      const c = constant('MOVE_', move);
      return fromRom(names.moves, move, [movesH[c], gen4Moves[move], movesFull[c]?.name], 'Movimiento');
    }),
  };
}

// --- Juegos ----------------------------------------------------------------------------------

const key = (ids) => [...ids].sort((a, b) => a - b).join(',');
const record = existsSync(ROM_RECORD) ? json(ROM_RECORD) : {};
const data = {};

for (const [id, game] of Object.entries(GAMES)) {
  const manifest = json(new URL(`games/${id}/game.manifest.json`, ROOT));
  const names = json(new URL(`games/${id}/archive/names-es.json`, ROOT));
  const text = show(game.file);
  const blocks = Object.fromEntries(game.teams.map((t) => [t.block, block(text, t.block).map((m) => withNames(m, names))]));
  const rom = record[id];

  // Variantes visibles: cada combate posible es exactamente una, y todas están.
  const visible = (manifest.rival?.variants ?? []).filter((v) => !v.hideOnCard);
  const variantOfBlock = new Map();
  if (visible.length) {
    const left = new Set(visible);
    for (const combo of game.combos ?? fail(`${id}: tiene variantes y no hay «combos»`)) {
      const ids = combo.flatMap(([name, from, to]) => blocks[name].slice(from, to).map((m) => m.species.id));
      const variant = [...left].find((v) => key(v.species) === key(ids))
        ?? fail(`${id}: ${combo.map((c) => c.join(':')).join(' + ')} no coincide con ninguna variante visible`);
      left.delete(variant);
      for (const [name, from] of combo) variantOfBlock.set(`${name}:${from ?? 0}`, variant);
    }
    if (left.size) fail(`${id}: variantes visibles sin equipo: ${[...left].map((v) => v.id).join(', ')}`);
  }

  const teams = game.teams.map((team) => {
    const mons = blocks[team.block];
    const own = variantOfBlock.get(`${team.block}:0`);
    const groups = team.split
      ? team.split.map(([from, to]) => {
        const v = variantOfBlock.get(`${team.block}:${from}`);
        return { variant: v.id, title: v.label, pokemon: mons.slice(from, to) };
      })
      : [{ ...(own && { variant: own.id }), pokemon: mons }];
    return { id: team.id ?? own.id, title: team.title ?? own.label, groups };
  });

  data[id] = {
    gen: manifest.engine.gen,
    source: commit,
    // El SHA de la ROM se queda en rival-teams-rom.json: en runner/ solo hay SHA en legacy/.
    verified: rom?.contentVersion ?? null,
    teams,
  };
  if (rom && rom.contentVersion !== manifest.contentVersion) {
    console.warn(`${id}: contrastado con ${rom.contentVersion} y el pack es ${manifest.contentVersion}; repite verify-rival-teams.`);
  }
  if (!rom) console.warn(`${id}: sin contrastar con la ROM (scripts/verify-rival-teams.mjs).`);
}

writeFileSync(OUT, `// Generado por scripts/gen-rival-teams.mjs: no lo edites a mano.
export const RIVAL_TEAMS = ${JSON.stringify(data)};
`);
console.log(`${fileURLToPath(OUT)}: ${Object.entries(data).map(([id, g]) => `${id} ${g.teams.length}`).join(', ')} (rooms ${commit.slice(0, 7)})`);
