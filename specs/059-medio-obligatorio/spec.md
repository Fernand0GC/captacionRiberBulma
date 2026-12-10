# Spec 059 · Medio de captación obligatorio en «Ventas del día»

- Estado: aprobada por el usuario el 2026-12-10 (plan, pantalla de faltantes y 16 criterios).
- Reemplaza la decisión **D4** de la spec 057 («lo que no se reparte queda Sin identificar y se guarda igual»).
- Rige desde que se sube. Lo ya cargado se queda como está: los días anteriores siguen mostrando «Sin identificar».

## Por qué

En producción (08 y 09/12) 6 de 9 sucursales repartieron casi todo, pero Guayaramerín, Santa Cruz Contado y
Rurrenabaque guardaron sus ventas sin medio, saliendo del panel con «No sé», «← Volver», «Listo» o Escape. El medio solo
sirve si está completo. Desde esta spec **no se puede guardar un turno con ventas sin decir de qué medio salió cada una**,
y la pantalla guía a quien carga para que lo entienda sin explicación.

## Decisiones

- **D1 · Obligatorio en la pantalla y en la base.** La base rechaza un guardado con reparto incompleto (`channel_required`).
  Así ni una versión vieja de la app instalada en el celular puede guardar sin medio.
- **D2 · Sin «No sé».** No existe salida para no elegir. «Otro» ya está inactivo en el catálogo.
- **D3 · Atajo: tocar el nombre del medio pone ahí todo lo que falta** de esa casilla. Con 24 ventas de un solo medio es un
  toque, no 24.
- **D4 · Al tocar «Guardar» con faltantes, pantalla de faltantes dentro del mismo modal** (no una ventana encima, por la
  D2 de la 057): lista de lo que falta, cada fila con «Elegir»; después de «Listo ✓» se vuelve a esa lista; con todo
  completo, «✓ Todo listo» y «Guardar» que guarda directo.
- **D5 · Quitar un reporte no pide medio.** Un turno con todo en 0 tampoco.
- **D6 · No cambia**: permisos, orden de turnos, día completo, días cerrados, lista y orden de medios, tarjetas del turno y
  del día (siguen mostrando «SIN IDENTIFICAR» para lo viejo), «Todas las sucursales», Rendimiento por canal.

## Base de datos (RF-5901 a RF-5904)

Migración nueva `supabase/migrations/20261210000100_daily_sales_channel_required.sql`. Sin tablas nuevas.

- **RF-5901** · `daily_sales_save(p_branch, p_day, p_shift, p_units, p_channels)` y
  `daily_sales_save_full_day(p_branch, p_day, p_units, p_channels)` mantienen firma, permisos y todos sus controles
  actuales, en el mismo orden. **Después** de la validación de reparto de la 057 (`channel_split`) y **antes** de escribir,
  agregan: para cada casilla con cantidad nueva > 0, el reparto efectivo debe sumar **exactamente** la cantidad.
  - Reparto efectivo = `p_channels` si no es nulo; si es nulo, el reparto ya guardado de ese turno (regla de la 057).
  - Si alguna casilla queda con menos → `raise exception 'channel_required'`. Nada se escribe.
  - Repartido de más sigue siendo `channel_split` (ya existe).
- **RF-5902** · Quitar el turno (`p_units` nulo) no exige nada. Un turno con todas las cantidades en 0 tampoco.
- **RF-5903** · En `daily_sales_save_full_day` la regla vale para la mañana (la tarde queda en 0).
- **RF-5904** · Orden de errores: los de la 041 (`forbidden`, `day_closed`, `invalid_input`, `shift_order`) y
  `channel_split` salen antes que `channel_required`.

Deshacer: volver a crear las dos funciones con los cuerpos de `specs/059-medio-obligatorio/codex/vigentes.sql`.

## Lógica pura (RF-5905) · `src/features/goals/channelSplit.ts`

Firmas exactas (las importan las pruebas):

