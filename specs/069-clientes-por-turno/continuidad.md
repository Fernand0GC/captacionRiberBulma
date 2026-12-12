# Relevo · 069 Clientes por turno

- Estado: **TERMINADO en local** (2026-12-12), Codex paso 1 en una ronda. Sin commit, push ni producción.
- Evidencia: pgTAP 069 14/14, 066 14/14, agent_activity 32/32, recontacto 32/32; Vitest 883/883; tsc y eslint OK;
  QA navegador 11/11; recorrido guiado `qa/tour069.js` mostrado al usuario.
- Base local: migración `20261218000100` aplicada a mano; datos QA `…69c1`–`…69c3` (followups inmutables: borrar con
  `set session_replication_role = replica`).
- Nota: el número 067 y 068 los tomaron otras sesiones; esta empezó como 067 y se renombró a 069.
- Pendiente: pase a producción cuando el usuario lo pida (mismo flujo que la 066).
