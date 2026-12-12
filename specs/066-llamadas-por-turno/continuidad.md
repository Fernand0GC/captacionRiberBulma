# Relevo · 066 Llamadas por turno

- Estado: **TERMINADO · EN PRODUCCIÓN** (2026-12-12).
- Base: precheck 6/6 (`RB-union/precheck-066-produccion.sql`), pase (`pase-066-migracion.sql`), poscheck 3/3 (1939
  llamadas de 7 días: mañana + tarde = total), `migration repair` 20261215000100 applied. Reversión:
  `RB-union/reversion-066-produccion.sql` (probada en local con rollback).
- App: commit `0e6975e`, merge a main `3c6687b`, push; Vercel Production Ready (16:10); el sitio sirve
  `calls_morning` en `ActivityView`/`exportActivity`.
- Evidencia local: pgTAP 066 14/14, agent_activity 32/32, recontacto 32/32; Vitest 878/878; tsc y eslint OK; QA
  navegador 10/10; recorrido guiado `qa/tour066.js`.
- Pendiente: validar con ventas el corte 13:00 (único para todo el país).
