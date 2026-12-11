# Especificación: Planificación · Meta «No corresponde»

**Rama**: `feat/062-meta-no-corresponde` · **Creada**: 2026-12-11 · **Estado**: Implementada el 2026-12-11 (commit local, sin push). pgTAP 062 43/43 · Vitest 845/845 · tsc · lint · build · QA navegador 21/21.

> **Estado más reciente (2026-12-11): R1 (`09c4f1f`), R2 (`b1c6d30`) y null = ausente corregidos en local, sin push.** pgTAP `goal_na_null_062` 12/12, R2 reproducido y corregido, Vitest 852/852. Pendientes de pase: sesiones antiguas, D6 con ventas, guía de pase y reversión. [R2](qa/correccion-r2-2026-12-11.md).
>
> **Antes: R1 corregido en local, sin commit/push.** 852/852 Vitest, lint/build y QA independiente aprobados; componente verificado a 360/1280 px. Las compartidas N/C conservan su total, pero no inflan la tarjeta de cumplimiento en Metas ni Panel. [Informe final R1](qa/correccion-r1-2026-12-11.md). Siguen pendientes R2 y los demás puntos de pase; las notas siguientes conservan el historial de la revisión.

> **Revisión posterior 2026-12-11: NO LISTA para producción.** Se reprodujo un error de cumplimiento de compartidas N/C en la tarjeta de Metas. [Informe, pruebas nuevas y pendientes](qa/revision-produccion-2026-12-11.md). Los 21/21 de navegador anteriores no cubren este caso; no se repitieron en la revisión.

> **Regresión R1 incorporada, fase roja:** `goalProgress062.test.ts` detecta el error en la tarjeta real. Suite actual: 847 pasan y 1 falla (el caso nuevo); `goal_progress_062_test.sql` pasa 4/4 y protege el total realizado. Producto sin corregir. [Evidencia](qa/regresion-r1-2026-12-11.md).

**Origen**: pedido de gerencia (11/12) al ver el formulario «Nueva asignación» (Calle › Negociación › Negociaciones
convenio pide «Meta de captación (contactos)» obligatoria). Algunos subcanales que el catálogo marca con meta, en
la práctica no la tienen ese día; hoy la jefa tiene que inventar un número. Usa las specs 004 (metas por subcanal),
030 (compartidas obligatoria), 032 (cierre del día), 037 (Por canal en Metas), 039/040 (resultado y «¿Se hizo?»)
y 056 (listas de llamadas).

## Qué resuelve

Quien planifica puede marcar, en cada asignación, que una meta **no corresponde** en vez de escribir un número
inventado. El sistema guarda esa decisión aparte (no es lo mismo que «se olvidó») y la muestra en Planificación,
Resultado, Calendario, Metas y el Excel.

## Cómo encaja en el sistema

- Tabla `org_assignments`: dos marcas nuevas, `goal_na` y `share_goal_na`.
- Funciones que se extienden: `org_upsert`, `org_save_many`, `org_copy_day_v2`, `org_list`, `goals_for_day`,
  `_calendar_rows` (cuerpos vigentes en `20261208000200_call_list.sql`, `20261210000200_panel_official_sales.sql`
  y `20261202000300_calendar_done_rule.sql`).
- Pantallas: formulario de asignación (`AssignmentDialog.tsx`), Planificación (`OrganizationPage.tsx`),
  Resultado (`ResultDialog.tsx`), Calendario (`DayList.tsx`), Metas › Diario › «Por canal» (`GoalsPage.tsx`),
  Excel de Planificación (`exportOrganization.ts`).
- **No se toca**: el Catálogo y sus marcas (D1); `org_results_pending` / cierre del día, `channel_performance`,
  `data_quality_alerts`: ya solo miran tareas con meta numérica, así que una meta «no corresponde» queda fuera sola
  (se prueba, no se cambia). La pantalla «Verificar compartidas» (`org_share_list`) tampoco cambia: muestra las
  tareas con meta **o** resultado de compartidas, así que una tarea N/C con compartidas cargadas sí aparece para
  verificarlas (corrección del 2026-12-11: el texto anterior decía que quedaba fuera).

