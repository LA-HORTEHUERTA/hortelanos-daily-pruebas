# Plan: historial por día (fase 1 del brief de funciones locales)

Rama: `launcher-local/historial`. Sin cambios en `services/`, Worker, `games/*`, ROMs ni content packs.
Estado: decisiones de Javier recogidas (sección 7). Hecho: pasos 1–3 (`runner/history.js`, `runner/history-store.js` y sus tests, en `npm test`). Hecha la comparación semilla ↔ ROM (sección 4).

## 1. Lo que he comprobado en el código (y corrige el brief)

| Tema | Brief | Realidad |
|---|---|---|
| Dónde se registra el resultado | Solo en `watchGame` | **Tres sitios** llaman a `recordResult`: `watchGame` al terminar el combate (`runner/app.js:320`), `watchGame` cuando se sale del combate sin resultado (`app.js:313`, cuenta como derrota) y `settleAbandonedGame` al arrancar (`runner/daily.js`, partida abandonada = derrota). |
| Llamadas repetidas | — | `watchGame` corre cada 500 ms y llama a `recordResult` en **cada tick** tras el resultado; solo la protege `lastPlayed === date`. El historial tiene que ser igual de idempotente. |
| Reconstruir días anteriores | «Se pueden reconstruir desde la semilla» | `stats` **no guarda qué días se jugaron**, solo contadores y el último día (`lastPlayed`/`lastResult`). No hay días pasados que reconstruir salvo ese último. El historial empieza casi vacío; no se inventa nada. |
| `team-preview.js` | No verificado para Steven/Cintia | **No los cubre.** Replica `dailyred_team.c` (pokefirered, numeración Gen 3). El launcher ya lo sabe: Steven y Cintia (`EXPANSION_GAMES`, pokeemerald-expansion) leen el equipo **solo de la RAM** y no tienen respaldo por semilla. |
| `team-preview.js` en Gold y Red | — | **Comprobado con el emulador** (`scripts/verify-team-preview.mjs`, 10 fechas, 12/12/2026): Gold 0.1.17 coincide en 10/10; **Daily Red 0.2.1 no coincide en 6/10**. Ver sección 4. |
| IDs de especie | Una lista de ids | Los ids de Red/Gold y los de Steven/Cintia son **numeraciones distintas** (y el icono de Steven usa `archiveIconId`). Pokédex y logros tienen que ir por juego, no mezclar ids. |
| «Ganar sin perder ningún Pokémon» | Si se puede saber | El protocolo de estado solo expone `phase` y `result`. Hoy **no se puede saber** sin leer la RAM del equipo al final (HP de cada Pokémon), y en Steven/Cintia el formato de archivo no incluye HP actual. |
| Espejo en disco | Mismo mecanismo | `stats.rs` es genérico por clave: `hortelano:dailyred:history` pasa la validación y el historial es un objeto JSON. **No hace falta tocar Rust.** |
| Nº de dailies | 4 activos | En logros dice «ganar a los seis dailies». Ver decisiones. |

## 2. Esquema propuesto

Una clave por juego en localStorage y en `app_data/stats/` (vía `save_player_stats`):

- Clave: `manifest.client.historyKey` si existe; si no, `statsKey` cambiando el `:stats` final por `:history`
  (`hortelano:dailygold:stats` → `hortelano:dailygold:history`). Los 4 dailies funcionan sin tocar sus manifests.

```jsonc
{
  "v": 1,                       // versión del esquema, para migrar sin adivinar
  "game": "dailygold",          // manifest.id; sirve de comprobación al importar
  "days": {
    "2026-12-12": {
      "result": "won",          // "won" | "lost"
      "end": "battle",          // "battle" (resultado del combate) | "left" (salió sin resultado)
                                // | "abandoned" (cerró la app a medias) | "migrated" (venía de stats)
      "at": 1765540000000,      // ms epoch del momento en que se registró
      "content": "0.1.17",      // manifest.contentVersion: el equipo depende de la versión de la ROM
      "team": [                 // null si no se pudo obtener; nunca se rellena con suposiciones
        { "id": 152, "name": "Chikorita", "icon": 152 }
      ],
      "teamSource": "rom"       // "rom" (leído de la RAM) | "preview" (semilla; admitido, hoy no se usa) | null
    }
  },
  "pending": {                  // combate empezado y aún sin resultado; null si no hay
    "date": "2026-12-13",
    "at": 1765626000000,        // cuándo empezó el combate
    "content": "0.1.17",
    "team": [ /* … */ ],        // leído de la RAM al empezar el combate
    "teamSource": "rom"
  }
}
```

