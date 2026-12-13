// Imagen del entrenador derrotado de cada daily (ampliación del paso 10), sacada de las gráficas
// de su ROM: ver sprites/trainers/SOURCE.json. Un daily sin imagen extraída devuelve null.

const TRAINER_PICS = new Set(['dailyred', 'dailygold', 'dailysteven', 'dailycintia']);

/** Ruta (relativa a runner/) de la imagen del jefe del daily, o null. */
export function trainerPicFor(gameId) {
  return TRAINER_PICS.has(gameId) ? `sprites/trainers/${gameId}.png` : null;
}

// Imágenes de los compañeros de STEVEN (solo para el sello de la variante del rival, no para la
// cabecera): AURA = TRAINER_HOL_MAY y BLASCO = TRAINER_HOL_WALLY en la ROM. Ver SOURCE.json.
const STAMP_PICS = {
  steven: 'sprites/trainers/dailysteven.png',
  aura: 'sprites/trainers/dailysteven-aura.png',
  blasco: 'sprites/trainers/dailysteven-blasco.png',
};

/** Ruta (relativa a runner/) de la imagen de un entrenador del sello, o null si no la hay. */
export function trainerStampPic(key) {
  return Object.hasOwn(STAMP_PICS, key) ? STAMP_PICS[key] : null;
}
