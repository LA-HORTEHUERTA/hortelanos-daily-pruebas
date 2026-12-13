# Ranking: funciones nuevas del servidor (4.1 a 4.5) y runbook de despliegue

Respuesta a `cloudflare-tareas-isdev.md`. Este documento cuenta qué se ha hecho en el servidor, qué tiene que hacer después el launcher y cómo desplegarlo.

## Estado en una frase

El servidor (`services/ranking-api/`) ya tiene las cinco funciones preparadas, compatibles hacia atrás. **No se ha desplegado nada ni se ha tocado producción**: ningún comando con `--remote` y ningún `deploy`. **No se ha tocado el cliente** (`shell/`, `runner/`, `shared/`). La sección 3 es el runbook para quien tenga la cuenta de Cloudflare.

- Rama: `habilitar-funcionalidades-cyntia`, sin commit todavía.
- Comprobado en local: `npm test` (13 tests en verde: los 9 de antes y 4 nuevos, uno por tarea) y `wrangler dev` con la D1 local, con las 8 migraciones aplicadas y llamadas reales a todos los endpoints nuevos.

---

## 1. Qué se ha hecho, por tarea

| Tarea | Migración | Endpoints | Ficheros |
|---|---|---|---|
| 4.1 Primer ganador | — | `first_of_day` en `/ranking`; `first_ever` en `/ranking/all?game=` | `src/index.js` |
| 4.2 Rapidez | — (las columnas ya existían) | `POST /win` acepta `turns` y `alive_count`; `?sort=turns` en `/ranking` y `/ranking/all` | `src/index.js` |
| 4.3 Traspaso de @ | `0006_identity_transfers.sql` | `POST /identity/transfer/start`, `POST /identity/transfer/claim` | `src/index.js` |
| 4.4 Estadísticas | `0007_day_teams.sql` | `POST /win` acepta `team`; `GET /stats/pokemon`, `GET /stats/today` | `src/index.js`, `src/seed.js` (`SPECIES_MAX`) |
| 4.5 Votaciones | `0008_polls.sql` | `GET /poll/current`, `POST /vote` | `src/index.js`, `scripts/admin-polls.mjs` |

Además:
- `package.json` tiene ahora `npm test` (`node --test test/*.test.js`) y los scripts `admin:poll-create|list|close`.
- `test/harness.js` es el harness compartido. Ejecuta el Worker real contra `node:sqlite`, carga todas las migraciones en orden e imita `meta.changes` de D1.
- `test/features.test.js` lleva los tests de 4.1 a 4.5, con sus casos de error.
- El `README.md` del servicio está actualizado.

Las tres migraciones solo **añaden** tablas e índices: no tocan las que ya existen. `/health` no cambia.

### 4.1 Primer ganador

- Cada entrada de `/ranking` trae `first_of_day: true|false`. Es `true` para el `won_at` más temprano del día, también cuando la lista se ordena por turnos.
- `/ranking/all?game=<id>` añade `first_ever: { instagram, play_date, won_at }`: la primera victoria registrada de ese juego. Sin `game` no aparece, porque «el primero de todas las ROMs» no tiene sentido.

### 4.2 Ranking por rapidez

- `POST /win` acepta `turns` (entero de 1 a 300) y `alive_count` (entero de 0 a 6), **opcionales**.
- Un valor fuera de rango, o que no sea un número entero, se guarda como `NULL`. La victoria **se acepta igual**: una métrica mala no debe costarle la victoria a nadie.
- Regla para los reenvíos (`already`): se rellenan las métricas que estaban vacías y **nunca se sobrescriben** las ya guardadas (`COALESCE`). Así un launcher antiguo que ganó sin métricas las completa si las reenvía, y nadie puede «mejorar» su marca después.
- Cada entrada trae `has_metrics` (`true` si tiene `turns`), para que la UI marque las victorias sin datos.
- `GET /ranking?...&sort=turns`: ordena por menos turnos, con las victorias sin datos al final y el empate resuelto por hora. Cualquier `sort` que no sea `time` ni `turns` responde `400 invalid_sort`. Sin `sort`, todo queda como hasta ahora.
- `GET /ranking/all?game=<id>&sort=turns`: mejor marca de cada @ (`best_turns`, `best_play_date`). Solo cuentan las victorias con turnos.

