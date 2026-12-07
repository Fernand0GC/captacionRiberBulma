# Spec 051 · Una tarea por horario en la Planificación

**Rama**: `feat/051-una-tarea-por-horario` · **Creada**: 2026-12-07 · **Estado**: Implementada 2026-12-07 (rama local, sin push ni producción). Evidencia: pgTAP
`one_task_per_slot_test` 36/36 y suite completa sin fallas nuevas respecto de la línea base local; Vitest 710/710;
`tsc` y ESLint en 0; QA en el navegador 31/31.

**Origen**: observación de ventas recibida por el usuario el 2026-12-07: «que un personal solo pueda tener 1 tarea en
un horario». Retoma lo que la spec 039 (D7) dejó «para decidir con ventas». Cambia la FR-015 de la spec 003 (el cruce
era solo un aviso) y la agrupación de la tabla compacta de la spec 007 (research R8, por `batch_id`).

Diagnóstico de producción (2026-12-07, solo lectura): 4.730 asignaciones; 2.776 (59 %) se cruzan con otra de la misma
persona; 321 de 468 persona-días tienen cruce; hasta 10 a la vez. 2.143 pares vienen de una misma carga con varios
subcanales, 1.620 de cargas separadas, 6 son duplicados viejos. `batch_id` no sirve como «tarea»: 2.502 filas no lo
tienen, 20 cargas mezclan canales y 46 tienen horarios distintos.

## Qué resuelve

Hoy la encargada puede poner a una persona en dos o más tareas que se pisan de horario; el sistema solo avisa. Con esta
spec una persona tiene **una tarea por horario**: lo que comparte el mismo horario es una sola tarea con varios
subcanales adentro (cada uno con su meta y su resultado), y la base rechaza un horario que se cruza con otra tarea.

## Cómo encaja en el sistema

- **Sin tabla ni columna nueva.** Una tarea es el conjunto de filas de `org_assignments` con la misma sucursal, día,
  persona, turno, inicio y fin (la **clave de tarea**). Cada fila sigue siendo un subcanal con su meta, resultado,
  revisión (049), lugar, volanteras y freelancers. Por eso Metas (034/037), Resumen por estrategia (047), Calendario
  (046), «Mi plan» y `org_report_result` (039), Rendimiento por canal y la Excel no cambian.
- **Se cambia**: `org_upsert` (núcleo de `org_save` y `org_save_many`), `org_copy_day_v2`, la tabla y el diálogo de
  `/planificacion` (`OrganizationPage.tsx`, `AssignmentDialog.tsx`, `logic.ts`) y `errors.ts`.
- **No se toca**: `org_list` (ya trae todo lo necesario), `org_delete` (sigue quitando un subcanal), `org_set_result`,
  `org_report_result`, las funciones de revisión de la 049, `batch_id` (se sigue guardando, ya no agrupa la tabla).
- Las asignaciones que ya existen **no se modifican**: las de igual horario quedan agrupadas solas por la clave.

## Decisiones (usuario, 2026-12-07)

- **D1 · Una tarea puede mezclar subcanales de cualquier canal y estrategia.** Lo que importa es el horario: misma
  persona, día, turno, inicio y fin = misma tarea.
- **D2 · Dos tareas de una persona no pueden cruzarse.** Cruce = `inicio < fin del otro y fin > inicio del otro`. Que
  una termine justo cuando empieza la otra **no** es cruce. Mismo inicio y fin con distinto turno también es cruce.
- **D3 · Lo existente no se toca.** Las de igual horario se agrupan solas (D1). Los cruces viejos quedan como están y se
  marcan en la tabla; la regla corre solo cuando aparece un horario nuevo para la persona (crear, cambiar horario,
  turno o persona, copiar).
- **D4 · Sumarse a una tarea que ya existe siempre se puede.** Si el horario que se guarda ya es el de una tarea de esa
  persona ese día, la fila se suma a esa tarea aunque esa tarea tenga un cruce viejo: no crea un cruce nuevo.
- **D5 · Horario, turno y persona son de la tarea.** Cambiarlos en un subcanal los cambia en **todos** los subcanales
  de su tarea. Meta, resultado, lugar, observaciones, volanteras y freelancers siguen siendo de cada subcanal. Si el
  horario nuevo es el de otra tarea de la persona, las dos quedan como una sola (D4).
