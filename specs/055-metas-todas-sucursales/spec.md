# Especificación: Metas · Ventas del día de todas las sucursales

**Rama**: `feat/055-metas-todas-sucursales` · **Creada**: 2026-12-08 · **Estado**: Implementada 2026-12-08 (local, sin push). Evidencia: pgTAP `daily_sales_overview_test.sql` 25/25 y las 4 suites de ventas anteriores en verde; Vitest 763/763; tsc y lint 0 errores; QA navegador 43/43 + filtro desde el título (gerente, Sistemas, jefe de ventas, encargada, supervisor, 360 px).

**Origen**: pedido del usuario (gerencia) el 2026-12-08: en Metas hay que elegir una sucursal y no se pueden ver
todas a la vez. Diseño aprobado: https://claude.ai/artifact/V2H3mofcaqTNrUE41zp76d (artboard 1 «Ventas del día con
Todas las sucursales» y artboard 2 «El selector abierto»). Extiende la spec 041 (ventas del día cargadas a mano).

## Qué resuelve

Gerencia, Sistemas y el jefe de ventas quieren revisar de un vistazo cómo va el día en todas sus sucursales:
quién no cargó las ventas de la mañana o de la tarde, cuánto vendió cada una por línea y cuánto lleva de su meta.
Hoy tienen que abrir sucursal por sucursal.

## Cómo encaja en el sistema

- Pantalla `/metas` (`src/features/goals/GoalsPage.tsx`), pestaña «Ventas del día» (`DailySalesTab.tsx`).
- Datos: tabla `daily_sales` (spec 041; el «día completo» guarda todo en la mañana y la tarde en cero con
  `full_day = true`), meta del día = `daily_goal_overrides.sales` del día o, si no hay ajuste, `daily_goal_base.sales`
  (misma regla que `daily_sales_get.day_goal`).
- Permisos: `manages_branch(b)` ya resuelve gerente/Sistemas (todas) y jefe de ventas (`profile_branches`).
- Se reutiliza sin cambiarlo: `goalProgress`, `SALES_LINES`, `SALES_LINE_NAME`, `Card`, `ColumnFilter`,
  `useBranchScope`, `branchOptions`.
- **No se toca**: la carga de ventas (`daily_sales_save*`, `SalesDialog`), la vista de una sucursal, la pestaña
  Diarias, la pestaña Mensuales para gerencia, el supervisor y la encargada.

## Decisiones

- **D1 · Solo lectura.** Con «Todas» no hay «Registrar ventas»: una venta siempre es de una sucursal. En su lugar va el
  aviso «Para registrar ventas, elige una sucursal o haz clic en su fila.»
- **D2 · Una fila por sucursal, no solo la suma.** Lo que gerencia necesita ver es qué tienda no cargó; un total solo
  lo esconde.
- **D3 · Quién la ve.** Gerente y Sistemas: todas las sucursales activas («Todas las sucursales»). Jefe de ventas:
  solo las suyas («Todas mis sucursales»), decisión del usuario el 2026-12-08. Encargada y supervisor: sin cambios.
- **D4 · Se entra viendo «Todas».** Gerente, Sistemas y jefe de ventas abren Metas › Ventas del día con «Todas»
  elegido.
- **D5 · Diarias sigue pidiendo una sucursal**, porque ahí se configura la meta. Con «Todas» elegido muestra
  «Elige una sucursal para ver y poner sus metas diarias.» (como hoy).
- **D6 · Mensuales no cambia.** Gerencia sigue teniendo «Todas las sucursales». Para el jefe de ventas «Todas mis
  sucursales» no aplica en Mensuales: ahí sigue viendo la primera de sus sucursales, como hoy.
- **D7 · Clic en la sucursal abre esa sucursal** en la misma pestaña y **el mismo día** elegido (el día pasa a vivir
  en `GoalsPage`, compartido entre «Todas» y una sucursal).