### 4.3 Recuperar el @ en otro PC

Como pide el MD, con un código de traspaso de un solo uso. Los detalles:

- **Código**: 10 caracteres Crockford base32 (unos 50 bits, con `crypto.getRandomValues`). Caduca a los 10 minutos.
  - En la base solo se guarda su **SHA-256**.
  - Pedir otro código anula el anterior.
  - Se aceptan minúsculas, espacios y guiones, y la O se lee como 0 y la I/L como 1, para que se pueda dictar o copiar a mano.
- **Claim atómico**: un solo `env.DB.batch`.
  1. La primera sentencia marca el código como `used` solo si sigue `pending`, no ha caducado y el PC antiguo **conserva ese mismo @**. Si se renombró entre medias, el código ya no vale.
  2. Las sentencias siguientes mueven `device_identities`, `daily_wins`, `event_clears` y `device_avatars`, pero solo las filas de ese traspaso concreto. Si la primera no ha cambiado nada, el resto tampoco cambia nada.
- **El PC nuevo tiene que estar limpio**: sin @, victorias, insignia ni foto propios (`409 device_in_use`). Así nunca se fusionan dos identidades ni choca con los índices únicos.
- **PC antiguo**: si vuelve a usar ese @ (en `/win` o en `/identity`), recibe `409 identity_transferred`. Puede registrar otro @ nuevo si quiere.
- **Límites del MD que se respetan**:
  - el cupo de 2 renombres al día (`change_date`, `renames_today`) viaja con la identidad;
  - los @ quemados van por @ y no por dispositivo, así que el traspaso no se los salta;
  - cualquier fallo del código (mal escrito, inexistente, caducado, usado o anulado) responde lo mismo, `400 invalid_code`;
  - hay un límite propio de 5 canjes por minuto e IP.
- **Limpieza**: al pedir un código se borran los códigos no usados que caducaron hace más de un día. Los `used` se conservan, porque son los que permiten responder `identity_transferred`.

### 4.4 Estadísticas por Pokémon: rediseño

El MD proponía una tabla `win_teams` con `device_id` y el equipo de cada victoria. Pero **el equipo del día sale de la semilla** (`runner/team-preview.js` → `pickTeamSpecies(seed)`): todos los ganadores de un (juego, día) tienen el mismo equipo. Guardarlo por victoria repetiría el mismo dato miles de veces y ataría un `device_id` a cada fila sin necesidad. Por eso:

- `day_teams(game_id, play_date, species, reports)` guarda **un equipo por día**, con cuántos clientes lo han enviado. No guarda `device_id` ni IP.
- `/stats/pokemon` toma de cada día el equipo **más enviado**, de modo que un cliente modificado no lo cambia, y lo **pondera por las victorias de ese día**.
- `team` en `POST /win`: opcional. Son 6 enteros dentro del rango de especie de la ROM (`SPECIES_MAX` en `src/seed.js`).
  - Si no es válido, se ignora y la victoria se acepta.
  - Solo se cuenta en victorias nuevas, no en reenvíos.
  - El orden da igual, porque se guarda ordenado.
- `/stats/today`: victorias del día por ROM y número de jugadores distintos.
- `rom_hash` (opcional en el MD) **no se ha añadido**: nada lo usaría hoy. Se puede añadir más adelante sin romper nada.

### 4.5 Votaciones

- `polls(id, question, options, opens_at, closes_at)` y `votes(poll_id, option_index, device_id, voted_at)`, con un voto por (encuesta, dispositivo).
- Las encuestas se crean **solo** con el script de administración `scripts/admin-polls.mjs`, como `admin-handles.mjs`. No hay endpoint público para crearlas.
- Para votar hace falta un @ registrado. Hay límite por IP, y la encuesta se cierra sola en `closes_at`.
- `GET /poll/current` devuelve la encuesta abierta o, si no hay ninguna, la última cerrada, para enseñar los resultados.
- **Cambio sobre el plan**: `GET /poll/current` **no** acepta `?device=`. El `device_id` es la contraseña y en una URL acabaría en logs y cachés. `my_vote` llega en la respuesta de `POST /vote`; con `409 already_voted` también, así que el cliente puede guardarlo en local.
- Las fechas se comparan como instantes, no como texto: `…00Z` y `…00.000Z` son el mismo momento. El script normaliza las fechas a ISO.

