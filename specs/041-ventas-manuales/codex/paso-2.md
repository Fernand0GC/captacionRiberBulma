# Encargo para Codex · Spec 041 paso 2: carga en un modal y turno por orden

Reparto: el PM y QA (Claude) definió los criterios y escribió las pruebas; **tú programas**.

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/captacionRiberBulma`, rama `feat/041-ventas-manuales` (el paso 1 ya está
  hecho y en commit).
- Lee `specs/041-ventas-manuales/spec.md` **completa**, en especial la sección «Paso 2» (H5–H8, RF-11 a RF-16,
  D8–D10). El paso 2 **reemplaza RF-08**: los campos siempre abiertos desaparecen.
- Reutiliza: `src/ui/Dialog.tsx` (mira cómo lo usa `src/features/organization/ResultDialog.tsx`: título, error dentro
  del diálogo, botones), `src/ui/Button.tsx`, `@/lib/numeric`, `sales.ts`, `api.ts`, `styles.ts`.

## Pruebas que ya existen y hoy fallan (NO las modifiques)

- `supabase/tests/daily_sales_order_test.sql` (RF-11 a RF-14, H5, H7, H8). La corre QA.
- `tests/unit/dailySalesFlow.test.ts` (RF-15, H8.1).

Deben seguir pasando: `supabase/tests/daily_sales_test.sql`, `tests/unit/dailySales.test.ts` y todo `npx vitest run`.

## Qué construir

### A. Base: edita `supabase/migrations/20261201000200_daily_sales.sql`

Aún no está en producción: se edita en el mismo archivo, que debe seguir pudiéndose aplicar **dos veces** sobre una
base que ya tiene la versión del paso 1 (QA la reaplica en local).

1. Después del `create table if not exists`: `alter table public.daily_sales add column if not exists full_day boolean
   not null default false;` con comentario de columna en español.
2. `daily_sales_save` (RF-12): después de los controles de unidades,
   - si `p_shift = 'afternoon'` y no hay filas de la mañana de ese día y sucursal → `raise exception 'shift_order'`
     (vale para guardar y para quitar);
   - si `p_shift = 'morning'` y `p_units is null` y hay filas de la tarde → `shift_order`;
   - al guardar o quitar la tarde: `update … set full_day = false` en las filas del día (las de la mañana que queden);
     las filas de la tarde guardadas quedan `full_day = false`;
   - al guardar la mañana, el upsert **no** toca `full_day`.
3. Nueva `public.daily_sales_save_full_day(p_branch smallint, p_day date, p_units jsonb) returns void` (RF-13):
   - mismos controles y en el mismo orden que `daily_sales_save` (acceso → día → `day_closed` → unidades), con
     `p_units is null` → `invalid_input` detalle `units`. **Extrae la validación de unidades a una función interna
     `public._daily_sales_check_units(p_units jsonb) returns void`** (con revokes como las otras internas) y úsala en
     las dos funciones, para no duplicarla;
   - después, `shift_order` si el día ya tiene filas (de cualquier turno);
   - inserta la mañana con `p_units` y la tarde en 0, las 12 filas con `full_day = true`, `created_by`/`updated_by` =
     `auth.uid()`;
   - `revoke … from public, anon; grant … to authenticated;`.
4. `daily_sales_get` (RF-14): en cada turno cargado suma `'full_day'` (`bool_or(full_day)` de sus filas).
5. Encabezado «Deshacer»: suma el `drop function` de las dos funciones nuevas.

### B. App

1. `sales.ts`: `Shift`, `nextShift`, `removableShift`, `shiftReport` con las firmas exactas de RF-15.
2. `api.ts`: `DailySales` suma `full_day: boolean` en el turno; mutación para `daily_sales_save_full_day` con las mismas
   invalidaciones que la de guardar.
3. `src/lib/errors.ts`: `shift_order` → «Primero va el reporte de la mañana y después el de la tarde.» (RF-16), igual
   que hiciste con `day_closed`.
4. `DailySalesTab.tsx` (rehacer la vista; mantener «Total del día» y «Acumulado del mes» como están ahora):
   - Fila de arriba: campo «Día» y, si `can_edit` y `nextShift(...)` no es null, botón primario **«Registrar
     ventas»** que abre el modal de ese turno, nuevo.
   - Tarjetas «Mañana» y «Tarde» **solo lectura**: si el turno es null → «Sin cargar»; si no, `shiftReport`: título
     grande «VENTAS DE LA MAÑANA: 24» y las 6 líneas «CELULARES CRÉDITO: 10» (texto, no inputs; números alineados a la
     derecha está bien), `auditText` en gris y, si `can_edit`, botón secundario **«Corregir»**. Si la tarde tiene
     `full_day`, en lugar de las líneas: «Incluida en la mañana (día completo)».
   - Aviso de día cerrado como ahora cuando no hay `can_edit`.
   - Componente nuevo `src/features/goals/SalesDialog.tsx` con `Dialog`:
     - título «Ventas de la MAÑANA · dd/mm/aaaa · SUCURSAL» (o TARDE); el nombre de la sucursal llega por props desde
       `GoalsPage` (ya lo calcula como `branchName`);
     - 6 filas etiqueta + input en el orden de `SALES_KEYS` con las etiquetas de `shiftReport`
       (`aria-label` = la etiqueta, p. ej. «CELULARES CRÉDITO»); vacío = 0; al corregir, entra con lo guardado;
     - total en vivo «VENTAS DE LA MAÑANA: N»;
     - solo en la mañana **nueva**: casilla «Es el día completo (no habrá reporte de la tarde)»; marcada, «Guardar»
       llama a `daily_sales_save_full_day`;
     - «Guardar» guarda y **cierra** el modal (toast «✓ Ventas de la mañana guardadas» / «… de la tarde …»); si falla,
       el mensaje se ve dentro del modal y no se cierra; «Cancelar» cierra sin guardar;
     - al corregir, si el turno es `removableShift(...)`: botón «Quitar este reporte» con `confirm` nativo, que llama
       a guardar con `p_units = null` y cierra.
   - A 360 px nada desborda (el modal tampoco).
5. Quita lo que deje de usarse (inputs de la vista, estilos sin uso).

Criterios que QA prueba en el navegador (`enc.verdolago`, `sup.verdolago`, `jefe.ventas`, clave `Captacion.2026`):
1. Día vacío: «Registrar ventas» abre «Ventas de la MAÑANA»; cargar el ejemplo (8, 0, 10, 0, 1, 1) muestra
   «VENTAS DE LA MAÑANA: 20» en vivo; «Guardar» cierra; la tarjeta Mañana muestra las 6 líneas; la Tarde, «Sin cargar».
2. «Registrar ventas» ahora abre «Ventas de la TARDE»; guardar 5 → Total del día 25 y el botón desaparece.
3. «Corregir» en la mañana abre con lo guardado; cambiar y guardar actualiza tarjeta y totales.
4. «Quitar este reporte» solo aparece al corregir la tarde (el último).
5. Día completo: marcar la casilla en la mañana nueva → la tarde dice «Incluida en la mañana (día completo)» y no hay
   botón «Registrar ventas».
6. Ayer como encargada: sin «Registrar ventas» ni «Corregir»; como jefe de ventas, sí.
7. Mensuales «Vendidas» = Acumulado del mes. A 360 px sin desborde.

## Límites

- No modifiques pruebas existentes ni otras migraciones (solo `20261201000200_daily_sales.sql`).
- Sin dependencias nuevas; sin `config.toml`, `vite.config.ts` ni `.env*`.
- Sin comandos de base de datos, docker, git ni red. Sin commit.
- TypeScript estricto sin `any`; async/await; arrow en callbacks; comentarios en español; código y BD en inglés; UI en
  español. Mismo formato que los archivos vecinos.

## Cómo comprobar

```sh
npx vitest run
npx tsc -b
npx eslint .
```

## Qué entregar

Resumen corto: archivos cambiados, salida de los comandos, dónde se resuelve cada criterio y decisiones propias.
