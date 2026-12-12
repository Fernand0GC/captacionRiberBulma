# Relevo · 066 Llamadas por turno

- Estado: **TERMINADO en local** (2026-12-12): Codex paso 1 en una ronda, sin correcciones. Sin commit (el repo dice
  que git lo hace el usuario), sin push, sin producción.
- Evidencia: pgTAP 066 14/14, agent_activity 32/32, recontacto 32/32; Vitest 878/878; tsc y eslint OK; QA navegador
  10/10 (`qa/qa066.js`, captura `qa/qa066-persona.png`).
- Base local: migración `20261215000100` aplicada a mano (docker exec psql); datos de QA borrados.
- Worktree: `node_modules` es enlace al checkout principal y `.env.local` copia; no van al commit.
- Pendiente: commit del usuario, validar corte 13:00 con ventas, pase a producción (ver «Pase a producción» en la spec).