```ts
export type MissingCell = { key: SalesKey; units: number; state: 'empty' | 'partial' | 'over' | 'complete'; missing: number; over: number }
// Casillas con cantidad > 0 que NO están completas, en el orden de SALES_KEYS. missing = cantidad − repartido (≥ 0); over = repartido − cantidad (≥ 0).
export function missingCells(units: SalesUnits, split: ChannelSplit): MissingCell[]
// Todas las casillas con cantidad > 0, con su estado (para la pantalla de faltantes, que muestra también las ya completas).
export function cellsWithUnits(units: SalesUnits, split: ChannelSplit): MissingCell[]
// Suma a channelId lo que falta para llegar a units. Si no falta nada, devuelve la misma celda sin cambios.
export function fillRemaining(units: number, cell: Record<string, number>, channelId: number): Record<string, number>
// «Con medio: X de Y». X = suma por casilla de min(repartido, cantidad); Y = total de cantidades.
export function channelCoverage(units: SalesUnits, split: ChannelSplit): string
// Texto del contador del panel.
export function remainingText(units: number, assigned: number): string
```

- `remainingText`: falta → «Te faltan N por elegir» (N = 1: «Te falta 1 por elegir»); completo → «✓ Todas elegidas»;
  de más → «Te pasaste por N: quita N.».
- `splitSummary` cambia solo en `empty` y `partial`:
  - `empty`: «⚠ Falta elegir de dónde salieron las N · tocar aquí» (N = 1: «⚠ Falta elegir de dónde salió 1 · tocar aquí»).
  - `partial`: los medios como hoy y al final «⚠ faltan N · tocar aquí» (N = 1: «⚠ falta 1 · tocar aquí»).
    Ej.: «Visita 4 · Facebook 3 · ⚠ falta 1 · tocar aquí».
  - `complete`, `over` y `none`: igual que en la 057.

## Pantalla

### Panel «¿De dónde salieron?» (`ChannelSplitPanel.tsx`)

- **H1.1** Sin botón «No sé».
- **H1.2** Debajo de «¿De dónde salieron?», el contador `remainingText` (grande, `aria-live="polite"`). Reemplaza la línea
  «Sin identificar: N».
- **H1.3** Botón principal: falta → «Faltan N» (N = 1: «Falta 1») desactivado; de más → «Listo ✓» desactivado; completo →
  «Listo ✓» activo.
- **H1.4** El nombre de cada medio es un botón (`aria-label` «Poner las que faltan en Facebook», alto ≥ 44 px) que llama a
  `fillRemaining`. Desactivado si no falta nada.
- **H1.4b** (corrección de QA, 2026-12-10) Mientras falte algo, debajo del contador se ve en texto chico:
  «Toca el nombre de un medio para poner ahí todas las que faltan.» Sin faltantes no se muestra. El nombre de cada medio
  se ve tocable (subrayado punteado), sin cambiar su tamaño.
- **H1.5** «← Volver» y Escape siguen cerrando el panel sin exigir nada (para corregir una cantidad). Vuelven a donde se
  abrió: a las casillas, o a la pantalla de faltantes si se abrió desde ahí.

### Lista de casillas (`SalesDialog.tsx`)

- **H2.1** Bajo cada casilla con cantidad, el resumen de `splitSummary` como hoy: verde completo, ámbar falta, rojo de más.
- **H2.2** Bajo el total: `channelCoverage` («Con medio: X de Y»), en lugar de «Con medio: X · Sin identificar: Y».
- **H2.3** «Guardar» siempre se puede tocar (salvo guardando). Si no hay faltantes, guarda directo, como hoy.
- **H2.4** Si hay faltantes (incluido repartido de más), no guarda y muestra la pantalla de faltantes.
- **H2.5** Se quita el aviso «Revisa el reparto de …» y el desactivado de «Guardar» por repartido de más: ahora lo resuelve
  la pantalla de faltantes.
