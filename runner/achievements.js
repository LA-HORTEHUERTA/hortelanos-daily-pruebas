// Logros (paso 12), calculados solo desde el historial (cuentan desde que existe la función).
// - Ganar al primer intento a un jefe: la victoria de un día guardado con dayNumber 1 (tu primer
//   combate en ese daily). Los días anteriores al paso 10 no guardan dayNumber: no cuentan.
// - Completar todos los dailies: haber ganado al menos una vez a cada daily del catálogo. El total
//   sale de la lista del catálogo, no está escrito: vale para cuatro dailies o para seis.
// - Cada logro lleva un `key` estable (`firstTry:<daily>`, `complete`, `secret:<id>`), por si un día
//   el servidor los enlaza con insignias.
// «Ganar sin perder ningún Pokémon» no existe: el juego no informa de ello (decisión de Javier).

import { variantInfo } from './rival-variant.js';
import { rivalStampView } from './rival-stamp.js';

/**
 * Logros ocultos: los que una variante del rival declara (`achievement`). Solo salen en la lista
 * cuando ya se han conseguido (una victoria guardada con esa variante); mientras tanto no se sabe
 * nada de ellos. Un día sin la variante guardada (de antes de la fase A) no cuenta: no se inventa.
 */
function secretAchievements(games, histories) {
  const found = new Map();
  for (const g of games) {
    for (const [date, day] of Object.entries(histories[g.id]?.days ?? {})) {
      if (day.result !== 'won' || !day.rival?.v) continue;
      const info = variantInfo(day.rom ?? null, day.rival.v);
      const a = info?.achievement;
      if (!a) continue;
      const key = `secret:${a.id}`;
      const prev = found.get(key);
      if (prev && prev.date <= date) continue;
      found.set(key, { key, title: a.title, desc: a.desc, date, gameId: g.id, stamp: rivalStampView(day, g.manifest ?? null) });
    }
  }
  return [...found.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * @param {Array<{ id: string, name?: string, boss?: string, manifest?: object }>} games dailies del catálogo
 * @param {Record<string, object>} histories historial normalizado de cada daily, por id
 */
export function achievementsFor(games, histories) {
  const perGame = games.map((g) => {
    const days = histories[g.id]?.days ?? {};
    const dates = Object.keys(days).sort();
    const firstTry = dates.find((d) => days[d].result === 'won' && days[d].dayNumber === 1) ?? null;
    const firstWin = dates.find((d) => days[d].result === 'won') ?? null;
    return { id: g.id, name: g.name || g.id, boss: g.boss || '', firstTry, firstWin };
  });
  const beaten = perGame.filter((g) => g.firstWin);
  const completeDate = beaten.length === games.length && games.length > 0
    ? beaten.map((g) => g.firstWin).sort().at(-1)
    : null;
  return {
    secret: secretAchievements(games, histories),
    firstTry: perGame.map((g) => ({ key: `firstTry:${g.id}`, id: g.id, name: g.name, boss: g.boss, done: Boolean(g.firstTry), date: g.firstTry })),
    complete: {
      key: 'complete',
      done: Boolean(completeDate),
      date: completeDate,
      beaten: beaten.length,
      total: games.length,
      games: perGame.map((g) => ({ id: g.id, name: g.name, done: Boolean(g.firstWin), date: g.firstWin })),
    },
  };
}
