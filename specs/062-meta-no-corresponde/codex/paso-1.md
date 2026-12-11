# Encargo para Codex · Spec 062: meta «No corresponde»

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-062`, rama `feat/062-meta-no-corresponde`.
- Lee `CLAUDE.md`, `.specify/memory/constitution.md` y `specs/062-meta-no-corresponde/spec.md` **completa** (D1–D7,
  H1–H3, RF-6201 a RF-6211, textos exactos).
- Cuerpos vigentes de las funciones que reemplazas (producción = local; cópialos enteros y cambia solo lo necesario):
  - `org_upsert(jsonb, uuid)`, `org_save_many(jsonb)`, `org_copy_day_v2(smallint, date, date)`,
    `org_list(date, date, smallint[])` → `supabase/migrations/20261208000200_call_list.sql`.
  - `goals_for_day(smallint, date)` → `supabase/migrations/20261210000200_panel_official_sales.sql`.
  - `_calendar_rows(date, date, smallint[], uuid)` → `supabase/migrations/20261202000300_calendar_done_rule.sql`
    (conserva su `revoke`/`grant`).
- Modelo de estilo: la spec 056 (`20261208000200_call_list.sql`, `src/features/organization/callList.ts`).

## Pruebas que ya existen y hoy fallan

- `supabase/tests/goal_not_applicable_062_test.sql` (pgTAP, 43): contrato de la base.
- `tests/unit/goalNa062.test.ts` (Vitest): `goalNa.ts`, `resultFields` y `channelBreakdown` / `channelGoalText`.

Deben seguir pasando sin tocarlas: todas las demás pgTAP (en especial `call_list_056_test.sql`,
`share_goal_required_test.sql`, `strategy_day_test.sql`) y las 829 Vitest (en especial `goalsBreakdown.test.ts`,
`resultFields.test.ts`, `callList056.test.ts`, `organization.test.ts`, `calendar.test.ts`).

## Qué construir

1. **Migración `supabase/migrations/20261211000100_goal_not_applicable.sql`** (ya creada con un comentario; agrega un
   bloque «Deshacer» como en las anteriores):
   - RF-6201: columnas y los dos `check` con nombre.
   - RF-6202 `org_upsert`: leer las marcas con validación de tipo (`jsonb_typeof` distinto de `boolean` y no nulo →
     `invalid_input` con detalle `goal_na` / `share_goal_na`). Marca efectiva: `goal_na` solo si `v_flags.uses_goal and
     not v_calls`; `share_goal_na` solo si `v_flags.uses_share_goal`. Con la marca en `true`, la meta queda `null` y no se
     exige. D7 al editar con la clave ausente. Guardar en `insert` y `update`.
   - RF-6203 `org_save_many`: pasar `goal_na` y `share_goal_na` de cada ítem (igual que `goal`).
   - RF-6204 `org_copy_day_v2`: copiar las marcas con la misma condición que las metas.
   - RF-6205 `org_list` y `_calendar_rows`: agregar `goal_na` y `share_goal_na` a cada fila.
   - RF-6206 `goals_for_day`: en `by_channel` agregar `goal_na` (count de tareas con `goal_na`), `share_goal_na`,
     `result_on_goal` (`sum(result) filter (where goal is not null)`) y `share_result_on_goal` (ídem con
     `share_goal`); el `having` incluye también `bool_or(a.goal_na or a.share_goal_na)`. Nada más cambia.
   - No toques `org_results_pending`, `_channel_performance_rows` ni `org_report_result` (RF-6207).
2. **Tipos**: `Assignment` y `AssignmentInput` (`src/features/organization/api.ts`), filas del calendario
   (`src/features/calendar/logic.ts`), `ChannelGoal` (`src/features/goals/api.ts`, campos nuevos opcionales).
3. **Lógica pura** (lo que pide la prueba):
   - Nuevo `src/features/organization/goalNa.ts` con `NOT_APPLICABLE`, `naOptions`, `readGoals` (sacar la función del
     componente `AssignmentDialog.tsx` y usarla desde ahí; mismos mensajes y campos de error) y `goalCell`.
   - `resultFields` en `organization/logic.ts` (RF-6209).
   - `channelBreakdown` y nueva `channelGoalText` en `goals/logic.ts` (RF-6210). Sin claves nuevas en `total` (la prueba
     `goalsBreakdown.test.ts` compara el objeto exacto).
4. **Pantallas**. Criterios que QA prueba en el navegador:
   1. Formulario «Nueva asignación» / «Editar» (`AssignmentDialog.tsx`, componente `GoalFields`): bajo cada meta donde
      `naOptions` lo permite, un botón de texto pequeño «No corresponde» (`type="button"`, `aria-pressed`, alto mínimo
      44 px, `data-testid="goal-na-goal"` / `"goal-na-share_goal"`, con el sufijo del subcanal en carga múltiple). Al
      tocarlo: el input queda deshabilitado y vacío, se lee «No corresponde» y aparece «Deshacer», que lo vuelve atrás. Se
      envía `goal_na` / `share_goal_na` en `org_save` y en cada ítem de `org_save_many`. Al editar, abre con la marca
      guardada. Sin botón en listas de llamadas («Llamadas efectivas requeridas») ni en canales sin meta.
   2. Planificación (`OrganizationPage.tsx`, `Score` y su uso): con la marca, «No corresponde» en lugar de
      «pendiente de N» / «de N»; si hay resultado, el número sin «de N».
   3. Resultado (`ResultDialog.tsx`): pista del campo «Meta: no corresponde» y sin obligación; con todas las metas N/C,
      también «¿Se hizo?» (sale de `resultFields`).
   4. Calendario (`DayList.tsx`): «Meta: no corresponde» / «Meta compartidas: no corresponde».
   5. Metas › Diario › «Por canal» (`GoalsPage.tsx`): columna Meta con `channelGoalText`; «Meta compart.» igual para
      compartidas («No corresponde» si `share_goal = 0` y `share_goal_na > 0`).
   6. Excel de Planificación (`exportOrganization.ts`): «Meta» y «Meta compartidas» con `goalCell`.
   7. Celular de 360 px: el formulario no desborda con dos metas y sus botones.

## Límites

- No modifiques pruebas existentes ni migraciones anteriores.
- Sin dependencias nuevas. Sin `config.toml` ni `.env*`. Sin commit ni push.
- TypeScript estricto, sin `any`. Mismo formato que los archivos vecinos (prettier del proyecto).

## Cómo comprobar

No tienes Docker: QA corre la base y el navegador.

```sh
npx vitest run
npx tsc -b
npx eslint .
```

Antes de entregar, relee la migración completa buscando líneas cortadas o paréntesis sin cerrar.

## Qué entregar

Un resumen corto con los archivos cambiados, la salida de los comandos, dónde se resuelve cada criterio y tus decisiones
propias.
