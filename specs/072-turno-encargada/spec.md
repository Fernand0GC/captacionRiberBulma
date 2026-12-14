# Especificación: Organización · Turno de encargada

**Rama**: `feat/072-turno-encargada` · **Creada**: 2026-12-14 · **Estado**: En producción 2026-12-14 (precheck 10/10, migración en una transacción, registrada, poscheck 12/12; merge `a45306b` a main y push). pgTAP 45/45, Vitest 923/923 en main, tsc, lint y build OK, QA navegador 35/35. Falta validar con ventas y cargar los domingos.

**Origen**: pedido de gerencia del 2026-12-13/14. Para que Jessica Cortez cubriera un domingo la pasaron a
`general_manager` y le borraron sus sucursales (San José, Verdolago); eso le dio más que ver (metas, permisos,
replanificar global), dejó San José «Sin gerente» (spec 067) y había que acordarse de volver atrás a mano.
Decisiones tomadas con el usuario en el chat, una por una, el 2026-12-14.

## Qué resuelve

Cada domingo (o feriado) una gerente nacional queda **de turno**: ese día ve y maneja las 12 sucursales con su mismo
rol `sales_lead`. Al día siguiente vuelve sola a ver solo las suyas. Gerencia y Sistemas arman el calendario en
«Mi equipo»; todos ven en una franja quién está de turno hoy.

## Cómo encaja en el sistema

- El alcance de una `sales_lead` sale hoy de `profile_branches`. Se agrega una **función interna** de sucursales
  efectivas (asignadas + todas las activas si hoy está de turno) y las funciones de alcance la usan. Las 42 funciones
  que pasan por `manages_branch` / `scoped_branch` / `scoped_branches` lo heredan sin tocarlas.
- Se reemplazan (en la migración nueva) solo estas, cambiando la lectura de `profile_branches` por la efectiva:
  `manages_branch`, `scoped_branches`, `org_calendar`, `org_list`, `referral_branches`, `_alert_branches`.
- `scoped_branch(p_requested)` con `p_requested` dado ya usa `manages_branch` (hereda); con `null` sigue devolviendo
  la primera **asignada** (su sucursal de siempre como inicio). No se reescribe.
- **No se tocan**: `branch_lead`, `branch_lead_names` (rótulo «Gerente:», D9), `referrer_followup` (lista de quién pide
  referidos: por asignación), `can_verify_shares`, `org_share_list`, `admin_set_collections` (rol `collections`).
- No se toca el rol ni `profile_branches` de nadie (D5).
- App: el perfil (`AuthProvider`) toma `branch_ids` de la nueva `my_branches()`; `branchOptions`, `useBranchScope`,
  Planificación, Calendario y Registrar ya filtran por `branch_ids`, así que muestran las 12 ese día sin más cambios.
- Pantalla: sección nueva «Turnos de encargada» en `/equipo` (`TeamPage`), y franja en `AppShell`.
- Reutiliza: `ColumnFilter` (`src/ui/ColumnFilter.tsx`), `Dialog`, `Select`, `Button`, `laPazDate` (`src/lib/dates.ts`),
  `normalizeText`, `AppError`/mensajes de `src/lib/errors.ts`, `audit_log` como en `volunteer_outing_save`.

## Decisiones (aprobadas por el usuario 2026-12-14)

- **D1 · Cualquier fecha, la pantalla sugiere los domingos.** Cubre feriados sin otro desarrollo.
- **D2 · Una sola encargada por fecha.** Asignar otra reemplaza a la anterior, con aviso y confirmación en pantalla.
- **D3 · Solo una `sales_lead` activa puede quedar de turno.** Ya maneja varias sucursales; a una encargada de sucursal
  (`branch_manager`) la amarran a la suya muchas funciones (`app_branch()`).
- **D4 · Arman el calendario `general_manager` y `admin` (`is_global()`).** Las nacionales lo ven, no lo cambian.
- **D5 · Mismo nivel.** Ese día maneja las 12 con su rol `sales_lead` (lo que una nacional puede en sus sucursales,
  ahora en todas). Sin tocar rol ni `profile_branches`. No gana lo global (permisos, metas de otras nacionales).
- **D6 · Alertas de las 12 ese día** (`_alert_branches` → push y campanita).
- **D7 · Todo el día, 00:00–23:59 hora Bolivia.** Se compara la fecha `(now() at time zone 'America/La_Paz')::date`
  en cada consulta: sin cron. Al cambiar el día deja de ver lo ajeno.