---

## 2. Contrato de la API para el launcher (trabajo pendiente del cliente)

Todo es opcional y compatible hacia atrás. Un launcher que no envíe nada nuevo funciona igual que hoy, y los campos nuevos de las respuestas se pueden ignorar. **Ninguna respuesta incluye un `device_id`** (los tests lo comprueban). Las cabeceras y el límite por IP son los de siempre: 10 POST y 60 GET por minuto e IP, y 5 canjes de código por minuto e IP.

### 2.1 `POST /win` con métricas y equipo (4.2 y 4.4)

```json
{
  "game_id": "dailygold",
  "play_date": "2026-12-13",
  "seed": "…",
  "instagram": "usuario",
  "device_id": "…",
  "turns": 37,
  "alive_count": 4,
  "team": [6, 3, 9, 150, 25, 1]
}
```

Respuesta (igual que antes, con dos campos nuevos en cada entrada):

```json
{ "ok": true, "already": false, "rank": 1, "count": 1, "event_cleared": false,
  "entries": [{ "rank": 1, "instagram": "usuario", "display": "@usuario", "won_at": "2026-12-13T18:52:31.132Z",
                "alive_count": 4, "turns": 37, "has_metrics": true, "first_of_day": true, "badges": [] }] }
```

Qué tiene que hacer el cliente:
- Leer al ganar los turnos y los Pokémon que quedan en pie, y enviarlos. **Hoy el launcher no lo hace** (ver la sección 5). Si un pack no sabe dónde está el contador de turnos, se omite `turns`: no es un error.
- `team`: los ids **internos de especie de la ROM** (los mismos que usa `pickTeamSpecies`), no los de la Pokédex nacional.

Error nuevo: `409 { "error": "identity_transferred", "instagram": "usuario" }`. Lo recibe el PC desde el que se traspasó ese @; el cliente debería decir «este @ se movió a otro PC» y ofrecer elegir otro.

### 2.2 Rankings (4.1 y 4.2)

- `GET /ranking?game=dailygold&date=2026-12-13&sort=turns` devuelve `{ game_id, play_date, sort, entries, count }`. Cada entrada trae `first_of_day` y `has_metrics`.
- `GET /ranking/all?game=dailygold` devuelve el ranking de siempre y además `sort: "time"` y `first_ever: { instagram, play_date, won_at }`.
- `GET /ranking/all?game=dailygold&sort=turns` devuelve `entries: [{ rank, instagram, display, badges, best_turns, best_play_date }]` y `first_ever`.
- Error: `400 invalid_sort`.

UI sugerida:
- un icono de «primero del día» donde `first_of_day`;
- una pestaña «Más rápidos» con `sort=turns`;
- «—» en las victorias con `has_metrics: false`.

### 2.3 Traspaso de @ (4.3)

PC antiguo, botón «Generar código»:

```
POST /identity/transfer/start   { "device_id": "…" }
201 { "ok": true, "instagram": "usuario", "code": "Q5YTPMQPC3", "expires_at": "2026-12-13T19:02:31.149Z" }
409 { "error": "identity_required" }     ← este PC no tiene @
```

PC nuevo, botón «Usar código» (sin @ todavía):

```
POST /identity/transfer/claim   { "device_id": "…", "code": "q5ytp-mqpc3" }
200 { "ok": true, "instagram": "usuario", "renames_today": 0, "renames_left": 2 }
400 { "error": "invalid_code" }           ← mal escrito, caducado, usado o anulado (no se distingue)
409 { "error": "device_in_use" }          ← este PC ya tiene @, victorias, insignia o foto propios
429 { "error": "rate_limited" }
```

Qué tiene que hacer el cliente:
- Mostrar el código grande, con una cuenta atrás de 10 minutos. Avisar claramente de que **el PC antiguo perderá el @**, sus victorias, la insignia y la foto.
- Tras un claim correcto, guardar `instagram` como identidad local, igual que tras `POST /identity`.
- `device_in_use`: explicar que el código solo se puede usar en un PC que no haya jugado con otro @. Hoy no hay forma de «vaciar» un PC; si hiciera falta, sería una función nueva.

