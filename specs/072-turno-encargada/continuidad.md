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
- **Git**: `11ec7c7` test en rojo · `079ee97` feat (sin push).
- **Estado**: TERMINADO en local (2026-12-14): pgTAP 45/45, Vitest 908, tsc/lint OK, QA 35/35 (`qa/qa072.js`), recorrido `qa/tour072.js`.
  Codex: paso 1 + 2 correcciones de diseño (sección al final, filas compactas, sin scroll a 1440).
- **Datos QA locales**: perfil `jefe.qa072` «Katsuko QA» (…72b1) y filas en `duty_shifts`; borrar al cerrar con permiso.
- **Producción (2026-12-14)**: precheck 10/10 → migración `--linked --yes` en una transacción → `migration repair 20261221000100 applied` → poscheck 12/12 (0 turnos). main: merge `a45306b` (sobre la 071 `fcf26ae`), 923 tests, build OK, push. Vercel: no verificado (CLI pide elegir equipo).
- **Siguiente**: confirmar Vercel Ready; gerencia carga los domingos en «Mi equipo»; validar con ventas.
