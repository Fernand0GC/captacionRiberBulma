# Encargo para Codex · Spec 041: ventas del día cargadas a mano (mañana y tarde) en Metas

Reparto: el PM y QA (Claude) definió los criterios y escribió las pruebas; **tú programas**.

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/captacionRiberBulma`, rama `feat/041-ventas-manuales`.
- Lee `CLAUDE.md`, `.specify/memory/constitution.md` y `specs/041-ventas-manuales/spec.md` **completa** (RF-01 a RF-10,
  D1–D7). Ante una duda, manda la spec.
- Fuente de verdad de `monthly_goals_progress`: `specs/041-ventas-manuales/codex/vigentes.sql` (cuerpo vigente de la
  base). Cópialo **tal cual** y cambia solo lo que pide RF-05. No uses migraciones viejas como base.
- Modelo de estilo de migración: `supabase/migrations/20261128000100_own_result.sql` (encabezado «Deshacer»,
  comentarios «spec 041», `raise exception 'invalid_input' using detail = '…'`, `revoke … from public, anon; grant …
  to authenticated;`).
- Modelo de pestañas (otro proyecto, Next; solo como referencia visual y de teclado):
  `/Users/daniel/Documents/RB-union/worktrees/seguimiento-marketing/src/app/(app)/marketing/estrategias/pestanas.tsx`.
  Acá el color de la raya es el dorado del tema (`border-gold`), texto activo `font-bold text-ink`, inactivo
  `text-ink/60`, borde inferior del contenedor `border-ink/10`. El estado de la pestaña puede quedar en `useState`.
- Se reutiliza sin rehacer: `GoalsPage.tsx` (estructura, `Card`, `inputCls`, selector de sucursal, `useBranchScope`),
  `api.ts` (`rpc`, `useGoalMutation`, `useMonthly`), `@/lib/numeric` (`digits`, `NUMERIC_INPUT`), `@/lib/dates`
  (`laPazDate`), `@/ui/Button`, `@/ui/Toast`, `@/lib/errors`.

## Pruebas que ya existen y hoy fallan (NO las modifiques)

- `supabase/tests/daily_sales_test.sql` (RF-01 a RF-05, H1–H3). La corre QA; tú no tienes base.
- `tests/unit/dailySales.test.ts` (RF-06).

Deben seguir pasando: todo `npx vitest run` (en especial `goals.test.ts`, `goalsBreakdown.test.ts`) y las pgTAP
`goals_test.sql`, `goals_from_plan_test.sql`, `goals_plan_breakdown_test.sql`, `sales_lead_test.sql`.

## Qué construir

### A. Migración `supabase/migrations/20261201000100_small_appliances_line.sql` (ya creada con un comentario)

Solo agrega debajo: `alter type public.product_line add value if not exists 'small_appliances';`. Nada más en ese archivo.

### B. Migración `supabase/migrations/20261201000200_daily_sales.sql` (ya creada con un comentario)

1. Tabla `public.daily_sales` exactamente como RF-02 (`create table if not exists`), comentario de tabla y de columnas
   en español, `alter table … enable row level security;` **sin políticas**, `revoke all on public.daily_sales from
   anon, authenticated;`.
2. Función interna `public._daily_sales_access(p_branch smallint) returns boolean` (`stable security definer
   search_path = ''`): `public.manages_branch(p_branch) or (public.app_is_active() and public.app_role() =
   'field_supervisor' and public.app_branch() = p_branch)`. `revoke execute … from public, anon, authenticated`.
3. Función interna `public._daily_sales_can_edit(p_branch smallint, p_day date) returns boolean`: acceso y
   `p_day <= hoy La Paz` y (`p_day = hoy` o `public.app_role() in ('sales_lead','general_manager','admin')`). Mismos
   revokes.
4. `public.daily_sales_save(p_branch smallint, p_day date, p_shift text, p_units jsonb) returns void` según RF-03,
   **con ese orden de controles**:
   - `forbidden` si no `_daily_sales_access`; `invalid_input` detalle `shift`; `invalid_input` detalle `day` si
     `p_day` es null o futuro; `day_closed` si `p_day < hoy` y el rol no es `sales_lead/general_manager/admin`;
     `invalid_input` detalle `units` si `p_units` no es objeto (y no es null), trae una clave fuera de las 6, o un valor
     que no es número entero entre 0 y 9999 (`jsonb_typeof(v) = 'number'` y `v::numeric = trunc(v::numeric)`; `null`
     JSON cuenta como 0).
   - `p_units is null` → `delete` de las filas de ese turno.
   - Si no: `insert … on conflict (branch_id, day, shift, line, payment) do update set units = excluded.units,
     updated_by = auth.uid(), updated_at = now()` para las 6 combinaciones (`created_by`/`created_at` quedan).
5. `public.daily_sales_get(p_branch smallint, p_day date) returns jsonb` según RF-04 (`forbidden` si no acceso).
   Nombres: `public.profiles.full_name` de `created_by` / `updated_by` del turno (todas las filas del turno las mismas
   personas: toma la fila con `updated_at` más reciente para `updated_*` y la más antigua `created_at` para
   `created_*`). `units` con las 6 claves siempre (0 si falta la fila). `month` con las 3 líneas y `credit`/`cash`
   siempre (0 si no hay).
6. `monthly_goals_progress(p_month date, p_branch smallint default null)`: `create or replace` con el cuerpo de
   `vigentes.sql`; el `lateral` actual pasa a llamarse/salir como `system_sales`; nuevo `lateral` con la suma de
   `daily_sales` del mes por sucursal y línea (`credit`, `cash`); en el objeto: `'sales', credit + cash`,
   `'sales_credit'`, `'sales_cash'`, `'system_sales'`, y `remaining`/`daily_target` con el nuevo `sales`.
   Ojo: el `products.line` de los productos nunca es `small_appliances`; está bien que su `system_sales` sea 0.
7. Revokes/grants: las dos funciones públicas a `authenticated` solamente.
8. Encabezado «Deshacer»: recrear `monthly_goals_progress` con `vigentes.sql`; `drop function` de las 4 funciones;
   `drop table public.daily_sales;`. Explica que el valor de enum se deja.
9. Relee la migración completa buscando líneas cortadas o paréntesis sin cerrar (QA la aplica: si falla una línea,
   falla toda).

### C. App

1. `src/features/goals/sales.ts`: todo RF-06 con esas firmas exactas.
2. `api.ts`:
   - `MonthlyRow.line` pasa a `SalesLine` (importado de `sales.ts`) y suma `sales_credit: number`, `sales_cash: number`,
     `system_sales: number`.
   - Quita `LINE_LABEL` y usa `SALES_LINE_LABEL` donde se usaba (solo GoalsPage).
   - Tipo `DailySales` con la forma de RF-04 y hook `useDailySales(branch: number, day: string)` (`rpc('daily_sales_get',
     { p_branch, p_day })`) con su `queryKey` propia.
   - Mutación para `daily_sales_save` (`p_branch, p_day, p_shift, p_units`) que invalide ese hook **y** el de
     Mensuales (`useMonthly`).
   - Error `day_closed` → «Este día ya cerró. Solo el jefe de ventas o gerencia puede corregirlo.» Hazlo donde el
     proyecto ya traduce errores (`src/lib/errors.ts` si es el lugar; mira cómo se hizo `result_locked` en
     `src/features/organization/api.ts`).
3. Componente nuevo `src/features/goals/DailySalesTab.tsx` (`{ branch: number }`), RF-08:
   - Campo «Día» (`type="date"`, `max` = hoy La Paz, entra con hoy).
   - Dos tarjetas «Mañana» y «Tarde». Cada una: grilla con filas CELULARES / ELECTRODOMÉSTICOS / ELECTRO MENOR y
     columnas «Crédito» / «Contado» (inputs numéricos con `aria-label` tipo «Mañana CELULARES crédito»); línea grande
     «Ventas de la mañana: N» / «Ventas de la tarde: N» calculada en vivo con `unitsTotal` (borrador + guardado);
     «Sin cargar» si el turno es null y no hay borrador; `auditText` en gris chico; botones «Guardar mañana» /
     «Guardar tarde» y «Quitar» (solo si el turno tiene datos, con `confirm` nativo). Vacío = 0 al guardar.
   - Tarjeta «Total del día»: tabla Línea | Crédito | Contado | Total con `dayTotals` sobre lo **guardado**, fila Total
     en negrita, y debajo «Mañana N · Tarde N».
   - Tabla «Acumulado del mes» (Línea | Crédito | Contado | Total) con `month`.
   - Sin `can_edit`: inputs y botones deshabilitados y el aviso de H2.2 visible arriba de las tarjetas.
   - A 360 px no desborda: la grilla de 2 columnas de inputs entra; tablas en `overflow-x-auto`.
   - Toast de éxito «✓ Ventas de la mañana guardadas» / «… de la tarde …»; error del servidor en toast.
4. `GoalsPage.tsx`:
   - Reemplaza las píldoras por las pestañas subrayadas de RF-07: «Ventas del día» (`'sales'`, entra por defecto),
     «Diarias», «Mensuales». `role="tablist"` con `aria-label="Tipo de meta"`, `role="tab"`, `aria-selected`,
     `tabIndex`, flechas izquierda/derecha, Inicio/Fin. Van debajo del título, a todo el ancho; el selector de
     sucursal se queda en `actions` del título.
   - «Ventas del día» necesita sucursal (como Diarias): mismo mensaje «Elige una sucursal…» adaptado.
   - `field_supervisor`: solo la pestaña «Ventas del día» (sin las otras dos) y su `profile.branch_id`.
   - Mensuales: RF-09 (columnas y etiquetas). No cambies cómo se guarda la meta.
5. Ruta y menú (RF-10): en `src/app/router.tsx` la ruta `/metas` pasa a un layout que admite `ORG_MANAGE_ROLES`
   (mira cómo está armado el de `/planificacion` con `ORG_VIEW_ROLES` y reutiliza el patrón; no cambies el acceso de
   ninguna otra ruta). En `src/app/AppShell.tsx` suma `{ to: '/metas', label: 'Metas', icon: <MdFlag />, roles:
   ['field_supervisor'] }` en `FIELD_NAV`, después de Planificación.

Criterios que QA prueba en el navegador (cuentas `enc.verdolago`, `sup.verdolago`, `jefe.ventas`, clave `Captacion.2026`):
1. Encargada: Metas abre en «Ventas del día»; carga la mañana del reporte de ejemplo y ve «Ventas de la mañana: 20»
   antes de guardar; guarda; carga tarde 5; «Total del día» 25 y «Mañana 20 · Tarde 5».
2. Encargada: elige ayer → todo deshabilitado y el aviso visible.
3. Supervisor: ve «Metas» en el menú, solo la pestaña «Ventas del día», corrige la mañana y aparece «· corregido por».
4. Jefe de ventas: elige Verdolago y ayer, carga y guarda; Mensuales muestra 3 líneas y «Vendidas» = lo cargado.
5. Pestañas con teclado (flechas) y a 360 px sin desborde; modo noche legible (usa los tokens del tema).

## Límites

- No modifiques pruebas existentes ni migraciones anteriores.
- Sin dependencias nuevas; sin `config.toml`, `vite.config.ts` ni `.env*`.
- Sin comandos de base de datos, docker, git ni red. Sin commit.
- TypeScript estricto sin `any`; async/await; arrow en callbacks; comentarios en español; código y BD en inglés; UI en
  español. Mismo formato que los archivos vecinos (Prettier del proyecto), sin líneas de JSX kilométricas.

## Cómo comprobar

```sh
npx vitest run
npx tsc -b
npx eslint .
```

## Qué entregar

Resumen corto: archivos cambiados, salida de los comandos, dónde se resuelve cada criterio y decisiones propias.
