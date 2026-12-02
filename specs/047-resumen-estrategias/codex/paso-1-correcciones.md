# Correcciones de QA · Spec 047

Mismo lugar, rama y límites que `paso-1.md`. QA corrió pgTAP `org_calendar_test.sql` 34/34, Vitest 558/558, `tsc` y
lint OK, navegador 17/17. Falta esto:

1. **La tabla llama «Pendiente» a lo que el resumen cuenta como «No realizada» (importante).** En
   `OrganizationPage.tsx` (línea ~118, `state === 'pending'`), una asignación de un **día pasado** sin ningún registro
   se ve «Pendiente» en gris. Al tocar «No realizadas» del resumen, aparece esa fila con «Pendiente» y confunde. Se
   espera (spec 047, H2.4): si `executionStatus(r, hoy) === 'not_done'` y `resultState(r) === 'pending'`, mostrar
   «Sin registro» con el mismo color rojo que «No hecho». Hoy y días que vienen siguen con «Pendiente». Aplica igual en
   la tabla de escritorio y en las tarjetas de celular. Hoy = `laPazDate(new Date())`, como en el resumen.

No cambies nada más. Comprueba con `npx vitest run`, `npx tsc -b` y `npx eslint .`. Entrega un resumen corto.
