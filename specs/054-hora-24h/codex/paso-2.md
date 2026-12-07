# Corrección para Codex · Tarea 054, paso 2

Misma carpeta y rama que el paso 1. Sin commit.

## Regresión: al cambiar el turno se pisa la hora escrita

En `AssignmentDialog.tsx`, la rama `if (k === 'shift')` de `change` ya no respeta `timesTouched`: siempre usa el horario
del catálogo si existe. Antes, `withTimes` devolvía el formulario sin tocar si la persona ya había escrito las horas
(y al **editar**, `timesTouched` empieza en `true`). Con el cambio, al editar una tarea y cambiar de turno se reemplaza
el horario guardado por el del catálogo.

Comportamiento correcto (aclara el C3 de la spec):

- Si `timesTouched` es `false` (formulario nuevo sin horas escritas): igual que antes, `withTimes` (propone el horario
  del catálogo para el turno nuevo; si no hay, vacío).
- Si `timesTouched` es `true`: **no** usar el catálogo; aplicar `timesForShift(next.shift, next.start_time,
  next.end_time)` (se conservan si el inicio cabe en el turno nuevo; si no, inicio y fin quedan vacíos).

Hazlo reutilizando `withTimes` (por ejemplo, que en la rama `timesTouched` devuelva `{ ...next, ...timesForShift(...) }`)
en lugar de duplicar la lógica, y vuelve a dejar `if (k === 'shift') return withTimes(next, editing ? next.subchannel_id
: picked[0])`. Verifica que la otra llamada de `withTimes` (al cambiar subcanal) siga comportándose igual: con
`timesTouched` y horas que caben en el turno, no cambian.

## Al terminar

`pnpm exec vitest run`, `pnpm typecheck`, `pnpm lint` y `pnpm build` en verde. Resumen de una o dos líneas.
