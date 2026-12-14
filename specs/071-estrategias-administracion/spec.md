# Spec 071 · Estrategias para Administración (amplía la 061)

- Estado: en desarrollo (2026-12-12). Alcance aprobado por el usuario: «desarrollalo todo», con TDD.
- Rama: `feat/071-estrategias-administracion` · worktree `worktrees/captacion-071` (desde `main` `4cc5b41`).
- Depende de: 061 (`strategy_day`, `channels.org_channel_id`), 060 (`scoped_branches`), 062 (`goal_na`),
  065 (`is_branch_lead`: el supervisor ve su sucursal), 041 (ventas por turno).

## Qué resuelve
La tarjeta «Estrategias del día» de la 061 solo muestra hoy o ayer, sumando todas las sucursales y los dos turnos. Administración
necesita:
- elegir la sucursal en la misma tarjeta, sin subir al selector del Panel;
- ver semana, mes o rango;
- comparar mañana con tarde y comparar sucursales;
- ver la meta, el % cumplido y la conversión;
- saber quién no hizo sus tareas;
- tener subtotales y totales;
- bajar todo a Excel.

## Cómo encaja en el sistema
- **Datos**: `org_assignments` ya guarda `shift`, `goal`, `goal_na`, `result`, `share_result` y `done`.
  `daily_sales` y `daily_sales_channels` ya guardan `shift` (`morning` / `afternoon`). Cada turno guarda solo sus propias ventas.
  Un turno cuenta como cargado cuando tiene filas en `daily_sales`, aunque sean de 0 unidades (igual que en `daily_sales_overview`).
- **Pantalla**: se reemplaza `src/features/dashboard/StrategyDayCard.tsx`. Se reutilizan:
  - `Period` y `periodRange` de `src/features/prospects/search.ts`;
  - `useBranchScope`;
  - `Dialog` de `src/ui`;
  - `newWorkbook` y `addSheet` de `src/features/monitoring/xlsx.ts`, con exceljs cargado bajo demanda.

## Decisiones
- **D1 · «Clientes del sistema» → Tienda › Seguimiento de contactos de la app.** Era lo pendiente de la 061 (su D1).
  Son clientes que ya están en el sistema. Llamadas sigue sin medio propio.
  - Cambia el contrato de la 061: «Clientes del sistema» deja de salir en «Medios sin estrategia».
  - Se ajusta `supabase/tests/strategy_day_test.sql`.
- **D2 · Función nueva `strategy_report` con filas planas** (canal × sucursal × turno). Los totales, subtotales, % y conversión se
  calculan en la app con lógica pura y probada.
  - Motivo: una sola consulta alimenta las tres vistas (Total, Por turno y Por sucursal) y el Excel, sin volver a la base al cambiar
    de vista.
  - `strategy_day` queda igual, sin uso en la pantalla, para volver atrás fácil. Se puede retirar en una spec futura.
- **D3 · Tareas no hechas por demanda.** Se usa una función aparte, `strategy_pending_tasks`, que se llama al tocar «X de Y».
  - Motivo: un mes de tareas no debe viajar en la carga del Panel.
  - Tope de 500 filas, con el total.
- **D4 · Turno sin cargar ≠ 0.** Para cada sucursal y turno se informa cuántos días tenía que cargar y cuántos cargó.
  - Días que tenía que cargar: los días con alguna tarea o venta de esa sucursal, en cualquier turno.
  - Si ninguno de los días se cargó, la celda dice «sin cargar».
  - Si se cargaron algunos, se muestra el número y un aviso «faltan N cargas».
- **D5 · El detalle es uno a la vez**: Total, Por turno o Por sucursal. Las dos aperturas juntas harían una tabla ilegible.
  - «Por sucursal» solo aparece si la tarjeta está en «Todas…».
- **D6 · La sucursal de la tarjeta arranca con la del Panel.** La tarjeta sigue al Panel hasta que la persona elige otra en la tarjeta.
  Desde ese momento la tarjeta manda y no cambia el resto del Panel.
- **D7 · Período propio de la tarjeta.** Opciones: Hoy, Ayer, 7 días, Este mes y Rango, con «Hoy» al abrir, como en la 061.
  Rango máximo: 366 días. No se aceptan días futuros.
