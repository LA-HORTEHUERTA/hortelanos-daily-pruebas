// Textos del menú que cambian en táctil: «PC» pasa a «dispositivo» (el móvil no es un PC).
// Solo cambia lo que se ve; claves internas y formato del archivo de exportación no se tocan.
import { t } from '../shared/i18n.js';

export function deviceText(text, touch) {
  return touch ? String(text).replace(/\bPC\b/g, t('shell.dispositivo')) : text;
}
