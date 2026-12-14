# Correcciones · Spec 073 paso 1

QA: pgTAP 079 79/79, relacionadas en verde, Vitest 951/951, tsc y lint OK, navegador 30/32. Dos correcciones de
pantalla. No toques la migración ni las pruebas.

## 1. Registro: el CI vacío no dice por qué no se puede seguir (H1.1)

En `BroughtByPicker` → «Nueva persona» con tipo Freelance, si el CI está vacío o es inválido, «Agregar y elegir»
queda deshabilitado sin ningún mensaje. Debe:
- dejar el botón **habilitado** (como los demás errores del formulario) y, al tocarlo, mostrar debajo del campo CI el
  texto de `ciError` («Escribe el CI del freelancer.» o «El CI no es válido. Ejemplo: 1234567 o 1234567-1B.») con
  `role="alert"`, sin cerrar el diálogo;
- también mostrar el error de formato al salir del campo (`onBlur`) si escribió algo inválido;
- lo bloqueante de `lookupNotice` (baja o bloqueo) sigue impidiendo elegir y se ve igual que ahora.
Aplica lo mismo en «+ Agregar freelancer» de la Planificación y en «Cargar» si comparten el campo.

## 2. «Referidores y metas»: las filas Freelance parecen editables para quien no es Sistemas (H5.1)

Para jefe, gerencia y encargada, en las filas `freelance` el nombre, el celular, el tipo y el orden se ven como campos
editables aunque no se pueden guardar. Deben verse de **solo lectura** (`readOnly` / `disabled`, con el mismo estilo
apagado que ya usa la casilla «Activo»). La meta sigue editable con «Guardar meta». Para Sistemas, sin cambios.

## Cómo comprobar

```sh
npx vitest run --configLoader runner
npx tsc -b
npx eslint .
```

Entrega: archivos cambiados y salida de los comandos. Sin commit.
