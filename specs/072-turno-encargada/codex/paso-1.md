# Encargo para Codex · Spec 072: Turno de encargada

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-072`, rama `feat/072-turno-encargada`.
- Lee `CLAUDE.md`, `.specify/memory/constitution.md` y `specs/072-turno-encargada/spec.md` completa.
- Modelos a seguir:
  - RPC con permisos, `audit_log` y errores por código: `volunteer_outing_save` / `volunteer_outing_delete`
    (migración de la spec 045, `grep -l volunteer_outing_save supabase/migrations`).
  - Migración reciente con `create or replace` de funciones vigentes: `supabase/migrations/20261216000100_branch_lead_live.sql`.
  - Sección con tabla y `ColumnFilter` + filtros en la URL: `src/features/goals/AllBranchesSalesTab.tsx`,
    `src/features/monitoring/BranchActivityTable.tsx`.
  - Hooks de datos con react-query y `rpc`: `src/features/team/api.ts`.
- Reutiliza **sin modificar**: `src/ui/ColumnFilter.tsx`, `Dialog`, `Select`, `Button`, `Badge`, `PageTitle`,
  `laPazDate` (`src/lib/dates.ts`), `normalizeText` (`src/lib/search.ts`), `toAppError` (`src/lib/errors.ts`).

## Pruebas que ya existen y hoy fallan

- `supabase/tests/duty_shifts_072_test.sql` (pgTAP, 45): tabla, internas sin grant, permisos (D4, D11), reglas
  (`past_date`, `not_sales_lead`, `not_found`, `range_too_long`), alcance efectivo en `my_branches`, `manages_branch`,
  `org_list`, `org_calendar`, `referral_branches`, `scoped_branches`, `scoped_branch`, `_alert_branches`, que
  `branch_lead_names` no cambie, reemplazo y `audit_log`.
- `tests/unit/dutyShifts072.test.ts` (Vitest): `src/features/duty/duty.ts` (RF-13).

Deben seguir pasando todas las de `tests/unit` y las pgTAP existentes (QA las corre).

## Qué construir

1. **Migración `supabase/migrations/20261221000100_duty_shifts.sql`** (ya creada, solo con un comentario):
   - RF-01 a RF-10 de la spec, con firmas exactas. Errores con `raise exception '<código>'` (la prueba busca
     `forbidden`, `past_date`, `not_sales_lead`, `not_found`, `range_too_long` como mensaje exacto, SQLSTATE P0001).
   - Hoy = `(now() at time zone 'America/La_Paz')::date` en todas.
   - Las 6 funciones a reemplazar (RF-05): parte **exactamente** de `specs/072-turno-encargada/codex/vigentes-produccion.sql`
     (cuerpos vigentes en producción, iguales a la base local). Cambia solo la lectura de `profile_branches` de la
     rama `sales_lead` por `public.effective_branches(...)`. No cambies nada más de esos cuerpos (ni la rama
     `collections`, ni permisos, ni el orden de los datos). Conserva `security definer`, `search_path` y grants.
   - `effective_branches` y `_duty_today`: `revoke all ... from public, anon, authenticated`. Las llamará código
     `security definer`, así que funcionan igual.
   - `duty_set`: `insert ... on conflict (work_date) do update` solo si cambia la persona; `audit_log` con
     `to_jsonb` de la fila vieja/nueva y `acting_by = public.acting_actor()`. `duty_clear`: `audit_log` con `new = null`.
   - `duty_list`: `created_by_name`/`updated_by_name` con `full_name` de `profiles`.
2. **Tipos**: `Profile` en `src/features/auth/types.ts` suma `on_duty?: boolean`. Tipos del turno en `src/features/duty/duty.ts`.
3. **Dominio** `src/features/duty/duty.ts`: lo que pide la prueba de lógica (RF-13). Fechas como texto; calcula el día
   de la semana con `Date.UTC` sobre AAAA-MM-DD, nunca con la zona del navegador.
4. **Errores** (`src/lib/errors.ts`): códigos y mensajes de RF-14 con el formato del archivo:
   `past_date` «No se puede cambiar un turno de un día pasado.», `not_sales_lead` «Solo una gerente nacional activa
   puede quedar de turno.», `range_too_long` «El rango de fechas es demasiado largo.», `not_found` si falta
   «Ese turno ya no existe.».
5. **Datos** `src/features/duty/api.ts`: `useDutyToday`, `useDutyList(from, to)`, `useDutySet`, `useDutyClear` (RF-12).
6. **Perfil** (`AuthProvider.fetchProfile`, RF-11): `my_branches` en paralelo con lo que ya pide; si falla, quedan las
   de `profile_branches`. `on_duty` sale de `duty_today()` (también en paralelo; si falla, `false`). Cuida la caché en
   `localStorage` que ya existe.
7. **Pantallas**. Criterios que QA prueba en el navegador:
   1. `DutyBanner` en `AppShell` (arriba del contenido, cualquier rol con sesión): con turno hoy, «Turno de hoy:
      <nombre> (todas las sucursales)»; para la propia encargada, «Estás de turno hoy: ves todas las sucursales».
      Sin turno, nada. Con `data-testid="duty-banner"`.
   2. Si `useDutyToday` y `profile.on_duty` no coinciden, llama `refreshProfile()` una sola vez por cambio (sin bucles).
   3. En `/equipo` (`TeamPage`), sección «Turnos de encargada» (`data-testid="duty-section"`) solo para
      `sales_lead`, `general_manager` y `admin`. Encargada y supervisor no la ven.
   4. Tabla con columnas Fecha («dom 20/12»), Día, Encargada, Asignado por, y Acción (solo si `can_edit`). Filas =
      `dutyRows(rows, today, 8)` con la lista de hoy a +120 días. Sin turno: «Sin asignar».
   5. Gerencia/admin: en cada fila editable un `Select` con las candidatas y botón «Asignar» (o «Cambiar» si ya tiene)
      y «Quitar» si tiene turno. «Quitar» confirma con «¿Quitar el turno del <dom 20/12>?». Al cambiar a otra
      persona, diálogo con el texto de `replaceQuestion` y botones «Reemplazar» / «Cancelar».
   6. «+ Otra fecha»: input de fecha (mínimo hoy) + `Select` + «Asignar», para feriados.
   7. «Ver anteriores» / «Ocultar anteriores»: muestra `pastRows` (lista desde hoy − 56) sin acciones.
   8. Filtros por columna (H4) con `ColumnFilter`: Fecha (orden), Día (Domingo / Otro día), Encargada (casillas por
      persona + «Sin asignar» + buscador). Línea «Filtros: … ✕ · Limpiar todo». En la URL: `turno_orden`,
      `turno_dia`, `turno_encargada`, `turno_q` (sin romper la búsqueda que ya use `/equipo`).
   9. Si la base rechaza, el diálogo muestra el mensaje y no se cierra; al acertar, toast y la tabla se actualiza sin recargar.
   10. `sales_lead`: misma tabla sin selects ni botones.
   11. Celular de 360 px: la página no desborda (tabla con `overflow-x-auto`).

## Límites

- No modifiques pruebas existentes ni migraciones anteriores: los reemplazos van en la migración nueva.
- No toques `branch_lead`, `branch_lead_names`, `referrer_followup`, `can_verify_shares`, `org_share_list`, `admin_set_collections`.
- Sin dependencias nuevas. Sin `config.toml` ni `.env*`. Sin commit ni push.
- TypeScript estricto, sin `any`. async/await. Formato de los archivos vecinos (prettier del repo).

## Cómo comprobar

No tienes Docker: QA corre la base y el navegador.

```sh
npx vitest run --configLoader runner
npx tsc -b
npx eslint src/features src/lib src/app tests/unit/dutyShifts072.test.ts
```

Antes de entregar, relee la migración completa buscando líneas cortadas o paréntesis sin cerrar.

## Qué entregar

Resumen corto: archivos cambiados, salida de los comandos, dónde se resuelve cada criterio, decisiones propias.
