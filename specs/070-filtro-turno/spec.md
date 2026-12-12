# Especificación: Monitoreo · Filtro de turno en Actividad

**Rama**: `feat/070-filtro-turno` (worktree `worktrees/captacion-070`) · **Creada**: 2026-12-12 · **Estado**: En producción 2026-12-12 (precheck 6/6, poscheck 7/7,
migración registrada, merge `966f9b1`, Vercel Ready). Evidencia: pgTAP 070 27/27 (+ 069 14/14, 066 14/14, agent_activity 32/32, recontacto 32/32), Vitest
884/884, tsc y eslint OK, QA navegador 20/20, recorrido guiado `qa/tour070.js`.

**Origen**: pedido del gerente (2026-12-12, captura de Actividad · San José con el espacio junto a la sucursal
marcado): «colocar mejor un filtro que diga mañana y tarde… siempre hay que pensar en la experiencia de usuario».
Reemplaza en pantalla las líneas «M n · T n» de las specs 066 (Llamadas) y 069 (Clientes).

## Qué resuelve

La jefa quiere ver cómo trabajó su gente **en la mañana** o **en la tarde**. Las líneas chicas M·T obligan a leer
números pequeños en cada celda, solo cubren dos columnas y en «Clientes» la suma no cierra. Con un filtro de turno,
toda la tabla (llamadas, efectivos, visitas, ventas, clientes, total, 1.er contacto, recontactos) se recalcula para el
turno elegido y se lee como siempre.

## Cómo encaja en el sistema

- **Regla del turno (se reutiliza)**: `public.shift_for(ts)` con `settings.shift_cutoff` (13:00), igual que 066/069 y
  que el turno de cada captación. En la app, `DEFAULT_SHIFT_CUTOFF` de `src/lib/dates.ts` para el texto del botón.
- **Lecturas**: `public.agent_activity(f jsonb)` y `public.list_agent_contacts(f jsonb, integer, integer)` aceptan
  `f.shift`. Se parchan con `pg_temp.patch_function` en el CTE `contacts` de cada una (una línea `and …`). Los campos
  `calls_morning`/`calls_afternoon`/`clients_morning`/`clients_afternoon` quedan en la base (sin uso en pantalla).
- **URL**: `validateManageSearch` (`src/features/prospects/search.ts`) suma `turno` = `manana` | `tarde`.
- **Pantalla**: `ActivityView.tsx`, `BranchActivityTable.tsx`, filtro en la tarjeta de filtros de Actividad, a la
  derecha del selector de sucursal.
- **No se toca**: `list_agent_assigned` (modal Asignados), Planificación, `followups`.

## Decisiones (aprobadas por el usuario el 2026-12-12)

- **D1 · El filtro reemplaza las líneas M·T** de Llamadas y Clientes y la nota «Clientes M/T…». Se borran
  `ShiftLine.tsx` y `shiftCallsLabel`. Motivo: dos formas de ver lo mismo confunden; la línea chica era lo difícil de
  leer.
- **D2 · «Asignados» no cambia con el turno** (es carga del día, no actividad por hora). Con un turno elegido, su
  encabezado dice «Asignados · día completo». Su detalle (pestaña Asignados) tampoco se filtra.
- **D3 · Tres botones** con el estilo de los chips de período: «Todo el día», «Mañana · hasta 13:00», «Tarde · desde
  13:00»; el activo en negro; por defecto «Todo el día»; a la derecha del selector de sucursal y, en celular, debajo.
- **D4 · Coherencia** (UX): el encabezado dice «N contactos · <período> · Mañana»; el detalle al hacer clic en un número
  (`list_agent_contacts`) usa el mismo turno, así que la lista coincide con la celda; el filtro vive en la URL
  (`turno=manana|tarde`) y se conserva al cambiar período, sucursal o pestaña.
- **D5 · Excel = lo que se ve** (decisión de Claude, se puede cambiar): exporta filtrado, el título dice el turno y ya
  no tiene columnas «Llamadas/Clientes mañana/tarde».
- **D6 · Primer contacto y recontacto** siguen mirando toda la historia del cliente: una llamada de la tarde a un cliente
  atendido en la mañana es recontacto también con el filtro «Tarde».

## Historias

### H1 · Filtrar por turno (P1)

1. **Dado** una auxiliar con llamadas a las 09:00 y 12:59 y una visita pactada a las 15:00, **cuando** elijo «Mañana»,
   **entonces** su fila dice Llamadas 2, Visitas 0, Total 2; con «Tarde», Llamadas 0, Visitas 1, Total 1.
