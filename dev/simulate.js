// SOLO DESARROLLO. Prueba del camino «la tarjeta sale sola tras ganar» sin jugar un combate entero.
// Esta carpeta (dev/) no está en bundle.resources de Tauri ni en desktop-www, así que en la app
// empaquetada el archivo no existe y el gancho no se crea (lo comprueba scripts/test-dev-hooks.mjs).
// Recorre el mismo watchGame con estados simulados (combate → victoria → fin) y no publica nada en
// el ranking: la marca de simulación se activa al empezar y se desactiva siempre al acabar.

export const SIMULATED_STATES = () => [
  { phase: 'battle', result: 'none' },
  { phase: 'finished', result: 'won' },
];

/**
 * @param {object} ctx  accesos internos que pasa runner/app.js:
 *   setSimulating(bool), startRun(readFn), attachTeam(team, rom), states() → [{phase,result}]
 * @param {object} target  dónde colgar el gancho (window.hortelano)
 */
export function install(ctx, target) {
  target.simulateDailyWin = ({ team = null, rom = null } = {}) => {
    const states = ctx.states();
    ctx.setSimulating(true);
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      ctx.setSimulating(false);
    };
    ctx.startRun(() => {
      const next = states.shift() ?? null;
      // Con el último estado, watchGame registra la victoria y decide si publicar en esta misma
      // vuelta (síncrono); la marca se quita justo después.
      if (!states.length) setTimeout(finish, 0);
      return next;
    });
    if (team) ctx.attachTeam(team, rom);
    // Por si el bucle se para antes de agotar los estados (cambio de pantalla, error…).
    setTimeout(finish, 5000);
    return finish;
  };
  return target;
}
