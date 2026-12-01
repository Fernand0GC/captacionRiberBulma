# Correcciones · Spec 044 paso 1

QA: pgTAP `push_test.sql` 20/20 y paridad OK (`capture_task_test` y `channel_performance_test` sin cambios), Vitest 515,
build 165,11 kB gzip.

## C1 · La migración 0600 no se puede reaplicar
Al aplicarla dos veces: `ERROR: relation "push_subscriptions" already exists`. Hazla idempotente como las demás
(`create table if not exists`, `create index if not exists`, `create or replace function`, `drop policy if exists`…).
Es la única migración que puedes tocar en esta corrección.
