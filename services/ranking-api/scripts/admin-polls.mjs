#!/usr/bin/env node
/**
 * Admin helper for follower polls (tables `polls` / `votes`, migrations 0008 and 0009).
 * There is no public endpoint to create polls: only this script, with the Cloudflare account.
 *
 * LOCAL BY DEFAULT (the D1 of `wrangler dev --local`). Production needs `--remote`, and a
 * command that writes (create, close) also asks you to type the poll id before running;
 * without a terminal, pass `--confirm <id>` instead.
 *
 *   npm run admin:poll-create -- <id> "<pregunta>" "<opción 1>" "<opción 2>" [...] --days 7
 *   npm run admin:poll-create -- <id> "<pregunta>" "A" "B" --opens 2027-02-01T00:00Z --closes 2027-02-08T00:00Z
 *   npm run admin:poll-list                     # every poll with its votes per option
 *   npm run admin:poll-close -- <id>            # closes it now (results stay visible)
 *   ... add --remote to run against production (create/close then ask for confirmation).
 *
 * Production needs `wrangler login` (or CLOUDFLARE_API_TOKEN). Runs from services/ranking-api.
 * Wrangler is started with this same node binary (no npx), so it also works on Windows.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const DB_NAME = 'hortelanos-daily-ranking';
const POLL_ID_RE = /^[a-z0-9_-]{1,40}$/; // same rule as the Worker
const MAX_OPTIONS = 10;
const MAX_DAYS = 365;
const BOOLEAN_FLAGS = new Set(['--local', '--remote']);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const wranglerBin = join(root, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
// Tests set this: the command is printed, never run.
const dryRun = process.env.HORTELANOS_ADMIN_DRY_RUN === '1';

const [command, ...rest] = process.argv.slice(2);
const remote = rest.includes('--remote');
if (remote && rest.includes('--local')) fail('Usa --local o --remote, no los dos.');

/** Splits `--flag value` pairs out of the positional arguments. */
function parseArgs(list) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < list.length; i += 1) {
    const a = list[i];
    if (BOOLEAN_FLAGS.has(a)) continue;
    if (a.startsWith('--')) {
      flags[a.slice(2)] = list[i + 1];
      i += 1;
    } else positional.push(a);
  }
  return { flags, positional };
}

const sqlText = (value) => `'${String(value).replace(/'/g, "''")}'`;

function fail(message) {
  console.error(message);
  process.exit(1);
}

function wrangler(args) {
  const argv = [wranglerBin, 'd1', 'execute', DB_NAME, remote ? '--remote' : '--local', ...args];
  if (dryRun) {
    console.log(`DRY_RUN ${JSON.stringify([process.execPath, ...argv])}`);
    return;
  }
  if (!existsSync(wranglerBin)) fail('No encuentro wrangler: ejecuta `npm ci` en services/ranking-api.');
  execFileSync(process.execPath, argv, { cwd: root, stdio: 'inherit' });
}

const d1 = (sql) => wrangler(['--command', sql]);

