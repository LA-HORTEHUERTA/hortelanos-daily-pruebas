# Plan: historial por día (fase 1 del brief de funciones locales)

Rama: `launcher-local/historial`. Sin cambios en `services/`, Worker, `games/*`, ROMs ni content packs.
Estado: decisiones de Javier recogidas (sección 7). Hecho: pasos 1–5 (`runner/history.js`, `runner/history-store.js`, `runner/history-team.js`, `runner/history-recorder.js` y sus tests, en `npm test`; enganchado en `daily.js`/`app.js`; lector comprobado con partidas reales en los cuatro juegos). Hecha la comparación semilla ↔ ROM (sección 4).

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
  "v": 2,                       // versión del esquema; v1 (nombres guardados) se migra al leer
  "game": "dailygold",          // manifest.id; sirve de comprobación al importar
  "days": {
    "2026-12-12": {
      "result": "won",          // "won" | "lost"
      "end": "battle",          // "battle" (resultado del combate) | "left" (salió sin resultado)
                                // | "abandoned" (cerró la app a medias) | "migrated" (venía de stats)
      "at": 1765540000000,      // ms epoch de cuando EMPEZÓ el combate (si no se sabe, de cuando se registró)
      "content": "0.1.17",      // manifest.contentVersion del pack
      "rom": "1b9ae55a…",       // SHA-256 de la ROM de la que se leyó el equipo (archive/symbols.json); null si no se sabe
      "team": [                 // null si no se pudo obtener; nunca se rellena con suposiciones
        {
          "id": 184,            // especie (id de la ROM)
          "level": 100,         // null si no se pudo leer
          "item": 200,          // id; false = sin objeto; null = no se pudo leer
          "moves": [33, 89],    // 1–4 ids; null si no se pudieron leer
          "personality": 3949064614, // u32 de gPlayerParty; null si no se pudo fiar (paso 6b)
          "otId": 2866914531         // u32, id de entrenador original; null igual
          // "legacy": { name, icon, item, moves } solo en días migrados de v1 (paso 8)
        }
      ],
      "teamSource": "rom"       // "rom" (leído de la RAM) | "preview" (semilla; admitido, hoy no se usa) | null
    }
  },
  "pending": {                  // combate empezado y aún sin resultado; null si no hay
    "date": "2026-12-13",
    "at": 1765626000000,        // cuándo empezó el combate
    "content": "0.1.17",
    "rom": "1b9ae55a…",
    "team": [ /* … */ ],        // leído de la RAM al empezar el combate
    "teamSource": "rom"
  }
}
```

Por qué así y no el objeto plano del brief:
- `v` y `game` permiten migrar y detectar un import cruzado (pegar el historial de Red en Gold).
- `end` distingue una derrota real de un abandono, que hoy cuentan igual en `stats`; útil para logros y para no mentir en la tarjeta.
- `content` deja claro con qué ROM se generó el equipo; si un content pack cambia el generador, los días antiguos no se recalculan con la ROM nueva.
- **Nivel, objeto y movimientos** (decisión de Javier del 12/12/2026, ampliación del esquema aprobado, que solo tenía especie): se guardan si se pudieron leer y quedan en `null` si no. Un movimiento o equipo mal formado no se guarda a medias. Como la v1 aún no se ha publicado, se amplía sin subir de versión.
- **Solo ids** (paso 8): el nombre y la imagen se calculan al mostrar (`runner/history-view.js`, con `names-es.js` y `front-sprites.js`). `rom` dice de qué compilación exacta son los ids; si un pack nuevo no tiene aún tabla de nombres, los ids y el hash bastan para añadirla después sin perder nada.
- Tamaño (v2): ~800 B por día ≈ 285 KB por juego y año. Cabe de sobra en localStorage.

`pending` del historial es aparte del `pending` de `stats` (que solo guarda la fecha): lleva el equipo leído al empezar el combate, para que una derrota por salir a medias o una partida abandonada (que se resuelve en el siguiente arranque, ya sin emulador) también tengan equipo.

Lo que **no** va en el historial: partidas de práctica/archivo (`practiceSeed`; `watchGame` ya sale antes), nada del ranking.

## 3. Reglas

- **Una entrada por fecha y no se sobrescribe.** Si la fecha ya existe, solo se puede *completar* (`team: null` → equipo) si el resultado coincide.
- **Fusión** (al arrancar disco ↔ localStorage, y luego al importar): unión por fecha. Si la fecha está en las dos copias:
  1. se queda la de `at` más antiguo (el primer intento es el que cuenta en un daily de un solo intento). `at` es la hora de **empezar** el combate (la del `pending`), no la de registrar el resultado: una partida abandonada se registra al volver a abrir el launcher, quizá días después;
  2. si el resultado coincide y solo una tiene equipo, se completa con ese equipo **y con su versión de pack** si la que gana no la sabía.
- Una hora mal formada no descarta el día ni el pendiente: queda `at: null`.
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

Módulo `runner/history-team.js` (hecho): `teamReaderFor(manifest)` elige el lector por `archive.format` y `protocolId`, sin casos por id de juego; `readTeamFromEmulator` hace un save state en memoria (no toca la partida) y lee el equipo. Un daily nuevo con uno de estos formatos entra sin código; si trae otro, se añade un lector.

### Prueba con partidas reales (12/12/2026)

En un Chrome sin ventana y con perfil propio (sin tocar el localStorage ni las stats de `AppData` del jugador, y con el dominio del ranking bloqueado), con el runner del repo y copias de los packs instalados, se jugó el daily del día en cada juego. Un observador leía el equipo con `readTeamFromEmulator` en cada cambio de fase; después se comparó con lo que muestra el juego en el combate (pantalla de equipo y fichas).

| Juego | Pack | Equipo legible desde | Al empezar el combate | Comparado en el juego |
|---|---|---|---|---|
| Daily Cintia | 0.1.3 | ~6 s tras arrancar (explorando) | igual que explorando | 6 nombres, orden y nivel; movimientos de SHUCKLE y NINETALES; objeto de NINETALES (GAFAS ELECCIÓN) |
| Daily Steven (combate doble) | 0.1.11 | ~6 s | igual | 6 nombres, orden y nivel; los dos que salen (PIDGEOTTO, DEOXYS); objeto y movimientos de LAPRAS (ROCA DEL REY) |
| Daily Red | 0.2.2 | ~6 s | igual | 6 nombres, orden y nivel; objeto y movimientos de WHISCASH (POLVO BRILLO) |
| Daily Gold | 0.1.17 | ~6 s | igual | 6 nombres, orden y nivel; objeto y movimientos de CLAYDOL (RESTOS) |

Todo coincidió. El equipo ya está en memoria mientras se explora, así que leerlo al empezar el combate es seguro y, si fallara, la lectura al final sigue siendo posible.

Cintia **no** tiene otra estructura de memoria: su pack usa la misma ROM base que Steven (pokeemerald-expansion, `dailymaximo.gba`), el mismo protocolo y el mismo formato de archivo. Sus Pokémon pueden ser de cuarta generación, pero el lector es el mismo.

### Lo que no se puede leer igual en todos (se guarda lo que hay, sin rellenar)

- **Idioma de los nombres en Red y Gold**: la ROM está en español, pero sus símbolos (`archive/symbols.json`) solo traen la dirección del equipo, así que los nombres de especie, objeto y movimiento salen de las tablas del launcher, en inglés («Kings Rock», «Return»). Los ids son los mismos que en el juego (comprobado), así que la interfaz puede traducirlos más adelante. Leer los nombres de la ROM exigiría cambiar los packs (fuera de alcance). Steven y Cintia guardan los nombres en español tal como salen de la ROM.
- **Iconos en Steven/Cintia**: dependen de que el launcher conozca la ROM. Cintia 0.1.3 no está en la lista (solo 0.1.0–0.1.2), así que hoy sus seis iconos quedan en `null`; en Steven 0.1.11, DEOXYS tampoco tiene icono. Es el mismo hueco que tiene el archivo de días pasados.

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
4. ✅ Lector del equipo (`runner/history-team.js`) + `scripts/test-history-team.mjs` (memoria simulada, los 4 juegos) + prueba con partidas reales en los 4 (sección 4).
5. ✅ Enganche en `daily.js`/`app.js` mediante `runner/history-recorder.js`. Tests: `scripts/test-history-recorder.mjs` (flujos completos en los 4 juegos con emulador simulado) y avisos de `daily.js` en `test-daily-stats.mjs`. Comprobado en el launcher real (Chrome aislado, packs instalados) con Cintia y Red: al empezar el combate se guarda el `pending` con el equipo completo y, al cerrar a media partida y volver, el día queda como derrota `abandoned` con ese equipo. El final con resultado de combate (`battle`) y el de salir sin resultado (`left`) están cubiertos por los tests, pero no se han jugado enteros en el launcher real.

### Pasos añadidos por Javier (antes de la tarjeta)

6. ✅ **Sprites frontales de los cuatro dailies** (cambiado por Javier: en vez de los iconos del menú, el sprite frontal de combate, con la paleta normal y el primer fotograma). Detalle en [front-sprites.md](front-sprites.md):
   - Fuente: las gráficas de la propia ROM, del decomp y commit exactos de cada pack. Para Red y Gold, `pret/pokefirered` en `037335f`. Para Steven y Cintia, `pokeemerald-expansion` en `8fb02c6`, confirmado en `scripts/get-expansion.sh` de Cintia `content-v0.1.3`. El repo `elhortelanoo/dailycintia` no lleva gráficas de Pokémon propias, y ningún parche ni overlay las cambia.
   - 385 sprites de Rojo Fuego y 492 de la expansión (todas las especies jugables salvo Unown), con DEOXYS en las dos familias: Forma Ataque en Red/Gold, porque es la que dibuja Rojo Fuego, y Forma Normal en Steven/Cintia.
   - Comprobado contra capturas reales de los cuatro juegos: coinciden píxel a píxel con la paleta normal, y un GYARADOS shiny del juego coincide con su paleta shiny.
   - `runner/front-sprites.js` da el sprite según el lector del equipo. Tests: `scripts/test-front-sprites.mjs`.
   - La vista de días pasados sigue con sus iconos de siempre; los sprites son para el historial, la tarjeta y el Hall of Fame. Límites (sexo, SPINDA, formas de combate) en front-sprites.md.
6b. ✅ **Personalidad e id de entrenador original de cada Pokémon** (decisión de Javier tras el paso 6). Solo se guardan; derivar de ellos el sprite de hembra, las manchas de SPINDA, la letra de UNOWN o si es shiny queda para más adelante.
   - De dónde salen: los dos u32 del principio de `struct Pokemon` en `gPlayerParty`, igual en Rojo Fuego y en la expansión 8fb02c6 (`runner/mon-identity.js`). En Red y Gold es el mismo Pokémon que ya se decodificaba. En Steven y Cintia el bloque de archivo **no** los lleva, así que se leen de `gPlayerParty` (el símbolo ya viene en `archive/symbols.json` de los packs 0.1.11 y 0.1.3) y se emparejan con el bloque por especie.
   - Cuándo se fía: solo si la suma de control de la caja cuadra (la calcula la propia ROM sobre los datos descifrados con esos dos números, así que un número equivocado no pasa) y, en Steven/Cintia, si hay exactamente un hueco de esa especie. Si no, `null` en ese Pokémon, y el resto del equipo se guarda igual.
   - Prueba con partidas reales (12/12/2026, Chrome aislado con copias de los packs instalados, ranking bloqueado), los seis Pokémon de cada juego:
     | Juego | Naturaleza (`personality % 25`) | Sexo (byte bajo frente a la proporción de la especie) | ID visible (`otId & 0xFFFF`) |
     |---|---|---|---|
     | Cintia 0.1.3 | 6/6 iguales a la que escribe la ROM en el bloque de archivo | 6/6 iguales a la pantalla de equipo (ELECTRODE sin sexo) | no comprobado |
     | Steven 0.1.11 | 6/6 iguales al bloque de archivo | 6/6 (DEOXYS y ELECTRODE sin sexo) | no comprobado |
     | Red 0.2.2 | 6/6 iguales a «Naturaleza …» de la ficha | 6/6 | 41915 en las seis fichas |
     | Gold 0.1.17 | 6/6 iguales a la ficha | 6/6 (GRUMPIG hembra con el byte en 126, justo en el límite) | 42211 en las seis fichas |
   - En Cintia y Steven el equipo leído al empezar el combate (con estos dos números) es idéntico al leído al arrancar.
   - **Red y Gold, combate entero** (pedido por Javier antes del paso 9; Chrome aislado, Red 0.2.2 y Gold 0.1.17, ranking bloqueado). Los dos acabaron en derrota en combate (`end: battle`):
     - Red: el `pending` guardado al empezar, el equipo leído a mitad de combate y el leído con el resultado ya en memoria (fase 3) son idénticos, con personalidad, id y `shiny: null`. El día quedó con ese equipo, `at` del inicio y `rom` del pack.
     - Gold: el `pending` y el equipo leído con el resultado en memoria (fase 2) son idénticos; el día quedó con ese equipo, `at` del inicio y `rom`. Los seis ids son los que se ven en la pantalla de equipo del combate (AZUMARILL, CLOYSTER, GRUMPIG, CLAYDOL, TYPHLOSION, KANGASKHAN).
     - En los dos, la lectura propia del launcher al acabar no hizo falta (el `pending` ya tenía equipo); la comparación del final es de un observador que lee con el mismo código.
   - De extremo a extremo: en Cintia, salir a medias del combate y volver dejó el día como derrota `abandoned` con los seis Pokémon con su personalidad e id.
   - Ojo para cuando se derive el shiny: en la expansión, un Pokémon puede ser shiny por `shinyModifier` (un bit de la caja) aunque `personality`/`otId` digan que no. Hoy los doce Pokémon de Steven y Cintia tienen ese bit a 0 y el bloque de archivo dice no shiny; con solo `personality` y `otId` no se podrá saber en todos los casos. Por eso el bloque de archivo de Steven/Cintia, que lleva un campo `shiny` propio escrito por la ROM, **también se guarda** (decisión de Javier): `shiny: true|false` en Steven/Cintia y `null` en Red/Gold, donde no hay campo y se deriva de `personality` y `otId`.
   - Tests: `scripts/test-history-team.mjs` (estructura cifrada de verdad, los 24 órdenes, suma de control rota, emparejamiento por especie con `gPlayerParty` en otro orden, especie repetida o ausente, y bytes reales de Gold y Cintia). Rompiendo la suma de control o el emparejamiento, fallan los tests que deben.
7. ✅ **Nombres en español de España**, calculados desde los ids guardados (no se cambia lo guardado). Detalle en [names-es.md](names-es.md):
   - Red y Gold: tabla estática de las tablas oficiales de Rojo Fuego ES-ES de la decompilación abierta Acimut/pokefirered (`pret_europe`, `6651454`). **Corrección:** las ROM de Red 0.2.2 y Gold 0.1.17 ya llevan estos nombres en español; lo que salía en inglés eran las tablas del launcher. `scripts/verify-names-es.py` lo comprueba entrada por entrada en las cuatro ROM (las de los packs instalados y las del repo): sin una diferencia.
   - Steven y Cintia: tablas sacadas de su propia ROM (`scripts/extract-expansion-names.py`), una por SHA-256 de ROM. Los objetos que la expansión deja sin traducir (en inglés, con minúsculas) quedan fuera; ninguno puede salir en un equipo.
   - Cruce entre familias: movimientos 354/354 iguales por id, especies 382/383 (el apóstrofo de FARFETCH'D) y objetos 237–238/295. Las diferencias de objetos son MT/MO sin traducir en la expansión y la Cinta Elegida, que Cintia llama `CINTA ELECCIÓN` (nombre de 4.ª gen). Cada daily muestra el nombre de su juego.
   - `runner/names-es.js`: `namesTableFor` + `monNamesEs`. **Nunca un hueco** (decisión de Javier): si un id no tiene nombre en español se usa, por orden, el nombre guardado por v1, el inglés de la ROM o de la fuente, o el número (`#234`). Los nombres en mayúsculas y abreviados, como en el juego, valen. Tests: `scripts/test-names-es.mjs`.
   - Los 33 objetos que puede dar el generador de Steven (`overlay/src/dailymaximo_team.c` de unaisdev/dailysteven `content-v0.1.11`) tienen nombre en español; fijado en un test.
   - Sin interfaz todavía: el historial se verá en la fase de Pokédex/Hall of Fame. La vista de días pasados sigue con sus nombres de siempre.

