// Lectura del equipo del día desde la RAM del emulador, para el historial.
// Igual en los cuatro dailies: se elige el lector según el manifest, sin casos por id.
// - "gen3-party": pokefirered (Daily Red, Daily Gold). gPlayerParty, struct Pokemon de 100 bytes.
// - "steven-archive": pokeemerald-expansion (Daily Steven, Daily Cintia). Bloque gDailyMaxArchive
//   que escribe la ROM, con la semilla delante (archive.format "steven-expansion-v1").
// Ver docs/PLAN-HISTORIAL.md, sección 4.

import { unwrapSaveState } from './archive-party.js';
import { decodeParty } from './party-decode.js';
import { STEVEN_ARCHIVE_FORMAT, readStevenParty } from './steven-archive.js';
import { normalizeTeam } from './history.js';
import { MON_BYTES, partyIdentities } from './mon-identity.js';

const GEN3_PROTOCOLS = new Set(['dailyred-conf-v2+status-v1']);
const PARTY_SIZE = 6;

/** Lector para el manifest de un juego, o null si no hay forma de leer su equipo. */
export function teamReaderFor(manifest) {
  if (manifest?.archive?.format === STEVEN_ARCHIVE_FORMAT) return 'steven-archive';
  if (!manifest?.archive?.format && GEN3_PROTOCOLS.has(manifest?.protocolId)) return 'gen3-party';
  return null;
}

function itemOf(id, name) {
  if (!Number.isInteger(id)) return null;
  if (id === 0) return false;
  return { id, name: typeof name === 'string' && name && name !== '—' ? name : `#${id}` };
}

function movesOf(moves) {
  if (!Array.isArray(moves)) return null;
  return moves.filter((m) => m?.id).map((m) => ({ id: m.id, name: m.name }));
}

/** Pasa la salida de los lectores del archivo al formato del historial. */
export function toHistoryTeam(party, reader) {
  if (!Array.isArray(party) || party.length === 0) return null;
  return normalizeTeam(party.map((mon) => ({
    id: mon.species,
    name: mon.name,
    icon: reader === 'steven-archive' ? (mon.archiveIconId ?? null) : mon.species,
    level: mon.level,
    item: itemOf(mon.heldItemId, mon.heldItem),
    moves: movesOf(mon.moves),
    personality: mon.personality ?? null,
    otId: mon.otId ?? null,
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
    return toHistoryTeam(withIdentities(party, readIdentities(mem, symbols)), reader);
  }
  if (reader === 'gen3-party') {
    const count = mem.read(symbols.gPlayerPartyCount, 1)[0];
    if (count !== PARTY_SIZE) return null;
    const bytes = mem.read(symbols.gPlayerParty, PARTY_SIZE * MON_BYTES);
    const party = decodeParty(bytes, count);
    if (party.length !== PARTY_SIZE) return null;
    return toHistoryTeam(withIdentities(party, partyIdentities(bytes, count)), reader);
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
