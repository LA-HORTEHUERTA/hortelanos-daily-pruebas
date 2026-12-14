# Entrega 3.1.0: logros con sellos y aviso de ROM desconocida

La 3.0.1 es la última publicada. La 3.1.0 añade los logros de la PR #49 (rama `launcher-local/logros-3.1`, ya en `main`) y no cambia nada más. **Sin publicar: no hay etiqueta ni release hasta el OK de Javier.** Rama `launcher-local/entrega-3.1.0`.

## Subida de versión: 3.0.1 → 3.1.0

Es 3.1.0 y no 3.0.2 porque añade funciones sin cambiar el protocolo de las ROM. La comparación de versiones es semver normal (`is_newer` en `src-tauri/src/updates.rs`), así que 3.1.0 > 3.0.1. Cambiada en los mismos siete sitios que la 3.0.0 y la 3.0.1:
- `package.json`;
- `package-lock.json` (2 veces);
- `src-tauri/Cargo.toml`;
- `src-tauri/Cargo.lock` (paquete `hortelanos-daily`);
- `src-tauri/tauri.conf.json`;
- `catalog/catalog.json` (`launcher.version`).

Notas del modal: `docs/launcher-releases/3.1.0.md`. El modal enseña solo las notas de la versión a la que se actualiza, y la 3.0.1 lleva pocas horas publicada: muchos jugadores pasarán de 2.5.x directamente a 3.1.0. Por eso las notas llevan lo nuevo de la 3.1.0 y un párrafo final con el resumen de la 3.0 (Hall of Fame, tarjeta, Pokédex, sello, exportar e importar) para quien venga de 2.x.

## ¿Hace falta un content pack?

**No.** No cambia ningún protocolo ni ningún pack. Funciona con los publicados: Red 0.2.2, Gold 0.1.17, Steven 0.1.11 y Cintia 0.1.3, que están en las tablas de turnos y de variantes. Con cualquier pack nuevo hay que añadir sus tablas (`docs/CONTENT_RELEASES.md`). Si no se añaden, ahora sale el aviso de ROM desconocida en lugar de perder datos en silencio.

## Qué añade

Todo es local y de solo lectura del historial. No toca el servidor, el ranking, `games/*`, las ROM, los packs ni `stats.rs`.

- **25 familias de logros** (`runner/achievements.js`, tabla declarativa). Se calculan del historial cada vez que se abre la ventana y no se guarda nada. Las claves son estables (`familia:parámetros`, una por nivel, con el umbral dentro de la clave). Se mantienen `firstTry:<id>`, `complete` y `secret:<id>`. La lista completa está en `docs/logros-claves.md`: 116 claves con el catálogo actual. Todo es genérico por catálogo: un daily nuevo suma sus logros sin código, probado con 6 dailies.
- **Pantalla de sellos** (`runner/achievement-view.js` y la vista Logros de `shell/hall-of-fame-ui.js`):
  - Arriba, las tarjetas de siempre. Debajo, una rejilla con generales y una sección por daily.
  - Bloqueado en gris; conseguido a color, con su fecha y el marco de su nivel (bronce, plata u oro).
  - Los niveles ocultos salen como «???», sin número.
  - Barra hacia el siguiente nivel.
  - «Cuentan desde el 13/12» en Sin bajas y Por los pelos.
- **Iconos**: 20 sprites de objetos de pret/pokefirered (`scripts/extract-item-icons.py`, `runner/sprites/items/`), comprobados píxel a píxel contra las ROM de Red 0.2.2, Red 0.2.1 y Gold 0.1.17. Veterano usa la imagen del jefe y Todos los caminos el sello del rival.
- **Aviso «X nuevos»**: sale la primera vez que se abre la vista Logros, y solo si X > 0 y hay historial. Lo visto se acumula en `hortelano:achievements:seen` (localStorage). Es estado de la interfaz, no progreso. No se guarda si falta algún daily por leer.
- **Aviso de ROM desconocida** (`runner/rom-coverage.js`): en consola al cargar el juego, y en el Hall of Fame cuando una ROM instalada no está en las tablas de turnos o de variantes del rival. Antes, `final` y `rival` quedaban en null sin decir nada. Con una ROM desconocida los PS finales se siguen guardando; solo se pierden los turnos y la variante.
- Catálogo: Cintia `contentVersion` 0.1.3.

**Garantías, cada una con su test:**
- La variante oculta del rival nunca cuenta ni aparece: ni en textos, ni en contadores «x/y», ni en sellos.
- Nada premia perder ni habla de derrotas.
- Las rachas rotas no generan ningún mensaje.
- Las fechas de semanas y días festivos salen de la fecha del historial, nunca de la hora (`at`).

## Pruebas

- `npm run test:history`: 20 suites en verde, entre ellas `test-achievements` (89), `test-achievement-view` (31) y `test-rom-coverage` (10). Cada familia tiene una prueba de mutación.
- `cargo test`: 20 tests en verde.
- `verify`: falla en Windows desde antes (cmd no ejecuta el `.sh`). Pasa en WSL: Gold y Red OK; Steven y Cintia SKIP por `awaiting-content-pack`, como siempre.
- CI de la PR #49 en verde: `protocol`, `tauri-check` y `tauri-test-windows`.
- Una revisión con ojos nuevos (subagente sin contexto) cumple los cinco puntos (variante oculta, derrotas, dailies concretos, estado guardado, historial de solo lectura). Lo único que encontró, un re-aviso falso de «nuevos», está arreglado con test.
- Captura automática en Chrome con un historial inventado, incluida la segunda apertura sin aviso.

