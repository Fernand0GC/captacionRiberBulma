# Encargo para Codex · Spec 089, paso 1: último día del sistema actual

## Dónde trabajas
- Solo este worktree: `/Users/daniel/Documents/RB-union/worktrees/captacion-union-mcp`, rama `feat/089-dia-del-corte`.
- Lee `specs/089-fuente-v3/spec.md`: D0, D5, D6, H1 y RF-8901 a RF-8905 y RF-8908. **No hagas nada de v3** (D0).
- Contratos, no los cambies (si uno parece mal, dilo): `supabase/tests/night_cutover_089_test.sql`, `tests/unit/night089.test.ts` y las pruebas anteriores.
- Todo lo anterior a `20270107000100` está en producción: **no edites esas migraciones**.

## 1 · Base: `supabase/migrations/20270107000100_night_cutover.sql` (ya creada, vacía)
- `night_source`: una sola fila garantizada por la tabla, `source` (solo `'firestore'`), `cutover_day date not null` (inicial `2027-01-14`), `updated_by` y `updated_at`
  nulos hasta el primer cambio, y `acting_by` como en las demás tablas. RLS, sin privilegios directos.
- `night_cutover_set(p_cutover_day date) returns jsonb` → `{cutover_day, updated_at}`. Solo `general_manager` y `admin` activos: `forbidden`. Nula, infinita, anterior a
  2026-12-01 o a más de un año de hoy: `invalid_input` con `detail = 'cutover_day'`.
- `riber_sync_plan()`: `last_day` sale del ajuste.
- `riber_sync_save` y `kardex_sync_save`: `raise exception 'after_cutover'` si `day` es posterior al ajuste, antes de escribir nada. El propio día se acepta.
  Lee el ajuste con `for share`, para no cruzarse con un cambio simultáneo.
- `night_report`: `last_day` del ajuste. Una lectura de un día posterior no existe para nadie: `read_at`, `failed_at`, `stock` y `warranty` null, y sus ventas no se
  devuelven. `transit`, `held`, `goals` y `manual` siguen igual: son datos de Captación.
- `night_comparison`: sin ventas posteriores al corte. `night_kardex`: la fila de Riber Bulma posterior al corte cuenta como no leída (`not_read`); lo llenado en Captación
  sigue igual. `kardex_get`: `sales`, `sales_read_at` y `riber` null si el día es posterior; el resto igual.
- Parte siempre de la **última** definición de cada función (`kardex_get` y `night_kardex` están en `20270105000100`) y cambia lo mínimo. Conserva permisos y comentarios.
- `specs/089-fuente-v3/reversion-089-paso-1.sql`: vuelve cada función a su definición anterior exacta y quita lo nuevo.

## 2 · Pantalla
- `src/features/night/logic.ts`: `cutoverNotice(today, lastDay): string | null`. `NightPage` lo usa en lugar del texto fijo «Falta conectar el sistema nuevo.».
- En el Reporte de la noche, solo para Gerencia general y Sistemas: una línea discreta «Último día del sistema actual: 14/01/2027» con el botón «Cambiar», que abre un
  `Dialog` con un campo de fecha «Último día con datos del sistema actual», la ayuda «Desde el día siguiente el reporte avisa y no muestra ventas ni existencias.»,
  «Cancelar» y «Guardar». Al guardar: refresca el reporte y avisa con el `Toast` de la app, «Último día guardado». Errores con el mecanismo habitual (`toAppError`).
- Reutiliza `src/ui`, los accesos de `src/features/auth/access.ts` y los patrones de la carpeta. Botones de 44 px, sin desborde a 360 px, foco y etiquetas correctos.

## Límites
- Sin dependencias, sin tocar `riber-sync` ni las pruebas. Código corto. Sin commits, push ni producción. No tienes Docker: Claude corre la base.
- Antes de terminar: `npx tsc -b --noEmit`, `npx eslint .`, `npx vitest run`.

## Al terminar
Resume qué hiciste, dudas y riesgos, en menos de 25 líneas.
