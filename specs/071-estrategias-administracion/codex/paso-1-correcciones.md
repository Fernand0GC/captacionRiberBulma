# 071 · Paso 1 · Correcciones (QA de Claude, 2026-12-14)

Contexto: lee `specs/071-estrategias-administracion/spec.md`. Tu entrega del paso 1 pasó todas las pruebas
(pgTAP 071 27/27, 061 23/23, Vitest 899, tsc y eslint 0) y el QA de navegador 48/48. Queda un defecto visual.

## C1 · Columnas alineadas entre los grupos de estrategia
**Qué pasa:** en `src/features/dashboard/StrategyDayCard.tsx` cada estrategia (CALLE, TIENDA, …) es una tabla separada
con ancho automático. Cada tabla calcula sus anchos según su contenido, así que «Tareas», «Captados», «Meta», «Ventas» y
«Conversión» quedan en posiciones distintas en CALLE y en TIENDA (TIENDA tiene «Medio que suma» largo y comprime las
demás). En computadora, las columnas de todos los grupos y la fila «Total general» deben quedar una debajo de la otra.

**Qué hacer:**
- Mismos anchos de columna en todas las tablas de la tarjeta (por ejemplo `table-fixed` con un `<colgroup>` común
  compartido por todos los grupos y el total general). «Medio que suma» se ajusta en varias líneas dentro de su ancho.
- Vale igual en «Total», «Por turno» y «Por sucursal».
- En celular (360 px) no cambies el diseño actual: sigue sin desborde horizontal de la página.

## Límites
- No cambies pruebas, migraciones, la lógica de `strategyReport.ts`, textos ni roles/etiquetas accesibles
  (el QA busca filas por nombre, `columnheader` por texto y el título «Estrategias» dentro de un `<section>`).
- Sin dependencias nuevas. Sin commit ni push.

## Cómo comprobar
```sh
npx vitest run --configLoader runner
npx tsc --noEmit -p tsconfig.app.json
npx eslint src tests
```

## Qué entregar
Resumen corto: archivos cambiados, salida de los comandos y cómo quedaron los anchos.
