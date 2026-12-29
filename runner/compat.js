import { hasProtocolAdapter } from './protocols/index.js';
import { t } from '../shared/i18n.js';

async function loadCatalog() {
  const response = await fetch(new URL('../catalog/catalog.json', import.meta.url));
  if (!response.ok) throw new Error(t('runner.noCatalog'));
  return response.json();
}

/** Entrada de un juego en el catálogo, o null si no está o no se puede leer. */
export async function getCatalogGame(gameId) {
  try {
    return (await loadCatalog()).games?.find((g) => g.id === gameId) ?? null;
  } catch { return null; }
}

export async function getLauncherVersion() {
  const { launcher } = await loadCatalog();
  if (!launcher?.version) throw new Error(t('runner.noLauncherVersion'));
  return launcher.version;
}

/** Semver simple a-b: -1 si a<b, 0 igual, 1 si a>b */
export function compareSemver(a, b) {
  const pa = String(a).split('.').map((n) => Number(n) || 0);
  const pb = String(b).split('.').map((n) => Number(n) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da < db) return -1;
    if (da > db) return 1;
  }
  return 0;
}

/**
 * Valida manifest antes de jugar.
 * @returns {{ ok: true } | { ok: false, code: string, message: string }}
 */
export function checkGameCompat(manifest, launcherVersion) {
  if (!manifest?.protocolId) {
    return { ok: false, code: 'no-protocol', message: t('runner.noProtocolId') };
  }
  if (!hasProtocolAdapter(manifest.protocolId)) {
    return {
      ok: false,
      code: 'unknown-protocol',
      message: t('runner.unknownProtocol', { protocol: manifest.protocolId }),
    };
  }
  const min = manifest.compat?.minLauncherVersion;
  if (min && compareSemver(launcherVersion, min) < 0) {
    return {
      ok: false,
      code: 'launcher-too-old',
      message: t('runner.launcherTooOld', { min, version: launcherVersion }),
    };
  }
  if (manifest.status === 'awaiting-content-pack') {
    return {
      ok: false,
      code: 'no-content',
      message: manifest.notes || t('runner.noRom'),
    };
  }
  return { ok: true };
}