Por qué así y no el objeto plano del brief:
- `v` y `game` permiten migrar y detectar un import cruzado (pegar el historial de Red en Gold).
- `end` distingue una derrota real de un abandono, que hoy cuentan igual en `stats`; útil para logros y para no mentir en la tarjeta.
- `content` deja claro con qué ROM se generó el equipo; si un content pack cambia el generador, los días antiguos no se recalculan con la ROM nueva.
- `name` e `icon` se guardan porque en Steven/Cintia salen de la RAM (charmap y `archiveIconId`): sin ellos la Pokédex necesitaría arrancar la ROM.
- Tamaño: ~6 × 40 B por día ≈ 100 KB por juego y año. Cabe de sobra en localStorage.

`pending` del historial es aparte del `pending` de `stats` (que solo guarda la fecha): lleva el equipo leído al empezar el combate, para que una derrota por salir a medias o una partida abandonada (que se resuelve en el siguiente arranque, ya sin emulador) también tengan equipo.

Lo que **no** va en el historial: partidas de práctica/archivo (`practiceSeed`; `watchGame` ya sale antes), nada del ranking.

## 3. Reglas

- **Una entrada por fecha y no se sobrescribe.** Si la fecha ya existe, solo se puede *completar* (`team: null` → equipo) si el resultado coincide.
- **Fusión** (al arrancar disco ↔ localStorage, y luego al importar): unión por fecha. Si la fecha está en las dos copias:
  1. se queda la de `at` más antiguo (el primer intento es el que cuenta en un daily de un solo intento);
  2. si el resultado coincide y solo una tiene equipo, se completa con ese equipo.
- **Migración inicial**: si no hay historial y `stats.lastPlayed` existe, se crea esa única entrada con `end: "migrated"` y `at: null` (stats no guarda la hora; en un conflicto pierde frente a un intento con hora). Equipo: el de la caché del archivo si está; si no, `null`.
- **Pendiente**: al empezar el combate se guarda `pending` con el equipo. Solo uno a la vez; no se crea si esa fecha ya tiene resultado; si ya hay uno de la misma fecha no se sustituye, solo se completa el equipo si faltaba. Al registrar el resultado de esa fecha, el día toma el equipo del pendiente (si no tiene, usa el que se le pase: la lectura al final) y el pendiente se borra. Un pendiente de una fecha igual o anterior a un día ya registrado se descarta.
- **Pendiente al fusionar**: disco ↔ localStorage (mismo PC) se queda con el de fecha más reciente; misma fecha, el que tenga equipo. Al importar de otro PC se conserva el propio: el combate a medias de otro PC no es de este.
- Entradas inválidas (fecha mal formada, resultado desconocido) se descartan al normalizar, igual que hace `normalize()` con `stats`.

## 4. Obtención del equipo: leer la ROM en los cuatro juegos

Comparación semilla ↔ emulador (`node scripts/verify-team-preview.mjs`, Chrome sin ventana, mismo código que el archivo del launcher):

| Juego | Contenido | Resultado |
|---|---|---|
| Daily Gold | 0.1.17 | 10/10 iguales |
| Daily Red | 0.2.1 | **6/10 distintos** (p. ej. 2026-12-07: la ROM da Porygon2, Dugtrio, Kingdra, Stantler, Aerodactyl, Squirtle; la semilla da otro equipo) |

Por tanto el equipo del historial **se lee siempre de la RAM del emulador en marcha**, en los cuatro juegos (decisión de Javier). **Se lee al empezar el combate** y se guarda en `pending`; la lectura al registrar el resultado queda como respaldo si la primera falló:

| Juego | Lector | Símbolos |
|---|---|---|
| Daily Red, Daily Gold | `decodeParty` (`runner/party-decode.js`) | `manifest.archive.symbols` del pack, o `runner/archive/<juego>/symbols.json` |
| Daily Steven, Daily Cintia | `readStevenParty` (`runner/steven-archive.js`) | los del pack (`archive.format` `steven-expansion-v1`) |
| Respaldo | `peekArchiveParty(seed)` (caché del archivo, también leída de la ROM) | — |
| Sin vía | `team: null` | — |

Motivos: es igual en los cuatro, lee el equipo que de verdad se jugó (con la configuración del daily inyectada) y no depende de que un content pack nuevo mantenga el generador. `team-preview.js` no se usa para el historial.

Módulo `runner/history-team.js`: elige el lector a partir de `archive.format` y de que haya símbolos. Un daily nuevo con uno de estos formatos entra sin código; si trae otro, se añade un lector.

