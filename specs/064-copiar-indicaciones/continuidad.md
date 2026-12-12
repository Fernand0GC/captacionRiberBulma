# Relevo · 064 Copiar el día con sus Indicaciones

**Estado: TERMINADO en local** (2026-12-12) · falta push, merge y pase a producción (los aprueba el usuario).

- Worktree `worktrees/captacion-064`, rama `feat/064-copiar-indicaciones` desde `main` `82d6884`. Commit `c8b6b54`.
- 063 está tomado por otra sesión (`worktrees/captacion-063`, «rechazado», migraciones 20261212000100/200 sin commit):
  por eso esta es 064 y su migración es `20261213000100_copy_day_notes.sql` (hoy solo un comentario).
- Pruebas en rojo:
  - `supabase/tests/copy_day_notes_064_test.sql`: 13/23 pasan (lo actual), 10 fallan (Indicaciones y `notes_filled`).
    Correr: `docker exec -i supabase_db_riber-captacion psql -U postgres -At -q < supabase/tests/copy_day_notes_064_test.sql`.
  - `tests/unit/copyDay064.test.ts`: falla porque falta `src/features/organization/copyDay.ts`.
- Decisión del usuario: D2 «completar si está vacía» (nunca pisar Indicaciones escritas).
- `node_modules` del worktree es un enlace al checkout principal (no se versiona).
- Codex (perfil mauricio) programó `codex/paso-1.md` en una vuelta, sin correcciones.
- QA: `qa/resultado.md` (pgTAP 064 23/23, Vitest 858/858, tsc/lint, navegador 8/8). Migración aplicada en la base local.
- Siguiente: el usuario aprueba push/PR; luego pase a producción con Fer (nota en la spec).
