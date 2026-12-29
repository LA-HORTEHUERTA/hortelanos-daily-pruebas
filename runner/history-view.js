// Lo que se muestra de un día del historial: nombres en español y sprite, calculados al
// mostrar desde los ids guardados (esquema v2), igual en los cuatro dailies. Todo sale de la ROM con
// la que se jugó ESE día (teamReaderForDay), no de la instalada ahora.
// - Nombres: names-es.js, con la tabla de la ROM exacta (`day.rom`) o, si no se sabe, la del
//   juego y versión del pack (`day.content`). Respaldo: lo que guardó v1 (`legacy`).
// - Sprite: sprite-variant.js, por conjunto de sprites (el del pack con el que se jugó el día, o el
//   de la familia del lector si es un día de un pack v1), especie y lo que guarda el Pokémon
//   (shiny, hembra, letra de Unown, manchas de Spinda).

import { teamReaderForDay } from './history-team.js';
import { monNamesEs, namesTableFor } from './names-es.js';
import { frontSpriteFor } from './sprite-variant.js';
import { packForRom } from './pack-v2.js';

/**
 * Conjunto de sprites de un día: el que guardó o el del pack v2 con esa ROM. null en los días de
 * packs v1, que usan el de la familia de su lector, como siempre.
 */
export const spriteSetForDay = (day) => day?.pack?.spriteSet ?? packForRom(day?.rom)?.spriteSet ?? null;

/** Equipo de un día listo para mostrar, o null si el día no tiene equipo. */
export function teamView(day, manifest) {
  if (!day?.team) return null;
  const reader = teamReaderForDay(day, manifest);
  const spriteSet = spriteSetForDay(day);
  const table = namesTableFor({ reader, game: manifest?.id ?? null, content: day.content, romSha256: day.rom, pack: day.pack ?? null });
  return day.team.map((mon) => {
    const sprite = reader ? frontSpriteFor(reader, mon, spriteSet) : null;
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
