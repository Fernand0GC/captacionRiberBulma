# Encargo para Codex · Spec 047: resumen de estrategias realizadas y no realizadas

Reparto: el PM y QA (Claude) definió los criterios y escribió las pruebas; **tú programas**.

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-046`, rama `feat/046-calendario-calle` (la 047 va
  sobre la 046). No toques `captacionRiberBulma`.
- Lee `specs/047-resumen-estrategias/spec.md` **completa** (D1–D5, H1–H2, RF-01 a RF-03) y, de la 046, D2 y RF-02.
- Modelos: `src/features/organization/logic.ts` (`totals`, `resultState`), el bloque «Totales» de
  `OrganizationPage.tsx` (`data-testid="org-totals"`), `supabase/migrations/20261202000200_org_calendar.sql`.

## Pruebas que ya existen y hoy fallan (NO las modifiques)

- `tests/unit/strategySummary.test.ts` (RF-01).
- `tests/unit/calendar.test.ts`, caso «el número manda» de `isDone` (D5).
- `supabase/tests/org_calendar_test.sql` (34 asserts; la fila `c_past_nd_num` es «No hecho» con 4 captados y ahora
  debe aparecer como hecha). La corre QA.

Deben seguir pasando: todo `npx vitest run`, `npx tsc -b`, `npx eslint .`.

## Qué construir

### A. Migración `supabase/migrations/20261202000300_calendar_done_rule.sql` (ya creada con un comentario)

`create or replace function public._calendar_rows(...)` con la misma firma, campos y orden que la 046, cambiando la
regla «hecha» (en `is_done` y en el filtro de días pasados) a
`(a.result is not null or a.share_result is not null or a.done is true)`. Repite el `revoke`/`grant` de la 046.
Encabezado «Deshacer»: volver a aplicar la función de `20261202000200_org_calendar.sql`.

### B. Calendario

`isDone` en `src/features/calendar/logic.ts` con la misma regla.

### C. Lógica pura en `src/features/organization/logic.ts` (RF-01)

`executionStatus`, `strategySummary`, `rateText` y los tipos `SummaryCounts` y `StrategySummaryRow`, exactamente como
pide la prueba. Reutiliza `resultState` para «realizada». Sin React.

### D. Pantalla `/planificacion` (RF-02)

Componente nuevo `src/features/organization/StrategySummary.tsx`; `OrganizationPage.tsx` solo lo conecta (que no
crezca de más). Hoy = `laPazDate(new Date())`. Recibe las filas **visibles** (las mismas que alimentan `totals`).

Criterios que QA prueba en el navegador (textos exactos):
1. Debajo de «Totales», tarjeta `data-testid="strategy-summary"` con el título «Resumen por estrategia». Desde `sm`:
   tabla con columnas «Estrategia», «Realizadas», «No realizadas», «Pendientes», «% realizado»; una fila por
   estrategia (`data-testid="summary-<estrategia>"`) y una fila «Total» en negrita. En celular (< `sm`): una tarjeta
   por estrategia con las cuatro cifras y su etiqueta. Cifras con `tabular-nums`; «Realizadas» en verde, «No
   realizadas» en rojo si es > 0, «% realizado» con `rateText`.
2. El nombre de la estrategia es un botón (`aria-expanded`) que abre y cierra sus canales, con sangría, mismas columnas.
3. Cada cifra > 0 es un botón: al tocarlo, la tabla y las tarjetas de la Planificación muestran solo esas filas (por
   estrategia, y por canal si se tocó en un canal) y aparece arriba de la tabla «Mostrando: Calle · No realizadas»
   (o «Calle · Volantes · Realizadas», «Total · Pendientes») con un botón «Quitar». Es un estado de la pantalla que se
   combina con los filtros existentes; no es un `FilterKey` nuevo. Los «Totales» y el resumen siguen calculándose con
   los filtros de siempre (sin este estado), para que los números no cambien al tocar.
4. Un 0 se muestra como texto, no como botón.
5. Sin filas visibles, el bloque no se muestra.
6. 360 px: sin desborde.

## Límites

- No modifiques pruebas existentes ni migraciones anteriores. Sin cambios en `org_list`.
- Sin dependencias nuevas. Sin `config.toml` ni `.env*`. Sin commit ni push.
- TypeScript estricto, sin `any`. Mismo formato que los archivos vecinos.

## Cómo comprobar

```sh
npx vitest run
npx tsc -b
npx eslint .
```

## Qué entregar

Un resumen corto: archivos cambiados, salida de los tres comandos, dónde se resuelve cada criterio y decisiones propias.
