# Corrección R1 · compartidas N/C y cumplimiento

Fecha: 2026-12-11. Alcance autorizado: corregir R1 después de demostrar la regresión en rojo.
Base de código: `e0935c4`, cambios locales sin commit. Desarrollo: Astra high (`fix_r1`); revisión independiente: Astra high (`qa_fix_r1`); verificaciones finales: coordinador Codex.

**TERMINADO: R1 corregido y verificado en local. No equivale a aprobación de producción de toda la 062.**

## Cambio final
- `src/features/goals/logic.ts`: `sharesOnGoal` suma `share_result_on_goal` del desglose completo. Cero es un valor válido. Si el desglose no existe, está vacío o alguna fila carece del campo, usa `actuals.shares` para conservar compatibilidad con la respuesta antigua.
- `src/features/goals/GoalProgress.tsx`: fracción, porcentaje, barra, estado y faltante de compartidas usan ese resultado computable. Cuando difiere del total realizado, muestra «Total de compartidas realizadas · N».
- El componente es compartido por Metas y Panel. Las otras métricas mantienen su cálculo. No se modifica la respuesta de la RPC ni se cambia SQL, migraciones, permisos o datos de producción.

Caso comprobado: meta 10, resultado con meta 2 y resultado N/C 8 → **2/10, 20 %, faltan 8, no cumplida; total realizado 10**.

## TDD y evidencia
- Regresión inicial: 1 fallo y 2 controles aprobados. Tras ampliar casos, 3 fallos y 4 aprobaciones antes de corregir. Después: 7/7.
- `pnpm test`, última ejecución sobre el fixture final: **852/852**, 71 archivos.
- `pnpm build`: aprobado, incluye `tsc -b`. Se conserva el aviso de chunks mayores de 500 kB; no se realizó una medición general de rendimiento móvil.
- `pnpm lint`: aprobado. Tras corregir exclusivamente un error de tipado en el fixture, se repitieron build, suite completa y lint del archivo modificado.
- `git diff --check`: aprobado.
- La prueba SQL R1 del paso anterior dio 4/4 con ROLLBACK y protege meta 10, total realizado 10, computable 2 y una tarea N/C. No se volvió a ejecutar en este paso, pues no hubo cambios en SQL ni en su contrato.
- QA independiente examinó producto, fixture corregido y contrato SQL: sin hallazgos bloqueantes en R1.

## Comprobación visual
Chrome del sistema, controlado por Playwright, renderizó el **componente real con CSS de la app** en un servidor efímero en 127.0.0.1. Datos ficticios; cliente Supabase sustituido y peticiones externas bloqueadas. A **360 y 1280 px** se comprobaron texto 20 %, ausencia de «cumplida», aria-valuenow 2, faltante 8, total 10 y ausencia de desborde horizontal o errores de página. Se inspeccionó la captura de 360 px.

Es una comprobación aislada del componente, no un recorrido autenticado de la aplicación, ni del service worker ni de producción. El servidor y Chrome usados por la prueba se cerraron al terminar.

Evidencia guardada en `r1-verificacion/`: logs finales, resultados del navegador, capturas, script auxiliar y hashes de los tres archivos revisados. El script auxiliar tiene rutas de esta máquina y conserva los avisos de Vite del montaje aislado; estos no fueron errores de página ni afectaron las comprobaciones.

## Pendientes ajenos a R1
- R2: reproducir y resolver el posible problema de concurrencia de D7.
- Contratos null/Cobros, compatibilidad de sesiones antiguas, validación D6 y procedimiento de pase/reversión descritos en `revision-produccion-2026-12-11.md`.
- No hubo commit, push, migración ni despliegue. No publicar la 062 basándose solo en que R1 quedó verde.

Consumo exacto de los agentes no expuesto por esta sesión; registrado como desconocido.
