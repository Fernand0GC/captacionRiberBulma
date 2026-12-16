# Relevo · 078 Reglamento de Captación

- **Objetivo**: llevar a Captación la lógica de «Reglas y criterios» de Verificación (Seguimiento): reglamento
  versionado con borrador, publicación «rige desde» e historial; lo ven y editan Gerencia y Sistemas (spec.md).
- **Worktree**: `worktrees/captacion-078`, rama `feat/078-reglamento`, base `origin/main` `7cf387d` (2026-12-16).
- **Decisiones del usuario (2026-12-16)**: solo Sistemas y Gerencia ven; ambos editan; reglas nuevas que escribe Maya
  (reglamento oficial, el sistema no las vigila); versión con «rige desde»; sin sugerencias de tienda. D7 (grupos) y
  RF-024 (texto de reglas del sistema) por validar con Maya.
- **Reparto**: desarrollo Codex (`codex/paso-1.md`); QA y revisión, Claude.

## Archivos
- Spec `specs/078-reglamento/spec.md`. Migración `supabase/migrations/20261226000100_rulebook.sql` (077 usa 20261225000100).
- Pruebas: `supabase/tests/rulebook_078_test.sql` (50), `tests/unit/rulebook078.test.ts`.

## Evidencia
- 2026-12-16, commit `67d239a`: ambas pruebas en rojo por la razón correcta (no existe `rulebook_versions`; no existe
  `@/features/rulebook/logic`).

- 2026-12-16, implementación Codex (`codex/paso-1.md` + `paso-1-correcciones.md`), QA Claude sobre la versión final:
  pgTAP `rulebook_078_test.sql` 50/50; suite completa 97 archivos, 28 con fallos = mismos 28 antes y después de la
  078 (ninguno de rulebook; los 7 nuevos frente a la línea base de la 074 vienen de datos sueltos en la base local:
  permisos `referrals` de enc/sup.verdolago creados 16/12 12:46 por otra sesión, correo duplicado). Vitest 1019/1019,
  tsc, lint y build con código 0. Navegador `qa/qa-navegador.mjs` 29/29 (cuentas maya y jefe.ventas, 360 px).
- Hallazgos de QA corregidos: sobrecarga `rulebook_version(text)` (era por la prueba; corregida la prueba con
  `::uuid`), detalles de error genéricos → prefijo `rulebook_`, título duplicado, plurales, fecha de confirmación,
  `useSearch`, líneas largas.

## Siguiente acción
Recorrido guiado para el usuario; validar con Maya grupos y textos de reglas del sistema; push y producción (migración
por `db query --linked`) solo con autorización.
