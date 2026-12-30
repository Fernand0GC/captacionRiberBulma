# Correcciones 1 · Spec 087, parte B (pantallas)

Mismo worktree y límites que `paso-3.md`. Navegador 51/51 y números correctos; lo que falta es de presentación. **Solo** `src/features/night/`. No cambies pruebas ni migraciones.

1. **Palabras cortadas** en las tablas: «VERDOLAG/O», «GUAYARAM/ERÍN», «Cerrad/o», «borrad/or». Causa: `[overflow-wrap:anywhere]` del `main` heredado por las celdas. Las celdas solo se parten en espacios.
   La columna fija cabe «GUAYARAMERÍN» y «MUTUALISTA» enteros (también a 360 px) y «Estado» del kárdex ocupa a lo sumo dos o tres líneas. El desplazamiento sigue dentro del recuadro.
2. **Decimales con coma** en pantalla («48,6», «-4,6 % · Bajó», «6,1 · Bajo»), como el resto de la app. Los porcentajes de metas llevan «%». En Excel siguen siendo números. Orden y filtros siguen funcionando.
3. **Orden**: «Sin dato» va siempre al final, ascendente o descendente, y no se mezcla con números.
4. **Mes** escrito igual en los tres: «Diciembre 2026», «Julio 2026», «Noviembre 2026».
5. **Kárdex**: «Ver detalle» solo si la sucursal tiene kárdex leído (`closed`, `draft`, `reopen_requested`). «Prestados» o «Garantías» sin filas dice «Ninguno»/«Ninguna», no «Sin dato»: ahí sí se leyó y no hay.
   El botón queda alineado a la izquierda, igual abierto que cerrado.
6. **Tarjeta «En cobros» sin total**: además de «Sin dato», di cuántas faltan: «Falta cargar 1 sucursal». Los nombres ya están en la tabla.

Corre Vitest, `tsc -b`, ESLint y `vite build`. Resumen corto.
