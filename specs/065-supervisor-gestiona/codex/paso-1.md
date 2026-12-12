# Encargo para Codex · Spec 065: el supervisor gestiona su sucursal

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-065`, rama `feat/065-supervisor-gestiona`.
- Lee `CLAUDE.md`, `.specify/memory/constitution.md` y `specs/065-supervisor-gestiona/spec.md` completa: decisiones
  D1–D7 y RF-01 a RF-06 mandan.
- Modelos a seguir:
  - Cambio de funciones por fragmentos con `pg_temp.patch_function`: `supabase/migrations/20261212000200_rejected_result.sql`
    y `20261207000600_shift_hours.sql`. Producción puede tener parches que la base local no tiene: **nunca reescribas
    una función entera**; reemplaza solo la línea de la guarda y haz que la migración falle (`raise exception`) si el
    fragmento buscado no aparece, para que no pase en silencio.
  - Reglas de acceso de la app: `src/features/auth/access.ts` y `src/features/auth/types.ts`.
  - Menú: `src/app/AppShell.tsx` (`MANAGE_NAV`, `FIELD_NAV`, línea `const base = MANAGER_ROLES.includes(...)`).
  - Rutas: `src/app/router.tsx` (`manageLayout` con `RequireRole roles={MANAGER_ROLES}`).
  - Alcance de sucursal en pantalla: `useManageScope` en `src/features/prospects/ManageFilterBar.tsx`.
- Se reutiliza **sin modificar**: `is_manager()`, `manages_branch()`, `update_prospect`, `void_prospect`,
  `permission_*`, `org_*`, `daily_sales_*`, la función edge `admin-users`.

## Pruebas que ya existen y hoy fallan

- `supabase/tests/supervisor_branch_lead_test.sql` (122 aserciones, 49 en rojo): **paridad** — cada función se corre
  como encargada de la sucursal 5 y como supervisor de la 5 y el resultado o el error debe ser idéntico; además
  `scoped_branches(null)` del supervisor = `{5}`, `get_prospect` con `can_edit = false`, `update_prospect`/
  `void_prospect` siguen `forbidden`, auxiliar y supervisor inactivo siguen `forbidden`.
- Aserciones invertidas por cambio de contrato (spec 065): `agenda_reassign`, `assigned_hidden`, `contact_priority`,
  `followup`, `panel_official_sales`, `prospect_detail`, `referrals_supervisor`, `rejected_063`, `strategy_day`,
  `volunteer_outings` (`*_test.sql`).
- `tests/unit/branchLead065.test.ts`: `BRANCH_LEAD_ROLES` en `types.ts` y `canManageVolunteerAccounts(role)` en
  `access.ts`.

Deben seguir pasando todas las demás pruebas pgTAP y Vitest (línea base en
`specs/065-supervisor-gestiona/linea-base-pgtap.txt`; los fallos que ya están ahí son previos y ajenos).

## Qué construir

1. **Migración `supabase/migrations/20261214000100_supervisor_branch_lead.sql`** (ya creada, solo con un comentario):
   - `public.supervises_branch(b smallint)`, `public.leads_branch(b smallint)`, `public.is_branch_lead()` exactamente
     como en la spec («Cómo encaja»), `language sql stable security definer set search_path = ''`, con `revoke` a
     `public`/`anon` y `grant execute` a `authenticated` (igual que `manages_branch`).
   - RF-02: en cada función listada, la guarda `public.is_manager()` → `public.is_branch_lead()` y el
     `public.manages_branch(<x>)` que decide acceso o filtra filas de sucursal → `public.leads_branch(<x>)`.
     Excepción: en `get_prospect`, `v_manage` (que da `can_edit`) sigue con `manages_branch`; el acceso de lectura
     usa `leads_branch`. En `volunteer_outings`, `can_edit_past` no cambia.
   - RF-03: `scoped_branches` y `scoped_branch`: caso `field_supervisor` igual que `branch_manager`.
   - `can_work_prospect`: `manages_branch(p_branch)` → `leads_branch(p_branch)` (D6).
   - Revisa cada función de RF-02 en su definición actual (búscala en `supabase/migrations/`, la última que la
     redefine): si hay otra comprobación de rol escrita a mano (`app_role() in (...)`) que deje fuera al supervisor
     en un camino que la encargada sí recorre, ajústala igual y anótalo en tu resumen.
2. **Tipos**: `BRANCH_LEAD_ROLES: AppRole[] = ['field_supervisor', ...MANAGER_ROLES]` en `src/features/auth/types.ts`.
   `MANAGER_ROLES` no cambia.
3. **Acceso**: `canManageVolunteerAccounts(role: AppRole): boolean` en `src/features/auth/access.ts` (true para
   `MANAGER_ROLES`, false para el resto).
4. **Pantallas** (criterios que QA prueba en el navegador con el supervisor `sup.verdolago`, sucursal 5):
   1. Menú del supervisor: aparecen **Panel**, **Captaciones**, **Repartir** y **Mi equipo**, además de lo que ya
      tenía (Mis contactos, Registrar, Planificación, Calendario, Metas, Rendimiento, Referidos si tiene permiso).
      Sin «Permisos» ni «Usuarios». El orden sigue el de `MANAGE_NAV`.
   2. Rutas `/panel`, `/gestion`, `/repartir` y `/equipo` aceptan `BRANCH_LEAD_ROLES`; el resto de lo que cuelga de
      `manageLayout` sigue igual (si hay otras rutas ahí, no se abren al supervisor).
   3. En esas pantallas el supervisor queda fijo en su sucursal, igual que la encargada (sin selector de sucursal).
   4. `/gestion`: Captaciones, Seguimientos, Actividad y Del día (Agenda de recontacto) cargan y permiten
      Seleccionar/Asignar, Ocultar y «Poner para hoy». La ficha del cliente no ofrece editar datos.
   5. `/equipo`: se ven las volanteras y las salidas **con el pago**; «Registrar salida» funciona. Para el supervisor
      **no** se muestran «Nueva volantera», el interruptor de activo ni el menú ⋮ de cada volantera
      (`canManageVolunteerAccounts`).
   6. La encargada, el jefe de ventas y el gerente ven exactamente lo mismo que antes.
   7. Celular de 360 px: ninguna de las cuatro páginas desborda (no deberían cambiar de diseño).

## Límites

- No modifiques pruebas existentes ni migraciones anteriores: todo va en la migración nueva.
- No toques `is_manager`, `manages_branch`, `update_prospect`, `void_prospect`, `admin-users` ni `supabase/functions`.
- Sin dependencias nuevas. Sin `config.toml` ni `.env*`. Sin commit ni push.
- TypeScript estricto, sin `any`. Mismo formato que los archivos vecinos.

## Cómo comprobar

No tienes Docker: QA corre la base y el navegador.

```sh
npx vitest run
npx tsc -b
npx eslint .
```

Antes de entregar, relee la migración completa buscando líneas cortadas, paréntesis sin cerrar y fragmentos de
reemplazo que no coincidan con el texto real de la función.

## Qué entregar

Un resumen corto con:
- los archivos cambiados;
- la salida de los comandos;
- la lista de funciones tocadas y el fragmento exacto reemplazado en cada una;
- dónde se resuelve cada criterio de pantalla;
- las decisiones propias.
