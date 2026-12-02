# Especificación: Planificación · Calendario de calle con alertas

**Rama**: `feat/046-calendario-calle` (sale de `main`, worktree `RB-union/worktrees/captacion-046`) · **Creada**: 2026-12-02 ·
**Estado**: Implementada en local (2026-12-02), sin push. Evidencia: pgTAP `org_calendar_test.sql` 32/32; Vitest 552
(54 archivos); `tsc` y lint OK; QA en navegador 36/36 (encargada, auxiliar con reloj 14:40 → 17:05, gerente, volantera,
admin, 360 px). Corrección C1: si falla el calendario, la jefatura conserva sus demás alertas. Las demás pgTAP quedan
como antes (fallos por datos locales: DEMO043, «Kardex» en el catálogo y hora del día). Push de las 8:00: probado con
Vitest y `_calendar_rows` como `service_role`; sin envío real de punta a punta.

**Origen**: pedido del usuario (2026-12-02): «desarrollar un calendario que jale de planificación con alertas y que el
calendario le alerte de actividades programadas, que jale solo de estrategia calle y que jale solo estrategias hechas».
Análisis aprobado el mismo día con todas las recomendaciones (D1–D9). Lee la Organización comercial (spec 003,
`org_assignments`), usa «Hecho» y el resultado de las specs 039/040 y suma alertas a la campanita y al push de la 044.

## Qué resuelve

Hoy las actividades de calle (Volantes, Activación, Negociación) solo se ven como filas en la tabla de Planificación, y
nadie recibe un aviso cuando una está por empezar o terminó sin resultado. Con esta spec, el encargado, el supervisor,
la gerencia y el propio auxiliar ven un **calendario mensual** solo con lo de **Calle**. Los días que vienen muestran
lo programado, los días pasados muestran **solo lo que se hizo**, y la app **avisa** 30 minutos antes de cada
actividad y cuando terminó sin resultado.

## Cómo encaja en el sistema

- **Se reutiliza**: `org_assignments` como única fuente (no hay tabla nueva de eventos); los permisos de `org_list`
  (auxiliar solo lo suyo, encargado y supervisor su sucursal, jefe de ventas las suyas, gerente y Sistemas todas,
  volantera nunca); `done` / `result` / `share_result` (specs 039 y 040); la campanita, `/avisos`, el título de la
  pestaña y el push de las 8:00 (spec 044: `collectAlerts`, `pushSummary`, `daily-alerts`); la cuadrícula mensual de
  `DistributionCalendar.tsx`; `laPazDate`, `Badge`, `ColumnFilter`, `PageTitle`.
- **Se agrega**: la marca `org_strategies.in_calendar`, las funciones `_calendar_rows` (interna) y `org_calendar`, la
  lógica pura `src/features/calendar/logic.ts`, la pantalla `/calendario` y la campanita para el auxiliar.
- **No se toca**: cómo se crean, copian o editan asignaciones; `org_list`; `org_report_result`; las alertas de calidad
  y de rendimiento; quién puede suscribirse al push.

## Decisiones

- **D1 · Qué entra = marca del catálogo, no el nombre.** `org_strategies.in_calendar boolean not null default false`;
  la migración la pone en `true` para la estrategia cuyo nombre sin mayúsculas ni espacios es «calle». Si renombran la
  estrategia o agregan otra de calle, el administrador la marca sin programar (igual que `volunteer_outings` en la 045).
- **D2 · «Hecha»** = tiene resultado registrado (`result` o `share_result`, también 0: salió y no captó) o `done is
  true`. Los números mandan sobre la marca, como en la spec 039. *(Cambiado por la spec 047, D5: antes «No hecho» con
  número no contaba como hecha.)* La misma regla en la base y en la lógica pura.
- **D3 · Qué se ve por día.** Días **pasados** (antes de hoy, hora de La Paz): solo las hechas. **Hoy y días que
  vienen**: todo lo programado de calle, con su estado. Un calendario que solo muestra lo hecho no podría avisar.