8. ✅ **Guardar solo ids** y calcular nombre e imagen al mostrar (esquema v2):
   - Cada Pokémon guarda `{ id, level, item, moves, personality, otId, shiny }` (objeto y movimientos como ids). El día y el pendiente guardan `rom`, el SHA-256 de la ROM que da `archive/symbols.json`, junto con el equipo leído (si el equipo no se pudo leer, `rom` queda en null).
   - Migración v1 → v2 al leer (`normalizeHistory`), en localStorage y en disco: los ids salen de los objetos `{ id, name }` y los nombres e icono guardados pasan a `legacy`, tal cual, para no perder nada. `legacy` solo existe en días migrados y se usa de respaldo si la tabla no tiene un id. `rom` de los días migrados queda en null (no se sabía); se resuelven por juego y versión del pack. La copia se reescribe en v2 en la siguiente escritura. Un launcher anterior que encuentre v2 no la sobrescribe (`newer-version`).
   - Mostrar: `teamView(day, manifest)` en `runner/history-view.js` da por Pokémon nombre de especie, objeto y movimientos en español, sprite, nivel, personalidad e id. Si se conoce `rom` y no hay tabla para esa ROM, no usa la de otra ROM.
   - Tests: migración (lógica y guardado, con disco y localStorage en v1), `rom` del pendiente al día, lectura tardía y fusión, y `teamView` en los cuatro juegos. Rompiendo la migración, el paso de `rom` o el uso de `rom` al mostrar, fallan los tests que deben.
   - Launcher real (Chrome aislado, Cintia 0.1.3): un historial v1 sembrado a mano quedó migrado con `legacy` al empezar el combate; el pendiente nuevo guardó solo ids y el SHA-256 de la ROM, y `teamView` dio los seis nombres en español y sus sprites (los seis cargan).