- **D6 · Solo Planificación agrupa.** «Mi plan», Calendario y Resumen siguen por subcanal; agruparlos va en otra spec.
- **D7 · Copiar un día copia tareas completas.** Una tarea del origen que se cruzaría con una tarea del destino no se
  copia (ninguno de sus subcanales) y se cuenta aparte.

## Vocabulario

- **Tarea**: las asignaciones de una persona con la misma clave (sucursal, día, persona, turno, inicio, fin).
- **Subcanal de la tarea**: cada fila de esa tarea (puede ser un canal sin subcanal).
- **Cruce**: dos tareas de la misma persona y día cuyos horarios se pisan (D2).

## Historias

Cuentas del seed: 3 `enc.verdolago` (encargada, sucursal 5), 4 `aux.verdolago` (auxiliar, 5), 5 `sup.verdolago`,
9 `jefe.ventas`, 2 gerente.

### H1 · La base no deja cruzar tareas (P1)

1. **Dado** que el auxiliar tiene una tarea 09:00–12:00 (mañana), **cuando** la encargada guarda otra 10:00–11:00,
   **entonces** la base rechaza con `schedule_overlap` y no guarda nada.
2. **Dado** esa tarea, **cuando** guarda 12:00–13:00, **entonces** se guarda (contiguas no se cruzan).
3. **Dado** esa tarea, **cuando** guarda 09:00–12:00 mañana con otro canal (o con varios subcanales de una vez),
   **entonces** se guarda y queda en la misma tarea (D1).
4. **Dado** esa tarea, **cuando** guarda 09:00–12:00 pero con turno «tarde», **entonces** `schedule_overlap` (D2).
5. Otra persona en 10:00–11:00 se guarda sin problema.
6. Carga múltiple (`org_save_many`) en un horario que se cruza: `schedule_overlap` y **no se guarda ninguno** de sus
   subcanales.
7. Sigue valiendo `duplicate_assignment` (spec 011): el mismo subcanal dos veces en la misma tarea.

### H2 · Cambiar el horario mueve la tarea entera (P1)

1. **Dado** una tarea 09:00–12:00 con 3 subcanales, **cuando** la encargada edita uno y le pone 14:00–16:00 tarde,
   **entonces** los 3 quedan en 14:00–16:00 tarde, cada uno con su meta y resultado intactos.
2. **Dado** lo mismo, **cuando** cambia la persona, **entonces** los 3 pasan a la nueva persona (activa y de la
   sucursal, como hoy).
3. **Dado** que el horario nuevo se cruza con otra tarea de la persona, **entonces** `schedule_overlap` y no cambia
   ninguno.
4. **Dado** que el horario nuevo es exactamente el de otra tarea de la persona, **entonces** se unen en una (D5); si en
   las dos estaba el mismo subcanal, `duplicate_assignment` y no cambia nada.
5. Editar solo meta, lugar u observaciones de un subcanal **no** mueve a los demás ni revisa cruces (una tarea con cruce
   viejo se puede seguir editando así).
6. Permisos y cierre del día: los de hoy (`org_can_replan`, `results_pending`, `day_closed`) valen para todos los
   subcanales que se mueven.

### H3 · Cruces viejos (P1)

1. **Dado** un cruce viejo (09:00–12:30 y 10:00–12:30 cargados antes de esta spec), **cuando** se abre la Planificación,
   **entonces** las dos tareas se ven con la marca roja «Se cruza» en su horario.
2. **Dado** ese cruce, **cuando** la encargada suma un subcanal en 09:00–12:30, **entonces** se guarda (D4).
3. **Dado** ese cruce, **cuando** cambia la tarea de 10:00–12:30 a 12:30–14:00, **entonces** se guarda y la marca
   desaparece de las dos.
4. Junto a los filtros de la tabla, «Solo cruces (N)» muestra solo las tareas con cruce; aparece solo si N > 0.

### H4 · Diálogo de asignación (P1)

1. **Dado** que la persona ya tiene una tarea en ese mismo horario y turno, el diálogo muestra en azul «Se suma a su
   tarea de 09:00–12:00: Mensajería WhatsApp, Compartidas WhatsApp.» y deja guardar.