## Decisiones (gerencia, 11/12)

- **D1 · El catálogo queda igual.** Los canales sin meta siguen sin pedirla. El botón aparece solo donde hoy se pide
  una meta. Motivo: no quitar metas a nadie; la jefa decide en cada asignación.
- **D2 · Un botón por meta.** Captación y compartidas tienen cada una su «No corresponde». Motivo: puede corresponder
  una y la otra no.
- **D3 · Resultado opcional.** Con la meta «no corresponde», el resultado se puede cargar pero no es obligatorio; el
  cierre del día no lo reclama. Lo cargado cuenta en «Captados» / «Compartidas» pero **no** en el % de cumplimiento.
- **D4 · Sin botón en listas de llamadas.** «Llamadas efectivas requeridas» sigue obligatoria (spec 056). La meta de
  compartidas de esa misma tarea, si aplica, sí lleva su botón.
- **D5 · Sin motivo.** Un toque y listo; para explicar está «Indicaciones/Notas».
- **D6 · (derivada de D3 y spec 040) Tarea sin ninguna meta que corresponda.** Si todas las metas que aplican están en
  «no corresponde», el Resultado pregunta también «¿Se hizo?» (como una tarea por cumplimiento) y deja «Captados» /
  «Compartidas» opcionales. Motivo: si no, una tarea así nunca podría quedar «Realizada» sin inventar un número.
- **D7 · Compatibilidad con la app publicada.** Al editar, si el pedido no trae `goal_na` / `share_goal_na`, se
  conserva la marca anterior solo si la meta llega vacía; si llega un número, la marca se apaga.

## Vocabulario

- **No corresponde (N/C)**: la jefa decidió que esa meta no aplica a esa asignación. Se guarda `goal_na = true`
  (captación) o `share_goal_na = true` (compartidas) y la meta queda vacía.

## Historias

### H1 · Marcar «No corresponde» al planificar (P1)

1. **Dado** un subcanal con meta de captación, **cuando** la jefa toca «No corresponde» bajo el campo, **entonces** el
   campo se deshabilita y se vacía, se ve «No corresponde · Deshacer» y puede guardar sin número.
2. **Dado** un subcanal con meta de captación y de compartidas, **cuando** marca «No corresponde» solo en compartidas,
   **entonces** la meta de captación sigue obligatoria.
3. **Dado** varios subcanales marcados, cada uno tiene sus propios botones y se guarda cada marca en su asignación.
4. **Dado** una tarea con lista de llamadas, «Llamadas efectivas requeridas» no tiene botón (D4).
5. **Dado** un canal sin meta en el catálogo, se sigue viendo «Este canal no lleva meta.» sin botón (D1).
6. **Cuando** «Deshacer», el campo vuelve a ser obligatorio.
7. **Al editar** una asignación guardada con N/C, el formulario abre con la marca puesta.
8. **Error**: sin número y sin N/C, sigue el mensaje de meta obligatoria de siempre. El auxiliar sigue sin poder
   planificar (`forbidden`).

### H2 · Verlo en las pantallas (P1)

1. Planificación: en la fila, «Meta: no corresponde» (con el resultado si lo hay, sin %).
2. Resultado: el campo «Captados» / «Compartidas» dice «Meta: no corresponde» y es opcional; si todas las metas son
   N/C, también aparece «¿Se hizo?» (D6).
3. Calendario: «Meta: no corresponde» en vez de «Meta 30».
4. Metas › Diario › «Por canal»: un canal planificado solo con N/C **aparece** con «No corresponde» en Meta y «—» en %.
   El % (fila y total) se calcula solo con lo captado en tareas con meta.
