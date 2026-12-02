# Correcciones de QA · Spec 046

Mismo lugar, rama y límites que `paso-1.md`. QA corrió pgTAP `org_calendar_test.sql` 32/32, Vitest 549/549, `tsc` y
lint OK, navegador 36/36. Falta esto:

1. **Si el calendario falla, la jefatura pierde todas sus alertas (importante).** En
   `src/features/alerts/api.ts` (`loadAppAlertData`), `org_calendar` se pide antes que `data_quality_alerts` y
   `channel_performance`, y su error hace `throw`. Si `org_calendar` falla (por ejemplo, la migración aún no está en
   producción cuando sube el código), el encargado y la gerencia se quedan sin la campanita completa. Se espera:
   - para las jefaturas, un error de `org_calendar` deja `rows: []` y las demás alertas siguen igual;
   - para `field_assistant`, el error se sigue lanzando (es su única fuente);
   - las tres llamadas van en paralelo (`Promise.all`), no una después de otra.
   Agrega una prueba en `tests/unit/calendarAlertsApi.test.ts` (tu archivo) para el caso «falla el calendario, quedan
   las alertas de calidad».

No cambies nada más. Comprueba con `npx vitest run`, `npx tsc -b` y `npx eslint .`. Entrega un resumen corto.