- **D8 · Hoy y futuro se cambian o quitan; lo pasado queda fijo.** Cada alta, cambio o baja va a `audit_log`.
- **D9 · Franja para todos «Turno de hoy: X (todas las sucursales)».** El rótulo «Gerente:» de cada sucursal no cambia.
- **D10 (técnica) · Lo que hizo el domingo queda.** Al vencer solo pierde el acceso. Si la pantalla quedó abierta, la
  app recarga el perfil al cambiar el turno de hoy (ver RF-12) en vez de mostrar errores `forbidden`.
- **D11 (técnica) · Sección visible para `sales_lead`, `general_manager` y `admin`**; encargadas y supervisores solo
  ven la franja.

## Vocabulario

- **Turno de encargada** (BD: `duty_shifts`): una fecha y la nacional que ese día ve todas las sucursales.
- **Sucursales efectivas**: las asignadas en `profile_branches` + todas las activas si hoy está de turno.

## Historias

### H1 · Gerencia arma el calendario (P1)

1. **Dado** gerencia en «Mi equipo», **cuando** abre «Turnos de encargada», **entonces** ve los próximos 8 domingos
   (con o sin encargada) y además cualquier otra fecha ya asignada de hoy en adelante, ordenados por fecha.
2. **Cuando** elige una nacional en un domingo sin turno y pulsa «Asignar», **entonces** la fila muestra su nombre y
   «Asignado por <su nombre>», sin recargar.
3. **Cuando** asigna a otra nacional en una fecha que ya tiene turno, **entonces** ve «El <dom 20/12> ya tiene a
   <Jessica>. ¿Reemplazar por <Katsuko>?»; con «Reemplazar» queda la nueva; con «Cancelar» no cambia nada.
4. **Cuando** pulsa «+ Otra fecha» y elige un feriado (no domingo), **entonces** puede asignarlo igual (D1).
5. **Cuando** pulsa «Quitar» en una fecha de hoy o futura, **entonces** confirma y la fila queda «Sin asignar».
6. Permisos: una `sales_lead` ve la sección en solo lectura (sin selects ni botones); una encargada (`branch_manager`)
   no ve la sección. En la base, `duty_set`/`duty_clear` rechazan con `forbidden` a todo rol que no sea global.
7. Error: asignar o quitar una fecha pasada → `past_date` «No se puede cambiar un turno de un día pasado.»;
   asignar a alguien que no es `sales_lead` activa → `not_sales_lead` «Solo una gerente nacional activa puede quedar
   de turno.» El diálogo muestra el mensaje y no se cierra.
8. «Ver anteriores» muestra los turnos de las últimas 8 semanas, sin botones (D8).

### H2 · La encargada de turno ve todas las sucursales (P1)

1. **Dado** Jessica (`sales_lead`, San José y Verdolago) de turno hoy, **cuando** abre Planificación, Calendario,
   Panel, Metas o Referidos, **entonces** el selector ofrece las 12 sucursales y cada una abre sus datos.
2. **Dado** el mismo turno, **cuando** al otro día abre la app, **entonces** ve solo San José y Verdolago, sin que
   nadie haga nada (D7).
3. **Dado** un turno de **mañana**, hoy sigue viendo solo las suyas.
4. Las demás nacionales siguen viendo las suyas; su rótulo «Gerente:» no cambia y Jessica no aparece como «Gerente:»
   de las 12 (D9).
5. Ese día recibe las alertas de las 12 (`_alert_branches`, D6).
6. Su rol y sus `profile_branches` no cambian en ningún momento (D5).

### H3 · Todos saben quién está de turno (P2)

1. **Dado** un turno hoy, **cuando** cualquier persona con sesión abre la app, **entonces** ve arriba la franja
   «Turno de hoy: Jessica (todas las sucursales)». La propia encargada ve «Estás de turno hoy: ves todas las sucursales».
2. Sin turno hoy no hay franja.
3. **Dado** la app abierta cuando cambia el día (o gerencia asigna/quita el turno de hoy), **cuando** vuelve a la
   pestaña o pasan 5 minutos, **entonces** la franja y las sucursales se actualizan solas (D10).

### H4 · Filtros por columna en la tabla de turnos (P2)

1. Título «Fecha»: orden ascendente/descendente (`aria-sort`).
2. Título «Día»: casillas «Domingo» / «Otro día».
3. Título «Encargada»: casillas por nombre más «Sin asignar», y buscador «contiene» sin tildes ni mayúsculas.
4. Línea «Filtros: … ✕ · Limpiar todo» cuando hay alguno. Los filtros van en la URL de `/equipo`
   (`turno_orden`, `turno_dia`, `turno_encargada`, `turno_q`).

## Requisitos

### Base (migración `supabase/migrations/20261221000100_duty_shifts.sql`)

