// Historial por día de cada daily: lógica pura, sin localStorage ni disco.
// Esquema (v2), una clave por juego:
//   { v: 2, game: "<manifest.id>", days: { "YYYY-MM-DD": Day }, pending }
//   Day = { result: "won"|"lost", end: "battle"|"left"|"abandoned"|"migrated"|null,
//           at: <ms epoch>|null  (cuándo empezó el combate; si no se sabe, cuándo se registró),
//           content: "<contentVersion>"|null, rom: "<sha256 de la ROM>"|null,
//           team: [Mon]|null, teamSource: "preview"|"rom"|null,
//           dayNumber?, streak?, final? }
//     final (solo victorias) = { turns: int|null, hp: [{ hp, max }|null]|null }: turnos del
//     combate y PS de cada Pokémon del equipo (mismo orden que `team`) al ganar, leídos de la RAM
//     al registrar el resultado (runner/battle-end.js). Aún no se usan en la interfaz.
//     dayNumber y streak (paso 10): número de combate del jugador en ese daily (victorias +
//     derrotas de las stats) y racha de días tras registrar ese día. Se guardan al registrar
//     el resultado; solo están si se supieron (los días anteriores no los tienen).
//   Mon = { id, level|null, item: <id>|false|null, moves: [<id>]|null,
//           personality: u32|null, otId: u32|null, shiny: boolean|null, legacy? }
//     shiny: el campo del bloque de archivo de Steven/Cintia; null en Red/Gold (se deriva de
//     personality y otId) o si no se pudo leer.
//     Solo ids: el nombre y la imagen se calculan al mostrar (names-es.js, front-sprites.js) con
//     el lector del juego y `rom`. false = sin objeto; null = no se pudo leer. personality y otId
//     salen de gPlayerParty con la suma de control comprobada.
//     legacy = { name, icon, item, moves } solo en días migrados de v1: los nombres e icono que
//     se guardaron entonces, para no perder nada; no se escribe en días nuevos.
//   pending = { date, at, content, rom, team, teamSource } | null
//     combate empezado sin resultado; guarda el equipo leído al empezar para que
//     salir a medias o abandonar la partida también deje equipo.
// v1 (nombres guardados junto a los ids) se migra a v2 al leer. Ver docs/PLAN-HISTORIAL.md.

export const HISTORY_VERSION = 2;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
// Misma regla que validate_stats_key en src-tauri/src/stats.rs.
const KEY_RE = /^[A-Za-z0-9:\-_.]{1,128}$/;
const RESULTS = new Set(['won', 'lost']);
const ENDS = new Set(['battle', 'left', 'abandoned', 'migrated']);
const TEAM_SOURCES = new Set(['preview', 'rom']);
const ROM_RE = /^[a-f0-9]{64}$/;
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

const positiveId = (raw) => (Number.isInteger(raw) && raw > 0 ? raw : null);

// Objeto: su id si lleva uno, false si se sabe que no lleva, null si no se pudo leer.
function normalizeItem(raw) {
  if (raw === false) return false;
  return positiveId(raw);
}

// Movimientos: 1–4 ids, o null si no se pudieron leer. No se guardan a medias.
function normalizeMoves(raw) {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_MOVES) return null;
  const moves = raw.map(positiveId);
  return moves.every(Boolean) ? moves : null;
}

// Entero sin signo de 32 bits, o null si falta o está mal formado (nunca se inventa).
function u32OrNull(raw) {
  return Number.isInteger(raw) && raw >= 0 && raw <= 0xffffffff ? raw : null;
}

