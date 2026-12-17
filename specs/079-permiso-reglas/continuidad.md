# Relevo · 079 Permiso por persona «Reglas»

- Worktree `worktrees/captacion-079`, rama `feat/079-permiso-reglas` desde `origin/main` `5210829` (2026-12-17).
- Decisiones y criterios aprobados por el usuario 2026-12-17: ver `spec.md`.

## Hecho (2026-12-17, Claude)
- Línea base antes de tocar código (base local = copia de producción + seed):
  - pgTAP: `plan_permission_053_test` 48/48, `rulebook_078_test` 50/50. Fallan desde antes por datos de la copia:
    `permissions_test` (3), `permissions_baseline_test` (5), `permissions_qa_test` (aborta: pkey duplicada).
  - Vitest: 86 archivos, 1019 pruebas en verde.
- Pruebas nuevas en rojo por el motivo esperado: `supabase/tests/rulebook_permission_079_test.sql` (20 de 46 fallan,
  luego aborta) y `tests/unit/rulebook_permission_079.test.ts` (13 de 14 fallan).
- `tests/unit/permissions.test.ts` y `plan_permission_053.test.ts`: línea 34 espera `'rulebook'` al final (cambio
  aprobado, no parche).
- Migración vacía `supabase/migrations/20261227000100_rulebook_permission.sql`; encargo `codex/paso-1.md`.

## Implementación y QA (2026-12-17)
- Codex: `codex/paso-1.md` (permiso, migración 20261227000100, app) y `codex/paso-1-correcciones.md` (filas de
  Permisos con casillas debajo del nombre: con 4 casillas el nombre quedaba aplastado en escritorio).
- Revisión de Claude: `permission_set` y `permissions_list` comparadas con la definición vigente de la copia de
  producción: solo cambia lo pedido.
- Corrección de Claude a su propia prueba: el conteo de `audit_log` se hace sin sesión (la gerente no lee audit_log).
- Evidencia sobre el árbol sin commit, HEAD `5210829` + cambios:
  - pgTAP con la migración aplicada en local: 079 46/46, 078 50/50, 053 48/48. `referrals_supervisor` (3) y
    `supervisor_branch_lead` (1) fallan igual con las funciones anteriores restauradas: datos de la copia.
  - Vitest 87 archivos / 1034; typecheck, lint y build con código 0.
  - Navegador `qa/qa-navegador.mjs`: 24/24 (C1–C4, C6, C8 con rechazo simulado, C9, 360 px).
  - Recorrido guiado `qa/tour079.cjs` corrido a la vista; deja a Jessica sin el permiso en local.
- Hallazgo sin cambio: sin conexión, «Permisos» deja el cambio en espera (TanStack) y lo envía al volver; es lo de
  siempre, no de la 079.

## Siguiente
- Usuario: QA de aceptación y confirmar commit. Push y migración a producción (db query --linked) solo con
  confirmación. Después, marcar a Jessica en Permisos desde la cuenta de Maya o Sistemas.
