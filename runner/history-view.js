// Lo que se muestra de un día del historial: nombres en español y sprite, calculados al
// mostrar desde los ids guardados (esquema v2), igual en los cuatro dailies.
// - Nombres: names-es.js, con la tabla de la ROM exacta (`day.rom`) o, si no se sabe, la del
//   juego y versión del pack (`day.content`). Respaldo: lo que guardó v1 (`legacy`).
// - Sprite: front-sprites.js, por lector y especie.

import { teamReaderFor } from './history-team.js';
import { monNamesEs, namesTableFor } from './names-es.js';
import { frontSpritePath } from './front-sprites.js';

/** Equipo de un día listo para mostrar, o null si el día no tiene equipo. */
export function teamView(day, manifest) {
  if (!day?.team) return null;
  const reader = teamReaderFor(manifest);
  const table = namesTableFor({ reader, game: manifest?.id ?? null, content: day.content, romSha256: day.rom });
  return day.team.map((mon) => ({
    id: mon.id,
    level: mon.level,
    ...monNamesEs(mon, table),
    sprite: reader ? frontSpritePath(reader, mon.id) : null,
    personality: mon.personality,
    otId: mon.otId,
  }));
}
