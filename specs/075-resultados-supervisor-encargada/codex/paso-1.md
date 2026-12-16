# Encargo para Codex · Spec 075: supervisor y encargada registran resultados de su sucursal (hoy y ayer)

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-075`, rama `feat/075-resultados-supervisor-encargada`.
- Lee `CLAUDE.md`, `.specify/memory/constitution.md` y `specs/075-resultados-supervisor-encargada/spec.md` completa.
- **Definición viva** (igual a producción, con md5) de las dos funciones que cambias:
  `specs/075-resultados-supervisor-encargada/codex/funciones-vivas.sql`. Todo texto que reemplaces con
  `patch_function` tiene que existir **literalmente** ahí y una sola vez.
- Modelo de parche: `pg_temp.patch_function` en `supabase/migrations/20261214000100_supervisor_branch_lead.sql`.

## Pruebas que ya existen y hoy fallan

- `supabase/tests/result_leads_075_test.sql` (34 casos, 17 en rojo).
- `supabase/tests/plan_permission_053_test.sql` (4 en rojo: B6 y B7 marcados «(075)»).

Deben seguir pasando: `own_result_test.sql`, `result_notes_test.sql`, `call_list_056_test.sql`, `org_reviews_test.sql`
y el resto de la 053. Línea base de la suite en `specs/075-…/linea-base-pgtap.txt` (28 archivos fallaban antes y no
son tuyos).

## Qué construir

Solo la migración `supabase/migrations/20261224000100_result_leads.sql` (ya creada con un comentario):

1. Función nueva `public.org_lead_result_scope(p_branch smallint, p_day date) returns boolean`, `language sql stable
   security definer set search_path = ''`: `app_is_active()` y `app_role() in ('field_supervisor', 'branch_manager')`
   y `app_branch() = p_branch` y `p_day` entre ayer y hoy en `America/La_Paz`. `coalesce(..., false)`.
2. Función nueva `public.org_result_by_boss(p_result_by uuid) returns boolean` (mismos atributos): verdadero si
   `p_result_by` es de un perfil con rol `sales_lead`, `general_manager` o `admin`. Nulo → falso.
3. Ambas: `revoke execute ... from public, anon` y `grant execute ... to authenticated`, como la 065.
4. Parche a `public.org_report_result(uuid, integer, integer, boolean, text, integer)`:
   - si no es `v_manager` ni `v_own` pero sí `org_lead_result_scope(v_branch, v_day)`, no es `forbidden`;
   - el candado `result_locked` (`not v_manager and v_result_by is not null and v_result_by <> auth.uid()`) **no**
     aplica cuando está en alcance de líder y `not org_result_by_boss(v_result_by)`; sí aplica si lo cargó jefatura.
   - el resto (validaciones, update, `result_by = auth.uid()`) sin cambios.
5. Parche a `public.org_list(date, date, smallint[])`, solo en `can_set_result`: sumar
   `or (public.org_lead_result_scope(a.branch_id, a.work_date) and not public.org_result_by_boss(a.result_by))`.
   No toques `can_replan` ni `can_manage`.
6. Comentarios breves en español citando «spec 075».

Escribe también `specs/075-resultados-supervisor-encargada/reverso.sql`, que deje ambas funciones como en
`funciones-vivas.sql` y elimine las dos funciones nuevas.

Si al leer el front ves que algo impide mostrar el botón «Resultado» al supervisor en filas ajenas (no debería: sale
de `can_set_result`), avisa en el resumen en vez de cambiarlo.

## Límites

- No modifiques pruebas existentes ni migraciones anteriores.
- No toques `org_set_result`, `manages_org`, `org_can_replan`, `config.toml` ni `.env*`.
- Sin dependencias nuevas. Sin commit ni push.

## Cómo comprobar

No tienes Docker: QA (Claude) corre la base. Antes de entregar, relee la migración completa buscando textos de parche
que no estén literalmente en `funciones-vivas.sql`, líneas cortadas o paréntesis sin cerrar.

## Qué entregar

Resumen corto: archivos cambiados, dónde se cumple cada criterio y decisiones propias.
