# Encargo para Codex · Specs 060 (ventas oficiales en el Panel) y 061 (estrategias del día)

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-060`, rama `feat/060-panel-ventas-oficiales`.
- Lee `CLAUDE.md`, `.specify/memory/constitution.md`, `specs/060-panel-ventas-oficiales/spec.md` y
  `specs/061-estrategias-del-dia/spec.md` **completas** (textos exactos, RF, H, D).
- Cuerpos vigentes de las funciones que vas a cambiar (producción = local, verificado hoy):
  `specs/060-panel-ventas-oficiales/codex/vigentes.sql`. Parte de **estos** cuerpos, no de migraciones viejas
  (los archivos de migración anteriores no coinciden con lo vigente).
- No tienes Docker: no corras la base. Yo (QA) aplico las migraciones y corro pgTAP.

## Pruebas que ya existen y hoy fallan

- `supabase/tests/panel_official_sales_test.sql` (pgTAP, 40): spec 060.
- `supabase/tests/strategy_day_test.sql` (pgTAP, 22): spec 061.
- `tests/unit/officialSales060.test.ts` (Vitest): lógica pura en un archivo nuevo
  `src/features/dashboard/officialSales.ts` (`salesByChannelBars`, `coverageText`, `tasksText`, `unmappedText`,
  `mediaText`, `strategyDayOptions` y el tipo `SalesByChannel`). Úsalas en la pantalla.

Lee las pruebas: fijan los números, el orden de los arreglos y las claves exactas del JSON.

## Qué construir

### 1 · Migración `supabase/migrations/20261210000200_panel_official_sales.sql` (060)

- `public.scoped_branches(p_requested smallint) returns smallint[]` según RF-6001 (modelo: `scoped_branch` en
  vigentes.sql; no cambies `scoped_branch`). `revoke execute … from public, anon, authenticated`.
- `create or replace` de `dashboard_metrics`, `daily_report`, `goals_for_day`, `data_quality_alerts`,
  `channel_performance` y `monthly_goals_progress` con `v_branches smallint[] := public.scoped_branches(...)` y filtros
  `(v_branches is null or x.branch_id = any(v_branches))`. Mismas firmas, mismo `security definer` y `search_path = ''`,
  mismos `grant`. Lo demás de cada cuerpo, igual.
  - **Cuidado en `goals_for_day`**: hoy llama `public.day_actuals(v_branch, v_day)` con una sola sucursal; con nulo
    suma todas. Para una jefa con varias, los `actuals` deben sumar **solo** sus sucursales (suma por sucursal de
    `eff`, o la forma que prefieras), y para gerencia sin sucursal deben quedar igual que hoy. La prueba compara
    contactos de la jefa con la suma de Verdolago + Trinidad.
  - `channel_performance`: el camino del `field_supervisor` no cambia.
- `dashboard_metrics`: `kpis.sales_loaded` y `by_branch` según RF-6003 (by_branch también cuando `v_branches` tiene más
  de una sucursal, solo con esas; cada fila suma `sales_loaded`; se conservan `name`, `captures` y `sales`).
- `public.daily_sales_by_channel(p_from date, p_to date, p_branch smallint default null) returns jsonb` según RF-6004.
  `grant execute … to authenticated` solamente.

### 2 · Migración `supabase/migrations/20261210000300_strategy_day.sql` (061)

- RF-6101: columna `channels.org_channel_id` + índice + carga por nombres (join con `org_strategies.name` y
  `org_channels.name`; tolerante si no existe un nombre).
- RF-6102: `public.strategy_day(p_day date default null, p_branch smallint default null) returns jsonb`. Usa
  `public.scoped_branches`. `grant execute … to authenticated` solamente.

### 3 · Pantalla (`src/features/dashboard/`)

- `api.ts`: tipos (`Metrics.kpis.sales_loaded`, `by_branch[].sales_loaded`) y hooks `useSalesByChannel(from, to, branch)`
  y `useStrategyDay(day, branch)` con el mismo patrón que `useDataQuality` (`toAppError`).
- `DashboardPage.tsx`:
  - **Selector (060 H1)**: la jefa (`sales_lead`) ve primero «Todas mis sucursales» (`scope.allLabel`) y es lo que se
    abre; elegirla manda sucursal vacía a **todas** las tarjetas. Gerencia, igual que hoy. Encargada, sin selector.
    No cambies `useBranchScope` (otras pantallas usan `fallback`): resuélvelo en el Panel (por ejemplo, con
    `scope.salesAll` y sin usar `fallback` aquí). El subtítulo de la página muestra «Todas mis sucursales» en ese caso.
  - KPI «Ventas» (060 H2), tarjeta «Ventas por medio» (060 H3), «Por sucursal» (060 H4) y rótulos (060 H5), con los
    textos exactos de la spec.
  - Tarjeta «Estrategias del día» (061 H1) después de «Ventas por medio»: selector Hoy / Ayer (botones con
    `aria-pressed`, como el del período), una tabla por estrategia, «Medio que suma» solo en `lg:` (≥ 1024 px), fila
    «Tareas de apoyo · N canales», «Medios sin estrategia: …» y la nota final. Los textos, exactos de la spec.
  - Si el archivo crece mucho, saca las dos tarjetas nuevas a componentes propios en la misma carpeta
    (`SalesByChannelCard.tsx`, `StrategyDayCard.tsx`).
- Reutiliza `Card`, `HBars` (usa `muted={['Sin identificar']}`) y el estilo de las tablas que ya existen en el Panel.
  A 360 px nada debe desbordar la página: las tablas anchas van en un contenedor con `overflow-x-auto`. Modo noche:
  usa las mismas clases de color que las tarjetas vecinas.

## Límites

- No modifiques pruebas ni migraciones anteriores.
- No cambies `scoped_branch`, `useBranchScope`, ni otras pantallas fuera de `src/features/dashboard`.
- Sin dependencias nuevas. Sin `config.toml` ni `.env*`. Sin commit ni push.
- TypeScript estricto, sin `any`. Mismo formato que los archivos vecinos. Código y BD en inglés; textos en español.
- Al terminar corre `pnpm typecheck`, `pnpm lint` y `pnpm test`, y dime el resultado y la lista de archivos que tocaste.
