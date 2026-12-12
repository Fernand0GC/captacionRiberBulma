# Relevo · 070 Filtro de turno

- Estado: **TERMINADO en local** (2026-12-12), Codex paso 1 en una ronda. Sin commit, push ni producción.
- Evidencia: pgTAP 070 27/27, 069 14/14, 066 14/14, agent_activity 32/32, recontacto 32/32; Vitest 884/884; tsc y
  eslint OK; QA navegador 20/20 (`qa/qa070.js`); recorrido guiado `qa/tour070.js` mostrado al usuario.
- Base local: migración `20261219000100` aplicada a mano; datos QA `…70c1`–`…70c3` en followups (borrar con
  `set session_replication_role = replica`).
- Pruebas 066/069 de Vitest ajustadas por contrato (D1/D5): se quitaron las de `shiftCallsLabel` y columnas M/T.
- Pendiente: pase a producción cuando el usuario lo pida (mismo flujo que 066/069; precheck debe verificar las anclas
  `  v_to date;`, `v_branch := public.scoped_branch(...)` y `and fu.contacted_at < ((v_to + 1)...)` en las dos funciones).
