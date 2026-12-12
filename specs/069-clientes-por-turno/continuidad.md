# Relevo · 069 Clientes por turno

- Estado: **TERMINADO · EN PRODUCCIÓN** (2026-12-12).
- Base: precheck 5/5 (`RB-union/precheck-069-produccion.sql`), pase (`pase-069-migracion.sql`), poscheck 4/4 (84
  persona-días de 7 días: cada turno ≤ clientes ≤ M + T), `migration repair` 20261218000100 applied. Reversión:
  `RB-union/reversion-069-produccion.sql` (probada en local con rollback; deja intacta la 066).
- App: commit `bfc437e`, merge a main `e80e5bf`, push; Vercel Production Ready; el sitio sirve `clients_morning` en
  `ActivityView`/`exportActivity`.
- Evidencia local: pgTAP 069 14/14, 066 14/14, agent_activity 32/32, recontacto 32/32; Vitest 883/883; tsc y eslint OK;
  QA navegador 11/11; recorrido guiado `qa/tour069.js`.
- Nota: 067 y 068 los tomaron otras sesiones; esta empezó como 067 y se renombró a 069.
