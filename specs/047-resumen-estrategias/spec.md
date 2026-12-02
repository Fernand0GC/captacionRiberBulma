# Especificación: Planificación · Resumen de estrategias realizadas y no realizadas

**Rama**: `feat/046-calendario-calle` (sigue sobre la 046) · **Creada**: 2026-12-02 · **Estado**: Implementada en local (2026-12-02), sin push. Evidencia: pgTAP `org_calendar_test.sql` 34/34; Vitest 558
(55 archivos); `tsc` y lint OK; QA en navegador 19/19 (con oráculo SQL independiente) y la 046 sigue 36/36. Corrección C1
(hallazgo de QA): «Sin registro» en la tabla para días pasados sin registro.

**Origen**: pedido del usuario (2026-12-02): «en planificación hacer un pequeño resumen de estrategias realizadas y no
realizadas». Análisis aprobado el mismo día con las recomendaciones (D1–D5). Usa `resultState` (spec 039) y corrige la
regla «hecha» de la 046 (D5).

## Qué resuelve

En Planificación se ven los totales de metas y resultados, pero no cuántas asignaciones se hicieron y cuántas no. Con
esta spec, quien mira la Planificación ve en un bloque chico, por estrategia (y abriéndola, por canal), cuántas se
**realizaron**, cuántas **no** y cuántas están **pendientes**, con el porcentaje realizado, y puede tocar un número
para ver esas filas en la tabla.

## Cómo encaja en el sistema

- **Se reutiliza**: las filas que ya carga `org_list` (con los filtros y el rango de fechas de la pantalla),
  `resultState` (`src/features/organization/logic.ts`), `laPazDate`, el estilo de las tarjetas de «Totales».
- **Se agrega**: lógica pura `executionStatus`, `strategySummary`, `rateText` en `logic.ts` y el bloque
  `StrategySummary.tsx`. **Sin cambios en `org_list` ni en la pantalla de resultados.**
- **Se corrige (046)**: `_calendar_rows` y `isDone` del calendario pasan a la regla D1.

## Decisiones

- **D1 · Realizada** = tiene resultado registrado (captados o compartidas, también 0) **o** «Hecho». Los números mandan
  sobre la marca, como en la spec 039 (`resultState`: `score` o `done`). Una sola regla en todo el sistema.
- **D2 · No realizada** = «No hecho» sin números, **o** un día **pasado** (antes de hoy en La Paz) sin ningún registro:
  si el día cerró y nadie registró, en la práctica no se hizo.
- **D3 · Pendiente** = hoy o un día que viene, sin registro. No cuenta en contra.
- **D4 · % realizado** = realizadas ÷ (realizadas + no realizadas), redondeado a entero; sin ninguna de las dos: «—».
- **D5 · Cambio de contrato de la 046**: su D2 decía que «No hecho» con número no era hecha. Pasa a D1. Se ajustan
  `org_calendar_test.sql` (fila nueva «No hecho» con número, que ahora sí aparece) y el caso de `isDone` en
  `tests/unit/calendar.test.ts`.

## Historias

### H1 · Ver el resumen (P1)

1. **Dado** la Planificación con asignaciones en el rango, **cuando** la abre, **entonces** debajo de «Totales» ve el
   bloque «Resumen por estrategia» con una fila por estrategia (Calle, Tienda, en orden alfabético) y una fila «Total»,
   y columnas «Realizadas», «No realizadas», «Pendientes» y «% realizado».
2. **Dado** ayer una asignación con «Hecho», otra con 0 captados, otra con «No hecho» y otra sin nada, **entonces** son
   2 realizadas y 2 no realizadas.
3. **Dado** hoy una asignación sin resultado, **entonces** cuenta en «Pendientes» y no baja el %.
4. **Dado** los filtros de la tabla (persona, canal, sucursal…), **entonces** el resumen cuenta solo las filas visibles.
5. **Cuando** toca una estrategia, **entonces** se abren sus canales con las mismas columnas; al tocarla otra vez, se
   cierran.
6. Sin asignaciones: el bloque no se muestra.
7. A 360 px el bloque cabe sin desbordar (en celular, cada estrategia como tarjeta con las cuatro cifras).

### H2 · Ir a las filas (P2)

1. **Cuando** toca un número mayor que 0 (por ejemplo, «No realizadas» de Calle), **entonces** la tabla muestra solo esas
   filas y aparece el aviso «Mostrando: Calle · No realizadas» con «Quitar».
2. «Quitar» vuelve a la tabla con los filtros que tenía.
3. Un 0 no es un botón.
4. En la tabla, una asignación de un día pasado sin ningún registro dice «Sin registro» en rojo (antes «Pendiente»),
   para que coincida con «No realizadas». «Pendiente» queda solo para hoy y días que vienen. (Hallazgo de QA.)

## Requisitos

- **RF-01 · Lógica pura** en `src/features/organization/logic.ts` (Vitest, `tests/unit/strategySummary.test.ts`):
  - `executionStatus(a, today: string): 'done' | 'not_done' | 'pending'` (D1–D3).
  - `strategySummary(rows: Assignment[], today: string): { rows: StrategySummaryRow[]; total: SummaryCounts }`;
    `SummaryCounts = { done, notDone, pending, rate: number | null }`; `StrategySummaryRow = SummaryCounts & { strategy,
    channels: (SummaryCounts & { channel })[] }`; estrategias y canales en orden alfabético (`localeCompare` 'es').
  - `rateText(rate: number | null): string` → «80 %» o «—».
- **RF-02 · Pantalla** `/planificacion`: componente `StrategySummary.tsx` debajo de «Totales», alimentado por las filas
  visibles. El filtro por estado de H2 es un estado de la pantalla (no un `FilterKey` nuevo) y se combina con los demás.
- **RF-03 · Calendario (D5)**: `_calendar_rows` usa `a.result is not null or a.share_result is not null or a.done is
  true` como «hecha» (en una migración nueva que reemplaza la función); `isDone` igual.

## Criterios de éxito

- Cada escenario tiene prueba de lógica o comprobación de QA en el navegador; el cambio D5, prueba de base.
- Ninguna prueba existente deja de pasar, salvo las dos que cambian por D5 (ajustadas por QA, no por Codex).

## Fuera de alcance

Exportar el resumen a Excel; resumen por persona; guardar el estado abierto/cerrado.

## Por validar con ventas

- Que «día pasado sin registro» cuente como no realizada (D2).

## Nota para Fer (producción)

- Migración `20261202000300_calendar_done_rule.sql` (reemplaza `_calendar_rows` de la 046; va después de
  `20261202000200_org_calendar.sql`). Sin variables de entorno.
- Solo front además de eso: `OrganizationPage.tsx`, `StrategySummary.tsx`, `organization/logic.ts`, `calendar/logic.ts`.
- Volver atrás: aplicar de nuevo la función `_calendar_rows` de `20261202000200_org_calendar.sql`.
