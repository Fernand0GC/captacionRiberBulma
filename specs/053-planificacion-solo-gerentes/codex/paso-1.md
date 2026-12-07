# Encargo para Codex · Spec 053: Planificación solo para gerentes

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-053`, rama `feat/053-planificacion-solo-gerentes`.
- Lee `CLAUDE.md`, `.specify/memory/constitution.md` y `specs/053-planificacion-solo-gerentes/spec.md` completa
  (decisiones D1–D6 y criterios 1–19).
- **Cuerpos vigentes de la base**: `specs/053-planificacion-solo-gerentes/codex/vigentes.sql` (incluye parches que no
  están completos en ninguna migración sola). Producción puede diferir en detalles: por eso las funciones grandes se
  cambian con **`pg_temp.patch_function`** (texto exacto viejo → nuevo, falla si no lo encuentra), como en
  `supabase/migrations/20261205000100_referrals_supervisor.sql` (pasos 6 y 7). Solo las funciones chicas se redefinen
  enteras.
- Modelos: `20261205000100_referrals_supervisor.sql` (permiso por rol con `permission_applies`, parches, comentario de
  cómo deshacer al inicio), `src/features/auth/access.ts`, `src/features/permissions/permissions.ts`.

## Pruebas que ya existen y hoy fallan

- `supabase/tests/plan_permission_053_test.sql` (pgTAP, 46): contrato de la base.
- `tests/unit/plan_permission_053.test.ts` y `tests/unit/permissions.test.ts` › «cada permiso tiene nombre…».

Deben seguir pasando las demás de `tests/unit`. Algunas pgTAP viejas (`org_assignments_test`, `own_result_test`,
`org_reviews_test`, `day_close_test`, etc.) usan a la encargada o al supervisor para planificar y **van a fallar por la
regla nueva**: no las cambies; QA las ajusta. Solo lista en tu resumen cuáles crees que se afectan.

## Qué construir

1. **Migración `supabase/migrations/20261207000500_plan_permission.sql`** (ya creada con un comentario). En orden:
   1. Comentario inicial de cómo deshacerla (como en la 048).
   2. `profile_permissions`: el `check` de `permission` acepta `'plan'` (hoy `profile_permissions_permission_check`).
   3. `permission_applies`: `'plan'` → `branch_manager` y `field_supervisor`. Lo demás igual.
   4. `permission_set`: parchear la lista fija `not in ('replan_past', 'referrals')` para que acepte `'plan'`.
      (Revisa `permissions_list` y `has_permission` por si tienen otra lista fija.)
   5. **`manages_org(p_branch)`** redefinida (D1): `true` para Sistemas y gerente activos; para el jefe de ventas si
      `manages_branch(p_branch)`; para encargada o supervisor activos **solo si** `app_branch() = p_branch` **y**
      `has_permission('plan')`. Ojo: hoy usa `manages_branch`, que incluye a la encargada; ya no debe bastar.
      Con eso quedan cortados `org_upsert`/`org_save`/`org_save_many`, `org_copy_day_v2`, `org_delete`
      (vía `org_can_replan`), `org_add_subchannel`, `org_add_freelancer`, `org_staff`, `org_set_result` y
      `can_manage`/`can_replan` de `org_list`. No cambies `org_can_replan` salvo que haga falta para el criterio 4
      (debería salir solo, porque empieza por `manages_org`).
   6. **`reviews_org(p_branch) returns boolean`** nueva (D2), `stable security definer set search_path = ''`:
      `manages_org(p_branch)` o (activo, rol `branch_manager` o `field_supervisor`, `app_branch() = p_branch`).
      `revoke` de `public, anon`; `grant` a `authenticated`.
   7. Parchear con `patch_function` en `org_review_sign`, `org_review_summary` (`can_sign` y el filtro), `org_review_thread`
      y `org_review_inbox`: `public.manages_org(` → `public.reviews_org(`. Revisa `org_review_sign_many`.
   8. **Resultado propio** (D3), con `patch_function`:
      - `org_report_result`: `public.app_role() = 'field_assistant'` → `public.app_role() in ('field_assistant',
        'field_supervisor', 'branch_manager')` en `v_own`.
      - `org_list`: en `can_set_result`, `v_role = 'field_assistant' and a.profile_id = auth.uid()` → el mismo trío de
        roles. **No** cambies `v_own_only` (encargada y supervisor siguen viendo toda la sucursal).
2. **Tipos** `src/features/auth/types.ts`: `Permission = 'plan' | 'replan_past' | 'referrals'`.
3. **`src/features/auth/access.ts`**: `PERMISSION_ROLES.plan = ['branch_manager', 'field_supervisor']`;
   `permissionsFrom` acepta `'plan'`. Actualiza el comentario de arriba (la base dice lo mismo con `manages_org`).
4. **`src/features/permissions/permissions.ts`**: `PERMISSION_INFO` empieza con
   `{ key: 'plan', label: 'Planificar', help: 'Crear, editar, copiar y quitar tareas de la Planificación de su sucursal.' }`.
   La ayuda de `replan_past` dice que necesita «Planificar». Revisa que la pantalla `/permisos` muestre la columna nueva
   para encargada y supervisor sin más cambios; si no, ajústala.
5. **Pantalla** `src/features/organization/OrganizationPage.tsx` y vecinos (criterios 13 y 18):
   1. Sin `can_manage` (encargada o supervisor sin «Planificar»): no se ven «Nueva», «Editar», «Quitar», «Copiar día»,
      «Agregar otro…», ni la selección múltiple para editar. Sí se ven el panel de revisión (visto, «Visto a todo»,
      observar) y «Resultado» solo en las filas con `can_set_result`.
   2. Encargada y supervisor siguen viendo el título «Planificación» y toda la sucursal; el auxiliar «Mi plan».
   3. Nada llama a `org_staff` si no hay `can_manage` (hoy solo `AssignmentDialog`; confírmalo).
   4. Si la base responde `forbidden` al guardar un resultado o una firma, el diálogo muestra el mensaje que ya usa el
      proyecto y no se cierra.
6. **`CLAUDE.md`**: agrega al final de la lista de features una entrada corta de `specs/053-planificacion-solo-gerentes/`
   en el mismo estilo.

## Límites

- No modifiques pruebas existentes ni migraciones anteriores.
- No toques el menú (`AppShell.tsx`) ni el router: la ruta y los ítems de menú se quedan como están.
- Sin dependencias nuevas, sin `config.toml` ni `.env*`, sin commit ni push.
- TypeScript estricto, sin `any`; mismo formato que los archivos vecinos.

## Cómo comprobar

No tienes Docker: QA corre la base y el navegador.

```sh
corepack pnpm exec vitest run
corepack pnpm typecheck
corepack pnpm lint
```

Antes de entregar, relee la migración completa buscando líneas cortadas, comillas mal escapadas dentro de
`patch_function` o paréntesis sin cerrar.

## Qué entregar

Un resumen corto con: archivos cambiados; salida de los comandos; dónde se resuelve cada criterio; decisiones propias;
pgTAP viejas que crees afectadas.
