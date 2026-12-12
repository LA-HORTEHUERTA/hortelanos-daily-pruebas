// Hall of Fame (paso 10): las victorias del historial de un daily, la más reciente primero,
// con su equipo listo para mostrar. Solo victorias: las derrotas no aparecen nunca.
// Igual en los cuatro dailies (el lector del equipo sale del manifest).
//
// - firstWin: la primera victoria contra el jefe de ese daily que guarda el historial.
// - streak: racha de días jugados (ganados o perdidos) que acaba en esa fecha, contada en el
//   historial; para el último día jugado se usa la de las stats si es mayor, porque las stats
//   cuentan también días anteriores al historial.
// - dayNumber: «DÍA N» de la tarjeta = número de combate del jugador en ese daily. Para el
//   último día jugado es el total de combates de las stats; para los anteriores se restan los
//   días que el historial tiene después. Si no cuadra (contadores sin historial), null.
//
// Las victorias anteriores al historial están en los contadores pero no tienen equipo:
// `withoutTeam` las cuenta para avisarlo en pantalla.

import { teamView } from './history-view.js';
import { historySince } from './history.js';

function addDays(date, days) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Racha de días jugados que acaba en `date`, según el historial. */
export function historyStreakAt(history, date) {
  let n = 0;
  for (let d = date; history.days[d]; d = addDays(d, -1)) n += 1;
  return n;
}

/**
 * @param {object} history  historial normalizado (normalizeHistory)
 * @param {object} manifest manifest del daily
 * @param {object|null} stats stats del daily ({ wins, losses, dayStreak, lastPlayed, … })
 * @returns {{ entries: Array, since: string|null, wins: number, withoutTeam: number, countedWins: number }}
 */
export function hallOfFame(history, manifest, stats = null) {
  const dates = Object.keys(history?.days ?? {}).sort();
  const wins = dates.filter((d) => history.days[d].result === 'won');
  const battles = (stats?.wins || 0) + (stats?.losses || 0);
  const entries = wins.map((date) => {
    const day = history.days[date];
    let streak = historyStreakAt(history, date);
    if (stats?.lastPlayed === date && Number.isInteger(stats.dayStreak)) streak = Math.max(streak, stats.dayStreak);
    const later = dates.filter((d) => d > date).length;
    const dayNumber = battles - later >= dates.indexOf(date) + 1 ? battles - later : null;
    return {
      date,
      at: day.at,
      firstWin: date === wins[0],
      streak,
      dayNumber,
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