/** Free text (question, options) goes through a file, so no shell quoting can break it. */
function d1File(sql) {
  const dir = mkdtempSync(join(tmpdir(), 'hortelanos-poll-'));
  const file = join(dir, 'poll.sql');
  try {
    writeFileSync(file, sql, 'utf8');
    wrangler(['--file', file, '--yes']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const { flags, positional } = parseArgs(rest);

/** Writing to production: the poll id must be typed (or passed as --confirm <id>). */
async function confirmRemoteWrite(id, what) {
  if (!remote) return;
  const warning = `Vas a ${what} la encuesta «${id}» en PRODUCCIÓN (D1 ${DB_NAME}).`;
  if (flags.confirm !== undefined) {
    if (flags.confirm !== id) fail(`${warning}\n--confirm no coincide con el id: no se ha hecho nada.`);
    return;
  }
  if (!process.stdin.isTTY) {
    fail(`${warning}\nSin terminal no puedo preguntar: repite con --confirm ${id}. No se ha hecho nada.`);
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const typed = (await rl.question(`${warning}\nEscribe el id para confirmar: `)).trim();
  rl.close();
  if (typed !== id) fail('No coincide: no se ha hecho nada en producción.');
}

/** Any date the user types → the exact format the Worker writes (toISOString). */
function isoInstant(raw, label) {
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) fail(`${label} no es una fecha válida: ${raw}`);
  return new Date(ms).toISOString();
}

/** `--days`: a number of days, more than 0 and at most MAX_DAYS (decimals allowed: 0.5 = 12 h). */
function parseDays(raw) {
  if (raw === undefined) return 7;
  const days = /^\d+(\.\d+)?$/.test(String(raw)) ? Number(raw) : NaN;
  if (!(days > 0 && days <= MAX_DAYS)) {
    fail(`--days tiene que ser un número de días mayor que 0 y como mucho ${MAX_DAYS} (recibido: ${raw}).`);
  }
  return days;
}

if (command === 'create') {
  const [id, question, ...options] = positional;
  if (!POLL_ID_RE.test(id || '')) fail('El id va en minúsculas, números, - o _ (máx. 40). Ej.: jefe-daily-5');
  if (!question || question.length > 200) fail('Falta la pregunta (máx. 200 caracteres).');
  if (options.length < 2 || options.length > MAX_OPTIONS) fail(`Hacen falta entre 2 y ${MAX_OPTIONS} opciones.`);
  if (options.some((o) => !o.trim() || o.length > 80)) fail('Cada opción: de 1 a 80 caracteres.');
  if (flags.days !== undefined && flags.closes !== undefined) fail('Usa --days o --closes, no los dos.');

  const opensAt = flags.opens ? isoInstant(flags.opens, '--opens') : new Date().toISOString();
  const closesAt = flags.closes
    ? isoInstant(flags.closes, '--closes')
    : new Date(Date.parse(opensAt) + parseDays(flags.days) * 86_400_000).toISOString();
  if (!(Date.parse(closesAt) > Date.parse(opensAt))) fail('El cierre tiene que ser posterior a la apertura.');

  await confirmRemoteWrite(id, 'crear');
  d1File(
    `INSERT INTO polls (id, question, options, opens_at, closes_at) VALUES (` +
      `${sqlText(id)}, ${sqlText(question.trim())}, ${sqlText(JSON.stringify(options.map((o) => o.trim())))}, ` +
      `${sqlText(opensAt)}, ${sqlText(closesAt)});\n`,
  );
  console.log(`\nEncuesta «${id}» creada (${remote ? 'producción' : 'local'}): abre ${opensAt}, cierra ${closesAt}.`);
} else if (command === 'list') {
  // Read only: no confirmation, but say where it reads from.
  console.log(remote ? 'Leyendo PRODUCCIÓN (solo lectura).' : 'Leyendo la D1 local (añade --remote para producción).');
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
  if (!POLL_ID_RE.test(id || '')) fail('Uso: npm run admin:poll-close -- <id> [--remote]');
  await confirmRemoteWrite(id, 'cerrar');
  // `id` is validated against POLL_ID_RE, so interpolating it into SQL is safe. Dates are
  // compared as instants (julianday), like the Worker does.
  const now = new Date().toISOString();
  d1(
    `UPDATE polls SET closes_at = '${now}' WHERE id = '${id}'` +
      ` AND julianday(closes_at) > julianday('${now}') AND julianday(opens_at) < julianday('${now}')`,
  );
  console.log(`\nEncuesta «${id}» cerrada en ${remote ? 'PRODUCCIÓN' : 'local'} (si estaba abierta). Los resultados siguen visibles.`);
} else {
  fail('Comandos: create <id> "<pregunta>" "<op1>" "<op2>" [...] [--days N | --opens F --closes F] | list | close <id>  [--remote [--confirm <id>]]');
}
