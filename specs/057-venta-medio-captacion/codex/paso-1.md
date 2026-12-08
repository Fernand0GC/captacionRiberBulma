# Encargo para Codex · Spec 057: ventas del día por medio de captación

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-057`, rama `feat/057-venta-medio-captacion`.
- Lee `CLAUDE.md`, `.specify/memory/constitution.md` y `specs/057-venta-medio-captacion/spec.md` **completa** (historias con
  textos exactos, RF-5701 a RF-5710, decisiones D1–D9).
- Prototipo de comportamiento (solo referencia de la interacción, no de estilo ni de código):
  `specs/057-venta-medio-captacion/decisiones.html`. Lo que vale es la spec.
- Cuerpos vigentes de las funciones que reemplazas, con sus permisos: `specs/057-venta-medio-captacion/codex/vigentes.sql`.
  Parte de ahí: no reescribas la lógica de la 041 (orden de controles, `shift_order`, `day_closed`, `full_day`).
- Modelos a seguir: `supabase/migrations/20261201000200_daily_sales.sql` y `20261201000300_sales_goals_management.sql`
  (estilo, `security definer`, `search_path = ''`, `revoke`/`grant`); `src/features/goals/` (pantalla, API y lógica);
  `src/features/organization/` para el estilo de lógica pura con pruebas.
- Se reutiliza **sin modificarlo**: `src/ui/Dialog.tsx`, `src/ui/Button.tsx`, `src/ui/Card.tsx`, `src/lib/numeric.ts`,
  `sales.ts` (solo agregas imports desde ahí; no cambies sus funciones).

## Pruebas que ya existen y hoy fallan

- `supabase/tests/daily_sales_channels_test.sql` (pgTAP, 40): contrato de la base.
- `tests/unit/channelSplit.test.ts` (Vitest): lógica pura de `src/features/goals/channelSplit.ts`.

Deben seguir pasando: `daily_sales_test.sql`, `daily_sales_order_test.sql`, `daily_sales_overview_test.sql`,
`sales_goals_test.sql`, `sales_lead_test.sql` y todas las Vitest (`tests/unit/dailySales*.test.ts`, `salesGoal`,
`salesOverview`…).

## Qué construir

1. **Migración `supabase/migrations/20261208000300_daily_sales_channels.sql`** (ya existe con un comentario; complétala):
   - Tabla `daily_sales_channels` de RF-5701, RLS sin políticas, `revoke all on table … from anon, authenticated`.
   - `_daily_sales_check_channels` (RF-5704), interna: `revoke execute … from public, anon, authenticated`.
   - `drop function public.daily_sales_save(smallint, date, text, jsonb)` y
     `drop function public.daily_sales_save_full_day(smallint, date, jsonb)`, y se crean con `p_channels jsonb default null`
     (RF-5702, RF-5703). Mantén exactamente los controles actuales y agrega la validación de reparto **después** de
     `_daily_sales_check_units` y **antes** de escribir. La regla «p_channels nulo y ya no cabe» se evalúa contra las
     cantidades nuevas. Error siempre `raise exception 'channel_split'` (sin detail obligatorio).
   - Si un `p_channels` trae `{"1":0}`, el 0 se ignora (no se guarda y no es error). Valores con decimales, negativos o
     > 9999 → `channel_split`.
   - `daily_sales_get` (RF-5705): `channels` por turno cargado (`{}` si no hay reparto) y `channel_options` en la raíz.
     Mantén todo lo demás que devuelve hoy.
   - `revoke`/`grant` de las funciones públicas igual que hoy (solo `authenticated`).
   - Relee la migración entera al final: paréntesis, comas y `$$` cerrados. QA la aplica; tú no puedes.
2. **Lógica pura** `src/features/goals/channelSplit.ts` con exactamente las firmas de RF-5707 (las pruebas las importan).
3. **API** (`src/features/goals/api.ts`, RF-5708): tipos `channels` y `channel_options`; las dos mutaciones envían
   `p_channels` (pasado por `cleanSplit`).
4. **Error** `channel_split` en `src/lib/errors.ts` (RF-5709), con el texto exacto de la spec.
5. **Pantalla** (`SalesDialog.tsx`, `DailySalesTab.tsx`; puedes crear `ChannelSplitPanel.tsx` en la misma carpeta).
   Criterios que QA prueba en el navegador:
   1. H1.1–H1.9 con los textos exactos: «CELULARES CRÉDITO: 8 ventas» (usa la etiqueta de la fila tal como sale de
      `shiftReport`), «¿De dónde salieron?», «← Volver», «Ver los 13 medios» (el número es el total de activos), «Sin
      identificar: N», «Listo», «No sé». Botones «−»/«+» con `aria-label` «Quitar uno de Facebook» / «Sumar uno a Facebook»,
      de al menos 44 px.
   2. El panel **reemplaza** la lista dentro del mismo `Dialog` (no un segundo `<dialog>`). El título del Dialog no cambia.
   3. Se abre en `blur` de la casilla o con Enter, solo si `shouldAsk(valor anterior, valor nuevo)`; nunca en `onChange`.
      El «valor anterior» es el que tenía la casilla al enfocarla.
   4. Escape con el panel abierto vuelve a la lista y **no** cierra el modal (el `<dialog>` nativo cierra con Escape:
      evítalo solo mientras el panel está abierto, por ejemplo con `preventDefault` en el `keydown` o el `cancel` del
      dialog, sin cambiar `Dialog.tsx`).
   5. Al cerrar el panel con «Listo», «No sé» o «← Volver», el foco va a la casilla siguiente (o a la misma si era la última).
   6. Bajo cada casilla con cantidad, el resumen de `splitSummary` como botón que abre su panel: verde si está completo,
      dorado si falta, rojo si es «Repartiste de más: revisar».
   7. Bajo el total: «Con medio: X · Sin identificar: Y». Si alguna casilla está «over», «Guardar» se desactiva y se ve
      «Revisa el reparto de CELULARES CRÉDITO.» (la primera casilla en ese estado).
   8. Cambiar una casilla a 0 borra su reparto sin preguntar (H2.3).
   9. Al abrir «Corregir» se carga el reparto guardado (`saved.channels`) y no se abre ningún panel solo.
   10. `ShiftCard`: después de las 6 filas, «POR MEDIO:», una fila por medio «FACEBOOK: 3» (nombre en mayúsculas, como las
       otras filas) y «SIN IDENTIFICAR: N» si hay; sin reparto en el turno no se muestra el bloque. En un turno de día
       completo, la tarde no lo muestra.
   11. Tarjeta «Total del día»: bloque «Por medio» con `channelTotals` de mañana + tarde y «Sin identificar».
   12. Si la base rechaza, el mensaje se ve en el modal y no se cierra (como hoy).
   13. Celular de 360 px: ni el modal ni el panel desbordan.

## Límites

- No modifiques pruebas existentes ni migraciones anteriores.
- No toques `Dialog.tsx`, `daily_sales_overview`, `monthly_goals_progress`, ni nada fuera de `src/features/goals`,
  `src/lib/errors.ts` y la migración nueva.
- Sin dependencias nuevas. Sin `config.toml` ni `.env*`. Sin commit ni push.
- TypeScript estricto, sin `any`. Mismo formato que los archivos vecinos; nada de líneas de JSX kilométricas.

## Cómo comprobar

No tienes Docker: QA corre la base y el navegador.

```sh
pnpm vitest run
pnpm typecheck
pnpm lint
```

## Qué entregar

Un resumen corto con los archivos cambiados, la salida de los tres comandos, dónde se resuelve cada criterio y las
decisiones propias.
