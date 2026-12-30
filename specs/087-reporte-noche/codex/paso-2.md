# Encargo para Codex · Spec 087, pasos 2 a 4, parte A: base, lectura y cálculos

## Dónde trabajas
- Solo este worktree: `/Users/daniel/Documents/RB-union/worktrees/captacion-087`. El paso 1 ya está en producción: **no edites** `20270103*`.
- Lee `specs/087-reporte-noche/spec.md` (manda): D2, D3, D4, D7 a D13, H2, H3, H4, RF-8705 a RF-8713.
- Contratos exactos, no los cambies (si uno parece mal, dilo): `supabase/tests/night_087_test.sql`, `tests/unit/riber087.test.ts`,
  `tests/unit/night087.test.ts`.
- Modelo ya probado en otro repo, solo lectura, para adaptar y no copiar a ciegas. Desde `/Users/daniel/Documents/visionRB`:
  `git show origin/main:src/modulos/reporte-noche/{reglas,datos,casos}.ts`, `src/modulos/kardex/{reglas,datos}.ts`, `src/riberbulma/{puerta,calculos}.ts`.
  Si tu entorno no te deja leerlo, sigue los contratos.

## 1 · Base: `supabase/migrations/20270104000100_night_report.sql`
- Tablas con RLS, sin privilegios directos, con checks y FK a `riber_branches(branch_id)`: `riber_sales_daily`, `riber_stock_daily`,
  `riber_warranty_daily`, `riber_top_monthly (branch_id, month, class, name, units)`, `riber_reads (day, branch_id, read_at null, failed_at null)`,
  `riber_months (branch_id, month, read_at)`, `held_units (day, branch_id, phones, appliances, updated_by, updated_at, acting_by)`,
  `kardex_daily (day, branch_id, read_at, status, closed_by, closed_at, reopens, mismatches, classes, items)`.
  Clases `phone`, `phone_used`, `major`, `minor`, `appliance_used`. Pago `credit`/`cash`. Meses como `date` del día 1.
- Solo `service_role`: `riber_sync_plan()` → `{today, last_day, branches:[riber_key en orden], closed:['clave:AAAA-MM']}` (`closed`: meses ya terminados y leídos
  después de terminar); `riber_sync_save(p jsonb)`; `kardex_sync_save(p jsonb)`.
  - `riber_sync_save` valida todo antes de escribir y es una transacción. `ok:true` reemplaza las ventas y el «más vendidos» de los `months` indicados y las
    existencias y garantía de `day`. Las cinco clases de `stock` y las dos de `warranty` son obligatorias. Una lectura con `read_at` más viejo que la guardada no
    escribe nada. `ok:false` solo anota `failed_at`; una correcta posterior lo limpia. Bloquea por sucursal.
  - `kardex_sync_save`: estados `closed`, `draft`, `reopen_requested`, `missing`, `unreadable`. `unreadable` nunca reemplaza una lectura buena.
- `night_report(p_day date, p_branch smallint default null)`, `night_comparison(…)`, `night_kardex(…)`: solo `general_manager`, `admin` y `sales_lead` activos (D3);
  después `scoped_branches(p_branch)`. Día futuro o nulo: `invalid_input`/`day`. Una función interna compartida resuelve permiso y alcance.
  - `night_report` → `{day, today, last_day, transit_ready, branches:[{id, name, read_at, failed_at, stock, warranty, transit, held, held_last, goals, manual}],
    sales:[[branch_id, day, class, credit, cash]]}`. Sucursales en el orden de `riber_branches`. `sales`: del primer día del mes anterior hasta `p_day`, compacto,
    sin filas en cero. `read_at`, `stock` y `warranty` son los de `p_day`, o null. `transit` con la misma regla de la 087 paso 1 (cuenta desde `loaded_on`, no
    anulado, llegada posterior a `p_day`). `held` solo el de `p_day`; `held_last` es la última fecha ≤ `p_day`. `goals` de `monthly_goals`, null si no hay.
    `manual` suma los dos turnos de `daily_sales`: `{phones, appliances, small}`, null si no cargó.
  - `night_comparison` → `{day, months:['2026-07','2026-11', mes de p_day] sin repetir, branches:[{id, name, ready:[meses leídos]}], sales (de esos meses), top}`.
    El mes en curso está listo si hay una lectura correcta de ese mes.
  - `night_kardex` → `{day, rows:[{branch_id, name, status, closed_by, closed_at, reopens, mismatches, classes, read_at, items}]}`: una fila por sucursal del
    alcance; sin lectura, `status: 'not_read'`. `items` va null salvo que se pida `p_branch`.
