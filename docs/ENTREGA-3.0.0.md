# Entrega 3.0.0: historial, Hall of Fame, tarjeta, Pokédex, logros y exportar/importar

Preparada, **sin publicar**: ni push, ni petición de cambios abierta, ni release, ni content packs. Rama `launcher-local/historial`, lista para una petición de cambios hacia `main` (la descripción de abajo sirve de cuerpo).

## Subida de versión: 2.5.9 → 3.0.0

Javier eligió 3.0.0 (la propuesta inicial era 2.6.0, porque no cambia el protocolo de las ROM). La comparación de versiones del launcher es semver normal (`is_newer` en `src-tauri/src/updates.rs`): la 3.0.0 se detecta como más nueva que cualquier 2.x. **Cambiados a 3.0.0 el 13/12/2026, después de la prueba a mano de Javier**, en los mismos siete sitios que en la 2.5.9 (commit `1d880cb`):

| Archivo | Campo |
|---|---|
| `package.json` | `version` |
| `package-lock.json` | `version` (2 veces) |
| `src-tauri/Cargo.toml` | `version` |
| `src-tauri/Cargo.lock` | paquete `hortelanos-daily` |
| `src-tauri/tauri.conf.json` | `version` |
| `catalog/catalog.json` | `launcher.version` |

Las notas para el modal «Novedades» ya están en `docs/launcher-releases/3.0.0.md`, que es lo que usa el workflow para esa versión. Siguen `docs/RELEASE_NOTES.md`: el modal solo enseña la sección «Novedades», así que los avisos van dentro de ella.

## ¿Hay que publicar algo del launcher antes de un content pack?

**No.** La regla de `docs/CONTENT_RELEASES.md` («Orden si cambia el protocolo ROM») y `docs/PROTOCOL.md` solo obliga a publicar primero el launcher cuando un pack usa un `protocolId` nuevo. Esta entrega no cambia ningún protocolo ni ningún pack, y no exige pack nuevo: el launcher 3.0.0 funciona con los packs publicados (Red 0.2.2, Gold 0.1.17, Steven 0.1.11, Cintia 0.1.3).

Recomendación que no es del protocolo: si sale un pack nuevo de **Steven o Cintia**, conviene publicar antes un launcher con la tabla de nombres de esa ROM (va por SHA-256) y, si cambia el decomp, con sus sprites. Sin eso, los días nuevos se guardan bien (ids y hash de la ROM) pero salen sin nombres en español hasta que llegue la tabla. Con Red y Gold, repetir `verify-names-es.py` y `verify-team-preview.mjs`. Todo ello está en `docs/CONTENT_RELEASES.md`.

## Descripción del cambio (para revisar)

**Qué añade.** Todo es local: no toca el servidor, Cloudflare, el ranking, `games/*`, las ROM ni los packs.

