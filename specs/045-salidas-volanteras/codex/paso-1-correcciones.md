# Correcciones · Spec 045 paso 1

QA: pgTAP 48/48, Vitest 587, tsc y lint OK, navegador 31/31. Quedan detalles de acabado. Misma carpeta y rama;
mismos límites que `paso-1.md` (no tocar pruebas ni migraciones, sin commit).

1. **Plurales** (H3.2, H4.1). Hoy se lee «1 volanteras», «1 salidas», «1 captados». Agrega en
   `src/features/team/outings.ts` una función pura `plural(n: number, one: string, many: string): string` que devuelva
   «1 salida» / «2 salidas» (número + palabra) y úsala en `OutingsSummary.tsx` («1 volantera · 0,2 captados por hora»;
   la parte por hora queda en plural, es una tasa) y en `OutingHistoryDialog.tsx` (totales y «N captados» de cada fila:
   «1 salida · 4 h 30 min · Bs 50 · 1 captado»).
2. **Obligatorios coherentes**: hoy solo «Fecha» lleva asterisco. Inicio, Fin, Pago (Bs), Zona y Estrategia también son
   obligatorios: márcalos igual (`Field required`; para Estrategia, el mismo asterisco en el `legend`).
3. **Foco al abrir** «Registrar salida»: hoy entra con el foco en Fecha y en celular abre el selector de fecha. Si la
   fecha está fija (`!can_edit_past`), el foco inicial va a «Inicio»; si no, a «Fecha». Al editar, igual.
4. **Espaciado**: «Estrategia» tiene más aire arriba que los demás campos (hueco extra entre Zona y Estrategia sin
   sugerencias). Que todos los campos queden con el mismo `gap-4`.

## Cómo comprobar

```sh
npx vitest run
pnpm typecheck
pnpm lint
```

Entrega: archivos cambiados y salida de los comandos.