const realName = (raw) => (typeof raw === 'string' && raw && !/^#\d+$/.test(raw) ? raw : null);

// Lo que guardó v1 además de los ids. Se conserva tal cual (sin los huecos «#id»).
function normalizeLegacy(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const icon = Number.isInteger(raw.icon) || (typeof raw.icon === 'string' && raw.icon) ? raw.icon : null;
  const moves = Array.isArray(raw.moves) && raw.moves.length <= MAX_MOVES ? raw.moves.map(realName) : null;
  const legacy = {
    name: realName(raw.name),
    icon,
    item: realName(raw.item),
    moves: moves && moves.some(Boolean) ? moves : null,
  };
  return Object.values(legacy).some((v) => v !== null) ? legacy : null;
}

// Especie obligatoria; nivel, objeto y movimientos se guardan si se pudieron leer
// y quedan en null si no (nunca se rellenan).
function normalizeMon(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = positiveId(Number(raw.id));
  if (!id) return null;
  const level = Number.isInteger(raw.level) && raw.level >= 1 && raw.level <= 255 ? raw.level : null;
  const mon = {
    id, level, item: normalizeItem(raw.item), moves: normalizeMoves(raw.moves),
    personality: u32OrNull(raw.personality), otId: u32OrNull(raw.otId),
    shiny: typeof raw.shiny === 'boolean' ? raw.shiny : null,
  };
  const legacy = normalizeLegacy(raw.legacy);
  if (legacy) mon.legacy = legacy;
  return mon;
}

// v1 → v2: los objetos { id, name } pasan a id, y los nombres e icono a `legacy`.
function monFromV1(raw) {
  if (!raw || typeof raw !== 'object') return raw;
  const refId = (r) => (r && typeof r === 'object' ? Number(r.id) : null);
  return {
    id: raw.id,
    level: raw.level,
    item: raw.item === false ? false : refId(raw.item),
    moves: Array.isArray(raw.moves) ? raw.moves.map(refId) : null,
    personality: raw.personality,
    otId: raw.otId,
    legacy: {
      name: raw.name,
      icon: raw.icon,
      item: raw.item && typeof raw.item === 'object' ? raw.item.name : null,
      moves: Array.isArray(raw.moves) ? raw.moves.map((m) => (m && typeof m === 'object' ? m.name : null)) : null,
    },
  };
}

function teamFromV1(raw) {
  return Array.isArray(raw) ? raw.map(monFromV1) : raw;
}

const normalizeRom = (raw) => (typeof raw === 'string' && ROM_RE.test(raw) ? raw : null);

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
    rom: normalizeRom(raw.rom),
    team,
    teamSource: team && TEAM_SOURCES.has(raw.teamSource) ? raw.teamSource : null,
    ...(positiveInt(raw.dayNumber) ? { dayNumber: raw.dayNumber } : {}),
    ...(positiveInt(raw.streak) ? { streak: raw.streak } : {}),
    ...withFinal(raw, team),
    ...withRival(raw),
  };
}

/** Variante del rival (qué equipo o qué compañero): solo un id corto, nunca nombres ni imágenes. */
export function normalizeRival(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.v !== 'string') return null;
  return /^[a-z0-9][a-z0-9-]{0,23}$/.test(raw.v) ? { v: raw.v } : null;
}

function withRival(raw) {
  const rival = normalizeRival(raw?.rival);
  return rival ? { rival } : {};
}

function withFinal(raw, team) {
  if (raw.result !== 'won') return {};
  // Sin equipo solo pueden quedar los turnos: los PS van emparejados con él.
  const final = normalizeFinal(raw.final, team ? team.length : 0);
  return final ? { final } : {};
}

function positiveInt(n) {
  return Number.isSafeInteger(n) && n > 0;
}

const MAX_TURNS = 255;

function normalizeHp(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const { hp, max } = raw;
  if (!Number.isInteger(hp) || !Number.isInteger(max) || max < 1 || max > 0xffff || hp < 0 || hp > max) return null;
  return { hp, max };
}

/**
 * Final del combate ganado, o null. `teamSize`: los PS van en el orden del equipo y con su
 * mismo número de Pokémon; si no cuadran, se descartan (nunca se recolocan).
 */