9. ✅ **Exportar e importar el progreso** (primera fase del brief tras el historial). Detalle en la sección 10.

10. 🟡 **Hall of Fame y tarjeta para compartir, solo de victorias** (pedido por Javier tras el paso 9). Hecho; el diseño queda abierto hasta que Javier vea las capturas y lo ajustemos:
   - (a) ✅ Pantalla «Hall of Fame» (botón en el panel «Tu progreso»): una pestaña por daily del catálogo, victorias del historial de la más reciente a la más antigua, equipo de 6 en sprites frontales y la primera victoria contra el jefe marcada (`1.ª VICTORIA CONTRA …`). Cada ficha se abre con el equipo completo: nombre en español del juego, nivel, objeto y cuatro movimientos. Aviso arriba: solo cuentan las victorias desde el primer día del historial y, si los contadores tienen más, cuántas no tienen equipo registrado. Lógica en `runner/hall-of-fame.js`; pantalla en `shell/hall-of-fame-ui.js`.
   - (b) ✅ Tarjeta 9:16 de 1080×1920 en canvas (`runner/share-card.js`): cartel «DÍA N», juego, «VICTORIA CONTRA …», fecha, equipo en rejilla 2×3 con sprite, nombre y nivel, @ del jugador y racha de días. Se abre sola al volver a la pantalla del juego tras ganar (una vez por día y sesión), con un botón «Tarjeta para compartir» para volver a abrirla, y desde cada ficha del Hall of Fame. «Guardar PNG» descarga `hortelanos-daily-<juego>-<fecha>.png` (en escritorio, a Descargas, como la exportación). Una derrota no tiene tarjeta.
   - (c) ✅ Estilo: se dibuja a 270×480 y se amplía ×4 sin suavizado; paleta corta de colores de 5 bits (`PAL`), sin degradados ni brillos. Marco de ventana GBA, cartel amarillo con contorno azul y una fuente de píxeles propia de 5×7 (mayúsculas con acentos, números y signos, `runner/pixel-font.js`), todo dibujado en código (decisión de Javier: no se piden PNG de los Reels). Pixelify Sans se descartó para la tarjeta: al quitarle el antialias a esos tamaños la S salía como B y el 2 como 8. La pantalla del Hall of Fame usa los mismos colores con CSS (`image-rendering: pixelated`, sombras duras).
   - (d) ✅ Variantes del sprite (detalle en [front-sprites.md](front-sprites.md)): shiny, hembra (solo Steven/Cintia), letra de Unown y manchas de Spinda. Si falta un dato, sprite por defecto y anotado.
   - (e) Capturas enseñadas a Javier; pendiente de su visto bueno.
   - **Ajuste pedido por Javier:** «DÍA N» (número de combate del jugador en ese daily: victorias + derrotas de las stats) y la racha de días se **guardan en el día** al registrar el resultado (`dayNumber`, `streak`), no se calculan después. Un día guardado antes no los tiene: el cartel pone «VICTORIA» y no hay racha. La etiqueta es «RACHA DE DÍAS: N». El @ va en mayúsculas, como el resto de la tarjeta.
   - **«Sale sola tras ganar», probado con la victoria simulada:** con `?simulate=1` en un servidor local, `window.hortelano.simulateDailyWin({ team })` recorre el mismo `watchGame` con estados simulados (combate → victoria → fin) y no publica nada en el ranking. En Chrome aislado con Daily Red sin jugar hoy: la tarjeta se abrió sola y el día quedó con `dayNumber: 12` y `streak: 12`.
   - **No comprobado:** guardar el PNG en la app de escritorio; un combate ganado de verdad en la app real; las variantes de hembra, Unown y Spinda contra una captura del juego.
   - **Ampliaciones pedidas por Javier (solo victorias):**
     - **Sala del Hall of Fame de fondo.** Las cuatro ROM llevan solo la sala de Rojo Fuego: Red y Gold se compilan sobre pokefirered, y Steven y Cintia con pokeemerald-expansion **en modo Rojo Fuego** (llevan `quest_log`, `teachy_tv`…). El mapa y los metatiles de esa sala están byte a byte en las cuatro ROM; la de Esmeralda no está en ninguna. Por eso solo Red (→ Rojo Fuego) tiene sala; Gold (→ Oro), Steven (→ Esmeralda) y Cintia (→ Platino) siguen con el fondo liso hasta tener la sala. La sala no se capturó jugando sino que se dibujó desde los datos del mapa con los que se compila la ROM (`scripts/render-hof-room.py`, pret/pokefirered 037335f): así sale vacía, sin el jugador, que en una captura del emulador siempre aparece. 32 colores reducidos a 16. En la tarjeta va ×2 (en la pantalla, ×4), oscurecida hacia el azul de la tarjeta (`darkenColor`, colores de 5 bits), y se ve dentro de la ventana del equipo; cada nombre y nivel lleva debajo un panel sólido, y la cabecera y el @ también. Origen: `runner/backgrounds/hall-of-fame/SOURCE.json`.
     - **Oro y Esmeralda (decisión de Javier):** dibujadas igual, desde los datos de mapa de los juegos originales: pret/pokegold 5141f8d (`HallOfFame`, GBC: bloques de 4×4 tiles, paletas «indoor» de día) y pret/pokeemerald 6794a61 (`EverGrandeCity_HallOfFame`). Gold → Oro, Steven → Esmeralda.
     - **Platino:** la capturará Javier (`sala-platino.png`, 256×192, pantalla de arriba, en la carpeta `hof`); hasta entonces Cintia sigue con fondo liso.
     - **Escala:** el mismo factor entero para todas (`ROOM_SCALE = 2` en la tarjeta, el doble en la pantalla), sea GBC, GBA o DS, para que el píxel de todos los fondos mida igual. A ×2 todas cubren el ancho de la tarjeta (la más estrecha, Oro, 160 → 320).
     - **Firma de la serie:** `@ELHORTELANOO` fijo, en amarillo y en la fuente de píxeles, debajo del sello (abajo a la derecha), aparte del @ del jugador, que va con la racha. Sin @ del jugador sale solo la firma; si el del jugador es el mismo (sin distinguir mayúsculas ni la @), no se repite. El sello baja a 56 px y se coloca por debajo del nombre del sexto Pokémon (`cardLayout`, con test); un @ largo del jugador pasa a tamaño 1 y, si aún no cabe a la izquierda del sello, se recorta (`fitHandle`).
     - **Cambio del 29/12/2026 (tarjeta).** El logo ya no se reduce a pixel art: se pega el PNG del menú (`shell/assets/logo-hortelano.png`) sobre la tarjeta ya a 1080×1920, con suavizado solo para él, filete blanco y sombra (`drawSticker`). `logo-stamp.png` y su script se quitan. En la de STEVEN, el compañero va como sprite a la derecha del título (`pairLayout`) y no hay sello; el Hall of Fame no cambia. Un @ de 30 caracteres sale entero (`footPlateW`). Lo que sigue describe el sello anterior.
     - **Logo como sello.** `scripts/make-logo-stamp.py` reduce el logo de Javier (que no va en el repo) a 71×72 px con los colores de la tarjeta (más crema y marrón para la cara y la pipa), por mayoría de bloque y sin mezclas: `runner/brand/logo-stamp.png`. Al dibujar la tarjeta se gira −7° (vecino más próximo) y se desgasta quitando bloques de 2×2, más en el borde, con una semilla fija por fecha (mismo día, mismo sello). Va abajo a la derecha, pisando la esquina de la ventana, y el @ y la racha se corren a la izquierda. Sin WebGL ni librerías.
     - **Entrenador derrotado.** `scripts/extract-trainer-pics.py` saca la imagen de cada jefe de las gráficas con las que se compila su ROM: RED (`TRAINER_PIC_RED`, pokefirered), ORO (`ethan_front_pic`, que el parche de Daily Gold pone en el hueco de Lance), STEVEN (`TRAINER_PIC_STEVEN`, solo el jefe principal) y CINTIA (`hol_cynthia`, del parche Hall of Legends). Comprobado contra las ROM: en Red 0.2.2 y Gold 0.1.17, imagen y paleta idénticas (tabla de imágenes de entrenador descomprimida); en Steven 0.1.11 y Cintia 0.1.3, la paleta está byte a byte, pero los píxeles no se han comprobado (la expansión los comprime con «smol»). En la tarjeta va a la izquierda de «VICTORIA CONTRA …», de pie sobre el panel; en la ficha del Hall of Fame, junto a la fecha. Origen: `runner/sprites/trainers/SOURCE.json`.
     - **Tests:** 17 nuevos en `test-hall-of-fame.mjs`: imagen y origen del jefe en los cuatro juegos, sala o «pendiente» registrado, nada para un daily nuevo, oscurecido en 5 bits, y giro y desgaste del sello. Rompí a propósito el desgaste y el reparto de salas, y los tests lo detectaron.
     - **Comprobado con capturas del emulador:** STEVEN y CINTIA coinciden al 100 % (color de 5 bits) en la presentación del combate; RED y ORO ya coincidían byte a byte con la ROM. La sala de Rojo Fuego no se puede ver jugando; en su lugar, el mismo código dibujó el mapa de inicio de Daily Red y su estructura coincide en un 99 % con dos capturas (el resto son el jugador y la nieve; los colores exactos no se pueden comparar porque el clima de nieve oscurece la paleta).
     - **No comprobado:** las salas de Oro y Esmeralda frente a los juegos originales (no hay ROM original en el proyecto). Hoy Daily Steven era combate doble con AURA: la tarjeta muestra solo a STEVEN, como pediste.
