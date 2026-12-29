// Piezas comunes de las pruebas del cambio de ROM de Daily Red y Daily Gold (Rojo Fuego → expansión).
// El pack nuevo es inventado a propósito: su SHA no es el de ninguna ROM publicada ni de ensayo.
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const readJson = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));

export const MIXED_GAMES = ['dailyred', 'dailygold'];
/** Manifiesto y símbolos v1 congelados (la ROM de Rojo Fuego). */
export const oldPack = (id) => ({
  manifest: readJson(`tests/fixtures/pack-v1/${id}/game.manifest.json`),
  symbols: readJson(`tests/fixtures/pack-v1/${id}/archive/symbols.json`),
});

const NEW_VERSION = { dailyred: '0.3.0', dailygold: '0.2.0' };
const NEW_SHA = { dailyred: 'a1'.repeat(32), dailygold: 'b2'.repeat(32) };
export const NAMES_HASH = 'c3'.repeat(32);

/** Un pack v2 sobre la expansión, con la forma de los de hortelanos-rooms. */
export function newPack(id) {
  const old = oldPack(id).manifest;
  const manifest = {
    ...old,
    manifestVersion: 2,
    contentVersion: NEW_VERSION[id],
    modes: ['daily', 'lloron'],
    protocolId: 'dailymax-conf-v1+status-v1',
    rom: { path: 'rom/dailymaximo.gba.gz', configMagic: 'DAILYMAX-CONF-V1', statusMagic: 'DAILYMAX-STATUS1' },
    archive: { format: 'steven-expansion-v1', symbols: 'archive/symbols.json', names: 'archive/names-es.json', spriteSet: 'expansion-8fb02c6', speciesMax: 1572 },
    engine: { family: 'hol-expansion', gen: 3, base: '8fb02c6f' },
    battle: { turnCountOffset: 21, opponentParties: [1] },
    compat: { minLauncherVersion: '3.2.1', runnerAdapters: ['dailymax-conf-v1+status-v1'] },
  };
  const symbols = {
    format: 'steven-expansion-v1', romSha256: NEW_SHA[id],
    gPlayerParty: 0x03005000, gPlayerPartyCount: 0x03004ff0, gBattleResults: 0x03006000, gDailyMaxArchive: 0x03007000,
  };
  return { manifest, symbols };
}

/** Tabla de nombres de la expansión (la del pack de Steven, la misma que llevan los packs nuevos). */
export const expansionNames = () => readJson('games/dailysteven/archive/names-es.json');
