# Spec 043 · Rendimiento por canal (qué actividad produce ventas)

- Estado: **Implementada en local 2026-12-01** (rama `feat/043-rendimiento-canal`, sale de `feat/042-captacion-tarea`;
  sin push). Correcciones tras el demo con datos maduros (C1 «madurando» < 14 días, C2 días a venta ponderado, C3
  turnos con 4 decimales, C4 formato de turnos en el texto). Evidencia: pgTAP `channel_performance_test.sql` 24/24; batería completa igual que antes (solo los 6
  archivos que ya fallaban); Vitest 507/507; demo `supabase/scripts/demo-rendimiento.sql` con las 4 alertas; tsc y eslint limpios; migración reaplicada dos veces; navegador 15/15
  (encargada, gerente, supervisor, volantera, Panel, 360 px). Pendiente: producción (Fer) junto con 041 y 042; validar
  umbrales con ventas; los datos valen desde `capture_task_since() + 30` (el tablero lo avisa solo).
- Cambios de prueba: `capture_task_test.sql` (042) cuenta los «sin tarea» sobre lo que ya había en la base local.
- Decisión de Codex: el esfuerzo de una persona se reparte entre todas sus tareas del día y turno en el alcance.
- Pedido: usuario, 2026-12-01: programarlo **hoy** y que las encargadas no lo tomen en cuenta hasta que los datos
  maduren (~1 mes). Decisiones aprobadas: (1) aviso automático de «datos en maduración» con fecha; (2) las alertas de
  rendimiento no salen en el Panel hasta esa fecha, pero se ven en el tablero como «preliminar». Ya acordado antes:
  medida principal **ventas por turno** (conversión como segundo dato), **ventana de 30 días**, encargada y supervisor
  ven su sucursal, jefe de ventas y gerente sus sucursales comparadas.
- Base: la spec 042 (cada captación tiene `assignment_id`). Sin ella no hay atribución confiable.

## Qué ya existe (se reutiliza)

- `prospects.assignment_id` y `capture_task_since()` (042); `org_assignments` (`profile_id`, `flyer_ids`, `goal`,
  `result`, `work_date`, `shift`, estrategia, canal, subcanal); `prospects.stage`/`sold_at`.
- Metas mensuales y ventas a mano: `monthly_goals_progress` (041, `daily_target`).
- Permisos: `is_manager()`, `scoped_branch()`, `app_role()`, `app_branch()` (patrón de `_daily_sales_access`, 041).
- Pantallas: `Card`, `PageTitle`, selector de sucursal con `useBranchScope`, pestañas de Metas (041), rutas lazy
  (`lazyRouteComponent`), Panel (`DashboardPage.tsx`, tarjeta «Calidad de los datos» de la 042).

## Definiciones (cómo se mide)

- **Período**: rango de días elegido; solo cuenta desde `capture_task_since()` (antes no hay atribución).
- **Turnos de persona** (esfuerzo): cada tarea suma, por cada persona que la hace (la dueña y cada volantera de
  `flyer_ids`), `1 / (cantidad de tareas de esa persona en ese día y turno)`. Ej.: la auxiliar con 2 tareas en la
  mañana aporta 0,5 a cada una; la volantera que solo va en Volantes aporta 1.
- **Captados**: captaciones activas con `assignment_id` de una tarea del grupo y día de captación (La Paz) en el período.
- **Ventas**: captados que llegaron a venta (`stage = 'sale'` o `sold_at` no null) **dentro de los 30 días** desde la
  captación.
- **Madurando**: captados sin venta capturados hace **menos de 14 días** (todavía es normal que se vendan; en
  producción la mediana de días a venta es de 0 a 5). Corrección 1 tras el demo, aprobada por el usuario: con 30 días,
  todo el período quedaba «madurando» y la alerta «mucho esfuerzo, ninguna venta» no salía nunca. Las ventas se siguen
  contando hasta los 30 días.
- **Ventas por turno** ⭐ = ventas / turnos de persona. **Conversión** = ventas por cada 100 captados.
- **Pocos datos**: menos de 20 captados → no se muestran conversión ni ventas por turno (dice «pocos datos»).
- **Madurez**: los datos son confiables desde `capture_task_since() + 30 días`.

## Historias