- **Historial por día** (`runner/history*.js`): resultado, equipo leído del emulador al empezar el combate (con lectura de respaldo al final), «DÍA N» y racha, por juego. Esquema v2: solo ids, nivel, personalidad, id de entrenador, shiny y hash de la ROM; nombre e imagen se calculan al mostrar. Migra v1 sin perder datos. Se guarda en localStorage y en disco con el mismo mecanismo que las stats; no cambia `stats.rs`.
- **Nombres en español de España** de especies, objetos y movimientos, sacados de las propias ROM (`runner/names-es-data.js`).
- **Sprites frontales** extraídos de los decomp de cada pack, con variantes calculadas: sexo, Spinda, Unown y shiny (`runner/sprites/front/`).
- **Hall of Fame** (solo victorias), con la ficha de cada equipo, la sala del Hall of Fame de cada juego de fondo y el entrenador derrotado.
- **Tarjeta para compartir** (solo victorias) de 1080×1920 en canvas, pixel art a escala entera, con el sello del logo y la firma `@ELHORTELANOO`. Se abre sola al ganar y se guarda como PNG en Descargas.
- **Pokédex del daily y rachas.** La racha actual sale de los contadores; las mejores, del historial, marcando «desde [fecha]».
- **Logros:** primer intento, y completar todos los dailies, con el total sacado del catálogo.
- **Turnos y PS finales de cada victoria** (`runner/battle-end.js`), guardados en el día (`final`) sin usarse aún en la interfaz: base para el logro «sin perder ningún Pokémon», los turnos en la tarjeta y un ranking por rapidez. Comprobado con victorias reales en los cuatro dailies (`docs/PLAN-HISTORIAL.md`, sección 12).
- **Variante del rival** (`runner/rival-variant.js`): qué equipo de CINTIA (DP, Platino o el nuevo) o qué compañero de STEVEN (AURA o BLASCO) tocó cada día, leído de la RAM por el equipo entero y guardado en el día (`rival`). Comprobado con partidas reales de todas las variantes (`docs/PLAN-HISTORIAL.md`, sección 13). Cada logro lleva una clave estable. Con cada pack nuevo de Cintia o Steven hay que añadir su tabla (`docs/CONTENT_RELEASES.md`); sin ella, los días nuevos salen sin sello.
- **Sello del rival** (`runner/rival-stamp.js`, fase B): dibujo en miniatura de la variante, con imágenes extraídas de las ROM. Va en la tarjeta (arriba a la derecha, girado y desgastado, solo si cabe junto al cartel «DÍA N») y en cada entrada del Hall of Fame que tenga el dato. Red y Gold no llevan. Los días guardados antes de esta función no tienen variante y salen sin sello. Si el sello falla al dibujarse, la tarjeta sale igual, sin él. Tests: `scripts/test-rival-stamp.mjs`.
- **Exportar e importar el progreso** (JSON versionado): resumen, confirmación, copia de seguridad y deshacer. El identificador de dispositivo (credencial del ranking) no se exporta; el @ importado se muestra pero no se activa.

**Revisiones.** Tres revisiones con ojos nuevos (subagentes): todo lo que encontraron está arreglado con test, y cada arreglo se rompió a propósito para ver fallar su test. Detalle en `docs/PLAN-HISTORIAL.md`, secciones 8, 10 y 11.

**Tests.** `npm test` pasa entero salvo `verify`, que falla en Windows desde antes de esta rama. `verify` pasa en WSL: Gold y Red OK; Steven y Cintia, SKIP por `awaiting-content-pack`, como siempre. Hay tests nuevos para los cuatro dailies y para un daily inventado; `scripts/test-dev-hooks.mjs` construye el paquete y comprueba que no lleva el gancho de la victoria simulada.

**Tamaño.** Unos 2.100 archivos nuevos, casi todos sprites PNG (el instalador crece algo más de 1 MB).

**Riesgos y lo que no está verificado:**

- La prueba a mano en la app de escritorio la hizo Javier el 13/12 y fue bien (importar, deshacer, Hall of Fame, Pokédex, logros, tarjetas, Guardar PNG, exportar, reinicio). **No incluía turnos y PS**, que se añadieron después: esos se comprobaron en Chrome con victorias reales, no en la app de escritorio.
- Turnos y PS: los turnos dependen de una tabla de direcciones por ROM (`BATTLE_RESULTS_BY_ROM`). Con cualquier pack nuevo esos días se guardan sin turnos hasta añadir su dirección o que el pack traiga `gBattleResults` en sus símbolos (`docs/CONTENT_RELEASES.md`). Las victorias de prueba se lograron bajando en la RAM los PS y el ataque de los rivales; la lectura no depende de eso, pero ninguna fue una partida «normal» de principio a fin.
- Turnos y PS: en Steven y Cintia el launcher cierra el emulador 1 s después de que el juego termine; la lectura tarda unos 150 ms y en la prueba de Steven entró de sobra, pero en un PC muy lento podría quedarse sin leer (el día se guarda igual, sin `final`).
- Las salas de Oro y Esmeralda no se han comparado con los juegos originales. La de Platino es una captura con tres personajes en el centro.
- Hembra, Unown y Spinda no se han comparado con una captura del juego; el shiny sí.
- Dos ventanas abiertas a la vez durante una importación: no hay bloqueo entre ventanas (está en el plan).
- Si el archivo en disco se daña, la copia en disco del historial deja de actualizarse, con aviso en consola. El arreglo exige tocar `stats.rs`, que está pendiente.

