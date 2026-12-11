# Encargo para Codex · Spec 062 · Marca N/C en null = clave ausente

Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-062`, rama `feat/062-meta-no-corresponde` (HEAD `b1c6d30`).

## Decisión del usuario (2026-12-11)
En `org_upsert`, `goal_na` / `share_goal_na` con valor JSON `null` valen **lo mismo que la clave ausente**:
- Al crear: sin N/C (igual que hoy).
- Al editar: D7 (se conserva la marca anterior si la meta llega vacía; un número la apaga).
`true`/`false` explícitos no cambian. Otros tipos siguen rechazados con `invalid_input` (detalle `goal_na` / `share_goal_na`).

## Prueba en rojo (ya escrita, no la cambies)
`supabase/tests/goal_na_null_062_test.sql`: hoy 10/12; fallan la 3 y la 7 (editar con null y meta vacía da
`invalid_input` porque null se toma como `false`).

## Qué cambiar
Solo `org_upsert` en `supabase/migrations/20261211000100_goal_not_applicable.sql`, el cálculo de `v_goal_na` y
`v_share_na`: usar el valor solo si `jsonb_typeof(...) = 'boolean'`; si no (ausente o null), la rama D7 actual.
Al crear `v_old` es nulo, así que da `false`. Actualiza el comentario de esa línea. Nada más.

## No hacer
No toques otras funciones, pruebas, spec ni la base (no tienes Docker: la QA y el commit los hace Claude). Sin commit ni push.

## Entrega
El fragmento cambiado y el resultado de `pnpm test`, `pnpm exec tsc -b` y `git diff --check`. Anota el avance en `continuidad.md`.