### 2.4 Estadísticas (4.4)

```
GET /stats/pokemon?game=dailygold[&date=2026-12-13]
200 { "game_id": "dailygold", "date": null, "days_with_team": 40, "total_wins": 812,
      "species": [{ "species": 25, "wins": 120, "days": 6 }, …],
      "days": [{ "play_date": "…", "team": [1,3,6,9,25,150], "wins": 6 }] }   ← "days" solo con date
400 invalid_game | invalid_date

GET /stats/today[?date=2026-12-13]
200 { "play_date": "2026-12-13", "games": { "dailygold": 6, "dailysteven": 0, "dailyred": 0, "dailycintia": 0 },
      "total_wins": 6, "players": 6 }
```

- `species.wins` es el número de victorias en las que esa especie estaba en el equipo ganador.
- La traducción de id a nombre la hace el cliente con los datos que ya tiene (`runner/team-preview-data.js`).
- Caché: 300 s en `/stats/pokemon` y 60 s en `/stats/today`.
- Las estadísticas solo empiezan a llenarse cuando el launcher envíe `team`.

### 2.5 Votaciones (4.5)

```
GET /poll/current
200 { "poll": null }
200 { "poll": { "id": "jefe-daily-5", "question": "¿Quién es el jefe del daily 5?", "open": true,
                "opens_at": "…", "closes_at": "…", "total": 1,
                "options": [{ "index": 0, "label": "Lance", "votes": 0 }, …] } }

POST /vote   { "poll_id": "jefe-daily-5", "option_index": 2, "device_id": "…" }
201 { "ok": true, "my_vote": 2, "poll": { … } }
409 { "error": "already_voted", "my_vote": 2, "poll": { … } }
409 { "error": "identity_required" } | { "error": "poll_closed" }
400 { "error": "invalid_option" }   404 { "error": "poll_not_found" }
```

Qué tiene que hacer el cliente:
- Mostrar una tarjeta de votación cuando `poll.open` sea `true`, y los resultados cuando sea `false`.
- Guardar `my_vote` en local por `poll.id`, para marcar la opción elegida sin pedir nada más al servidor.
- `option_index` tiene que ser un número entero: `"1"` se rechaza.

### 2.6 Administración de encuestas (con la cuenta de Cloudflare)

```sh
cd services/ranking-api
npm run admin:poll-create -- jefe-daily-5 "¿Quién es el jefe del daily 5?" "Lance" "Clair" "Red" --days 7
npm run admin:poll-create -- jefe-daily-6 "Pregunta" "A" "B" --opens 2027-02-01T00:00Z --closes 2027-02-08T00:00Z
npm run admin:poll-list                 # encuestas con los votos por opción
npm run admin:poll-close -- jefe-daily-5
```

- `--local` lo ejecuta contra la D1 de `wrangler dev`.
- La pregunta y las opciones viajan en un `.sql` temporal con las comillas escapadas, así que se pueden usar comillas y tildes.
- Límites: id `[a-z0-9_-]{1,40}`, de 2 a 10 opciones de hasta 80 caracteres y pregunta de hasta 200.

---

## 3. Runbook de despliegue (Tarea 0)

Para quien tenga la cuenta **propietaria**. Va desde `services/ranking-api` y usa solo el Worker y la D1 originales. Nada de esto se ha ejecutado.

**0. Preparar.** `npm ci`, y después `npx wrangler login` (o `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID`). Comprobar la cuenta con `npx wrangler whoami`.

**1. Ver qué hay.**

```sh
npx wrangler deployments list --name hortelanos-daily-ranking        # anota el id de versión ACTIVA
npx wrangler d1 info hortelanos-daily-ranking                       # confirma el id eca9b63a-…
npx wrangler d1 migrations list hortelanos-daily-ranking --remote   # migraciones pendientes
curl -s https://hortelanos-daily-ranking.<subdominio>.workers.dev/health
```

