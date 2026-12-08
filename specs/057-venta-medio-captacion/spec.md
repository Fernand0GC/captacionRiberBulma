# Especificación: Metas · Ventas del día por medio de captación

**Rama**: `feat/057-venta-medio-captacion` (worktree `RB-union/worktrees/captacion-057`, sale de `origin/main` dca512e) ·
**Creada**: 2026-12-08 · **Estado**: Implementada en local (2026-12-08), sin push. Evidencia: pgTAP
`daily_sales_channels_test.sql` 40/40 y las 5 suites de ventas anteriores en verde (los 8 archivos que fallan en la batería
completa no tocan ventas y fallan por datos locales del catálogo); Vitest 791/791; `tsc` y lint OK; QA en navegador 36/36
(encargada, supervisor con día completo, 360 px); ensayo de producción con rollback: precheck 8/8 OK, poscheck 8/8 OK.
Cambio de contrato: `daily_sales_order_test.sql` H7.2 compara el turno entero y ahora ignora la clave nueva `channels`.

**Origen**: pedido del usuario (2026-12-08): «seguir como está pero agregarle al meter la venta que diga por qué medio de
captación se hizo esa venta». Se compararon 6 formas en un prototipo
(https://claude.ai/artifact/Umdkrn6LkZLPQX7eVH75yh, copia en `decisiones.html`) y el usuario eligió la suya: **al escribir
la cantidad de una casilla, se pregunta de qué medio salieron esas ventas**, con todas las recomendaciones del análisis de
experiencia de uso. Extiende la spec 041 (ventas del día cargadas a mano); no toca la 055 (vista de todas las sucursales).

## Qué resuelve

La encargada carga las ventas de la mañana y de la tarde solo como cantidades (línea × crédito/contado). El medio de
captación (Facebook, Visita, Volanteo…) solo existe cuando alguien marca la venta en la ficha del cliente, y eso se hace poco
(al 01/12, de 2 a 25,6 ventas marcadas por cada 100 captados según la sucursal). Con esta spec, cuando escribe «8» en
Celulares crédito, el mismo modal le pregunta de dónde salieron esas 8. Lo que no sepa queda «Sin identificar».

## Cómo encaja en el sistema

- **Se reutiliza**: tabla `daily_sales` y sus RPC (`daily_sales_get`, `daily_sales_save`, `daily_sales_save_full_day`,
  ayudantes `_daily_sales_access`, `_daily_sales_can_edit`, `_daily_sales_check_units`); catálogo de medios `channels` (el
  mismo de la ficha del cliente, `prospects.channel_id`); `SalesDialog.tsx`, `DailySalesTab.tsx` (`ShiftCard`), `sales.ts`,
  `api.ts`, `Dialog`, `Button`, `NUMERIC_INPUT`, `toAppError`.
- **Se agrega**: tabla `daily_sales_channels`; parámetro `p_channels` en las dos funciones de guardado; `channels` por
  turno y `channel_options` en `daily_sales_get`; lógica pura en `src/features/goals/channelSplit.ts`; el panel «¿De dónde
  salieron?» dentro de `SalesDialog`; la línea «Por medio» en las tarjetas.
- **No se toca**: permisos y reglas de la 041 (mismo día para encargada y supervisor, `day_closed`, `shift_order`, día
  completo), `monthly_goals_progress`, la pestaña Diarias, Mensuales, `daily_sales_overview` (055), el Rendimiento por
  canal (043) y la alerta de calidad `unmarked_sales` (042).

## Decisiones (aprobadas por el usuario el 2026-12-08)

- **D1 · Se pregunta por casilla, al escribir la cantidad.** Medio por línea y por crédito/contado: es el dato más rico y
  se pregunta cuando el número está fresco. Las casillas en 0 no preguntan.
- **D2 · La pregunta reemplaza la lista dentro del mismo modal**, con «← Volver». No es una ventana encima de otra: en el
  celular taparía la lista y habría dos formas de cerrar.
- **D3 · Se abre al salir de la casilla (o con Enter), nunca mientras se escribe.** Al teclear, «10» la abriría con el «1».
  También se abre tocando el resumen de la casilla.
- **D4 · Lo que no se reparte queda «Sin identificar» y se guarda igual.** Nunca frena la carga. «Sin identificar» no se
  guarda como medio: es la diferencia entre la cantidad y lo repartido.
- **D5 · La lista son los medios activos de la ficha del cliente** (`channels.active`), para poder cruzarla con las ventas
  marcadas y con el Rendimiento por canal. Hoy son 13.
- **D6 · Los 5 más usados por la sucursal van arriba**, el resto detrás de «Ver los N medios». «Más usados» = suma de
  unidades repartidas por esa sucursal en los 30 días que terminan el día elegido; empate o sin uso: por nombre.
- **D7 · Los medios llegan con `daily_sales_get`**, en la misma consulta de la pantalla: abrir la pregunta no consulta al
  servidor. No hace falta carga perezosa: son 13 filas.
- **D8 · Se guarda todo en una sola llamada** (`p_channels` en las funciones de guardado), para que cantidades y reparto
  nunca queden a medias. Un reparto mayor que la cantidad lo rechaza la base (`channel_split`), aunque la pantalla ya lo
  impide.
- **D9 · Días anteriores a la 057** no tienen reparto: se ven como todo «Sin identificar» y se pueden completar con
  «Corregir» si el día todavía es editable.

## Vocabulario

- **Casilla**: una de las 6 combinaciones línea × pago (`phones_credit`…).
- **Reparto**: cuántas ventas de una casilla salieron de cada medio.
- **Sin identificar**: cantidad de la casilla − suma del reparto (nunca negativa).

## Historias

### H1 · Repartir al escribir la cantidad (P1)

1. **Dado** el modal «Ventas de la MAÑANA» abierto, **cuando** la encargada escribe 8 en «CELULARES CRÉDITO» y sale de la
   casilla (Tab, Enter o toca fuera), **entonces** la lista se reemplaza por el panel «CELULARES CRÉDITO: 8 ventas» con
   «¿De dónde salieron?», un botón «← Volver», los 5 medios más usados con botones «−» y «+», el botón «Ver los 13 medios»
   y la fila «Sin identificar: 8».
2. **Cuando** toca «+» 3 veces en Facebook y 4 en Visita, **entonces** ve Facebook 3, Visita 4 y «Sin identificar: 1».
   Cuando lo repartido llega a 8, los «+» se desactivan.
3. **Cuando** toca «Listo», **entonces** vuelve a la lista y debajo de la casilla dice «Facebook 3 · Visita 4 · 1 sin
   identificar». El foco queda en la casilla siguiente.
4. **Cuando** toca «No sé», **entonces** se borra el reparto de esa casilla, vuelve a la lista y la casilla dice «8 sin
   identificar · repartir».
5. **Cuando** toca «← Volver» o aprieta Escape, **entonces** vuelve a la lista conservando lo repartido. Escape **no**
   cierra el modal mientras se ve el panel.
6. **Dado** una casilla en 0, o que se sale de ella sin cambiar el número, **entonces** no se abre nada.
7. **Cuando** toca el resumen de una casilla con cantidad, **entonces** se abre su panel.
8. «Ver los 13 medios» muestra todos los activos; un medio con valor siempre se ve aunque no esté entre los 5.
9. Mientras escribe en la casilla, el panel no se abre (D3).

### H2 · Corregir el número después de repartir (P1)

1. **Dado** Celulares crédito con 8 repartidas Facebook 3 y Visita 4, **cuando** cambia la casilla a 6 y sale, **entonces**
   se abre el panel con el aviso «Cambiaste de 8 a 6: quita 1.», «Te pasaste por 1: quita 1.» y «Listo» desactivado.
2. **Cuando** la cambia a 10, **entonces** se abre con «Cambiaste de 8 a 10: reparte 3 más.».
3. **Cuando** la cambia a 0, **entonces** el reparto de esa casilla se borra sin preguntar.
4. **Dado** que vuelve con «← Volver» teniendo un reparto mayor que la cantidad, **entonces** la casilla dice «Repartiste
   de más: revisar» en rojo y «Guardar» queda desactivado con el aviso «Revisa el reparto de CELULARES CRÉDITO.».

### H3 · Guardar y ver lo guardado (P1)

1. **Cuando** guarda, **entonces** se guardan cantidades y reparto juntos; al reabrir con «Corregir», cada casilla muestra
   su resumen sin volver a preguntar.
2. Debajo del total del modal: «Con medio: X · Sin identificar: Y».
3. La tarjeta del turno («Mañana» / «Tarde») suma, después de las 6 filas, «POR MEDIO:» y una fila por medio con su total
   del turno (de mayor a menor) y al final «SIN IDENTIFICAR: N» si hay. Sin ningún reparto no se muestra el bloque.
4. La tarjeta «Total del día» suma «Por medio» con el total del día (mañana + tarde) por medio y «Sin identificar».
5. «Día completo» (casilla de la mañana nueva) guarda el reparto en la mañana, igual que las cantidades.
6. «Quitar este reporte» borra también el reparto de ese turno.
7. Un día anterior a la 057, al abrir «Corregir», muestra todas las casillas con cantidad como «N sin identificar ·
   repartir» (D9).

### H4 · Permisos y rechazos (P1)

1. Quien no puede cargar ventas de la sucursal tampoco puede guardar reparto (`forbidden`, igual que hoy).
2. Encargada y supervisor: reparto solo el mismo día (`day_closed`, igual que hoy). Jefe de ventas, gerente y Sistemas:
   cualquier día pasado.
3. La base rechaza con `channel_split`: un reparto mayor que la cantidad de su casilla; una clave que no es casilla; un
   medio que no existe; un medio inactivo que no estaba ya en ese reparto; un valor no entero, negativo o mayor que 9999.
   La pantalla muestra «El reparto por medio no cuadra con las ventas. Revísalo.» y el modal no se cierra.
4. Con `p_channels` nulo (llamadas viejas), el reparto guardado se conserva; si ya no cabe en la nueva cantidad →
   `channel_split`.

### H5 · Celular (P2)

1. A 360 px el modal y el panel no desbordan; los botones «−» y «+» miden al menos 44 px.
2. El panel se usa sin teclado (solo toques).

## Requisitos

### Base (migración `supabase/migrations/20261208000300_daily_sales_channels.sql`)

- **RF-5701 · Tabla** `public.daily_sales_channels`: `branch_id smallint not null`, `day date not null`,
  `shift text not null`, `line public.product_line not null`, `payment text not null`,
  `channel_id smallint not null references public.channels(id)`,
  `units integer not null check (units between 1 and 9999)`, `primary key (branch_id, day, shift, line, payment,
  channel_id)`, `foreign key (branch_id, day, shift, line, payment) references public.daily_sales on delete cascade`.
  RLS activada **sin políticas** (solo por RPC). Solo se guardan valores mayores que 0.
- **RF-5702 · `daily_sales_save(p_branch smallint, p_day date, p_shift text, p_units jsonb, p_channels jsonb default
  null) returns void`**. Se borra la firma de 4 parámetros y se crea esta (las llamadas con 4 siguen funcionando por el
  `default`). Mismo orden de controles que hoy; después de validar unidades, valida `p_channels` con
  `_daily_sales_check_channels`. Al guardar cantidades:
  - `p_channels` no nulo: reemplaza todo el reparto del turno por el enviado (las casillas que no vienen quedan sin
    reparto).
  - `p_channels` nulo: conserva el reparto; si en alguna casilla supera la cantidad nueva → `channel_split`.
  - `p_units` nulo (quitar el turno): el reparto se va con las filas (cascada).
  - `revoke all … from public, anon`; `grant execute … to authenticated`.
- **RF-5703 · `daily_sales_save_full_day(p_branch smallint, p_day date, p_units jsonb, p_channels jsonb default null)
  returns void`**: igual que hoy y guarda el reparto en la mañana. Misma regla de firma y permisos que RF-5702.
- **RF-5704 · `_daily_sales_check_channels(p_branch smallint, p_day date, p_shift text, p_units jsonb, p_channels jsonb)
  returns void`** (interna, `revoke` a todos): `p_channels` es un objeto `{ "<casilla>": { "<channel_id>": unidades } }`.
  Rechaza con `raise exception 'channel_split'` lo de H4.3. Un medio inactivo se acepta solo si ya estaba guardado en esa
  misma casilla, turno, día y sucursal.
- **RF-5705 · `daily_sales_get(p_branch, p_day)`** (misma firma y permisos) suma:
  - en cada turno cargado: `"channels": { "<casilla>": { "<channel_id>": unidades } }` (solo casillas con reparto; `{}` si
    no hay);
  - en la raíz: `"channel_options": [{ "id": 5, "name": "Facebook", "active": true, "uses": 12 }, …]` con los medios
    activos más los inactivos que aparecen en el reparto de ese día, ordenados por `uses` (D6) de mayor a menor y luego por
    nombre (`uses` = unidades repartidas por la sucursal entre `p_day - 29` y `p_day`).
- **RF-5706**: el resto de las funciones de ventas (`daily_sales_overview`, `monthly_goals_progress`) no cambia.

### App

- **RF-5707 · Lógica pura** `src/features/goals/channelSplit.ts` (Vitest `tests/unit/channelSplit.test.ts`):
  - `type ChannelOption = { id: number; name: string; active: boolean; uses: number }`
  - `type ChannelSplit = Partial<Record<SalesKey, Record<string, number>>>`
  - `splitAssigned(split: ChannelSplit, key: SalesKey): number`
  - `splitUnknown(units: number, split: ChannelSplit, key: SalesKey): number` (nunca negativo)
  - `splitState(units: number, split: ChannelSplit, key: SalesKey): 'none' | 'empty' | 'partial' | 'complete' | 'over'`
    (`none` = cantidad 0)
  - `splitSummary(units: number, split: ChannelSplit, key: SalesKey, options: ChannelOption[]): string | null` →
    «Facebook 3 · Visita 4 · 1 sin identificar», «8 sin identificar · repartir», «Repartiste de más: revisar» o `null` con
    cantidad 0. Medios de mayor a menor y, si empatan, por nombre.
  - `visibleOptions(options: ChannelOption[], cell: Record<string, number> | undefined, showAll: boolean):
    ChannelOption[]` → los 5 primeros activos (o todos los activos con `showAll`), más los que tienen valor en la casilla,
    en el orden de `options`.
  - `changeMessage(prev: number, next: number, assigned: number): string | null` → «Cambiaste de 8 a 6: quita 1.»,
    «Cambiaste de 8 a 10: reparte 3 más.» o `null` (sin reparto previo o sin cambio que lo afecte).
  - `shouldAsk(prev: number, next: number): boolean` → `next > 0 && next !== prev`.
  - `cleanSplit(units: SalesUnits, split: ChannelSplit): ChannelSplit` → sin ceros y sin casillas en 0 (lo que se envía).
  - `channelTotals(units: SalesUnits[], splits: ChannelSplit[], options: ChannelOption[]): { rows: { id: number; name:
    string; units: number }[]; unknown: number }` → suma de turnos, filas de mayor a menor, sin ceros.
- **RF-5708 · API** (`api.ts`): `DailySalesShift.channels: ChannelSplit`, `DailySales.channel_options: ChannelOption[]`;
  `useSaveDailySales` y `useSaveFullDaySales` envían `p_channels` (con `cleanSplit`).
- **RF-5709 · Error** `channel_split` en `src/lib/errors.ts`: «El reparto por medio no cuadra con las ventas. Revísalo.».
- **RF-5710 · Pantalla**: `SalesDialog` con el panel de H1/H2 dentro del mismo `Dialog` (D2); `ShiftCard` y «Total del
  día» con «Por medio» (H3). Textos exactos de las historias.

## Criterios de éxito

- Cada escenario tiene prueba de base (`supabase/tests/daily_sales_channels_test.sql`), de lógica
  (`tests/unit/channelSplit.test.ts`) o comprobación de QA en el navegador.
- Repartir una casilla de 8 ventas entre 2 medios toma menos de 15 segundos y 7 toques.
- Ninguna prueba existente deja de pasar (en especial `daily_sales_test.sql`, `daily_sales_order_test.sql`,
  `daily_sales_overview_test.sql`, `sales_goals_test.sql` y las Vitest de ventas).

## Fuera de alcance (después)

- Reparto por medio en «Todas las sucursales» (055), en Mensuales y en el acumulado del mes.
- Comparar el reparto con las ventas marcadas en clientes (alerta de calidad por medio) y usarlo en Rendimiento por canal.
- Exportar a Excel el reparto.

## Por validar con ventas

- Que la lista de 13 medios les alcance y que «Clientes del sistema» y «Tienda» se entiendan.
- Que el orden «más usados por la sucursal» les sirva, o si prefieren un orden fijo.
- Cuánto queda en «Sin identificar» después de 2 semanas: si es mucho, revisar con ellas por qué.

## Nota para Fer (producción)

- **Archivos del equipo tocados**: `src/features/goals/` (`SalesDialog.tsx`, `DailySalesTab.tsx`, `api.ts`, nuevos
  `ChannelSplitPanel.tsx` y `channelSplit.ts`), `src/lib/errors.ts`.
- **Migración**: `20261208000300_daily_sales_channels.sql` (va después de `20261208000200_call_list` de la 056; no depende
  de ella). En RB-union: `precheck-057-produccion.sql` (todo OK) → `migraciones-057-produccion.sql` (con registro en
  `schema_migrations`) → `poscheck-057-produccion.sql` (todo OK). Después, el push a `main` (Vercel).
- **Orden importa**: la app nueva llama a `daily_sales_save` con `p_channels`; si se publica la app antes que la
  migración, guardar ventas falla. Primero la migración. La app vieja sigue funcionando con la base nueva (`default null`).
- **Variables de entorno**: ninguna.
- **Volver atrás**: `drop table public.daily_sales_channels;`, borrar las funciones de 5 y 4 parámetros y recrear las de
  la 041 desde `specs/057-venta-medio-captacion/codex/vigentes.sql`; luego revertir el commit de la app.
- **Riesgos**: ninguno de permisos nuevo (mismas reglas que la 041; la tabla solo por RPC).
