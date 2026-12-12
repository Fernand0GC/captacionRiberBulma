# Especificación: Monitoreo · Llamadas por turno en Actividad

**Rama**: `feat/066-llamadas-por-turno` (worktree `worktrees/captacion-066`) · **Creada**: 2026-12-12 · **Estado**: En producción 2026-12-12 (precheck 6/6, poscheck 3/3,
migración registrada, merge `3c6687b`, Vercel Ready). Evidencia: pgTAP 066 14/14 (+ agent_activity 32/32, recontacto 32/32), Vitest 878/878, tsc y eslint OK, QA
navegador 10/10 (`qa/qa066.js`).

**Origen**: pedido del gerente (2026-12-12, captura de `/gestion` → Actividad, Guayaramerín): «separar las llamadas
realizadas por turno». Extiende la vista Actividad de la spec 002 (con los agregados de 012 y 023, y el personal de
065).

## Qué resuelve

Hoy Actividad muestra cuántas llamadas hizo cada persona en el período, pero no en qué turno. El gerente y la
encargada no pueden ver si alguien llama solo en la mañana o deja caer la tarde. Con esta spec, la celda «Llamadas»
muestra el total y, debajo, cuántas fueron de mañana y cuántas de tarde.

## Cómo encaja en el sistema

- **Regla del turno (se reutiliza, no se crea)**: `public.shift_for(ts timestamptz) returns public.shift`
  (`20261028000500_functions.sql`): «mañana» si la hora en Bolivia es menor que `settings.shift_cutoff` (hoy
  `"13:00"`), si no «tarde». Es la misma regla que pone el turno a cada captación en Registrar
  (`src/lib/dates.ts → shiftFor`).
- **Lectura**: `public.agent_activity(f jsonb)`, hoy definida por parches sobre
  `20261121000300_activity_include_branch_manager.sql` (+ `20261124000100_recontacto_visible.sql` y
  `20261214000100_supervisor_branch_lead.sql`). Se parcha con `pg_temp.patch_function`, igual que esas migraciones:
  solo agrega dos conteos; no cambia permisos, filtros ni las columnas existentes.
- **Pantalla**: `src/features/monitoring/ActivityView.tsx` (por persona y fila Total) y
  `BranchActivityTable.tsx` (por sucursal). La línea chica copia el patrón de `AssignedLine` («27 contactados · 54%»)
  de `ActivityView.tsx`.
- **Excel**: `src/features/monitoring/exportActivity.ts` (hojas por persona y por sucursal).
- **No se toca**: `followups` (sin columnas nuevas), `list_agent_contacts` y el detalle por persona
  (`AgentContactsDialog`, que ya muestra la hora de cada contacto), Planificación y sus turnos.

## Decisiones (aprobadas por el usuario el 2026-12-12)

- **D1 · El turno de una llamada sale de su hora, con `public.shift_for`.** Corte actual 13:00 (`settings.shift_cutoff`).
  Motivo: ya es la regla del sistema para las captaciones; sirve para todo el historial sin datos nuevos. No se usa el
  turno de la Planificación porque sus horas se pisan (mañana inicia 05–17, tarde desde 12; spec 054) y no toda
  llamada tiene tarea planificada.
- **D2 · Línea chica bajo «Llamadas»: `M <n> · T <n>`** (opción A). No se agrega filtro de turno ni columnas nuevas en
  pantalla. Motivo: se comparan los dos turnos de un vistazo, la tabla no se ensancha (ya tiene 12 columnas) y repite
  el patrón de «Asignados».
- **D3 · «Llamadas» = `call` + `whatsapp_call`**, igual que la columna actual. Siempre `calls_morning + calls_afternoon
  = calls`.
- **D4 · La línea se oculta si la celda tiene 0 llamadas.** Se muestra en filas de persona, fila Total y tabla por
  sucursal (incluida su fila Total, si existe).
- **D5 · Excel**: dos columnas nuevas, «Llamadas mañana» y «Llamadas tarde», justo después de «Llamadas», en las hojas
  por persona y por sucursal.
- **D6 · El orden por columna no cambia**: «Llamadas» sigue ordenando por el total. No se ordena por turno.

## Vocabulario

- **Turno de una llamada**: `shift_for(contacted_at)`; «M» = mañana (`morning`), «T» = tarde (`afternoon`).

## Historias

### H1 · Ver las llamadas de cada turno (P1)

1. **Dado** una auxiliar con 3 llamadas a las 09:10, 12:59 y 13:00 (hora de Bolivia) y 1 mensaje a las 10:00,
   **cuando** el gerente abre Actividad de ese día, **entonces** su fila muestra «Llamadas 3» y debajo «M 2 · T 1»
   (13:00 ya es tarde; el mensaje no cuenta).
2. **Dado** una llamada por WhatsApp (`whatsapp_call`) a las 16:00, **entonces** suma en «T».
3. **Dado** una persona con 0 llamadas, **entonces** su celda muestra «0» sin línea chica.
4. **Dado** varias personas, **entonces** la fila Total muestra la suma de «M» y la suma de «T».
5. **Dado** el rango «7 días», **entonces** «M» y «T» suman todas las llamadas del rango, cada una según su propia hora.
6. **Dado** «Todas las sucursales», **entonces** la tabla por sucursal muestra la misma línea por sucursal.
7. **Dado** que `settings.shift_cutoff` cambia a `"14:00"`, **entonces** la llamada de las 13:30 cuenta como «M» (la
   regla se lee de la base, no está fija en el código).