export function normalizeFinal(raw, teamSize) {
  if (!raw || typeof raw !== 'object') return null;
  const turns = Number.isInteger(raw.turns) && raw.turns >= 1 && raw.turns <= MAX_TURNS ? raw.turns : null;
  let hp = null;
  if (Array.isArray(raw.hp) && raw.hp.length === teamSize) {
    const list = raw.hp.map(normalizeHp);
    hp = list.some(Boolean) ? list : null;
  }
  return turns === null && hp === null ? null : { turns, hp };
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
    rom: normalizeRom(raw.rom),
    team,
    teamSource: team && TEAM_SOURCES.has(raw.teamSource) ? raw.teamSource : null,
    ...withRival(raw),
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
  const fromV1 = raw.v === 1;
  const upgrade = (entry) => (fromV1 && entry && typeof entry === 'object' ? { ...entry, team: teamFromV1(entry.team) } : entry);
  const days = raw.days && typeof raw.days === 'object' && !Array.isArray(raw.days) ? raw.days : {};
  for (const date of Object.keys(days).sort()) {
    if (!isValidDate(date)) continue;
    const day = normalizeDay(upgrade(days[date]));
    if (day) out.days[date] = day;
  }
  out.pending = normalizePending(upgrade(raw.pending));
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

/**
 * Completa el equipo de un día que no lo tenía. No sustituye un equipo ya guardado.
 * `rom` es la ROM de la que se leyó (el equipo y sus ids son de esa compilación).
 */
export function completeTeam(history, date, team, teamSource, rom = null) {
  const day = history.days[date];
  const clean = normalizeTeam(team);
  if (!day || day.team || !clean || !TEAM_SOURCES.has(teamSource)) return { history, changed: false };
  const next = { ...day, team: clean, teamSource, rom: normalizeRom(rom) ?? day.rom };
  return { history: { ...history, days: { ...history.days, [date]: next } }, changed: true };
}

/**
 * Añade el final del combate (turnos y PS) a un día ganado que no lo tenía. No sustituye uno
 * ya guardado. Los PS solo se aceptan si el día tiene equipo con el mismo número de Pokémon.
 */
export function completeFinal(history, date, final) {
  const day = history.days[date];
  if (!day || day.result !== 'won' || day.final) return { history, changed: false };
  const clean = normalizeFinal(final, day.team ? day.team.length : 0);
  if (!clean) return { history, changed: false };
  return { history: { ...history, days: { ...history.days, [date]: { ...day, final: clean } } }, changed: true };
}

// El primer intento manda. Un `at` desconocido (null, días migrados) pierde frente a uno conocido.
// Con la misma hora se queda `a`.
export function firstAttempt(a, b) {
  if (a.at === null && b.at !== null) return b;
  if (b.at !== null && b.at < a.at) return b;
  return a;
}

function sameContent(a, b) {
  return a.content === null || b.content === null || a.content === b.content;
}

/** Mismo intento: misma hora de empezar y mismo resultado (dos copias del mismo combate). */
function sameAttempt(a, b) {
  return a.at !== null && a.at === b.at && a.result === b.result && sameContent(a, b);
}

function teamKey(team) {
  return Array.isArray(team) ? JSON.stringify(team.map((m) => [m?.species ?? null, m?.personality ?? null, m?.level ?? null])) : null;
}

function sameTeam(a, b) {
  return teamKey(a) !== null && teamKey(a) === teamKey(b);
}

function newestPending(a, b) {
  if (!a) return b ?? null;
  if (!b) return a;
  if (b.date > a.date) return b;
  if (b.date === a.date && !a.team && b.team) return a.rival && !b.rival ? { ...b, rival: a.rival } : b;
  if (b.date === a.date && !a.rival && b.rival) return { ...a, rival: b.rival, rom: a.rom ?? b.rom };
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
        ...winner,
        team: loser.team,
        teamSource: loser.teamSource,
        content: winner.content ?? loser.content,
        rom: winner.rom ?? loser.rom,
        // El final va con el equipo: es del mismo intento. Si el ganador solo tenía turnos (sin
        // equipo no puede tener PS), manda el del otro, que trae los PS de ese equipo.
        ...(loser.final || winner.final ? { final: loser.final ?? winner.final } : {}),
      };
    } else if (!winner.final && loser.final && winner.result === 'won' && sameAttempt(winner, loser)) {
      // El mismo combate guardado en dos copias (p. ej. el otro PC sí leyó el final): se completa.
      // Los PS solo valen si el equipo es el mismo; si no, solo los turnos.
      days[date] = {
        ...winner,
        final: { turns: loser.final.turns ?? null, hp: sameTeam(winner.team, loser.team) ? loser.final.hp ?? null : null },
      };
    } else {
      days[date] = winner;
    }
    // Variante del rival: solo del mismo combate (misma hora de empezar y resultado), como el final.
    if (!days[date].rival && loser.rival && sameAttempt(winner, loser)) {
      days[date] = { ...days[date], rival: loser.rival };
    }
    // «DÍA N» y racha: si el intento que gana no los guardó (launcher anterior al paso 10) y el
    // otro es el mismo combate (mismo resultado), se toman de él en vez de perderlos.
    if (winner.result === loser.result) {
      for (const key of ['dayNumber', 'streak']) {
        if (days[date][key] == null && loser[key] != null) days[date] = { ...days[date], [key]: loser[key] };
      }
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
export function setPending(history, date, {
  at = null, content = null, rom = null, team = null, teamSource = null,
} = {}) {
  if (!isValidDate(date)) throw new HistoryError('bad-date', `Fecha no válida: ${date}`);
  const latest = latestDay(history);
  if (latest && date <= latest) return { history, changed: false };
  const current = history.pending;
  if (current && current.date > date) return { history, changed: false };
  if (current && current.date === date) return completePendingTeam(history, date, team, teamSource, rom);
  const next = normalizePending({ date, at, content, rom, team, teamSource });
  if (!next) throw new HistoryError('bad-pending', `Pendiente no válido para ${date}.`);
  return { history: { ...history, pending: next }, changed: true };
}

/**
 * Variante del rival leída de la RAM: completa el pendiente de esa fecha o, si ya hay resultado,
 * el día. Nunca sustituye una ya guardada.
 */
export function completeRival(history, date, rival, rom = null) {
  const clean = normalizeRival(rival);
  if (!clean) return { history, changed: false };
  // El id solo se entiende con la ROM de la que se leyó: si el destino no la sabía, se apunta.
  const withRom = (target) => ({ ...target, rival: clean, rom: target.rom ?? normalizeRom(rom) });
  const current = history.pending;
  if (current && current.date === date && !history.days[date]) {
    if (current.rival) return { history, changed: false };
    return { history: { ...history, pending: withRom(current) }, changed: true };
  }
  const day = history.days[date];
  if (!day || day.rival) return { history, changed: false };
  return { history: { ...history, days: { ...history.days, [date]: withRom(day) } }, changed: true };
}

/** Completa el equipo del pendiente de esa fecha si le faltaba (lectura que llega tarde). */
export function completePendingTeam(history, date, team, teamSource, rom = null) {
  const current = history.pending;
  const clean = normalizeTeam(team);
  if (!current || current.date !== date || current.team || !clean || !TEAM_SOURCES.has(teamSource)) {
    return { history, changed: false };
  }
  const next = { ...current, team: clean, teamSource, rom: normalizeRom(rom) ?? current.rom };
  return { history: { ...history, pending: next }, changed: true };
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
    ...(pending?.team
      ? { team: pending.team, teamSource: pending.teamSource, rom: pending.rom }
      : { rom: entry?.rom ?? pending?.rom ?? null }),
    rival: pending?.rival ?? entry?.rival ?? null,
  };
  const { history: next, added } = addDay(history, date, merged);
  const cleaned = withoutStalePending(next);
  return { history: cleaned, added, changed: cleaned !== history };
}

/**
 * Primera vez: crea la única entrada que se puede saber a partir de stats (el último día).
 * Solo si el historial está vacío. `at` queda en null porque stats no guarda la hora.
 */
export function migrateFromStats(history, stats, {
  content = null, rom = null, team = null, teamSource = null,
} = {}) {
  if (Object.keys(history.days).length > 0) return { history, added: false };
  if (!isValidDate(stats?.lastPlayed) || !RESULTS.has(stats?.lastResult)) return { history, added: false };
  return addDay(history, stats.lastPlayed, {
    result: stats.lastResult,
    end: 'migrated',
    at: null,
    content,
    rom,
    team,
    teamSource,
  });
}

/** Primer día del historial (para decir «desde …» en la interfaz) o null. */
export function historySince(history) {
  const dates = Object.keys(history.days).sort();
  return dates[0] ?? null;
}
