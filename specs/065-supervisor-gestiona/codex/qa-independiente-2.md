# QA independiente · Spec 065 · revalidación (solo lectura)

No modifiques archivos. Carpeta `/Users/daniel/Documents/RB-union/worktrees/captacion-065`. Tu revisión anterior está
en `specs/065-supervisor-gestiona/qa/qa-independiente-1.md`. Valida **solo** lo que cambió por tus hallazgos:
- Puntos 1 y 9: D8 (`can_assign` en `get_prospect`, `src/features/client/*`) y D9 (`src/features/auth/AuthProvider.tsx`,
  `src/app/QueryProvider.tsx`, `src/app/sessionQueryClient.ts`). ¿Cierra la fuga entre usuarios? ¿Rompe algo de
  «Actuar como» (spec 027, que recarga la app) o del inicio de sesión?
- Puntos 5 y 6: ampliaciones de `supabase/tests/supervisor_branch_lead_test.sql` y `qa/qa-navegador.mjs`.
- Punto 7: `specs/065-supervisor-gestiona/reverso.sql` (control de texto ambiguo, inverso de D8).
- Punto 8: H2.4 en `spec.md`. Puntos 2–4: quedaron como hallazgos previos en `spec.md`; confirma que están bien descritos.
QA ejecutó: ciclo reverso→migración OK, pgTAP sin regresiones, prueba nueva 205/205, Vitest 871, tsc, lint, build,
navegador 33/33 (incluye D8 y la fuga D9 reproducida en rojo antes del arreglo).
Entrega: hallazgos con severidad, archivo:línea y reproducción, o «sin hallazgos» por punto.
