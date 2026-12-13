// Lo que se muestra de un día del historial: nombres en español y sprite, calculados al
// mostrar desde los ids guardados (esquema v2), igual en los cuatro dailies.
// - Nombres: names-es.js, con la tabla de la ROM exacta (`day.rom`) o, si no se sabe, la del
//   juego y versión del pack (`day.content`). Respaldo: lo que guardó v1 (`legacy`).
// - Sprite: sprite-variant.js, por lector, especie y lo que guarda el Pokémon (shiny, hembra,
//   letra de Unown, manchas de Spinda).

import { teamReaderFor } from './history-team.js';
import { monNamesEs, namesTableFor } from './names-es.js';
import { frontSpriteFor } from './sprite-variant.js';

/** Equipo de un día listo para mostrar, o null si el día no tiene equipo. */
export function teamView(day, manifest) {
  if (!day?.team) return null;
  const reader = teamReaderFor(manifest);
  const table = namesTableFor({ reader, game: manifest?.id ?? null, content: day.content, romSha256: day.rom });
  return day.team.map((mon) => {
    const sprite = reader ? frontSpriteFor(reader, mon) : null;
    return {
      id: mon.id,
      level: mon.level,
      ...monNamesEs(mon, table),
      sprite: sprite?.path ?? null,
      spinda: sprite?.spinda ?? null,
      shiny: sprite?.shiny ?? null,
      female: sprite?.female ?? null,
      spriteUnknown: sprite?.unknown ?? [],
      reader,
      personality: mon.personality,
      otId: mon.otId,
    };
  });
}
