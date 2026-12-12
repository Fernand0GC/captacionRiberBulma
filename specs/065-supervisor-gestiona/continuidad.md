# Continuidad · Captación / spec 065 supervisor gestiona su sucursal

Actualizado: 2026-12-12 (America/La_Paz). Responsable: Claude (PM/QA).

- Objetivo y criterios: `spec.md`. Etapa: entrega. Estado: **TERMINADO en local** (implementación + QA); sin push ni producción.
- Roles: desarrollo Codex `gpt-6.2-astra` high (pasos 1–3 + 2 correcciones); QA independiente Codex `gpt-6.2-astra` xhigh (2 rondas); QA de base y navegador Claude.
- Worktree `worktrees/captacion-065`, rama `feat/065-supervisor-gestiona` (ver `git log`).
- Decisiones: D1–D4 del usuario (2026-12-12); D5–D9 técnicas en la spec. Pendiente con Ventas: D6 y D8.
- Evidencia (2026-12-12, base local): pgTAP 216/216 nueva y 85 archivos sin regresiones; reverso→migración OK; Vitest 871; tsc, lint, build; navegador 36/36.
- Fallos conocidos previos y ajenos: ver `linea-base-pgtap.txt`. Hallazgos previos no corregidos: sección de la spec.
- Próximo paso: el usuario revisa y decide push/PR y el pase a producción (Fer, con la nota de la spec). Después: observar uso real 1 semana.
- Consumo: `consumo.jsonl` (Codex 602k tokens medidos; Claude no medido).

## Pase completado · 2026-12-12 (lo autorizó el usuario)
- Precheck en producción: 4/4 OK.
- `pase-065-migracion.sql` aplicada en una sola transacción.
- Poscheck: 5/5 OK.
- `migration repair --linked --yes` de 20261214000100: registrada.
- `main`: merge `2886b9f` (no-ff sobre `c635f67`). Vitest 871/871 y build OK. Push hecho.
- El deploy de Vercel no se verificó desde la terminal: hay que mirarlo en el navegador.
- Volver atrás: `RB-union/reversion-065-produccion.sql` + `git revert -m 1 2886b9f` y push.
- Siguiente: validar con Ventas (Yasser) y observar el uso real durante una semana.
