# Encargo para Codex · Spec 041 paso 3: la meta de ventas la pone gerencia; meta del día y % de avance

Reparto: el PM y QA (Claude) definió los criterios y escribió las pruebas; **tú programas**.

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/captacionRiberBulma`, rama `feat/041-ventas-manuales` (pasos 1 y 2 hechos).
- Lee `specs/041-ventas-manuales/spec.md`, sección «Paso 3» completa (H9–H11, RF-17 a RF-23, D11–D13).
- Fuente de verdad de las funciones a reemplazar: `specs/041-ventas-manuales/codex/vigentes-paso-3.sql` (cuerpos
  vigentes de `goals_for_day`, `set_daily_base`, `set_daily_override`, `set_monthly_goal`). Copia cada cuerpo **tal
  cual** y cambia solo lo pedido. `daily_sales_get` está en `20261201000200_daily_sales.sql` (cópiala de ahí).
- Modelo de estilo: `20261201000200_daily_sales.sql`.

## Pruebas que ya existen y hoy fallan (NO las modifiques)

- `supabase/tests/sales_goals_test.sql` (RF-17 a RF-22). La corre QA.
- `tests/unit/salesGoal.test.ts` (RF-23).

Deben seguir pasando: `daily_sales_test.sql`, `daily_sales_order_test.sql`, `goals_test.sql`,
`goals_from_plan_test.sql`, `goals_plan_breakdown_test.sql`, `sales_lead_test.sql` y todo `npx vitest run`.

## Qué construir

### A. Migración `supabase/migrations/20261201000300_sales_goals_management.sql` (ya creada con un comentario)

1. `public._sets_sales_goals() returns boolean` (`stable security definer search_path = ''`), RF-17; revoke de
   `public, anon, authenticated` como las otras internas.
2. `set_daily_base` (RF-18): si `not public._sets_sales_goals()`, el valor de `sales` que se guarda es el de la fila
   existente (`select sales from public.daily_goal_base where branch_id = p_branch`, null si no hay). El resto igual.
3. `set_daily_override` (RF-19), solo si `not public._sets_sales_goals()`:
   - `g` no null: `sales` = la del ajuste existente de ese día; si no hay ajuste, la de la base (null si tampoco hay);
   - `g` null: si existe un ajuste de ese día y `o.sales is distinct from (base sales)` → `raise exception 'forbidden'`.
   - Para quien sí puede, todo igual que hoy.
4. `set_monthly_goal` (RF-20): `if not public.manages_branch(p_branch) or not public._sets_sales_goals() then raise
   exception 'forbidden'`.
5. `goals_for_day` (RF-21): en `actuals`, después de lo que ya hay, `|| jsonb_build_object('sales', (select
   coalesce(sum(d.units), 0) from public.daily_sales d where d.day = v_day and d.branch_id in (select branch_id from
   eff)))`. No toques `day_actuals` (la usan otras funciones).
6. `daily_sales_get` (RF-22): suma `'day_goal'` = `coalesce` de la `sales` del ajuste de `p_day` (si existe la fila
   del ajuste, aunque su `sales` sea null, manda el ajuste) y la de la base. Mira cómo `goals_for_day` elige entre
   ajuste y base (`case when o.branch_id is not null then o.sales else g.sales end`) y usa esa misma regla.
7. Revokes/grants de las públicas iguales a como estaban.
8. Encabezado «Deshacer»: recrear las 4 funciones con `vigentes-paso-3.sql`, recrear `daily_sales_get` desde
   `20261201000200_daily_sales.sql` y `drop function public._sets_sales_goals();`.
9. Relee la migración completa (si falla una línea, falla toda).

### B. App

1. `sales.ts`: `goalProgress` y `canSetSalesGoals` con las firmas de RF-23 (`AppRole` de `@/features/auth/types`).
2. `api.ts`: `DailySales` suma `day_goal: number | null`. Las mutaciones de metas (`set_daily_base`,
   `set_daily_override`) también invalidan `useDailySales`; la de guardar ventas también invalida la consulta de
   `goals_for_day` (para que «Hoy» de Diarias se actualice).
3. `GoalsPage.tsx` (rol de `useAuth().profile`):
   - `GoalInputs` recibe qué claves van bloqueadas: si `!canSetSalesGoals(role)`, el campo «Ventas» de «Meta base» y
     de «Ajustar un día» queda `disabled` y debajo, en gris chico, «La pone gerencia». Los otros tres campos, igual.
   - Mensuales: si `!canSetSalesGoals(role)`, la columna Meta se muestra como texto (el número o «—»), sin input.
4. `DailySalesTab.tsx`: debajo de la tabla de «Total del día» (dentro de esa tarjeta o en una tarjeta propia «Meta del
   día», como quede más claro), con `goalProgress(day_goal, total del día)`:
   - con meta: «Meta del día: 30 · Vendido: 25 · Avance: 83 %» y una barra de progreso simple (máximo 100 % de ancho,
     `role="progressbar"` con `aria-valuenow`), y debajo «Faltan 5» o «Superada por 6»;
   - sin meta: «Sin meta del día».
   - Colores del tema (`text-exito`, `text-aviso` si existen en `globals.css`/tema; si no, los que ya use
     `GoalProgress.tsx`).
5. Nada más cambia en las pantallas.

Criterios que QA prueba en el navegador (`gerente`, `enc.verdolago`, `sup.verdolago`, clave `Captacion.2026`):
1. Gerente pone Ventas 30 en la Meta base de Verdolago.
2. Encargada: en Diarias el campo Ventas está deshabilitado con «La pone gerencia»; guarda Captaciones y la Ventas
   sigue en 30. En Mensuales, la Meta no es editable.
3. Encargada carga mañana 20 y tarde 5: «Meta del día: 30 · Vendido: 25 · Avance: 83 %» y «Faltan 5».
4. Diarias → «Hoy»: Ventas 25 de 30 (lo mismo que en Ventas del día).
5. Supervisor ve la meta del día y el porcentaje.
6. A 360 px sin desborde.

## Límites

- No modifiques pruebas existentes ni otras migraciones (solo la `20261201000300`).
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

Resumen corto: archivos cambiados, salida de los comandos, dónde se resuelve cada criterio y decisiones propias.
