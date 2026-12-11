# Spec 060 · Ventas oficiales en el Panel

- Estado: implementada en local 2026-12-10 (QA en verde; falta subir a producción). Aprobada por el usuario el 2026-12-10 (plan y prototipo
  https://claude.ai/artifact/MABUJ6QcC7rGWAbHan5KMZ).
- Depende de: 041 (ventas cargadas), 057/059 (medio por venta, obligatorio desde el 2026-12-10).
- Sigue: 061 (Estrategias del día).

## Por qué

En el Panel conviven dos «ventas» que no coinciden (1–10/12: 482 cargadas contra 79 marcadas). El usuario decidió que
**las ventas cargadas (`daily_sales`) son las oficiales**. Además, la gerencia (Maya) y las jefas de ventas no ven de qué
medio salieron las ventas, y las jefas no pueden ver «Todas mis sucursales» en el Panel.

## Decisiones

- **D1 · El número «Ventas» del Panel = ventas cargadas** del período. Las marcadas quedan como dato secundario,
  rotulado «Marcadas en fichas».
- **D2 · «Ventas por medio» cuenta desde el 2026-12-10**, cuando el medio pasó a ser obligatorio. Antes de esa fecha el
  dato está incompleto y deformaría la foto.
- **D3 · Las jefas de ventas ven «Todas mis sucursales» en el Panel**, y es lo que se abre por defecto (igual que la
  gerencia con «Todas las sucursales»).
- **D4 · Helper nuevo `scoped_branches`** en lugar de cambiar `scoped_branch`, que usan otras pantallas. En las 6
  funciones del Panel, «sin sucursal» para una jefa pasa a significar **todas las suyas** (antes era la primera). Nunca
  incluye sucursales que no maneja.
- **D5 · Lo que usa ventas marcadas se rotula**: «Rendimiento por canal» y las columnas «Ventas» de «Quién captó» y
  «Auxiliares» dicen «marcadas».

## Base de datos

Migración `supabase/migrations/20261210000200_panel_official_sales.sql`. Sin tablas nuevas. Cuerpos vigentes (producción
= local, verificado 2026-12-10): `specs/060-panel-ventas-oficiales/codex/vigentes.sql`.

- **RF-6001** · `public.scoped_branches(p_requested smallint) returns smallint[]`, `stable security definer`,
  `search_path = ''`, interna (`revoke execute … from public, anon, authenticated`):
  - `branch_manager`: `array[app_branch()]`; si pide otra → `forbidden`.
  - `sales_lead`: `p_requested` nulo → todas sus sucursales (`profile_branches`), ordenadas; sin ninguna → `forbidden`.
    Con `p_requested`: si no la maneja → `forbidden`; si la maneja → `array[p_requested]`.
  - Resto de roles gerenciales: `p_requested` nulo → `null` (todas); si no → `array[p_requested]`.
- **RF-6002** · `dashboard_metrics`, `daily_report`, `goals_for_day`, `data_quality_alerts`, `channel_performance` y
  `monthly_goals_progress` usan `scoped_branches` en lugar de `scoped_branch` y filtran
  `v_branches is null or <sucursal> = any(v_branches)`. Mismas firmas, mismos permisos, mismo resultado para encargada,
  gerencia y jefa con una sucursal elegida. En `channel_performance` el camino del supervisor no cambia.
- **RF-6003** · `dashboard_metrics`:
  - `kpis.sales_loaded` = suma de `daily_sales.units` con `day` entre `from` y `to`, en las sucursales del alcance.
  - `kpis.sales` sigue igual (marcadas).
  - `by_branch` se devuelve cuando el alcance es «todas» (`v_branches` nulo) **o** tiene más de una sucursal, solo con
    las sucursales del alcance (activas), y cada fila suma `sales_loaded`.
- **RF-6004** · Función nueva `public.daily_sales_by_channel(p_from date, p_to date, p_branch smallint default null)
  returns jsonb`, `stable security definer`, `search_path = ''`, solo `authenticated`:
  - Permisos: `app_is_active()` e `is_manager()`; si no → `forbidden`. Alcance con `scoped_branches(p_branch)`.
  - `p_from`/`p_to` nulos o `p_from > p_to` → `invalid_input` (detail `range`).
  - Ventana efectiva: desde `greatest(p_from, date '2026-12-10')` hasta `p_to`.
  - Devuelve `{"since":"2026-12-10","from":<desde efectivo>,"to":p_to,"total":N,"with_channel":N,"unknown":N,
    "rows":[{"id":5,"name":"Facebook","units":3}, …]}`.
    `total` = suma de `daily_sales.units` en la ventana y alcance; `with_channel` = suma de `daily_sales_channels.units`
    en la ventana y alcance; `unknown = greatest(total - with_channel, 0)`; `rows` por medio con `units > 0`, orden
    `units desc, name`.
  - Si `p_to < 2026-12-10` → `total`, `with_channel` y `unknown` en 0 y `rows` vacío.

## Pantalla (`src/features/dashboard/`)

- **H1 · Selector de sucursal**: la jefa ve una primera opción «Todas mis sucursales» (valor vacío), seleccionada al
  abrir; la gerencia sigue con «Todas las sucursales». Con esa opción, todas las tarjetas consultan sin sucursal.
- **H2 · Tarjeta de KPI «Ventas»**: valor `kpis.sales_loaded`; texto chico «cargadas · marcadas en fichas: N»
  (N = `kpis.sales`).
- **H3 · Tarjeta nueva «Ventas por medio»** (debajo de los KPI, antes de «Captaciones por día»), con el mismo período
  y sucursal del Panel:
  - Subtítulo: «Ventas cargadas por el medio que eligió cada sucursal · desde el 10/12».
  - Barras (`HBars`) por medio con `rows`; si `unknown > 0`, una última fila gris «Sin identificar».
  - Debajo: «Con medio: X de Y» (X = `with_channel`, Y = `total`).
  - Sin ventas en la ventana: «Todavía no hay ventas cargadas en este período.»
  - Error: «No se pudo cargar las ventas por medio.» (como las demás tarjetas).
- **H4 · «Por sucursal»**: subtítulo «Ventas cargadas del período · captaciones en el detalle»; barras con
  `sales_loaded` y nota «N captaciones». Se muestra para gerencia y para la jefa con «Todas mis sucursales».
- **H5 · Rótulos**: «Rendimiento por canal» con subtítulo «Ventas de clientes marcados en fichas · últimos 30 días»;
  la columna «Ventas» de «Quién captó» y de «Auxiliares» pasa a «Ventas marcadas».
- **H6** · Celular de 360 px sin desbordes; modo noche legible.

## Criterios de aceptación

1. La gerencia ve «Ventas» = suma de ventas cargadas del período en todas las sucursales.
2. La jefa abre el Panel en «Todas mis sucursales» y ve la suma de sus sucursales, nunca la de otras.
3. La jefa elige una de sus sucursales y ve solo esa; pedir una ajena da `forbidden`.
4. La encargada ve solo su sucursal (sin cambios).
5. «Ventas por medio» muestra los medios de la ventana desde el 10/12, «Sin identificar» si hay, y «Con medio: X de Y».
6. Debajo de «Ventas» se lee «marcadas en fichas: N».
7. «Por sucursal» muestra ventas cargadas por sucursal (gerencia y jefa con todas).
8. Rótulos de D5.
9. Auxiliar, supervisor o volantera no pueden consultar `daily_sales_by_channel` (`forbidden`).
10. Lo demás del Panel no cambia.

## Pruebas

- pgTAP nueva: `supabase/tests/panel_official_sales_test.sql`.
- Deben seguir pasando todas las pruebas de base existentes (línea base local: 9 archivos que ya fallaban por datos).
- Navegador: script de QA de Claude (gerente, jefe.ventas y enc.verdolago; 360 px y modo noche).