**H1 · Tablero «Rendimiento»** (`/rendimiento`, menú «Rendimiento»)
1. Filtros: período (Últimos 30 días por defecto, Este mes, Rango), sucursal (quien ve varias), estrategia
   (Todas / Tienda / Calle), «Ver por»: Canal · Subcanal · Sucursal (Sucursal solo para quien ve varias).
2. Tabla ordenada por ventas por turno (de mayor a menor; «pocos datos» al final): Canal (con estrategia), Turnos,
   Captados, Ventas, Ventas por turno, Conversión, Días a venta (mediana), Madurando, Última vez, Uso (últimas 2
   semanas frente a las 2 anteriores, con ↑/↓), Cumplimiento de meta (resultado / meta de las tareas).
3. A 360 px se lee (tabla con desplazamiento horizontal y la primera columna fija, o tarjetas).

**H2 · Datos en maduración**
1. Antes de la fecha de madurez, arriba: «Datos en maduración: confiables desde el dd/mm. Hasta entonces, no tomes
   decisiones con estos números.» Desde esa fecha, el aviso no aparece.

**H3 · Alertas de rendimiento** (en el tablero; «preliminar» antes de la madurez)
1. 🔴 Actividad que vende y se abandona: canal entre los 3 con más ventas por turno de la sucursal (con datos
   suficientes y al menos 1 venta) y sin usar hace más de 7 días: «VERDOLAGO · Volantes: 6 ventas en el período (de las que más venden)
   y no se hace hace 9 días.»
2. 🟠 Mucho esfuerzo, ninguna venta: 10 o más turnos, 20 o más captados ya maduros (sin «madurando») y 0 ventas:
   «VERDOLAGO · Activación: 14 turnos y 120 captados, 0 ventas.»
3. 🟠 Dejando de usarse: 4 o más usos en las 2 semanas anteriores y la mitad o menos en las 2 últimas:
   «VERDOLAGO · Negociación: bajó de 6 a 1 vez (últimas 2 semanas).» («vez» si es 1, «veces» si no.)
4. 🔵 Ritmo de la meta del mes (por sucursal, con meta mensual): «VERDOLAGO: para llegar a la meta del mes faltan 4
   ventas por día. Lo que más vende: Volantes, Llamadas.» (usa `daily_target` sumado de las líneas y los 2 canales con
   más ventas por turno con datos suficientes y al menos 1 venta; si no hay, sin la segunda frase; «1 venta por día» en
   singular; sin alerta si `per_day` es 0 o menos).

**H4 · Panel**
1. Antes de la madurez: tarjeta «Rendimiento por canal» con «En maduración hasta el dd/mm» y enlace al tablero.
2. Desde la madurez: la misma tarjeta muestra las alertas H3 (hasta 5, las rojas primero) y el enlace.

**H5 · Quién ve**: encargada y supervisor (su sucursal), jefe de ventas (sus sucursales), gerente y Sistemas (todas).
Volantera y auxiliar no.

## Requisitos

### Base — migración `20261201000500_channel_performance.sql`

- **RF-01** `public.channel_performance(p_from date, p_to date, p_branch smallint default null) returns jsonb`,
  `stable security definer search_path = ''`, `grant` a `authenticated`.
  - Acceso: `is_manager()` con `scoped_branch(p_branch)`; o `field_supervisor` activo, siempre su `app_branch()`
    (si pide otra → `forbidden`). Otro → `forbidden`. `p_from > p_to` → `invalid_input` detalle `range`.
  - Devuelve `{ "since": capture_task_since(), "mature_from": since + 30, "mature": hoy >= mature_from,
    "from": greatest(p_from, since), "to": p_to, "rows": [...] }`.
  - Una fila por sucursal × estrategia × canal × subcanal (subcanal puede ser null) con tareas en el período o
    captados atribuidos: `branch_id`, `branch_name`, `strategy`, `channel_id`, `channel`, `subchannel_id`,
    `subchannel`, `tasks` (tareas en el período), `person_shifts` (numeric con **4 decimales**; la pantalla suma con esa precisión y redondea a 2 solo al mostrar —
    corrección 3: con 2 decimales, agrupar subcanales daba 9,99 en vez de 10,00),
    `goal` y `result` (sumas de las tareas con meta), `captures`, `sales`, `maturing`, `median_days_to_sale` (numeric
    o null), `last_used` (última `work_date` ≤ `p_to` de ese canal/subcanal en la sucursal, aunque sea antes del
    período), `uses_recent` (tareas en `[p_to − 13, p_to]`), `uses_previous` (tareas en `[p_to − 27, p_to − 14]`).
  - Tareas del período: `work_date` entre `greatest(p_from, since)` y `p_to`.