11. ✅ **Pokédex del daily por juego y rachas visibles.** Vista «Pokédex» en la ventana del Hall of Fame (el botón del menú se llama ahora «Hall of Fame · Pokédex · Logros»), con una pestaña por daily. Lógica en `runner/daily-dex.js`, solo desde el historial:
   - **Pokédex:** las especies que te han tocado en el equipo (días con equipo guardado, ganes o pierdas), por número, con cuántos días te tocó (×N) y cuántas veces ganaste con ella (★N). Las que aún no tienen victoria salen apagadas. Sprite normal de la especie, sin shiny ni variantes.
   - **Rachas (cambio pedido por Javier):** la racha actual de días y de victorias sale de los contadores (`currentStreaks`, la misma de la pantalla del daily). Solo la mejor racha se calcula del historial (`streaksFor`, mismas reglas que las stats), con la etiqueta «desde [fecha]».
   - Aviso en pantalla: cuentan desde el primer día del historial; lo jugado antes no sale.
12. ✅ **Logros.** Vista «Logros», calculados desde el historial (`runner/achievements.js`), con aviso de que cuentan desde que existe la función:
   - **Completar todos los dailies:** haber ganado al menos una vez a cada daily del catálogo. El total sale de la lista del catálogo (hoy 4/4; con seis dailies, 6). Marca el día en que ganaste al último que faltaba.
   - **Ganar al primer intento:** por jefe, una victoria en un día guardado con `dayNumber` 1 (tu primer combate en ese daily). Los días anteriores al paso 10 no guardan `dayNumber`: para quien ya había jugado antes, este logro no se puede conseguir con esos jefes, y no se inventa.
   - Sin «ganar sin perder ningún Pokémon».
   - Tests: `scripts/test-dex-achievements.mjs`, 10 tests en los cuatro juegos. Rompí a propósito la regla de la racha viva y la de `dayNumber` 1, y los tests lo detectaron.

## 7. Decisiones de Javier (12/12/2026)

1. **Hoy son cuatro dailies y el objetivo son seis.** El logro de «completarlos todos» no lleva el número escrito: se calcula con la lista de juegos de `catalog/catalog.json`.
2. **Mismo día en dos PCs: cuenta el primer intento**, decidido por `at`. Implementado en `mergeHistory`.
3. **Los contadores de `stats` no se recalculan** desde el historial (incluyen victorias anteriores). Consecuencia para la interfaz: Pokédex y Hall of Fame cuentan **desde el día en que salga la función** y no se presentan como el total; mostrar «desde …» (`historySince`).
4. **Logro «sin perder ningún Pokémon»: fuera.** Se replantea solo si alguna ROM llega a informar de ello.
5. **Esquema con `v`, `game`, `end` y `content`: aprobado.**
6. **Equipo leído del emulador en los cuatro juegos**, al empezar el combate y guardado con `pending`; la lectura al final es el respaldo.
7. **El fallo del archivo de Red** va en `launcher-local/archivo-red`, después del historial.
8. **Repetir `verify-team-preview` con cada pack nuevo** de Red y Gold: apuntado en [CONTENT_RELEASES.md](CONTENT_RELEASES.md).
9. **Nivel, objeto y movimientos también se guardan**, si se pueden leer; si no, se anota aquí y se guarda lo que haya.
10. **Cintia primero y prueba con partidas reales en cada juego** antes de dar el lector por bueno: hecho (sección 4).
11. **Pasos 6 (iconos) y 7 (nombres en español)** antes de la tarjeta.
12. **Arreglar los cuatro fallos de la revisión externa** con tests (sección 8). **No tocar `stats.rs`**: el archivo dañado queda pendiente, con aviso claro en consola.
13. **Guardar solo ids** (sin nombres ni iconos): anotado como paso 8, previo a la tarjeta, porque depende de las tablas de los pasos 6 y 7.
14. **Sprites frontales en vez de iconos del menú** (paso 6): los de combate, con la paleta normal y no la shiny, el primer fotograma si hay animación, y sacados de las gráficas de la propia ROM, nunca de webs ni generados.
15. **La tarjeta y el Hall of Fame son solo de victorias.**
16. **DEOXYS se queda en Forma Ataque en Red y Gold.**
17. **Paso 6b**: guardar por Pokémon la personalidad y el id de entrenador original, en los cuatro juegos, ya, para que los días que se guarden desde ahora los lleven. Derivar sexo, SPINDA, UNOWN y shiny, más adelante.
18. **Paso 7**: nombres en español de España de especies, objetos y movimientos, calculados desde los ids. Steven y Cintia, desde sus ROM; Red y Gold, desde una fuente abierta guardada como tabla estática en el repo, comprobada contra las de Steven y Cintia en lo que tengan en común.
19. **Paso 8**: guardar solo ids, nivel, personalidad, id de entrenador y el hash de la ROM, calcular nombre e imagen al mostrar, y migrar lo guardado sin perder datos. Hecho como esquema v2; los nombres de v1 se conservan en `legacy`.
20. **`shiny` del bloque de archivo de Steven/Cintia también se guarda.** Nombres en mayúsculas y abreviados, como en el juego: válidos; sin nombre en español, el inglés o el número, nunca un hueco.
21. **Paso 9: exportar e importar** (ver sección 10).
22. **El @ del archivo solo se muestra, no se activa.** El resumen dice que no se ha activado, por qué y que sus victorias no se pierden. El botón de exportar avisa de no exportar con un combate en marcha.
23. **Pasos 10 (Hall of Fame y tarjeta), 11 (Pokédex y rachas) y 12 (logros)**, en ese orden (sección 6).
24. **Marco y cartel de la tarjeta dibujados en código**, sin pedir PNG aprobados; capturas a Javier y se ajusta juntos.

### Lo que espera al servidor (isDev / unaisdev)

Nada de esto se toca desde estas ramas:
- Estadísticas de la comunidad.
- Ranking por rapidez.
- Mención al primer ganador.
- Votación.
- **Recuperar el @ y la identidad del ranking en un PC nuevo** (por ejemplo, con un código de traspaso que dé el servidor). Hoy cambiar de PC rompe la identidad del ranking, y el archivo de progreso no puede arreglarlo: exportar el código de dispositivo sería regalar la contraseña del jugador (sección 10).

### Prueba pendiente en el PC de Javier (a mano)

- Selector de archivos nativo de la app de escritorio, al importar (desde fuera no se puede manejar).
- Exportar e importar con la app real (no la de depuración): exportar, importar el archivo en otro PC o perfil, revisar el resumen (aviso del @ incluido), confirmar y deshacer.
- Ganar un daily en la app real: que la tarjeta salga sola al volver a la pantalla del juego, y que «Guardar PNG» la deje en Descargas.

## 8. Revisión externa del guardado y la fusión (12/12/2026)

Revisión con un agente sin contexto previo. Arreglado en la rama, con tests:

