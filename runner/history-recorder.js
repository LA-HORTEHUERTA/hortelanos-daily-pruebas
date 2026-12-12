// Conecta los avisos de runner/daily.js con el historial por día.
// - Al empezar el combate: guarda el pendiente y lee el equipo de la RAM (con reintentos).
// - Al registrar el resultado: crea el día con el equipo del pendiente; si no lo tenía,
//   intenta leerlo en ese momento (respaldo).
// Igual para todos los dailies: el lector sale del manifest (runner/history-team.js).
// Un fallo aquí nunca afecta a stats ni a la partida.

import { historyKeyFor } from './history.js';
import {
  configureHistory,
  hydrateHistoryFromDisk,
  migrateHistoryFromStats,
  startBattle,
  recordBattleResult,
  attachTeam,
} from './history-store.js';
import { teamReaderFor, readTeamFromEmulator } from './history-team.js';

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/**
 * @param {object} opts
 * @param {object} opts.manifest            manifest del juego
 * @param {() => object|null} opts.getEmulator  emulador en marcha (o null)
 * @param {(date: string) => number} opts.seedFor  semilla del daily de esa fecha
 * @param {() => Promise<object|null>} opts.loadSymbols  símbolos de RAM del pack
 * @param {object|null} [opts.diskMirror]   espejo en disco (escritorio)
 * @param {(e: {date: string}) => void} [opts.onTeamSaved]  se guardó el equipo de un día (puede llegar tarde)
 */
export function createHistoryRecorder({
  manifest,
  getEmulator,
  seedFor,
  loadSymbols,
  diskMirror = null,
  readTeam = readTeamFromEmulator,
  now = () => Date.now(),
  retries = 5,
  retryMs = 1000,
  onTeamSaved = null,
}) {
  const content = manifest?.contentVersion || null;
  const reader = teamReaderFor(manifest);
  let enabled = false;
  let symbolsPromise = null;
  const capturing = new Map();

  function symbols() {
    symbolsPromise ??= Promise.resolve()
      .then(() => loadSymbols?.())
      .catch((err) => {
        console.warn('Historial: sin símbolos para leer el equipo', err);
        return null;
      });
    return symbolsPromise;
  }

  async function capture(date) {
    // Siempre el mismo emulador: si entre reintentos se cerró la partida y se abrió otra
    // (p. ej. una práctica del archivo), no se lee: ese equipo no es el del día.
    const emu = getEmulator();
    if (!emu) return null;
    const syms = await symbols();
    if (!syms) return null;
    for (let attempt = 0; attempt <= retries; attempt++) {
      if (getEmulator() !== emu) return null;
      let team = null;
      try {
        team = await readTeam(emu, { reader, symbols: syms, seed: seedFor(date) });
      } catch (err) {
        console.warn('Historial: no se pudo leer el equipo', err);
      }
      if (getEmulator() !== emu) return null; // cambió mientras se leía
      if (team) {
        attachTeam(date, team, 'rom', syms.romSha256 ?? null);
        try { onTeamSaved?.({ date }); } catch (err) { console.warn('Historial: aviso de equipo guardado', err); }
        return team;
      }
      if (attempt < retries) await sleep(retryMs);
    }
    return null;
  }

  /** Lee el equipo de esa fecha una sola vez a la vez; las llamadas repetidas comparten la lectura. */
  function captureTeam(date) {
    if (!enabled || !reader) return Promise.resolve(null);
    if (!capturing.has(date)) {
      capturing.set(date, capture(date).finally(() => capturing.delete(date)));
    }
    return capturing.get(date);
  }

  return {
    /** Carga el historial (local + disco) y migra el último día de stats. Antes de settleAbandonedGame. */
    async ready(stats) {
      try {
        configureHistory({ key: historyKeyFor(manifest), game: manifest.id, diskMirror });
        await hydrateHistoryFromDisk();
        // El día migrado puede ser de otra versión del pack: content queda sin saber.
        migrateHistoryFromStats(stats, { content: null });
        enabled = true;
      } catch (err) {
        enabled = false;
        console.warn('Historial desactivado en esta sesión', err);
      }
      return enabled;
    },

    onBattleStarted({ date }) {
      if (!enabled) return;
      startBattle(date, { at: now(), content });
      captureTeam(date);
    },

    onRecorded({ date, won, end, dayNumber, streak }) {
      if (!enabled) return;
      const { history } = recordBattleResult(date, { result: won ? 'won' : 'lost', end, at: now(), content, dayNumber, streak });
      // Respaldo: si el día se quedó sin equipo y aún hay partida, leerlo ahora.
      if (!history.days[date]?.team && end !== 'abandoned') captureTeam(date);
    },

    /** Espera a que terminen las lecturas en curso, sin empezar ninguna (tests y cierre). */
    async idle() {
      while (capturing.size) await Promise.allSettled([...capturing.values()]);
    },
  };
}