### App

- **RF-02** `src/features/performance/logic.ts` (pruebas `tests/unit/performance.test.ts`):
  - `type PerfRow` (campos de RF-01), `MIN_CAPTURES = 20`;
  - `rates(r: PerfRow): { salesPerShift: number | null; conversion: number | null; enough: boolean }`
    (`enough = captures >= 20`; sin `enough` → null las dos; `salesPerShift` con 2 decimales, null si
    `person_shifts = 0`; `conversion` con 1 decimal);
  - `groupRows(rows: PerfRow[], by: 'channel' | 'subchannel' | 'branch'): PerfRow[]` (suma `tasks`, `person_shifts`,
    `goal`, `result`, `captures`, `sales`, `maturing`, `uses_recent`, `uses_previous`; `last_used` = la mayor;
    `median_days_to_sale` al agrupar = promedio de las medianas ponderado por ventas, con 1 decimal (null si el grupo no
    tiene ventas); la tabla lo muestra con «≈» cuando viene de varias filas; en `channel`, `subchannel` null;
    en `branch`, canal «Todas las actividades»);
  - `sortRows(rows)`: ventas por turno desc, «pocos datos» al final (entre ellos por captados desc);
  - `maturity(data: { mature_from: string; mature: boolean }): { mature: boolean; label: string }` → «Datos en
    maduración: confiables desde el dd/mm. Hasta entonces, no tomes decisiones con estos números.» o «»;
  - `performanceAlerts(rows: PerfRow[], today: string, pace: { branch_name: string; per_day: number }[]):
    { kind: 'abandoned_winner' | 'effort_no_sales' | 'dropping' | 'pace'; severity: 'high' | 'medium' | 'info';
    text: string }[]` con las reglas y textos exactos de H3. Antes de evaluar agrupa a nivel canal por sucursal
    (`groupRows(…, 'channel')`); «captados ya maduros» = `captures − maturing`; días sin usar = `today − last_used`.
    Orden: high, medium, info; dentro de cada una, por texto.
- **RF-03** `src/features/performance/PerformancePage.tsx` (ruta lazy `/rendimiento`) con H1–H3; hook
  `usePerformance(from, to, branch)` en `api.ts`. «Ritmo de la meta» toma `monthly_goals_progress` del mes de `p_to`
  (solo para quien lo puede consultar; el supervisor no lo ve).
- **RF-04** Menú «Rendimiento» (`MdInsights` o el ícono que ya haya parecido) para `MANAGER_ROLES` y, en `FIELD_NAV`,
  para `field_supervisor`. Ruta en un layout que admita `ORG_MANAGE_ROLES` (como `/metas`).
- **RF-05** Panel: tarjeta «Rendimiento por canal» (H4) para quienes ven el Panel, con período Últimos 30 días.

## Decisiones

- **D1** Esfuerzo repartido por tareas del mismo turno: si no, quien hace 4 cosas a la vez inflaría el esfuerzo de
  todas.
- **D2** Solo desde `capture_task_since()`: mezclar datos sin atribución daría números falsos.
- **D3** Venta dentro de 30 días: una venta muy posterior ya no se le atribuye a esa actividad.
- **D4** El aviso de maduración y la tarjeta del Panel dependen de la fecha, no de que alguien lo avise.
- **D5** Fuera de alcance: sugerencias en la Planificación según lo que más vende (spec siguiente); «captados que se
  enfrían» (ya lo cubre la agenda de recontacto); exportar a Excel.

## Por validar con ventas

- Umbrales: 20 captados para «datos suficientes», 7 días para «abandonada», 10 turnos y 20 captados para «esfuerzo
  sin venta», 4 usos y la mitad para «dejando de usarse».

## Nota para Fer

- Va después de 041 (3 migraciones) y 042. Migración `20261201000500_channel_performance.sql`: solo una función nueva
  (sin cambios a funciones existentes). Deshacer: `drop function public.channel_performance(date, date, smallint);`.