- **D8 · Avance total = vendido de todas ÷ suma de las metas** de las sucursales que tienen meta; misma regla que
  `goals_for_day` sin sucursal. Sin ninguna meta: «Sin meta del día». Sucursal sin meta: Meta «—», Avance «—».
- **D9 · Día completo.** Si la sucursal cargó el día completo, Mañana dice «Cargado» y Tarde dice «Día completo»;
  cuenta como completa.
- **D10 · Orden**: el mismo del selector (por número de sucursal). Ordenable por Total y Avance desde el título.

## Vocabulario

- **Completa**: cargó mañana y tarde (o el día completo). **A medias**: solo una. **Sin cargar**: ninguna.

## Historias

### H1 · Ver todas las sucursales en Ventas del día (P1)

1. **Dado** el gerente en Metas, **cuando** abre la página, **entonces** el selector dice «Todas las sucursales», el
   subtítulo dice «Todas las sucursales» y se ve la tabla con una fila por sucursal activa.
2. **Dado** una sucursal que cargó la mañana con Celulares 3 crédito y Electrodomésticos 2 contado y la tarde con
   Electro menor 1 crédito y meta 10, **entonces** su fila dice Mañana «Cargado», Tarde «Cargado», Celulares 3,
   Electrodom. 2, E. menor 1, Total 6, Meta 10, Avance 60 %.
3. **Dado** una sucursal sin nada cargado ni meta, **entonces** su fila dice «Sin cargar» en Mañana y Tarde, ceros,
   Meta «—» y Avance «—».
4. **Dado** una sucursal con día completo, **entonces** Tarde dice «Día completo» y cuenta como completa.
5. La fila «Total» suma Celulares, Electrodom., E. menor, Total y Meta, y su Avance sigue D8.
6. **Permisos**: la encargada, el supervisor y el auxiliar no ven la opción «Todas» y la base les responde
   `forbidden`.
7. **Error**: un día futuro se rechaza con `invalid_input`; el campo Día no deja elegir después de hoy.

### H2 · Tarjetas de resumen (P1)

1. «Cargaron completo»: «N de M» y debajo «X a medias · Y sin cargar».
2. «Ventas del día»: el total y debajo «Celulares a · Electrodomésticos b · Electro menor c».
3. «Meta del día»: el porcentaje (D8) con barra de progreso; sin metas, «Sin meta del día».
4. Las tarjetas cuentan **todas** las sucursales del alcance, no solo las filtradas.

### H3 · Ir a una sucursal (P1)

1. **Dado** «Todas» el día 05/12, **cuando** hace clic en «RURRE», **entonces** el selector pasa a RURRE, se ve la
   vista de siempre del 05/12 y, si puede editar ese día, el botón «Registrar ventas».
2. **Cuando** vuelve a elegir «Todas» en el selector, **entonces** regresa a la tabla del mismo día.

### H4 · Jefe de ventas (P1)

1. **Dado** el jefe de ventas con Verdolago y Trinidad, **cuando** abre Metas, **entonces** el selector dice
   «Todas mis sucursales» y la tabla tiene solo esas dos filas (y las tarjetas dicen «… de 2»).
2. En Mensuales no aparece «Todas mis sucursales» (D6).

### H5 · Filtros de la tabla (P2; regla del usuario: toda tabla lleva filtros)

1. Columna Sucursal: buscador por nombre (sin distinguir mayúsculas ni tildes).
2. Columna «Estado» de carga: casillas Completa / A medias / Sin cargar (en el título de Mañana/Tarde o en una
   columna propia «Estado»; la implementación elige y lo dice).
3. Total y Avance: orden ascendente/descendente desde el título.
4. Línea «Filtros: … ✕ · Limpiar todo» cuando hay alguno; los filtros viven en la URL (`q`, `estado`, `orden`).
5. Si el filtro deja la tabla vacía: «Ninguna sucursal coincide con los filtros.»

