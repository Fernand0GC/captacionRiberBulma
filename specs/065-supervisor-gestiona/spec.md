# Especificación: Supervisor gestiona el seguimiento y el reparto de su sucursal

**Rama**: `feat/065-supervisor-gestiona` · **Creada**: 2026-12-12 · **Estado**: Implementada en local (2026-12-12), sin push ni producción. Evidencia: pgTAP
`supervisor_branch_lead_test.sql` 216/216 y 85 archivos sin regresiones frente a `linea-base-pgtap.txt` (los fallos
restantes son previos y ajenos); ciclo `reverso.sql` → migración OK; Vitest 871; `tsc`, lint y build OK; navegador
36/36 (`qa/qa-navegador.mjs`); QA independiente en dos rondas (`qa/qa-independiente-1.md`, `-2.md`).

**Origen**: pedido de Ventas (2026-12-12), caso Yasser Rodriguez (supervisor, una sucursal): «El perfil de supervisor
no puede ver el seguimiento del personal, tampoco puede repartir clientes». No es un error: el supervisor es rol de
campo y las pantallas de gestión exigen `is_manager()` / `manages_branch()`. Reemplaza la **048 D4** («no abrir
`assign_prospects` al supervisor») y, para el supervisor, la regla de la **045** «el supervisor no ve montos».
Retoma la idea de la **003** (el supervisor reemplaza a la encargada en su sucursal).

## Qué resuelve

El supervisor ve el seguimiento de su personal (Captaciones, Seguimientos, Actividad, Del día, Agenda de recontacto,
Panel), reparte y reasigna clientes, y maneja las salidas de volanteras con su pago, igual que la encargada y solo en
su sucursal. No edita los datos de una captación ni administra cuentas.

## Cómo encaja en el sistema

- Se reutilizan las pantallas existentes: `/gestion`, `/repartir`, `/panel`, `/equipo`. No hay pantallas nuevas.
- Se abren funciones de base puntuales; **no** se toca `is_manager()` ni `manages_branch()` (las usan ~40 funciones:
  ventas, metas, permisos, planificación, edición de captaciones).
- Dos ayudantes nuevos en la base (nombres definitivos):
  - `public.supervises_branch(b smallint) returns boolean`: `app_is_active()` y `app_role() = 'field_supervisor'` y
    `app_branch() = b`.
  - `public.leads_branch(b smallint) returns boolean`: `manages_branch(b) or supervises_branch(b)`.
  - `public.is_branch_lead() returns boolean`: `is_manager() or (app_is_active() and app_role() = 'field_supervisor')`.
- App: una lista de roles nueva `BRANCH_LEAD_ROLES = ['field_supervisor', ...MANAGER_ROLES]` en
  `src/features/auth/types.ts`, usada por el menú (`AppShell.tsx`) y por la guarda de esas cuatro rutas.

## Decisiones

- **D1 · Por rol, no por permiso por persona.** Todo `field_supervisor` activo lo recibe. Decisión del usuario: es lo
  que pidió Ventas. Reemplaza 048 D4.
- **D2 · Igual que la encargada, solo su sucursal** (`app_branch()`). Mismas reglas de fecha que ya tiene la encargada
  (no se agrega ninguna): por ejemplo, editar salidas de días pasados sigue siendo de jefe de ventas, gerente y Sistemas
  (`can_edit_past`).
- **D3 · No edita datos de la captación.** `update_prospect` sigue con `manages_branch`; en `get_prospect`,
  `can_edit` es falso para el supervisor. `void_prospect` ya es solo de Sistemas (sin cambio).
- **D4 · Mi equipo: salidas sí, cuentas no.** El supervisor ve las volanteras y sus salidas **con el pago**, registra,
  edita y elimina salidas como la encargada. **No** crea, edita, activa/desactiva ni elimina cuentas (`admin-users`
  sigue igual; en la pantalla no aparecen «Nueva volantera», el interruptor activo ni el menú ⋮ para él).
- **D5 · `scoped_branches` para el supervisor = su sucursal.** Hoy cae en la rama `else` y con `p_requested` nulo
  devuelve `null` (= todas). Se agrega el caso `field_supervisor` igual que `branch_manager`: otra sucursal →
  `forbidden`. Afecta también a `goals_for_day`, `monthly_goals_progress` y `channel_performance` (Metas y
  Rendimiento, que el supervisor ya usa): deben seguir funcionando para su sucursal.
- **D6 · Gestiones del cliente.** `can_work_prospect` suma `supervises_branch(p_branch)`: el supervisor puede registrar
  gestiones en clientes de su sucursal aunque no los tenga asignados, como la encargada.
- **D8 · Reasignar desde la ficha.** `get_prospect` suma `can_assign` (`leads_branch` de la sucursal y cliente
  activo); la ficha usa `can_assign` para el selector de responsable y `can_edit` solo para editar datos. Así el
  supervisor reasigna también desde la ficha (hallazgo 9 de la QA independiente).
