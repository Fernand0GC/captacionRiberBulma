# Corrección · Tarea 076, paso 2

Carpeta `/Users/daniel/Documents/RB-union/worktrees/captacion-076`, rama `feat/076-hora-resultado`.

## Hallazgo de QA

`resultTiming` compara con segundos (y milésimas), pero la pantalla muestra solo `HH:MM`. Un resultado a las
16:30:45 en una tarea que termina 16:00 se ve «16:30 · fuera de horario», aunque 16:30 está dentro del margen.
La regla tiene que mirar el mismo minuto que se muestra.

Nueva prueba en rojo en `tests/unit/resultTime076.test.ts`: «compara por minuto, igual que lo que se muestra».

## Qué cambiar

- En `src/features/organization/logic.ts`, comparar en minutos (descartar segundos de `result_at` y de las horas de la
  tarea). Simplifica el formateador si ya no hacen falta segundos ni milésimas.
- No modifiques las pruebas existentes. Sin commit ni push.

## Cómo comprobar

`pnpm test`, `pnpm typecheck`, `pnpm lint`. Entrega un resumen corto con la salida.
