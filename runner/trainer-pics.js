// Imagen del entrenador derrotado de cada daily (ampliación del paso 10), sacada de las gráficas
// de su ROM: ver sprites/trainers/SOURCE.json. Un daily sin imagen extraída devuelve null.

const TRAINER_PICS = new Set(['dailyred', 'dailygold', 'dailysteven', 'dailycintia']);

/** Ruta (relativa a runner/) de la imagen del jefe del daily, o null. */
export function trainerPicFor(gameId) {
  return TRAINER_PICS.has(gameId) ? `sprites/trainers/${gameId}.png` : null;
}
