# Continuidad · 072 Turno de encargada

- **Objetivo**: una sales_lead de turno (cualquier fecha, sugerido domingo) ve y maneja las 12 sucursales ese día con
  su mismo rol; vuelve sola al día siguiente. Calendario en «Mi equipo»; franja para todos.
- **Decisiones**: D1–D11 en `spec.md` (aprobadas por el usuario en el chat 2026-12-14).
- **Rutas**: worktree `worktrees/captacion-072`, rama `feat/072-turno-encargada` (desde `main` `7f5b688`).
  Migración `supabase/migrations/20261221000100_duty_shifts.sql` (la 071 usa `20261220000100`).
  Pruebas: `supabase/tests/duty_shifts_072_test.sql` (45), `tests/unit/dutyShifts072.test.ts`.
  Cuerpos vigentes de prod: `codex/vigentes-produccion.sql` (iguales a local al 2026-12-14).
- **Contexto de producción**: Jessica (`jefe.jessica`) estuvo como general_manager sin sucursales el 13/12; el usuario
  la devolvió a sales_lead con San José y Verdolago el 14/12 (verificado).
- **Git**: `11ec7c7` test en rojo.
- **Estado**: PARCIAL · encargo `codex/paso-1.md` lanzado 2026-12-14.
- **Siguiente**: QA del paso 1 (pgTAP 072 + suites existentes, vitest, tsc, lint, navegador, recorrido guiado).