- **H2.6** «Quitar este reporte» funciona como hoy, sin pedir medio.

### Pantalla de faltantes (nueva, dentro del mismo `Dialog`)

- **H3.1** Reemplaza las casillas (igual que el panel). El título del modal no cambia. Arriba: «← Volver a las ventas».
- **H3.2** Texto: «Antes de guardar, falta elegir de dónde salieron:».
- **H3.3** Una fila por casilla con cantidad (`cellsWithUnits`), con la etiqueta de `shiftReport` y «· N ventas»
  (N = 1: «· 1 venta»):
  - falta → botón «Elegir»;
  - de más → en rojo «Te pasaste por N» y botón «Revisar»;
  - completa → «✓» en verde, sin botón.
- **H3.4** «Elegir» / «Revisar» abre el panel de esa casilla. Al cerrarlo (con «Listo ✓», «← Volver» o Escape) se vuelve a
  esta pantalla.
- **H3.5** Pie: con faltantes, «Te faltan N de M casillas» (N = 1: «Te falta 1 de M casillas»; M = casillas con cantidad).
  Sin faltantes: «✓ Todo listo» y botón «Guardar» que guarda directo.
- **H3.6** «← Volver a las ventas» vuelve a las casillas sin guardar.
- **H3.7** Si la base rechaza, el mensaje se ve dentro del modal y no se cierra (como hoy).

### Error (RF-5906) · `src/lib/errors.ts`

`channel_required`: «Falta elegir de dónde salieron algunas ventas. Si no ves la pregunta, cierra la app y ábrela de nuevo.»

## Criterios de aceptación (aprobados)

1. Al escribir 8 en una casilla se abre el panel con «Te faltan 8 por elegir» y sin «No sé».
2. Con 5 de 8, el botón dice «Faltan 3» y no responde; con 8 dice «Listo ✓».
3. Con 2 en Facebook, tocar el nombre «Tienda» deja Tienda en 6 y el contador en «✓ Todas elegidas».
4. Sin faltantes, tocar el nombre de otro medio no cambia nada.
5. Casilla incompleta: aviso ámbar «⚠ …tocar aquí»; completa: reparto en verde.
6. El total dice «Con medio: X de Y».
7. Con 2 casillas incompletas, «Guardar» no guarda y muestra la pantalla de faltantes con 2 filas y «Elegir».
8. Al completar una con «Listo ✓» se vuelve a la lista con esa fila en ✓; al completar todas, «✓ Todo listo» y «Guardar»
   guarda.
9. Una casilla de más sale en rojo «Te pasaste por N» con «Revisar».
10. «← Volver a las ventas» regresa sin guardar.
11. Sin faltantes, «Guardar» guarda directo.
12. «Quitar este reporte» y un turno en 0 no piden medio.
13. La base rechaza turno o día completo con reparto incompleto (`channel_required`) con el mensaje de RF-5906.
14. La base permite quitar el reporte.
15. Auxiliar u otra sucursal siguen sin poder guardar (`forbidden` antes que `channel_required`).
16. Días anteriores y tableros sin cambios; las pruebas existentes siguen en verde, ajustadas a la regla nueva donde
    guardaban sin medio.

## Pruebas

- pgTAP nueva: `supabase/tests/daily_sales_required_test.sql`.
- pgTAP ajustadas a la regla nueva (guardaban ventas sin medio o con reparto incompleto): `daily_sales_test.sql`,
  `daily_sales_order_test.sql`, `daily_sales_overview_test.sql`, `sales_goals_test.sql`, `daily_sales_channels_test.sql`.
  Usan el ayudante `pg_temp.full_split(p_units)` (todo a Facebook) para no cambiar lo que prueban.
- Vitest: `tests/unit/channelSplit.test.ts` (textos nuevos de `splitSummary` y funciones de RF-5905).
- Navegador: script de QA de Claude con Playwright, celular de 360 px y modo noche.
