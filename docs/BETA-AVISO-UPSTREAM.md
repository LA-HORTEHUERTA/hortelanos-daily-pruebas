# Aviso BETA: pendiente de aplicar en el lanzador original (upstream)

Cambio hecho en `web-pruebas-ux` (web, táctil y ratón). **El lanzador de escritorio usa los mismos archivos:**
`scripts/prepare-desktop-www.mjs` copia `shell/` a `desktop-www/`, que es el `frontendDist` de Tauri
(`src-tauri/tauri.conf.json`). Por tanto este cambio llega también a la app de escritorio cuando la web se
fusione con ella. **Falta aplicarlo en `unaisdev/hortelanos-daily` (no se ha tocado upstream).**

Qué hace:
- Bloque de créditos del menú (`.site-foot`): primero «HORTELANO'S DAILY · BETA TEST», la frase de fase beta y
  «¿Has encontrado un fallo? Escríbeme a @elhortelanoo.» (enlace a Instagram, pestaña nueva, 44 px en táctil).
- Etiqueta «BETA» colgando del borde inferior del logo, visible sin scroll en móvil (vertical y horizontal) y en escritorio.
- No cambia `name`, `short_name`, el título de la página ni el título de la pantalla de inicio.
- El tamaño del logo pasa de la imagen a su caja (`.brand-logo-box`); la imagen ocupa el 100 % de la caja.
- Test: `scripts/test-beta-notice.mjs` (`npm run test:beta`, encadenado en `test` y `test:web`).

Diff exacto (shell/index.html y shell/style.css):

```diff
diff --git a/shell/index.html b/shell/index.html
index c23f856..7cc319c 100644
--- a/shell/index.html
+++ b/shell/index.html
@@ -322,7 +322,15 @@
           </div>
           <div class="brand-row">
-            <img class="brand-logo" src="assets/logo-hortelano.png" width="308" height="320" alt="El Hortelano">
+            <div class="brand-logo-box">
+              <img class="brand-logo" src="assets/logo-hortelano.png" width="308" height="320" alt="El Hortelano">
+              <span class="beta-badge" id="beta-badge">BETA</span>
+            </div>
             <p class="love">Hecho con todo el corazón por Hortelano</p>
             <footer class="site-foot">
+              <p class="beta-notice" id="beta-notice">
+                <strong class="beta-notice-title">HORTELANO'S DAILY · BETA TEST</strong>
+                <span class="beta-notice-copy">El juego está en fase beta de desarrollo: puede haber fallos y cambios.</span>
+                <span class="beta-notice-report">¿Has encontrado un fallo? Escríbeme a <a class="beta-notice-link" href="https://www.instagram.com/elhortelanoo" target="_blank" rel="noopener noreferrer">@elhortelanoo</a>.</span>
+              </p>
               <p class="dev-credit">
                 Desarrollado por
diff --git a/shell/style.css b/shell/style.css
index 6d30fed..08a0af4 100644
--- a/shell/style.css
+++ b/shell/style.css
@@ -220,4 +220,31 @@ body {
 }
 
+.brand-logo-box {
+  position: relative;
+  display: block;
+  width: min(100%, 260px);
+}
+
+/* Etiqueta pequeña sobre el borde inferior del logo: visible sin scroll en cualquier pantalla. */
+.beta-badge {
+  position: absolute;
+  left: 50%;
+  bottom: -9px;
+  transform: translateX(-50%);
+  padding: 2px 7px;
+  font-size: 11px;
+  font-weight: 700;
+  line-height: 1.3;
+  letter-spacing: 0.12em;
+  white-space: nowrap;
+  color: #1a1100;
+  background: var(--amber);
+  border: 2px solid #0f0a00;
+  border-radius: 6px;
+  box-shadow: 0 2px 0 rgba(0, 0, 0, 0.45);
+  pointer-events: none;
+  user-select: none;
+}
+
 .brand-socials {
   position: relative;
@@ -1656,4 +1683,55 @@ body {
 }
 
+.beta-notice {
+  box-sizing: border-box;
+  display: flex;
+  flex-direction: column;
+  align-items: center;
+  gap: 3px;
+  max-width: min(100%, 42ch);
+  margin: 0;
+  padding: 8px 10px;
+  text-align: center;
+  background: rgba(255, 212, 92, 0.08);
+  border: 1px solid rgba(255, 212, 92, 0.55);
+  border-radius: 8px;
+}
+
+.beta-notice-title {
+  font-size: 13px;
+  font-weight: 700;
+  letter-spacing: 0.08em;
+  color: var(--amber);
+  text-shadow: 0 1px 0 #000;
+}
+
+.beta-notice-copy {
+  font-size: 12px;
+  line-height: 1.4;
+  color: #fff8e7;
+  text-shadow: 0 1px 0 #000;
+}
+
+.beta-notice-report {
+  font-size: 12px;
+  line-height: 1.4;
+  color: #fff8e7;
+  text-shadow: 0 1px 0 #000;
+}
+
+.beta-notice-link {
+  color: var(--amber);
+  font-weight: 700;
+  text-decoration: none;
+  border-bottom: 1px solid rgba(255, 212, 92, 0.45);
+}
+
+.beta-notice-link:hover,
+.beta-notice-link:focus-visible {
+  color: #fff;
+  border-bottom-color: #fff;
+  outline: none;
+}
+
 .dev-credit {
   margin: 2px 0 0;
@@ -2851,8 +2929,11 @@ body {
   .menu-head,
   .brand-row { display: contents; }
-  .brand-logo {
+  .brand-logo-box {
     order: 1;
     justify-self: center;
     width: 64px;
+  }
+  .brand-logo {
+    width: 100%;
     padding: 8px;
     border-radius: 10px;
@@ -2950,5 +3031,6 @@ body {
 @media (pointer: coarse) {
   .social { width: 44px; height: 44px; }
-  .dev-credit a {
+  .dev-credit a,
+  .beta-notice-link {
     display: inline-flex;
     align-items: center;
@@ -2976,5 +3058,6 @@ body {
 @media (pointer: coarse) and (orientation: landscape) {
   .menu-layout { width: min(100%, 760px); gap: 10px; }
-  .brand-logo { width: 48px; padding: 5px; }
+  .brand-logo-box { width: 48px; }
+  .brand-logo { width: 100%; padding: 5px; }
   .tagline { display: none; }
   .select-stage {
```
