# Encargo para Codex · Spec 062 · Corrección R2 (concurrencia en org_upsert)

Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-062`, rama `feat/062-meta-no-corresponde` (HEAD `09c4f1f`).
Lee `specs/062-meta-no-corresponde/spec.md` (D7) y `qa/revision-produccion-2026-12-11.md` (sección R2).

## El bug (reproducido)
En `supabase/migrations/20261211000100_goal_not_applicable.sql`, `org_upsert` lee `v_old` **antes** de tomar
`pg_advisory_xact_lock(...)` y con esa lectura calcula `v_goal_na`/`v_share_na` (D7: clave ausente conserva N/C) y
también conserva `notes`, `flyer_ids` y `freelancer_ids`. Después del candado vuelve a leer `v_old`, pero no
recalcula nada de eso. Si otra sesión cambió la fila mientras se esperaba el candado, se guarda con datos viejos.

Reproducción: `specs/062-meta-no-corresponde/qa/r2-concurrencia.sh` (dos sesiones psql reales). Hoy sale con **1**
(R2 reproducido): la edición D7 sin meta guarda la tarea como N/C y borra la meta 5 que la otra sesión acababa de
confirmar. Debe salir con **0**: la edición se rechaza con `invalid_input` (detalle `goal`), igual que sin carrera,
y la meta 5 se conserva.

## Qué cambiar (recomendación)
Al **editar** (`v_id` no nulo), toma el candado `pg_advisory_xact_lock(hashtext('org_copy_day'), hashtext(branch|day))`
**antes** de leer `v_old` para decidir nada: lee una vez la fila para saber sucursal y día (no cambian al editar),
toma el candado y vuelve a leer `v_old` bajo el candado antes de los permisos, D7, notas, volanteras y freelancers.
El candado es de transacción y ya se mantiene hasta el final, así que adelantarlo no alarga el bloqueo de forma
apreciable. Al **crear** no cambies el orden actual (`org_check_results` antes del candado).
La segunda lectura bajo candado que ya existe (para `v_moving`/`v_siblings`) puede quedar o simplificarse, pero el
cálculo de choques y hermanas no debe cambiar. Si encuentras un enfoque mejor, explícalo antes en tu respuesta.

- Edita la migración 062 **en el mismo archivo** (no está en producción; no crear otra migración).
- Cambia solo `org_upsert`. No toques `org_save_many`, `org_copy_day_v2`, `goals_for_day` ni otras funciones.
- Comenta en una línea por qué el candado va antes (R2).

## Aplicar en local y verificar
- Base local: contenedor `supabase_db_riber-captacion`. **No** `supabase db reset`. No reapliques la migración
  entera (el `alter table` ya está aplicado): aplica solo el bloque `CREATE OR REPLACE FUNCTION public.org_upsert`
  con `docker exec -i supabase_db_riber-captacion psql -U postgres -v ON_ERROR_STOP=1 -1`.
- `specs/062-meta-no-corresponde/qa/r2-concurrencia.sh` → salida 0, tres corridas seguidas.
- pgTAP: `docker exec -i supabase_db_riber-captacion psql -U postgres -At -q < supabase/tests/<archivo>` para
  `goal_not_applicable_062_test.sql` (43), `goal_progress_062_test.sql` (4), `call_list_056_test.sql`,
  `share_goal_required_test.sql`, `strategy_day_test.sql` y todas las de `org_`/planificación. Sin `not ok`
  nuevos (hay 10 archivos que ya fallaban en local por datos ajenos: compáralos con `git stash`-free, corriendo
  la versión anterior de la función si dudas).
- `pnpm test`, `pnpm exec tsc -b`, `pnpm lint`.
- Si docker no está disponible en tu sandbox, dilo y entrega igual el cambio: la QA la corre Claude.

## No hacer
Commit, push, cambios en producción ni en otros archivos de producto.

## Entrega
Fragmento clave del cambio, resultado de cada comando y cualquier duda. Anota el avance en `continuidad.md`.
