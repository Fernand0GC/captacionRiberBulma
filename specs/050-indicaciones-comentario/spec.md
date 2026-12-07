# Spec 050 · Indicaciones de la jefa y comentario del resultado, por separado

**Rama**: `feat/050-indicaciones-comentario` · **Creada**: 2026-12-07 · **Estado**: Implementada 2026-12-07 (rama local, sin push ni producción).

**Origen**: hallazgo de la spec 049 (D9). Las «Observaciones» de la asignación (`notes`) las escriben dos personas: la
jefa al planificar (`AssignmentDialog` → `org_save`) y quien registra el resultado (`ResultDialog` →
`org_report_result`). El diálogo de resultado trae el texto de la jefa y, al guardar, lo reemplaza. Viene de la spec 039
(D6, «costo aceptado») y de la 006 (las observaciones se podían cambiar desde «Resultado»).

Producción, 2026-12-07 (solo lectura): 2305 asignaciones con observaciones desde el 19/11; la última la escribió la
persona asignada en 703; en **114 la persona asignada pisó una indicación de la jefa**. `audit_log` guarda el texto
anterior de cada cambio, así que se pueden recuperar.

## Qué resuelve

La jefa deja **indicaciones** al planificar y quien registra el resultado deja su **comentario**: cada uno escribe solo
en lo suyo y nadie borra lo del otro. Las 114 indicaciones pisadas se recuperan y los comentarios ya escritos pasan a su
campo.

## Cómo encaja en el sistema

- `org_assignments.notes` sigue siendo de la planificación; en pantalla se llama **«Indicaciones»**.
- Columnas nuevas `result_notes` y `result_notes_by`: **«Comentario del resultado»** y quién lo escribió.
- `org_report_result` y las dos `org_set_result` **conservan su firma**: su `p_notes` pasa a escribir `result_notes`.
  Así la app publicada, en los minutos entre la migración y el despliegue, tampoco pisa las indicaciones.
- `org_list` suma `result_notes` y `result_notes_by_name`.
- El disparador de la 049 (`review_version`) suma `result_notes`.
- La revisión de la 049 sigue siendo «Observaciones» (conversación jefa ↔ persona).
- No se tocan: `org_save` / `org_save_many` (siguen escribiendo `notes`), `org_copy_day` (no copia ninguno de los dos),
  verificación de compartidas, Metas.

## Decisiones (usuario, 2026-12-07: «lo recomendado»)

- **D1 · Dos campos.** `notes` = indicaciones (solo «Editar» / crear). `result_notes` = comentario (solo «Resultado»).
- **D2 · Nombres.** «Indicaciones», «Comentario del resultado» y, sin cambios, «Observaciones» para la revisión 049.
- **D3 · Misma firma en las funciones de resultado** (compatibilidad con la app publicada); `p_notes` → `result_notes`.
- **D4 · Quién comentó.** `result_notes_by` = quien cambió el texto por última vez; si el texto no cambia, se conserva;
  vacío = null en los dos.
- **D5 · Arreglo de datos.** Para cada asignación con `notes`, el **autor** es el actor del último cambio de `notes` en
  `audit_log` (o `created_by` si nunca cambió). Si el autor es la persona asignada (`profile_id`):
  - `result_notes` = `notes` y `result_notes_by` = `profile_id`;
  - `notes` = la **indicación**: el último valor de `notes` escrito por alguien distinto de la persona asignada (el
    `new` de su último cambio, o el valor con que se creó = `old` del primer cambio), o null si nunca hubo.
  Si el autor no es la persona asignada, no se toca (queda como indicación). Costo aceptado: un comentario que la jefa
  escribió en el pasado desde «Resultado» queda como indicación (la auditoría no dice desde qué pantalla).
- **D6 · El arreglo es seguro.** Respaldo previo de las filas que cambia (tabla `org_notes_backup_050`), idempotente
  (una segunda corrida no cambia nada) y **no hace caducar vistos** (`review_version` no cambia).

## Historias

Cuentas del seed: 3 `enc.verdolago`, 4 `aux.verdolago` (sucursal 5), 9 `jefe.ventas`.

### H1 · La auxiliar comenta sin borrar la indicación (P1)

1. **Dado** una asignación con indicación «Llevar volantes», **cuando** la auxiliar registra 12 con el comentario
   «Llegaron pocos», **entonces** `notes` = «Llevar volantes», `result_notes` = «Llegaron pocos» y
   `result_notes_by` = la auxiliar.
2. **Dado** el diálogo «Registrar resultado», **entonces** muestra «Indicaciones: Llevar volantes» de solo lectura y el
   cuadro «Comentario» vacío (o con su comentario anterior).