- **RF-01**: tabla `public.duty_shifts (id uuid pk default gen_random_uuid(), work_date date not null unique,
  profile_id uuid not null references public.profiles(id), created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(), updated_by uuid references public.profiles(id), updated_at timestamptz)`.
  RLS activada, sin políticas; `revoke all` a `anon` y `authenticated`: solo por RPC.
- **RF-02**: `public._duty_today(p_profile uuid) returns boolean` (interna, `stable`, `security definer`,
  `search_path = ''`, sin `grant` a `authenticated`): hay fila en `duty_shifts` con ese perfil y
  `work_date = (now() at time zone 'America/La_Paz')::date`, y el perfil es `sales_lead` activo.
- **RF-03**: `public.effective_branches(p_profile uuid) returns smallint[]` (interna, igual que RF-02): las de
  `profile_branches` del perfil; si `_duty_today(p_profile)`, todas las `branches` activas. Sin duplicados, ordenado
  por id. Arreglo vacío `'{}'` si no tiene ninguna.
- **RF-04**: `public.my_branches() returns smallint[]` (`grant execute` a `authenticated`): `effective_branches(auth.uid())`
  si la persona está activa; si no, `'{}'`.
- **RF-05**: se reemplazan con `create or replace` (misma firma, mismo cuerpo salvo la lectura de sucursales):
  - `manages_branch(b)`: la rama `sales_lead` usa `b = any(public.effective_branches(auth.uid()))`.
  - `scoped_branches(p_requested)`: `sales_lead` sin pedido → `effective_branches(auth.uid())` (vacío → `forbidden`).
  - `org_list(p_from, p_to, p_branches)` y `org_calendar(p_from, p_to, p_branch)`: `sales_lead` sin sucursales pedidas
    → `effective_branches(auth.uid())`.
  - `referral_branches(p_branch)`: rama `sales_lead` → `effective_branches(auth.uid())`.
  - `_alert_branches(p_profile)`: rama `sales_lead` → `b.id = any(public.effective_branches(p.id))`.
  Antes de reescribir cada una, partir del cuerpo **vigente** en la base (`pg_get_functiondef`), no de una migración vieja.
- **RF-06**: `public.duty_today() returns jsonb` (`authenticated`, persona activa; si no, `forbidden`):
  `{"work_date","profile_id","full_name"}` del turno de hoy, o `null` si no hay (o la persona de turno ya no es
  `sales_lead` activa).
- **RF-07**: `public.duty_list(p_from date, p_to date) returns jsonb` (persona activa con rol `sales_lead`,
  `general_manager` o `admin`; si no, `forbidden`; `p_to - p_from > 400` → `range_too_long`):
  `{"rows":[{"id","work_date","profile_id","full_name","created_by_name","updated_by_name","updated_at","editable"}],
  "candidates":[{"id","full_name"}], "can_edit": bool, "today": date}`. `editable` = `can_edit and work_date >= hoy`.
  `candidates` = `sales_lead` activas ordenadas por nombre (vacío si no `can_edit`). `rows` ordenadas por fecha.
- **RF-08**: `public.duty_set(p_date date, p_profile uuid) returns jsonb`: solo `is_global()` activo (`forbidden`);
  `p_date < hoy` → `past_date`; `p_profile` no es `sales_lead` activa → `not_sales_lead`. Inserta o reemplaza la fila
  de esa fecha (`updated_by/updated_at` al reemplazar). Devuelve `{"id","work_date","profile_id",
  "replaced_profile_id","replaced_name"}` (los `replaced_*` en `null` si no había otra o era la misma). Misma persona
  que ya estaba: no cambia nada ni escribe historial. Escribe `audit_log (table_name 'duty_shifts', row_id, actor_id,
  acting_by = public.acting_actor(), old, new)`.
- **RF-09**: `public.duty_clear(p_date date) returns void`: mismas reglas de permiso y `past_date`; sin fila →
  `not_found`; borra y escribe `audit_log` con `new = null`.
- **RF-10**: Todas las nuevas: `security definer`, `set search_path = ''`, `revoke all ... from public, anon`;
  `grant execute` a `authenticated` solo a `my_branches`, `duty_today`, `duty_list`, `duty_set`, `duty_clear`.

### App

- **RF-11**: `AuthProvider.fetchProfile` pide `my_branches()` junto al perfil; si responde, `branch_ids` = eso; si
  falla, cae a las de `profile_branches` (como hoy). El perfil suma `on_duty: boolean`.
