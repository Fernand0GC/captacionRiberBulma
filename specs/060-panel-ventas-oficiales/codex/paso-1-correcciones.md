# Correcciones · paso 1 (specs 060/061)

QA: pgTAP 40/40 y 22/22, Vitest, typecheck y lint en verde; navegador 16/16. Buen trabajo. Tu aviso sobre la prueba 060
era correcto: el error era mío y ya lo corregí. Quedan dos ajustes en `StrategyDayCard.tsx`:

1. **Plural**: con un solo canal de apoyo dice «Tareas de apoyo · 1 canales». Agrega `supportText(channels: number)` en
   `src/features/dashboard/officialSales.ts` («Tareas de apoyo · 1 canal» / «… · N canales») y úsala. Hay una prueba
   nueva en `tests/unit/officialSales060.test.ts` que hoy falla.
2. **Columnas alineadas**: las tablas de cada estrategia (CALLE, TIENDA) tienen anchos distintos y las columnas no
   quedan una debajo de la otra. Usa `table-fixed` con el mismo ancho por columna en todas las tablas (por ejemplo, con
   `<colgroup>`: Canal más ancho, Tareas/Captados/Ventas angostas y «Medio que suma» solo en `lg:`). A 360 px se debe
   poder leer el nombre del canal completo (puede pasar a dos renglones) sin que la página se desborde.

Límites: los mismos del paso 1. No toques pruebas. Al terminar corre `pnpm typecheck`, `pnpm lint` y `pnpm test`.