- **D4 · Estados de una actividad** (lógica pura, hora de La Paz): `done` (hecha), `scheduled` (programada),
  `soon` (empieza en 30 minutos o menos), `in_progress` (entre inicio y fin), `overdue` (ya terminó y no es hecha),
  `missed` (día pasado sin hacer; la base no la manda, la lógica la cubre igual). Sin hora de inicio: `scheduled` todo
  el día; con inicio pero sin fin: `in_progress` desde el inicio y nunca `overdue`.
- **D5 · Alertas en la app (esta spec)**: «empieza pronto» (naranja), «terminó sin resultado» (roja) y «en curso»
  (informativa, no suma al número). Se recalculan cada minuto con los datos ya cargados; los datos se recargan como
  hoy (cada 10 minutos con la pestaña visible y al volver a ella).
- **D6 · El auxiliar también tiene campanita**, solo con las alertas de calendario de sus propias actividades. Es quien
  sale a la calle. El resto de las alertas (calidad, rendimiento) siguen siendo solo de jefaturas.
- **D7 · Push**: el resumen de las 8:00 de la 044 suma «Hoy, N actividades de calle». El push por actividad (X minutos
  antes) y el push al auxiliar quedan para otra spec, después de que el push de las 8:00 funcione en producción.
- **D8 · Quién ve el calendario**: los mismos de `org_list` (`ORG_VIEW_ROLES`). La volantera y Cobros no.
- **D9 · Rango**: la pantalla pide un mes de cuadrícula (42 días, de lunes a domingo); la base acepta hasta 42 días.
- **D10 · Tiempo**: Bolivia no tiene horario de verano; todo se calcula en `America/La_Paz` (UTC−4).

## Vocabulario

- **Actividad de calle**: una asignación de la Planificación cuya estrategia tiene `in_calendar`.
- **Hecha**: según D2.

## Historias

### H1 · Ver el calendario de calle (P1)

1. **Dado** el encargado de Verdolago, **cuando** abre «Calendario» en el menú, **entonces** ve el mes actual en una
   cuadrícula de lunes a domingo, con hoy resaltado y, en cada día con actividades de calle, cuántas hay.
2. **Dado** una asignación de **Tienda** ese día, **entonces** no aparece en el calendario.
3. **Dado** ayer una actividad de calle con «Hecho» y otra con «No hecho», **entonces** ayer muestra solo la hecha.
4. **Dado** ayer una actividad con 0 captados registrados, **entonces** aparece (salió y no captó).
5. **Dado** mañana dos actividades programadas sin resultado, **entonces** mañana muestra 2.
6. **Cuando** toca un día, **entonces** ve la lista de ese día ordenada por hora: horario, persona, canal · subcanal,
   lugar, meta (o resultado si es hecha) y el estado como etiqueta: «Hecha», «Programada», «Empieza pronto»,
   «En curso», «Sin resultado».
7. Con «‹» y «›» cambia de mes; «Hoy» vuelve al mes y día actuales.
8. **Filtros**: Persona y Canal (y Sucursal para quien tiene más de una), aplicados al mes y a la lista del día.
9. Mes sin actividades de calle: «No hay actividades de calle en este mes.».
10. A 360 px la cuadrícula y la lista caben sin desbordar.

### H2 · Quién ve qué (P1)

1. **Dado** el auxiliar, **cuando** abre «Calendario», **entonces** ve solo sus actividades.
2. **Dado** el encargado o el supervisor, **entonces** ve las de su sucursal; si pide otra sucursal, se rechaza
   (`forbidden`).
3. **Dado** el jefe de ventas, **entonces** ve sus sucursales; el gerente y Sistemas, todas o la que elijan.
4. **Dado** la volantera o Cobros, **entonces** no hay «Calendario» en su menú y la base rechaza (`forbidden`).
5. **Error**: rango vacío, al revés o de más de 42 días → `invalid_input` (detalle `range`).

### H3 · Alertas de lo programado (P1)

1. **Dado** una actividad de calle hoy de 15:00 a 17:00 y son las 14:40, **entonces** la campanita suma 1 y la alerta
   dice «En 20 min: Volantes · Volanteras semáforos — Auxiliar Verdolago en Plaza principal (15:00–17:00)».