- **RF-12**: `src/features/duty/`: `api.ts` (`useDutyToday` con `queryKey ['duty-today', laPazDate()]`,
  `refetchOnWindowFocus`, `refetchInterval` 5 min; `useDutyList(from, to)`; `useDutySet`, `useDutyClear` que
  invalidan lista y turno de hoy), `DutyBanner.tsx` (en `AppShell`, arriba del contenido), `DutySection.tsx`
  (en `TeamPage`), `duty.ts` (lógica pura). Si `useDutyToday` dice que la persona está o no de turno y no coincide
  con `profile.on_duty`, llama `refreshProfile()` una vez.
- **RF-13**: Lógica pura en `src/features/duty/duty.ts`, con pruebas Vitest en `tests/unit/dutyShifts072.test.ts` (tipo `DutyShift` = fila de `duty_list.rows`;
  `DutyRow` = igual con `id`, `profile_id` y `full_name` en `null` si la fecha no tiene turno):
  - `upcomingSundays(today: string, n: number): string[]` — hoy incluido si es domingo; fechas `AAAA-MM-DD`.
  - `dutyRows(rows, today, n = 8): DutyRow[]` — une los próximos `n` domingos (sin turno → `profile_id: null`)
    con las filas reales de hoy en adelante; sin duplicar fechas; ordenado por fecha.
  - `pastRows(rows, today, weeks = 8)` — filas con `work_date` en `[today - 7*weeks, today)`, la más reciente primero.
  - `replaceQuestion(row, candidateName): string | null` — el texto de D2 o `null` si la fecha no tenía turno o es la misma.
  - `dayKind(date): 'sunday' | 'other'` y `dayLabel(date)` → «dom 20/12».
  - `filterDutyRows(rows, { dia, encargada, q, orden })` — filtros de H4 (`encargada`: lista de `profile_id`, `'none'` = Sin asignar; `dia`: `'sunday' | 'other'`; `orden`: `'asc' | 'desc'`, por defecto asc).
  - Todas las fechas como texto `AAAA-MM-DD` en hora de Bolivia (sin `new Date()` local para comparar días).
- **RF-14**: Mensajes en `src/lib/errors.ts`: `past_date`, `not_sales_lead`, `range_too_long` (y `not_found` si no existe).

## Criterios de éxito

- Cada escenario tiene prueba de base (pgTAP), de lógica (Vitest) o un `ok()` de QA en el navegador.
- Gerencia asigna los domingos del mes en menos de un minuto sin salir de «Mi equipo».
- El lunes nadie tiene que hacer nada para que la encargada vuelva a sus sucursales.
- Ninguna prueba existente deja de pasar (comparar contra las que ya fallaban en local, ver memoria del proyecto).

## Fuera de alcance (después)

- Rotación automática (repetir un orden de nacionales cada semana).
- Turno de varias personas o por grupo de sucursales.
- Turno con horas (desde/hasta) distintas del día completo.
- Avisar por push a la encargada la víspera.

## Por validar con ventas

- Quién cubre cada domingo de diciembre (cargarlo en producción tras el pase).
- Si la franja también debe verse para auxiliares y volanteras (hoy: todos los que tienen sesión).
- Verdolago sigue asignada a Isabel Vega y a Jessica (pendiente de la 067).

## Nota de pase a producción

- Archivos en `RB-union/`: `precheck-072-produccion.sql` (10 OK en prod el 14/12), `pase-072-migracion.sql`
  (= migración `20261221000100_duty_shifts.sql`), `poscheck-072-produccion.sql` (todo OK; el punto 7 pide 0 turnos),
  `reversion-072-produccion.sql` (devuelve las 6 funciones y quita tabla y RPC; borra turnos cargados).
- Orden: precheck → migración (una transacción) → `migration repair 20261221000100 --status applied` → poscheck →
  merge de `feat/072-turno-encargada` en `main` y push (Vercel despliega la app). Sin variables de entorno nuevas.
- Archivos compartidos tocados: `src/ui/Select.tsx` (tamaño compacto y `aria-label`, compatible), `AuthProvider`,
  `AppShell`, `router` (`/equipo` acepta `turno_*`), `errors.ts`.
- Riesgo nuevo: una sales_lead de turno maneja todas las sucursales ese día (por diseño). Solo gerencia y Sistemas
  asignan turnos; todo cambio queda en `audit_log`.
- Pruebas pgTAP que ya fallaban en local antes de este cambio (13 archivos, mismos conteos con y sin la 072):
  acomodo_tienda_channel, ajustes_ventas_2, capture_high_interest, capture_task, daily_sales_channels, day_close,
  followup, list_prospects, org_catalog, panel_official_sales, referrals, strategy_day, volunteer_outings.