5. Excel de Planificación: columna «Meta» / «Meta compartidas» = «No corresponde».

### H3 · Copiar el día (P2)

1. **Dado** un día con asignaciones N/C, **cuando** se copia a otro día, **entonces** se copian con la misma marca.

## Requisitos

- **RF-6201**: Migración `20261211000100_goal_not_applicable.sql`: `org_assignments.goal_na boolean not null default
  false` y `share_goal_na boolean not null default false`, con `check (not goal_na or goal is null)` y
  `check (not share_goal_na or share_goal is null)`. Las filas existentes quedan en `false`.
- **RF-6202**: `org_upsert(p jsonb, p_batch uuid) returns uuid` lee `p.goal_na` y `p.share_goal_na` (booleanos; JSON
  `null` vale lo mismo que la clave ausente —decisión del 2026-12-11—; otro tipo → `invalid_input` con detalle
  `goal_na` / `share_goal_na`).
  - `goal_na` vale solo si la marca efectiva tiene captación y **no** es lista de llamadas; si no, se guarda `false`
    y rigen las reglas de antes (la lista de llamadas sigue exigiendo `goal`).
  - Con `goal_na = true` la meta se guarda vacía (aunque llegue un número) y no se exige.
  - `share_goal_na` vale solo si la marca tiene compartidas; con `true`, `share_goal` vacía y no se exige.
  - D7: al editar, clave ausente → marca anterior si la meta llega vacía; `false` si llega un número. Al crear,
    clave ausente = `false`.
- **RF-6203**: `org_save_many(p jsonb) returns uuid[]` pasa `goal_na` y `share_goal_na` de cada ítem.
- **RF-6204**: `org_copy_day_v2(p_branch smallint, p_from date, p_to date) returns jsonb` copia las marcas (con la
  misma regla de marca efectiva que las metas).
- **RF-6205**: `org_list(...)` devuelve `goal_na` y `share_goal_na` en cada fila; `_calendar_rows(...)` también.
- **RF-6206**: `goals_for_day(...)`: `by_channel` incluye también los canales con alguna tarea N/C, y cada fila suma
  `goal_na` (n.º de tareas con captación N/C), `share_goal_na` (ídem compartidas), `result_on_goal` (captados de tareas
  con meta numérica) y `share_result_on_goal`. `goal`, `result`, `share_goal`, `share_result` y la meta de
  Captaciones desde la Planificación no cambian.
- **RF-6207**: sin cambios y con prueba: `org_results_pending` no cuenta como pendiente una tarea N/C sin resultado;
  `_channel_performance_rows` no suma su resultado al de la meta.
- **RF-6208**: Lógica pura en `src/features/organization/goalNa.ts`:
  - `NOT_APPLICABLE = 'No corresponde'`;
  - `naOptions(flags: GoalFlags & { calls?: boolean }): { goal: boolean; share: boolean }` — dónde va el botón;
  - `readGoals(flags, g: { call_list: string; goal: string; share_goal: string }, na: { goal: boolean; share:
    boolean }, of?: string, field?: string)` → `{ call_list, goal, share_goal, goal_na, share_goal_na }` o
    `{ message, field }` (sale del componente; mensajes y campos de error iguales a los de hoy);
  - `goalCell(goal: number | null, na: boolean | undefined): number | string | null` — para el Excel y textos.
- **RF-6209**: `resultFields` (`organization/logic.ts`) acepta `goal_na?` y `share_goal_na?`: con todas las metas que
  aplican en N/C, `done = true` y sigue mostrando los números (D6). Sin las marcas, igual que hoy.
- **RF-6210**: `channelBreakdown` (`goals/logic.ts`): `ChannelGoal` suma `goal_na?`, `share_goal_na?`,
  `result_on_goal?`, `share_result_on_goal?`. El % de fila y total usa `result_on_goal` si viene (si no, `result`).
  Nueva `channelGoalText(row): string` → «No corresponde» si `goal = 0` y `goal_na > 0`; si no, el número.
  `showShares` también si alguna fila tiene `share_goal_na > 0`.
