# Especificación: Planificación · Copiar el día con sus indicaciones

**Rama**: `feat/064-copiar-indicaciones` · **Creada**: 2026-12-12 · **Estado**: Implementada en local (2026-12-12): pgTAP 064 23/23, Vitest 858/858, tsc y lint OK, navegador 8/8 (1280/360). Sin push ni producción.

**Origen**: pedido de gerencia del 2026-12-12 con captura de Planificación de San José (jue 10/12): «Al copiar la
organización anterior, se cruza sin las indicaciones. Que se pueda pasar con todas las indicaciones anteriores.»
Corrige la copia de la spec 007 (`org_copy_day_v2`), que nunca copió la columna `notes` (Indicaciones, spec 006/050).

## Qué resuelve

El gerente arma el día con «Copiar del día anterior» (o «Copiar al día siguiente») y hoy cada tarea llega sin sus
Indicaciones, así que tiene que volver a escribirlas una por una. Con este cambio la copia lleva las Indicaciones, y
las tareas que ya estaban en el día destino sin Indicaciones se completan con las del día de origen.

## Cómo encaja en el sistema

- Se cambia solo `public.org_copy_day_v2(p_branch smallint, p_from date, p_to date)` (versión vigente en
  `20261211000100_goal_not_applicable.sql`). Ambos botones de `OrganizationPage.tsx` la usan.
- `org_assignments.notes` (text, ≤ 300) son las Indicaciones. `result_notes` son los comentarios del resultado
  (spec 050) y **no** se copian.
- El trigger `org_assignments_review_version` ya sube `review_version` cuando cambia `notes`: una tarea completada
  vuelve a pedir «Visto». El trigger `org_assignments_audit` ya deja rastro del UPDATE.
- Pantalla: el texto del aviso de la copia pasa a una función pura nueva (`src/features/organization/copyDay.ts`)
  para poder probarlo; `OrganizationPage.tsx` la usa.
- No se toca: la Agenda (`PlanningPage.tsx`, `copy_agenda`), permisos, cierre del día (`org_check_results`), cruces
  (`org_slot_clash`), metas, freelancers ni volanteras.

## Decisiones

- **D1 · Se copian las Indicaciones tal cual.** Es lo pedido. Costo aceptado: una indicación con fecha («hoy 10/12»)
  llega igual y el gerente la edita.
- **D2 · Tarea que ya estaba en el destino: completar solo si está vacía** (decisión del usuario, 2026-12-12). Se
  completa si su `notes` es nulo o solo espacios y la del origen tiene texto. Si ya tiene Indicaciones, no se tocan:
  nunca se borra lo que alguien escribió. «La misma tarea» = misma persona, turno, inicio, fin, canal y subcanal
  (la misma clave con la que hoy la copia la salta).
- **D3 · Las tareas que no se copian por cruce de horario (`overlap`) no se completan.** No son la misma tarea.
- **D4 · Si en el origen hay dos tareas iguales** (la tabla no lo impide), manda la primera por `created_at` que tenga
  Indicaciones con texto, tanto al copiar como al completar. Si ninguna tiene, la copia va sin Indicaciones.
- **D5 · La respuesta suma `notes_filled`** (cuántas tareas del destino se completaron) y el aviso lo dice. Así el
  gerente ve que pasó algo aunque no se haya copiado ninguna tarea nueva.
- **D6 · No se copian** «Visto», comentarios (`result_notes`), resultado ni quién lo registró: son de cada día.
- **D7 · Completar deja `updated_by`/`updated_at`** de quien copia, como cualquier edición.

## Historias

### H1 · Copiar con Indicaciones (P1)

1. **Dado** un día con tareas con Indicaciones, **cuando** el gerente copia al día siguiente vacío, **entonces** cada
   tarea copiada tiene las mismas Indicaciones.
2. **Dado** una tarea del origen sin Indicaciones (nulas), **cuando** se copia, **entonces** la copia queda sin
   Indicaciones (nula), como hoy.
3. **Dado** una tarea con comentario de resultado (`result_notes`), **cuando** se copia, **entonces** la copia no
   lleva ese comentario.
4. **Dado** un auxiliar (sin «Planificar»), **cuando** intenta copiar, **entonces** se rechaza con `forbidden`, como hoy.

### H2 · Completar las que ya estaban (P1)

1. **Dado** que el destino ya tiene la misma tarea sin Indicaciones, **cuando** se copia, **entonces** no se duplica
   (`skipped`), toma las Indicaciones del origen y `notes_filled` la cuenta.
2. **Dado** que el destino ya tiene la misma tarea con Indicaciones propias, **cuando** se copia, **entonces** sus
   Indicaciones no cambian y `notes_filled` no la cuenta.
