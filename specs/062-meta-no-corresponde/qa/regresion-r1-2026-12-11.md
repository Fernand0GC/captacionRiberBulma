# Regresión R1 · fase roja comprobada

Fecha: 2026-12-11. Código de producto: `e0935c4`, sin modificaciones. Alcance autorizado: añadir y ejecutar la regresión, no implementar la corrección.

## Pruebas añadidas
- `tests/unit/goalProgress062.test.ts`: renderiza `GoalProgress` real mediante React; solo sustituye el cliente de red para no requerir credenciales. No simula el cálculo ni las etiquetas del componente.
  - Sin N/C, resultado 2/meta 10 → 20 %, no cumplida: pasa.
  - Resultado 2/meta 10 más 8 N/C → 20 %, no cumplida: **falla por el bug esperado**; actualmente renderiza 10/10 y «✓ cumplida».
  - Resultado computable 10/meta 10 → cumplida: pasa.
- `supabase/tests/goal_progress_062_test.sql`: crea dos asignaciones mediante `org_save`, carga resultados mediante `org_report_result` y consulta `goals_for_day`. Confirma meta 10, total realizado 10, compartidas computables 2 y una tarea N/C. **4/4 aprobadas** en `supabase_db_riber-captacion`, con ROLLBACK.

El caso de React utiliza la forma de respuesta de la RPC, protegida por la prueba SQL. Se verifica la presentación incorrecta sin exigir que el backend cambie el significado de `actuals.shares`: las 10 compartidas realizadas deben conservarse. No es un recorrido de navegador ni una prueba end-to-end con red.

## Comandos y resultados
- `pnpm exec vitest run tests/unit/goalProgress062.test.ts`: 2 pasan, 1 falla; salida 1 esperada.
- `pnpm test`: 847 pasan, 1 falla; los 845 tests previos permanecen verdes. Salida 1 esperada.
- `pnpm exec tsc -b`: aprobado.
- `pnpm exec eslint tests/unit/goalProgress062.test.ts`: aprobado.
- SQL ejecutada con `docker exec -i supabase_db_riber-captacion psql -U postgres -d postgres -X -At -v ON_ERROR_STOP=1`, verificando TAP además del código de salida: 4 `ok`, ningún `not ok`, termina en ROLLBACK.

Logs: `regresion-r1-vitest.log`, `regresion-r1-sql.log` y `regresion-r1-suite.log` en esta carpeta.

QA independiente Astra xhigh: fase roja válida, sin objeciones bloqueantes. Su revisión fue estática, limitada a los dos tests. Se atendió la observación menor de buscar `20%` en cualquier parte del HTML: la aserción final exige texto entre etiquetas (`>20%<`), no un porcentaje dentro de CSS. Se volvió a ejecutar la prueba focalizada después de ese ajuste. La suite completa corresponde a la ejecución inmediatamente anterior, con los mismos tres escenarios.

**Prueba terminada, bug pendiente.** No se aplicaron migraciones, cambios de producto, commits, push ni acciones sobre producción. La suite queda intencionalmente roja hasta corregir R1; no omitir ni desactivar la prueba para publicar.