- `held_units_get(p_branch, p_day)` → `{phones, appliances, updated_by_name, updated_at, can_edit}` (nulos si no hay) y
  `held_units_save(p_branch, p_day, p_phones, p_appliances)`, enteros de 0 a 9999. Usan `_daily_sales_access` y `_daily_sales_can_edit`, con los mismos errores que
  `daily_sales_save`. Compras no entra. Guarda también `acting_actor()`.
- `security definer`, `search_path=''`, revoke y grant explícitos, comentarios en español, índices por fecha. Reversión en
  `specs/087-reporte-noche/reversion-087-paso-2.sql`.

## 2 · Lectura compartida: `supabase/functions/_shared/riber.ts`
Sin dependencias, sirve en Deno y en Vitest. Exporta lo que usa `riber087.test.ts`.
- Pide solo `createdAt, sellType, cancel, deleted, isProductReturned, originalProduct.{category,typeCat,brand,model}` en ventas y `category, typeCat` más `quantity` /
  `isLoaned` en existencias. Paginación por `createdAt` repitiendo el instante del corte y sin duplicar por `_ruta`; cuenta antes y después, y si no cuadra, falla.
  Existencias, sin orden (pueden no tener `createdAt`), límite 200, exige página completa.
- Los campos `originalProduct.*` pueden volver anidados o con el nombre con punto: acepta las dos formas.
- Hasta 2 intentos por consulta y 6 a la vez en toda la vuelta. Ningún error, registro ni dato guardado lleva texto recibido del sistema.
- «Más vendidos»: solo productos con marca o modelo; en mayúsculas y sin espacios repetidos.
- `syncAll` guarda una sola vez por sucursal, con todos sus meses. El mes anterior, julio y noviembre se leen solo si no están en `closed`.

## 3 · Función `supabase/functions/riber-sync/`
`index.ts` y `deno.json`, siguiendo `daily-alerts` (secreto comparado en tiempo constante, cabecera `x-cron-secret`, solo POST). Variables: `CRON_SECRET`, `RIBER_GATE_URL`,
`RIBER_GATE_KEY`, `KARDEX_URL`, `KARDEX_KEY`. Si falta alguna, 503 `not_configured`, sin decir cuál. La Puerta habla MCP por HTTP (JSON-RPC `tools/call`, `Authorization: Bearer`,
`Accept: application/json, text/event-stream`): escribe un cliente mínimo que acepte respuesta JSON o SSE, con límite de 25 s por consulta. Mira
`/Users/daniel/Documents/RB-union/rb-mcp/src/app/api/mcp/route.ts` (solo lectura). Solo puede llamar `bd_riber__consultar` y `bd_riber__contar`. Si agrega `config.toml`, solo la entrada
`[functions.riber-sync] verify_jwt = false`. Si no hay kárdex configurado también es 503. Responde `{ok, failed, kardex}` con claves de sucursal, nada más.

## 4 · Cálculos: `src/features/night/logic.ts`
Puro, según `night087.test.ts`. Un solo lugar de cálculo para pantalla y Excel. `canSeeNight` en `access.ts`.

## Límites
TypeScript estricto sin `any`, `async/await`, sin dependencias nuevas, código simple. No hagas pantallas todavía. Sin commit, push, `.env*` ni red. No tienes Docker: QA corre la base; relee el
SQL entero. Corre `npx vitest run`, `npx tsc -b` y `npx eslint src tests`.

## Qué entregar
Resumen corto: archivos, resultado de las pruebas, decisiones propias y dudas.