2. **Dado** que el horario se cruza con otra tarea, el diálogo muestra en rojo «Esta persona ya tiene una tarea que se
   cruza: Mensajería WhatsApp (09:00–12:00). Usa el mismo horario para sumarla a esa tarea o elige otro horario.» y el
   botón «Guardar» queda deshabilitado. Reemplaza el aviso ámbar «Se puede guardar igual».
3. **Dado** que se edita un subcanal de una tarea con más subcanales, el diálogo muestra «Esta tarea tiene 3
   subcanales: el horario, el turno y la persona cambian para todos.» En el cálculo del cruce no cuentan los subcanales
   de la propia tarea.
4. Si igual llega `schedule_overlap` de la base (dos personas cargando a la vez), el diálogo muestra el mensaje y no se
   cierra.
5. Sigue el rojo de duplicado de hoy («Ya existe una asignación igual…»).

### H5 · La tabla agrupa por tarea (P1)

1. Cada tarea es un bloque en la tabla compacta: el horario (con la marca de turno y, si corresponde, «Se cruza») ocupa
   todas las filas de la tarea; cada subcanal es una fila con **su** canal, subcanal, lugar, volanteras, freelancers,
   metas, resultado, revisión y acciones (porque ahora una tarea mezcla canales).
2. Las tareas de una persona se ordenan por inicio. Dos cargas distintas con el mismo horario quedan en un solo bloque.
3. En el bloque, «+ Subcanal» (solo para quien puede replanificar ese día) abre el diálogo de nueva asignación con la
   persona, el día, el turno y el horario de la tarea ya puestos.
4. Desaparecen las etiquetas de color por carga (`BatchTag`): la agrupación por tarea las reemplaza.
5. Celular (vista de tarjetas): una tarjeta por tarea con sus subcanales adentro; 360 px sin desbordar.
6. Los filtros por columna, totales, Resumen por estrategia, revisión (049) y Excel siguen funcionando por subcanal.

### H6 · Copiar un día (P2)

1. **Dado** un día origen con la tarea 09:00–12:00 (2 subcanales) del auxiliar, y el destino con su tarea
   10:00–11:00, **cuando** se copia, **entonces** no se copia ninguno de los 2 y el aviso dice «… · 2 no se copiaron
   porque se cruzan de horario».
2. Si el destino ya tiene la misma tarea (mismo horario), los subcanales que faltan se suman y los iguales se saltan
   (como hoy).
3. Si el origen tiene un cruce viejo entre dos tareas de la misma persona y el destino está vacío, se copia la que
   empieza primero (empate: la cargada primero) y la otra cuenta como «se cruzan».

## Requisitos

### Base — migración `supabase/migrations/20261207000300_one_task_per_slot.sql`

- **RF-01 · Regla de cruce** (función interna, `security definer`, `search_path = ''`, sin `execute` para
  `anon`/`authenticated`):
  `public.org_slot_clash(p_branch smallint, p_day date, p_profile uuid, p_shift public.shift, p_start time,
  p_end time, p_exclude uuid[]) returns boolean` → `true` si la clave (`p_branch, p_day, p_profile, p_shift, p_start,
  p_end`) **no** existe todavía entre las filas de la persona ese día (sin contar `p_exclude`) **y** alguna de esas
  filas se cruza (D2: mismo inicio y fin con otro turno cuenta como cruce). Filas sin horario no cuentan.
- **RF-02 · `org_upsert(p jsonb, p_batch uuid) returns uuid`** (misma firma; se reemplaza el cuerpo vigente, que
  incluye freelancers 035, cierre 032, compartidas 030 y duplicados 011):
  - Crear: después de las validaciones actuales y **dentro del mismo candado** (`org_copy_day` por sucursal y día), si
    `org_slot_clash(..., '{}')` → `raise exception 'schedule_overlap'`.
  - Editar sin cambiar turno, inicio, fin ni persona: como hoy, sin revisar cruces.
  - Editar cambiando alguno: las **hermanas** son las filas con la clave vieja (sucursal, día, persona, turno, inicio y
    fin de la fila antes del cambio), incluida ella. Se revisa `org_slot_clash` con la clave nueva excluyendo las
    hermanas; luego `duplicate_assignment` si alguna hermana quedaría igual a otra fila que no es hermana (misma clave
    nueva, canal y subcanal); luego se actualizan turno, inicio, fin y persona de **todas** las hermanas (más el resto
    de campos solo en la fila editada). Si la persona cambia, `org_check` valida la nueva como hoy. Todo o nada.
  - Las hermanas que se mueven cuentan para `org_can_replan` y el cierre del día igual que la fila editada (están en el
    mismo día y sucursal).
