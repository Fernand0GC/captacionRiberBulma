# Encargo para Codex · Spec 051: una tarea por horario

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-051`, rama `feat/051-una-tarea-por-horario`.
- Lee `CLAUDE.md`, `.specify/memory/constitution.md` y `specs/051-una-tarea-por-horario/spec.md` completa (decisiones
  D1–D7, historias H1–H6, requisitos RF-01–RF-10).
- **Punto de partida de la base**: `specs/051-una-tarea-por-horario/codex/vigentes.sql` tiene los cuerpos **vigentes**
  de `org_upsert`, `org_copy_day_v2` y `org_save_many` (incluyen parches de 030, 032, 035 que no están completos en
  ninguna migración sola). Copia esos cuerpos y cámbiales solo lo que pide la spec: no pierdas freelancers, volanteras,
  cierre del día (`org_check_results`), metas, `duplicate_assignment` ni el candado.
- Modelos a seguir: `supabase/migrations/20261121000100_org_no_duplicate_assignments.sql` (estilo y comentario),
  `src/features/organization/logic.ts` (`overlaps`, `sameSlot`, `groupRows`), `AssignmentDialog.tsx` (aviso de cruce
  actual con `data-testid="clash-warning"`), `OrganizationPage.tsx` (tabla compacta `CompactLine`, `BatchTag`,
  filtros en la URL).
- Lo que se reutiliza **sin modificarlo**: `org_list`, `org_delete`, `org_set_result`, `org_report_result`, las funciones
  de revisión de la 049 (`reviewApi.ts`, `ReviewPanel.tsx`), `ResultDialog.tsx`, «Mi plan», Calendario, Resumen por
  estrategia y la Excel (siguen por subcanal, D6).

## Pruebas que ya existen y hoy fallan

- `supabase/tests/one_task_per_slot_test.sql` (36): contrato de la base (RF-01 a RF-04).
- `tests/unit/orgTasks.test.ts`: `taskKey`, `placement`, `crossingKeys` y `groupRows` por tarea (RF-06).
- `tests/unit/organization.test.ts` › «groupRows: el mismo horario va en una fila…» (cambiada a propósito, ver spec).

Deben seguir pasando: todas las de `tests/unit` y las pgTAP del módulo (`org_no_duplicates_test`,
`org_assignments_test`, `ajustes_ventas_2_test`, `ajustes_ventas_3_test`, `subcanal_horario_test`,
`freelancers_assignment_test`, `share_goal_required_test`, `day_close_test`, `own_result_test`, `org_calendar_test`).
Si una prueba vieja arma a propósito dos asignaciones de la misma persona que se cruzan **para probar otra cosa**, no la
cambies: anótala en tu resumen y QA decide.

## Qué construir

1. **Migración `supabase/migrations/20261207000300_one_task_per_slot.sql`** (ya creada con un comentario; complétala):
   - RF-01 `public.org_slot_clash(p_branch smallint, p_day date, p_profile uuid, p_shift public.shift, p_start time,
     p_end time, p_exclude uuid[]) returns boolean`: `language sql stable security definer set search_path = ''`;
     `revoke execute … from public, anon, authenticated`. Regla exacta de la spec (join gana, contiguas no se cruzan,
     mismo inicio y fin con otro turno sí, filas sin horario no cuentan).
   - RF-02 `org_upsert` (`create or replace`, misma firma). Al editar, las **hermanas** se calculan con la fila
     **antes** del cambio. Orden: validaciones de hoy → candado → `org_slot_clash` (con la clave nueva, `p_exclude` =
     ids de las hermanas al editar, `'{}'` al crear) → `duplicate_assignment` (al editar moviendo, para cada hermana
     contra las filas con la clave nueva que no son hermanas; al crear, como hoy) → insert / update. Al mover: un solo
     `update` de turno, inicio, fin, persona (y `updated_by`, `updated_at`) sobre las hermanas, más el update de siempre
     sobre la fila editada. `raise exception 'schedule_overlap'` sin `detail`.
   - RF-03 `org_save_many`: no hace falta cambiarla si `org_upsert` lanza la excepción (la transacción revierte todo);
     verifica que así sea.
   - RF-04 `org_copy_day_v2`: recorre las tareas del origen (clave sin el día) en orden de `min(start_time)` y luego
     `min(created_at)`; por tarea: si la clave ya existe en el destino, inserta los subcanales que no están (los iguales
     cuentan como `skipped`); si no existe y `org_slot_clash` con el destino da `true`, no copia ninguno (cuentan como
     `overlap`); si no, copia todos. Las copiadas en la misma corrida cuentan para las siguientes. Mantén lo de hoy:
     solo personas activas de la sucursal, `org_check_results`, candado, lugar/metas/volanteras/freelancers según el
     catálogo, `batch_id` nuevo por carga. Devuelve `{ "copied", "skipped", "overlap" }`.
   - Comentario inicial: qué cambia, spec 051, cómo deshacer (volver a los cuerpos de `vigentes.sql`). Idempotente.
2. **Errores** `src/lib/errors.ts`: código `schedule_overlap` con el mensaje de RF-07.
3. **Dominio** `src/features/organization/logic.ts`: `TaskSlot`, `taskKey`, `placement`, `crossingKeys` y el cambio de
   `groupRows` (RF-06). `overlaps` y `sameSlot` pueden quedar si se siguen usando; si quedan sin uso, bórralos junto con
   sus pruebas en `organization.test.ts` **solo** si ya no se importan (anótalo).
4. **Datos** `src/features/organization/api.ts`: tipo de `org_copy_day_v2` con `overlap` (RF-10).
5. **Pantallas**. Criterios que QA prueba en el navegador (`/planificacion`, cuenta encargada):
   1. Diálogo nuevo con persona, día, turno y horario iguales a una tarea existente: caja azul
      `data-testid="task-join"` con «Se suma a su tarea de 09:00–12:00: <subcanales o canales de esa tarea>.» y
      «Guardar» habilitado.
   2. Horario que se cruza: caja roja `data-testid="clash-warning"` con «Esta persona ya tiene una tarea que se cruza:
      <subcanal (HH:MM–HH:MM)>, …. Usa el mismo horario para sumarla a esa tarea o elige otro horario.» y «Guardar»
      deshabilitado. Ya no existe el texto «Se puede guardar igual».
   3. Editar un subcanal de una tarea con N > 1: nota `data-testid="task-siblings"` «Esta tarea tiene N subcanales: el
      horario, el turno y la persona cambian para todos.»; el cálculo del cruce excluye a las hermanas.
   4. Si la base responde `schedule_overlap`, el diálogo muestra el mensaje de RF-07 y no se cierra.
   5. Tabla compacta: un bloque por tarea (`data-testid="task"`, `data-count` = subcanales); el horario con la marca de
      turno ocupa todo el bloque; **canal, subcanal, lugar, volanteras, freelancers, metas, resultado, revisión y
      acciones van por fila** (una tarea puede mezclar canales). Tareas de la persona ordenadas por inicio y fin.
   6. Tarea con cruce viejo: marca roja «Se cruza» (`data-testid="task-crossing"`) junto al horario.
   7. «Solo cruces (N)» (`data-testid="crossings-filter"`) junto a los filtros, solo si N > 0 (N = tareas con cruce de
      lo cargado); en la URL como `cruces=1`; con él activo, tabla y tarjetas muestran solo esas tareas y aparece en la
      línea «Filtros: … ✕».
   8. «+ Subcanal» (`data-testid="task-add"`) en cada bloque, solo si `can_replan`: abre el diálogo nuevo con persona,
      día, turno y horario de la tarea puestos.
   9. Sin `BatchTag` ni colores por carga.
   10. Copiar día: el aviso suma «· N no se copiaron porque se cruzan de horario» (singular «1 no se copió…»).
   11. Vista de tarjetas (celular): una tarjeta por tarea con sus subcanales adentro; a 360 px no desborda.
   12. Revisión (049), «Visto a todo», Resultado y filtros por columna siguen funcionando por subcanal.

## Límites

- No modifiques pruebas existentes (salvo lo del punto 3 si quedan funciones sin uso) ni migraciones anteriores.
- No toques `org_list`, «Mi plan», Calendario, Resumen, Excel ni las funciones de la 049.
- Sin dependencias nuevas. Sin `config.toml` ni `.env*`. Sin commit ni push.
- TypeScript estricto, sin `any`. Mismo formato que los archivos vecinos (Prettier del proyecto); sin líneas de JSX
  kilométricas. Textos de la UI en español; código y base en inglés.

## Cómo comprobar

No tienes Docker: QA corre la base y el navegador.

```sh
corepack pnpm exec vitest run
corepack pnpm exec tsc -b
corepack pnpm exec eslint .
```

Antes de entregar, relee la migración completa buscando líneas cortadas, paréntesis sin cerrar y variables sin
declarar (plpgsql solo falla al ejecutarse).

## Qué entregar

Un resumen corto con: archivos cambiados; salida de los tres comandos; dónde se resuelve cada criterio (1–12 y RF);
decisiones propias; pruebas viejas que podrían chocar con la regla nueva.
