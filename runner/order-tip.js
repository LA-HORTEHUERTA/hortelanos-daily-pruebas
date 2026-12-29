// Aviso «¿Quién sale primero?»: recuerda que antes de pelear se puede cambiar el orden del equipo.
// Mientras está abierto no llega ninguna pulsación al juego, y la que lo cierra tampoco: con ella
// empezaría el combate. No toca intentos, historial, rachas ni ranking.

export const ORDER_TIP_KEY = 'hortelano:order-tip'; // último día que salió, o «never»
const NEVER = 'never';

/** Cuándo toca: una vez al día en este dispositivo, contando todos los dailies y modos juntos. */
export function createTipMemory(getStorage = () => localStorage) {
  let last = null; // sin almacenamiento, al menos no se repite sin recargar la página
  const save = (value) => {
    last = value;
    try { getStorage().setItem(ORDER_TIP_KEY, value); } catch { /* sin almacenamiento */ }
  };
  return {
    due(date) {
      let saved = null;
      try { saved = getStorage().getItem(ORDER_TIP_KEY); } catch { /* sin almacenamiento */ }
      return ![saved, last].some((value) => value === NEVER || value === date);
    },
    shown: (date) => save(date),
    never: () => save(NEVER),
  };
}

const isDown = (button) => (typeof button === 'object' ? button.pressed || button.value > 0.5 : button > 0.5);

/**
 * Corta el paso al juego. El emulador escucha el teclado en `document` y lee los mandos con
 * navigator.getGamepads(): el teclado se para antes, en `window`, y los mandos se le enseñan sueltos.
 * Al abrir, lo que siga pulsado no cuenta hasta que se suelte. El mando táctil lo corta app.js.
 */
export function createInputGate({ win = window, nav = navigator, raf = requestAnimationFrame, onKey, onPadConfirm }) {
  let closed = false;
  const keys = new Set(); // teclas pulsadas con el paso cortado
  const pads = new Map(); // mando → botones y palancas pulsados con el paso cortado
  const realPads = typeof nav.getGamepads === 'function' ? nav.getGamepads.bind(nav) : null;

  function pressedOn(pad) {
    const found = new Set();
    pad.buttons.forEach((button, i) => { if (isDown(button)) found.add(`b${i}`); });
    pad.axes.forEach((value, i) => { if (Math.abs(value) > 0.3) found.add(`a${i}`); });
    return found;
  }

  function look() {
    for (const pad of realPads?.() ?? []) {
      if (!pad) continue;
      const before = pads.get(pad.index);
      const now = pressedOn(pad);
      pads.set(pad.index, now);
      // El A del juego es el botón derecho; en muchos mandos la «A» es el de abajo: valen los dos.
      if (closed && before && ['b0', 'b1'].some((b) => now.has(b) && !before.has(b))) onPadConfirm();
    }
  }

  function quiet(pad) {
    if (!pad) return pad;
    const held = pads.get(pad.index);
    if (!closed) {
      if (!held?.size) return pad;
      const now = pressedOn(pad);
      for (const id of held) if (!now.has(id)) held.delete(id);
      if (!held.size) return pad;
    }
    const mute = (id) => closed || held.has(id);
    return {
      id: pad.id, index: pad.index, connected: pad.connected, mapping: pad.mapping, timestamp: pad.timestamp,
      axes: pad.axes.map((value, i) => (mute(`a${i}`) ? 0 : value)),
      buttons: pad.buttons.map((button, i) => (mute(`b${i}`) ? { pressed: false, touched: false, value: 0 } : button)),
    };
  }

  if (realPads) {
    try {
      Object.defineProperty(nav, 'getGamepads', {
        configurable: true,
        value: () => (closed || pads.size ? Array.from(realPads(), quiet) : realPads()),
      });
    } catch { /* navegador que no deja: queda cortado el resto */ }
  }

  win.addEventListener('keydown', (event) => {
    if (closed) {
      keys.add(event.code);
      event.stopImmediatePropagation();
      onKey(event);
    } else if (keys.has(event.code)) {
      if (event.repeat) event.stopImmediatePropagation(); // sigue pulsada desde el aviso
      else keys.delete(event.code);
    }
  }, true);
  win.addEventListener('keypress', (event) => {
    if (closed || keys.has(event.code)) event.stopImmediatePropagation();
  }, true);
  win.addEventListener('keyup', (event) => {
    if (keys.delete(event.code) || closed) event.stopImmediatePropagation();
  }, true);

  const watch = () => {
    if (!closed) return;
    try { look(); } catch { /* sin mando */ }
    raf(watch);
  };

  return {
    get closed() { return closed; },
    close() {
      if (closed) return;
      closed = true;
      pads.clear();
      if (realPads) watch();
    },
    open() {
      if (!closed) return;
      closed = false;
      try { look(); } catch { /* sin mando */ }
    },
    /** Se acabó la partida: todo como si el aviso no hubiera existido. */
    reset() {
      closed = false;
      keys.clear();
      pads.clear();
    },
  };
}

/** El aviso. `box` es la capa entera; `ok`, el botón; `never`, la casilla. */
export function createOrderTip({ box, ok, never, memory = createTipMemory(), ...input }) {
  let date = null; // día de la partida que espera el aviso o lo tiene abierto
  const gate = createInputGate({ ...input, onKey, onPadConfirm: dismiss });

  function dismiss() {
    if (box.hidden) return;
    if (never.checked) memory.never();
    box.hidden = true;
    date = null;
    ok.blur();
    never.blur();
    gate.open();
  }

  function onKey(event) {
    const onControl = Boolean(event.target?.closest?.('button, input, a'));
    if (/^Arrow/.test(event.key) || event.key === ' ') {
      if (!onControl) event.preventDefault(); // la página no se desplaza; espacio marca la casilla
      return;
    }
    if (box.hidden || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.key === 'Tab') {
      event.preventDefault();
      (event.target === ok ? never : ok).focus();
    } else if (['Enter', 'NumpadEnter', 'KeyX', 'Escape'].includes(event.code) || event.key === 'Enter') {
      event.preventDefault(); // Enter no pulsa además el botón que tenga el foco
      if (!event.repeat) dismiss();
    }
  }

  ok.addEventListener('click', dismiss);

  return {
    /** Al arrancar la partida: si hoy toca, el juego deja de recibir pulsaciones ya durante la carga. */
    prepare(day) {
      if (!memory.due(day)) return;
      date = day;
      gate.close();
    },
    /** Cuando se va «CARGANDO PARTIDA». */
    show() {
      if (!date) return;
      never.checked = false;
      box.hidden = false;
      memory.shown(date);
      try { ok.focus({ preventScroll: true }); } catch { /* sin foco: Enter lo cierra igual */ }
    },
    /** Botón del mando táctil: true si no debe llegar al juego. A cierra el aviso. */
    takes(button) {
      if (!gate.closed) return false;
      if (button === 'a') dismiss();
      return true;
    },
    /** La partida se ha cerrado. */
    cancel() {
      date = null;
      box.hidden = true;
      gate.reset();
    },
  };
}
