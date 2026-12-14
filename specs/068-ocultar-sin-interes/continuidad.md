# Continuidad · Captación 068
Actualizado: 2026-12-12, Claude. Etapa: pruebas en rojo escritas; encargo `codex/paso-1.md` enviado a Codex.
- Worktree: `RB-union/worktrees/captacion-068`; rama `fix/068-ocultar-sin-interes` (base `3dcfb8b`, main).
- Decisiones del PO en `spec.md` (D1–D5): ocultar sin borrar, todo `lost`, fuera de «Todos», auto_hidden en asignados.
- Línea base: pgTAP followup_status 34, followup_status_context 10, assigned_hidden 30, agent_assigned 24,
  assigned_reassigned 30, supervisor_branch_lead 216 en verde. Vitest 75 archivos / 880 en verde.
- Rojo comprobado: `hide_lost_068_test` 13/24 fallan; `followup_status_test` (ajustado a D3) 8 fallan; Vitest
  `hideLost068.test.ts` 7 fallan (faltan `hiddenBadge`, `hideToggle`, `ALL_TAB_NOTE`).
- Base local: contenedor `supabase_db_riber-captacion`; migraciones con `docker exec -i … psql -1`.
- Siguiente: revisar entrega de Codex, aplicar `20261217000100_hide_lost.sql` en local, pgTAP, Vitest, QA navegador y tour.

## Implementación Codex

2026-12-12. Implementado el encargo `codex/paso-1.md`.

Archivos cambiados:
- `supabase/migrations/20261217000100_hide_lost.sql`: cuatro parches con el helper exacto de
  `20261107000300_recapture_closed.sql`, sin reescribir funciones; cabecera con reversión.
- `src/features/monitoring/api.ts`: `AgentAssignedRow.auto_hidden: boolean` obligatorio.
- `src/features/monitoring/assigned.ts`: funciones puras `hiddenBadge` y `hideToggle`.
- `src/features/monitoring/labels.ts`: `ALL_TAB_NOTE`.
- `src/features/monitoring/AssignedPanel.tsx`: etiqueta y botón mediante las funciones anteriores.
- `src/features/monitoring/FollowupStatusView.tsx`: nota bajo el total solo sin `estado`.
- Este archivo: entrega y resultados.

Criterios y decisiones:
- Seguimientos: el CTE `base` excluye `lost` solo sin pestaña (filas y total); `by_tab.todos` usa
  `count(*) filter (where stage <> 'lost')`. Las pestañas explícitas y el filtro por motivo se conservan.
- Asignados: `auto_hidden` se calcula desde `p.stage`; `hidden` combina etapa y marca manual. Los agregados
  existentes de `hidden_total` y `contacted_visible` consumen ese valor; total, summary, counted y outcome
  conservan su cálculo. Al reabrirse desaparece el ocultado automático; una marca manual previa se conserva.
- El ocultado masivo excluye `lost` en el CTE de asignaciones, antes de formar `v_ids`, sin escribir marcas
  automáticas ni cambiar `set_assigned_hidden`, permisos, fichas, contactos o historial.
- La etiqueta conserva estilo y `data-testid="hidden-badge"`; los automáticos no tienen botón y los demás
  conservan «Mostrar/Ocultar <nombre>» como aria-label. La nota usa `block text-xs text-ink/45` y
  `data-testid="all-tab-note"`. No se agregan anchos fijos; se conserva la estructura adaptable existente.
- El manejo de errores de consulta se conserva. La actualización depende de la consulta, no del fin de mes.
- Sin cambios en pruebas, migraciones anteriores, Mis contactos, Dashboard, métricas, dependencias o configuración.

Comprobaciones ejecutadas:
- `npx vitest run --configLoader runner`: salida 0; 76 archivos y 887 pruebas pasaron.
- `npx eslint .`: salida 0, sin diagnósticos.
- `npx tsc -p tsconfig.app.json --incremental --tsBuildInfoFile /tmp/captacion-068-app.tsbuildinfo`:
  salida 2; `tests/unit/assigned.test.ts(13,90)` TS2322: el constructor de filas existente no aporta
  `auto_hidden`, por lo que resulta `boolean | undefined`, incompatible con el nuevo `boolean` obligatorio.
  Se conserva tanto el tipo obligatorio pedido como la prohibición de modificar las pruebas. QA debe
  actualizar ese fixture para completar la comprobación de TypeScript.
- `npx tsc -p tsconfig.node.json --incremental --tsBuildInfoFile /tmp/captacion-068-node.tsbuildinfo`:
  salida 0, sin diagnósticos.
- Migración releída completa; comprobación automatizada de los cuatro `old`: cada uno aparece exacto y
  una sola vez en su `vigente-*.sql` correspondiente.
- `git diff --check`: salida 0.

Pendiente de QA según el encargo: aplicar la migración, ejecutar pgTAP (incluidas las regresiones indicadas)
 y probar navegador, errores de consulta y ausencia de desbordamiento a 360 px. No se aplicó la migración
 ni se ejecutaron esas pruebas aquí. Sin commit ni push.

## QA de Claude · 2026-12-12
- Revisión de la migración: 4 parches correctos, sin borrado; con pestaña el filtro queda igual (`any(v_stages)`).
- Corrección de Claude a una prueba existente: `tests/unit/assigned.test.ts` suma `auto_hidden: false` al fixture (TS2322 que señaló Codex).
- `20261217000100_hide_lost.sql` aplicada en local (`docker exec -i … psql -1`), 4 parches OK.
- pgTAP: hide_lost_068 24/24, followup_status 34/34, followup_status_context 10, assigned_hidden 30, agent_assigned 24,
  assigned_reassigned 30, supervisor_branch_lead 216, contact_priority 20, agenda_assigned_today 12.
  Suite completa: 12 archivos ajenos fallan igual con las funciones restauradas a la versión previa (datos locales, previos).
- Vitest 76 archivos / 887 en verde; `tsc` app y node 0; `eslint .` 0.
- Navegador (`qa/qa-navegador.mjs`, enc.verdolago, 1280 y 360 px): 28/28 OK. Capturas en `qa/pase-navegador/`.
- Recorrido guiado `qa/tour068.cjs` (7 pasos) probado sin ventana; deja sembrados 3 clientes «QA068» en local (borrar con permiso).
- App del worktree corriendo en :5186 (proceso de Claude).
- Siguiente: recorrido a la vista con el usuario, borrar datos QA068, commit (propuesto), nota para Fer / pase a producción.

## Pase a producción · 2026-12-14
- Estado: **TERMINADO · EN PRODUCCIÓN**.
- Commit `ed01f06`; `main` traído a la rama (merge `46d72c9`, sin conflictos) y vuelto a probar: Vitest 893/893,
  tsc y eslint 0, pgTAP hide_lost_068 24, followup_status 34, assigned_hidden 30, agent_assigned 24, 069 14, 070 27.
- Base: precheck 8/8 (`RB-union/precheck-068-produccion.sql`), pase (`pase-068-migracion.sql`, una transacción),
  `migration repair` 20261217000100 applied, poscheck 5/5 (`poscheck-068-produccion.sql`). Ensayo local
  reversión → precheck → pase → poscheck con rollback OK.
- App: merge a `main` `4ccdf95` + push; Vercel Production Ready; el sitio sirve `all-tab-note` y «sin contar Sin interés».
- Volver atrás: `RB-union/reversion-068-produccion.sql` + `git revert -m 1 4ccdf95`.
- Pendiente: borrar los 3 clientes «QA068» de la base local (con permiso); avisar a Mayita.
