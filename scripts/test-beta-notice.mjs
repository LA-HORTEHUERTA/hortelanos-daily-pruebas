// Aviso BETA del lanzador: texto exacto, primero en el bloque de créditos, etiqueta junto al logo y
// nombres de la app sin tocar (manifest, título de la pantalla de inicio).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const html = read('shell/index.html');
const css = read('shell/style.css');
const manifest = JSON.parse(read('manifest.webmanifest'));

let ok = 0;
function test(name, fn) { fn(); ok += 1; console.log(`  ok  ${name}`); }

const TITLE = 'Estamos en beta';
const COPY = 'Puede haber fallos y cambios. Si ves algo raro o tienes una idea, cuéntamela.';
const foot = html.slice(html.indexOf('<footer class="site-foot">'), html.indexOf('</footer>'));

test('aviso: título y texto exactos', () => {
  assert.ok(new RegExp(`<h3 class="beta-notice-title"[^>]*>${TITLE}</h3>`).test(foot));
  assert.ok(new RegExp(`<p class="beta-notice-copy"[^>]*>${COPY.replaceAll('.', '\\.')}</p>`).test(foot));
});
test('aviso: después del texto, el botón «Escribir a Hortelano» que abre el buzón', () => {
  assert.ok(/<button type="button" class="beta-notice-button" id="feedback-open"[^>]*aria-controls="feedback-modal">Escribir a Hortelano<\/button>/.test(foot));
  assert.ok(html.includes('<dialog class="help-modal ig-onboard-modal feedback-modal" id="feedback-modal"'));
  assert.ok(foot.indexOf('beta-notice-copy') < foot.indexOf('beta-notice-button'));
  assert.ok(foot.indexOf('beta-notice-button') < foot.indexOf('dev-credit'));
});
test('css: el botón del aviso mide 44 px como mínimo', () => {
  assert.ok(/\.beta-notice-button \{[^}]*min-height: 44px/.test(css));
});
test('aviso: va el primero del bloque de créditos, antes de «Desarrollado por» y del © ', () => {
  const at = (s) => foot.indexOf(s);
  assert.ok(at('beta-notice') > -1);
  assert.ok(at('beta-notice') < at('dev-credit'));
  assert.ok(at('beta-notice') < at('class="credits"'));
  assert.ok(foot.includes('Fan project — not Nintendo.'), 'el aviso de proyecto no oficial sigue');
});
test('aviso: dice «dispositivo» o nada de «PC»', () => {
  const notice = foot.slice(foot.indexOf('beta-notice'), foot.indexOf('dev-credit'));
  assert.ok(!/\bPC\b/.test(notice));
});
test('etiqueta BETA: dentro de la caja del logo, justo después de la imagen', () => {
  const box = html.slice(html.indexOf('<div class="brand-logo-box">'), html.indexOf('<p class="love">'));
  assert.ok(box.includes('<img class="brand-logo"'));
  assert.ok(box.indexOf('class="brand-logo"') < box.indexOf('class="beta-badge"'));
  assert.ok(/<span class="beta-badge"[^>]*>BETA<\/span>/.test(box));
});
test('nombres de la app sin tocar: manifest, título y título de la pantalla de inicio', () => {
  assert.equal(manifest.name, "Hortelano's Daily");
  assert.equal(manifest.short_name, 'Hortelano Daily');
  assert.ok(html.includes('<meta name="apple-mobile-web-app-title" content="Hortelano Daily">'));
  assert.ok(html.includes("<title>Hortelano's Daily</title>"));
});
test('css: la caja del logo manda en el tamaño y la etiqueta cuelga del borde, sin ocupar sitio', () => {
  assert.ok(/\.brand-logo-box \{[^}]*position: relative/.test(css));
  assert.ok(/\.beta-badge \{[^}]*position: absolute/.test(css));
  assert.ok(/\.beta-badge \{[^}]*pointer-events: none/.test(css));
  // móvil vertical y horizontal: el tamaño se fija en la caja, no en la imagen
  assert.ok(/\.brand-logo-box \{\s*order: 1;[^}]*width: 64px/.test(css));
  assert.ok(/\.brand-logo-box \{ width: 48px; \}/.test(css));
});
test('css: letra del aviso legible (14 px o más) y que el texto largo parta línea', () => {
  assert.ok(/\.beta-notice-title \{[^}]*font-size: 18px/.test(css));
  assert.ok(/\.beta-notice-copy \{[^}]*font-size: 14px/.test(css));
  assert.ok(/\.beta-notice \{[^}]*max-width: min\(100%, 42ch\)/.test(css));
});

console.log(`beta-notice: ${ok} ok`);
