# Relevo · 076 Hora del resultado y «fuera de horario»

- **Objetivo**: mostrar en Planificación (columna RESULTADO y Excel) a qué hora se cargó el resultado y marcar en ámbar lo cargado fuera de horario (spec.md). Pedido de Jessica, 2026-12-16.
- **Worktree**: `worktrees/captacion-076`, rama `feat/076-hora-resultado`, base `origin/main` `2b0d841`. Sin commit (2026-12-16).
- **Decisiones**: D1–D6 en spec.md, aprobadas por el usuario 2026-12-16 (margen 30 min, ámbar con texto).
- **Reparto**: cambio chico de pantalla. Desarrollo Codex `gpt-6.2-astra` high (`codex/paso-1`, corrección `codex/paso-2`); QA y revisión, Claude.

## Archivos
- `src/features/organization/logic.ts` (`resultTiming`, `registeredLine`, `formatResultDateTime`), `OrganizationPage.tsx` (`ResultCell`), `exportOrganization.ts` (2 columnas).
- Pruebas: `tests/unit/resultTime076.test.ts` (19). Sin migración.

## Evidencia (2026-12-16, sobre la versión final)
- Vitest 1006/1006; tsc, lint y build con código 0.
- Hallazgo de QA corregido: la regla comparaba segundos y la pantalla minutos (16:30:45 salía «16:30 · fuera de horario»).
- Navegador `qa/qa-navegador.mjs` 15/15 (criterios 1–6, 8, 9, celular 360 px) con `qa/datos-qa.sql`, cuenta jefe.ventas. Recorrido `qa/tour076.cjs` corrido a la vista.

## Siguiente acción
Confirmación del usuario para commit y push a `main` (Vercel). Antes del push, volver a revisar que nadie tomó el número 076. Luego validar con Jessica.
