# Especificación: Referidos para el supervisor (permiso por persona)

**Rama**: `feat/048-referidos-supervisor` · **Creada**: 2026-12-05 · **Estado**: Implementada en local (2026-12-05), sin push. Evidencia: pgTAP `referrals_supervisor_test.sql` 24/24 y permisos, carga, rango y seguimiento de referidos en verde; Vitest 669; `tsc`, lint y build OK; QA en navegador 9/9 (gerente otorga en Permisos, supervisor ve el menú, Reporte, Cargar y Seguimiento).

**Origen**: pedido del usuario (2026-12-05): «Habilitar este espacio de referidos a encargados y supervisores». Los
encargados ya lo tienen con el permiso «Referidos» de la spec 029 (se activa en `/permisos`). Para los supervisores el
usuario eligió que **carguen y hagan seguimiento**, igual que la encargada.

## Qué resuelve

Hoy el permiso «Referidos» solo se le puede dar a una encargada. Con esta spec también se le puede dar a un
**supervisor**, persona por persona, desde la misma pantalla «Permisos». Con el permiso, el supervisor ve el módulo
`/referidos` completo (Reporte, Contactos, Quién registra, Referidores y metas, Cargar, Seguimiento), siempre **solo de
su sucursal**, como la encargada.

## Decisiones

- **D1 · Por persona, no por rol.** No se agrega `field_supervisor` a `REFERRAL_ROLES`: quien otorga decide a qué
  supervisor se lo da. Mismo criterio que la 029.
- **D2 · Qué permiso vale para qué rol** (una sola regla en la base, `permission_applies(permiso, rol)`, y su espejo
  `permissionApplies` en la app):
  - `referrals` → encargada y supervisor.
  - `replan_past` → solo encargada (no cambia).
  Un permiso guardado que no corresponde al rol actual no vale (igual que antes; además el cambio de rol lo borra).
- **D3 · Alcance = su sucursal.** `can_see_referrals` pasa de `has_permission and manages_branch(b)` a
  `has_permission and app_branch() = b`. Para la encargada es lo mismo (su `manages_branch` es su sucursal); el
  supervisor no entra en `manages_branch` y por eso hacía falta.
- **D4 · «Cargar» asigna sin abrir `assign_prospects`.** `assign_prospects` exige `is_manager()`; abrirlo dejaría al
  supervisor reasignar en toda la app. `referral_batch_save` pasa a asignar por dentro lo que acaba de cargar (misma
  actualización y mismo `assignment_events` que `assign_prospects`), después de comprobar `can_see_referrals`, que la
  persona elegida es de la sucursal y que el cliente es de esa sucursal. Para encargada, jefe y gerencia el resultado
  es el mismo de antes. Se cambia con `pg_temp.patch_function` (solo los fragmentos), como la 017, para no pisar el
  parche «Pasó contactos» automático ni otros que tenga producción.
- **D5 · Duplicados con nombre.** En `referral_batch_save` y `referral_phone_check` el nombre del cliente duplicado y
  su responsable se muestran si `can_see_referrals(sucursal)` (antes `manages_branch`). Para quien ya tenía acceso no
  cambia nada; el supervisor ve los de su sucursal y no los de otras.
- **D6 · Navegación.** «Referidos» aparece en el menú del supervisor si tiene el permiso. La ruta `/referidos` deja de
  colgar del área de gestión (`MANAGER_ROLES`) y queda bajo el marco general con su propio guardia `canSeeReferrals`.
- **D7 · Pantalla «Permisos».** `permissions_list` devuelve encargadas **y supervisores** activos, con `role`. Cada fila
  dice «Encargada» o «Supervisor» y muestra solo los permisos que aplican a su rol (el supervisor solo «Referidos»).

## Fuera de alcance

- La ficha del cliente (`/cliente/:id`) sigue con sus reglas: el supervisor ve lo que el servidor ya le deja ver.
- Auxiliar, volantera y Cobros no pueden recibir el permiso.

## Criterios de aceptación

1. Gerente, Sistemas o jefe de ventas (en sus sucursales) activan «Referidos» a un supervisor en `/permisos`.
2. No se le puede dar «Planificar días pasados» a un supervisor (`invalid_input` / `role`).
3. El supervisor con el permiso ve «Referidos» en el menú y abre `/referidos` solo de su sucursal; otra sucursal da
   `forbidden`.
4. El supervisor con el permiso carga referidos y los asigna a una persona de su sucursal; queda en `assignment_events`.
5. El supervisor sigue sin poder usar `assign_prospects` directamente.
6. Sin el permiso, el supervisor no ve Referidos (menú, ruta y servidor).
7. Si el supervisor cambia de rol, el permiso se borra (trigger de la 029, sin cambios).
8. Encargada, jefe, gerente y Sistemas: sin cambios.

## Archivos

- Base: `supabase/migrations/20261205000100_referrals_supervisor.sql`; pruebas en
  `supabase/tests/referrals_supervisor_test.sql` y ajuste de `permissions_test.sql` (el caso «no se otorga a un
  supervisor» pasa a `replan_past`).
- App: `src/features/auth/access.ts`, `src/features/auth/types.ts` (comentario), `src/app/router.tsx`,
  `src/app/AppShell.tsx`, `src/features/permissions/{permissions.ts,PermissionsPage.tsx}`; pruebas en
  `tests/unit/access.test.ts` y `tests/unit/permissions.test.ts`.

## Despliegue

Primero la migración en producción (es compatible con la app actual: para la app vieja solo agrega supervisores a la
lista de Permisos), después el deploy de la app.
