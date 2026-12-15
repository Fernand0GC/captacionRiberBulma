# Continuidad · Captación / spec 074 strikes justos y seguimiento exclusivo

Actualizado: 2026-12-15 (America/La_Paz). Responsable: Claude (PM/QA). Programó: Codex `gpt-6-sol`.

- Objetivo y criterios: `spec.md`. Etapa: **entrega**. Estado: **TERMINADO en local** (implementación + QA); sin push
  ni producción.
- Worktree `worktrees/captacion-074`, rama `feat/074-seguimiento-strikes-exclusivo` (desde `origin/main` `f8d395c`, sin
  upstream). Commits: pruebas en rojo, adaptación de pruebas al contrato nuevo, implementación (ver `git log`). Commits
  autorizados por el usuario el 2026-12-15. `node_modules` es enlace: no agregarlo.
- Decisiones aprobadas 2026-12-15: D1, D2, D4/D5, D6. Por validar con Ventas: D3, D5 «Otro», D6 volantero, D8, nombre
  de la subpestaña.
- Evidencia (2026-12-15, base local = copia de producción + cuentas semilla): pgTAP 074 57/57; suite 95 archivos sin
  diferencias vs `linea-base-pgtap.txt`; reverso → migraciones OK (md5 de producción); Vitest 983/983; typecheck, lint,
  build; navegador 22/22 (`qa/qa-navegador.mjs`, cliente `…8074-…005`).
- Hallazgo de QA (mío, corregido): los clientes semilla no tenían `assignment_events` y «cubre a …» salía vacío. En
  producción los 3.669 clientes asignados sí lo tienen. Se corrigió el script `herramientas/captacion-local-desde-produccion.sh`.
- App de la rama corriendo en `http://localhost:5181` (vite desde el worktree).
- Siguiente acción: el usuario valida con Ventas los puntos «Por validar» y decide push/PR y pase a producción (nota
  para Fer en la spec).
- Consumo: `consumo.jsonl` (Codex 106.611 tokens; Claude no medido).
