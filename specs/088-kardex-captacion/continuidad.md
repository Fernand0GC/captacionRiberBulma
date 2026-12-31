# Relevo · Spec 088, kárdex que se llena en Captación

**PARCIAL**: terminada y probada en local (2026-12-30). Falta el sí del usuario para producción.

- Worktree `worktrees/captacion-087`, rama `feat/088-kardex-captacion`, sobre `main` `59e78f5` más 3 commits de documentación de la 087. Sin push.
- Migración `20270105000100_kardex_entry.sql`, aplicada en la base local. Pase y vuelta atrás: `pase/README.md`.
- QA: `qa/datos-demo-kardex.sql` (inventados, Trinidad y Verdolago), `qa/qa-kardex.cjs`, `qa/tour-kardex.cjs`. App local: puerto 5187, config de la 087.
- Si otra sesión carga la máquina, los recorridos fallan al ingresar: esperar y repetir.
- Los datos demo de la 088 borran el estado «Falta» que usa el QA de la 087: recargar los de la 087 antes de correrlo.
- Pendiente: validar con Jessica D9 (la diferencia con ventas avisa, no bloquea) y D5 (encargada: hoy y ayer).

## D17 · Fila «Total» (2026-12-31)
**PARCIAL**: terminada en local, rama `feat/088-total-kardex`, sin push. Falta el sí del usuario para producción. Solo pantalla: sin migraciones; se vuelve atrás con la app anterior.
Evidencia: Vitest 1.250/1.250, tipos y lint 0, `qa/qa-total.cjs` 15/15, `qa/qa-kardex.cjs` 51/51, 114,42 KB de 170.

## D18 a D20 · Empezar de nuevo, aviso de doble descuento e imprimir (2026-12-31)
**PARCIAL**: terminado en local, sin commit ni push. Falta el sí del usuario para producción. Worktree `worktrees/captacion-088-reinicio`, rama `feat/088-kardex-reinicio`, sobre `main` `1f5579e`.
Solo pantalla, sin migraciones. Código: `reset.ts`, `print.ts`, `KardexPrint.tsx`, `KardexPage.tsx`, `index.css`. App local: puerto 5188.
Caso que lo originó: en Verdolago cargaron las ventas del 30/12 en el 31/12. Arreglo puntual: `RB-union/borrar-borrador-kardex-verdolago-produccion.sql` (lo ejecuta el usuario; ensayado en local; no confirmado en producción).
La hoja impresa está siempre en el DOM, oculta: en QA, buscar los textos de estado dentro de `main`.

## D21 · Garantía y prestados, aparte y de un día al otro (2026-12-31)
**PARCIAL**: terminada y probada en local; falta el sí del usuario para producción. Pedido de Jessica Cortez. Worktree `worktrees/captacion-union-mcp`, rama `feat/088-garantia-prestados`
sobre `main` `c94873c`, **sin commit ni push** (los hace el usuario). Con migración: `20270108000100_kardex_held.sql`, aplicada en la base local. Pase: `pase/README.md`, sección D21 (base antes que app).
Programó Codex (`codex/garantia-prestados.md`); pruebas, revisión y QA, Claude.
Evidencia: Vitest 1.282/1.282, tipos, lint y build; pgTAP `kardex_088` 152/152, `kardex_held_088` 19/19, 089 38/38, resumen 087 40/40; `night_087` 83 y 14 rojos, igual que antes del cambio.
Navegador: `qa-garantia` 21/21, `qa-total` 15/15, `qa-reinicio` 23/23, `qa-kardex` 51/51. La reversión deja las dos funciones idénticas.
`kardex_088_test.sql` fallaba en local por `shipment_events` ajenos: ahora los limpia dentro de su transacción.
«Ayer N» compara con el último cierre, que puede ser de un día anterior. Pendiente: teléfono e impresora reales y el visto bueno de Jessica en pantalla.
App local: `npx vite --port 5189` con las variables de `captacionRiberBulma/.env.local`.
