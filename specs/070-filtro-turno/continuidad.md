# Relevo · 070 Filtro de turno

- Estado: **TERMINADO · EN PRODUCCIÓN** (2026-12-12).
- Base: precheck 6/6 (`RB-union/precheck-070-produccion.sql`, anclas únicas en las dos funciones), pase
  (`pase-070-migracion.sql`), poscheck 7/7, `migration repair` 20261219000100 applied. Reversión:
  `RB-union/reversion-070-produccion.sql` (probada en local con rollback; deja 066/069 intactas).
- App: commit `9bd2c38`, merge a main `966f9b1`, push; Vercel Production Ready; el sitio sirve el filtro y ya no la
  nota «Clientes M/T».
- Evidencia local: pgTAP 070 27/27, 069 14/14, 066 14/14, agent_activity 32/32, recontacto 32/32; Vitest 884/884; tsc y
  eslint OK; QA navegador 20/20; recorrido guiado `qa/tour070.js`.
- Pendiente: validar con ventas el corte 13:00.
