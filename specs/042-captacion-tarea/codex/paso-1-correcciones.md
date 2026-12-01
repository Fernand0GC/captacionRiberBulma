# Correcciones · Spec 042 paso 1

QA: migración aplicada dos veces sin error (parches OK); `capture_task_test.sql` 24/26 (las 2 que faltan son C1);
pgTAP de metas y ventas en verde. Navegador: después de C1.

## C1 · «Ninguna de estas» debe ganarle a la inferencia del servidor (lo que señalaste)

Contrato nuevo en la spec (RF-06 y RF-10), con prueba nueva en `capture_task_test.sql` (caso «Tarea Once»):

- Base: en el parche de `submit_capture`, si `coalesce((p ->> 'no_task')::boolean, false)` es verdadero (con el mismo
  cuidado de cast: un valor raro cuenta como false), `v_task := null` **sin** llamar a `_capture_task`. Ajusta el
  parche y su inverso en el encabezado «Deshacer». Recuerda: solo parches de texto.
- App: `CapturePayload.no_task?: boolean` (comentado). Con «Ninguna de estas» elegida, el payload lleva
  `no_task: true` y no lleva `assignment_id`; en `none` no lleva ninguno de los dos; en `auto`/elección, solo
  `assignment_id`.

Mismos límites que `paso-1.md` (no toques pruebas ni migraciones anteriores; solo `20261201000400_capture_task.sql` y
la app). Entrega: resumen corto con los fragmentos de parche usados y la salida de vitest/tsc/eslint.