- **RF-03 · `org_save_many(p jsonb) returns uuid[]`**: sin cambios de firma. Como cada ítem pasa por `org_upsert`
  dentro de la misma transacción, un cruce en cualquiera revierte todos (comprobarlo en la prueba).
- **RF-04 · `org_copy_day_v2(p_branch smallint, p_from date, p_to date) returns jsonb`**: copia por tarea (D7), en
  orden de inicio y luego `created_at`. Una tarea del origen cuya clave no existe en el destino y se cruza con una fila
  del destino (incluidas las copiadas antes en la misma corrida) no se copia. Devuelve
  `{ copied, skipped, overlap }`: `skipped` = iguales ya existentes (como hoy), `overlap` = filas no copiadas por cruce.
  `copied + skipped + overlap` = candidatas.
- **RF-05** Mensaje de error `schedule_overlap` (sin `detail`). Comentario de la migración con esta spec y cómo
  deshacer (volver a los cuerpos vigentes de `org_upsert` y `org_copy_day_v2`). Idempotente.

### App

- **RF-06 · Lógica pura** en `src/features/organization/logic.ts`, con pruebas en `tests/unit/orgTasks.test.ts`:
  - `type TaskSlot = Pick<Assignment, 'id' | 'branch_id' | 'profile_id' | 'work_date' | 'shift' | 'start_time' |
    'end_time'>`.
  - `taskKey(r: Omit<TaskSlot, 'id'>): string` → `branch|day|person|shift|start|end` (horas en `HH:MM`).
  - `placement<T extends TaskSlot>(candidate: Omit<TaskSlot, 'id'>, others: T[], exclude?: string[]):
    { kind: 'free' } | { kind: 'join'; task: T[] } | { kind: 'clash'; with: T[] }` → misma regla que RF-01: `join`
    si la clave ya existe en `others` (sin `exclude`); si no, `clash` con las filas que se cruzan; si no, `free`.
    Sin inicio o fin → `free`.
  - `crossingKeys<T extends TaskSlot>(rows: T[]): Set<string>` → claves de tarea que se cruzan con otra tarea de la
    misma persona y día.
  - `groupRows` (spec 007) agrupa las líneas por `taskKey` en vez de `batch_id`, ordenadas por inicio y luego fin (sin
    horario al final, cada una sola). Se cambia la prueba vieja «una carga con igual horario va en una fila; si se editó la hora
    de una, aparte» de `tests/unit/organization.test.ts`: ahora lo que agrupa es el horario, no la carga.
- **RF-07 · Errores** (`src/lib/errors.ts`): `schedule_overlap` → «Esta persona ya tiene una tarea que se cruza en ese
  horario. Usa el mismo horario para sumarla o elige otro.»
- **RF-08 · Diálogo** (`AssignmentDialog.tsx`): H4. Usa `placement` en lugar de `overlaps`; al editar, `exclude` = ids
  de las hermanas. `data-testid`: `task-join` (azul), `clash-warning` (rojo, se mantiene el id), `task-siblings`.
- **RF-09 · Tabla** (`OrganizationPage.tsx`): H3 y H5. `data-testid`: `task` en el bloque (con `data-count`),
  `task-crossing` en la marca «Se cruza», `task-add` en «+ Subcanal», `crossings-filter` en «Solo cruces (N)». El
  filtro «Solo cruces» va en la URL (`cruces=1`) como los demás filtros.
- **RF-10 · Copia** (`api.ts` y aviso): tipo `{ copied: number; skipped: number; overlap: number }`; el aviso suma
  «· N no se copiaron porque se cruzan de horario» cuando `overlap > 0` («1 no se copió…» en singular).

