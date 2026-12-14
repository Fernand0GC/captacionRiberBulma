# Correcciones · Spec 072 paso 1

Carpeta `/Users/daniel/Documents/RB-union/worktrees/captacion-072`. QA base 45/45, Vitest 908, tsc y lint OK, navegador 34/34.
Quedan dos problemas de diseño vistos en las capturas (1440 y 360 px):

1. **Ubicación en `/equipo`.** La sección quedó arriba, entre el subtítulo «Volanteras de RURRE» y el selector de
   sucursal, y empuja hacia abajo lo de uso diario (volanteras). Muévela **al final de la página**, después de la lista
   de volanteras, como bloque propio separado (margen arriba). El subtítulo y el selector de sucursal vuelven a quedar
   juntos arriba como antes del cambio.
2. **Filas muy altas** (≈160 px cada una, ≈1500 px la tabla). En la columna «Acción», `Assignment` debe ir en **una
   sola línea**: `Select` compacto + botón «Asignar»/«Cambiar» + «Quitar», sin la etiqueta visible por fila (conserva
   el nombre accesible con `aria-label="Encargada del dom 20/12"` en el select, el QA lo usa con `getByLabel`). Botones
   tamaño chico si `Button` lo permite; si no, el mismo `Button`. Objetivo: fila ≤ 64 px en 1440 px.
   En 360 px puede envolver a dos líneas; la tabla sigue con `overflow-x-auto` y la página no desborda.

No cambies textos, `data-testid`, `aria-label` de tablas, botones ni lógica. Sin tocar pruebas.

```sh
npx vitest run --configLoader runner
npx tsc -b
npx eslint src/features tests/unit/dutyShifts072.test.ts
```

Entrega: resumen corto con archivos y salida de los comandos.