- **D8 · Meta = suma de `goal` de las tareas que tienen meta.** Cumplido = captados de esas mismas tareas ÷ meta. Es la regla de
  `goals_for_day.by_channel`. Las tareas «No corresponde» (`goal_na`) no suman meta.
- **D9 · Conversión = ventas ÷ captados**, solo si hay ventas (no nulas) y más de 0 captados. Debajo del total va la nota de
  atribución de la 061.

## Historias
### H1 · Elegir sucursal en la tarjeta (P1)
1. Gerencia, con el Panel en «Todas las sucursales», elige «VERDOLAGO» en la tarjeta. La tarjeta muestra solo Verdolago y el resto
   del Panel no cambia.
2. Después cambia la sucursal del Panel. La tarjeta se queda en Verdolago.
3. Encargada: no ve el selector. Jefa: ve «Todas mis sucursales» y las suyas.

### H2 · Período (P1)
Con «Este mes», la tarjeta suma desde el día 1 hasta hoy. Con «Rango», usa Desde y Hasta. El subtítulo dice el rango (dd/mm a dd/mm).

### H3 · Por turno (P1)
Con «Por turno», cada canal visible abre dos subfilas: Mañana y Tarde, con sus tareas, captados, meta, ventas y conversión.
- Si hoy la tarde todavía no se cargó en ninguna sucursal, las ventas de Tarde dicen «sin cargar».
- Si faltan algunas cargas, se ve el número y «faltan N».

### H4 · Por sucursal (P2)
Con «Todas…» y «Por sucursal», cada canal abre una subfila por sucursal con actividad, ordenadas por nombre.

### H5 · Meta, cumplimiento y conversión (P1)
Columnas: Canal · Tareas · Captados · Meta · Ventas · Conversión · Medio que suma (solo en ≥ 1024 px).
- Tareas: «42 de 61 · 69 %».
- Meta: «80 · 68 %» (meta y % cumplido). Si ninguna tarea tiene meta: «—».
- Conversión: «4 %» o «—».

### H6 · Totales (P1)
- Cada estrategia cierra con la fila «Total CALLE» (o «Total TIENDA»).
- Después de todas, va «Total general».
- Al pie va «Ventas cargadas: N · con estrategia: M · sin medio: K», además de «Medios sin estrategia» y el aviso de cargas faltantes.

### H7 · Quién no cumplió (P1)
Tocar «X de Y» cuando X < Y abre «Tareas no hechas · Canal», con el turno o la sucursal si se tocó una subfila.
- Columnas: Fecha (solo en períodos de más de un día) · Sucursal · Turno · Horario · Persona · Subcanal · Meta.
- Si hay más de 500, dice «Se muestran 500 de N».

### H8 · Excel (P2)
El botón «Excel» baja `estrategias-AAAA-MM-DD_AAAA-MM-DD.xlsx` con cuatro hojas:
1. **Estrategias**: Estrategia, Canal, Tareas, Hechas, % tareas, Meta, Captados con meta, % meta, Captados, Ventas, Conversión.
   Después, Mañana: tareas, hechas, captados y ventas. Luego Tarde: lo mismo. Al final, Medio que suma. Lleva filas de total por
   estrategia y TOTAL al pie. Si un turno está sin cargar, la celda dice «sin cargar».
2. **Por sucursal**: Sucursal, Estrategia, Canal, Tareas, Hechas, Meta, Captados, Ventas, Conversión.
3. **Tareas no hechas**: todas las del período y alcance, con las columnas de H7 más Estrategia y Canal.
4. **Medios sin estrategia**: Medio, Sucursal, Turno, Unidades.

## Requisitos
- **RF-7101 (migración `supabase/migrations/20261220000100_strategy_report.sql`)**: `update public.channels set org_channel_id =`
  (Tienda › Seguimiento de contactos de la app) `where name = 'Clientes del sistema'`. Si el canal no existe, no falla.
