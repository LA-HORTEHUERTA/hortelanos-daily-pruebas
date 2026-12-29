// Compañero de STEVEN de los días que se guardaron sin él, calculado por la semilla del día.
//
// Hasta la 3.2.1, si la lectura de la RAM llegaba tarde el día se quedaba sin `rival`
// (runner/rival-variant.js). En Steven el compañero depende solo de la semilla del día
// (DailyMax_SeedSelectsBlasco en overlay/include/dailymaximo_partner.h), igual en los dos modos, así
// que se puede saber después. Reglas:
// - solo al LEER (Hall of Fame, tarjeta, logros): nunca se escribe en el historial, y un dato guardado
//   nunca se cambia;
// - solo los packs comprobados. El 0.1.0 elegía de otra forma, y un día sin `content` (migrado de los
//   contadores) no dice con qué pack se jugó: en esos no se calcula nada;
// - solo los juegos de RULES. En los demás no hay regla y no se rellena nada.
// tests/fixtures/steven-partners.json: lo que cargaron las ROM de verdad, contra esta regla.

import { parseDayKey } from './history.js';

/** Semilla del día, como dailySeed (runner/daily.js), con el prefijo del juego: vale también en el menú. */
function daySeed(prefix, date) {
  let hash = 0x811c9dc5;
  for (const ch of `${prefix}${date}`) hash = Math.imul(hash ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  return hash || 1;
}

/** Final de MurmurHash3: DailyMax_MixSeed de la ROM. */
function mixSeed(seed) {
  let h = seed;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

const RULES = {
  dailysteven: {
    seedPrefix: 'dailysteven:',
    // 0.1.1 a 0.1.14. Un pack posterior no entra solo: ya se guarda bien al jugar y su regla podría ser otra.
    knows: (content) => { const m = /^0\.1\.(\d+)$/.exec(content ?? ''); return Boolean(m) && m[1] >= 1 && m[1] <= 14; },
    variant: (seed) => (mixSeed(seed) >>> 31 ? 'blasco' : 'aura'),
  },
};

/** Id de la variante que tocaba ese día según la semilla, o null si no se puede saber. */
export function rivalFromSeed(game, date, content) {
  const rule = Object.hasOwn(RULES, game ?? '') ? RULES[game] : null;
  return rule?.knows(content) ? rule.variant(daySeed(rule.seedPrefix, date)) : null;
}

/** El mismo historial con el rival que falte en cada día. Copia lo que cambia; si no falta nada, devuelve el mismo objeto. */
export function withSeedRivals(history, game) {
  if (!history?.days || !Object.hasOwn(RULES, game ?? '')) return history;
  const filled = {};
  for (const [key, day] of Object.entries(history.days)) {
    const v = day.rival ? null : rivalFromSeed(game, parseDayKey(key)?.date, day.content);
    if (v) filled[key] = { ...day, rival: { v } };
  }
  return Object.keys(filled).length ? { ...history, days: { ...history.days, ...filled } } : history;
}
