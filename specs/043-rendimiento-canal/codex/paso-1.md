# Encargo para Codex · Spec 043: rendimiento por canal

Reparto: el PM y QA (Claude) definió los criterios y escribió las pruebas; **tú programas**.

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/captacionRiberBulma`, rama `feat/043-rendimiento-canal` (incluye 041 y 042).
- Lee `CLAUDE.md`, `.specify/memory/constitution.md` (rutas pesadas con lazy loading; presupuesto de JS inicial) y
  `specs/043-rendimiento-canal/spec.md` **completa** (definiciones, H1–H5, RF-01 a RF-05, D1–D5).
- Modelos: `supabase/migrations/20261201000400_capture_task.sql` (`data_quality_alerts`: alcance con
  `scoped_branch`), `20261201000200_daily_sales.sql` (`_daily_sales_access`: supervisor con `app_branch()`).
- Se reutiliza: `PageTitle`, `Card` (`@/features/dashboard/charts`), `useBranchScope`, `useBranches`, `laPazDate`,
  `fmtDate`, el selector de período del Panel si es reutilizable (`DashboardPage.tsx`: «Hoy / 7 días / Este mes /
  Rango»; si no se puede extraer limpio, hazlo simple en la página), `useMonthly`/`monthly_goals_progress` (041) para el
  ritmo, el patrón de pestañas de `GoalsPage.tsx` para «Ver por».

## Pruebas que ya existen y hoy fallan (NO las modifiques)

- `supabase/tests/channel_performance_test.sql` (RF-01). La corre QA.
- `tests/unit/performance.test.ts` (RF-02).

Deben seguir pasando: todo `npx vitest run` y las pgTAP de 041/042.

## Qué construir

### A. Migración `supabase/migrations/20261201000500_channel_performance.sql` (ya creada con un comentario)

`public.channel_performance(p_from date, p_to date, p_branch smallint default null) returns jsonb` según RF-01 y las
«Definiciones» de la spec. Sugerencia de armado (CTE):
1. `v_since := public.capture_task_since()`, `v_from := greatest(p_from, v_since)`, `v_today` La Paz; alcance: si
   `app_role() = 'field_supervisor'` y activo → `v_branch := app_branch()` (otra pedida → `forbidden`); si no,
   `is_manager()` y `v_branch := public.scoped_branch(p_branch)`; si no → `forbidden`. Rango al revés →
   `invalid_input` detalle `range`.
2. `people`: por cada tarea de las sucursales del alcance con `work_date` entre `v_from` y `p_to`, una fila por
   persona (`profile_id` y cada elemento de `flyer_ids`) con su peso `1 / count(*) over (partition by persona,
   work_date, shift)` (contando tareas de esa persona en ese día y turno **en cualquier sucursal del alcance**; si
   prefieres, en la misma sucursal: la prueba no distingue, explícalo).
3. `caps`: captaciones `status = 'active'`, `assignment_id` no null, día La Paz de `client_created_at` entre `v_from` y
   `p_to`, unidas a su tarea (sucursal, estrategia, canal, subcanal); `sold_in_window` = venta y `sold_at <=
   client_created_at + interval '30 days'`; `maturing` = sin `sold_in_window` y `client_created_at > now() - interval
   '30 days'`; días a venta = día La Paz de `sold_at` − día de captación (solo las de la ventana).
4. Agrupar por sucursal × estrategia × canal × subcanal (subcanal null es su propio grupo) uniendo tareas y
   captaciones (`full join` por la clave), con `last_used`, `uses_recent` y `uses_previous` calculados sobre todas las
   tareas ≤ `p_to` de esa clave (no solo las del período).
5. `person_shifts` `round(…, 2)`; `median_days_to_sale` con `percentile_cont(0.5)` (numeric) o null.
6. Encabezado «Deshacer»: `drop function public.channel_performance(date, date, smallint);`. Relee la migración.

### B. App (todo nuevo en `src/features/performance/`)

1. `logic.ts` (RF-02) con firmas y textos exactos de las pruebas.
2. `api.ts`: `usePerformance(from, to, branch)` (TanStack Query, `rpc('channel_performance', …)`), tipos.
3. `PerformancePage.tsx` (H1–H3): título «Rendimiento», subtítulo la sucursal; aviso de maduración arriba (fondo de
   aviso del tema) si `!mature`; filtros (período, sucursal si `useBranchScope().canPick`, estrategia
   Todas/Tienda/Calle, «Ver por» Canal/Subcanal/Sucursal —Sucursal solo si ve varias—); bloque «Alertas» con
   `performanceAlerts` (badge «Preliminar» si `!mature`; «Sin alertas» si vacío); tabla de H1.2 con `sortRows`
   (columnas y formatos: Ventas por turno con 2 decimales o «pocos datos», Conversión «15 %», Días a venta, Madurando,
   Última vez dd/mm, Uso «5 → 1 ↓» / «2 → 6 ↑», Cumplimiento «15/20 · 75 %» o «—»). A 360 px: contenedor con scroll
   horizontal y primera columna `sticky left-0` con fondo.
   - «Ritmo»: para roles que no son `field_supervisor`, `monthly_goals_progress` del mes de `to` y la sucursal (o
     todas): `per_day` por sucursal = suma de `daily_target` de sus líneas (null → 0).
4. Ruta lazy `/rendimiento` en `src/app/router.tsx` en un layout que admita `ORG_MANAGE_ROLES` (reutiliza el de
   `/metas` si es posible; no cambies el acceso de otras rutas). Menú en `AppShell.tsx`: «Rendimiento» en `MANAGE_NAV`
   (`MANAGER_ROLES`, después de Metas) y en `FIELD_NAV` para `field_supervisor` (después de Metas). Ícono de
   `react-icons/md` ya usado en el proyecto o `MdInsights`.
5. Panel (RF-05, H4): tarjeta «Rendimiento por canal» (después de «Calidad de los datos»), Últimos 30 días: si
   `!mature`, «En maduración hasta el dd/mm» + enlace «Ver Rendimiento»; si `mature`, hasta 5 alertas (rojas primero)
   o «Sin alertas» + enlace. Que el Panel no cargue el código de la página de Rendimiento (solo `logic.ts` y `api.ts`).

Criterios que QA prueba en el navegador (`gerente`, `enc.verdolago`, `sup.verdolago`, `vol.verdolago`):
1. Encargada: menú «Rendimiento», aviso de maduración con fecha, tabla con los canales de su sucursal ordenada.
2. «Ver por» Subcanal cambia las filas; filtro Calle deja solo Calle.
3. Gerente: «Ver por» Sucursal compara sucursales; sin sucursal elegida ve todas.
4. Supervisor: ve Rendimiento de su sucursal; volantera no tiene el menú.
5. Panel: tarjeta «Rendimiento por canal» con «En maduración hasta…».
6. A 360 px la tabla se desplaza y la primera columna queda fija; sin desborde de la página.

## Límites

- No modifiques pruebas existentes ni otras migraciones.
- Sin dependencias nuevas; sin `config.toml`, `vite.config.ts` ni `.env*`.
- Sin comandos de base de datos, docker, git ni red. Sin commit.
- TypeScript estricto sin `any`; async/await; arrow en callbacks; comentarios en español; código y BD en inglés; UI en
  español. Mismo formato que los archivos vecinos.

## Cómo comprobar

```sh
npx vitest run
npx tsc -b
npx eslint .
```

## Qué entregar

Resumen corto: archivos cambiados, salida de los comandos, dónde se resuelve cada criterio y decisiones propias
(en especial cómo contaste el peso de las tareas por persona).
