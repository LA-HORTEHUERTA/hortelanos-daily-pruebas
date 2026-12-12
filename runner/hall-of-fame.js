// Hall of Fame (paso 10): las victorias del historial de un daily, la más reciente primero,
// con su equipo listo para mostrar. Solo victorias: las derrotas no aparecen nunca.
// Igual en los cuatro dailies (el lector del equipo sale del manifest).
//
// - firstWin: la primera victoria contra el jefe de ese daily que guarda el historial.
// - dayNumber («DÍA N» de la tarjeta, número de combate del jugador en ese daily) y streak
//   (racha de días): los que se guardaron en el día al registrar la victoria. Un día que no
//   los tiene (guardado antes) da null: la tarjeta pone «VICTORIA» y no pone racha.
//
// Las victorias anteriores al historial están en los contadores pero no tienen equipo:
// `withoutTeam` las cuenta para avisarlo en pantalla.

import { teamView } from './history-view.js';
import { historySince } from './history.js';

/**
 * @param {object} history  historial normalizado (normalizeHistory)
 * @param {object} manifest manifest del daily
 * @param {object|null} stats stats del daily ({ wins, losses, dayStreak, lastPlayed, … })
 * @returns {{ entries: Array, since: string|null, wins: number, withoutTeam: number, countedWins: number }}
 */
export function hallOfFame(history, manifest, stats = null) {
  const dates = Object.keys(history?.days ?? {}).sort();
  const wins = dates.filter((d) => history.days[d].result === 'won');
  const entries = wins.map((date) => {
    const day = history.days[date];
    return {
      date,
      at: day.at,
      firstWin: date === wins[0],
      streak: Number.isInteger(day.streak) ? day.streak : null,
      dayNumber: Number.isInteger(day.dayNumber) ? day.dayNumber : null,
      team: teamView(day, manifest),
    };
  }).reverse();
  const statsWins = stats?.wins || 0;
  return {
    entries,
    since: history ? historySince(history) : null,
    wins: entries.length,
    countedWins: statsWins,
    withoutTeam: Math.max(0, statsWins - entries.filter((e) => e.team).length),
  };
}