- Si `deployments list` o `d1 info` dan los errores `10007` o `7404`, no es la cuenta propietaria. **Parar aquí.**
- En el dashboard (Workers → `hortelanos-daily-ranking` → Settings → Bindings), confirmar que `DB` apunta a la D1 `eca9b63a-3714-4c58-bf0e-9c478dc6d8c8`. Anotar también las variables y secretos (`ALLOWED_ORIGINS`, `SUBMIT_SECRET`, `EVENT_WEBHOOK`): el deploy no los toca, pero conviene saber qué había.

**2. Comprobar duplicados de @** (solo si la 0003 está pendiente, porque crea un índice único):

```sh
npx wrangler d1 execute hortelanos-daily-ranking --remote --command \
  "SELECT instagram, COUNT(*) AS n FROM device_identities GROUP BY instagram HAVING n > 1"
```

Si sale alguna fila, hay que resolverla a mano antes de seguir, con quien decida qué dispositivo se queda el @.

**3. Copia de seguridad** (obligatoria antes de migrar):

```sh
npx wrangler d1 export hortelanos-daily-ranking --remote --output backup-$(date -u +%Y%m%dT%H%MZ).sql
```

Guarda el fichero fuera del repo, porque contiene `device_id`. Apunta también el id de versión del paso 1.

**4. Migrar y desplegar** (desde el commit que se haya integrado en `main`):

```sh
npm test                       # en verde antes de subir nada
npm run db:migrate:remote      # aplica 0001…0008 las que falten, en orden
npm run deploy
npx wrangler deployments list --name hortelanos-daily-ranking   # anota el id de versión NUEVA
```

El orden importa poco: el código nuevo tolera que falten 0006 a 0008 (el traspaso, las estadísticas y las votaciones dan `503`, y las victorias siguen funcionando), y las migraciones nuevas no rompen el código antiguo. Aun así, **primero migrar y después desplegar**.

**5. Comprobar** (solo GET; nada de victorias de prueba en producción):

```sh
API=https://hortelanos-daily-ranking.<subdominio>.workers.dev
D=$(date -u +%F)
curl -s $API/health                                    # games: los 4
for g in dailygold dailysteven dailyred dailycintia; do
  curl -s -o /dev/null -w "$g %{http_code}\n" "$API/ranking?game=$g&date=$D"   # 200 los 4
done
curl -s "$API/ranking?game=dailygold&date=$D&sort=turns" | head -c 300
curl -s "$API/ranking/all?game=dailygold" | head -c 300                         # trae first_ever
curl -s "$API/stats/today"
curl -s "$API/stats/pokemon?game=dailygold"                                     # vacío hasta que el launcher envíe team
curl -s "$API/poll/current"                                                     # {"poll":null}
```

El `POST /win` y el traspaso se prueban **solo en local** (`npm run db:migrate:local && npm run dev`).

**6. Si algo falla:**

```sh
npx wrangler rollback <id-versión-anterior> --name hortelanos-daily-ranking
curl -s $API/health && curl -s "$API/ranking?game=dailygold&date=$D"
```

- Las migraciones 0006 a 0008 solo añaden tablas, y el código antiguo no las usa: **no hace falta deshacerlas** para volver atrás.
- Solo si se quisiera borrarlas: `DROP TABLE votes; DROP TABLE polls; DROP TABLE day_teams; DROP TABLE identity_transfers;`, y quitar sus filas de `d1_migrations`.
- Para restaurar datos: `npx wrangler d1 execute hortelanos-daily-ranking --remote --file backup-….sql`, sobre una base vacía, y solo como último recurso.

**7. Entregar** (sección 7 del MD original): el commit desplegado, las migraciones aplicadas (`migrations list`), los ids de versión antes y después, y lo que se comprobó en el paso 5.

---

## 4. Limitaciones, dichas claro

