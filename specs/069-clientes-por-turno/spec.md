# Especificación: Monitoreo · Clientes por turno en Actividad

**Rama**: `feat/069-clientes-por-turno` (worktree `worktrees/captacion-069`) · **Creada**: 2026-12-12 · **Estado**: En producción
2026-12-12 (precheck 5/5, poscheck 4/4, migración registrada, merge `e80e5bf`, Vercel Ready). Evidencia: pgTAP 069 14/14 (+ 066 14/14, agent_activity 32/32,
recontacto 32/32), Vitest 883/883, tsc y eslint OK, QA navegador 11/11, recorrido guiado `qa/tour069.js`.

**Origen**: pedido del gerente (2026-12-12, captura de Actividad · San José con «Clientes» y la fila Total marcadas):
«que se vean también cuántos seguimientos fueron en la mañana y cuántos en la tarde». Extiende la spec 066 (llamadas
por turno, en producción).

## Decisiones (aprobadas por el usuario el 2026-12-12)

- **D1 · Clientes distintos por turno (opción A).** `clients_morning` = clientes distintos con al menos un contacto de
  mañana (`public.shift_for(contacted_at)`, corte `settings.shift_cutoff`); ídem tarde. Un cliente atendido en los dos
  turnos cuenta en ambos: M + T puede superar «Clientes».
- **D2 · Misma línea gris `M n · T n`** que la 066, bajo «Clientes», en filas, fila Total y tabla por sucursal; oculta
  con 0 clientes. El componente `ShiftCallsLine` pasa a llamarse `ShiftLine` (sirve para las dos columnas).
- **D3 · Nota fija bajo la tabla** (por persona y por sucursal), visible también en celular: «Clientes M/T: un cliente
  atendido en la mañana y en la tarde cuenta en los dos turnos.»
- **D4 · Fila Total = suma de las filas**, como hoy «Clientes» (un cliente atendido por dos personas suma dos).
- **D5 · Excel**: «Clientes mañana» y «Clientes tarde» justo después de «Clientes contactados» (hoja por persona y por
  sucursal), con totales.

## Criterios de aceptación

1. Cliente atendido 10:00 y 15:00 por la misma persona → «Clientes 1», «M 1 · T 1».
2. Dos contactos de mañana al mismo cliente → «M 1».
3. 0 clientes → solo «0», sin línea.
4. Fila Total y tabla por sucursal con las sumas.
5. Nota fija bajo la tabla.
6. Excel con «Clientes mañana» y «Clientes tarde».
7. Permisos sin cambio: auxiliar `forbidden`; encargada solo su sucursal.
8. Migración: falla sin cambiar nada si no encuentra el texto; reaplicarla no cambia nada.
9. Llamadas por turno (066) y pruebas existentes siguen pasando.

## Requisitos

- **RF-6901**: `public.agent_activity(f jsonb)` agrega en `rows` y `by_branch`:
  `count(distinct c.prospect_id) filter (where public.shift_for(c.contacted_at) = 'morning') as clients_morning` e ídem
  `'afternoon'`, después de `clients`. Migración `supabase/migrations/20261218000100_activity_clients_by_shift.sql` con
  `pg_temp.patch_function` (guarda: si ya tiene `clients_morning`, no hace nada).
- **RF-6902**: tipos `clients_morning`/`clients_afternoon` en `AgentActivityRow`; `activityTotals`/`branchTotals` los
  suman; no son claves de orden.
- **RF-6903**: `ShiftLine` (renombre de `ShiftCallsLine`) bajo «Clientes»; `aria-label="<m> de mañana, <t> de tarde"`.
- **RF-6904**: nota D3 bajo las dos tablas.
- **RF-6905**: Excel D5.

## Pruebas

- `supabase/tests/activity_clients_by_shift_069_test.sql` (criterios 1, 2, 4, 7, 9).
- `tests/unit/activityClientsShift069.test.ts` (criterios 4, 6).
- QA navegador y recorrido guiado (criterios 1, 3, 5).

## Cambio de contrato en pruebas existentes

- `tests/unit/activity.test.ts` y `tests/unit/activityShift066.test.ts`: los datos de ejemplo suman
  `clients_morning: 0` y `clients_afternoon: 0` (campos obligatorios). Ninguna aserción cambió.
