# QA independiente · Spec 065 (solo lectura)

Eres revisor, no implementador: **no modifiques archivos**. Carpeta `/Users/daniel/Documents/RB-union/worktrees/captacion-065`,
rama `feat/065-supervisor-gestiona`. Revisión: HEAD `84f0dd0` + cambios sin commit (`git diff`).

Lee `specs/065-supervisor-gestiona/spec.md` (D1–D7, RF-01–RF-06) y revisa contra ella:
1. `supabase/migrations/20261214000100_supervisor_branch_lead.sql`: para cada función tocada, busca su definición vigente
   (última migración que la redefine en `supabase/migrations/`) y razona si el reemplazo:
   - abre al supervisor algo fuera de su sucursal (otra sucursal, todas, o datos globales);
   - le da algo que la spec excluye (editar captación, anular, cuentas de volanteras, permisos, días pasados);
   - deja otra comprobación de rol escrita a mano que lo bloquea en un camino que la encargada sí recorre;
   - cambia el comportamiento de encargada, jefe de ventas, gerente o Sistemas.
   Busca además funciones que esas pantallas llaman y que no se tocaron (`src/features/{prospects,monitoring,distribution,dashboard,team,client}`).
2. `specs/065-supervisor-gestiona/reverso.sql`: ¿devuelve exactamente al estado anterior?
3. Pantallas (`src/app/AppShell.tsx`, `src/app/router.tsx`, `src/features/team/TeamPage.tsx`, `src/features/auth/*`):
   criterios RF-05/RF-06 y que encargada y demás roles vean lo mismo que antes.
4. Pruebas `supabase/tests/supervisor_branch_lead_test.sql` y las 10 aserciones invertidas: ¿hay huecos de cobertura
   relevantes para un cambio de permisos?

QA ya ejecutó (2026-12-12, base local): pgTAP 85 archivos, sin regresiones frente a la línea base
(`specs/065-supervisor-gestiona/linea-base-pgtap.txt`); prueba nueva 122/122; ciclo reverso→migración OK; Vitest 871;
tsc, lint y build OK; navegador 30/30. No tienes Docker: no repitas eso, razona sobre el código.

Entrega: lista de hallazgos con severidad (bloqueante / importante / menor), archivo:línea, reproducción y criterio
incumplido. Si no hay hallazgos de una categoría, dilo. Sé concreto; no repitas el código.
