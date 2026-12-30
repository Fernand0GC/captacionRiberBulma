# Correcciones 2 · Spec 088 (revisión independiente)

Mismo worktree y límites que `paso-1.md`. Pruebas nuevas, en rojo, que son contrato: `kardex_088_test.sql`, `kardex088.test.ts`, `kardex088_autosave.test.ts`. Lee D11, D15 y D16 de la spec. Edita la misma migración.

1. **Se pierde lo escrito.** Si se corta la respuesta de un guardado y la persona sigue escribiendo, lo nuevo reemplaza el lote fallido y da un choque falso. Tras un fallo de red, reenvía primero el mismo lote hasta confirmarlo; después lo nuevo.
   Aplica también a `flush` y al guardado al ocultar la página.
2. **`kardex_key` y `kardexKey`:** quitadas las unidades, un «+» pegado al final de una palabra que tiene alguna letra, y no seguido de letra o cifra, es la palabra «plus». «8+ 256» y «BLACK+DECKER» siguen igual.
3. **D15.** `balance_changed` en `kardex_get` (false si no está cerrado) y en `night_kardex` (null si no vale el de Captación). Una sola función interna. En la app, `balanceChanges` y `refreshInitials`; el borrador usa el `previous` fresco de cada relectura, no el de cuando se
   abrió. Aviso con cantidad de equipos y botón «Actualizar iniciales». Cerrado: «El saldo del dd/mm cambió después de cerrar» (y «Pide a tu jefa de ventas que lo reabra» si no puede reabrir). En el reporte, dentro de Estado: «· Cambió el saldo anterior».
4. **Medianoche.** El día de hoy se recalcula al volver a la pantalla y al cambiar la fecha: el calendario deja elegir el nuevo y un aviso dice «Ya es dd/mm · Estás en el kárdex del dd/mm» con botón «Ir a hoy». No mueve solo un borrador ni lo guarda en otro día.
5. **Rechazos definitivos** (`forbidden`, `day_closed`, `invalid_input`, sesión vencida): no se reintentan ni dicen «reintentando»; se muestra el motivo con `explain` y se conserva lo escrito. Un cambio nuevo vuelve a probar. Solo red y servidor se reintentan.
6. **D16.** Guarda en `localStorage` lo pendiente en cada cambio, con persona, sucursal, día, revisión y hora; se borra al confirmarse o al descartarlo a propósito. Al abrir: con la misma revisión, se aplica solo, se guarda y dice «Recuperamos lo que no se había guardado»; con otra revisión, pregunta
   «Usar lo mío» o «Descartar» y muestra la hora; si está cerrado, avisa y permite descartar. Con lo guardado igual al contenido de la base, se borra en silencio. Valida lo leído (puede estar dañado) y tolera que `localStorage` falle. Lógica pura en un archivo con pruebas propias. Nunca aparece a otra persona del mismo teléfono.
7. `reversion-088.sql`: `begin;`/`commit;`, y anota que primero se vuelve atrás la app.

Corre `npx vitest run`, `npx tsc -b`, `npx eslint src tests`, `npx vite build`. Entrega un resumen corto.
