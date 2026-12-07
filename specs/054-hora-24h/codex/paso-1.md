# Encargo para Codex · Tarea 054: hora en 24 h y hora acorde al turno

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-054`, rama `fix/054-hora-24h`. No cambies de rama ni
  hagas commit: QA revisa y el usuario hace el git.
- Lee `CLAUDE.md`, `.specify/memory/constitution.md` y `specs/054-hora-24h/spec.md` completa (diagnóstico, D1–D5,
  criterios C1–C13).
- No tienes Docker: no corras la base. Las pruebas pgTAP las corre QA. Tú corres `pnpm exec vitest run`,
  `pnpm typecheck`, `pnpm lint` y `pnpm build`.

## Pruebas que ya existen y hoy fallan

- `tests/unit/time24.test.ts`: lógica pura de `src/lib/time24.ts` y mensaje del error `shift_time`.
- `tests/unit/organization.test.ts` › `clashLabel` con turno (C7).
- `supabase/tests/shift_hours_054_test.sql` (20, las corre QA): C8–C11.

Las pruebas son el contrato: no las cambies. Si crees que una está mal, explícalo en tu resumen.

## Qué construir

1. **`src/lib/time24.ts`** (puro, sin React). Exporta lo que piden las pruebas:
   - `SHIFT_HOURS`, `hourOptions(shift?, part = 'start')`, `minuteOptions24(current?)`, `splitTime(value)`,
     `joinTime(hour, minute)`, `fitsShift(shift, start)`, `shiftTimeIssue(shift, start, end)`,
     `timesForShift(shift, start, end)`. El tipo de turno es `'morning' | 'afternoon'` (compatible con `Shift` de
     `src/features/organization/api.ts`). Turno en español para los textos: mañana / tarde.
2. **`src/ui/Time24Field.tsx`**: componente de hora en 24 h con dos `<select>` (hora y minutos), mismo aspecto que los
   campos del formulario (mira `src/ui/TimeField.tsx`, `src/ui/Select.tsx`). Props mínimas: `label`, `value` ('HH:MM' o
   ''), `onChange`, `shift?`, `part?: 'start' | 'end'`, `required?`, `error?`. Opción vacía «--». Si el valor guardado
   tiene un minuto fuera de la lista, se muestra (C5). Accesible: `aria-label` «Hora de …» y «Minutos de …». Al elegir
   solo la hora con minutos vacíos, usa «00» como minuto. **No toques `src/ui/TimeField.tsx`** (12 h, Salidas de
   volanteras).
3. **`AssignmentDialog.tsx`** (`src/features/organization/`):
   - Cambia los dos `<input type="time">` por `Time24Field` con el turno del formulario (C1, C2). Conserva
     `data-field="times"` y `setTimesTouched(true)`.
   - C3: al cambiar el turno, si el catálogo propone horario para el turno nuevo se usa (como hoy); si no, aplica
     `timesForShift` (si el inicio no cabe, inicio y fin quedan vacíos).
   - C4: al abrir para **editar** una tarea cuya hora de inicio no cabe en su turno, empieza con inicio y fin vacíos y
     muestra `shiftTimeIssue(...)` en un aviso `data-testid="shift-time-issue"` (estilo de aviso ámbar o rojo, como los
     otros avisos del diálogo). El aviso se va cuando hay un inicio válido. Mientras inicio o fin estén vacíos no se
     guarda (la validación actual ya lo hace; muestra su mensaje).
   - La «tarea» y sus hermanas se calculan con la fila **guardada** (`assignment`), no con el horario vaciado: no
     rompas el cálculo de `siblings`, `unchanged`, `placement` ni la nota `task-siblings`.
4. **`clashLabel`** en `src/features/organization/logic.ts`: `«Subcanal (tarde, 16:20–19:00)»`, siempre con turno (C7).
   Recorta las horas a HH:MM si vienen con segundos. Revisa que el aviso `clash-warning` siga leyéndose bien.
5. **`src/lib/errors.ts`**: código `shift_time` con el mensaje «La hora no corresponde al turno. Revisa la hora (formato
   24 h).» (C8).
6. **`CatalogPage.tsx`** (C12): los cuatro horarios por defecto con `Time24Field`; «Mañana inicio/fin» con turno
   `morning` y «Tarde inicio/fin» con `afternoon` (`part` según corresponda). Conserva los `aria-label` actuales
   («Mañana inicio», etc.) en el grupo o en el select de hora para no romper pruebas.
7. **`src/features/agenda/ActivityDialog.tsx`** (C13): las dos horas con `Time24Field` **sin turno** (00–23).
8. **Migración `supabase/migrations/20261207000600_shift_hours.sql`**:
   - Función interna `public.org_shift_fits(p_shift public.shift, p_start time) returns boolean`
     (`language sql immutable`, `set search_path = ''`; `revoke execute … from public, anon, authenticated`):
     mañana `05:00 <= inicio < 18:00`, tarde `inicio >= 12:00`; inicio nulo → `true`.
   - **Parche** de `public.org_upsert(jsonb, uuid)` con `pg_temp.patch_function` (copia el helper de
     `supabase/migrations/20261207000500_plan_permission.sql`), para no pisar diferencias que tenga producción. Inserta,
     justo después del bloque que valida `v_end <= v_start` (`raise exception 'invalid_input' using detail = 'time';
     end if;`):
     `if not public.org_shift_fits(v_shift, v_start) then raise exception 'shift_time'; end if;`
     Así se rechaza **antes** del candado, del cruce (`schedule_overlap`) y del duplicado, y **después** de los
     permisos (`forbidden`, C11). Vale al crear y al editar (C9). `org_save` y `org_save_many` pasan por `org_upsert`.
   - **No** cambies `org_copy_day_v2` (C10).
   - Comentario inicial: qué cambia, tarea 054, cómo deshacer (quitar la línea agregada con `patch_function` a la
     inversa y `drop function public.org_shift_fits`). Idempotente: si la línea ya está, no la agregues dos veces.
9. **Pruebas viejas que la regla rompe a propósito**: algunas pgTAP cargan tareas de tarde con hora de mañana para
   probar **otra cosa** (por ejemplo `one_task_per_slot_test.sql` H1.4: «mismo inicio y fin con otro turno se cruza»,
   tarde 09:00–12:00). Cámbiales **solo la hora** a una que cumpla la regla, manteniendo lo que prueban (en H1.4, dos
   tareas de turnos distintos con el mismo horario válido para ambos, p. ej. 13:00–14:00 o 12:00–13:00). Revisa
   `grep -l afternoon supabase/tests/*.sql`. Lista en tu resumen cada prueba que cambiaste y por qué. Igual con
   pruebas unitarias o e2e que esperen el texto viejo de `clashLabel` o usen `input[type=time]`
   (`grep -rn 'type=\"time\"\|type=time' tests/`).

## Al terminar

- `pnpm exec vitest run`, `pnpm typecheck`, `pnpm lint` y `pnpm build` en verde (la línea base de `vitest` antes de
  este encargo: solo fallaban las dos pruebas nuevas de la 054).
- Resumen corto: archivos tocados, decisiones que tomaste y pruebas viejas que cambiaste.