## Prueba a mano en el PC de Javier (versión de depuración)

La versión de depuración es `src-tauri\target\debug\hortelanos-daily.exe`. Tiene sus datos aparte, en `%APPDATA%\dev.unais.hortelanos-daily.debug` y `%LOCALAPPDATA%\dev.unais.hortelanos-daily.debug`. Lleva copias de tus packs del 13/12/2026 y empieza sin stats ni historial. Los datos de depuración anteriores quedaron apartados en `…debug-antes-20261213`, sin borrar.

**Antes de nada: en la versión de depuración no pongas tu @.** Al ganar, el launcher te pregunta tu @ de Instagram para el ranking. Pulsa **Cancelar**. La versión de depuración cuenta como un PC nuevo para el servidor del ranking: con tu @ intentaría darlo de alta desde otro dispositivo. Cancelando no se envía nada. Por eso la tarjeta solo llevará la firma `@ELHORTELANOO`.

1. **Daily Red.** Juega el daily de hoy hasta el final.
   - Si ganas, al volver al menú se abre sola la tarjeta. Comprueba:
     - el cartel «DÍA 1»;
     - «DAILY RED», «VICTORIA CONTRA RED», la fecha, el dibujo de RED y la sala de fondo;
     - tus seis Pokémon con su nombre y su nivel;
     - «RACHA DE DÍAS: 1»;
     - el sello y `@ELHORTELANOO` abajo a la derecha.
   - en Steven y Cintia, el sello del rival arriba a la derecha, sin tapar «DÍA N».
   - Pulsa **Guardar PNG** y mira que la imagen está en Descargas y se ve igual.
   - Si pierdes, no debe salir ninguna tarjeta: es lo correcto. Para probar la tarjeta hace falta ganar en algún juego.
2. **Daily Gold** y **Daily Steven**: lo mismo. En Steven, el entrenador de la tarjeta es STEVEN aunque el combate sea doble.
3. **Hall of Fame · Pokédex · Logros** (botón del menú):
   - Hall of Fame: una pestaña por juego, con tus victorias de hoy, la etiqueta «1.ª VICTORIA CONTRA …» y la sala de fondo. Al pulsar una victoria se abre la ficha con objeto y movimientos. El botón de la tarjeta de la ficha también la abre.
   - Pokédex: tus especies y las rachas, con el aviso de «desde».
   - Logros: «Ganar al primer intento» marcado en los jefes que hayas ganado hoy, y «Completar todos los dailies» con su recuento.
4. **Exportar** (pestaña de estadísticas del menú, botón «Exportar»): el selector de archivos de Windows debe abrirse; guarda el JSON. Ábrelo con el Bloc de notas: no debe salir ningún identificador de dispositivo.
5. **Importar**:
   - Juega o pierde un daily más (por ejemplo, Cintia) para que haya diferencias, e importa el JSON del paso 4 con el selector.
   - Lee el resumen: días que se añaden, conflictos y avisos. Confirma.
   - Comprueba que no se ha perdido el día de Cintia.
   - Prueba **Deshacer** y comprueba que todo queda como antes de importar.
6. Cierra y vuelve a abrir la versión de depuración: todo debe seguir ahí, porque se lee también de la copia en disco.

Pásame:
- lo que no cuadre, con una captura;
- el PNG guardado de una tarjeta;
- si el selector de archivos se abrió bien al exportar y al importar.

## Plan de publicación seguro

Todo lo de esta sección se ha leído en el código del repo: `.github/workflows/release-launcher.yml`, `src-tauri/src/updates.rs`, `src-tauri/src/portable.rs` y `src-tauri/tauri.conf.json`. Lo que no se puede comprobar desde aquí va marcado.

### Qué hace el workflow `release-launcher.yml`

**Cuándo arranca:**
- al subir una etiqueta `v*`, por ejemplo `v3.0.0`;
- o a mano, con «Run workflow» (`workflow_dispatch`).

