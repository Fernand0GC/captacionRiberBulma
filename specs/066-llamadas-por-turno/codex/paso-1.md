# Encargo para Codex · Spec 066: llamadas por turno en Actividad

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-066`, rama `feat/066-llamadas-por-turno`.
- Lee `CLAUDE.md`, `.specify/memory/constitution.md` y `specs/066-llamadas-por-turno/spec.md` completa.
- Modelos a seguir:
  - parches con `pg_temp.patch_function`: `supabase/migrations/20261124000100_recontacto_visible.sql` (bloque 2,
    agent_activity) y `supabase/migrations/20261214000100_supervisor_branch_lead.sql` (versión que falla si el texto es
    ambiguo);
  - definición base de `public.agent_activity`: `supabase/migrations/20261121000300_activity_include_branch_manager.sql`
    más esos parches. La función viva es la suma de todo eso: parte el parche de su texto actual.
  - línea chica bajo un número: `AssignedPct` / la celda `assigned` de `src/features/monitoring/ActivityView.tsx`.
- Se reutiliza **sin modificarla**: `public.shift_for(ts timestamptz) returns public.shift`
  (`20261028000500_functions.sql`), que lee `settings.shift_cutoff`.

## Pruebas que ya existen y hoy fallan

- `supabase/tests/activity_calls_by_shift_066_test.sql`: `calls_morning` y `calls_afternoon` en `rows` y `by_branch`,
  corte leído de `settings`, permisos sin cambios.
- `tests/unit/activityShift066.test.ts`: `shiftCallsLabel`, totales de `activityTotals`/`branchTotals` y columnas del
  Excel.

Deben seguir pasando: `tests/unit/activity.test.ts` y todo `pnpm test`; `supabase/tests/agent_activity_test.sql` y
`supabase/tests/recontacto_test.sql`.

## Qué construir

1. **Migración `supabase/migrations/20261215000100_activity_calls_by_shift.sql`** (ya creada, solo con comentario):
   parchar `public.agent_activity(jsonb)` con `pg_temp.patch_function` (falla si no encuentra el texto o es ambiguo; no
   hace nada si ya tiene `calls_morning`):
   - el CTE `contacts` expone también `fu.contacted_at`;
   - en `agg` y en `br`, después de `calls`:
     `count(c.id) filter (where c.method in ('call', 'whatsapp_call') and public.shift_for(c.contacted_at) = 'morning') as calls_morning`
     e ídem `'afternoon'` `as calls_afternoon`.
   - No cambia permisos, alcance, período ni las demás columnas. Mantén `security definer` y `search_path = ''` (ya
     están). Comentario de cabecera con «Deshacer:» como en `20261207000600_shift_hours.sql`.
2. **Tipos** `src/features/monitoring/api.ts`: `calls_morning: number` y `calls_afternoon: number` en
   `AgentActivityRow` (y por herencia en `BranchActivityRow`).
3. **Dominio** `src/features/monitoring/activity.ts`:
   - `activityTotals` y `branchTotals` suman `calls_morning` y `calls_afternoon` (el tipo de totales los incluye).
     No las agregues a las claves de orden: «Llamadas» sigue ordenando por el total (D6).
   - `export function shiftCallsLabel(morning: number, afternoon: number): string | null` → `"M 25 · T 15"`; `null`
     si ambos son 0.
4. **Excel** `src/features/monitoring/exportActivity.ts`: en `exportActivity` y `exportBranchActivity`, columnas
   «Llamadas mañana» y «Llamadas tarde» justo después de «Llamadas», y sus valores en la fila TOTAL en la misma
   posición.
5. **Pantallas** `src/features/monitoring/ActivityView.tsx` y `BranchActivityTable.tsx`. Criterios que QA prueba en el
   navegador:
   1. En cada fila (persona o sucursal) con llamadas > 0, la celda «Llamadas» muestra el número y debajo, en texto chico
      gris (no rojo; parecido en tamaño a la línea de «Asignados»), `M n · T n`.
   2. Con 0 llamadas, la celda muestra solo «0», sin línea.
   3. La fila Total muestra la línea con las sumas.
   4. La línea tiene `aria-label="<m> de mañana, <t> de tarde"`.
   5. Ordenar por «Llamadas» sigue ordenando por el total.
   6. Celular de 360 px: la celda no se rompe ni la tabla desborda más que hoy.

## Límites

- No modifiques pruebas existentes ni migraciones anteriores.
- No toques `followups`, `list_agent_contacts`, `AgentContactsDialog`, Planificación ni `shift_for`.
- Sin dependencias nuevas. Sin `config.toml` ni `.env*`. No borres el enlace `node_modules`.
- Sin commit ni push.
- TypeScript estricto, sin `any`. Mismo formato que los archivos vecinos.

## Cómo comprobar

No tienes Docker: QA corre la base y el navegador.

```sh
npx vitest run tests/unit/activityShift066.test.ts tests/unit/activity.test.ts
npx vitest run
npx tsc -b
npx eslint src/features/monitoring tests/unit/activityShift066.test.ts
```

Antes de entregar, relee la migración completa buscando textos de parche que no coincidan con la función viva, líneas
cortadas o paréntesis sin cerrar.

## Qué entregar

Un resumen corto con: archivos cambiados, salida de los comandos, dónde se resuelve cada criterio y decisiones propias.