- **RF-7102**: `public.strategy_report(p_from date default null, p_to date default null, p_branch smallint default null) returns jsonb`.
  Es `stable security definer`, con `search_path = ''`, y solo la ejecuta `authenticated`.
  - **Permisos**: si `not public.app_is_active() or not public.is_branch_lead()`, devuelve `forbidden`. El alcance sale de
    `public.scoped_branches(p_branch)`.
  - **Fechas**:
    - `p_from` nulo = hoy en La Paz; `p_to` nulo = `p_from`.
    - Devuelve `invalid_input` si `p_to < p_from`, si `p_to - p_from > 366` o si `p_to` es posterior a hoy.
  - **Devuelve**:
    ```json
    {"from":"2026-12-01","to":"2026-12-12",
     "branches":[{"id":5,"name":"VERDOLAGO"}],
     "strategies":[{"id":1,"name":"Calle","channels":[{"id":3,"name":"Negociación","media":[{"id":3,"name":"Negociación"}]}]}],
     "rows":[{"channel_id":3,"branch_id":5,"shift":"morning","tasks":2,"done":1,"goal":20,
              "captures":6,"captures_on_goal":6,"sales":2}],
     "unmapped":[{"id":11,"name":"Convenio","branch_id":7,"shift":"morning","units":1}],
     "loads":[{"branch_id":5,"shift":"morning","total":7,"with_channel":7,"loaded_days":1,"expected_days":1}]}
    ```
  - **`rows`**: una fila por canal de Planificación × sucursal × turno, con tareas en el período o ventas de algún medio del canal.
    - `tasks` = cantidad de tareas.
    - `done` = tareas hechas (`result` o `share_result` no nulos, o `done = true`).
    - `goal` = suma de `goal` no nulos; `null` si ninguna tarea tiene meta.
    - `captures` = suma de `result`; `null` si ninguna tiene número.
    - `captures_on_goal` = suma de `result` de las tareas con `goal` no nulo, con `coalesce` a 0. Es `null` si `goal` es `null`.
    - `sales` = suma de `daily_sales_channels.units` de los medios activos del canal en esa sucursal y turno. Es `null` si el canal
      no tiene medios.
    - Orden: `channel_id`, `branch_id` y luego `shift` (mañana antes que tarde).
  - **`strategies`**: estrategias en orden `sort`, con los canales que aparecen en `rows` o que tienen medios activos.
    - Canales en orden `org_channels.sort`.
    - `media` en orden `sort, name`.
    - No incluye estrategias sin canales.
  - **`branches`**: las sucursales del alcance que aparecen en `rows`, `unmapped` o `loads`, en orden por nombre.
  - **`unmapped`**: medios sin `org_channel_id` con unidades > 0, por sucursal y turno. Orden: `units desc`, `name`, `branch_id`, `shift`.
  - **`loads`**: por cada sucursal con actividad (alguna tarea o fila de `daily_sales` en el período) y por cada turno (`morning` y
    `afternoon`, siempre los dos):
    - `total` = suma de `daily_sales.units`;
    - `with_channel` = suma de `daily_sales_channels.units`;
    - `loaded_days` = días con filas de ese turno en `daily_sales`;
    - `expected_days` = días con alguna tarea o fila de `daily_sales` de esa sucursal, en cualquier turno.
    - Orden: `branch_id`, `shift`.
- **RF-7103**: `public.strategy_pending_tasks(p_from date, p_to date, p_branch smallint default null, p_channel smallint default null,
  p_shift public.shift default null) returns jsonb`. Tiene los mismos permisos, alcance y validación de fechas que RF-7102.
  - Devuelve `{"total":N,"rows":[...]}`, con un tope de 500 filas.
  - Incluye las tareas **no hechas** del período y del alcance, filtradas por canal y turno si se dan.
  - Cada fila: `id`, `work_date`, `branch_id`, `branch`, `shift`, `start_time` y `end_time` (`HH24:MI` o `null`), `person`, `strategy`,
    `channel_id`, `channel`, `subchannel` y `goal`.
  - Orden: `work_date`, nombre de sucursal, `shift`, `start_time` (los nulos al final) y `person`.
