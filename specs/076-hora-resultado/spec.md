# Tarea 076 · Hora del resultado y marca «fuera de horario» (Planificación)

Origen: observación de Jessica (gerente, San José), 2026-12-16: «¿Podrían añadir la hora en que llenan los resultados?».
Estado: implementada y con QA local (2026-12-16); push a main el 2026-12-16. Rama `feat/076-hora-resultado`, base `origin/main` `2b0d841`.

## Diagnóstico

- `org_assignments.result_at` ya existe (migración 20261128000100) y `org_list` ya lo devuelve (`Assignment.result_at`).
- Solo lo cambian las funciones que registran el resultado (`org_report_result`, `org_set_result`, `org_set_my_result`):
  «Editar», «Visto», observaciones y la verificación de compartidas **no** lo mueven.
- Es la hora del **último** registro: una corrección posterior la reemplaza.
- La pantalla no lo muestra en ningún lado; el Excel tampoco. Sin migración.

## Decisiones (aprobadas por el usuario el 2026-12-16)

- D1. En la columna RESULTADO (tabla y lista: `ResultCell`) una línea chica: «Registrado 15:50», o
  «Registrado por Jessica · 15:50» cuando lo cargó otra persona (reemplaza a la línea «Registrado por X»).
- D2. A tiempo = mismo día de la tarea (La Paz) y entre la hora de inicio y **30 minutos después** de la hora de fin,
  ambos bordes incluidos. Antes del inicio, después del margen u otro día = **fuera de horario**.
- D3. Fuera de horario: color **ámbar** y el texto «· fuera de horario» (no solo color). A tiempo: gris como hoy.
- D4. Otro día: la hora lleva la fecha, «17/12 09:15».
- D5. Sin hora de inicio ni de fin: solo se compara el día. Si falta uno de los dos, ese lado queda abierto.
- D6. Excel: columnas «Hora del resultado» (fecha y hora de La Paz, `dd/mm/aaaa hh:mm`) y «Fuera de horario» (Sí/No;
  vacío sin hora), después de «Registrado por».

## Criterios de aceptación

1. Tarea 15:30–16:00, resultado a las 15:50 → «Registrado 15:50» en gris.
2. Misma tarea a las 22:00 → «Registrado 22:00 · fuera de horario» en ámbar.
3. Resultado al día siguiente → «17/12 09:15 · fuera de horario».
4. Resultado a las 15:10 (antes del inicio) → fuera de horario.
5. Tarea sin horario cargada el mismo día → hora sin marca.
6. Cargado por otra persona → «Registrado por Jessica · 22:00 · fuera de horario».
7. Permisos: sin cambios; la hora viaja en `org_list`, con las mismas reglas de visibilidad de hoy.
8. Sin `result_at` (pendiente, borrado o dato viejo) → no hay línea de hora y nada se rompe; «Registrado por» sigue como antes.
9. El Excel trae «Hora del resultado» y «Fuera de horario» en cada fila.

## Pruebas

- `tests/unit/resultTime076.test.ts` (dominio: `resultTiming`, `registeredLine`).
- Se conservan `tests/unit/ownResult.test.ts` (`registeredBy`, caracterización de la spec 039) y el resto de la suite.
