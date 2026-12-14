# Correcciones 2 · Spec 072

Carpeta `/Users/daniel/Documents/RB-union/worktrees/captacion-072`. Ubicación y alto de filas OK (61 px).

Problema: en 1440 px la página de `/equipo` tiene ≈720 px de ancho útil y la columna «Acción» queda cortada
(«Cambiar»/«Asignar» se ven a medias; hay que desplazar la tabla). Debe entrar **sin scroll horizontal en 1440 px**.

1. Para quien puede editar (`can_edit`), quita la columna «Asignado por» y muéstralo como texto chico gris debajo
   del nombre en la columna «Encargada»: «por Gerente Prueba» (solo si hay turno). Para la nacional (solo lectura) la
   columna «Asignado por» se queda como está.
2. En «Acción»: `Select` compacto de ancho fijo ≈ 11rem y botones compactos; «Quitar» puede ser un botón de texto.
3. `min-w` de la tabla: lo necesario para que en 1440 px quepa todo dentro del contenedor (`scrollWidth <= clientWidth`
   del contenedor con `overflow-x-auto`). En 360 px puede seguir desplazándose.

No cambies textos de botones, `data-testid`, `aria-label` ni lógica. Sin tocar pruebas.

```sh
npx vitest run --configLoader runner
npx tsc -b
npx eslint src/features src/ui
```
