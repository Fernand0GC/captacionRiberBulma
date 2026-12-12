# Encargo para Codex · Spec 070: filtro de turno en Actividad

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-070`, rama `feat/070-filtro-turno`.
- Lee `CLAUDE.md`, `.specify/memory/constitution.md` y `specs/070-filtro-turno/spec.md` completa.
- Modelos: parches con `pg_temp.patch_function` en `supabase/migrations/20261215000100_activity_calls_by_shift.sql`
  y `20261218000100_activity_clients_by_shift.sql`; filtros de la URL en `src/features/prospects/search.ts`
  (`validateManageSearch`) y `ManageFilterBar.tsx`; chips de período existentes (mismo estilo para los botones nuevos).
- Reutiliza sin modificar: `public.shift_for`, `DEFAULT_SHIFT_CUTOFF` (`src/lib/dates.ts`).

## Pruebas que hoy fallan

- `supabase/tests/activity_shift_filter_070_test.sql` (f.shift en `agent_activity` y `list_agent_contacts`).
- `tests/unit/activityShiftFilter070.test.ts` (`shift.ts`, `turno` en la URL, título del Excel, sin columnas M/T).

Deben seguir pasando: todo `npx vitest run` (incluidas `activity.test.ts`, `activityShift066.test.ts`,
`activityClientsShift069.test.ts`, que QA ya ajustó al nuevo contrato), y en base `agent_activity_test.sql`,
`recontacto_test.sql`, `activity_calls_by_shift_066_test.sql`, `activity_clients_by_shift_069_test.sql`.

## Qué construir

1. **Migración `supabase/migrations/20261219000100_activity_shift_filter.sql`** (ya creada, solo comentario). Para
   `public.agent_activity(jsonb)` y `public.list_agent_contacts(jsonb, integer, integer)`:
   - declarar `v_shift public.shift;` y, antes de la consulta, leer `nullif(f ->> 'shift', '')`; si no es null y no está
     en (`morning`, `afternoon`) → `raise exception 'invalid_input' using detail = 'shift';` (después del chequeo de
     permisos, para que la auxiliar siga recibiendo `forbidden`);
   - en el CTE de contactos, después de la línea `and fu.contacted_at < ((v_to + 1)::timestamp at time zone tz)`,
     agregar `and (v_shift is null or public.shift_for(fu.contacted_at) = v_shift)`. En `agent_activity` esa línea está
     una sola vez en el CTE `contacts` (comprueba que el ancla sea única); el CTE `asg` **no** se toca (Asignados = día
     completo, D2). El cálculo de `recontact` (subconsulta sobre toda la tabla `followups`) no cambia.
   - parches idempotentes (si la función ya tiene `v_shift`, `raise notice` y no cambia), fallan si no encuentran el
     texto. Cabecera con «Deshacer:». Lee la definición viva partiendo de las migraciones anteriores que parchan cada
     función (busca `list_agent_contacts` y `agent_activity` en `supabase/migrations`).
2. **`src/features/monitoring/shift.ts`** (puro, RF-7004): `ShiftFilter`, `shiftFromParam`, `shiftParam`,
   `shiftFilterLabel`, `SHIFT_FILTER_OPTIONS` (`{ value, label, hint }`: «Todo el día» sin hint, «Mañana» `hasta 13:00`,
   «Tarde» `desde 13:00`, con la hora desde `DEFAULT_SHIFT_CUTOFF`).
3. **URL** (RF-7005): `ManageSearch.turno?: 'manana' | 'tarde'` validado en `validateManageSearch`; se conserva al cambiar
   período, sucursal y pestaña Por sucursal/Por persona (revisa qué limpia `ViewSwitch` y cómo se arma el estado; al
   cambiar de **vista** a otra que no sea Actividad puede limpiarse).
4. **Datos**: `AgentActivityFilters.shift?: ShiftFilter`; enviarlo como `shift` en `agent_activity` y en
   `list_agent_contacts` (el detalle al hacer clic en un número). Que entre en la `queryKey`.
5. **Pantalla** (`ActivityView.tsx`, `BranchActivityTable.tsx`, filtro de Actividad). Criterios que QA prueba en el
   navegador:
   1. Tres botones «Todo el día», «Mañana · hasta 13:00», «Tarde · desde 13:00» a la derecha del selector de sucursal,
      mismo estilo que los chips «Hoy/Ayer», activo en negro, `aria-pressed`; en 360 px bajan debajo del selector.
   2. Elegir un turno cambia la URL (`turno=manana|tarde`) y recalcula toda la tabla (por persona y por sucursal).
   3. Encabezado: «N contactos · <período> · Mañana» (sin sufijo en Todo el día).
   4. Con turno elegido, el encabezado de la columna Asignados dice «Asignados · día completo» (o lo muestra debajo en
      texto chico); en Todo el día, igual que hoy.
   5. Se quitan `ShiftLine.tsx`, `shiftCallsLabel` y la nota «Clientes M/T…» (D1). La tabla en Todo el día queda como
      antes de la 066.
   6. El detalle de una persona abierto con turno elegido lista solo ese turno (su total = la celda).
   7. 360 px: la página no desborda.
6. **Excel** (`exportActivity.ts`): título con `· Mañana` / `· Tarde` cuando hay turno; quitar las columnas
   «Llamadas mañana/tarde» y «Clientes mañana/tarde» y sus totales.
7. Tipos y totales de `calls_morning`/`clients_morning`… pueden quedarse (la base los sigue devolviendo).

## Límites

- No modifiques pruebas ni migraciones anteriores. Sin dependencias nuevas. Sin `config.toml` ni `.env*`. No borres el
  enlace `node_modules`. Sin commit ni push. TypeScript estricto, sin `any`. Mismo formato que los archivos vecinos.
- No toques `list_agent_assigned`, Planificación ni `shift_for`.

## Cómo comprobar

No tienes Docker: QA corre la base y el navegador.

```sh
npx vitest run --configLoader runner
npx tsc -b
npx eslint src/features tests/unit/activityShiftFilter070.test.ts
```

## Qué entregar

Resumen corto: archivos cambiados, salida de los comandos, dónde se resuelve cada criterio y decisiones propias.
