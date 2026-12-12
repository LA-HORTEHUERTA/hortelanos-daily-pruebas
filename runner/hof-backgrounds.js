// Fondo de la tarjeta y del Hall of Fame (ampliación del paso 10): la sala del Hall of Fame vacía
// del juego de cada personaje. Solo hay sala si se pudo sacar de la propia ROM o de una captura
// aprobada; si no, null y se usa el fondo liso. Un daily nuevo empieza con el fondo liso.
// Origen y comprobaciones: backgrounds/hall-of-fame/SOURCE.json.

export const HOF_ROOMS = {
  firered: { path: 'backgrounds/hall-of-fame/pokefirered-037335f.png', width: 176, height: 208 },
};

// Juego → sala. Por defecto (decisión de Javier): Red → Rojo Fuego, Gold → Oro,
// Steven → Esmeralda, Cintia → Platino. Las tres últimas no están en las ROM: esperan captura.
const ROOM_BY_GAME = {
  dailyred: 'firered',
};

/** Sala del Hall of Fame de un daily, o null si no hay (fondo liso). */
export function hofRoomFor(gameId) {
  const key = ROOM_BY_GAME[gameId];
  return key ? { key, ...HOF_ROOMS[key] } : null;
}
