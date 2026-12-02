# Encargo para Codex · Spec 045 paso 2: hora con «Mañana / Tarde» (D11, H5)

Misma carpeta y rama (`feat/045-salidas-volanteras`). Lee en `spec.md` la decisión **D11** y la historia **H5**.

## Problema

El diálogo de salida usa `<input type="time">`; en un equipo configurado en 24 h el usuario escribió 11:00 → 03:00
pensando en las 3 de la tarde. Se reemplaza por un campo propio sin ambigüedad. La base no cambia (sigue `HH:MM`).

## Prueba que hoy falla (NO la modifiques)

`tests/unit/time12.test.ts`. Deben seguir pasando todas las demás (`npx vitest run`).

## Qué construir

1. **`src/lib/time12.ts`** (puro): `to12`, `to24`, `minuteOptions`, `spokenTime`, `suggestEnd`, `unusualHours`, con
   las firmas, tipos (`Half = 'am' | 'pm'`) y textos exactos de la prueba.
2. **`src/ui/TimeField.tsx`**: componente controlado reutilizable.
   - Props: `label: string`, `value: string` (`HH:MM` o `''`), `onChange(value: string)`, `required?`, `error?`,
     `autoFocus?`, `id?`.
   - Una fila: `select` de hora («Hora», opción vacía «--» y 1…12; `aria-label` «Hora de <label en minúsculas>»),
     `select` de minutos (`minuteOptions(minuto actual)`, mostrados «00», «15»…; `aria-label` «Minutos de …»; por
     defecto 00) y un grupo de dos botones píldora «Mañana» / «Tarde» (`aria-pressed`; el elegido en negro con texto
     dorado como las píldoras activas; ninguno elegido mientras no se toque).
   - El estado interno (hora, minutos, mitad) se guarda aunque falte algo; `onChange` recibe `to24(…)` (`''` si falta
     la hora o la mitad). Si `value` cambia desde afuera (por ejemplo, al tocar la sugerencia o al editar), el campo
     lo refleja.
   - Envuelto en `fieldset` con `legend` = label (+ asterisco si `required`, igual que `Field`), error debajo con el
     mismo estilo que `Field`.
   - Altura táctil ≥ 44 px; a 360 px la fila entra completa (hora y minutos angostos, botones al lado; si no entra,
     los botones bajan a una segunda línea, nunca desborda).
3. **`src/features/team/OutingDialog.tsx`**:
   - Reemplaza los dos `type="time"` por `TimeField` «Inicio» y «Fin», **uno debajo del otro** (ya no lado a lado).
   - El foco inicial (cuando la fecha está fija) va al `select` de hora de Inicio.
   - **Sugerencia**: cuando `suggestEnd(inicio, fin)` devuelve algo, en lugar del error de horario muestra, en un
     recuadro de aviso, «¿Terminó a las <spokenTime(sugerida)>?» y el botón «Sí, <sugerida>» (ej.: «Sí, 15:00») que
     pone Fin en esa hora. Se muestra apenas se arma el horario, sin esperar a «Guardar».
   - **Aviso** (no bloquea): si `unusualHours(inicio, fin)`, «¿Seguro? Ese horario es de madrugada o de noche.» con el
     mismo estilo de aviso.
   - La línea «Duración: …» se mantiene.
4. No cambies la Planificación, el Catálogo ni Actividad (siguen con el campo nativo).

## Límites

Iguales a `paso-1.md`: sin tocar pruebas ni migraciones, sin dependencias, sin commit. TypeScript estricto, sin `any`.

## Cómo comprobar

```sh
npx vitest run
pnpm typecheck
pnpm lint
```

Entrega: archivos cambiados, salida de los comandos y decisiones propias.