**Pasos:**
1. **`verify`** (Ubuntu): ejecuta `scripts/verify-protocol.sh` con los cuatro juegos. Steven y Cintia salen como SKIP porque en el repo son `awaiting-content-pack`; es lo normal.
2. **`build`**, en cuatro máquinas: macOS Apple Silicon, macOS Intel (compilado en cruzado), Ubuntu 22.04 y Windows.
   - **Comprobaciones previas:**
     - Con etiqueta, comprueba que la etiqueta sea exactamente `v` + la `version` de `package.json`. Si no lo es, falla.
     - Lee las notas de `docs/launcher-releases/<versión>.md`. Si el archivo no existe, falla.
   - **Construcción:** `tauri-action` construye y firma los paquetes del actualizador con `TAURI_SIGNING_PRIVATE_KEY` y su contraseña, y crea o completa una release **en borrador** (`releaseDraft: true`) con las notas y `latest.json` (`includeUpdaterJson: true`).
   - **macOS:** comprueba la firma ad-hoc de la app.
   - **Windows:** monta el ZIP portable (`Hortelanos.Daily_<versión>_x64-portable.zip`, con `portable.txt` dentro), lo firma con la misma clave (`.zip.sig`), escribe `portable.json` (versión, URL del ZIP en esa etiqueta y firma) y sube los tres a la release.
3. **`checksums`** (solo con etiqueta): descarga los archivos de la release y sube `SHA256SUMS` y `catalog.json`.

**Lanzado a mano en lugar de con etiqueta:** la release queda en borrador con la etiqueta `dev-<sha del commit>` y no se ejecuta `checksums`. Sirve para un ensayo, pero la URL de `portable.json` apunta a esa etiqueta `dev-…`: **no se debe publicar nunca un borrador `dev-…`**.

**Permisos:** `contents: write` con el `GITHUB_TOKEN` del propio workflow. No hace falta ningún token personal.

### Secretos necesarios y cómo comprobarlos