2. **Dado** «Tarde», **entonces** Clientes cuenta solo los clientes atendidos en la tarde.
3. **Dado** «Todo el día», **entonces** la tabla es igual a la de antes (sin líneas M·T).
4. **Dado** «Mañana» con «Todas las sucursales», **entonces** la tabla por sucursal también se filtra.
5. **Dado** un turno elegido, **entonces** «Asignados» muestra lo mismo que en «Todo el día» y su encabezado dice
   «día completo».
6. **Dado** «Tarde» y un cliente atendido a las 10:00 y a las 15:00, **entonces** el de las 15:00 cuenta como recontacto.

### H2 · Coherencia

1. **Dado** «Mañana», **cuando** hago clic en las Llamadas de una persona, **entonces** el detalle lista solo las
   llamadas de la mañana y su total coincide con la celda.
2. **Dado** «Mañana», **entonces** el encabezado dice «… contactos · Hoy · Mañana» (o el período que corresponda).
3. **Dado** `?turno=tarde` en la dirección, **entonces** la página abre con «Tarde» activo; al cambiar a «7 días» sigue
   en «Tarde».
4. **Dado** `?turno=otro`, **entonces** se ignora (Todo el día).
5. **Dado** «Mañana», **cuando** exporto, **entonces** el Excel trae los números de la mañana y su título dice «Mañana».

### H3 · Permisos y errores

1. Auxiliar: `agent_activity` y `list_agent_contacts` siguen en `forbidden`.
2. `f.shift` con otro valor → `invalid_input` (detalle `shift`) en las dos funciones.
3. Encargada: solo su sucursal, igual que hoy.

### H4 · Filtros y orden de la tabla

El orden por columna sigue igual y ordena los números del turno elegido.

## Requisitos

- **RF-7001**: `agent_activity(f jsonb)`: `v_shift := nullif(f ->> 'shift', '')`; si no es null y no está en
  (`morning`, `afternoon`) → `raise exception 'invalid_input' using detail = 'shift'`. En el CTE `contacts`:
  `and (v_shift is null or public.shift_for(fu.contacted_at) = v_shift::public.shift)`. `asg` sin cambios.
- **RF-7002**: `list_agent_contacts(f jsonb, integer, integer)`: mismo `v_shift`, misma validación, misma línea en su
  CTE de contactos.
- **RF-7003**: migración `supabase/migrations/20261219000100_activity_shift_filter.sql` con `pg_temp.patch_function`
  (falla si no encuentra el texto o es ambiguo; guarda si ya tiene `v_shift`).
- **RF-7004**: `src/features/monitoring/shift.ts` (puro): `type ShiftFilter = 'morning' | 'afternoon'`;
  `shiftFromParam(v: unknown): ShiftFilter | undefined` (`'manana'`→morning, `'tarde'`→afternoon, otro→undefined);
  `shiftParam(s: ShiftFilter | undefined): 'manana' | 'tarde' | undefined`; `shiftFilterLabel(s: ShiftFilter |
  undefined): string` («Todo el día», «Mañana», «Tarde»); `SHIFT_FILTER_OPTIONS` con los textos de D3 (corte desde
  `DEFAULT_SHIFT_CUTOFF`).
- **RF-7005**: `ManageSearch.turno?: 'manana' | 'tarde'` validado en `validateManageSearch`; `AgentActivityFilters.shift?:
  ShiftFilter` y se envía como `shift` a `agent_activity` y `list_agent_contacts`.
- **RF-7006**: `exportActivity`/`exportBranchActivity`: título con `· Mañana` / `· Tarde` cuando hay turno; sin columnas
  M/T.

## Cambio de contrato en pruebas existentes

- `tests/unit/activityShift066.test.ts` y `tests/unit/activityClientsShift069.test.ts`: se quitan las pruebas de
  `shiftCallsLabel` y de las columnas M/T del Excel (D1, D5); se mantienen las de totales. Las pruebas de base de 066 y
  069 siguen igual (los campos quedan en la base).

## Criterios de éxito

- Base: `supabase/tests/activity_shift_filter_070_test.sql`. Lógica: `tests/unit/activityShiftFilter070.test.ts`.
- QA navegador (también 360 px) y recorrido guiado.
- Ninguna prueba existente deja de pasar (salvo las retiradas arriba, por contrato).

## Fuera de alcance

- Turno en «Del día», Seguimientos y el modal de Asignados. Cambiar la hora de corte desde la app.

## Por validar con ventas

- Que el corte de 13:00 sea el cambio de turno real en todas las sucursales.
