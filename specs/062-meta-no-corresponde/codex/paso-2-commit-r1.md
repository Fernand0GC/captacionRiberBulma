# Encargo para Codex · Spec 062 · Commit de la corrección R1

Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-062`, rama `feat/062-meta-no-corresponde`.

La corrección R1 (compartidas N/C no cumplen la meta en la tarjeta de Metas/Panel) ya está verificada en local:
ver `specs/062-meta-no-corresponde/qa/correccion-r1-2026-12-11.md`. Solo falta guardarla en un commit.

## Qué hacer
1. Corre `pnpm exec vitest run tests/unit/goalProgress062.test.ts` y `pnpm exec tsc -b`: deben pasar. Si algo falla, detente y repórtalo; no cambies código.
2. Revisa `git status` y confirma que en el diff no hay secretos (`.env`, tokens, claves). Si aparece algo así, no lo incluyas y avísalo.
3. Haz **un solo commit** con todo lo pendiente de la 062:
   - `src/features/goals/logic.ts`, `src/features/goals/GoalProgress.tsx`
   - `tests/unit/goalProgress062.test.ts`, `supabase/tests/goal_progress_062_test.sql`
   - `specs/062-meta-no-corresponde/` (spec.md, continuidad.md, consumo.jsonl, qa/, codex/)
   Mensaje (Conventional Commits, inglés):
   ```
   fix(goals): count only on-goal shares toward the shares goal card (spec 062 R1)

   Shares marked "not applicable" stay in the total done but no longer
   complete the shares goal in Goals and Panel. Adds React and SQL
   regression tests.

   Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
   ```
4. **No** hagas push, ni migraciones, ni cambios de código.

## Entrega
Responde con el hash del commit, la lista de archivos incluidos (`git show --stat HEAD`) y el resultado de los dos comandos del punto 1.
