# Encargo para Codex · Spec 088: empezar de nuevo e imprimir (D18, D19, D20)

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-088-reinicio`, rama `feat/088-kardex-reinicio`. Lee `CLAUDE.md` y en `specs/088-kardex-captacion/spec.md` D7, D8, D15, D16, D18 a D20, H6 y H7.
- Pruebas hoy en rojo: `tests/unit/kardex088_reset.test.ts` y `tests/unit/kardex088_print.test.ts`. No las cambies.
- Otra rama está editando `logic.ts` y `Section.tsx`: **no los toques** (puedes importar de ellos).

## Qué construir
1. `src/features/kardex/reset.ts`, puro: `resetItems`, `resetSummary`, `movedChanges`. Reutiliza `addItem`, `balanceChanges`, `income`, `outgoing`, `findSame`.
2. `src/features/kardex/print.ts`, puro: `printSections(items, branches)`.
3. `KardexPage.tsx`:
   - Botón secundario «Empezar de nuevo», junto a los filtros, solo si `!locked` y `resetSummary` no es null. Usa `Dialog`. Título «Empezar de nuevo el dd/mm/aaaa». Dice qué se borra
     («Vendidos: 11 · Ingresos: 0 · Otras salidas: 0», y los equipos que se quitan si hay) y de qué día salen los iniciales, o que se conservan si no hay cierre anterior.
     Botones «Cancelar» y «Borrar y empezar de nuevo».
   - Al confirmar: `clear()`, quitar avisos de cierre, `update` con los equipos nuevos y la misma observación. No pide recargar.
   - Después, aviso «Se borró lo cargado.» con botón «Deshacer», que restaura los equipos previos y conserva la observación actual. Se va con cualquier otro cambio de equipos
     (editar, agregar, quitar, actualizar iniciales), al cerrar y al recargar. Cambiar solo la observación no lo quita. No se puede usar si `locked`.
   - «Actualizar iniciales»: si `movedChanges` > 0, diálogo «Ya hay movimientos cargados» que explique en una frase que, si son del día anterior, se descontarían dos veces, con
     «Empezar de nuevo» (abre su confirmación), «Actualizar igual» y «Cancelar». Si es 0, actualiza directo como hoy.
   - Botón secundario «Imprimir» siempre visible para quien ve el kárdex. Llama a `window.print()`.
4. `KardexPrint.tsx`: hoja en un portal a `document.body`, oculta en pantalla y para lectores (`display: none`), visible solo al imprimir. Lo demás de la app no se imprime, sin afectar
   la impresión de otras pantallas (`body:has(.kardex-print)` en el CSS global). También sirve con Ctrl+P.
   Lleva «Kárdex · SUCURSAL», día, estado («BORRADOR», «SIN EMPEZAR» o «Cerrado · quién · cuándo»), una tabla por sección con encabezado que se repite en cada página y fila «Total»,
   detalles bajo el nombre y la observación si hay. Columnas: Equipo, Inicial, Ingresos, Vendidos, Enviados, Garantía, Prestados, Ajuste, Final.
   Letra negra sobre blanco con bordes finos: debe leerse sin imprimir fondos. Ninguna fila se parte entre páginas. Entra en hoja vertical, con nombres de hasta 119 letras.

## Límites
Sin migraciones, dependencias, commits ni push. TypeScript estricto, sin `any`, async/await. Mismo formato que los vecinos.

## Comprobar y entregar
`npx vitest run tests/unit/kardex088`, `npx tsc -b`, `npx eslint src/features/kardex`. Entrega: archivos, salida de los comandos y decisiones propias.
