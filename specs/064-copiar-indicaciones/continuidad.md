# Relevo · 064 Copiar el día con sus Indicaciones

**Estado: PARCIAL** · spec y pruebas en rojo (2026-12-12).

- Worktree `worktrees/captacion-064`, rama `feat/064-copiar-indicaciones` desde `main` `82d6884`. Commit `c8b6b54`.
- 063 está tomado por otra sesión (`worktrees/captacion-063`, «rechazado», migraciones 20261212000100/200 sin commit):
  por eso esta es 064 y su migración es `20261213000100_copy_day_notes.sql` (hoy solo un comentario).
- Pruebas en rojo:
  - `supabase/tests/copy_day_notes_064_test.sql`: 13/23 pasan (lo actual), 10 fallan (Indicaciones y `notes_filled`).
    Correr: `docker exec -i supabase_db_riber-captacion psql -U postgres -At -q < supabase/tests/copy_day_notes_064_test.sql`.
  - `tests/unit/copyDay064.test.ts`: falla porque falta `src/features/organization/copyDay.ts`.
- Decisión del usuario: D2 «completar si está vacía» (nunca pisar Indicaciones escritas).
- `node_modules` del worktree es un enlace al checkout principal (no se versiona).
- Siguiente: encargo `codex/paso-1.md` → Codex → QA (base, Vitest, tsc, lint, navegador con una copia real).
