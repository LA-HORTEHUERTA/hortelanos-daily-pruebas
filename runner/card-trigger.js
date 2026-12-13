// Cuándo se abre sola la tarjeta para compartir y cuándo se repinta su botón (paso 10b).
// - Se abre sola una vez, tras una victoria del daily de hoy registrada en esta sesión, al volver
//   a la pantalla del título y solo si el día ya tiene equipo guardado.
// - Si el equipo llega tarde (la lectura termina después de registrar la victoria), al guardarse
//   se repinta el título (aparece el botón) y, si aún tocaba, se abre entonces.
// - Una práctica nunca la abre: al terminar una práctica se olvida cualquier apertura pendiente.

export function createCardTrigger({ open, hasEntry, isTitle, refresh = () => {} }) {
  let due = null;
  function check(date) {
    if (due === null || due !== date || !isTitle() || !hasEntry(date)) return false;
    due = null;
    open(date);
    return true;
  }
  return {
    /** Victoria nueva del daily (no práctica) registrada en esta sesión. */
    dailyWon(date) { due = date; },
    /** Terminó una práctica: no se abre nada por ella. */
    practiceEnded() { due = null; },
    /** Se vuelve a la pantalla del título. */
    titleShown(date) { return check(date); },
    /** El historial guardó el equipo de ese día (puede llegar tarde). */
    teamSaved(date) {
      if (isTitle()) refresh();
      return check(date);
    },
    get due() { return due; },
  };
}