2. **Dado** las 15:10, **entonces** la alerta pasa a «En curso: …» y deja de sumar al número.
3. **Dado** las 17:05 sin resultado, **entonces** aparece «Terminó sin resultado: Volantes · Volanteras semáforos —
   Auxiliar Verdolago (15:00–17:00)» en rojo y suma al número.
4. **Dado** que se registra «Hecho» o el resultado, **entonces** la alerta desaparece en la siguiente recarga.
5. Tocar una alerta de calendario lleva a `/calendario` con ese día abierto.
6. **Dado** el auxiliar, **entonces** tiene campanita y `/avisos` solo con las alertas de sus actividades; nunca ve
   alertas de calidad ni de rendimiento.
7. Una alerta ya vista no vuelve a sumar al número, pero si cambia de estado (de «pronto» a «sin resultado») vuelve a
   sumar (clave distinta por estado).

### H4 · Resumen de las 8:00 (P2)

1. **Dado** un encargado suscrito al push, con 2 alertas rojas y 5 actividades de calle hoy, **entonces** el aviso dice
   «VERDOLAGO: 2 alertas rojas. Hoy, 5 actividades de calle. Clic para ver.» y abre `/panel`.
2. **Dado** sin alertas pero con 5 actividades de calle hoy, **entonces** dice «VERDOLAGO: hoy, 5 actividades de calle.
   Clic para ver.» y abre `/calendario`.
3. Sin alertas y sin actividades de calle: no se manda nada (como hoy).
4. «1 actividad» en singular.

## Requisitos

- **RF-01 · Catálogo**: `alter table public.org_strategies add column if not exists in_calendar boolean not null
  default false;` y `update … set in_calendar = true where lower(replace(name, ' ', '')) = 'calle';`. El Catálogo
  (`/admin/catalogo`) muestra el interruptor «Va al calendario» por estrategia, junto a «Pide ubicación».
- **RF-02 · Interna** `public._calendar_rows(p_from date, p_to date, p_branches smallint[], p_profile uuid default null)
  returns jsonb`: arreglo de actividades de calle (estrategia con `in_calendar`) de esas sucursales y ese rango, de
  `p_profile` si no es nulo. Aplica D3 (antes de hoy en La Paz, solo hechas según D2). Ordenado por `work_date`,
  `start_time` (nulos al final), persona. Cada elemento:
  ```json
  { "id", "branch_id", "branch", "work_date": "2026-12-02", "shift", "start_time": "15:00", "end_time": "17:00",
    "profile_id", "person", "channel_id", "channel", "subchannel_id", "subchannel", "place",
    "goal", "result", "share_goal", "share_result", "done", "is_done": true }
  ```
  `security definer`, `search_path = ''`; `revoke execute … from public, anon, authenticated`; `grant execute … to
  service_role`.
- **RF-03 · Pública** `public.org_calendar(p_from date, p_to date, p_branch smallint default null) returns jsonb`:
  permisos y sucursales como `org_list` (volantera, Cobros sin sucursal o cuenta inactiva → `forbidden`; encargado,
  supervisor y auxiliar solo su sucursal, otra → `forbidden`; auxiliar solo lo suyo; jefe de ventas: `p_branch` nulo =
  todas las suyas, una ajena → `forbidden`; gerente y Sistemas: nulo = todas). Rango nulo, al revés o con
  `p_to - p_from > 41` → `invalid_input` (detalle `range`). Devuelve
  `{ "today": "YYYY-MM-DD", "rows": _calendar_rows(...) }`. `grant execute … to authenticated`.
- **RF-04 · Lógica pura** `src/features/calendar/logic.ts` (Vitest, `tests/unit/calendar.test.ts`), sin React ni
  Supabase. Firmas y textos exactos en la prueba:
  - `laPazClock(now: Date): { date: string; minutes: number }`
  - `isDone(a): boolean` (D2)
  - `activityState(a, now: Date): ActivityState` (D4) y `STATE_LABEL`
  - `monthGrid(month: string): string[]` (42 fechas desde el lunes), `monthOf(date)`, `shiftMonth(month, delta)`,
    `monthTitle(month)` («diciembre 2026»)
  - `dayCounts(rows, now): Record<string, { total: number; done: number; overdue: number }>`
  - `dayList(rows, date)`, `applyFilters(rows, { person?, channel?, branch? })`
  - `calendarAlerts(rows, now): AppAlert[]` (H3: clave `calendar:<id>:<estado>`, `url: '/calendario'`,
    `kind: 'calendar_soon' | 'calendar_in_progress' | 'calendar_overdue'`)
