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

---

## C2 · «Deshacer» ejecutable (QA de C1)

QA: C1 OK (capture_task 26/26 en local y 26/26 sobre una `submit_capture` reconstruida como la de producción, con
«interés alto»; navegador 18/18). Falta esto, para Fer:

El encabezado de `20261201000400_capture_task.sql` explica el deshacer de los parches en palabras («intercambiar
$old$ y $new$»). Crea `specs/042-captacion-tarea/deshacer.sql`, **ejecutable tal cual** en una transacción: define el
mismo `pg_temp.patch_function`, aplica los parches inversos en orden inverso (sin el bloque de compatibilidad) y luego
los `drop` del encabezado. En el encabezado de la migración, reemplaza la explicación por «Deshacer: ejecutar
specs/042-captacion-tarea/deshacer.sql». No cambies nada más de la migración.

Mismos límites. Entrega: resumen de una línea.