**Riesgos y lo que no está verificado:**
- **La prueba a mano en la app de escritorio está pendiente**: sobre todo, ganar un Daily Red con 0.2.2 y ver Sin bajas o Por los pelos.
- Los umbrales de la Pokédex (25/100/250 y 300 oculto) y de Compañero fiel (3/5/10) están calibrados con el tamaño del pool, no con partidas reales. Como forman parte de la clave, ya no se pueden cambiar.
- Los logros por turnos no están en esta versión: faltan datos reales para calibrarlos.
- El shiny de Red y Gold sigue sin contrastar con un shiny real. Ningún logro depende de él.

## Qué les pasa a los jugadores al actualizar

- **Nada se migra ni se escribe.** Stats, historial y ranking siguen igual.
- **Aviso «X nuevos».** La primera vez que abren la vista Logros (no al arrancar) ven «Logros calculados desde tu historial: X nuevos».
  - X incluye también los que ya veían en la 3.0.x («primer intento», «completar todos»), porque es la primera vez que se calculan todos.
  - Con historial pero sin ningún logro no sale aviso.
  - Al importar el progreso en otro PC, el aviso sale otra vez allí, porque la marca de vistos no se exporta.
- **Pocos logros al principio.** El historial existe desde la 3.0.1 (14/12), porque la 3.0.0 fue una pre-release que nadie tenía. La mayoría verá pocos logros y barras como Constancia 1/7. Quien venga de 2.5.x empieza con el historial vacío, así que no verá el aviso hasta conseguir su primer logro.
- **Sin bajas y Por los pelos** cuentan desde el 13/12, pero en la práctica desde el día en que cada jugador actualizó a 3.0.1, porque antes no se guardaban los PS finales.
- **Quien tenga el Red 0.2.1 del instalador** (si no pudo bajar el pack 0.2.2) verá el aviso de ROM desconocida al ganar en Red, y esas victorias quedarán sin turnos.

## Prueba a mano en el PC de Javier (versión de depuración)

La versión de depuración (`npm run desktop:dev`) usa `%APPDATA%\dev.unais.hortelanos-daily.debug`, que ya tiene los packs Red 0.2.2, Gold 0.1.17, Steven 0.1.11 y Cintia 0.1.3, pero no tiene datos. Para probar con tus datos sin tocar los de la app normal, con la app cerrada:

```powershell
Copy-Item "$env:APPDATA\dev.unais.hortelanos-daily\stats" "$env:APPDATA\dev.unais.hortelanos-daily.debug\stats" -Recurse
npm run desktop:dev
```

**En la versión de depuración no pongas tu @**: pulsa Cancelar, igual que en la 3.0.0.

1. **Hall of Fame → Logros, antes de jugar:**
   - Las tarjetas de siempre salen igual que antes.
   - La rejilla sale entera en gris.
   - No sale el aviso, porque no tienes ningún logro.
   - Barras: Constancia 3/7, Ni un día sin huerto 1/7, Cosecha 0/10, A la primera en todos 0/4. En cada daily, Pokédex 0/25 y Sin bajas 0/1 con «Cuentan desde el 13/12».
   - No salen Turrón y Poké Balls, Martes y 13, ni ningún «???» con número.
   - Hall of Fame y Pokédex se ven igual que antes.
2. **Gana el Daily Red de hoy y vuelve a Logros:**
   - Primera cosecha a color, con la fecha de hoy. Cosecha 1/10, Veterano de RED 1/10, En racha: RED 1/3 y Pokédex de RED 6/25.
   - Sin bajas: RED si no se debilita nadie. Por los pelos: RED si acabas con un solo Pokémon en pie y con ≤ 25 % de PS.
   - Noctámbulo si empiezas antes de las 05:00, Madrugador entre las 05:00 y las 08:59.
   - El aviso de logros nuevos sale una vez. Al cerrar y volver a abrir, ya no.
   - Si pierdes, no sale ningún mensaje de racha ni de derrota; solo sube Constancia.
3. **Al terminar**, opcional, borra la copia:

   ```powershell
   Remove-Item "$env:APPDATA\dev.unais.hortelanos-daily.debug\stats" -Recurse -Confirm:$false
   ```

## Publicación

Se siguen los pasos de `docs/ENTREGA-3.0.0.md` («Plan de publicación seguro»), cambiando 3.0.0 por 3.1.0:
1. Fusionar esta rama con `main`. En `main`, pasar `npm test` (con `verify` en WSL) y comprobar las versiones y `docs/launcher-releases/3.1.0.md`.
2. `git tag v3.1.0` en `main` y `git push origin v3.1.0`. El workflow construye las cuatro plataformas y deja una release en borrador.
3. Revisar el borrador:
   - instalador con su `.sig`;
   - ZIP portable con su `.zip.sig`;
   - `portable.json` con la URL de `v3.1.0`;
   - `latest.json` con todas las firmas;
   - `SHA256SUMS`;
   - `catalog.json` con 3.1.0.
4. Publicarla como pre-release y probar el portable a mano.
5. Marcarla como última y probar la actualización real desde una 3.0.1. Mejor a una hora con pocos jugadores y lejos de la medianoche.

Los secretos de firma funcionaron en la 3.0.1. Instalador ≥ 2.4.0 y portable ≥ 2.4.2 verán el botón «Actualizar»; los anteriores, un aviso con enlace. Si algo falla después del paso 5, la salida es una 3.1.1, no volver atrás.