### H2 · Permisos (sin cambios)

1. **Dado** una auxiliar (no gerencia), **cuando** llama a `agent_activity`, **entonces** se rechaza con `forbidden`,
   igual que hoy.
2. **Dado** una encargada o un supervisor de Guayaramerín, **entonces** solo ve los conteos por turno de su sucursal
   (mismo alcance que hoy).

### H3 · Excel

1. **Dado** el botón «Exportar Excel» en Actividad, **entonces** la hoja por persona trae «Llamadas mañana» y
   «Llamadas tarde» después de «Llamadas», con los mismos números de la pantalla; igual la hoja por sucursal.

### H4 · Filtros y orden de la tabla

La tabla mantiene su orden por columna (spec 002). La línea chica no agrega filtros: el turno se lee en la celda, y
ordenar por «Llamadas» sigue usando el total (D6). Sin cambios en los filtros existentes (fechas y sucursal).

## Requisitos

- **RF-6601**: `public.agent_activity(f jsonb) returns jsonb` agrega en cada elemento de `rows` y de `by_branch` las
  claves enteras `calls_morning` y `calls_afternoon`:
  `count(*) filter (where method in ('call','whatsapp_call') and public.shift_for(contacted_at) = 'morning')` (ídem
  `afternoon`). El CTE `contacts` debe exponer `contacted_at`. Mismos permisos, alcance y período que hoy.
- **RF-6602**: Migración `supabase/migrations/20261215000100_activity_calls_by_shift.sql` con `pg_temp.patch_function`
  (falla si no encuentra el texto; no hace nada si ya está aplicada). Solo cambia una función de lectura.
- **RF-6603**: `AgentActivityRow` y `BranchActivityRow` (`src/features/monitoring/api.ts`) tienen
  `calls_morning: number` y `calls_afternoon: number`. `activityTotals` suma ambas claves.
- **RF-6604**: Función pura `shiftCallsLabel(morning: number, afternoon: number): string | null` en
  `src/features/monitoring/activity.ts`: `"M 2 · T 1"`; `null` si ambos son 0.
- **RF-6605**: La celda «Llamadas» de `ActivityView.tsx` (filas y Total) y de `BranchActivityTable.tsx` muestra el
  total y debajo la línea en texto chico y gris (no rojo: no es una alerta). Accesible:
  `aria-label="25 de mañana, 15 de tarde"`.
- **RF-6606**: `exportActivity.ts` agrega «Llamadas mañana» y «Llamadas tarde» después de «Llamadas» en las dos hojas.

## Criterios de éxito

- H1.1, H1.2, H1.5, H1.7, H2: prueba de base (`supabase/tests/activity_calls_by_shift_066_test.sql`).
- H1.3, H1.4, H3: pruebas de lógica (`tests/unit/activity.test.ts`, `shiftCallsLabel`, totales y columnas del Excel).
- H1.1, H1.3, H1.4, H1.6: QA en navegador, también a 360 px (la línea no rompe la celda).
- `calls_morning + calls_afternoon = calls` en toda fila (prueba de base).
- Ninguna prueba existente deja de pasar (`agent_activity_test.sql`, `recontacto_test.sql`, vitest).

## Fuera de alcance (después)

- Filtro de turno para toda la tabla (opción B) y turno en efectivos, visitas o ventas.
- Pantalla para cambiar la hora de corte (hoy solo en `settings`).
- Turno en el detalle por persona y en «Del día».

## Por validar con ventas

- Que el corte de 13:00 coincida con el cambio de turno real en todas las sucursales (es único para todo el país).

## Cambio de contrato en pruebas existentes

- `tests/unit/activity.test.ts`: los datos de ejemplo suman `calls_morning: 0` y `calls_afternoon: 0` (los campos ahora
  son obligatorios en `AgentActivityRow`). Ninguna aserción cambió.

## Pase a producción (lo hace el usuario)

- Archivos: `supabase/migrations/20261215000100_activity_calls_by_shift.sql` (solo parcha `public.agent_activity`),
  `src/features/monitoring/{api.ts,activity.ts,exportActivity.ts,ActivityView.tsx,BranchActivityTable.tsx,ShiftCallsLine.tsx}`.
- Orden: primero la migración, después el deploy de la app (la app nueva lee `calls_morning`; con la base vieja la línea
  no sale bien). La migración no cambia datos ni permisos y es idempotente (si ya está, avisa y no hace nada).
- Antes: `select value from public.settings where key = 'shift_cutoff';` → debe dar `"13:00"` (o el corte que ventas
  confirme).
- Verificar: `select (x ->> 'calls')::int = (x ->> 'calls_morning')::int + (x ->> 'calls_afternoon')::int from
  jsonb_array_elements(public.agent_activity('{}') -> 'rows') x;` como gerente → todo `true`. En pantalla, Actividad
  muestra «M n · T n» bajo «Llamadas».
- Volver atrás: aplicar la definición de `agent_activity` previa (`pg_get_functiondef` guardado antes del pase) y
  revertir el deploy. Variables de entorno: ninguna nueva.
