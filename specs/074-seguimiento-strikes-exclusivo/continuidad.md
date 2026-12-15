# Continuidad · Captación / spec 074 strikes justos y seguimiento exclusivo

Actualizado: 2026-12-15 (America/La_Paz). Responsable: Claude (PM/QA). Programa: Codex.

- Objetivo y criterios: `spec.md`. Etapa: **desarrollo (Codex paso 1 en curso)**. Estado: **PARCIAL**.
- Worktree `worktrees/captacion-074`, rama `feat/074-seguimiento-strikes-exclusivo` desde `origin/main` `f8d395c`, sin
  upstream. Sin commits (el CLAUDE.md del repo deja git al usuario). `node_modules` es un enlace al repo principal: no
  agregarlo a git.
- Decisiones aprobadas 2026-12-15: D1, D2, D4/D5, D6. Por validar con Ventas: D3, D5 «Otro», D6 volantero, D8, nombre
  de la subpestaña.
- Base local = copia de producción (2026-12-15) + 10 cuentas semilla + 4 clientes QA `…-8074-…`. Script:
  `RB-union/herramientas/captacion-local-desde-produccion.sh`. Respaldo previo:
  `RB-union/respaldos-locales/captacion-local-antes-de-prod-2026-12-15.sql.gz`.
- Pruebas en rojo (2026-12-15): `supabase/tests/strikes_cover_074_test.sql` 41/57 en rojo; `capture_high_interest_test.sql`
  4/9 en rojo; `tests/unit/strikesCover074.test.ts` en rojo (falta `reassignRules`). `followup_test.sql` adaptada,
  pasa. Línea base: `linea-base-pgtap.txt` (23 archivos ya fallan, ninguno de seguimiento).
- Huellas de pruebas y migraciones previas antes de Codex: scratchpad `huellas-074-antes.txt` (comparar con
  `shasum` después de la entrega).
- Encargo: `codex/paso-1.md`; definiciones vivas de las funciones: `codex/funciones-vivas.sql`.
- Siguiente acción: al terminar Codex, QA (fase 5): huellas, pgTAP de la 074 y del módulo vs. línea base, Vitest,
  typecheck, lint, aplicar migraciones en local, navegador.
