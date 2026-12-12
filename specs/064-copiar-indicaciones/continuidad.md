# Relevo · 064 Copiar el día con sus Indicaciones

**Estado: EN PRODUCCIÓN** (2026-12-12) · base aplicada y verificada; front en `main` (Vercel sin verificar desde la terminal).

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

## Pase a producción · 2026-12-12 (PARCIAL)
- Rama subida: `origin/feat/064-copiar-indicaciones` (`44c8ef0`). PR no creado: `gh` sin sesión (`gh auth login`).
- Precheck producción solo lectura (`RB-union/precheck-064-produccion.sql`): 6/6 OK. Producción tiene `org_copy_day_v2` = versión 062 (md5 `ab2046d1…`).
- Preparados en `RB-union/`: `pase-064-migracion.sql` (una transacción) y `reversion-064-produccion.sql` (vuelve a la 062).
- **No aplicado**: la CLI pide `--yes` y el permiso de Claude Code para escribir en producción fue denegado. Nada cambió en producción.
- Falta: (1) `supabase db query --remote --yes -f ../pase-064-migracion.sql`, (2) `supabase migration repair --status applied 20261213000100`,
  (3) poscheck: md5 de `org_copy_day_v2` en producción = `262a9ee1ab9a0c35eaea08d27705831b`, (4) `git merge --no-ff feat/064-copiar-indicaciones` en `main` + push (Vercel).
  El front va después de la base: con la base vieja, el aviso «Se copian con sus indicaciones» sería falso.

## Pase completado · 2026-12-12 (autorizado por el usuario)
- `pase-064-migracion.sql` aplicada en producción (una transacción) → `migration repair --remote` 20261213000100 → poscheck
  `poscheck-064-produccion.sql` 4/4 OK (md5 `org_copy_day_v2` = `262a9ee1…`).
- `main`: merge `24eafad` (no-ff sobre `4488167`), Vitest 866/866 y build OK, push hecho. Deploy de Vercel no verificado
  desde la terminal (gh sin sesión): verificar en el navegador.
- Volver atrás: `RB-union/reversion-064-produccion.sql` + `git revert -m 1 24eafad` y push.
