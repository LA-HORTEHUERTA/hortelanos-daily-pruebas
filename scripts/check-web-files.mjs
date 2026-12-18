// Comprueba que lo imprescindible para servir la web desde GitHub Pages esta en la raiz:
// index.html, sw.js y .nojekyll, y que cada juego del catalogo tiene su manifiesto y su ROM.
// Es rapido (sin npm ci ni compilar) y es el job `web-files` de verify.yml.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const errors = [];
for (const f of ['index.html', 'sw.js', '.nojekyll', 'manifest.webmanifest', 'catalog/catalog.json']) {
  if (!existsSync(join(ROOT, f))) errors.push(`Falta ${f} en la raiz.`);
}
if (existsSync(join(ROOT, 'sw.js')) && !/self\.addEventListener\(\s*['"]fetch['"]/.test(readFileSync(join(ROOT, 'sw.js'), 'utf8'))) {
  errors.push('sw.js no registra ningun listener de fetch.');
}
if (existsSync(join(ROOT, 'catalog/catalog.json'))) {
  const catalog = JSON.parse(readFileSync(join(ROOT, 'catalog/catalog.json'), 'utf8'));
  for (const g of catalog.games) {
    const mp = join(ROOT, g.packPath, 'game.manifest.json');
    if (!existsSync(mp)) { errors.push(`${g.id}: falta ${g.packPath}/game.manifest.json.`); continue; }
    const m = JSON.parse(readFileSync(mp, 'utf8'));
    if (m.contentVersion !== g.contentVersion) errors.push(`${g.id}: contentVersion del manifiesto (${m.contentVersion}) no es el del catalogo (${g.contentVersion}).`);
    if (!existsSync(join(ROOT, g.packPath, m.rom?.path ?? '__sin_rom__'))) errors.push(`${g.id}: falta la ROM ${m.rom?.path}.`);
  }
  for (const f of ['runner/vendor/mgba_libretro.js', 'runner/vendor/mgba_libretro.wasm']) {
    if (!existsSync(join(ROOT, f))) errors.push(`Falta ${f} (el service worker lo guarda para jugar sin conexion).`);
  }
}
if (errors.length) { for (const e of errors) console.error(`  FALLO ${e}`); process.exit(1); }
console.log('web-files: index.html, sw.js, .nojekyll, manifiestos, ROMs y nucleo del emulador, bien.');
