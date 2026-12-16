# Encargo para Codex · Tarea 076: hora del resultado y «fuera de horario»

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-076`, rama `feat/076-hora-resultado`.
- Lee `CLAUDE.md`, `.specify/memory/constitution.md` y `specs/076-hora-resultado/spec.md` completa.
- Reutiliza sin modificar: `BUSINESS_TZ` y `laPazDate` de `src/lib/dates.ts`; `registeredBy` de
  `src/features/organization/logic.ts` (se conserva, su prueba sigue igual).

## Pruebas que ya existen y hoy fallan

- `tests/unit/resultTime076.test.ts` (14 casos): `resultTiming` y `registeredLine`.

Deben seguir pasando: `tests/unit/ownResult.test.ts` y toda la suite (`pnpm test`).

## Qué construir

1. **Dominio** en `src/features/organization/logic.ts` (puro, sin React):
   - `resultTiming(a: Pick<Assignment, 'work_date' | 'start_time' | 'end_time' | 'result_at'>):
     { when: string; late: boolean } | null`. Convierte `result_at` a fecha y hora de La Paz con `Intl`
     (`BUSINESS_TZ`, 24 h). `when` = «HH:MM» si es el mismo `work_date`, si no «DD/MM HH:MM». Reglas D2 y D5 de la
     spec; margen de 30 minutos en una constante con nombre. Horas de la tarea con o sin segundos. `null` si no hay
     `result_at` o no es una fecha válida.
   - `registeredLine(a)`: `{ text: string; late: boolean } | null`, armado con `registeredBy` y `resultTiming`
     exactamente como piden las pruebas («Registrado 15:50», «Registrado por X · 22:00 · fuera de horario»).
2. **Pantalla** `src/features/organization/OrganizationPage.tsx`, `ResultCell`: reemplaza la línea de `registeredBy`
   por `registeredLine`, respetando `showRegisteredBy`. Clases: a tiempo `text-ink/50` (como hoy); fuera de horario
   `text-amber-700 font-semibold`. `data-testid="result-time"` en esa línea y `data-late="true|false"`.
3. **Excel** `src/features/organization/exportOrganization.ts`: después de «Registrado por», columnas
   «Hora del resultado» (texto `dd/mm/aaaa hh:mm` en hora de La Paz, `null` sin hora) y «Fuera de horario»
   («Sí»/«No», `null` sin hora), usando `resultTiming` para la marca. Si necesitas una función de formato de fecha y
   hora, ponla en el dominio y agrégale su prueba en `tests/unit/resultTime076.test.ts` (sin tocar los casos existentes).

## Límites

- No modifiques pruebas existentes ni migraciones. Sin migración nueva: esto es solo front.
- No toques `api.ts`, `ResultDialog.tsx` ni funciones SQL.
- Sin dependencias nuevas. Sin `config.toml` ni `.env*`. Sin commit ni push.
- TypeScript estricto, sin `any`. Mismo formato que los archivos vecinos (Prettier).

## Cómo comprobar

```sh
pnpm test
pnpm typecheck
pnpm lint
```

## Qué entregar

Resumen corto: archivos cambiados, salida de los comandos, dónde se cumple cada criterio y decisiones propias.
