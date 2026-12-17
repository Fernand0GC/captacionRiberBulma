# Correcciones paso 1 · Spec 079

Carpeta y límites: los mismos de `paso-1.md`. La base, la lógica y las pruebas están en verde (pgTAP 46/46, Vitest
1034, typecheck, lint, build); QA de navegador 24/24. Queda un problema de diseño.

## 1. Filas de encargada aplastadas en escritorio

En `/permisos` como Gerente, ventana 1366 px con el menú lateral, las encargadas ahora tienen 4 casillas (Planificar,
Planificar días pasados, Referidos, Reglas). La fila es `sm:flex-row` y las casillas no se achican, así que la columna
del nombre queda de ~50 px: «Flavia…», «Encarga / do», el usuario partido en sílabas. Antes, con 3 casillas, entraba.

Criterio:
- A 1024 px y a 1366 px (con menú lateral), en cada fila el nombre se lee completo o truncado con al menos ~12
  caracteres, y la línea «Rol · sucursal · usuario» no se parte palabra por palabra.
- Las casillas pueden pasar debajo del nombre cuando no entran a la derecha (p. ej. fila en columna hasta un
  breakpoint mayor, o un ancho mínimo para el bloque del nombre con `flex-wrap` en las casillas). Elige lo más simple
  y coherente con el resto de la app.
- Celular de 360 px: sigue sin desbordar, como ahora.
- Sin tocar la lógica ni las pruebas.

## Comprobar

```sh
corepack pnpm exec vitest run
corepack pnpm typecheck
corepack pnpm lint
```

Entrega: archivo cambiado, la solución elegida y la salida de los comandos.