**Fallo aparte que afecta hoy a Daily Red (no es del historial):** el archivo usa `previewTeamForSeed` para marcar legendarios y como respaldo de especies cuando no puede leer la ROM (`runner/app.js`, `renderArchiveTeam` y `showArchivePreview`). Con Red 0.2.1 esas marcas y ese respaldo pueden ser de otro equipo. Se arregla en una rama aparte, `launcher-local/archivo-red`, **después** de terminar el historial.

## 5. Enganche (un solo punto)

En vez de repetir código en los tres sitios de llamada:
- `markBattleStarted` y `recordResult(stats, date, won, end)` pasan a **devolver `true` solo cuando registran de verdad** y avisan a hooks opcionales de `configureDaily({ onBattleStarted, onRecorded })`. Lo que guarda en `stats` no cambia.
- `onBattleStarted` (en `app.js`): guarda `pending` y pide el equipo al lector con el emulador vivo; cuando llega, lo completa en `pending`.
- `onRecorded`: registra el día con el equipo del `pending`; si no lo tiene, intenta leerlo en ese momento (respaldo) y lo completa con `completeTeam`. `settleAbandonedGame` pasa `end: "abandoned"`: no hay emulador, así que vale el equipo que se guardó al empezar (o la caché del archivo, o `null`).

## 6. Pasos de implementación (cada uno con sus tests antes de seguir)

1. ✅ `runner/history.js`, lógica pura: `normalizeHistory`, `addDay`, `completeTeam`, `mergeHistory`, `migrateFromStats`, `historyKeyFor(manifest)`.
2. ✅ `scripts/test-daily-history.mjs` al estilo de `test-daily-stats.mjs`, **parametrizado sobre los 4 juegos** (lee `games/*/game.manifest.json`; para Steven/Cintia usa una copia de su manifest con `archive.format`, porque los del repo están en `awaiting-content-pack`). Casos: idempotencia con llamadas repetidas, las tres vías de registro, fusión con conflictos, migración, import cruzado rechazado, entradas corruptas.
3. ✅ `pending` en la lógica pura (`setPending`, `recordDay`) + persistencia con espejo en disco (`runner/history-store.js`, `hydrateHistoryFromDisk`), reutilizando `createStatsDiskMirror(historyKey)`. Tests con un espejo falso (`scripts/test-history-store.mjs`). Diferencias con `stats`, a propósito: al arrancar se **unen** las dos copias; si leer el disco falla, esa sesión no escribe en disco (para no pisar días que solo estén allí); si una copia es de una versión más nueva o de otro juego, no se escribe nada; las escrituras a disco van en cola para que no lleguen desordenadas.
4. Lector del equipo (`runner/history-team.js`) + test de selección de lector para los 4 juegos con memoria simulada.
5. Enganche en `daily.js`/`app.js`. Añadir el test a `npm test` y pasar `npm test` completo.

Sin interfaz en esta fase: el historial se ve en la fase 3 (Pokédex, Hall of Fame, rachas).

## 7. Decisiones de Javier (12/12/2026)

1. **Hoy son cuatro dailies y el objetivo son seis.** El logro de «completarlos todos» no lleva el número escrito: se calcula con la lista de juegos de `catalog/catalog.json`.
2. **Mismo día en dos PCs: cuenta el primer intento**, decidido por `at`. Implementado en `mergeHistory`.
3. **Los contadores de `stats` no se recalculan** desde el historial (incluyen victorias anteriores). Consecuencia para la interfaz: Pokédex y Hall of Fame cuentan **desde el día en que salga la función** y no se presentan como el total; mostrar «desde …» (`historySince`).
4. **Logro «sin perder ningún Pokémon»: fuera.** Se replantea solo si alguna ROM llega a informar de ello.
5. **Esquema con `v`, `game`, `end` y `content`: aprobado.**
6. **Equipo leído del emulador en los cuatro juegos**, al empezar el combate y guardado con `pending`; la lectura al final es el respaldo.
7. **El fallo del archivo de Red** va en `launcher-local/archivo-red`, después del historial.
8. **Repetir `verify-team-preview` con cada pack nuevo** de Red y Gold: apuntado en [CONTENT_RELEASES.md](CONTENT_RELEASES.md).

## 8. Notas del entorno

- `npm run verify` falla en Windows antes y después de estos cambios: npm lanza `scripts/verify-protocol.sh` con cmd, el script usa `python3` y está con finales de línea CRLF. En WSL, desde `scripts/` y quitando los `\r`, pasa en los cuatro juegos.
