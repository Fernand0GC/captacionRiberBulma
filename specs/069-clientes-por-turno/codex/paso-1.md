# Encargo para Codex · Spec 069: clientes por turno en Actividad

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-069`, rama `feat/069-clientes-por-turno`.
- Lee `CLAUDE.md`, `specs/069-clientes-por-turno/spec.md` completa y, como modelo directo, la spec 066
  (`specs/066-llamadas-por-turno/`) y su migración `supabase/migrations/20261215000100_activity_calls_by_shift.sql`.
  Esta tarea es la misma idea aplicada a la columna «Clientes».

## Pruebas que hoy fallan

- `supabase/tests/activity_clients_by_shift_069_test.sql`: `clients_morning` y `clients_afternoon` en `rows` y
  `by_branch`.
- `tests/unit/activityClientsShift069.test.ts`: totales y columnas del Excel.

Deben seguir pasando: `tests/unit/activity.test.ts`, `tests/unit/activityShift066.test.ts`, todo `npx vitest run`;
`supabase/tests/activity_calls_by_shift_066_test.sql`, `agent_activity_test.sql` y `recontacto_test.sql`.

## Qué construir

1. **Migración `supabase/migrations/20261218000100_activity_clients_by_shift.sql`** (ya creada, solo comentario):
   parchar `public.agent_activity(jsonb)`. El texto `count(distinct c.prospect_id) as clients,` aparece **dos veces**
   (en `agg` y en `br`) y en las dos va el mismo agregado, así que:
   - comprueba que aparece exactamente 2 veces (si no, `raise exception` y no cambia nada);
   - reemplaza las dos por:
     ```sql
     count(distinct c.prospect_id) as clients,
     count(distinct c.prospect_id) filter (where public.shift_for(c.contacted_at) = 'morning') as clients_morning,
     count(distinct c.prospect_id) filter (where public.shift_for(c.contacted_at) = 'afternoon') as clients_afternoon,
     ```
   - guarda: si la función ya tiene `clients_morning`, `raise notice` y no hace nada.
   - `c.contacted_at` ya existe en el CTE `contacts` (lo agregó la 066). Cabecera con «Deshacer:».
2. **Tipos** `src/features/monitoring/api.ts`: `clients_morning: number` y `clients_afternoon: number` en
   `AgentActivityRow` (después de `clients`).
3. **Dominio** `src/features/monitoring/activity.ts`: `activityTotals` y `branchTotals` suman las dos claves nuevas.
   No las agregues a las claves de orden.
4. **Componente**: renombra `src/features/monitoring/ShiftCallsLine.tsx` → `ShiftLine.tsx` (export `ShiftLine`, misma
   lógica con `shiftCallsLabel`) y actualiza los usos.
5. **Pantallas** `ActivityView.tsx` y `BranchActivityTable.tsx`, criterios que QA prueba en el navegador:
   1. Celda «Clientes» (filas, fila Total y tabla por sucursal) con clientes > 0: el número y debajo `ShiftLine` con
      `clients_morning` / `clients_afternoon`, igual que «Llamadas».
   2. Con 0 clientes, solo «0».
   3. Debajo de cada una de las dos tablas, una nota fija en texto chico gris (visible también en celular, no un
      `title`): «Clientes M/T: un cliente atendido en la mañana y en la tarde cuenta en los dos turnos.»
   4. Celular de 360 px: no desborda más que hoy.
6. **Excel** `exportActivity.ts`: «Clientes mañana» y «Clientes tarde» justo después de «Clientes contactados» en las
   dos hojas, con sus totales en la fila TOTAL en la misma posición. Las columnas de llamadas por turno no se mueven.

## Límites

- No modifiques pruebas existentes ni migraciones anteriores. Sin dependencias nuevas. Sin `config.toml` ni `.env*`.
  No borres el enlace `node_modules`. Sin commit ni push. TypeScript estricto, sin `any`.
- Si `tsc` falla solo por fixtures de pruebas viejas a las que les faltan los campos nuevos, no las toques: dilo en
  el resumen (QA las ajusta).

## Cómo comprobar

No tienes Docker: QA corre la base y el navegador.

```sh
npx vitest run --configLoader runner
npx tsc -b
npx eslint src/features/monitoring tests/unit/activityClientsShift069.test.ts
```

## Qué entregar

Resumen corto: archivos cambiados, salida de los comandos, dónde se resuelve cada criterio y decisiones propias.
