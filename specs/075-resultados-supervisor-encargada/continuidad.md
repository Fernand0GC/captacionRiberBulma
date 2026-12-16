# Relevo · 075 Resultados por supervisor/encargada

- **Objetivo**: supervisor y encargada registran/corrigen el resultado de su sucursal, hoy y ayer (spec.md).
- **Worktree**: `worktrees/captacion-075`, rama `feat/075-resultados-supervisor-encargada`, base `origin/main` `32c6c86`. Cambios sin commit.
- **Decisiones**: D1–D4 en spec.md (aprobadas 2026-12-16). D3 (candado de jefatura) confirmada por el usuario 2026-12-16.
- **Reparto**: cambio crítico (permisos). Desarrollo Codex `gpt-6.2-astra` high (pasos 1 y 2); QA independiente Codex `gpt-6.2-astra` xhigh (`codex/qa-1.log`); QA de base y navegador, Claude.

## Archivos
- Migración `supabase/migrations/20261224000100_result_leads.sql` (funciones internas `org_lead_result_scope`, `org_result_by_boss`; parches a `org_report_result` —con `for update`— y `org_list.can_set_result`). Reverso `reverso.sql`.
- Front: `src/features/organization/api.ts` (mensaje de `result_locked`).
- Pruebas: `result_leads_075_test.sql` (36, nueva); contrato cambiado en `plan_permission_053_test.sql` (B6, B7), `own_result_test.sql` (RF-02), `day_close_test.sql` (caso 5), todos marcados «(075)».
- Producción (RB-union/): `precheck-075-produccion.sql`, `migraciones-075-produccion.sql` (transacción + registro), `poscheck-075-produccion.sql`.

## Evidencia (2026-12-16, sobre la versión final)
- pgTAP caso por caso con y sin 075 (`fallos.sh` en scratchpad): 0 fallos nuevos; 25 casos arreglados. Los 108 restantes son previos.
- tsc, lint, build OK; Vitest 989/989. Navegador `qa/qa-navegador.mjs` 20/20. Recorrido `qa/tour075.cjs` corrido a la vista.
- Ciclo local: precheck 4/4 → migración → poscheck 8/8 → reverso → precheck 4/4 (md5 de producción) → migración.
- QA independiente: 3 hallazgos corregidos (concurrencia, exposición, mensaje). Fuera de alcance por ser previos: traslado de sucursal con tarea propia (v_own sin sucursal), «Planificar» por encima del candado, candado según rol actual.

## Siguiente acción
Commit (lo ejecuta el usuario, comandos propuestos) → con autorización: precheck en producción, migración por `db query --linked`, poscheck, push a main (Vercel).