## Criterios de éxito

- Cada escenario tiene una prueba de base (`supabase/tests/one_task_per_slot_test.sql`), de lógica
  (`tests/unit/orgTasks.test.ts`) o un `ok()` de QA en el navegador.
- Desde que se publique, ninguna persona queda con dos tareas nuevas que se crucen.
- Ninguna prueba existente deja de pasar, salvo las que esta spec cambia a propósito (anotadas aquí).

## Pruebas existentes que cambian a propósito

- `tests/unit/organization.test.ts` › «groupRows: una carga con igual horario va en una fila…» (RF-06): pasa a
  «el mismo horario va en una fila aunque venga de otra carga»; esperaba `[2, 1, 1]`, ahora `[1, 3]`.
- `supabase/tests/ajustes_ventas_3_test.sql` (3 expectativas de `org_copy_day_v2`): el JSON suma `"overlap": 0`
  (RF-04). Ninguna otra prueba de base armaba cruces: la suite completa queda igual que antes del cambio.

## Fuera de alcance (después)

- Agrupar por tarea en «Mi plan», Calendario, Resumen y Excel (D6).
- Corregir automáticamente los cruces viejos.
- Quitar una tarea entera de un clic (hoy se quita subcanal por subcanal).

## Por validar con ventas

- Si una tarea con varios canales (D1) se entiende bien en la tabla, o prefieren limitarla a un canal.
- Lista de cruces de hoy en adelante (2026-12-07: 169 pares en 15 persona-días) para que los corrijan a mano.

## Implementación (Codex, paso 1)

- `org_save_many` no cambia: el `schedule_overlap` de `org_upsert` revierte la carga entera.
- `overlaps` y `sameSlot` se conservan en `logic.ts` (los usan pruebas y el diálogo).
- Al mover una tarea se releen las hermanas bajo el candado. La copia desempata por persona, turno y fin después de
  inicio y creación, y mantiene un `batch_id` nuevo por carga de origen.
- «Solo cruces (N)» cuenta las tareas con cruce sobre todo lo cargado, antes de los filtros por columna.
- «Mi plan» sigue con una fila o tarjeta por asignación (D6).

## Nota para Fer

- **Migración**: `supabase/migrations/20261207000300_one_task_per_slot.sql` (sola; va después de
  `20261207000100_org_reviews.sql` de la 049, que tiene que estar antes en producción). Crea `org_slot_clash`
  (interna) y reemplaza `org_upsert` y `org_copy_day_v2`. **No modifica filas.** En producción el historial tiene huecos:
  aplicarla sola (no `db push`) y registrarla en `supabase_migrations.schema_migrations`.
- **Precheck**: los cuerpos vigentes de `org_upsert` y `org_copy_day_v2` en producción deben coincidir con
  `codex/vigentes.sql` (sacados de la base local). Si producción tiene un parche distinto, avisar antes de aplicar.
- **App**: `src/features/organization/{logic.ts, api.ts, AssignmentDialog.tsx, OrganizationPage.tsx}` y
  `src/lib/errors.ts`. Sin variables de entorno nuevas.
- **Verificar**: en `/planificacion`, guardar para una persona un horario que se cruza con otra de sus tareas → aviso
  rojo y «Guardar» deshabilitado; mismo horario exacto → aviso azul «Se suma a su tarea…». Copiar un día con cruces →
  «N no se copiaron porque se cruzan de horario».
- **Volver atrás**: restaurar `org_upsert` y `org_copy_day_v2` desde `codex/vigentes.sql`,
  `drop function public.org_slot_clash(smallint, date, uuid, public.shift, time, time, uuid[])` y revertir el commit
  de la app. La app vieja con la base nueva funciona (solo no muestra el aviso nuevo); la app nueva con la base vieja
  deja guardar cruces que la pantalla no detecta.
- **Riesgo**: desde la publicación, las encargadas no pueden cargar tareas que se cruzan. Hoy el 69 % de los
  días-persona tiene cruces (sobre todo varios subcanales con el mismo horario, que ahora quedan como una sola tarea y
  siguen permitidos). Lo que cambia para ellas: dos horarios **distintos** que se pisan ya no se pueden guardar.
