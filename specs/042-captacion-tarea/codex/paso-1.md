# Encargo para Codex · Spec 042: cada cliente dice de qué tarea vino + alertas de calidad

Reparto: el PM y QA (Claude) definió los criterios y escribió las pruebas; **tú programas**.

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/captacionRiberBulma`, rama `feat/042-captacion-tarea` (incluye la spec 041).
- Lee `CLAUDE.md`, `.specify/memory/constitution.md` (en especial «Campo primero (offline-first)») y
  `specs/042-captacion-tarea/spec.md` **completa** (H1–H6, RF-01 a RF-12, tabla origen ↔ canal, D1–D5).
- **`submit_capture` se cambia SOLO con parches de texto**: producción tiene un bloque («interés alto») que la base local
  no tiene. Modelo: `supabase/migrations/20261127000300_freelance_sale.sql` (`pg_temp.patch_function` con fragmentos
  que existan en las dos versiones; el parche debe fallar con error claro si no encuentra el fragmento). Para ver el
  cuerpo local actual, lee las migraciones que lo tocaron por última vez (busca `submit_capture` en
  `supabase/migrations/`); los fragmentos que uses deben ser de líneas que no estén dentro del bloque «interés alto».
- Se reutiliza: `shiftFor` (`src/lib/dates.ts`), `useCatalogs.ts`, `CaptureForm.tsx`, `src/features/sync/db.ts`,
  `@/ui/*`, `Card` del Panel, `scoped_branch()`, `is_manager()`, `app_is_active()`.

## Pruebas que ya existen y hoy fallan (NO las modifiques)

- `supabase/tests/capture_task_test.sql` (RF-01 a RF-07). La corre QA.
- `tests/unit/taskPick.test.ts` (RF-08) y `tests/unit/qualityAlerts.test.ts` (RF-11).

Deben seguir pasando: todo `npx vitest run` y las pgTAP `submit_capture_test.sql`, `freelance*`, `goals*`,
`daily_sales*`, `sales_goals_test.sql`.

## Qué construir

### A. Migración `supabase/migrations/20261201000400_capture_task.sql` (ya creada con un comentario)

1. RF-01 columna e índice.
2. RF-02 tabla `channel_org_map`, RLS + política `select` para `authenticated`, `grant select`. Carga por **nombre**
   con la tabla de la spec (`insert … select c.id, o.id from channels c join org_channels o on … where (c.name,
   o.name) in (…) on conflict do nothing`). Solo orígenes activos.
3. RF-03 `capture_task_since()`: créala **solo si no existe** (bloque `do $$ … if not exists (select 1 from pg_proc …)
   then execute format('create function public.capture_task_since() returns date language sql immutable
   set search_path = '''' as $f$ select %L::date $f$', (now() at time zone 'America/La_Paz')::date) …`), para que
   reaplicar la migración no mueva la fecha. Revoke de `public, anon, authenticated`.
4. RF-04 `my_tasks_today()` (`stable security definer`, `grant` a `authenticated`): solo si `app_is_active()`; forma
   `{ "day": "…", "tasks": [ … ] }` con los campos de RF-04, ordenadas por `shift` (morning primero) y `start_time`
   (nulls al final).
5. RF-05 `_capture_task(…)` interna (revoke de todos). Regla exacta:
   - candidatas del día = tareas con `branch_id = p_branch`, `work_date` = día La Paz de `p_client`, y
     (`profile_id = p_uid` o `p_uid = any(flyer_ids)`);
   - si `p_wanted` está entre las candidatas del día → `p_wanted`;
   - pool = candidatas del turno `shift_for(p_client)`; si vacío, todas las candidatas del día;
   - 1 en el pool → esa; varias → la única del pool cuyo `channel_id` está en `channel_org_map` para `p_channel`
     (si hay 0 o más de 1 → null); 0 → null.
6. RF-06 parches a `submit_capture`: declarar `v_task uuid;`; calcular `v_task` después de que `v_branch`, `v_client`
   y el canal estén resueltos (un `assignment_id` que no castea a uuid → null, con un bloque `begin … exception when
   others then … end`); sumar `assignment_id` a la lista de columnas y `v_task` a la de valores del `insert` en
   `prospects`. La rama de idempotencia no cambia.
7. RF-07 `data_quality_alerts(p_from, p_to, p_branch)`: `forbidden` si no `app_is_active()` o no `is_manager()`;
   alcance con `scoped_branch(p_branch)` (mira `monthly_goals_progress` en
   `20261201000200_daily_sales.sql`). Devuelve un arreglo por sucursal activa del alcance (también las que no tienen
   datos, con ceros y `without_task: []`). `without_task`: `captures` = cantidad, `name` = `profiles.full_name`.
8. Encabezado «Deshacer» completo (drop de funciones, tabla, columna, y cómo revertir los parches: aplicar los
   parches inversos).
9. Relee la migración completa.

### B. App

1. `src/features/capture/taskPick.ts` (RF-08), firmas exactas.
2. `useCatalogs.ts`: clave `captacion.catalogs.v6`, suma `channelOrgMap: Record<number, number[]>` (de
   `channel_org_map`), v5 pasa a la lista de respaldo (sin mapa → `{}`).
3. `src/features/capture/useMyTasks.ts` (RF-09): con señal llama `my_tasks_today` y guarda `{ day, tasks }` en
   `localStorage` con clave `captacion.mytasks.<profileId>`; sin señal o si falla, usa lo guardado solo si `day` es
   hoy (La Paz, `laPazDate`); si no, `[]`. No bloquea el formulario mientras carga.
4. `CaptureForm.tsx` (RF-10): con `pickTask(tasks, shiftFor(new Date()), channelId, channelOrgMap)`:
   - `choose`: grupo «¿De qué tarea vino?» debajo del origen, botones con `taskLabel` (`aria-pressed`) y «Ninguna de
     estas»; arranca con `preselected`; si el origen cambia y nadie tocó la elección, se recalcula; si nada está
     elegido, «Guardar» muestra el error «Elige de qué tarea vino» (como los otros errores del formulario) y no envía;
   - `auto`: manda esa tarea sin mostrar nada; `none`: nada.
   - `CapturePayload.assignment_id?: string` (comentado como los vecinos); se manda la tarea elegida o nada.
   - A 360 px los botones ocupan el ancho y se leen completos (pueden ir uno debajo del otro).
5. `src/features/dashboard/qualityAlerts.ts` (RF-11), firmas y textos exactos de las pruebas. Exporta `QualityRow`.
6. Panel (RF-12): tarjeta «Calidad de los datos» con el rango de hoy − 7 a ayer; lista de alertas (🔴 high, 🟠
   medium, usando los tokens/colores del tema que ya usa el Panel) o «Datos al día ✓». Respeta el selector de
   sucursal del Panel si existe (pásalo como `p_branch`).

Criterios que QA prueba en el navegador (`vol.verdolago`, `aux.verdolago`, `enc.verdolago`, clave `Captacion.2026`):
1. Volantera en una sola tarea: el formulario no muestra la pregunta y el cliente queda vinculado.
2. Auxiliar con varias tareas: «¿De qué tarea vino?» con la de Volantes marcada al elegir origen Volanteo; cambia a
   Messenger → se marca RRSS-Mensajería (tarea de la tarde no aparece a la mañana).
3. Sin elegir (origen sin correspondencia) no guarda y avisa; «Ninguna de estas» guarda sin tarea.
4. Sin señal (modo avión con tareas ya guardadas): la pregunta aparece igual y la captación se sincroniza después con
   la tarea.
5. Encargada: Panel con «Calidad de los datos» y las alertas de los datos de prueba.
6. A 360 px sin desborde.

## Límites

- No modifiques pruebas existentes ni migraciones anteriores.
- Sin dependencias nuevas; sin `config.toml`, `vite.config.ts` ni `.env*`.
- Sin comandos de base de datos, docker, git ni red. Sin commit.
- TypeScript estricto sin `any`; async/await; arrow en callbacks; comentarios en español; código y BD en inglés; UI en
  español. Mismo formato que los archivos vecinos.

## Cómo comprobar

```sh
npx vitest run
npx tsc -b
npx eslint .
```

## Qué entregar

Resumen corto: archivos cambiados, salida de los comandos, dónde se resuelve cada criterio, los fragmentos usados en
los parches de `submit_capture` y decisiones propias.
