# Correcciones · Spec 049, paso 1

Carpeta `/Users/daniel/Documents/RB-union/worktrees/captacion-049`, rama `feat/049-visto-observaciones`. QA dio 66/66 en
pgTAP, 696/696 en Vitest, tsc y eslint limpios y 46/46 en el navegador. Faltan dos ajustes:

## C1 · El resumen se cae con más de 1000 asignaciones

`org_review_summary` acepta hasta 1000 ids (RF-06), pero `useReviewSummary` manda todos los ids de `org_list` en una
llamada. Un gerente con todas las sucursales y un rango de 30 días supera 1000 y ve el error.

- En `reviewApi.ts`, `reviewSummary` parte los ids en tandas de 500, las pide en paralelo y junta los resultados.
- Agrega un caso en `tests/unit/orgReviewApi.test.ts`: con 1200 ids se hacen 3 llamadas de 500, 500 y 200, y el
  resultado junta las tres.

## C2 · La fila de la tabla quedó más alta

En la tabla compacta, la celda de acciones pasó de `flex-nowrap` a `flex-wrap`: ahora «👁 · 💬» y «Resultado» quedan
arriba, y «Editar» y «✕» abajo. Cada fila ocupa dos líneas.

- Vuelve a dejar la celda de acciones de la tabla compacta en una línea (`flex-nowrap` cuando `compact`, como antes).
- En la tabla compacta, `ReviewToggle` va en la columna **Resultado**, debajo de `ResultCell` (con `mt-1`), y no en
  acciones. En las tarjetas (celular) se queda donde está, junto a «Registrar resultado» / «Resultado».
- Se mantienen `data-testid="review-toggle"`, `aria-label` y el panel bajo la fila.

## Límites

Los del encargo `paso-1.md`. No toques pruebas existentes salvo agregar el caso de C1. Sin commit.

## Cómo comprobar

```sh
npx vitest run
npx tsc -b
npx eslint src tests
```

Entrega un resumen corto con los archivos cambiados y la salida de los tres comandos.