- **D9 · La caché se vacía al cambiar de usuario.** Hallazgo previo (QA independiente, 1): al cerrar sesión la caché
  de React Query sobrevive y quien entra después en el mismo navegador puede ver por unos segundos datos de la
  sesión anterior. Se corrige aquí porque es de seguridad, es mínimo y la 065 amplía quién gestiona.
- **D7 · Cambio por fragmentos.** Las funciones se cambian reemplazando solo la línea de la guarda (patrón
  `pg_temp.patch_function` de la 017/048) para no pisar parches que tenga producción.

## Historias

### H1 · Ver el seguimiento del personal (P1)

1. **Dado** un supervisor activo de la sucursal A, **cuando** entra a la app, **entonces** ve en el menú Panel,
   Captaciones, Repartir y Mi equipo, además de lo que ya tenía.
2. **Dado** ese supervisor, **cuando** abre `/gestion` (Captaciones, Seguimientos, Actividad, Del día con la Agenda de
   recontacto), **entonces** ve solo datos de la sucursal A, con los mismos números que ve la encargada de A.
3. **Dado** ese supervisor, **cuando** abre `/panel`, **entonces** ve los KPIs, ventas por medio, alertas de calidad
   y estrategias del día de la sucursal A.
4. **Permisos**: si pide la sucursal B (parámetro `p_branch`/`branch_id`), la base responde `forbidden`. Si no pide
   sucursal, recibe solo A (nunca todas).
5. **Permisos**: un auxiliar, un volantero y un supervisor **inactivo** siguen recibiendo `forbidden` en todas estas
   funciones y no ven esas opciones del menú.

### H2 · Repartir y reasignar (P1)

1. **Dado** el supervisor de A, **cuando** usa `/repartir`, **entonces** reparte las captaciones sin asignar de A
   entre auxiliares, supervisores y encargados activos de A (`distribution_preview`, `distribute_prospects`).
2. **Dado** el supervisor de A, **cuando** reasigna desde Captaciones, Seguimientos, Actividad o Atrasados de la Agenda,
   **entonces** `assign_prospects` lo hace y queda en `assignment_events` a su nombre.
3. **Dado** el supervisor de A, **cuando** usa «Poner para hoy» u «Ocultar» en Clientes asignados, **entonces** se
   guarda igual que para la encargada (`set_contact_priority`, `set_assigned_hidden`, `hide_assigned_contacted`).
4. **Permisos**: reasignar un cliente de B → `forbidden`; a una persona de B → `invalid_input` (igual que la
   encargada, validación de destinatario que ya existía).
5. **Dado** el supervisor de A, **cuando** abre la ficha de un cliente activo de A, **entonces** puede cambiar el
   responsable (D8) pero no editar datos.

### H3 · No edita captaciones (P1)

1. **Dado** el supervisor de A, **cuando** abre la ficha de un cliente de A, **entonces** la ve (`get_prospect`) con
   `can_edit = false` y la pantalla no ofrece editar datos.
2. **Permisos**: `update_prospect` con un cliente de A → `forbidden`. `void_prospect` → `forbidden`.
3. **Dado** el supervisor de A, **cuando** registra una gestión en un cliente de A asignado a otra persona,
   **entonces** se guarda (`add_followup`).

### H4 · Mi equipo: salidas con pago (P1)

1. **Dado** el supervisor de A, **cuando** abre `/equipo`, **entonces** ve las volanteras de A (`team_members`) y sus
   salidas con el pago en Bs (`volunteer_outings`).
2. **Dado** el supervisor de A, **cuando** registra, edita o elimina una salida de hoy en A, **entonces** se guarda con
   `audit_log` a su nombre.
3. **Permisos**: salida en B → `forbidden`. Editar una salida de un día pasado → mismo rechazo que la encargada.
4. **Permisos**: no ve «Nueva volantera», el interruptor activo ni el menú ⋮; `admin-users` sigue rechazándolo.

### H5 · Lo que no cambia (P1, regresión)

1. Encargada, jefe de ventas, gerente y Sistemas ven y hacen exactamente lo mismo que antes.
2. El supervisor sigue sin `update_prospect`, Planificación sin «Planificar» (053), `/permisos`, `/admin/*`.
3. Metas y Rendimiento del supervisor siguen funcionando para su sucursal.

## Requisitos

- **RF-01**: Migración `supabase/migrations/20261214000100_supervisor_branch_lead.sql` con `supervises_branch`,
  `leads_branch`, `is_branch_lead` (`stable security definer set search_path = ''`, `grant execute` a
  `authenticated`).
- **RF-02**: En estas funciones la guarda `is_manager()` pasa a `is_branch_lead()` y `manages_branch(x)` pasa a
  `leads_branch(x)` (solo donde decide acceso o filtra filas de sucursal):
  `list_prospects`, `staff_options`, `assign_prospects`, `assignee_options`, `list_followup_status`,
  `agent_activity`, `daily_report`, `recontact_agenda`, `list_agent_assigned`, `list_agent_contacts`,
  `set_assigned_hidden`, `hide_assigned_contacted`, `set_contact_priority`, `distribution_preview`,
  `distribute_prospects`, `distribution_dates_summary`, `dashboard_metrics`, `daily_sales_by_channel`,
  `data_quality_alerts`, `strategy_day`, `team_members`, `volunteer_outings`, `volunteer_outing_save`,
  `volunteer_outing_delete`, `get_prospect` (solo el acceso de lectura; `can_edit` sigue con `manages_branch`),
  `can_work_prospect`. Si alguna arma su alcance con `scoped_branch` (singular), el supervisor queda en su sucursal.
