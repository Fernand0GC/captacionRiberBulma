# Encargo para Codex · Spec 064: copiar el día con sus Indicaciones

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-064`, rama `feat/064-copiar-indicaciones`.
- Lee `CLAUDE.md` del repo, `.specify/memory/constitution.md` y `specs/064-copiar-indicaciones/spec.md` completa
  (decisiones D1–D7, requisitos RF-6401…RF-6406).
- Punto de partida: la versión vigente de `public.org_copy_day_v2` está en
  `supabase/migrations/20261211000100_goal_not_applicable.sql` (desde la línea 266). Cópiala entera a la migración
  nueva y cámbiala; no reescribas sus reglas.
- Modelo de migración (encabezado con «Deshacer», `create or replace`, estilo): la misma `20261211000100`.

## Pruebas que ya existen y hoy fallan

- `supabase/tests/copy_day_notes_064_test.sql` (pgTAP, 23): hoy 13 pasan y 10 fallan (Indicaciones y `notes_filled`).
- `tests/unit/copyDay064.test.ts` (Vitest): falta `src/features/organization/copyDay.ts`.

Deben seguir pasando: todo `pnpm test`, y en la base `ajustes_ventas_3_test.sql`, `day_close_test.sql`,
`one_task_per_slot_test.sql`, `call_list_056_test.sql`, `goal_not_applicable_062_test.sql`,
`freelancers_assignment_test.sql`, `shift_hours_054_test.sql`, `share_goal_required_test.sql`,
`plan_permission_053_test.sql` (QA las corre).

## Qué construir

1. **Migración `supabase/migrations/20261213000100_copy_day_notes.sql`** (ya existe, solo con un comentario; reemplaza
   su contenido). `create or replace function public.org_copy_day_v2(p_branch smallint, p_from date, p_to date)
   returns jsonb`, igual firma, `security definer`, `set search_path to ''`. Conserva permisos, validación, cierre del
   día, candado, cruces, conteos y todas las columnas que ya copia. Cambios:
   1. **RF-6401**: el `insert` suma la columna `notes`. Valor: de las filas del origen con la misma clave
      (persona, turno, inicio, fin, canal, subcanal — la del `distinct on`) dentro del grupo, la primera por
      `created_at` cuyo `nullif(btrim(notes), '')` no es nulo; si ninguna, `null`. El texto se copia tal cual (sin
      recortar). `result_notes` **no** se copia.
   2. **RF-6402**: en cada vuelta del bucle que **no** fue `overlap`, actualizar las tareas del destino
      (`branch_id = p_branch`, `work_date = p_to`) con la misma clave que alguna tarea del grupo de origen, cuyo
      `nullif(btrim(notes), '')` es nulo, con el texto del punto 1, solo si ese texto no es nulo. Poner
      `updated_by = auth.uid()` y `updated_at = now()`. Las filas recién insertadas en esa vuelta no cuentan (ya van
      con lo correcto); hazlo de forma que no se cuenten. Sumar las filas actualizadas a `v_filled`.
   3. **RF-6403**: devolver `jsonb_build_object('copied', …, 'skipped', …, 'overlap', …, 'notes_filled', v_filled)`.
      `skipped` sigue siendo `v_total - v_copied - v_overlap`.
   4. Encabezado: qué cambia y «Deshacer: volver a crear `org_copy_day_v2` como en
      `20261211000100_goal_not_applicable.sql`». Mantén los `revoke`/`grant` que tenga la versión vigente, si los tiene.
2. **Dominio `src/features/organization/copyDay.ts`** (RF-6405):
   `copyDayMessage(r: { copied: number; skipped: number; overlap: number; notes_filled?: number }, msg: string):
   { text: string; tone: 'success' | 'info' }`. Pura. Los textos exactos están en la prueba. Reglas:
   - total `copied + skipped + overlap` = 0 → «No había asignaciones para copiar», `info`;
   - `copied = 0` y `overlap = 0`: sin completadas → «Ya estaban todas: no se copió nada (N)», `info`; con completadas
     → «Ya estaban todas (N) · M con indicaciones completadas», `success`;
   - si no: «✓ N {msg}» + « · N ya estaban» (si hay) + « · M con indicaciones completadas» (si hay);
   - siempre al final, si hay `overlap`: « · 1 no se copió porque se cruzan de horario» / « · N no se copiaron …»;
   - `tone` = `success` si `copied > 0` o completadas > 0, si no `info`.
3. **Datos** `src/features/organization/api.ts`: el tipo de `copyDay` suma `notes_filled?: number`.
4. **Pantalla** `src/features/organization/OrganizationPage.tsx`, función `doCopy` (línea ~421):
   1. Usa `copyDayMessage` en lugar del texto armado a mano; `toast(text, tone)`.
   2. El `window.confirm` agrega una línea: «Se copian con sus indicaciones.» (después de «Las que ya estén cargadas
      no se repiten.»).
   3. `setDay(toDay)` sigue igual (cuando el total > 0).

## Límites

- No modifiques pruebas existentes ni migraciones anteriores.
- No toques la Agenda (`src/features/agenda/PlanningPage.tsx`, `copy_agenda`) ni otras funciones SQL.
- Sin dependencias nuevas. Sin `config.toml` ni `.env*`. Sin commit ni push.
- TypeScript estricto, sin `any`. Mismo formato que los archivos vecinos (Prettier del proyecto).

## Cómo comprobar

No tienes Docker: QA corre la base y el navegador.

```sh
pnpm vitest run tests/unit/copyDay064.test.ts
pnpm test
pnpm typecheck
pnpm lint
```

Antes de entregar, relee la migración completa buscando líneas cortadas, paréntesis sin cerrar y que el `insert`
tenga el mismo número de columnas que de valores.

## Qué entregar

Un resumen corto con: archivos cambiados, salida de los comandos, dónde se resuelve cada RF y decisiones propias.
