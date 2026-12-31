# Encargo para Codex · Spec 087, paso 5A: resumen compacto

## Dónde trabajas
- Solo este worktree: `/Users/daniel/Documents/RB-union/worktrees/captacion-union-mcp`, rama `feat/087-paso-5`.
- Lee `specs/087-reporte-noche/spec.md`: «Paso 5 en partes», D3, D7, RF-8709 y RF-8711.
- El contrato es `supabase/tests/night_summary_087_test.sql`. No lo cambies: si algo parece mal, dilo.
- Todo lo anterior a `20270106000100` ya está en producción: **no edites esas migraciones**. Míralas como modelo, sobre todo `20270104000100_night_report.sql`.

## Qué construyes
1. `supabase/migrations/20270106000100_night_summary.sql` (ya creada, vacía): `public.night_summary(p_day date, p_branch smallint default null) returns jsonb`.
   - Permiso y alcance con `public._night_scope`. `security definer`, `stable`, `search_path = ''`, revoke y grant explícitos, comentario en español.
   - Devuelve `{day, today, last_day, branches: [...]}`, en el orden de `riber_branches`. Por sucursal: `id, name, read_at, failed_at, stock, warranty, transit,
     held, held_last, goals` (idénticos a `night_report`) y además:
     - `day` y `month`: `{clase: [crédito, contado]}` con las cinco clases siempre, en cero si no hubo ventas; `month` va del día 1 a `p_day`.
     - `previous` (mes anterior completo), `last14` (`p_day - 13` a `p_day`), `july` y `november` de 2026 del 1 al mismo día del mes, sin pasar del fin de mes:
       `{phones, appliances, small}`. `phones` = `phone + phone_used`; `appliances` = `major + appliance_used`; `small` = `minor`.
     - `credit_weeks`: cuatro objetos `{phones, appliances}`, solo crédito, del 1 al 6, 7 al 13, 14 al 20 y 21 al fin, hasta `p_day`.
   - Una sucursal sin `read_at` ese día lleva **null**, nunca cero, en todos los datos leídos de Riber Bulma: `day, month, previous, last14, july, november,
     credit_weeks, stock, warranty`.
   - Obtén `last_day` y los campos compartidos llamando una sola vez a `public.night_report(p_day, p_branch)`, para no repetir sus reglas ni la fecha.
     Lee las ventas con una sola pasada agrupada sobre `riber_sales_daily`.
   - Agrega `night_summary` a `mcp_catalog` (`read`, área `noche`) si la tabla existe, como en `20270104000200_night_mcp.sql`.
2. `specs/087-reporte-noche/reversion-087-paso-5a.sql`: quita la función y su fila del catálogo.

## Límites
- Sin tablas nuevas, sin cambios en `src/` ni en pruebas. Código corto. Sin commits, push ni producción.
- No tienes Docker: Claude corre la base. Revisa la sintaxis con cuidado.

## Al terminar
Resume qué hiciste, dudas y riesgos, en menos de 20 líneas.
