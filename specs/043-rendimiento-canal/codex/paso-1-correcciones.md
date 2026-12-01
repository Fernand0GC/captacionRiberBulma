# Correcciones · Spec 043 paso 1 (tras el demo con datos maduros)

QA del paso 1: pgTAP 22/22, Vitest y navegador 15/15. Con el demo (`supabase/scripts/demo-rendimiento.sql`, ~45 días)
aparecieron 3 cosas. La spec ya está actualizada («Definiciones», RF-01, RF-02) y hay pruebas nuevas en rojo:
`channel_performance_test.sql` (ahora 24; fallan la 14 y la 16) y `tests/unit/performance.test.ts` (falla el promedio
ponderado). No modifiques pruebas.

## C1 · «Madurando» = menos de 14 días (decisión del usuario)
En `20261201000500_channel_performance.sql`: `maturing` = sin venta en la ventana y `client_created_at > now() -
interval '14 days'` (antes 30). La ventana de ventas sigue en 30 días. La migración aún no está en producción: edítala
(debe poder reaplicarse sobre la versión anterior: es un `create or replace`).

## C2 · Días a venta al agrupar = promedio ponderado por ventas
`groupRows` en `src/features/performance/logic.ts`: `median_days_to_sale` del grupo = Σ(mediana × ventas) / Σ ventas
de las filas con mediana y ventas, redondeado a 1 decimal; null si no hay. En la tabla, cuando la fila viene de juntar
varias, mostrar «≈6» (con «≈»); si es una sola fila, el número solo.

## C3 · Turnos con 4 decimales desde la base
`person_shifts` con 4 decimales (`round(…, 4)`) en la función; en pantalla siempre `toFixed(2)` al mostrar (tabla y
cualquier otro lugar). Así tres tercios agrupados se ven 10.00 y no 9.99.

Mismos límites que `paso-1.md`. Entrega: resumen corto y salida de vitest/tsc/eslint.

---

## C4 · (QA de C1–C3) Turnos en el texto de la alerta, sin regex

C1–C3 OK (pgTAP 24/24, demo: ya sale «mucho esfuerzo, ninguna venta»). Pero `performanceAlerts` arma el texto con
`${r.person_shifts}` y después lo reescribe con una expresión regular (logic.ts ~177) para forzar 2 decimales: frágil y
muestra «15.00 turnos». Quita esa reescritura y formatea al armar el texto con una función `fmtShifts(n: number):
string` exportada en `logic.ts`: redondea a 2 decimales y quita ceros finales («15», «10.5», «2.33»). Úsala también en
la tabla si te sirve (ahí puede quedar con 2 decimales fijos). Prueba nueva en `performance.test.ts` («corrección 4»).
Mismos límites. Entrega: una línea + salida de vitest/tsc/eslint.