- **Turnos y equipo**: lo que envía el cliente no tiene prueba criptográfica. Se rechazan los valores imposibles y las marcas no se pueden reescribir, pero un cliente modificado puede enviar un número de turnos falso que sea verosímil. El equipo es más difícil de falsear, porque se usa el más enviado de cada día.
- **Estadísticas**: solo llegan victorias, así que se sabe qué especies aparecen en equipos ganadores, pero **no** la tasa de victoria por Pokémon ni el «% de jugadores que ganó hoy». Para eso habría que enviar también los intentos o las derrotas, y eso es una decisión de producto de Javier (privacidad y volumen en el plan Free).
- **Votaciones**: un `device_id` se puede inventar, y con un @ nuevo se vota otra vez. El resultado es orientativo y no es un recuento auditable.
- **Límite por IP**: es «soft», en memoria de cada isolate del Worker, como el que ya había. Frena el abuso casual, pero no es un límite global. En el traspaso, lo que de verdad protege son los ~50 bits del código y sus 10 minutos de vida. El MD pedía también «intentos por código»: no tiene sentido aquí, porque quien prueba códigos no sabe a cuál está atacando. Los intentos fallidos no se guardan.
- **Traspaso**: el PC nuevo no puede tener datos propios. Quien ya jugó con un @ provisional en el PC nuevo no puede recibir el antiguo sin un paso extra que hoy no existe.

---

## 5. Correcciones al MD original y lo que no se ha podido comprobar

Correcciones (verificadas en el repo):
- **El launcher no está en otro repo**: está en este mismo (`shell/`, `runner/`, `shared/`).
- **El launcher no lee turnos ni Pokémon en pie.** El MD dice «desde la versión 3.0.0», pero el launcher va por la **2.5.9** (`package.json`) y en ninguna rama hay código que lea esas posiciones de memoria. Las coincidencias de `turns` en el cliente son `@returns` de JSDoc. `shared/ranking-client.js` envía solo `game_id`, `play_date`, `seed`, `instagram` y `device_id`. Leer esos datos de cada ROM es trabajo nuevo del cliente.
- **El equipo del día es fijo por semilla**, por eso la 4.4 se ha rediseñado (sección 1). La tabla es `day_teams` en vez de `win_teams`, y no guarda `device_id`.
- **No había `npm test`**: se ha añadido. Ojo, `node --test test/` falla en Node 24, porque trata la carpeta como un fichero; el script usa `node --test test/*.test.js`. Hace falta Node 22.5 o posterior por `node:sqlite`.

No comprobado, para mirar antes de actuar:
- **El estado real de producción**: qué migraciones tiene, qué anuncia `/health`, qué versión está activa y a qué D1 apunta el binding. Sin acceso a la cuenta. Ver `docs/PENDIENTE-CLOUDFLARE-STEVEN.md`.
- **Los rangos de especie por ROM** (`SPECIES_MAX` en `src/seed.js`):
  - `dailygold`, 1 a 411: verificado con `NUM_SPECIES = 412` en `runner/team-preview-data.js`.
  - `dailysteven`, `dailyred` y `dailycintia`: puestos a 2047 de forma provisional. **[comprobar]** con la tabla de especies de cada pack, y ajustarlo antes de que el launcher envíe `team`. Un rango demasiado amplio solo deja pasar ids raros; no rompe nada.
- **Los límites vigentes del plan Free** de Workers y D1. Las consultas nuevas son ligeras (agregados sobre `day_teams` y `daily_wins` por juego, con caché de 60 a 300 s), pero conviene revisar las cifras actuales en la documentación de Cloudflare.

---

## 6. Hoja de entrega por tarea

| Tarea | Commit | Migración | Versión antes → después | Comprobado | Sin comprobar |
|---|---|---|---|---|---|
| 0 | — | (las que falten de 0001 a 0005) | sin desplegar | runbook escrito (sección 3) | todo lo de producción |
| 4.1 | pendiente | — | sin desplegar | tests y `wrangler dev` local | producción |
| 4.2 | pendiente | — | sin desplegar | tests (rangos, `already`, `sort`) y local | producción; lectura de turnos en el cliente |
| 4.3 | pendiente | 0006 | sin desplegar | tests (flujo, caducado, usado, anulado, renombrado, `device_in_use`, `identity_transferred`, sin `device_id`) y local | producción |
| 4.4 | pendiente | 0007 | sin desplegar | tests (inválidos, mayoría, ponderación) y local | producción; `SPECIES_MAX` de Steven, Red y Cintia |
| 4.5 | pendiente | 0008 | sin desplegar | tests (cerrada, doble voto, índice) y local, con `admin-polls --local` | producción |