- **RF-7104 · Lógica pura** en `src/features/dashboard/strategyReport.ts`, con pruebas en `tests/unit/strategyReport071.test.ts`:
  - `buildReport(data, detail: 'total' | 'shift' | 'branch')` arma las estrategias, con sus filas visibles, subfilas, subtotal,
    total general, apoyo, ventas y avisos.
    - **Visible**: la regla de la 061, evaluada sobre el total del canal. Un canal es visible si tiene medios y (tareas > 0 o
      ventas > 0), o si no tiene medios y tiene captados no nulos.
    - **Apoyo**: los canales no visibles con tareas > 0.
  - **Métricas**: `tasksPct`, `goalPct` y `conversion`, redondeadas a entero. Son `null` cuando el divisor es 0 o `null`. Las sumas de
    nulos dan `null`; un nulo mezclado con números se ignora.
  - **Estado de ventas de una subfila de turno o de sucursal**:
    - `'not_loaded'` si `loaded_days = 0` en todos sus `loads` con `expected_days > 0`;
    - `pending = Σ(expected_days − loaded_days)` si es mayor que 0.
  - **Textos**: `tasksCell` («42 de 61 · 69 %», o «0»), `goalCell` («80 · 68 %», o «—»), `salesCell` («sin cargar», «5 · faltan 2»,
    «—» o el número), `pctText` y `rangeLabel(from, to)` («Hoy 12/12», «11/12», «01/12 a 12/12»).
  - `salesFooter` («Ventas cargadas: 20 · con estrategia: 12 · sin medio: 2») y `loadNotice` («Faltan 3 cargas de ventas: tarde 2 ·
    mañana 1», o `null`).
- **RF-7105 · Pantalla**: `StrategyDayCard.tsx` pasa a llamarse «Estrategias» y se ubica en el mismo lugar del Panel. Cumple H1–H8.
  - **Hooks**: `useStrategyReport(from, to, branch)` y `useStrategyPending(...)`, solo cuando se abre el diálogo.
  - **Celular de 360 px**: sin desbordes; la tabla se desplaza dentro de la tarjeta.
  - **Accesibilidad**: «X de Y» es un botón con `aria-label`. Los controles de período y detalle son grupos con `aria-pressed`.
  - **Columnas alineadas**: todas las tablas de la tarjeta usan los mismos anchos, para que cada columna quede una debajo de la otra (corrección de QA 2026-12-14).
  - Sin modo noche: la app no lo tiene (se quitó este punto en QA 2026-12-14).
- **RF-7106 · Excel**: `src/features/dashboard/exportStrategies.ts`. Usa `newWorkbook` y `addSheet`. Sin dependencias nuevas.

## Criterios de aceptación
1. La sucursal se elige en la tarjeta, arranca con la del Panel y no cambia el resto del Panel.
2. Hoy, Ayer, 7 días, Este mes y Rango funcionan. Un día futuro, o un rango de más de 366 días, da `invalid_input`.
3. «Por turno» separa mañana y tarde, y su suma es igual al total.
4. La tarde sin cargar dice «sin cargar», nunca 0.
5. «Por sucursal» separa por sucursal, y su suma es igual al total.
6. Meta y % cumplido siguen D8; las tareas «No corresponde» no suman meta.
7. La conversión sigue D9.
8. Hay subtotal por estrategia y total general, con el pie de ventas cargadas.
9. Al tocar «X de Y» se ve la lista de tareas no hechas, con persona, sucursal, turno y horario.
10. El Excel baja con 4 hojas y columnas de mañana y tarde.
11. Permisos como la 061 con la 065: gerencia, todas; jefa, las suyas (una ajena da `forbidden`); encargada y supervisor, la suya;
    auxiliar y volantera, `forbidden`.
12. «Clientes del sistema» suma a Seguimiento de contactos de la app.

## Pruebas
- pgTAP: `supabase/tests/strategy_report_test.sql` (nueva). Se ajusta `strategy_day_test.sql` por D1.
- Vitest: `tests/unit/strategyReport071.test.ts`.
- Navegador: `specs/071-estrategias-administracion/qa/qa071.cjs` con gerencia, jefe.ventas y enc.verdolago, a 360 px y 1440 px.

## Fuera de alcance (después)
- Costo de volanteras por captado y por venta (pago de las salidas, spec 045).
- Retirar `strategy_day`.

## Por validar con gerencia (Maya)
- D1: «Clientes del sistema» con Seguimiento de contactos de la app.
- Si la conversión ayuda o confunde, porque las ventas pueden venir de captados de días anteriores.
