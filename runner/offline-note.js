// Aviso informativo bajo «Jugar»: sin conexión, el resultado del combate del día no entrará en el ranking.
// Solo texto: no bloquea nada ni pide confirmación. No toca el envío al ranking.

export const OFFLINE_NOTE = 'Sin conexión: tu resultado de hoy no entrará en el ranking';

/** Solo táctil, sin red, en el combate del día (ni práctica ni ya jugado hoy). */
export function showOfflineNote({ touch, online, practice, playAvailable }) {
  return Boolean(touch) && online === false && !practice && Boolean(playAvailable);
}
