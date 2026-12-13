#!/usr/bin/env node
/**
 * Admin helper for follower polls (tables `polls` / `votes`, migration 0008).
 * There is no public endpoint to create polls: only this script, with the Cloudflare account.
 *
 *   npm run admin:poll-create -- <id> "<pregunta>" "<opción 1>" "<opción 2>" [...] --days 7
 *   npm run admin:poll-create -- <id> "<pregunta>" "A" "B" --opens 2027-02-01T00:00Z --closes 2027-02-08T00:00Z
 *   npm run admin:poll-list                     # every poll with its votes per option
 *   npm run admin:poll-close -- <id>            # closes it now (results stay visible)
 *   ... add --local to run against the local dev D1 instead of production.
 *
 * Needs `wrangler login` (or CLOUDFLARE_API_TOKEN). Runs from services/ranking-api.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const DB_NAME = 'hortelanos-daily-ranking';
const POLL_ID_RE = /^[a-z0-9_-]{1,40}$/; // same rule as the Worker
const MAX_OPTIONS = 10;
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const [command, ...rest] = process.argv.slice(2);
const local = rest.includes('--local');

/** Splits `--flag value` pairs out of the positional arguments. */
function parseArgs(list) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < list.length; i += 1) {
    const a = list[i];
    if (a === '--local') continue;
    if (a.startsWith('--')) {
      flags[a.slice(2)] = list[i + 1];
      i += 1;
    } else positional.push(a);
  }
  return { flags, positional };
}

const sqlText = (value) => `'${String(value).replace(/'/g, "''")}'`;

function d1(sql) {
  execFileSync(
    'npx',
    ['wrangler', 'd1', 'execute', DB_NAME, local ? '--local' : '--remote', '--command', sql],
    { cwd: root, stdio: 'inherit' },
  );
}

/** Free text (question, options) goes through a file, so no shell quoting can break it. */
function d1File(sql) {
  const dir = mkdtempSync(join(tmpdir(), 'hortelanos-poll-'));
  const file = join(dir, 'poll.sql');
  try {
    writeFileSync(file, sql, 'utf8');
    execFileSync(
      'npx',
      ['wrangler', 'd1', 'execute', DB_NAME, local ? '--local' : '--remote', '--file', file, '--yes'],
      { cwd: root, stdio: 'inherit' },
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

/** Any date the user types → the exact format the Worker writes (toISOString). */
function isoInstant(raw, label) {
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) fail(`${label} no es una fecha válida: ${raw}`);
  return new Date(ms).toISOString();
}

const { flags, positional } = parseArgs(rest);

if (command === 'create') {
  const [id, question, ...options] = positional;
  if (!POLL_ID_RE.test(id || '')) fail('El id va en minúsculas, números, - o _ (máx. 40). Ej.: jefe-daily-5');
  if (!question || question.length > 200) fail('Falta la pregunta (máx. 200 caracteres).');
  if (options.length < 2 || options.length > MAX_OPTIONS) fail(`Hacen falta entre 2 y ${MAX_OPTIONS} opciones.`);
  if (options.some((o) => !o.trim() || o.length > 80)) fail('Cada opción: de 1 a 80 caracteres.');

  const opensAt = flags.opens ? isoInstant(flags.opens, '--opens') : new Date().toISOString();
  const days = Number(flags.days || 7);
  const closesAt = flags.closes
    ? isoInstant(flags.closes, '--closes')
    : new Date(Date.parse(opensAt) + days * 86_400_000).toISOString();
  if (!(Date.parse(closesAt) > Date.parse(opensAt))) fail('El cierre tiene que ser posterior a la apertura.');

  d1File(
    `INSERT INTO polls (id, question, options, opens_at, closes_at) VALUES (` +
      `${sqlText(id)}, ${sqlText(question.trim())}, ${sqlText(JSON.stringify(options.map((o) => o.trim())))}, ` +
      `${sqlText(opensAt)}, ${sqlText(closesAt)});\n`,
  );
  console.log(`\nEncuesta «${id}» creada: abre ${opensAt}, cierra ${closesAt}.`);
} else if (command === 'list') {
  d1(
    `SELECT p.id, p.question, p.options, p.opens_at, p.closes_at,
            (SELECT COUNT(*) FROM votes v WHERE v.poll_id = p.id) AS total,
            (SELECT group_concat(option_index || ':' || n, ' ')
               FROM (SELECT option_index, COUNT(*) AS n FROM votes v WHERE v.poll_id = p.id
                     GROUP BY option_index ORDER BY option_index)) AS votes_by_option
     FROM polls p ORDER BY p.opens_at DESC`,
  );
} else if (command === 'close') {
  const id = positional[0];
  if (!POLL_ID_RE.test(id || '')) fail('Uso: npm run admin:poll-close -- <id> [--local]');
  // `id` is validated against POLL_ID_RE, so interpolating it into SQL is safe.
  const now = new Date().toISOString();
  d1(`UPDATE polls SET closes_at = '${now}' WHERE id = '${id}' AND closes_at > '${now}' AND opens_at < '${now}'`);
  console.log(`\nEncuesta «${id}» cerrada (si estaba abierta). Los resultados siguen visibles.`);
} else {
  fail('Comandos: create <id> "<pregunta>" "<op1>" "<op2>" [...] [--days N | --opens F --closes F] | list | close <id>  [--local]');
}
