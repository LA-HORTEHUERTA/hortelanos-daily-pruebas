// Historial por día de cada daily: lógica pura, sin localStorage ni disco.
// Esquema (v1), una clave por juego:
//   { v: 1, game: "<manifest.id>", days: { "YYYY-MM-DD": Day } }
//   Day = { result: "won"|"lost", end: "battle"|"left"|"abandoned"|"migrated"|null,
//           at: <ms epoch>|null  (cuándo empezó el combate; si no se sabe, cuándo se registró), content: "<contentVersion>"|null,
//           team: [Mon]|null, teamSource: "preview"|"rom"|null }
//   Mon = { id, name, icon, level|null, item: { id, name }|false|null, moves: [{ id, name }]|null,
//           personality: u32|null, otId: u32|null }
//     (false = sin objeto; null = no se pudo leer. personality y otId salen de gPlayerParty con la
//      suma de control comprobada; sirven para sexo, manchas de Spinda, letra de Unown y shiny.)
//   pending = { date, at, content, team, teamSource } | null
//     combate empezado sin resultado; guarda el equipo leído al empezar para que
//     salir a medias o abandonar la partida también deje equipo.
// Ver docs/PLAN-HISTORIAL.md.

export const HISTORY_VERSION = 1;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
// Misma regla que validate_stats_key en src-tauri/src/stats.rs.
const KEY_RE = /^[A-Za-z0-9:\-_.]{1,128}$/;
const RESULTS = new Set(['won', 'lost']);
const ENDS = new Set(['battle', 'left', 'abandoned', 'migrated']);
const TEAM_SOURCES = new Set(['preview', 'rom']);
const MAX_TEAM = 6;

export class HistoryError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'HistoryError';
    this.code = code;
  }
}

/** Clave del historial: client.historyKey, o statsKey con ":history" en vez de ":stats". */
export function historyKeyFor(manifest) {
  const client = manifest?.client || {};
  let key = client.historyKey;
  if (!key && typeof client.statsKey === 'string' && client.statsKey.endsWith(':stats')) {
    key = `${client.statsKey.slice(0, -':stats'.length)}:history`;
  }
  if (!key && manifest?.id) key = `hortelano:${manifest.id}:history`;
  if (typeof key !== 'string' || !KEY_RE.test(key)) {
    throw new HistoryError('bad-key', `Clave de historial no válida para «${manifest?.id ?? '?'}».`);
  }
  return key;
}

export function isValidDate(date) {
  if (typeof date !== 'string' || !DATE_RE.test(date)) return false;
  const d = new Date(`${date}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date;
}

export function emptyHistory(game) {
  if (typeof game !== 'string' || !game) throw new HistoryError('bad-game', 'Falta el id del juego.');
  return { v: HISTORY_VERSION, game, days: {}, pending: null };
}

const MAX_MOVES = 4;

function namedRef(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = Number(raw.id);
  if (!Number.isInteger(id) || id <= 0) return null;
  return { id, name: typeof raw.name === 'string' && raw.name ? raw.name : `#${id}` };
}

// Objeto: { id, name } si lleva uno, false si se sabe que no lleva, null si no se pudo leer.
function normalizeItem(raw) {
  if (raw === false) return false;
  return namedRef(raw);
}

// Movimientos: 1–4 { id, name }, o null si no se pudieron leer. No se guardan a medias.
function normalizeMoves(raw) {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_MOVES) return null;
  const moves = raw.map(namedRef);
  return moves.every(Boolean) ? moves : null;
}

// Entero sin signo de 32 bits, o null si falta o está mal formado (nunca se inventa).
function u32OrNull(raw) {
  return Number.isInteger(raw) && raw >= 0 && raw <= 0xffffffff ? raw : null;
}

// Especie obligatoria; nivel, objeto y movimientos se guardan si se pudieron leer
// y quedan en null si no (nunca se rellenan).
function normalizeMon(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = Number(raw.id);
  if (!Number.isInteger(id) || id <= 0) return null;
  const name = typeof raw.name === 'string' && raw.name ? raw.name : `#${id}`;
  const icon = raw.icon === undefined || raw.icon === null ? null : raw.icon;
  if (icon !== null && !Number.isInteger(icon) && typeof icon !== 'string') return null;
  const level = Number.isInteger(raw.level) && raw.level >= 1 && raw.level <= 255 ? raw.level : null;
  return {
    id, name, icon, level, item: normalizeItem(raw.item), moves: normalizeMoves(raw.moves),
    personality: u32OrNull(raw.personality), otId: u32OrNull(raw.otId),
  };
}

// Hora en ms epoch. Mal formada → null (se conserva el resto del día; no se inventa la hora).
function normalizeAt(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  const at = Number(raw);
  return Number.isFinite(at) && at >= 0 ? at : null;
}