1. **localStorage lleno perdía días y equipos, también en disco** (`history-store.js`): si `setItem` fallaba, cada cambio partía de la copia vieja de localStorage. Ahora, si guardar falla, se sigue con la copia en memoria hasta que vuelva a poder guardarse, y se avisa en consola. Test: el escenario del día 11 (`test-history-store.mjs`).
2. **`at` era la hora de registrar el resultado**: ahora es la de empezar el combate (`recordDay` usa `pending.at`).
3. **La lectura de respaldo podía guardar el equipo de otra partida** (p. ej. una práctica abierta entre reintentos): ahora solo se lee del mismo emulador, comprobado antes y después de cada lectura. (La demostración del revisor no llegó a reproducirlo, porque los reintentos ya se paraban si no había emulador; se arregla igualmente.)
4. **Fusión**: al completar el equipo de un día que no sabía su versión de pack, se copia también la versión; una hora mal formada ya no descarta el día.

Pendiente:
- **Archivo de disco dañado** (no se toca `stats.rs` por decisión de Javier): si `app_data/stats/hortelano__<juego>__history.json` queda corrupto (p. ej. un corte de luz: `save_to_path` no hace `sync_all` antes del `rename`), `load` falla y el historial deja de escribirse en disco **en todas las sesiones**, porque el archivo no se arregla solo. Hoy se avisa con un `console.error` claro que nombra el archivo; el historial sigue en localStorage. Arreglo propuesto para más adelante, en Rust: apartar el archivo dañado como `.corrupt` y devolver `None`. Relacionado: entre `remove_file` y `rename` el archivo puede no existir y quedar solo el `.tmp`, que `load` ignora.
- **Bloqueo por versión nueva**: si el launcher vuelve a una versión anterior (o un byte corrupto deja `v` ≥ 2), el historial no se guarda en ninguna sesión mientras siga así, aunque stats siga sumando. Es lo diseñado (no destruir datos que no se entienden), pero conviene avisarlo en la interfaz cuando exista.
- **Tamaño en disco**: `to_string_pretty` en Rust ocupa ~1,4 MB por juego y año y cada partida hace 3–4 escrituras completas. Lo reduce el paso 8.
- **Dos procesos del launcher a la vez** (no hay instancia única): las escrituras a disco de dos ventanas pueden llegar desordenadas; la siguiente fusión por fecha lo corrige mientras localStorage siga vivo.

### Detalles para la fase de importar (del revisor)

- `mergeHistory` **no normaliza** su segundo argumento: quien importe tiene que pasar el archivo importado por `normalizeHistory(raw, game)` antes de fusionar (eso además rechaza historiales de otro juego o de versión más nueva).
- Con `pending: 'ours'`, si el otro PC tiene registrado hoy y este PC tiene un combate de hoy a medias, el pendiente propio se descarta sin comparar horas; después `settleAbandonedGame` suma en stats una derrota que el historial no refleja. Decidir qué hacer en ese caso al diseñar la importación (p. ej. comparar el `at` del pendiente con el del día importado).
- Contadores de stats e historial pueden divergir tras importar (decisión de Javier: no se recalculan); la interfaz debe decir «desde …».

## 9. Notas del entorno

- La comparación semilla ↔ ROM de la sección 4 se hizo con Red 0.2.1 (el del repo); el instalado es 0.2.2. Repetirla con 0.2.2 al empezar `launcher-local/archivo-red`.
- `npm run verify` falla en Windows antes y después de estos cambios: npm lanza `scripts/verify-protocol.sh` con cmd, el script usa `python3` y está con finales de línea CRLF. En WSL, desde `scripts/` y quitando los `\r`, pasa en los cuatro juegos.

## 10. Paso 9: exportar e importar

### Archivo

```json
{
  "format": "hortelanos-daily-progress",
  "v": 1,
  "exportedAt": "2026-12-12T20:15:00.000Z",
  "launcher": "2.5.9",
  "instagram": "handle o null",
  "games": {
    "dailyred": { "stats": { "wins": 3, "losses": 1, "winStreak": 1, "dayStreak": 3, "lastPlayed": "2026-12-12", "lastResult": "won", "pending": null },
                  "history": { "v": 2, "game": "dailyred", "days": { "...": {} }, "pending": null } }
  }
}
```

- Un juego por cada daily del catálogo con algo guardado; un daily nuevo entra solo, con su manifest (`client.statsKey` y `historyKeyFor`).
- Solo datos locales: stats, historial y el @. **No** lleva el identificador de dispositivo ni nada del ranking (cachés, fotos, listas).
- Se escribe compacto: unos 800 B por día, ~300 KB por juego y año. Al importar se rechaza sin leer lo que pase de 20 MB.

### Identificador de dispositivo: no se exporta

`shared/player-profile.js` crea un UUID aleatorio (`hortelano:player:device-id`) en localStorage y `shared/ranking-client.js` lo manda con cada `/identity`, `/win` y `/avatar`. El Worker (`services/ranking-api/src/index.js`, solo leído) asocia el @ a ese id (`device_identities`): con el id se puede cambiar el @ (y quemar el anterior), subir la foto y enviar victorias a nombre de ese @. Es, en la práctica, la contraseña del jugador en el ranking, así que **no se exporta**. Consecuencia: en un PC nuevo el ranking ve otro dispositivo; si se pone el mismo @, el servidor responde `instagram_taken` y el jugador tiene que pedir ayuda (es lo que ya pasa hoy al cambiar de PC). Por eso al importar **el @ tampoco se pone** solo: se muestra en el resumen.

### Reglas de la importación

- Se normaliza todo antes de fusionar (`normalizeHistory`, `normalizeStats`). Se rechaza entero un archivo que no es un progreso o es de una versión más nueva; un juego se rechaza si su historial es de otro juego o de una versión más nueva, o si el historial de este PC no se puede tocar (launcher anterior con datos más nuevos). Los juegos que este launcher no conoce se avisan y se ignoran. Los días mal formados se cuentan en un aviso.
- stats: `pickRicherStats`; no se recalculan los contadores.
- Historial: unión de fechas; si una fecha está en las dos copias gana el intento que empezó antes (`firstAttempt`, el mismo de la fusión disco ↔ localStorage). Un combate a medias cuenta como intento con su hora de inicio:
  - Un pendiente de un día anterior a hoy (de este PC o del archivo) pasa a ser una derrota por abandono con su hora y su equipo, lo mismo que guardará el launcher al cerrar esa partida. Así compite por su fecha y no lo borra un día posterior de la otra copia.
  - El pendiente de hoy de este PC se queda como pendiente (puede haber un combate en marcha en otra ventana), salvo que el archivo tenga hoy un intento que empezó antes.
  - Un pendiente del archivo anterior a un día del propio archivo se descarta al normalizar, igual que hace el runner (no puede existir: el launcher lo cierra al abrir el día siguiente).
- Los días del archivo con fecha posterior a hoy en este PC se ignoran con aviso (reloj distinto).
- Se lee cada juego de localStorage **y** del disco, y se unen como al arrancar el runner; si el disco no se puede leer, no se importa (escribir sin leerlo podría pisar días que solo están allí).

### Resumen, confirmación y deshacer

- Antes de aplicar, un diálogo enseña por juego: días nuevos, días en las dos copias (con quién gana, por qué y las horas), combates a medias que cuentan como abandono, qué estadísticas se quedan, y los avisos (juego desconocido, días ilegibles o futuros, «hoy ya se jugó en el otro PC», y que Pokédex y Hall of Fame cuentan desde el primer día del historial).
- Al confirmar se vuelve a leer y a planificar; si algo cambió mientras el diálogo estaba abierto, se enseña el resumen nuevo y se pide confirmar otra vez.
- Antes de escribir se guarda una copia de seguridad (`hortelano:progress:backup`, en localStorage y en disco) con lo que había y lo que se escribió. Si no se puede guardar, no se importa nada.
- «Deshacer la importación» vuelve exactamente a lo de antes (localStorage y disco), solo si nada ha cambiado desde la importación: si se ha jugado después, deshacer borraría esas partidas y no se permite. Se guarda una sola copia (la de la última importación).
- Si el archivo trae un @ distinto del de este PC, el diálogo lo dice aparte, destacado: el @ **no se ha activado** en este PC, porque el ranking lo guarda unido al PC donde se dio de alta y desde aquí el servidor rechazaría sus victorias; y esas victorias no se pierden (siguen en el ranking, y el historial se importa igual).
- Botón en el menú, panel «Tu progreso» bajo el ranking, con el mismo estilo que sus pestañas. Debajo, el aviso «No exportes con un combate en marcha: en el otro PC contaría como derrota por abandono». Exportar descarga `hortelanos-daily-progreso-AAAA-MM-DD.json`; importar abre el selector de archivos.

### Pendientes del plan que afectan a la importación

