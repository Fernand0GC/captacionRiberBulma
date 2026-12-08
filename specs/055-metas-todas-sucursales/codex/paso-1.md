# Encargo para Codex · Spec 055: Metas › Ventas del día de todas las sucursales

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-055`, rama `feat/055-metas-todas-sucursales`.
- Lee `CLAUDE.md`, `.specify/memory/constitution.md` y `specs/055-metas-todas-sucursales/spec.md` completa
  (decisiones D1–D10, historias H1–H5, requisitos RF-5501–RF-5505).
- Diseño aprobado por el usuario (referencia visual, no copiar estilos: usa los componentes del proyecto):
  tres tarjetas arriba, tabla con columnas Sucursal · Mañana · Tarde · Celulares · Electrodom. · E. menor · Total ·
  Meta · Avance y fila Total; «Mañana»/«Tarde» como insignias («Cargado» neutra/verde, «Sin cargar» naranja,
  «Día completo»); la sucursal es un botón con aspecto de enlace.
- Modelos a seguir:
  - Base: `supabase/migrations/20261201000300_sales_goals_management.sql` (`daily_sales_get`, regla de `day_goal`) y
    `20261201000200_daily_sales.sql` (`_daily_sales_access`, `full_day`). Permisos con `public.manages_branch(b)`,
    `public.app_is_active()`, `public.app_role()`.
  - Pantalla: `src/features/goals/GoalsPage.tsx`, `DailySalesTab.tsx` (tarjetas `Card`, barra de progreso con
    `role="progressbar"`).
  - Filtros por columna en la URL: `src/features/referrals/ContactsSection.tsx` con `src/ui/ColumnFilter.tsx`
    (`ColumnFilter`, `FilterOptions`) y la ruta `/metas` en `src/app/router.tsx` (agrega ahí la validación de los
    parámetros de búsqueda `q`, `estado`, `orden` si el router lo necesita, como en las rutas que ya los tienen).
- Se reutiliza **sin modificarlo**: `goalProgress`, `SALES_LINES`, `SALES_LINE_NAME`, `SALES_LINE_LABEL`
  (`sales.ts`), `Card` (`@/features/dashboard/charts`), `ColumnFilter`, `normalizeText` (`@/lib/search`),
  `laPazDate`, `SalesDialog`, `daily_sales_get`, `daily_sales_save*`.

## Pruebas que ya existen y hoy fallan

- `supabase/tests/daily_sales_overview_test.sql`: contrato de `daily_sales_overview(date)` (25 casos).
- `tests/unit/salesOverview.test.ts`: lógica pura de `src/features/goals/overview.ts`. Los nombres y formas exactos de
  las funciones y tipos salen de esa prueba (`OverviewBranch`, `loadStatus`, `shiftLabel`, `branchProgress`,
  `overviewSummary`, `parseOverviewFilters`, `filterOverview`, `sortOverview`).

Deben seguir pasando: `supabase/tests/daily_sales_test.sql`, `sales_goals_test.sql`, `daily_sales_order_test.sql`,
`sales_lead_test.sql` y toda la suite de Vitest.

## Qué construir

1. **Migración `supabase/migrations/20261208000100_daily_sales_overview.sql`** (ya creada, solo con un comentario;
   consérvalo): `public.daily_sales_overview(p_day date) returns jsonb` exactamente como RF-5501:
   `language plpgsql stable security definer set search_path = ''`; `forbidden` si no es usuario activo con rol
   `general_manager`, `admin` o `sales_lead`; `p_day` nulo = hoy en `America/La_Paz`; futuro →
   `raise exception 'invalid_input' using detail = 'day'`; sucursales `active` con `manages_branch(id)`, orden por
   `id`; `lines` siempre con las tres líneas y `credit`/`cash` (ceros si no hay filas); `day_goal` = ajuste del día si
   existe, si no la base (igual que `daily_sales_get`); `branches` = `[]` si no hay ninguna. Una sola consulta con
   agregados (nada de un bucle por sucursal). `revoke execute … from public, anon;` y
   `grant execute … to authenticated;`. Comentarios en español, como las migraciones vecinas.
2. **Dominio** `src/features/goals/overview.ts`: lo que pide la prueba de lógica. `parseOverviewFilters` recibe
   `URLSearchParams`; en `estado` solo valen `complete`, `partial`, `none`; `orden` = `total`, `-total`, `avance`,
   `-avance` (con `-` = descendente). Exporta también un `toOverviewSearch(filters)` (o equivalente) para escribir la
   URL, si te hace falta.
3. **Datos** `src/features/goals/api.ts`: tipo `DailySalesOverview = { day: string; branches: OverviewBranch[] }` y
   `useDailySalesOverview(day: string, enabled: boolean)` con clave `['goals', 'daily-sales-overview', day]`.
4. **Alcance** `src/features/auth/useBranchScope.ts`: además de lo que ya devuelve, `salesAll: boolean`
   (gerente, Sistemas y jefe de ventas pueden elegir «Todas» en Ventas del día) y
   `allLabel: 'Todas las sucursales' | 'Todas mis sucursales'` (la segunda para el jefe de ventas). No cambies
   `allowAll` ni `fallback`: Mensuales y Diarias los siguen usando (D5, D6). Revisa los otros usos del hook en `src`
   para que nada más cambie.
5. **Pantallas**. Nuevo componente `src/features/goals/AllBranchesSalesTab.tsx` y cambios en `GoalsPage.tsx`:
   1. La selección de sucursal pasa a ser `number | 'all'`. Gerente, Sistemas y jefe de ventas entran con `'all'`
      (D4). Encargada y supervisor: igual que hoy, sin selector.
   2. Selector: en Ventas del día la opción vacía dice `allLabel` («Todas las sucursales» / «Todas mis sucursales»);
      en Mensuales, «Todas las sucursales» solo para gerente/Sistemas (como hoy); para el jefe en Mensuales con
      `'all'` se usa `fallback` y el selector muestra esa sucursal (D6); en Diarias con `'all'`: «Elegir sucursal…» y
      el mensaje de hoy «Elige una sucursal para ver y poner sus metas diarias.» (D5).
   3. Subtítulo de la página: el nombre de la sucursal o `allLabel`.
   4. El estado `day` sube a `GoalsPage` y se pasa a `DailySalesTab` y a `AllBranchesSalesTab` (D7). El campo Día de
      la vista «Todas» es igual al de la vista de una sucursal (`type="date"`, `max` = hoy).
   5. Vista «Todas»: en lugar del botón «Registrar ventas», el aviso exacto
      «Para registrar ventas, elige una sucursal o haz clic en su fila.» (D1).
   6. Tres tarjetas (H2), calculadas con `overviewSummary` sobre **todas** las filas (no las filtradas):
      «Cargaron completo» → «N de M» y debajo «X a medias · Y sin cargar»; «Ventas del día» → total y debajo
      «Celulares a · Electrodomésticos b · Electro menor c» (`SALES_LINE_NAME`); «Meta del día» → «P %» con
      barra (`role="progressbar"`, `aria-label="Avance de ventas de todas las sucursales"`), o «Sin meta del día».
   7. Tabla (H1): columnas «Sucursal», «Mañana», «Tarde», «Celulares», «Electrodom.», «E. menor», «Total», «Meta»,
      «Avance». Línea = crédito + contado. Meta y Avance «—» sin meta. Fila «Total» al pie (`tfoot`) con las sumas
      de **las filas visibles** y su avance por D8. La celda Sucursal es un `<button>` con el nombre: al hacer clic
      cambia la selección a esa sucursal, sin cambiar pestaña ni día (H3). Tabla dentro de `overflow-x-auto`.
   8. Filtros (H5) con `ColumnFilter` en los títulos: Sucursal (buscador), «Mañana»/«Tarde» o una columna
      «Estado» con casillas Completa / A medias / Sin cargar (elige y dilo), orden en Total y Avance. Línea
      «Filtros: … ✕ · Limpiar todo» cuando hay alguno, como en las tablas que ya la tienen. Filtros en la URL
      (`q`, `estado`, `orden`). Sin coincidencias: «Ninguna sucursal coincide con los filtros.»
   9. Cargando: «Cargando…»; error: el mensaje con `role="alert"`, como `DailySalesTab`.
   10. Celular de 360 px: la página no desborda (la tabla se desplaza dentro de su caja; las tarjetas se apilan).

## Límites

- No modifiques pruebas existentes ni migraciones anteriores.
- No cambies `daily_sales_get`, `daily_sales_save*`, `SalesDialog`, la vista de una sucursal (salvo recibir `day`
  por props), Diarias ni Mensuales para gerencia.
- Sin dependencias nuevas. Sin `config.toml` ni `.env*`. Sin commit ni push.
- TypeScript estricto, sin `any`; async/await; mismo formato que los archivos vecinos, sin líneas de JSX kilométricas.

## Cómo comprobar

No tienes Docker: QA corre la base y el navegador.

```sh
corepack pnpm exec vitest run
corepack pnpm typecheck
corepack pnpm lint
```

Antes de entregar, relee la migración completa buscando líneas cortadas o paréntesis sin cerrar.

## Qué entregar

Un resumen corto con: archivos cambiados; salida de los comandos; dónde se resuelve cada criterio (5.1–5.10);
decisiones propias (por ejemplo, cómo quedó el filtro de estado).