/** Equipo válido (1–6 Pokémon bien formados) o null. Nunca se rellena a medias. */
export function normalizeTeam(raw) {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_TEAM) return null;
  const team = raw.map(normalizeMon);
  return team.every(Boolean) ? team : null;
}

/** Día válido o null (se descarta). */
export function normalizeDay(raw) {
  if (!raw || typeof raw !== 'object' || !RESULTS.has(raw.result)) return null;
  const at = normalizeAt(raw.at);
  const team = normalizeTeam(raw.team);
  return {
    result: raw.result,
    end: ENDS.has(raw.end) ? raw.end : null,
    at,
    content: typeof raw.content === 'string' && raw.content ? raw.content : null,
    team,
    teamSource: team && TEAM_SOURCES.has(raw.teamSource) ? raw.teamSource : null,
  };
}

/** Pendiente válido o null. */
export function normalizePending(raw) {
  if (!raw || typeof raw !== 'object' || !isValidDate(raw.date)) return null;
  const at = normalizeAt(raw.at);
  const team = normalizeTeam(raw.team);
  return {
    date: raw.date,
    at,
    content: typeof raw.content === 'string' && raw.content ? raw.content : null,
    team,
    teamSource: team && TEAM_SOURCES.has(raw.teamSource) ? raw.teamSource : null,
  };
}

function latestDay(history) {
  const dates = Object.keys(history.days).sort();
  return dates[dates.length - 1] ?? null;
}

// Un pendiente de una fecha igual o anterior a un día ya registrado ya no sirve.
function withoutStalePending(history) {
  const { pending } = history;
  if (!pending) return history;
  const latest = latestDay(history);
  if (latest && pending.date <= latest) return { ...history, pending: null };
  return history;
}

/**
 * Normaliza un historial guardado o importado.
 * - Lo que no es un objeto, o no trae `v`, se trata como historial vacío.
 * - `v` mayor que el soportado o `game` distinto lanzan HistoryError: quien llama
 *   no debe sobrescribir esos datos.
 */
export function normalizeHistory(raw, game) {
  const out = emptyHistory(game);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.v === undefined) return out;
  if (!Number.isInteger(raw.v) || raw.v < 1) return out;
  if (raw.v > HISTORY_VERSION) {
    throw new HistoryError('newer-version', `Historial de una versión más nueva (v${raw.v}).`);
  }
  if (raw.game !== undefined && raw.game !== game) {
    throw new HistoryError('wrong-game', `Este historial es de «${raw.game}», no de «${game}».`);
  }
  const days = raw.days && typeof raw.days === 'object' && !Array.isArray(raw.days) ? raw.days : {};
  for (const date of Object.keys(days).sort()) {
    if (!isValidDate(date)) continue;
    const day = normalizeDay(days[date]);
    if (day) out.days[date] = day;
  }
  out.pending = normalizePending(raw.pending);
  return withoutStalePending(out);
}

/**
 * Añade un día. Si la fecha ya existe no cambia nada (un solo intento por día):
 * devuelve { history, added: false } con el mismo objeto.
 */
export function addDay(history, date, entry) {
  if (!isValidDate(date)) throw new HistoryError('bad-date', `Fecha no válida: ${date}`);
  if (history.days[date]) return { history, added: false };
  const day = normalizeDay(entry);
  if (!day) throw new HistoryError('bad-day', `Día no válido para ${date}.`);
  return { history: { ...history, days: { ...history.days, [date]: day } }, added: true };
}

/** Completa el equipo de un día que no lo tenía. No sustituye un equipo ya guardado. */
export function completeTeam(history, date, team, teamSource) {
  const day = history.days[date];
  const clean = normalizeTeam(team);
  if (!day || day.team || !clean || !TEAM_SOURCES.has(teamSource)) return { history, changed: false };
  return {
    history: { ...history, days: { ...history.days, [date]: { ...day, team: clean, teamSource } } },
    changed: true,
  };
}

// El primer intento manda. Un `at` desconocido (null, días migrados) pierde frente a uno conocido.
function firstAttempt(a, b) {
  if (a.at === null && b.at !== null) return b;
  if (b.at !== null && b.at < a.at) return b;
  return a;
}

function sameContent(a, b) {
  return a.content === null || b.content === null || a.content === b.content;
}

function newestPending(a, b) {
  if (!a) return b ?? null;
  if (!b) return a;
  if (b.date > a.date) return b;
  if (b.date === a.date && !a.team && b.team) return b;
  return a;
}