- **RF-05 · Alertas**: `AppAlert.url` admite `'/calendario'`; `loadAppAlerts` suma `calendarAlerts` de hoy
  (`org_calendar(hoy, hoy)`, para el jefe de ventas por cada sucursal suya); para `field_assistant` devuelve **solo**
  esas. La campanita se muestra también al auxiliar (`AppShell`) y `/avisos` lo admite. Las alertas se recalculan cada
  60 s sin volver a pedir datos.
- **RF-06 · Push**: `pushSummary(alerts, calle?: { count: number; branch: string })` con los textos de H4 (sin
  `calle` o con 0, igual que hoy: las pruebas de la 044 no cambian). `daily-alerts` cuenta con `_calendar_rows` las
  actividades de calle de hoy de las sucursales de cada grupo.
- **RF-07 · Pantalla** `/calendario`, ítem «Calendario» en el menú después de «Planificación» / «Mi plan», para
  `ORG_VIEW_ROLES`. Cuadrícula mensual (reutiliza la de `DistributionCalendar`, llevada a `src/ui` si hace falta), lista
  del día (H1.6), filtros (H1.8) y el día de la URL (`?dia=YYYY-MM-DD`) para que la alerta abra ese día. Sin internet,
  muestra lo último cargado.

## Criterios de éxito

- Cada escenario tiene prueba de base (`supabase/tests/org_calendar_test.sql`), de lógica
  (`tests/unit/calendar.test.ts`, `tests/unit/alertsSummary.test.ts`) o comprobación de QA en el navegador.
- Un auxiliar con una salida a las 15:00 ve el aviso en la app entre las 14:30 y las 15:00 sin hacer nada.
- Ninguna prueba existente deja de pasar; a 360 px la pantalla no desborda.

## Fuera de alcance (después)

Push X minutos antes de cada actividad (necesita `cron` cada 5–15 min) y push al auxiliar; vista semanal; crear o
editar actividades desde el calendario; salidas de volanteras (spec 045) en el calendario; exportar.

## Por validar con ventas

- Que en días pasados alcance con ver solo lo hecho (D3), o si quieren ver también lo «No hecho» tachado.
- Que 30 minutos de anticipación sea lo correcto (D5).
- Que Activación y Negociación también deban avisar, no solo Volantes (hoy entra toda la estrategia Calle).

## Nota para Fer (producción)

- Migración `20261202000200_org_calendar.sql` (aditiva: columna `org_strategies.in_calendar` y dos funciones nuevas;
  no reemplaza nada). Va **después** de las de la 044 (`daily-alerts` y `pushSummary` cambiaron).
- Comprobar que la marca quedó en Calle: `select id, name from org_strategies where in_calendar;` → «Calle». Si en
  producción se llama distinto, marcarla desde el Catálogo («Va al calendario»).
- Edge Function: volver a desplegar `daily-alerts` (`supabase functions deploy daily-alerts --no-verify-jwt`) junto
  con el front; sin variables de entorno nuevas.
- Archivos compartidos tocados: `src/app/AppShell.tsx`, `src/app/router.tsx`, `src/ui/Badge.tsx`,
  `src/features/alerts/*`, `src/features/organization/{CatalogPage.tsx,api.ts,logic.ts}`.
- Riesgo nuevo: el auxiliar ahora tiene campanita (solo con sus alertas de calendario).
- Volver atrás: `drop function public.org_calendar(date, date, smallint); drop function
  public._calendar_rows(date, date, smallint[], uuid); alter table public.org_strategies drop column in_calendar;` y
  redesplegar la versión anterior de `daily-alerts`.
