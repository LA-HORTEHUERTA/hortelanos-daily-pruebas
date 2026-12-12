// Logros (paso 12), calculados solo desde el historial (cuentan desde que existe la función).
// - Ganar al primer intento a un jefe: la victoria de un día guardado con dayNumber 1 (tu primer
//   combate en ese daily). Los días anteriores al paso 10 no guardan dayNumber: no cuentan.
// - Completar todos los dailies: haber ganado al menos una vez a cada daily del catálogo. El total
//   sale de la lista del catálogo, no está escrito: vale para cuatro dailies o para seis.
// «Ganar sin perder ningún Pokémon» no existe: el juego no informa de ello (decisión de Javier).

/**
 * @param {Array<{ id: string, name?: string, boss?: string }>} games dailies del catálogo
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
    firstTry: perGame.map((g) => ({ id: g.id, name: g.name, boss: g.boss, done: Boolean(g.firstTry), date: g.firstTry })),
    complete: {
      done: Boolean(completeDate),
      date: completeDate,
      beaten: beaten.length,
      total: games.length,
      games: perGame.map((g) => ({ id: g.id, name: g.name, done: Boolean(g.firstWin), date: g.firstWin })),
    },
  };
}
