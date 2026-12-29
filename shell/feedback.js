// Buzón de fallos y sugerencias: solo el texto (la ventana está en shell/feedback-ui.js).
// Nunca lleva el identificador del dispositivo ni el @ del jugador: solo lo que se ve en la ventana.
// El mensaje copiado (cabecera y datos técnicos) va siempre en español: lo lee Hortelano.

import { t } from '../shared/i18n.js';

export const FEEDBACK_KINDS = { bug: 'FALLO', idea: 'SUGERENCIA' };
/** Un mensaje de Instagram admite 1000 caracteres: con la cabecera y los datos tiene que caber. */
export const FEEDBACK_MAX = 750;
export const COPIED_TEXT = t('shell.fbCopiado');
export const EMPTY_TEXT = t('shell.fbVacio');
export const MANUAL_TEXT = t('shell.fbManual');

const BROWSERS = [
  ['Navegador de Instagram', /Instagram/], // i18n-ok: va en el mensaje
  ['Navegador de Facebook', /FBAN|FBAV|FB_IAB/], // i18n-ok: va en el mensaje
  ['Navegador de TikTok', /TikTok|musical_ly/i], // i18n-ok: va en el mensaje
  ['Edge', /Edg(?:e|A|iOS)?\/(\d+)/],
  ['Opera', /(?:OPR|OPiOS)\/(\d+)/],
  ['Samsung Internet', /SamsungBrowser\/(\d+)/],
  ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/],
  ['Chrome', /(?:Chrome|CriOS)\/(\d+)/],
  ['Safari', /Version\/(\d+)[\d.]*.*Safari/],
  ['WebKit', /AppleWebKit\/(\d+)/],
];

const SYSTEMS = [
  ['iOS', /iPhone|iPad|iPod/],
  ['Android', /Android/],
  ['Windows', /Windows/],
  ['macOS', /Macintosh|Mac OS X/],
  ['Linux', /Linux|CrOS/],
];

/** «Chrome 120 · Android»: nombre y versión, sin el modelo del móvil ni el resto del user agent. */
export function browserLabel(ua = '', { maxTouchPoints = 0 } = {}) {
  let browser = 'desconocido'; // i18n-ok: va en el mensaje
  for (const [name, re] of BROWSERS) {
    const m = re.exec(ua);
    if (m) { browser = m[1] ? `${name} ${m[1]}` : name; break; }
  }
  let system = SYSTEMS.find(([, re]) => re.test(ua))?.[0];
  if (system === 'macOS' && maxTouchPoints > 1) system = 'iOS'; // el iPad se presenta como Mac
  return system ? `${browser} · ${system}` : browser;
}

const two = (n) => String(n).padStart(2, '0');

/** «28/12/2026 21:30», en la hora del dispositivo. */
export function feedbackDate(date) {
  return `${two(date.getDate())}/${two(date.getMonth() + 1)}/${date.getFullYear()} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

/** El mensaje exacto que se enseña y se copia. Los datos técnicos solo van en los fallos. */
export function feedbackMessage({ kind, text, version, desktop, browser, date }) {
  const body = String(text || '').trim().slice(0, FEEDBACK_MAX);
  const head = `[${FEEDBACK_KINDS[kind] ?? FEEDBACK_KINDS.idea}] Hortelano's Daily`;
  if (kind !== 'bug') return `${head}\n${body}`;
  return [
    head,
    body,
    '',
    `Versión: ${version || 'desconocida'}`, // i18n-ok: va en el mensaje
    `Desde: ${desktop ? 'escritorio' : 'web'}`, // i18n-ok: va en el mensaje
    `Navegador: ${browser}`, // i18n-ok: va en el mensaje
    `Fecha: ${feedbackDate(date)}`, // i18n-ok: va en el mensaje
  ].join('\n');
}

/**
 * Copia `text`: primero con el portapapeles del navegador y, si no deja (algunos navegadores
 * integrados), con el método antiguo `legacyCopy`. Devuelve si se copió.
 */
export async function copyText(text, { clipboard, legacyCopy } = {}) {
  try {
    if (typeof clipboard?.writeText === 'function') {
      await clipboard.writeText(text);
      return true;
    }
  } catch { /* se prueba el otro método */ }
  try { return legacyCopy?.() === true; } catch { return false; }
}
