# Correcciones · Spec 041 paso 1

QA: pgTAP 33/33 (más 48 de metas sin cambios), Vitest 466/466, tsc y eslint limpios, navegador 19/19.
Queda **una** corrección de pantalla.

## C1 · A 360 px la columna «Total» queda fuera de la vista

En `src/features/goals/DailySalesTab.tsx`, las tablas «Total del día» y «Acumulado del mes» a 360 px muestran Línea,
Crédito y Contado, y **Total** queda escondida (hay que deslizar la tabla). Es el número más importante.

Arreglo esperado (solo estilos, sin cambiar datos ni textos):
- Que las 4 columnas entren a 360 px sin deslizar: quita el ancho mínimo de la tabla en esas dos tablas (si tiene
  `min-w-*`/`min-w-max`), usa `pr-2` en vez de `pr-3` en celdas, números alineados a la derecha (`text-right` en
  Crédito, Contado y Total, encabezados incluidos) y deja que el nombre de la línea pueda partirse (`break-words`).
- Mantén el `overflow-x-auto` como respaldo.
- En escritorio debe verse igual que ahora salvo la alineación a la derecha de los números.

## Límites

Los mismos del encargo `paso-1.md`. No toques pruebas, migraciones ni otros archivos.

## Cómo comprobar

```sh
npx vitest run
npx tsc -b
npx eslint .
```

Entrega: resumen corto con lo cambiado y la salida de los comandos.

---

## C2 · (QA de C1) La columna «Total» sigue fuera a 360 px

QA midió el borde derecho del encabezado «Total» en 362 px (debe ser ≤ 360) y en la captura no se ve. Motivo:
«ELECTRODOMÉSTICOS» es una sola palabra y `break-words` no la parte dentro de una tabla con ancho automático.

Arreglo esperado en las dos tablas de `DailySalesTab.tsx`:
- `table-fixed w-full` en la tabla, y en la fila de encabezados anchos fijos para las 3 columnas numéricas
  (`w-16` Crédito, `w-16` Contado, `w-14` Total); la columna Línea toma el resto.
- En las celdas de Línea: `[overflow-wrap:anywhere]` (o `break-all`) para que «ELECTRODOMÉSTICOS» pueda partirse
  si no entra.
- Verifica a mano el cálculo: ancho útil de la tarjeta a 360 px ≈ 360 − 2×16 (página) − 2×20 (tarjeta) = 288 px.

Mismos límites y comprobaciones.
