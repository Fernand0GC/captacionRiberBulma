# Correcciones · Spec 088, paso 1

Mismo worktree y mismos límites que `paso-1.md`. QA agregó pruebas a `supabase/tests/kardex_088_test.sql` (contrato, no las cambies) y hay un recorrido en `qa/qa-kardex.cjs`.
La migración aún no está en producción: edita la misma `20270105000100_kardex_entry.sql`.

## Base
1. `night_kardex.differs`: un equipo con vendidos 0 y saldo 0 que está en un solo kárdex no es diferencia (nulo = 0).
2. `unclosed_day`: solo si es posterior a `previous.day`; hoy avisa para siempre un borrador viejo. Sin `previous`, el más reciente.
3. Respuesta perdida: la base guarda, la red corta y el reintento da `stale_revision` («Otra persona lo cambió»), cuando fue la misma persona. En `kardex_save`, si la guardada es
   exactamente `p_revision + 1`, sigue en borrador, `updated_by` y `acting_by` son los mismos y el contenido ya normalizado y la observación son iguales, devuelve la revisión guardada sin escribir. En cualquier otro caso, `stale_revision`.

## Pantalla
4. A 360 px, sin desplazar la tabla, se ven Equipo, Inicial, Ingresos, Vendidos, Otras salidas y Final. Usa columnas angostas y títulos cortos en el celular («Inic.», «Ingr.», «Vend.», «Otras», «Final»), con el nombre completo para lector de pantalla. En escritorio, igual que ahora.
5. Orden de los campos según el uso: primero Vendidos y el Final en vivo, juntos; después ingresos, enviados, garantía, prestados, ajuste e inicial.
6. En el celular la página toca los bordes: usa el margen de «Reporte de la noche».
7. Al pasar a otra aplicación (`visibilitychange` a oculto, `pagehide`) guarda al instante lo pendiente: el celular puede cerrar la pestaña antes de los 1,5 s.
8. «Quedó sin cerrar el …»: con un botón «Abrir» que lleva a ese día. Si la persona ya no tiene plazo (encargada o supervisor, antes de ayer), dice «Pide a tu jefa de ventas que lo cierre». No dupliques la regla del plazo en más de un lugar de la app.
9. La celda del nombre de la fila abierta queda blanca y el resto dorado: mismo fondo.

Agrega pruebas de lógica donde aporte. Corre `npx vitest run`, `npx tsc -b`, `npx eslint src tests`, `npx vite build`. Entrega un resumen corto.
