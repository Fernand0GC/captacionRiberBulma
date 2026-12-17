# Relevo · Spec 081 menú lateral con desplazamiento y grupos

- Worktree `worktrees/captacion-081`, rama `fix/081-menu-lateral` desde origin/main `c7e43d2`. Sin commit todavía.
- Estado 2026-12-17: implementación (Codex) + QA (Claude) terminadas en local. Falta commit y push (pide confirmación).
- Cambios: `src/app/nav.tsx` (nuevo: `navGroupsFor`), `src/app/AppShell.tsx`, `src/index.css`. Sin cambios en la base.
- Pruebas: `tests/unit/nav_groups_081.test.ts` (caracterización por rol + grupos); Vitest 89/1071, typecheck, lint y
  build en 0; QA navegador `qa/qa-navegador.mjs` 44/44; recorrido `qa/tour081.cjs` corrido a la vista.
- Hallazgo de QA corregido: la rueda al final de la lista movía la página → `overscroll-contain`.
- A producción: solo push a main (Vercel). Sin migración.