3. **Dado** que la tarea del destino tiene Indicaciones de solo espacios, **cuando** se copia, **entonces** se completa.
4. **Dado** que la del origen tampoco tiene Indicaciones, **cuando** se copia, **entonces** nada cambia en el destino
   (`review_version` igual).
5. **Dado** que se completó una tarea revisada, **entonces** su `review_version` sube (pide «Visto» otra vez) y queda
   `updated_by` = quien copió.
6. **Dado** una tarea del origen que se cruza de horario en el destino, **entonces** no se copia ni completa nada de
   esa persona y horario (`overlap`).

### H3 · El aviso lo dice (P2)

1. Copiadas y completadas: «✓ 3 copiadas del día anterior · 2 ya estaban · 1 con indicaciones completadas».
2. Ya estaban todas, pero se completaron: «Ya estaban todas (4) · 2 con indicaciones completadas», tono de éxito.
3. Ya estaban todas y no se completó nada: igual que hoy, «Ya estaban todas: no se copió nada (4)», tono informativo.
4. El cuadro de confirmación agrega: «Se copian con sus indicaciones.»

## Requisitos

- **RF-6401**: `org_copy_day_v2(p_branch smallint, p_from date, p_to date) returns jsonb` inserta `notes` del origen
  en cada tarea copiada (según D4 si hay iguales). No inserta `result_notes`.
- **RF-6402**: En la misma función, después de copiar cada grupo persona+horario que no se cruza, actualiza las tareas
  del destino con la misma clave (D2) cuyo `nullif(btrim(notes), '')` es nulo, con las Indicaciones del origen según
  D4, solo si estas tienen texto. Pone `updated_by = auth.uid()` y `updated_at = now()`.
- **RF-6403**: La respuesta es `{copied, skipped, overlap, notes_filled}`. `copied`, `skipped` y `overlap` no cambian
  de significado. Cambio de contrato: `ajustes_ventas_3_test.sql` (3) y `one_task_per_slot_test.sql` (3) comparaban
  la respuesta completa y ahora esperan también `"notes_filled": 0`.
- **RF-6404**: Se conservan permisos (`manages_org`), validación del día, `org_check_results`, el candado por sucursal
  y día y todas las reglas de copia de las specs 007, 032, 035, 054, 056 y 062.
- **RF-6405**: `copyDayMessage(r: {copied, skipped, overlap, notes_filled?}, msg: string): {text, tone}` en
  `src/features/organization/copyDay.ts`, pura, con pruebas; `notes_filled` ausente = 0. `OrganizationPage.tsx`
  la usa y `copyDay` de `api.ts` tipa `notes_filled`.
- **RF-6406**: Migración `supabase/migrations/20261213000100_copy_day_notes.sql` con `create or replace` y su
  «Deshacer» en el encabezado (restaurar la versión de `20261211000100_goal_not_applicable.sql`).

## Criterios de éxito

- Cada escenario tiene prueba de base (`supabase/tests/copy_day_notes_064_test.sql`), de lógica
  (`tests/unit/copyDay064.test.ts`) o de QA en el navegador.
- El gerente copia el día y ve todas las Indicaciones sin escribirlas de nuevo.
- Ninguna prueba existente que hoy pasa deja de pasar (en especial `ajustes_ventas_3`, `day_close`,
  `one_task_per_slot`, `call_list_056`, `goal_not_applicable_062`, `freelancers_assignment`).

## Fuera de alcance (después)

- La copia de la Agenda (`copy_agenda`).
- Editar las Indicaciones en lote.

## Por validar con gerencia

- Que completar tareas ya cargadas (D2) le pida «Visto» otra vez a quien revisa es lo esperado.

## Nota para Fer

- Archivos: `supabase/migrations/20261213000100_copy_day_notes.sql` (nueva), `src/features/organization/copyDay.ts`
  (nuevo), `OrganizationPage.tsx` y `api.ts` de `src/features/organization/`. Pruebas: `copy_day_notes_064_test.sql`
  y `tests/unit/copyDay064.test.ts` nuevas; `ajustes_ventas_3_test.sql` y `one_task_per_slot_test.sql` ajustadas
  por la clave nueva `notes_filled`.
- Una sola migración, después de `20261211000100` (062, ya en producción). Si la 063 «rechazado» sale antes, sus
  migraciones son `20261212000100/200` y no chocan. Sin variables de entorno.
- Solo hace `create or replace` de `org_copy_day_v2` (misma firma y permisos). Compatible con la app publicada: la
  app vieja ignora `notes_filled`.
- Verificar: copiar un día con Indicaciones y ver que llegan; la respuesta trae `notes_filled`.
- Volver atrás: ejecutar otra vez la definición de `org_copy_day_v2` de `20261211000100_goal_not_applicable.sql`.
- Riesgo: completar Indicaciones en tareas ya cargadas sube `review_version` (vuelve a pedir «Visto»).
