# Encargo para Codex · Spec 059: medio de captación obligatorio en «Ventas del día»

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-059`, rama `feat/059-medio-obligatorio`.
- Lee `CLAUDE.md`, `.specify/memory/constitution.md` y `specs/059-medio-obligatorio/spec.md` **completa** (textos exactos,
  RF-5901 a RF-5906, H1–H3, D1–D6). Contexto previo: `specs/057-venta-medio-captacion/spec.md` (la 059 reemplaza su D4).
- Cuerpos vigentes (producción = local): `specs/059-medio-obligatorio/codex/vigentes.sql`.

## Pruebas que ya existen y hoy fallan

- `supabase/tests/daily_sales_required_test.sql` (pgTAP, 28): contrato de la base.
- `tests/unit/channelSplit.test.ts` (Vitest): lógica pura de `src/features/goals/channelSplit.ts` (bloque «spec 059» y
  textos nuevos de `splitSummary`).

Deben seguir pasando (ya adaptadas a la regla nueva, no las toques): `daily_sales_test.sql`, `daily_sales_order_test.sql`,
`daily_sales_overview_test.sql`, `sales_goals_test.sql`, `daily_sales_channels_test.sql` y todas las Vitest.

## Qué construir

1. **Migración `supabase/migrations/20261210000100_daily_sales_channel_required.sql`**:
   - Solo `create or replace function public._daily_sales_check_channels(...)` con la **misma firma**. Las dos funciones de
     guardado ya la llaman en el punto correcto (después de los controles de la 041, antes de escribir; `daily_sales_save`
     no la llama al quitar). No toques `daily_sales_save` ni `daily_sales_save_full_day`.
   - Conserva todo lo que hace hoy (incluido `channel_split` en los dos caminos). Al final de cada camino agrega la
     comprobación de RF-5901: toda casilla con cantidad > 0 en `p_units` debe tener reparto que sume exactamente su
     cantidad; si no, `raise exception 'channel_required'`.
     - Camino `p_channels` nulo: reparto = lo guardado en `daily_sales_channels` para ese turno.
     - Camino `p_channels` no nulo: reparto = lo que trae `p_channels` (los 0 no cuentan).
   - `channel_split` siempre antes que `channel_required` (RF-5904).
   - Después del `create or replace`, repite el `revoke execute … from public, anon, authenticated` (como en la 057).
   - Comentario arriba con cómo deshacer (volver al cuerpo de `vigentes.sql`).
   - Relee la migración al final: `$$` cerrados, sin errores de sintaxis. QA la aplica; tú no puedes.
2. **Lógica pura** en `src/features/goals/channelSplit.ts`: `MissingCell`, `missingCells`, `cellsWithUnits`,
   `fillRemaining`, `channelCoverage`, `remainingText` con las firmas exactas de RF-5905, y los textos nuevos de
   `splitSummary` en `empty`/`partial`. `fillRemaining` devuelve **el mismo objeto** si no falta nada.
3. **Error** `channel_required` en `src/lib/errors.ts` con el texto exacto de RF-5906.
4. **Pantalla** (`ChannelSplitPanel.tsx`, `SalesDialog.tsx`; si la pantalla de faltantes queda larga, créala en
   `src/features/goals/MissingChannelsScreen.tsx`). Criterios que QA prueba en el navegador:
   1. Panel: sin «No sé»; contador `remainingText` con `aria-live="polite"` en lugar de «Sin identificar: N»; botón
      principal «Faltan N» / «Falta 1» desactivado, «Listo ✓» activo solo con todo completo (desactivado si hay de más).
   2. El nombre de cada medio es un `<button>` con `aria-label` «Poner las que faltan en {nombre}», alto ≥ 44 px, que usa
      `fillRemaining`; desactivado si no falta nada. Los «−»/«+» siguen igual.
   3. «← Volver» y Escape cierran el panel y vuelven a donde se abrió (casillas o pantalla de faltantes). Escape nunca
      cierra el modal mientras hay panel o pantalla de faltantes abierta (extiende el manejo de `cancel` que ya existe).
   4. Casillas: resumen `splitSummary` como hoy (verde completo, ámbar falta, rojo de más); bajo el total
      `channelCoverage`. Se quitan «Con medio: X · Sin identificar: Y», el aviso «Revisa el reparto de …» y el
      desactivado de «Guardar» por repartido de más.
   5. «Guardar»: sin `missingCells` → guarda como hoy. Con faltantes → no llama a la base y muestra la pantalla de faltantes.
   6. Pantalla de faltantes dentro del mismo `Dialog` (no un segundo `<dialog>`), con los textos exactos de H3.1–H3.7:
      «← Volver a las ventas», «Antes de guardar, falta elegir de dónde salieron:», filas «{ETIQUETA} · N ventas» con
      «Elegir» / «Te pasaste por N» + «Revisar» / «✓», pie «Te faltan N de M casillas» o «✓ Todo listo» + «Guardar».
   7. «Quitar este reporte» igual que hoy.
   8. El error de la base se ve en el modal sin cerrarlo, en cualquiera de las pantallas.
   9. Celular de 360 px: nada desborda. Modo noche: usa los colores/tokens que ya usa el panel (nada de colores sueltos
      nuevos tipo `text-red-700`).
   10. `DailySalesTab.tsx` (tarjetas) no cambia.

## Límites

- No modifiques pruebas ni migraciones anteriores.
- No toques `Dialog.tsx`, `daily_sales_save`, `daily_sales_save_full_day`, `daily_sales_get`, `DailySalesTab.tsx` ni nada
  fuera de `src/features/goals`, `src/lib/errors.ts` y la migración nueva.
- Sin dependencias nuevas. Sin `config.toml` ni `.env*`. Sin commit ni push.
- TypeScript estricto, sin `any`. Mismo formato que los archivos vecinos.
- Al terminar corre `pnpm typecheck`, `pnpm lint` y `pnpm test`, y dime el resultado y la lista de archivos que tocaste.