## Requisitos

- **RF-5501**: `public.daily_sales_overview(p_day date) returns jsonb`, `stable security definer`,
  `search_path = ''`; `revoke` de `public, anon` y `grant execute` a `authenticated`.
  - Permiso: usuario activo con rol `general_manager`, `admin` o `sales_lead`; si no, `raise exception 'forbidden'`.
  - `p_day` nulo = hoy en `America/La_Paz`; mayor que hoy: `raise exception 'invalid_input' using detail = 'day'`.
  - Devuelve `{ "day": date, "branches": [ … ] }` con una entrada por sucursal **activa** con
    `manages_branch(id)`, ordenadas por `branch_id`:
    `{ branch_id, branch_name, morning bool, afternoon bool, full_day bool,
       lines: { phones: {credit, cash}, appliances: {credit, cash}, small_appliances: {credit, cash} },
       total int, day_goal int|null }`.
  - `morning`/`afternoon` = existe alguna fila de `daily_sales` de ese turno ese día; `full_day` = alguna fila con
    `full_day`; `lines` y `total` suman ambos turnos (ceros si no hay nada); `day_goal` con la regla de
    `daily_sales_get`.
  - `total` de una sucursal = `shifts.morning.total + shifts.afternoon.total` de `daily_sales_get` (paridad).
- **RF-5502**: Lógica pura en `src/features/goals/overview.ts` (pruebas en `tests/unit/salesOverview.test.ts`):
  `loadStatus`, `shiftLabel`, `branchProgress`, `overviewSummary`, `filterOverview`, `sortOverview`,
  `parseOverviewFilters`.
- **RF-5503**: `useDailySalesOverview(day, enabled)` en `api.ts`, clave `['goals', 'daily-sales-overview', day]`
  (la invalida `useGoalMutation`, que invalida `['goals']`).
- **RF-5504**: `useBranchScope` expone `salesAll` también para el jefe de ventas en Ventas del día y la etiqueta
  `allLabel` («Todas las sucursales» / «Todas mis sucursales»). `allowAll` y `fallback` conservan su comportamiento; Mensuales mantiene su regla (D6).
- **RF-5505**: Pantalla según H1–H5. A 360 px la tabla se desplaza dentro de su caja y la página no desborda.

## Criterios de éxito

- Cada escenario tiene una prueba de base, una de lógica o una comprobación de QA en el navegador.
- Gerencia sabe en menos de 10 segundos qué sucursal no cargó hoy, sin cambiar de sucursal.
- Ninguna prueba existente deja de pasar (`daily_sales_test.sql`, `sales_goals_test.sql`,
  `daily_sales_order_test.sql`, `tests/unit/salesGoal.test.ts`).

## Fuera de alcance (después)

- «Todas» en la pestaña Diarias (tabla de metas por sucursal, solo lectura).
- Acumulado del mes por sucursal en la vista «Todas».
- Excel de la vista «Todas».

## Por validar con gerencia

- Si prefieren que las sucursales sin cargar salgan primero por defecto.

## Nota para Fer

- Migración nueva: `supabase/migrations/20261208000100_daily_sales_overview.sql` (solo crea
  `public.daily_sales_overview(date)`; no toca tablas). Aplicar sola, sin `db push` (historial con huecos).
- Archivos compartidos tocados: `src/app/router.tsx` (búsqueda `q`/`estado`/`orden` en `/metas`),
  `src/features/auth/useBranchScope.ts` (`salesAll`, `allLabel`; lo demás igual).
- Sin variables de entorno nuevas.
- Verificar: `select jsonb_array_length(public.daily_sales_overview(null) -> 'branches')` como gerente; en la app,
  Metas abre con «Todas las sucursales».
- Volver atrás: revertir el commit y `drop function public.daily_sales_overview(date);`.
- Riesgo: ninguno nuevo de escritura; la función es solo lectura y filtra con `manages_branch`.