- **Dos ventanas abiertas a la vez**: el runner relee localStorage en cada cambio (`loadHistory`, `loadStats`), así que una partida que termina en otra ventana después de importar se guarda sobre lo importado (test). Si termina justo entre la lectura y la escritura de la importación, la importación puede pisarla: por eso se relee y se replanifica al confirmar, y por eso el pendiente de hoy nunca se convierte en abandono. No hay bloqueo entre ventanas (no hay instancia única).
- **Tamaño**: el archivo exportado es compacto (~1,2 MB por año con los cuatro dailies). El tamaño de los archivos de disco (Rust con `to_string_pretty`) sigue igual: no se toca `stats.rs`.
- **Volver a una versión anterior del launcher**: un archivo de una versión más nueva se rechaza entero; un historial más nuevo dentro del archivo, o en este PC, deja fuera solo ese juego, con el motivo en el resumen. Nada se sobrescribe con datos que este launcher no entiende.
- **Detalles del revisor** (sección 8): el archivo se normaliza antes de fusionar ✅; el combate de hoy a medias se compara por hora con el día importado ✅; los contadores pueden divergir del historial y la interfaz lo avisa ✅.

### Segunda revisión externa (12/12/2026, subagente Sonnet, ojos nuevos)

Centrada en importar, copia de seguridad, deshacer y migración v1 → v2. Tres fallos reproducidos por el revisor, arreglados con tests (rompiendo cada arreglo fallan los tests que deben):
1. **Stats del archivo con más combates pero más antiguas** (media): `pickRicherStats` se quedaba con ellas y el launcher dejaba volver a jugar hoy un día ya jugado en este PC. Ahora los contadores son los del archivo, pero se conserva el último día jugado aquí, su resultado y el combate de hoy a medias, con un aviso en el resumen.
2. **Escritura que falla a mitad de la importación** (media-baja, p. ej. localStorage lleno): quedaba una importación a medias que no se podía deshacer. Ahora se vuelven a dejar como estaban los juegos ya escritos (solo lo que llegó a cambiar) y se borra la copia; si volver atrás también falla, la copia se queda y deshacer funciona (cada parte puede estar como se escribió o ya como antes).
3. **Deshacer con el disco fallando** (baja): localStorage volvía atrás pero el disco no, y lo importado reaparecía al unir las copias en el siguiente arranque. Ahora ese deshacer no se da por hecho: la copia se queda, el diálogo pide repetirlo, y al repetirlo con el disco bien queda como antes.

Probables, sin arreglar (bajos, anotados):
- `mergeHistory`: si el ganador tiene `rom` pero no equipo y el perdedor trae equipo de otra `rom`, el equipo se copia con la `rom` del ganador. Que exista un día con `rom` y sin equipo no pasa hoy (la `rom` se guarda junto con el equipo leído).
- `normalizeHistory` trata un `v` no entero o `days` en forma de lista como historial vacío; solo con datos ya corruptos.
- Copia de seguridad en disco de historiales muy grandes: si tarda más de 1,5 s, la importación se rechaza (falla sin cambiar nada).
- `newestPending`: en la misma fecha prefiere el pendiente con equipo aunque empezara después. Raro.

Revisado y correcto según el revisor: lectura del archivo, migración v1 → v2, `mergeImportedHistory`, `firstAttempt`, `normalizeStats`/`pickRicherStats`, unión local + disco (nunca se escribe sobre un disco no leído), `checkUndo`, copia antes de escribir y relectura al confirmar.

### Pruebas

- `scripts/test-progress-transfer.mjs` (en `npm test`): archivo (exportar, leer, rechazos), fusión en los cuatro juegos (unión, primer intento en los dos sentidos, combates a medias de los dos lados, pendiente de hoy, hora desconocida, equipo completado, días futuros), normalización y rechazos por juego, stats sin recalcular, plan completo e idempotencia, guardado (unión local + disco en los cuatro, importar → copia → deshacer exacto en los cuatro, deshacer bloqueado tras jugar, disco ilegible, copia que no se puede guardar, historial local más nuevo) y un daily nuevo solo con su manifest. Rompiendo a propósito siete protecciones (pendientes, días futuros, pendiente de hoy, comprobación de deshacer, lectura del disco, pickRicherStats), fallan los tests que deben.
- Launcher en Chrome (perfil aislado, packs copiados): exportar con los combates reales de hoy de Red y Gold; importar un archivo «de otro PC» con días nuevos, un conflicto en cada sentido, Cintia, un juego desconocido y otro @; resumen y confirmación; el runner de Red arranca con lo importado; deshacer deja Red como estaba. Errores: archivo de versión más nueva y archivo que no es JSON.
- App de escritorio (`npm run desktop:dev`, configuración de depuración con su propio identificador y sus propias carpetas de datos; el perfil se dejó como estaba): exportar con un clic real descarga el archivo en Descargas (WebView2) e incluye las stats que solo estaban en disco; importar escribe historial, stats y copia de seguridad en `app_data/stats/`; deshacer los deja como antes. El selector de archivos nativo no se abrió (el archivo se le pasó al `<input>` directamente).

## 11. Tercera revisión externa (13/12/2026, subagente Sonnet, ojos nuevos)

Sobre todo lo añadido desde la segunda: tarjeta, Hall of Fame, Pokédex, logros, salas, sello, entrenadores y migración v1→v2. Sin pérdida de datos. Los siete hallazgos, arreglados con test; cada arreglo se rompió a propósito y su test falló:

1. **`?simulate=1` alcanzable en la app empaquetada** (sirve en 127.0.0.1). El gancho vive ahora en `dev/simulate.js`, fuera de `bundle.resources` y de `desktop-www`: en el paquete no existe. La marca de simulación se quita siempre tras la victoria simulada (y con un temporizador de seguridad). Test sobre el paquete construido: `scripts/test-dev-hooks.mjs` (construye `desktop-www`, busca `dev/` y `simulateDailyWin`, revisa los dos `tauri*.conf.json`). Comprobado en Chrome: con el servidor de desarrollo el gancho existe; sirviendo `desktop-www`, `dev/simulate.js` da 404 y el gancho no se crea.
2. **«1.ª VICTORIA» falsa para quien ya ganaba antes del historial.** Solo se marca si el historial empieza en el primer combate (`dayNumber` 1) o los contadores no tienen más victorias que el historial.
3. **La fusión perdía «DÍA N» y racha** si la copia que gana no los tenía: se toman del otro intento cuando es el mismo combate (mismo resultado).
4. **Botón de la tarjeta oculto si el equipo llega tarde.** El grabador avisa (`onTeamSaved`) y el título se repinta; si tocaba abrirla sola, se abre entonces (`runner/card-trigger.js`).
5. **La tarjeta podía abrirse sola al acabar una práctica.** Solo se abre tras una victoria del daily registrada en esta sesión; terminar una práctica la descarta.
6. **Cabecera de la tarjeta sin ajuste de ancho.** `headerLines`: nombre del daily a tamaño 2, si no cabe a 1 y, si aún no, recortado; «VICTORIA CONTRA …» y fecha recortados al hueco. Test con nombres y jefes inventados largos, con y sin entrenador.
7. **El Hall of Fame no avisaba de errores de lectura.** Aviso amarillo si no se pudo leer la copia en disco o el historial es de una versión más nueva (`readWarnings`); en Logros, de cualquier daily. La sala que falla al cargar se reintenta la próxima vez.

**Sala de Platino:** `sala-platino.png` de Javier (768×576 = 256×192 ×3 sin suavizado, comprobado bloque a bloque) reducida a 1× y a 16 colores: `runner/backgrounds/hall-of-fame/platino-captura.png`. Salen el protagonista, CINTIA y el Profesor Serbal en el centro; decisión de Javier: tal cual, y si estorban la recapturará.


## 12. Turnos y PS finales al ganar (13/12/2026, antes de la 3.0.0)

Petición de Javier: comprobar si se pueden leer de forma fiable en los cuatro juegos, al terminar un combate ganado, el número de turnos y la vida final de cada Pokémon, y guardarlos en el día de la victoria sin usarlos aún en la interfaz.

### Qué se guarda

En el día de una victoria, `final = { turns, hp }` (`runner/history.js`, esquema v2 sin cambiar de versión: los días ya guardados y los migrados siguen igual, sin `final`):

- `turns`: turnos del combate, de 1 a 255; `null` si no se sabe.
- `hp`: por cada Pokémon del equipo, en el mismo orden que `team`, `{ hp, max }` al ganar; `null` el que no se pudo emparejar. `hp` entero en `null` si no hay equipo.

Nunca en derrotas, ni al salir a medias, ni en partidas abandonadas (se cierran al volver a abrir, cuando ya no hay partida).

### De dónde sale (`runner/battle-end.js`)