/**
 * Unión por fecha de dos historiales del mismo juego.
 * Conflicto: se queda el primer intento (`at` más antiguo); si el otro tiene el mismo
 * resultado, la misma versión de contenido y un equipo que al primero le falta, se completa.
 * Pendiente: `pending: "ours"` (por defecto, importar de otro PC) conserva el de `a`;
 * `pending: "newest"` (disco ↔ localStorage del mismo PC) se queda con el más reciente.
 */
export function mergeHistory(a, b, { pending = 'ours' } = {}) {
  if (a.game !== b.game) {
    throw new HistoryError('wrong-game', `No se pueden unir «${a.game}» y «${b.game}».`);
  }
  const days = { ...a.days };
  for (const [date, theirs] of Object.entries(b.days)) {
    const ours = days[date];
    if (!ours) {
      days[date] = theirs;
      continue;
    }
    const winner = firstAttempt(ours, theirs);
    const loser = winner === ours ? theirs : ours;
    if (!winner.team && loser.team && winner.result === loser.result && sameContent(winner, loser)) {
      // El equipo es de la versión del pack del otro intento: si el ganador no la sabía, se copia.
      days[date] = {
        ...winner, team: loser.team, teamSource: loser.teamSource, content: winner.content ?? loser.content,
      };
    } else {
      days[date] = winner;
    }
  }
  const sorted = Object.fromEntries(Object.keys(days).sort().map((d) => [d, days[d]]));
  const keptPending = pending === 'newest' ? newestPending(a.pending, b.pending) : (a.pending ?? null);
  return withoutStalePending({ v: HISTORY_VERSION, game: a.game, days: sorted, pending: keptPending });
}

/**
 * Combate empezado: guarda el pendiente con el equipo leído al empezar.
 * No crea uno si la fecha ya tiene resultado (o hay días posteriores). Si ya hay uno de
 * esa fecha no lo sustituye: solo completa el equipo si le faltaba.
 */
export function setPending(history, date, { at = null, content = null, team = null, teamSource = null } = {}) {
  if (!isValidDate(date)) throw new HistoryError('bad-date', `Fecha no válida: ${date}`);
  const latest = latestDay(history);
  if (latest && date <= latest) return { history, changed: false };
  const current = history.pending;
  if (current && current.date > date) return { history, changed: false };
  if (current && current.date === date) return completePendingTeam(history, date, team, teamSource);
  const next = normalizePending({ date, at, content, team, teamSource });
  if (!next) throw new HistoryError('bad-pending', `Pendiente no válido para ${date}.`);
  return { history: { ...history, pending: next }, changed: true };
}

/** Completa el equipo del pendiente de esa fecha si le faltaba (lectura que llega tarde). */
export function completePendingTeam(history, date, team, teamSource) {
  const current = history.pending;
  const clean = normalizeTeam(team);
  if (!current || current.date !== date || current.team || !clean || !TEAM_SOURCES.has(teamSource)) {
    return { history, changed: false };
  }
  return { history: { ...history, pending: { ...current, team: clean, teamSource } }, changed: true };
}

/**
 * Registra el resultado de una fecha. Usa el equipo del pendiente de esa fecha; si no lo
 * tiene, el que se pase en `entry` (lectura al final, respaldo). Borra el pendiente.
 * Devuelve { history, added, changed }: `added` si se creó el día, `changed` si cambió algo.
 */
export function recordDay(history, date, entry) {
  const pending = history.pending?.date === date ? history.pending : null;
  const merged = {
    ...entry,
    // «Cuenta el primer intento»: la hora es la de empezar el combate, no la de registrar el
    // resultado (una partida abandonada se registra al volver a abrir, quizá días después).
    at: pending?.at ?? entry?.at ?? null,
    content: pending?.content ?? entry?.content ?? null,
    ...(pending?.team ? { team: pending.team, teamSource: pending.teamSource } : {}),
  };
  const { history: next, added } = addDay(history, date, merged);
  const cleaned = withoutStalePending(next);
  return { history: cleaned, added, changed: cleaned !== history };
}

/**
 * Primera vez: crea la única entrada que se puede saber a partir de stats (el último día).
 * Solo si el historial está vacío. `at` queda en null porque stats no guarda la hora.
 */
export function migrateFromStats(history, stats, { content = null, team = null, teamSource = null } = {}) {
  if (Object.keys(history.days).length > 0) return { history, added: false };
  if (!isValidDate(stats?.lastPlayed) || !RESULTS.has(stats?.lastResult)) return { history, added: false };
  return addDay(history, stats.lastPlayed, {
    result: stats.lastResult,
    end: 'migrated',
    at: null,
    content,
    team,
    teamSource,
  });
}

/** Primer día del historial (para decir «desde …» en la interfaz) o null. */
export function historySince(history) {
  const dates = Object.keys(history.days).sort();
  return dates[0] ?? null;
}