3. Error: comentario de más de 300 → `invalid_input` / `notes` (mismo detalle que hoy).

### H2 · La jefa corrige sin borrar el comentario (P1)

1. **Dado** el comentario de la auxiliar, **cuando** la encargada corrige el resultado sin tocar el comentario,
   **entonces** el comentario y su autor no cambian.
2. **Dado** que la encargada cambia el comentario, **entonces** `result_notes_by` = la encargada.
3. **Dado** que la encargada edita la asignación con «Editar» (indicaciones), **entonces** `result_notes` no cambia.
4. Las dos `org_set_result` (app vieja) escriben el comentario, no las indicaciones.

### H3 · Se ve quién dijo qué (P1)

1. Tabla compacta: la columna **«Indicaciones»** muestra las indicaciones de la carga (como hoy). El comentario va en
   la columna Resultado, bajo el resultado: «“Llegaron pocos” — Auxiliar Verdolago» (el nombre solo si no es la persona
   de la fila: «“Llegaron pocos”» a secas si lo escribió ella).
2. Tarjetas (celular): «Indicaciones: …» y el comentario con la misma regla.
3. Excel: columnas «Indicaciones» y «Comentario del resultado».
4. `AssignmentDialog`: el campo se llama «Indicaciones».

### H4 · Arreglo de los datos existentes (P1)

1. Indicación pisada: jefa «Llevar volantes» → auxiliar «Llegaron pocos» ⇒ `notes` = «Llevar volantes»,
   `result_notes` = «Llegaron pocos», `result_notes_by` = auxiliar.
2. Comentario sin indicación: auxiliar «Todo bien» sobre una asignación sin notas ⇒ `notes` null, `result_notes` =
   «Todo bien».
3. Cadena: jefa «A» → auxiliar «B» → auxiliar «C» ⇒ `notes` = «A», `result_notes` = «C».
4. La jefa borró su indicación y después comentó la auxiliar: jefa «A» → jefa null → auxiliar «B» ⇒ `notes` null,
   `result_notes` = «B».
5. Indicación de la jefa sin cambios de la auxiliar ⇒ no cambia; la jefa escribió último ⇒ no cambia.
6. Respaldo: cada fila cambiada queda en `org_notes_backup_050` con sus valores anteriores.
7. Segunda corrida: devuelve 0 cambios; `review_version` no cambia en ninguna fila.

## Requisitos

### Base — migración `supabase/migrations/20261207000200_result_notes.sql`

- **RF-01** `org_assignments`: `result_notes text null check (length(result_notes) <= 300)`,
  `result_notes_by uuid null references public.profiles(id)`.
- **RF-02** `org_report_result(p_id uuid, p_result integer, p_share_result integer, p_done boolean, p_notes text)
  returns void`: mismas reglas de la 039 (permisos, `result_locked`, rangos, `result_by`/`result_at`), pero `p_notes`
  (recortado, vacío = null, > 300 → `invalid_input` / `notes`) va a `result_notes`; `result_notes_by` = `auth.uid()` si
  el texto cambió, null si queda null, el anterior si no cambió. **No toca `notes`.**
- **RF-03** `org_set_result(uuid, integer, text)` y `org_set_result(uuid, integer, text, integer)`: igual que RF-02 para
  el comentario; el resto de sus reglas sin cambios.
- **RF-04** `org_list`: suma por fila `result_notes` y `result_notes_by_name`; lo demás igual que en
  `20261128000100_own_result.sql`.
- **RF-05** `org_review_version()` (049) suma `result_notes` a las columnas que hacen subir la versión.
- **RF-06** `public._org_split_result_notes() returns jsonb` (interna: sin `execute` para `public`, `anon` ni
  `authenticated`): aplica D5 y D6, guarda el respaldo en `public.org_notes_backup_050 (assignment_id uuid,
  notes text, result_notes text, result_notes_by uuid, backed_at timestamptz default now())` (RLS activa, sin
  permisos) y devuelve `{ "moved": n, "restored": m }` (`moved` = filas cambiadas; `restored` = de esas, las que
  recuperan una indicación no nula). No cambia `review_version`. La migración la llama una vez.
- **RF-07** Idempotente: la migración se puede reaplicar.

### App

- **RF-08** `Assignment` suma `result_notes: string | null`, `result_notes_by: string | null` y `result_notes_by_name: string | null`.
  `setAssignmentResult` manda el comentario como `p_notes`.