- **PS:** `gPlayerParty` (ya en `archive/symbols.json` de los cuatro packs), cola sin cifrar del struct de 100 bytes: nivel 0x54, PS 0x56, PS máximos 0x58, igual en pokefirered y en la expansión. **El combate cambia el orden de `gPlayerParty`** (visto en Red: el Pokémon activo pasa al hueco 0), así que cada PS se empareja con el equipo guardado por personalidad + especie + nivel, nunca por el hueco.
- **Turnos:** `gBattleResults.battleTurnCounter` (pokefirered `src/battle_main.c` 2993; expansión `src/battle_main.c` 3632). Sube al acabar cada turno completo, pero no en el turno en que se decide el combate (se sale antes, `gBattleOutcome != 0`), así que turnos = contador + 1. Tope 255 → `null`. Offset 0x13 en pokefirered y 0x15 en la expansión (nombres de 13 bytes).
- **Dirección de `gBattleResults`:** no está en los símbolos de ningún pack y **cambia entre compilaciones** (las dos compilaciones de Red en WSL la tienen en 0x0300531c y 0x03005500). El launcher la toma de `archive/symbols.json` si un pack futuro la trae; si no, de la tabla `BATTLE_RESULTS_BY_ROM` por SHA-256 de la ROM. Una ROM que no está en la tabla guarda PS pero no turnos: nunca se adivina.
- **Comprobación cruzada:** `gBattleResults.playerFaintCounter` (byte 0) debe ser igual a los PS a 0 leídos; si no, no se guarda nada de ese combate.
- **Cuándo:** al registrar la victoria (`history-recorder.js`), se copia la memoria en ese momento y se empareja después con el equipo. Mismo emulador o nada.

### Cómo se localizó y comprobó (combates reales en Chrome aislado)

Daily de hoy (13/12) en perfiles de Chrome aislados con copias de los packs instalados (no los datos de Javier), sin @ y con el aviso del ranking anulado (`window.prompt` → null), así que no se envió nada al servidor. Para poder ganar con un piloto automático, en esas partidas de prueba se bajaron en la RAM los PS, el ataque y la velocidad de los rivales (no se tocó nada del jugador). Un vigilante en la página leía la memoria cada 100 ms en cuanto el juego anunciaba el resultado, igual que el launcher.

| Daily | `gBattleResults` | Cómo se localizó | Victoria real | Lectura al ganar | Pantalla |
|---|---|---|---|---|---|
| Red 0.2.2 | 0x0300531c | contador 0→1→2 turno a turno en práctica | sí, 13 turnos | SEALEO 379/384, 5 debilitados = contador | «379/384» |
| Gold 0.1.17 | 0x03005500 | barrido de IWRAM turno a turno (3 candidatos → 1) | sí, 13 turnos | SUDOWOODO 282/282, 5 debilitados = contador | la sala con «¡Vuelve mañana!» (ver abajo) |
| Steven 0.1.11 | 0x0300252c | barrido de IWRAM y EWRAM turno a turno (combate doble); `gBattleTurnCounter` en 0x020002bc sube a la vez | sí, 6 turnos, combate doble | los seis en pie, 0 debilitados = contador | **guardado por el propio launcher** con el código nuevo (ver abajo) |
| Cintia 0.1.3 | 0x0300252c | contador 0→1 al volver el menú tras el primer turno, en práctica | sí, 21 turnos | LAPRAS 393/461 y otros dos en pie, 3 debilitados = contador | «393/461» |

- **Steven, de principio a fin:** esa partida se abrió ya con el código nuevo del launcher, y el propio launcher guardó en el día `final: { turns: 6, hp: [...] }` con los seis Pokémon emparejados, antes de cerrar el emulador (en Steven y Cintia el juego pasa a TERMINADO y el launcher lo cierra 1 s después).
- En Gold, tras ganar, el juego vuelve a la sala («¡Vuelve mañana!») en la fase RESULTADO, sin curar al equipo: las cuatro lecturas de los 600 ms siguientes y una varios minutos después dan lo mismo.
- En Red el resultado llega mientras aún sale «¡HORTE ganó 6000 ₽!»; la lectura ya tiene los PS finales.
- Derrotas de práctica (Red, Gold, Steven): el contador y los debilitados también cuadran; en práctica de Red/Gold el juego reinicia con equipo nuevo al perder, por eso la lectura se hace al instante.
- El código real (`readBattleEndFromEmulator`) pasado sobre la memoria viva de Red y Gold tras ganar da el equipo completo emparejado: en Red, BUTTERFREE y GENGAR tienen los dos 256 PS máximos y quedan bien separados por la personalidad.

### Qué se podría hacer con ellos (no hecho)

- **Logro «ganar sin perder ningún Pokémon»** (se descartó en el paso 12 por no poder saberlo): con `final.hp`, todos con `hp > 0`. Solo cuenta desde esta versión.
- **Tarjeta:** «GANADO EN 13 TURNOS» y «6/6 EN PIE» (o «1/6»).
- **Ranking por rapidez** (espera a isDev): los turnos son una medida de rapidez que no depende de la velocidad del jugador con los botones; habría que enviarlos y validarlos en el servidor, que hoy no los recibe.
- Estadísticas personales: media de turnos, Pokémon que más veces acaba en pie.

### 12.1 Cuarta revisión con ojos nuevos (turnos y PS, 13/12/2026)

Subagente Sonnet sin contexto previo, sobre `a188777` y lo que guarda estos datos. Sin fallos de gravedad alta.

**Arreglados, con test y prueba de rotura:**

1. **La fusión perdía `final`** (media-baja, reproducido). Ahora, si el mismo combate (misma hora de empezar y mismo resultado) está en dos copias y solo una tiene `final`, se completa; los PS solo si el equipo guardado es el mismo, si no solo los turnos. Y si el intento que gana solo tenía turnos y se le copia el equipo del otro, llegan también los PS de ese equipo.
2. **`idle()` podía quedarse colgado** si el save state no responde al cerrarse el emulador (baja, reproducido con un save state que nunca termina). La copia de memoria tiene ahora un límite de 3 s; pasado ese tiempo el día queda sin `final`.
3. **Rechazo sin capturar** si algo inesperado falla al guardar el final (baja, probable). La captura ahora lo atrapa y avisa en consola.

**Se quedan como están, a propósito:**

4. **Si los debilitados no cuadran con el contador del juego se descarta todo, también los turnos.** Que no cuadren es la señal de que la dirección leída puede no ser la buena, y entonces los turnos tampoco son fiables. El coste: una victoria tras revivir a un Pokémon en combate (si el daily lo permitiera) se queda sin `final`.
5. **Un Pokémon que cambia de nivel antes de leer queda con PS `null`**, y entonces el control cruzado no se aplica a los demás. Los dailies juegan a nivel fijo, así que no debería pasar.
6. **Bajar de versión:** la 2.5.9 no tiene historial y no lo reescribe, así que no borra `final`. Solo afectaría a una 3.x futura anterior que no conociera algún campo nuevo; por eso el esquema lleva versión.

## 13. Variante del rival (sello de la tarjeta), fase A: guardar el dato

Javier quiere que la tarjeta y el Hall of Fame muestren, como sello, contra qué variante del rival se ganó: en Cintia, cuál de sus tres equipos (DP → Gastrodon, Platino → Togekiss, nuevo → Porygon-Z); en Steven, quién era el compañero (Aura o Blasco), dibujando a los dos. Red y Gold no tienen variantes.

### Qué se guarda

- **`rival: { v }`** en el día y en el pendiente, opcional: `dp`, `pt`, `new` (Cintia) o `aura`, `blasco` (Steven). Solo el id; el sello se calcula al mostrar (`variantInfo`).
- **Sin subir la versión del esquema (sigue en v2).** Es un campo opcional más, como `final`: lo que no lo trae se queda igual, y ningún launcher publicado tiene todavía historial (la 2.5.9 no lo conoce), así que no hay nadie que lo pueda borrar al reescribir.
- Se guarda en victorias y derrotas (es un dato del combate, como el equipo); solo las victorias tendrán sello.

### De dónde sale (`runner/rival-variant.js`)

- **De la RAM, no de la semilla.** En la familia pokeemerald-expansion los equipos rivales están en `gParties[OPPONENT_A]` y `gParties[OPPONENT_B]`, a +600 y +1800 bytes de `gPlayerParty` (orden de `B_TRAINER_*` en 8fb02c6). Se juntan las especies de los dos (con su suma de control) y se comparan con la tabla de la ROM.
- **Por el equipo entero, nunca por una especie:** tienen que coincidir todas las especies, con sus repeticiones, con exactamente una variante. Togekiss está en dos equipos de Cintia y en una variante reservada (`ev`), y no basta.
- **Cuándo:** al empezar el combate, con los mismos reintentos que el equipo propio; si no llegó, al registrar el resultado (respaldo), solo del mismo emulador y nunca en una partida abandonada. Copia de memoria con límite de 3 s y errores atrapados: nada de esto toca la victoria ni las stats.
- **Fusión:** solo se toma de la otra copia si es el mismo combate (misma hora de empezar y mismo resultado), como el final.
- **Tabla por ROM** (Cintia 0.1.3 y Steven 0.1.11). Un pack nuevo necesita su entrada o declararla en `symbols.json` (`docs/CONTENT_RELEASES.md`).