- **Qué secretos usa:** `TAURI_SIGNING_PRIVATE_KEY` y `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, en `unaisdev/hortelanos-daily`. La clave pública que los comprueba ya está en `tauri.conf.json` (`plugins.updater.pubkey`) y dentro del ejecutable para el portable.
- **Cómo ver que existen:**
  - en GitHub, en *Settings → Secrets and variables → Actions* del repo (hace falta ser administrador);
  - o con `gh secret list -R unaisdev/hortelanos-daily` (también exige permisos de administrador).
  - GitHub nunca enseña su valor.
- **No se puede comprobar desde aquí** si existen, ni si la clave coincide con la `pubkey` publicada, ni si tu cuenta puede lanzar el workflow o subir etiquetas. **Confírmalo con isDev.**
- **Prueba indirecta:** el último release (v2.5.9) se actualizó bien en tu PC, así que la clave estaba puesta entonces.
- **Si la clave no coincidiera:** los launchers ya instalados rechazarían la actualización por firma inválida. No se rompería nada, pero no se actualizarían.

### Orden de publicación, con pre-release primero

1. **Fusionar con `main`** la rama `launcher-local/historial` (petición de cambios revisada) y bajar `main` en local.
2. **Comprobar en `main`:**
   - `npm test`, con `verify` en WSL;
   - que `package.json`, `tauri.conf.json`, `Cargo.toml` y `catalog/catalog.json` dicen 3.0.0;
   - que existe `docs/launcher-releases/3.0.0.md`.
3. **Subir la etiqueta:** `git tag v3.0.0` en el commit de `main` y `git push origin v3.0.0`. Arranca el workflow.
4. **Esperar a que termine en verde** (pestaña *Actions*). Si falla una plataforma, la release se queda en borrador con lo que haya salido. Se borra el borrador y la etiqueta, se arregla y se repite.
5. **Revisar el borrador** (pestaña *Releases*). Debe tener:
   - **Windows:** instalador `…_x64-setup.exe` con su `.sig` (y `.msi` con su `.sig` si se genera), y el ZIP portable `Hortelanos.Daily_3.0.0_x64-portable.zip` con su `.zip.sig`;
   - **`portable.json`:** su `version` debe ser `3.0.0` y su `url` debe acabar en `/download/v3.0.0/Hortelanos.Daily_3.0.0_x64-portable.zip`;
   - **`latest.json`:** `version` 3.0.0 y una entrada por plataforma con su `signature`, sin ninguna vacía;
   - **macOS:** `.dmg` para Apple Silicon y para Intel, y `.app.tar.gz` con sus `.sig`;
   - **Linux:** `.AppImage` con su `.sig` y `.deb`;
   - **`SHA256SUMS` y `catalog.json`:** `catalog.json` debe decir 3.0.0;
   - **El cuerpo:** las notas de `docs/launcher-releases/3.0.0.md`.
6. **Publicar el borrador como pre-release** (casilla «Set as a pre-release»). La API `releases/latest` no devuelve pre-releases, así que ningún jugador la ve todavía.
7. **Probar la pre-release a mano:**
   - Descarga el ZIP portable, descomprímelo en una carpeta nueva y ábrelo. Debe decir 3.0.0 y funcionar con los cuatro dailies.
   - Si puedes, instala también el `setup.exe` en una cuenta o PC de prueba.
   - Comprueba que `SHA256SUMS` cuadra con el ZIP descargado.
8. **Marcarla como última:** quitar «pre-release» y marcar «Set as the latest release». Desde ese momento, los launchers ≥ 2.4.x la ven y ofrecen el botón.
9. **Comprobar una actualización real:**
   - Con una copia del portable 2.5.9 abierta debe salir «Actualizar launcher a 3.0.0 y reiniciar».
   - Al pulsarlo, se reinicia ya en 3.0.0 conservando stats e historial.
   - Haz lo mismo con una instalación 2.5.9.
   - **Este paso solo se puede hacer cuando la 3.0.0 ya es la última** (ver abajo), así que en ese momento ya la están recibiendo los jugadores. Por eso conviene hacer los pasos 8 y 9 seguidos y a una hora de pocos jugadores, que no sea justo alrededor de la medianoche en la que cambia el daily, y no publicar hasta tener tiempo de vigilar la primera hora.

**Lo que no se puede probar antes del paso 8:** el botón de actualizar de verdad. Tanto el actualizador del instalador (`…/releases/latest/download/latest.json`) como el del portable (`…/releases/latest/download/portable.json`) leen solo la release marcada como última. Mientras es pre-release, solo se puede probar instalando a mano.

**Si algo va mal después del paso 8, la salida es una 3.0.1, no volver a la 2.5.9.**

- **Volver a marcar la 2.5.9 como última solo frena a quien aún no se ha actualizado:** deja de ver el botón. A quien ya tiene la 3.0.0 no le baja de versión, porque el actualizador solo ofrece versiones más nuevas que la instalada.
- **Bajar a mano a la 2.5.9 tampoco es una salida para los jugadores:** la 2.5.9 no conoce el historial, así que no enseña nada de lo guardado (Hall of Fame, Pokédex, logros, tarjetas). No lo borra, pero mientras se juegue con ella los días nuevos se registran solo en las stats y no en el historial, y esos días quedarían sin equipo para siempre.
- **Por tanto:** si el fallo es grave, marcar la 2.5.9 como última solo sirve para parar la propagación mientras se prepara una **3.0.1** con el arreglo, que es la que llega a todos con el botón de actualizar (tanto a los de 3.0.0 como a los de 2.5.x).

### Qué ve un jugador con una versión antigua

Todas las versiones del launcher consultan la última release (`check_launcher_update`, desde la primera versión de escritorio):

| Versión instalada | Qué ve |
|---|---|
| Instalador ≥ 2.4.0 | Botón «Actualizar launcher a 3.0.0 y reiniciar»: un clic, descarga, comprueba la firma y reinicia (`tauri-plugin-updater`, `latest.json`). |
| Portable de Windows ≥ 2.4.2 | El mismo botón, con su propio actualizador (`portable.json`): sustituye la carpeta y reinicia. |
| Instalador < 2.4.0 o portable < 2.4.2 | Aviso de que hay versión nueva con enlace a GitHub. Tiene que descargarla e instalarla a mano. |

No se sabe qué versiones tienen los jugadores: el launcher no lo envía a ningún sitio. Por eso conviene decir en la publicación que quien no vea el botón descargue la versión nueva a mano.
