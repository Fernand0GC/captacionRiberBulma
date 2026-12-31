# Encargo para Codex · Spec 088, D17: fila «Total» en el kárdex

- Solo este worktree, rama `feat/088-total-kardex`. Lee D7 y D17 de `specs/088-kardex-captacion/spec.md`.
- Contrato, no lo cambies: `tests/unit/kardex088_totals.test.ts`.

## Qué hacer
1. `src/features/kardex/logic.ts`: `totals(items: KardexItem[], kind: Kind): { initial, income, sold, outgoing, final }`, reutilizando `income`, `outgoing` y `finalOf`.
2. `src/features/kardex/Section.tsx`: un `<tfoot>` al final de la tabla, antes de «Agregar equipo», con `<th scope="row">Total</th>` y las cinco cifras en el orden de las
   columnas. Estilo del total de `src/features/night/Table.tsx` (`bg-sand font-bold`); la primera celda fija a la izquierda como las de equipo. Final negativo en rojo, como en las filas.
3. Se calcula con todos los equipos de la clase, nunca con las filas filtradas. Sin equipos en la clase, no hay fila.
4. Si búsqueda, filtros o «solo movidos» esconden alguna fila, debajo de la tabla: «El total incluye los N equipos de la sección, también los que no se ven.»
   (con 1: «El total incluye el único equipo de la sección, aunque no se vea.»). Si no esconden nada, sin nota.

## Límites
Sin dependencias, base, migraciones, otras pantallas ni pruebas. Cambio mínimo. A 360 px sin desborde. Sin commits.
Antes de terminar: `npx tsc -b --noEmit`, `npx eslint src/features/kardex`, `npx vitest run`. Resume en menos de 12 líneas.
