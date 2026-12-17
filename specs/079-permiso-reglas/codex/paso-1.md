# Encargo para Codex · Spec 079: permiso por persona «Reglas»

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-079`, rama `feat/079-permiso-reglas`.
- Lee `CLAUDE.md`, `.specify/memory/constitution.md` y **`specs/079-permiso-reglas/spec.md` completa** (D1–D5 y
  C1–C9 mandan).
- Modelos a seguir:
  - Permiso nuevo en la base: `supabase/migrations/20261207000500_plan_permission.sql` (check de
    `profile_permissions`, `permission_applies`, `pg_temp.patch_function` sobre `permission_set`).
  - `permission_set` y `permissions_list` vigentes: `supabase/migrations/20261205000100_referrals_supervisor.sql`
    (más el parche de la 053 sobre `permission_set`).
  - Candado del reglamento: `public.rulebook_can()` en `supabase/migrations/20261226000100_rulebook.sql`.
  - Guarda de ruta por función: `RequireRole allow={canSeeReferrals}` en `src/app/router.tsx`; menú con `allow`
    en `src/app/AppShell.tsx` (`PERMISSIONS_NAV`, Referidos).

## Pruebas que ya existen y hoy fallan

- `supabase/tests/rulebook_permission_079_test.sql` (46): contrato de la base. Léela entera.
- `tests/unit/rulebook_permission_079.test.ts`: `permissionApplies`, `hasPermission`, `permissionsFrom`,
  `canSeeRulebook`, `canGrantRulebook`, `PERMISSION_INFO`, `permissionsFor(role, globalGrantor?)`, `withPermission`.
- `tests/unit/permissions.test.ts` y `tests/unit/plan_permission_053.test.ts`: ya actualizadas para esperar
  `'rulebook'` al final de `PERMISSION_INFO`.

Deben seguir pasando: `supabase/tests/rulebook_078_test.sql`, `plan_permission_053_test.sql` y toda la suite Vitest.

## Qué construir

1. **Migración `supabase/migrations/20261227000100_rulebook_permission.sql`** (ya creada, solo con un comentario).
   Encabezado con cómo deshacerla (como la 053). Pasos:
   1. Check de `profile_permissions.permission`: agregar `'rulebook'`.
   2. `permission_applies`: `'rulebook'` → `p_role in ('sales_lead', 'branch_manager', 'field_supervisor')`; las
      demás ramas iguales.
   3. `permission_set`:
      - acepta `'rulebook'` en la lista de permisos válidos;
      - **`'rulebook'` solo con `v_global`** (Gerencia, Sistemas o Sistemas actuando): un jefe de ventas recibe
        `forbidden` y no se guarda nada, para cualquier persona, también para sí mismo. Este chequeo va **antes**
        de cualquier otra validación de la persona;
      - alcance de la persona: hoy usa `manages_branch(v_t.branch_id)`, que con un jefe (sin `branch_id`) no
        sirve. Para `v_global` no cambia nada; para el jefe de ventas sigue igual (el jefe nunca puede tocar a
        otro jefe: con `rulebook` ya cortó antes, y `plan`/`referrals`/`replan_past` no aplican a `sales_lead`).
      - El resto (rol aplica → `invalid_input` detail `role`, inactivo, auditoría) sin cambios.
      Hazlo con `create or replace` completo a partir del texto vigente o con `pg_temp.patch_function`; si usas el
      parche y no encuentra el texto, debe abortar.
   4. `permissions_list(p_branch)`: además de encargadas y supervisores, **solo cuando lo pide `v_global`**, filas de
      los `sales_lead` activos: `branch_id` `null`, `branch_name` = nombres de sus sucursales de
      `profile_branches` separados por `', '` en orden alfabético, `role` `'sales_lead'`, `permissions` como las
      demás. Con `p_branch`, solo los jefes que tienen esa sucursal. Orden: primero los jefes de ventas (por
      nombre), después lo de hoy. El jefe de ventas que consulta nunca ve filas `sales_lead`.
   5. `rulebook_can()`: `app_is_active() and (app_role() in ('general_manager', 'admin') or has_permission('rulebook'))`.
      Verifica que `has_permission` ya combine `permission_applies` con el rol actual (C7); si no, que lo haga.
   Todas las funciones conservan `security definer`, `search_path = ''`, sus `revoke`/`grant`.
2. **App**:
   - `src/features/auth/types.ts`: `Permission` suma `'rulebook'`.
   - `src/features/auth/access.ts`: `PERMISSION_ROLES.rulebook`; `permissionsFrom` acepta `'rulebook'`;
     `canSeeRulebook(p: Who)` = `GLOBAL_ROLES` o `hasPermission(p, 'rulebook')`;
     `canGrantRulebook(p: Who, acting: boolean)` = `acting || GLOBAL_ROLES.includes(p.role)`.
   - `src/features/permissions/permissions.ts`: `PermissionRow.branch_id: number | null`; `PERMISSION_INFO` suma al
     final `{ key: 'rulebook', label: 'Reglas', help: 'Ver, escribir y publicar el reglamento de Captación, como Gerencia.' }`;
     `permissionsFor(role, globalGrantor = false)`: `rulebook` solo si `globalGrantor`.
   - `src/features/permissions/PermissionsPage.tsx`: llama `permissionsFor(r.role, canGrantRulebook(profile, acting))`
     (obtén `acting` como lo hace el menú/guarda de Permisos); la ayuda de arriba muestra «Reglas» solo a quien puede
     otorgarlo; un jefe de ventas en la lista se lee «Jefe de ventas · <sus sucursales> · <usuario>»; el texto de
     lista vacía no debe decir solo «encargadas ni supervisores» si el que mira es Gerencia (ajústalo con criterio).
   - `src/app/AppShell.tsx`: el ítem «Reglas» pasa a `allow: canSeeRulebook`.
   - `src/app/router.tsx`: `rulebookLayout` pasa a `RequireRole allow={canSeeRulebook}`.
3. Criterios que QA prueba en el navegador:
   1. Gerente en `/permisos`: ve a «Jefe de Ventas Prueba» con sus sucursales y la casilla «Reglas»; la marca y sale el
      aviso de guardado como las demás.
   2. Ese jefe, al recargar: ve «Reglas» en el menú, entra a `/reglas`, edita y publica.
   3. Jefe sin casilla: no ve «Reglas»; `/reglas` a mano no entra (mismo comportamiento que hoy).
   4. Jefe en `/permisos`: no ve la columna «Reglas» ni a otros jefes; sus otras casillas siguen igual.
   5. Celular de 360 px: la fila del jefe con varias sucursales no desborda.

## Límites

- No modifiques pruebas existentes ni migraciones anteriores: los reemplazos van en la migración nueva.
- No toques «Verificar compartidas» ni `GLOBAL_ROLES` (manda también qué sucursales se ven).
- Sin dependencias nuevas. Sin `config.toml` ni `.env*`. Sin commit ni push.
- TypeScript estricto, sin `any`. Mismo formato que los archivos vecinos.

## Cómo comprobar

No tienes Docker: QA corre la base y el navegador.

```sh
corepack pnpm exec vitest run
corepack pnpm typecheck
corepack pnpm lint
```

Antes de entregar, relee la migración completa buscando líneas cortadas o paréntesis sin cerrar.

## Qué entregar

Un resumen corto con: archivos cambiados; salida de los comandos; dónde se resuelve cada criterio; decisiones propias.
