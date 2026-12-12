# Entrega 2.6.0: historial, Hall of Fame, tarjeta, Pokédex, logros y exportar/importar

Preparada, **sin publicar**: ni push, ni release, ni content packs. Rama `launcher-local/historial`.

## Subida de versión propuesta: 2.5.9 → 2.6.0

Son funciones nuevas para el jugador sin cambiar el protocolo de las ROM, así que es una versión menor y no de parche. Los números aún no se han cambiado. Al aprobarla, se cambian los mismos siete sitios que en la 2.5.9 (commit `1d880cb`):

| Archivo | Campo |
|---|---|
| `package.json` | `version` |
| `package-lock.json` | `version` (2 veces) |
| `src-tauri/Cargo.toml` | `version` |
| `src-tauri/Cargo.lock` | paquete `hortelanos-daily` |
| `src-tauri/tauri.conf.json` | `version` |
| `catalog/catalog.json` | `launcher.version` |

Las notas para el modal «Novedades» ya están en `docs/launcher-releases/2.6.0.md`, que es lo que usa el workflow para esa versión. Siguen `docs/RELEASE_NOTES.md`: el modal solo enseña la sección «Novedades», así que los avisos van dentro de ella.

## ¿Hay que publicar algo del launcher antes de un content pack?

**No.** La regla de `docs/CONTENT_RELEASES.md` («Orden si cambia el protocolo ROM») y `docs/PROTOCOL.md` solo obliga a publicar primero el launcher cuando un pack usa un `protocolId` nuevo. Esta entrega no cambia ningún protocolo ni ningún pack, y no exige pack nuevo: el launcher 2.6.0 funciona con los packs publicados (Red 0.2.2, Gold 0.1.17, Steven 0.1.11, Cintia 0.1.3).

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
- **Exportar e importar el progreso** (JSON versionado): resumen, confirmación, copia de seguridad y deshacer. El identificador de dispositivo (credencial del ranking) no se exporta; el @ importado se muestra pero no se activa.

**Revisiones.** Tres revisiones con ojos nuevos (subagentes): todo lo que encontraron está arreglado con test, y cada arreglo se rompió a propósito para ver fallar su test. Detalle en `docs/PLAN-HISTORIAL.md`, secciones 8, 10 y 11.

**Tests.** `npm test` pasa entero salvo `verify`, que falla en Windows desde antes de esta rama. `verify` pasa en WSL: Gold y Red OK; Steven y Cintia, SKIP por `awaiting-content-pack`, como siempre. Hay tests nuevos para los cuatro dailies y para un daily inventado; `scripts/test-dev-hooks.mjs` construye el paquete y comprueba que no lleva el gancho de la victoria simulada.

**Tamaño.** Unos 2.100 archivos nuevos, casi todos sprites PNG (el instalador crece algo más de 1 MB).

**Riesgos y lo que no está verificado:**

- La prueba a mano en la app de escritorio. Ver abajo.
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
