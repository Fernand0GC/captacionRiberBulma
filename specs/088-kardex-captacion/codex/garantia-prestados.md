# Encargo para Codex · Spec 088: garantía y prestados, aparte y de un día al otro (D21)

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-union-mcp`, rama `feat/088-garantia-prestados`. Lee `CLAUDE.md` y en `specs/088-kardex-captacion/spec.md` D7, D8, D15, D17 a D21, H8 y Contratos.
- Pruebas en rojo, no las cambies: `tests/unit/kardex088_{held,totals,print,reset}.test.ts`, `supabase/tests/kardex_held_088_test.sql` y una de `kardex_088_test.sql`.

## Qué construir
1. **Base**, `supabase/migrations/20270108000100_kardex_held.sql`, solo `create or replace` (sin tablas ni datos), conservando firma, `security definer`, `search_path=''` y permisos:
   - `_kardex_previous`: cada equipo suma `warranty` y `loaned` (0 si falta la clave). `units` sigue siendo el total. Mismo agrupado por clase y `kardex_key`, mismo orden y mismo filtro.
     No cambies `_kardex_totals`: la usa `night_kardex`.
   - `kardex_get`: el kárdex sin guardar abre con esa garantía y esos prestados. **Parte de la versión de `20270107000100_night_cutover.sql`**, que es la vigente, no de la 20270105. Nada más cambia.
   - `specs/088-kardex-captacion/reversion-088-garantia.sql`: restaura las dos funciones exactamente como están hoy.
2. **`logic.ts`**: `Previous = Balance & { warranty: number; loaned: number }` para los saldos anteriores (`Balance` queda para los envíos). `outgoing` = enviados + ajuste; `finalOf` y `tomorrow` dan lo mismo que hoy.
   `totals` suma `warranty` y `loaned`. `moved(item, previous)`: qué cuenta como movimiento (D21). `refreshInitials` según D21.
3. **`reset.ts`**: `resetItems` vuelve a la garantía y los prestados del cierre. `resetSummary` suma `held`: equipos cuya garantía o préstamo difiere del último cierre (de cero si no hay o no estaba).
   `movedChanges` no cuenta garantía ni préstamo.
4. **`Section.tsx`**: columnas Equipo, Inicial, Ingresos, Vendidos, Otras salidas, Final, Garantía, Prestados; cortas «G» y «P». Filtro, orden y total también en las nuevas.
   Si el valor difiere del último cierre (y hay cierre), debajo va «ayer N» en letra chica. «Solo con movimiento» usa `moved`. El rojo de los negativos sigue solo en Final.
   A 360 px las 8 columnas entran sin desplazamiento horizontal, con el nombre legible; hoy cada número ocupa 14 %.
5. **`Equipment.tsx`**: Garantía y Prestados salen de la grilla de salidas a un bloque propio con título «Siguen en la sucursal», la frase «Mañana quedan igual hasta que los cambies.» y, si había,
   «Ayer: N» junto a cada campo. Las etiquetas accesibles siguen siendo exactamente «Garantía» y «Prestados».
6. **`KardexPage.tsx`**: al recuperar un equipo que falta (`choose`), vuelve con su inicial, su garantía y sus prestados. En el diálogo «Empezar de nuevo», si `held` > 0:
   «Garantía y prestados vuelven a como estaban en el último cierre: N equipo(s).» (sin cierre anterior: «quedan en cero»).
7. **`print.ts` y `KardexPrint.tsx`**: orden Inicial, Ingresos, Vendidos, Enviados, Ajuste, Final, Garantía, Prestados.

## Límites
No toques el Reporte de la noche ni Riber Bulma. Sin dependencias, commits, push ni cambios en la base (la migración la aplico yo). TypeScript estricto, sin `any`. Mismo formato que los vecinos.

## Comprobar y entregar
`npx vitest run`, `npx tsc -b`, `npx eslint src/features/kardex`. Entrega: archivos, salida de los comandos y decisiones propias.