- **RF-03**: `scoped_branches` y `scoped_branch` (si aplica) tratan `field_supervisor` como `branch_manager` (D5).
- **RF-04**: Sin cambios: `is_manager`, `manages_branch`, `update_prospect`, `void_prospect`, `admin-users`,
  `permission_*`, `org_*`, `daily_sales_*`.
- **RF-05**: App: `BRANCH_LEAD_ROLES` en `types.ts`; `AppShell.tsx` usa esa lista para Panel, Captaciones, Repartir y
  Mi equipo; `router.tsx` pone esas cuatro rutas bajo una guarda con `BRANCH_LEAD_ROLES` (el resto de `manageLayout`
  queda igual). El selector de sucursal se comporta para el supervisor como para la encargada (fijo en la suya).
- **RF-06**: Mi equipo oculta para `field_supervisor` «Nueva volantera», el interruptor activo y el menú ⋮ (D4).

## Criterios de éxito (evidencia exigida)

- pgTAP `supabase/tests/supervisor_branch_lead_test.sql`: por cada función de RF-02, supervisor de A **pasa** en A y
  recibe `forbidden` en B; auxiliar y supervisor inactivo → `forbidden`; `update_prospect` y `void_prospect` →
  `forbidden`; `scoped_branches(null)` del supervisor = `{A}`; `get_prospect` → `can_edit = false`.
- Paridad: `agent_activity` y `recontact_agenda` del supervisor de A = las de la encargada de A (mismos números).
- Las suites pgTAP existentes que pasaban en `main` siguen pasando (comparar con la línea base; hay ~10 que ya fallaban
  por datos locales).
- Vitest, `tsc`, lint y build en verde.
- QA en navegador con un supervisor: menú, `/gestion` (4 vistas), reasignar, `/repartir`, `/panel`, `/equipo`
  (registrar salida, ver pago, sin botones de cuentas), ficha sin editar; y con una encargada, que nada cambió.
  Un `ok()` por criterio, también a 360 px.

## Observación del uso real (después de producción)

- Semana 1: Yasser y los demás supervisores usan las pantallas. Medir en producción, solo lectura:
  `assignment_events` y `audit_log` con autor supervisor (repartos, reasignaciones, salidas) por día.
- Preguntar a Ventas al cabo de la semana si les sirvió y si apareció algo que el supervisor no debería poder hacer.
- Señales de alerta: reasignaciones masivas de un supervisor, salidas editadas fuera de su horario.

## Hallazgos previos (QA independiente, 2026-12-12) que no corrige esta spec

Valen igual para la encargada; el supervisor los hereda por D2. Quedan para una tarea aparte:
- La ficha muestra datos de duplicados registrados en otra sucursal (`get_prospect`, historial de duplicados).
- Personal trasladado: «Mi equipo», «Repartir» y salidas cuentan captaciones o pendientes de su sucursal anterior.
- `add_followup` devuelve el estado del cliente en un reintento antes de comprobar actividad/alcance.
- `set_assigned_hidden` / `set_contact_priority` aceptan «cliente de A, persona de B».
- Corregido aquí: con responsable nulo `get_prospect` no rechazaba (`p_assigned is not null` en `can_work_prospect`).
  El `reverso.sql` lo reabre: si se revierte, reponer esa línea.

## Fuera de alcance (después)

- Que el supervisor cree o administre cuentas de volanteras.
- Supervisores con varias sucursales (hoy no existen; Yasser tiene una).

## Por validar con Ventas

- Que el supervisor pueda registrar gestiones en clientes de otros (D6).

## Nota para Fer (despliegue)

- Migración única: `supabase/migrations/20261214000100_supervisor_branch_lead.sql`. Cambia 31 funciones **por
  fragmentos** (`pg_temp.patch_function`); si producción tiene una función con texto distinto, la migración falla
  entera y no aplica nada (correr con `-1`). En ese caso, avisar: no forzar.
- Sin variables de entorno nuevas. Sin cambios en funciones edge.
- Verificar después: entrar como un supervisor → menú con Panel, Captaciones, Repartir y Mi equipo, solo su sucursal;
  una encargada ve lo mismo que antes.
- Volver atrás: `specs/065-supervisor-gestiona/reverso.sql` con `-1` y luego redeploy del front anterior. Ojo: el
  reverso reabre el hueco de la ficha sin responsable (ver «Hallazgos previos»).
- Front: además del menú y las rutas, la caché de React Query se vacía al cambiar de usuario (`AuthProvider.tsx`,
  `sessionQueryClient.ts`, `guards.tsx`).