- **RF-09** Lógica pura en `src/features/organization/logic.ts`:
  `resultComment(a: { profile_id: string; result_notes: string | null; result_notes_by: string | null;
  result_notes_by_name: string | null }): string | null` → null sin comentario; `“texto”` si lo escribió la persona de
  la fila o no hay autor; `“texto” — Nombre` si lo escribió otra persona. Por eso `org_list` también devuelve
  `result_notes_by` (uuid).
- **RF-10** `ResultDialog`: «Indicaciones: …» de solo lectura (solo si hay); campo «Comentario» (antes
  «Observaciones») con `result_notes`.
- **RF-11** `AssignmentDialog`: el campo se llama «Indicaciones».
- **RF-12** Tabla compacta: encabezado «Indicaciones» (antes «Observaciones»); comentario bajo `ResultCell` (con
  `data-testid="result-comment"`). Tarjetas: «Indicaciones: …» y el comentario. Excel: «Indicaciones» y «Comentario del
  resultado» (`exportOrganization.ts`).

## Pruebas

- Nueva `supabase/tests/result_notes_test.sql` (H1, H2, H4, RF-04, RF-05).
- Nueva `tests/unit/resultComment.test.ts` (RF-09).
- **Contratos que cambian** (ajustados en el commit de pruebas):
  - `own_result_test.sql`: «H1.1: observaciones recortadas» ahora lee `result_notes`.
  - `ajustes_ventas_2_test.sql`: ««Resultado» la sigue pudiendo cambiar» pasa a ««Resultado» escribe el comentario, no
    las indicaciones».
  - `organization.test.ts` y `strategySummary.test.ts`: el dato de ejemplo suma los campos nuevos de `Assignment`.
  - `acomodo_tienda_channel_test.sql` #10 (arrastrado de la 049): «todo lo demás queda igual» ya no compara
    `review_version`, porque mover de canal la sube (049, D5). La QA de la 049 no lo vio porque el archivo ya fallaba
    por la #5 (datos locales).

## Criterios de éxito

- La indicación de la jefa sobrevive a cualquier registro de resultado.
- Las 114 indicaciones pisadas de producción se recuperan (poscheck).
- Ninguna prueba existente deja de pasar, salvo los contratos ajustados arriba.

## Fuera de alcance

- Que guardar solo un comentario cuente como «registrado» (`result_by`).
- Comentarios de la jefa escritos desde «Resultado» antes de esta spec (quedan como indicaciones, D5).

## Por validar con ventas

- Los nombres «Indicaciones» y «Comentario del resultado».

## Evidencia (2026-12-07)

| Comprobación | Resultado |
|---|---|
| pgTAP `result_notes_test.sql` | 40/40 |
| pgTAP ajustadas | `own_result` 30/30, `ajustes_ventas_2` 56/56, `org_reviews` 66/66, `acomodo_tienda_channel` solo la #5 previa |
| pgTAP del proyecto | Sin rojos nuevos (los previos por hora y datos locales; `goals` y `sales_goals` fallaban por filas QA049 que dejé y ya borré) |
| Vitest | 701/701 |
| tsc / eslint / build | 0 / 0 / 0 |
| Migración local | Dos veces: `{"moved": 1, "restored": 1}` y luego `{"moved": 0, "restored": 0}` |
| Navegador (aux y enc; escritorio y 360 px; Excel) | 21/21 |

Decisión de Codex: el arreglo desactiva solo el disparador `org_assignments_review_version` dentro de la transacción
(la auditoría sigue activa y deja rastro de cada fila movida, con actor nulo).

## Nota para Fer

- Archivos: `src/features/organization/{ResultDialog,AssignmentDialog,OrganizationPage,ReviewPanel}.tsx`, `api.ts`, `logic.ts`, `review.ts`,
  `exportOrganization.ts`.
- Migración `20261207000200_result_notes.sql` (después de la 049): columnas `result_notes` y `result_notes_by`;
  reemplaza `org_report_result`, las dos `org_set_result`, `org_list` y `org_review_version`; crea
  `org_notes_backup_050` y `_org_split_result_notes()` y la ejecuta una vez. **Migración primero, push después** (la
  app vieja con la base nueva ya no pisa las indicaciones).
- Verificar: `select count(*) from org_notes_backup_050` = filas movidas; en la Planificación, la columna se llama
  «Indicaciones» y el comentario aparece bajo el resultado.
- Volver atrás de los datos: `update org_assignments a set notes = b.notes, result_notes = null, result_notes_by = null
  from org_notes_backup_050 b where b.assignment_id = a.id;` y restaurar las funciones de la 039/049.
- Va en el mismo despliegue el ajuste de la 049 (botones 👁 y 💬 separados; solo pantalla, ver la spec 049).
