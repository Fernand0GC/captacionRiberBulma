# Encargo para Codex · Spec 068: ocultar los «Sin interés» de los paneles de gestión

## Dónde trabajas
- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-068`, rama `fix/068-ocultar-sin-interes` (base `3dcfb8b`).
- Lee `AGENTS.md`/`CLAUDE.md` del repo y `specs/068-ocultar-sin-interes/spec.md` completa.
- Definiciones vigentes en la base (léelas antes de parchear; el texto de los parches debe coincidir exacto):
  `specs/068-ocultar-sin-interes/codex/vigente-list_followup_status.sql`, `vigente-list_agent_assigned.sql`,
  `vigente-hide_assigned_contacted.sql`.
- Modelo de parche sin reescribir funciones: `pg_temp.patch_function` de
  `supabase/migrations/20261107000300_recapture_closed.sql` (falla si no encuentra el texto). Úsalo igual.
- Se reutiliza sin modificar: `assigned_hidden`, `set_assigned_hidden`, permisos (`is_branch_lead`, `scoped_branch`).

## Pruebas que hoy fallan (no las modifiques)
- `supabase/tests/hide_lost_068_test.sql` (pgTAP, 24).
- `supabase/tests/followup_status_test.sql` (ya ajustada por QA a la regla nueva; 8 en rojo).
- `tests/unit/hideLost068.test.ts` (Vitest).
Deben seguir pasando: `followup_status_context_test`, `assigned_hidden_test`, `agent_assigned_test`,
`assigned_reassigned_test`, `supervisor_branch_lead_test` y todo Vitest (`tests/unit/assigned.test.ts`, etc.).

## Qué construir
1. **Migración nueva `supabase/migrations/20261217000100_hide_lost.sql`** (créala), solo con `patch_function`:
   - `list_followup_status(jsonb, integer, integer)`: cuando no hay pestaña (`v_tab` nulo) la lista excluye
     `stage = 'lost'` (filas y `total`). En `by_tab`, `todos` = `count(*) filter (where stage <> 'lost')`; las demás
     claves sin cambio. Con pestaña, todo igual que hoy.
   - `list_agent_assigned(jsonb)`: cada fila suma `auto_hidden` = `p.stage = 'lost'` (`stage_now`), y `hidden` pasa a
     ser «marca manual **o** auto_hidden». Así `hidden_total` y `contacted_visible` los tratan como ocultos. `total`,
     `summary`, `counted`, `outcome` no cambian.
   - `hide_assigned_contacted(jsonb)`: no incluye clientes con `stage = 'lost'` en `v_ids` (si no, al reabrirse
     quedarían ocultos a mano).
   - Comentario de cabecera como en las migraciones vecinas (spec, qué cambia, que nada se borra), y forma de deshacer
     anotada en el comentario.
2. **Tipos** `src/features/monitoring/api.ts`: `AgentAssignedRow.auto_hidden: boolean`.
3. **Lógica pura** `src/features/monitoring/assigned.ts`:
   - `hiddenBadge(r)`: `'Sin interés'` si `auto_hidden`; `'Oculto'` si solo `hidden`; si no, `null`.
   - `hideToggle(r)`: `null` si `auto_hidden`; `'Mostrar'` si `hidden`; si no, `'Ocultar'`.
   `src/features/monitoring/labels.ts`: `export const ALL_TAB_NOTE = 'sin contar Sin interés'`.
4. **Pantallas** (criterios que QA prueba en el navegador):
   1. `AssignedPanel.tsx`: la etiqueta de la fila usa `hiddenBadge` (mismo estilo; conserva `data-testid="hidden-badge"`)
      y el botón usa `hideToggle` (sin botón si es `null`). El texto del aria-label sigue siendo «Mostrar/Ocultar <nombre>».
   2. `FollowupStatusView.tsx`: con la pestaña «Todos» activa (sin `estado`), debajo del total aparece `ALL_TAB_NOTE`
      con el estilo de `basis.help` (`data-testid="all-tab-note"`). En las otras pestañas no aparece.
   3. Si una consulta falla, se mantiene el manejo de error actual.
   4. Celular de 360 px: no desborda.

## Límites
- No modifiques pruebas existentes ni migraciones anteriores.
- No toques «Mis contactos», `my_closed_contacts`, Dashboard ni métricas.
- Sin dependencias nuevas, sin `config.toml` ni `.env*`, sin commit ni push.
- TypeScript estricto, sin `any`; mismo formato que los archivos vecinos.

## Cómo comprobar
No tienes Docker: QA aplica la migración y corre pgTAP y el navegador.
```sh
npx vitest run --configLoader runner
npx eslint .
npx tsc -p tsconfig.app.json --incremental --tsBuildInfoFile /tmp/captacion-068-app.tsbuildinfo
npx tsc -p tsconfig.node.json --incremental --tsBuildInfoFile /tmp/captacion-068-node.tsbuildinfo
```
Antes de entregar, relee la migración completa y comprueba que cada texto `old` aparece exacto y una sola vez en el
`vigente-*.sql` correspondiente.

## Qué entregar
Resumen corto: archivos cambiados, salida de los comandos, dónde se resuelve cada criterio y decisiones propias.
Anótalo también al final de `specs/068-ocultar-sin-interes/continuidad.md` (sección «Implementación Codex»).
