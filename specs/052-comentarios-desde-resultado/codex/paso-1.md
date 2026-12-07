# Encargo para Codex · Tarea 052: lo escrito desde «Resultado» también es comentario

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-052`, rama `fix/052-comentarios-desde-resultado`.
- Lee `specs/052-comentarios-desde-resultado/spec.md` (manda) y, como modelo, `_org_split_result_notes()` en
  `supabase/migrations/20261207000200_result_notes.sql` (spec 050): misma forma (respaldo, lateral joins sobre
  `audit_log`, desactivar solo `org_assignments_review_version` durante la actualización, `revoke`).
- `audit_log` guarda en `old`/`new` solo las columnas que cambiaron.

## Prueba que hoy falla

`supabase/tests/result_comments_052_test.sql` (13). No la modifiques.

## Qué construir

Solo la migración `supabase/migrations/20261207000400_result_comments_from_result.sql` (ya creada con un comentario):

1. `create table if not exists public.org_notes_backup_052 (...)` como dice la spec; RLS activa; `revoke all` de
   `public, anon, authenticated`.
2. `public._org_result_comments_052() returns jsonb`, `security definer`, `search_path = ''`, con la regla exacta de la
   spec:
   - «desde Resultado» = `h.old ? 'notes' and h.new ?| array['result','share_result','done','result_at','result_by']`.
   - Último cambio de `notes` por `at desc, id desc`.
   - Indicación = `new ->> 'notes'` del último cambio de `notes` que **no** fue desde Resultado; si no hay, `old ->>
     'notes'` del primer cambio (`at, id`); si no, null.
   - Solo filas con `notes` no nulo, `result_notes` nulo y último cambio desde Resultado.
   - Respaldo antes de actualizar; `result_notes` = `notes`, `result_notes_by` = actor del último cambio, `notes` =
     indicación. Devuelve `{ "moved", "restored" }` (`restored` = las que quedan con indicación no nula).
   - `revoke all … from public, anon, authenticated`.
3. Al final: `select public._org_result_comments_052();`. Idempotente.

## Límites

Sin tocar app, pruebas ni migraciones anteriores. Sin commit ni push.

## Qué entregar

Resumen corto y la migración releída completa (sin líneas cortadas).
