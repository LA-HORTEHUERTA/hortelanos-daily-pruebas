// Aviso «Añadir a pantalla de inicio» (solo táctil): una vez por dispositivo y nunca si ya está instalada.
// Aquí solo hay decisiones; el aviso lo pinta shell/app.js.

export const INSTALL_NOTICE_KEY = 'hortelano:install-notice';

const IN_APP = /(Instagram|FBAN|FBAV|FB_IAB|Line\/|MicroMessenger|Snapchat|TikTok|musical_ly)/i;

/** 'ios' | 'android' | null (otro sistema, o un navegador integrado que no puede instalar). */
export function installPlatform({ ua = '', platform = '', maxTouchPoints = 0 } = {}) {
  if (IN_APP.test(ua)) return null;
  if (/iPhone|iPad|iPod/.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return null;
}

/** ¿Se abrió ya como app instalada? */
export function isInstalled({ standaloneMedia = false, navigatorStandalone = false } = {}) {
  return Boolean(standaloneMedia) || navigatorStandalone === true;
}

/** Qué aviso enseñar: 'ios', 'android' o null (no enseñar nada). */
export function installNoticeToShow({ touch, installed, dismissed, platform }) {
  if (!touch || installed || dismissed) return null;
  return platform === 'ios' || platform === 'android' ? platform : null;
}

export const INSTALL_TEXT = {
  ios: 'Para tenerlo como app: toca Compartir y «Añadir a pantalla de inicio».',
  android: 'Para tenerlo como app: menú ⋮ → «Instalar aplicación» o «Añadir a pantalla de inicio».',
};
