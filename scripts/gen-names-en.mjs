#!/usr/bin/env node
/**
 * Genera runner/names-en-data.js: nombres oficiales en inglés (id → nombre) de las especies,
 * movimientos y objetos que aparecen en los names-es.json de games/ y en las tablas legadas, con la
 * numeración de la expansión (commit base fijado). Los lee runner/names-es.js en inglés.
 *
 * - El inglés sale del commit base con `git show` (la copia de trabajo puede estar en español).
 * - `abilities` es español → inglés, para el archivo de equipos, donde la ROM solo da el texto de la
 *   habilidad: el español sale de la copia de trabajo (la que tiene aplicado el español).
 *
 * Uso: node scripts/gen-names-en.mjs --repo <pokeemerald-expansion> [--wsl]
 *      (con --wsl, la ruta es la de dentro de WSL)
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { EXPANSION_NAMES_ES } from '../runner/legacy/names-es-data.js';

const COMMIT = '8fb02c6f';
const args = process.argv.slice(2);
const repo = args[args.indexOf('--repo') + 1];
if (!args.includes('--repo') || !repo) throw new Error('falta --repo');
const wsl = args.includes('--wsl');
const run = (cmd, params) => execFileSync(wsl ? 'wsl.exe' : cmd, wsl ? ['-e', cmd, ...params] : params, { encoding: 'utf8', maxBuffer: 1 << 26 });
const base = (path) => run('git', ['-C', repo, 'show', `${COMMIT}:${path}`]);
const working = (path) => (wsl ? run('cat', [`${repo}/${path}`]) : readFileSync(join(repo, path), 'utf8'));

/** Valores de las constantes `PREFIX_*` de un enum (o #define), con alias resueltos. */
function constants(text) {
  // Las hay que apuntan a otra con otro prefijo (MOVE_SKETCH = MOVES_COUNT_GEN1): se leen todas.
  const out = new Map();
  let next = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\/\/.*|\/\*.*?\*\//g, '').trim();
    const m = /^(?:#define\s+)?([A-Z]\w*)\s*(?:=\s*|\s+)?([\w ()+-]*?),?$/.exec(line);
    if (!m) continue;
    const expr = m[2].replace(/[()]/g, '').trim();
    let value = next;
    if (expr) {
      const parts = expr.split(/\s*\+\s*/).map((p) => (/^\d+$/.test(p) ? Number(p) : out.get(p)));
      if (parts.some((p) => p === undefined)) continue;
      value = parts.reduce((a, b) => a + b, 0);
    }
    out.set(m[1], value);
    if (!line.startsWith('#')) next = value + 1;
  }
  return out;
}

// Especies cuyas formas se declaran con una macro (sin .speciesName en su bloque).
const MACRO_NAMES = { UNOWN_MISC_INFO: 'Unown', MOTHIM_SPECIES_INFO: 'Mothim', ARCEUS_SPECIES_INFO: 'Arceus' };

/** Constante → nombre, de los bloques `[CONST] = …` de un fuente de datos. */
function namesByConstant(text, prefix) {
  const out = new Map();
  const parts = text.split(new RegExp(`^\\s*\\[(${prefix}\\w+)\\]\\s*=`, 'm'));
  for (let i = 1; i < parts.length; i += 2) {
    const body = parts[i + 1];
    const macro = Object.keys(MACRO_NAMES).find((k) => body.trimStart().startsWith(k));
    const name = macro ? MACRO_NAMES[macro]
      : /\.(?:speciesName|name)\s*=\s*(?:_|COMPOUND_STRING|ITEM_NAME)\("((?:[^"\\]|\\.)*)"\)/.exec(body)?.[1];
    if (name && !/^[?-]+$/.test(name)) out.set(parts[i], name);
  }
  return out;
}

const json = (path) => JSON.parse(readFileSync(new URL(path, new URL('../', import.meta.url)), 'utf8'));
const tables = [
  ...json('catalog/catalog.json').games.map((g) => json(`${g.packPath}/archive/names-es.json`)),
  ...EXPANSION_NAMES_ES,
];

function byId(kind, prefix, constsFile, sources) {
  const values = constants(base(constsFile));
  const names = new Map(sources.flatMap((path) => [...namesByConstant(base(path), prefix)]));
  const english = new Map();
  for (const [constant, name] of names) {
    const id = values.get(constant);
    if (id > 0 && !english.has(id)) english.set(id, name);
  }
  // Las MT y MO se declaran con macros: su nombre es el número que llevan.
  for (const table of tables) {
    for (const [id, es] of Object.entries(table[kind])) {
      const tm = /^(MT|TM|MO|HM)(\d+)$/.exec(es);
      if (tm && !english.has(Number(id))) english.set(Number(id), `${/T/.test(tm[1]) ? 'TM' : 'HM'}${tm[2]}`);
    }
  }
  const wanted = [...new Set(tables.flatMap((t) => Object.keys(t[kind]).map(Number)))].sort((a, b) => a - b);
  const missing = wanted.filter((id) => !english.has(id));
  if (missing.length) console.log(`${kind}: sin nombre inglés`, missing);
  return Object.fromEntries(wanted.filter((id) => english.has(id)).map((id) => [id, english.get(id)]));
}

function abilitiesEsEn() {
  const en = namesByConstant(base('src/data/abilities.h'), 'ABILITY_');
  const es = namesByConstant(working('src/data/abilities.h'), 'ABILITY_');
  return Object.fromEntries([...es].filter(([c, name]) => en.has(c) && name !== en.get(c)).map(([c, name]) => [name, en.get(c)]));
}

const data = {
  species: byId('species', 'SPECIES_', 'include/constants/species.h',
    ['src/data/pokemon/species_info.h', ...[1, 2, 3, 4].map((n) => `src/data/pokemon/species_info/gen_${n}_families.h`)]),
  moves: byId('moves', 'MOVE_', 'include/constants/moves.h', ['src/data/moves_info.h']),
  items: byId('items', 'ITEM_', 'include/constants/items.h', ['src/data/items.h']),
  abilities: abilitiesEsEn(),
};

writeFileSync(new URL('../runner/names-en-data.js', import.meta.url), [
  '// Auto-generated by scripts/gen-names-en.mjs — do not edit by hand.',
  `// Nombres en inglés por id (pokeemerald-expansion ${COMMIT}); abilities: español → inglés.`,
  `export const NAMES_EN = ${JSON.stringify(data)};`,
  '',
].join('\n'));
console.log(Object.fromEntries(Object.entries(data).map(([k, v]) => [k, Object.keys(v).length])));