- **RF-6211**: Botón «No corresponde» (`type="button"`, `aria-pressed`) bajo cada meta donde `naOptions` lo permite,
  alto mínimo 44 px, en los dos modos del formulario (uno y varios subcanales). Marcado: input deshabilitado y vacío,
  texto «No corresponde» y enlace «Deshacer».

## Criterios de éxito

- Cada escenario tiene prueba de base (pgTAP `supabase/tests/goal_not_applicable_062_test.sql`), de lógica
  (`tests/unit/goalNa062.test.ts`) o comprobación de QA en el navegador (también a 360 px).
- La jefa planifica una tarea sin meta en un toque, sin inventar números.
- Ninguna prueba existente deja de pasar.

## Fuera de alcance (después)

- Motivo obligatorio (D5). Reporte de cuántas metas se marcan N/C por jefa.
- Cambiar las marcas del Catálogo (D1).

## Por validar con ventas

- D6: que una tarea con todas sus metas N/C pregunte «¿Se hizo?».
- El texto «No corresponde» y su lugar bajo el campo.

## Cambio de contrato en una prueba existente

`supabase/tests/goals_plan_breakdown_test.sql` (spec 037) compara cada fila de `by_channel` completa: se le agregaron
las cuatro claves nuevas de RF-6206 (`goal_na`, `share_goal_na`, `result_on_goal`, `share_result_on_goal`).

## Evidencia (2026-12-11)

- pgTAP `goal_not_applicable_062_test.sql` 43/43; `goals_plan_breakdown` 9/9; `call_list_056` 40/40;
  `share_goal_required` 13/13; `strategy_day` 22/22. Las demás pgTAP con fallas (`acomodo_tienda_channel`,
  `capture_high_interest`, `capture_task`, `day_close`, `followup`, `list_prospects`, `org_catalog`,
  `panel_official_sales`, `referrals`, `volunteer_outings`) fallan por la base local (catálogo editado a mano, permisos
  de la 053, hora del día), no por la 062.
- Vitest 845/845 (16 nuevas), `tsc -b`, `eslint .`, `vite build`.
- QA en el navegador (jefe.ventas, Verdolago) 21/21: botones por meta, deshabilitar y Deshacer, mensajes de
  obligatoria, carga múltiple, sin botón en llamadas y sin metas, 360 px, editar, Planificación, Resultado con «¿Se
  hizo?», Excel, Calendario y Metas › Por canal.
- Detalle visual pendiente (menor): con N/C marcado, la etiqueta del campo dice «(opcional)».

## Nota para Fer

- **Migración**: `supabase/migrations/20261211000100_goal_not_applicable.sql` (una sola, después de la 061). Agrega
  `org_assignments.goal_na` y `share_goal_na` (default `false`, con `check`) y reemplaza `org_upsert`,
  `org_save_many`, `org_copy_day_v2`, `org_list`, `goals_for_day` y `_calendar_rows` (conserva sus permisos).
- **Antes de aplicar**: comprobar que esas 6 funciones en producción son iguales a las de
  `20261208000200_call_list.sql`, `20261210000200_panel_official_sales.sql` y `20261202000300_calendar_done_rule.sql`.
- **Compatibilidad**: la app publicada sigue funcionando (claves ausentes = como antes; D7 al editar).
- **Archivos tocados**: `organization/{AssignmentDialog,OrganizationPage,ResultDialog,api,exportOrganization,logic,goalNa}`,
  `calendar/{DayList,logic}`, `goals/{GoalsPage,api,logic}`. Sin variables de entorno nuevas.
- **Verificar**: planificar una asignación con «No corresponde» y ver `goal_na = true` y `goal` vacío.
- **Volver atrás**: bloque «Deshacer» al inicio de la migración (restaura las 6 funciones y borra las 2 columnas).
