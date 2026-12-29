// Lectura del equipo del día desde la RAM del emulador, para el historial, y qué lector (familia de
// ROM) le toca a cada cosa. Hay dos preguntas distintas:
// - teamReaderFor(manifest): cómo leer la RAM de la ROM instalada AHORA. Sale del manifest.
// - teamReaderForDay(day, manifest): de qué ROM son los ids de un día YA GUARDADO. Sale del día,
//   porque Daily Red y Daily Gold cambiaron de ROM: el mismo id es otro Pokémon en cada una.
// - "gen3-party": pokefirered (Daily Red, Daily Gold). gPlayerParty, struct Pokemon de 100 bytes.
// - "steven-archive": pokeemerald-expansion (Daily Steven, Daily Cintia). Bloque gDailyMaxArchive
//   que escribe la ROM, con la semilla delante (archive.format "steven-expansion-v1").
// Ver docs/PLAN-HISTORIAL.md, sección 4.

import { unwrapSaveState } from './archive-party.js';
import { decodeParty } from './party-decode.js';
import { STEVEN_ARCHIVE_FORMAT, readStevenParty } from './steven-archive.js';
import { normalizeTeam } from './history.js';
import { MON_BYTES, partyIdentities } from './mon-identity.js';
import { readerOfSpriteSet } from './front-sprites.js';
import { LEGACY_EXPANSION_GAMES, MIN_TEAM_BASE_STAT_TOTAL } from './legacy/games.js';
import { isPackV2, packForRom } from './pack-v2.js';

const GEN3_PROTOCOLS = new Set(['dailyred-conf-v2+status-v1']);
const PARTY_SIZE = 6;

/** Lector para el manifest de un juego, o null si no hay forma de leer su equipo. */
export function teamReaderFor(manifest) {
  if (manifest?.archive?.format === STEVEN_ARCHIVE_FORMAT) return 'steven-archive';
  if (!manifest?.archive?.format && GEN3_PROTOCOLS.has(manifest?.protocolId)) return 'gen3-party';
  return null;
}

const READER_BY_FAMILY = { pokefirered: 'gen3-party', 'hol-expansion': 'steven-archive' };

/**
 * Lector de los packs v1 de un daily, o null si nunca los tuvo. No cambia nunca, aunque el juego
 * pase a otro motor: es el de los días que se guardaron sin referencia `pack`.
 */
export function legacyReaderFor(gameId) {
  if (typeof gameId !== 'string') return null;
  if (LEGACY_EXPANSION_GAMES.has(gameId)) return 'steven-archive';
  return Object.hasOwn(MIN_TEAM_BASE_STAT_TOTAL, gameId) ? 'gen3-party' : null;
}

/**
 * Lector de un día guardado (o de un pendiente), o null si no se puede saber. Por orden:
 *   1. la ROM exacta (`day.rom`), si es la de un pack v2 cargado;
 *   2. la referencia `pack` del día: su conjunto de sprites dice la familia;
 *   3. sin `pack`, el día es de un pack v1: el lector que tenía ese daily entonces.
 */
export function teamReaderForDay(day, manifest) {
  const exact = READER_BY_FAMILY[packForRom(day?.rom)?.family];
  if (exact) return exact;
  if (day?.pack) return readerOfSpriteSet(day.pack.spriteSet) ?? (isPackV2(manifest) ? teamReaderFor(manifest) : null);
  return legacyReaderFor(manifest?.id) ?? teamReaderFor(manifest);
}

function itemOf(id) {
  if (!Number.isInteger(id)) return null;
  return id === 0 ? false : id;
}

function movesOf(moves) {
  if (!Array.isArray(moves)) return null;
  return moves.filter((m) => m?.id).map((m) => m.id);
}

/**
 * Pasa la salida de los lectores del archivo al formato del historial: solo ids (v2). Los
 * nombres y la imagen se calculan al mostrar (names-es.js, front-sprites.js).
 */
export function toHistoryTeam(party) {
  if (!Array.isArray(party) || party.length === 0) return null;
  return normalizeTeam(party.map((mon) => ({
    id: mon.species,
    level: mon.level,
    item: itemOf(mon.heldItemId),
    moves: movesOf(mon.moves),
    personality: mon.personality ?? null,
    otId: mon.otId ?? null,
    // Solo Steven/Cintia: el campo shiny que escribe la ROM en el bloque de archivo (en la
    // expansión un Pokémon puede ser shiny por shinyModifier aunque personality/otId digan que
    // no). En Red/Gold no hay campo: null, y se deriva de personality y otId.
    shiny: typeof mon.archiveShiny === 'boolean' ? mon.archiveShiny : null,
  })));
}

// Pega a cada Pokémon la personalidad y el id de entrenador de gPlayerParty, emparejando por
// especie (las seis del equipo son distintas). Si no hay exactamente un hueco de la misma
// especie con la suma de control buena, se quedan en null: no se adivina.
export function withIdentities(party, identities) {
  return party.map((mon) => {
    const matches = identities.filter((id) => id && id.species === mon.species);
    const one = matches.length === 1 ? matches[0] : null;
    return { ...mon, personality: one ? one.personality : null, otId: one ? one.otId : null };
  });
}

function readIdentities(mem, symbols) {
  if (!Number.isInteger(symbols?.gPlayerParty)) return [];
  try {
    return partyIdentities(mem.read(symbols.gPlayerParty, PARTY_SIZE * MON_BYTES), PARTY_SIZE);
  } catch {
    return [];
  }
}

/**
 * Lee el equipo de una memoria ya volcada ({ read(addr, len) }).
 * Devuelve el equipo o null si aún no está (equipo incompleto o de otra semilla).
 */
export function readTeamFromMemory(mem, { reader, symbols, seed }) {
  if (reader === 'steven-archive') {
    const party = readStevenParty(mem, symbols, seed);
    if (party.length !== PARTY_SIZE) return null;
    // El bloque de archivo no lleva personalidad ni id de entrenador: salen de gPlayerParty.
    const withShiny = party.map((mon) => ({ ...mon, archiveShiny: mon.shiny }));
    return toHistoryTeam(withIdentities(withShiny, readIdentities(mem, symbols)));
  }
  if (reader === 'gen3-party') {
    const count = mem.read(symbols.gPlayerPartyCount, 1)[0];
    if (count !== PARTY_SIZE) return null;
    const bytes = mem.read(symbols.gPlayerParty, PARTY_SIZE * MON_BYTES);
    const party = decodeParty(bytes, count);
    if (party.length !== PARTY_SIZE) return null;
    return toHistoryTeam(withIdentities(party, partyIdentities(bytes, count)));
  }
  return null;
}

/** Lee el equipo del emulador en marcha (save state en memoria; no toca la partida). */
export async function readTeamFromEmulator(emu, opts) {
  if (!emu || !opts?.reader || !opts?.symbols) return null;
  const { state } = await emu.saveState();
  const mem = unwrapSaveState(new Uint8Array(await state.arrayBuffer()));
  return readTeamFromMemory(mem, opts);
}
