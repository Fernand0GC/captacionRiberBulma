# Tarea 054 · Hora en formato 24 h y hora acorde al turno (Planificación)

Origen: observación de Isabel Vega (jefa de ventas), 2026-12-07. «No deja modificar la hora, indica que interfiere con
la planificación por los horarios siendo que no es así».

## Diagnóstico

- Los campos de hora usan `<input type="time">`, que el navegador muestra según la región del equipo. En Windows con
  región Bolivia sale en 12 h con «a. m./p. m.»; si no cambian a «p. m.», 18:00 se guarda como 06:00.
- Producción (2026-12-07): 253 tareas del turno **tarde** empiezan entre 02:00 y 07:59 (03:30, 04:00, 06:00, 07:00 =
  15:30, 16:00, 18:00, 19:00 sin «p. m.»). El turno mañana sí llega legítimamente hasta las 17:30 (supervisores).
- La regla de la spec 051 compara horas sin mirar el turno: una tarea de tarde guardada a las 06:00 choca con una de
  mañana a las 06:30 (Maria Fernanda Lopez, sucursal 4: «LIVE DE TIKTOK» 06:30–07:00 mañana). El aviso de cruce no dice
  el turno y la tarea que choca está en otra sección de la tabla, así que parece que no hay cruce.
- El catálogo de subcanales en producción no tiene horarios por defecto fuera de rango.

## Decisiones (aprobadas por el usuario el 2026-12-07)

- D1. Hora en **24 h con dos listas** (hora y minutos), igual en todos los equipos. Ya no se usa `<input type="time">`
  en Planificación, Catálogo ni Agenda. Las Salidas de volanteras (`TimeField` de 12 h, spec 045) **no** cambian.
- D2. Rangos por turno: **mañana 05–17** y **tarde 12–23** para la hora de inicio. La hora de fin: mañana 05–18,
  tarde 12–23. Sin turno (Agenda): 00–23. Minutos de 5 en 5.
- D3. Regla del turno en la base (`org_upsert`) como red de seguridad para quien tenga la app vieja abierta.
- D4. Las tareas viejas mal cargadas **no se corrigen solas**. Al editarlas, el formulario pide la hora correcta. La copia
  de días las copia igual que hoy.
- D5. El aviso de cruce nombra el turno de la tarea que choca.

## Criterios de aceptación

Formulario de Planificación (`AssignmentDialog.tsx`)

- C1. «Hora inicio» y «Hora fin» son dos listas (hora y minutos) en 24 h. No aparece «a. m./p. m.» en ningún equipo.
- C2. Con turno tarde la lista de horas de inicio ofrece 12 a 23; con turno mañana, 05 a 17 (fin: 05 a 18).
- C3. Si cambio el turno y la hora de inicio ya no cabe en el turno nuevo, inicio y fin quedan vacíos y no se puede
  guardar hasta elegir una válida (si el catálogo propone horario para el turno nuevo, se usa ese, como hoy).
- C4. Al editar una tarea vieja cuya hora de inicio no corresponde a su turno, inicio y fin aparecen vacíos con el texto
  «La hora guardada (06:00–06:30) no corresponde al turno tarde. Elige la hora correcta.» (`data-testid="shift-time-issue"`),
  y no se puede guardar sin corregirla.
- C5. Al editar una tarea con minutos fuera de la lista (p. ej. 09:36), se muestra y se conserva 09:36: el minuto actual
  se agrega a la lista; no se redondea.
- C6. Fin no posterior al inicio: no se guarda (validación existente, se mantiene).

Aviso de cruce

- C7. El aviso nombra el turno: «LIVE DE TIKTOK (mañana, 06:30–07:00)». `clashLabel` siempre incluye el turno.

Base de datos

- C8. `org_upsert` (y por lo tanto `org_save` y `org_save_many`) rechaza con `raise exception 'shift_time'` una tarea
  de tarde con inicio antes de las 12:00 o de mañana con inicio fuera de 05:00–17:59. No guarda nada. Mensaje en la app:
  «La hora no corresponde al turno. Revisa la hora (formato 24 h).»
- C9. Editar otros datos de una tarea vieja mal cargada también se rechaza con `shift_time` hasta corregir la hora.
- C10. `org_copy_day_v2` copia las tareas viejas mal cargadas igual que hoy (no se bloquea la copia).

Permisos

- C11. Encargada sin «Planificar» sigue recibiendo `forbidden` (con hora válida o inválida): la regla nueva no abre ni
  cierra accesos.

Otras pantallas

- C12. Catálogo (`CatalogPage.tsx`): horarios por defecto con las listas de 24 h y los rangos de mañana y tarde.
- C13. Agenda (`ActivityDialog.tsx`): listas de 24 h de 00 a 23.

## Fuera de alcance

- Corregir de forma automática las tareas viejas (hay un listado de solo lectura aparte para la jefa de ventas).
- Cambiar el `TimeField` de 12 h de Salidas de volanteras.

## Pruebas

- `tests/unit/time24.test.ts`: lógica pura de `src/lib/time24.ts` (C2, C3, C4, C5).
- `tests/unit/organization.test.ts` › `clashLabel` con turno (C7).
- `supabase/tests/shift_hours_054_test.sql`: C8–C11.
