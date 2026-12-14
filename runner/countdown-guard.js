// El temporizador de la tarjeta de título solo debe repintar cuando el arranque ya cargó
// las estadísticas y el manifiesto; antes, renderTitle() leería `stats` nulo.
export function countdownReady({ state, stats, manifest }) {
  return state === 'title' && Boolean(stats) && Boolean(manifest);
}