### Comprobado con partidas reales (13/12/2026, Chrome aislado, copias de los packs, ranking bloqueado y sin @)

| Juego | Fecha (semilla) | Equipo rival leído de la RAM | Variante |
|---|---|---|---|
| Cintia | 2026-12-06, práctica | Spiritomb, Roserade, Gastrodon, Lucario, Milotic, Garchomp | `dp` |
| Cintia | 2026-12-11, práctica | Spiritomb, Roserade, Lucario, Togekiss, Milotic, Garchomp | `pt` |
| Cintia | 2026-12-13, daily real | el equipo nuevo (con Porygon-Z y Glaceon) | `new`, guardado por el launcher en el pendiente |
| Cintia | 2026-06-09, práctica | reservada | `ev` |
| Steven | 2026-12-08, práctica | A: Skarmory, Metagross, Aggron · B: Altaria, Gardevoir, Dusclops | `blasco`; en pantalla, «STEVEN … y ASPIRANTE BLASCO» |
| Steven | 2026-12-13, daily real | — | `aura`, guardado por el launcher en el pendiente; al recargar, el día abandonado lo conserva |

Los equipos aparecen en la RAM durante la animación de entrada al combate, antes del primer texto. Solo comprobado con tests: que el equipo rival siga en la RAM al terminar el combate (lectura de respaldo).

### Quinta revisión con ojos nuevos (fase A, 13/12/2026)

Subagente Sonnet sin contexto previo. No encontró identificaciones erróneas (subconjuntos, equipos mezclados y basura en OPPONENT_B dan «sin variante»). Arreglado, con test y prueba de rotura:

1. **Importar un combate a medias que pasa a abandono perdía la variante** (media-baja, reproducido).
2. **La variante se podía guardar sin la ROM** si el equipo propio no se llegó a leer, y sin ROM el id no se entiende (baja). Ahora la variante apunta la ROM en el día o el pendiente si no la sabían.
3. **La variante de aquí se podía pegar a un día de otro intento** ya presente (p. ej. importado de otro PC) (baja, reproducido). Ahora solo se lee si este combate es el intento del día (tiene pendiente suyo) y el respaldo solo si el día se acaba de crear.
4. **Dos pendientes de la misma fecha (disco y localStorage) podían perder la variante** al juntarse, y el resumen de importación decía «con el equipo del otro intento» aunque solo llegara la variante o el final (baja, reproducido).
5. **Variantes declaradas por un pack** en `symbols.json`: ahora se exigen ids únicos, al menos dos especies y equipos distintos.

Se queda: con un equipo que no coincide con ninguna variante, la lectura se reintenta hasta 6 veces al empezar y otras 6 al acabar, una copia de memoria por segundo. No se ha notado nada jugando, pero podría dar algún tirón en un PC lento.

### Fase B (dibujar el sello): rama `launcher-local/sello-rival`

Decisión de Javier: la fase B no entra en la 3.0.0 (la fase A ya guarda el dato desde el primer día); va en esta rama, creada desde `launcher-local/historial`, que no se toca.

- **Qué se dibuja** (`runner/rival-stamp.js`, `rivalStampView`): Cintia, el sprite frontal de Gastrodon (`dp`), Togekiss (`pt`) o Porygon-Z (`new`); Steven, él y el compañero del día (AURA o BLASCO). Red, Gold y los días sin `rival` no llevan sello (`null`); si falta alguna imagen, tampoco (nunca medio sello).
- **Imágenes de AURA y BLASCO:** en la ROM son `TRAINER_HOL_MAY` y `TRAINER_HOL_WALLY` (`may.png` y `wally.png` de pokeemerald-expansion 8fb02c6, con su `.pal`). Extraídas con `scripts/extract-trainer-pics.py` a `runner/sprites/trainers/dailysteven-aura.png` y `-blasco.png`. **Comparadas con el combate real** (Daily Steven 0.1.11 en el emulador, semillas del 2026-12-13 para AURA y del 2026-12-08 para BLASCO, color de 5 bits): las dos coinciden al 100 % píxel a píxel (811 de 811 y 755 de 755) en el fotograma en que entran en pantalla; la paleta está byte a byte en la ROM. Cuando se detienen en su sitio, el último tramo de la animación cambia unos pocos píxeles de contorno (93–96 %), igual que ya pasaba con STEVEN (72 %, anotado en `SOURCE.json`).
- **Cómo se dibuja:** una placa de 45×45 con borde de tinta y filete, con las imágenes reducidas a la mitad (bloques de 2×2, color más repetido, sin mezclas; un contorno casi negro gana siempre) y a escala entera. En la tarjeta va **arriba a la derecha**, girada +6° y con desgaste fijo por fecha como el sello del logo (que gira −7°). Es el único hueco libre: el cartel «DÍA N» está centrado, el entrenador abajo a la izquierda y el pie (@, racha, logo, firma) abajo. El sello solo se dibuja si queda a la derecha del cartel (`rivalSealFits`): cabe hasta «DÍA 9999»; con 5 cifras se omite antes que taparlo.
- **Hall of Fame:** miniatura (la placa sin girar, ×2) a la derecha de cada entrada que tenga el dato (`sealThumb`). Las entradas sin dato salen como antes.
- **Pack nuevo:** además de las especies, la entrada de la tabla necesita `stamp` (`docs/CONTENT_RELEASES.md`).
- **Tests:** `scripts/test-rival-stamp.mjs` (9), con las imágenes reales decodificadas en el propio test. Roturas a propósito, todas detectadas: placa de 41 px (con ella AURA no cabía y salía sin sello, un fallo que vi en las capturas), sin la regla del contorno, sello desplazado sobre el cartel, Hall of Fame sin `rival`, y «medio sello».

### Sexta revisión con ojos nuevos (fase B, 13/12/2026)

Subagente Sonnet sin contexto previo. No encontró solapes ni fallos en el uso normal. Arreglado, con test y prueba de rotura: (1) un fallo al dibujar el sello tumbaba la tarjeta entera (ahora sale sin sello y con aviso); (4) `variantInfo` lanzaba con una ROM llamada `__proto__`/`constructor` (hoy inalcanzable porque la ROM se normaliza a 64 hex, pero un día malo tiraba todo el Hall of Fame); (5) el cartel «DÍA N» y su réplica `bannerRect` tenían las constantes duplicadas; (8) tests que prometían más de lo que probaban. Se queda, a sabiendas: solo se dibujan variantes con `stamp` en la tabla del launcher (las declaradas solo en `symbols.json` se guardan pero no se dibujan, documentado); una figura muy ancha de un pack futuro no cabría en la placa y saldría sin sello, con aviso en consola; el sello queda a 2 px del borde derecho de la tarjeta (sin recorte, pero sin aire); la miniatura del Hall of Fame hace saltar un poco la lista al cargar y solo sale en la lista, no en el detalle.

## 14. Variante reservada `ev` (rama `launcher-local/evento-secreto`)

Una cuarta variante del equipo de Cintia, con id neutro `ev`, que se reconoce y se guarda igual que las otras (equipo entero leído de la RAM, tabla por ROM, mismas lecturas, fusión e importación). Cómo se muestra va declarado en su entrada de la tabla de `runner/rival-variant.js`. Lo ya guardado sin variante no se reinterpreta. Cada logro lleva ahora una clave estable (`firstTry:<daily>`, `complete`, …). Tests: `test-rival-variant.mjs`, `test-rival-stamp.mjs` y `test-dex-achievements.mjs`.

## 15. Combate cerrado a medias visto antes de volver a entrar (3.0.1, rama `launcher-local/pokedex-pendiente`)

Caso real de la 3.0.0: Javier cerró el launcher en pleno combate de Gold y, al reabrir, abrió la Pokédex antes de entrar en el daily. El abandono solo se cierra en `settleAbandonedGame` (runner, al entrar), así que hasta entonces el equipo vive en `history.pending` y el intento ya está gastado en `stats.pending`: la Pokédex salía vacía y la racha actual en 0. Los datos estaban bien (el abandono se registró con su equipo al entrar). Arreglo solo de lectura en la Pokédex: `withPendingDay` (`runner/daily-dex.js`) añade a la vista un día provisional (`result: null`, `provisional: true`, con el equipo del pendiente si lo hay) cuando `history.pending` y `stats.pending` son la misma fecha; la racha de días actual lo cuenta y la de victorias queda en 0. Sin resultado a propósito: el combate puede seguir en otro launcher, así que nunca cuenta como derrota. No se añade si el día ya está cerrado ni si los contadores ya lo dan por jugado (sin doble cuenta). Hall of Fame y Logros no cambian (solo victorias). Tests: `scripts/test-pending-view.mjs`, con roturas a propósito (siete) detectadas.
