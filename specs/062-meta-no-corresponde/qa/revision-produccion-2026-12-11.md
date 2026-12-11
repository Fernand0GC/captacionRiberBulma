# Revisión para producción · Captación 062

Fecha: 2026-12-11. Revisión del coordinador Codex y revisión estática independiente de `gpt-6.2-astra` con esfuerzo `xhigh`.

**Veredicto: NO LISTA para producción. Revisión terminada; correcciones pendientes.**

## Alcance y versión
- Worktree `RB-union/worktrees/captacion-062`, rama `feat/062-meta-no-corresponde`.
- Código revisado: `e0935c4`, con prueba/spec previa `713092c`, contra `eb6497e`.
- `git ls-remote` confirmó `main` remoto `eb6497e2501d58c498a77bdbce94893bb6d03523` y no devolvió rama remota `feat/062-meta-no-corresponde`.
- No se modificó código de producto, no hubo push, migraciones ni despliegue. Se añaden documentos de revisión y reproducción local.

## Verificaciones ejecutadas ahora
| Verificación | Resultado |
|---|---|
| `pnpm test` | 70 archivos, 845 pruebas aprobadas |
| `pnpm lint` | Aprobado |
| `pnpm build` | Aprobado; incluye `tsc -b`. Aviso por chunks mayores de 500 kB; no se midió carga en móvil |
| pgTAP `goal_not_applicable_062` | 43/43 |
| pgTAP `goals_plan_breakdown` | 9/9 |
| pgTAP `call_list_056` | 40/40 |
| pgTAP `share_goal_required` | 13/13 |
| pgTAP `strategy_day` | 22/22 |

Las cinco suites SQL se ejecutaron secuencialmente contra `supabase_db_riber-captacion` con `ON_ERROR_STOP=1`, comprobando además resultados TAP, dentro de sus transacciones terminadas en ROLLBACK. No se reinició ni limpió la base. No se ejecutó toda la suite SQL; los fallos históricos descritos en la spec no se diagnosticaron nuevamente. El QA de navegador 21/21 es evidencia anterior, no repetida en esta revisión.

## Bloqueante reproducido: porcentaje de compartidas
**R1 · Alta.** La decisión D3 excluye los resultados de tareas N/C del porcentaje de cumplimiento. En `supabase/migrations/20261211000100_goal_not_applicable.sql:478`, `plan_share_done` suma todas las compartidas. El valor se entrega en `actuals.shares` y `src/features/goals/GoalProgress.tsx:14` lo usa para porcentaje y estado «cumplida».

Reproducción local, con dos tareas de la misma sucursal y día:
1. Tarea con meta de compartidas 10 y resultado 2.
2. Tarea con meta N/C y resultado opcional 8.
3. `goals_for_day` devuelve `goals.shares = 10`, `actuals.shares = 10`; el desglose devuelve `share_result_on_goal = 2` y `share_result = 10`.

Por el código de la tarjeta, se muestra 10/10 y «cumplida»; el cumplimiento correcto es 20 %. Las 10 compartidas deben conservarse como total realizado. No basta con eliminar las 8 del total: hay que separar total realizado de avance computable.

La consulta y sus datos de prueba están en `repro-compartidas-local.sql`; solo para la base LOCAL de pruebas, termina en ROLLBACK. Resultado real en `repro-compartidas-local.log`.

## Hallazgo estático que requiere prueba concurrente
**R2 · Media.** `org_upsert` calcula `v_goal_na`/`v_share_na` usando `v_old` antes de `org_lock`; tras adquirir el candado relee la fila pero no recalcula las marcas. Una petición D7 sin flag y con meta vacía puede usar el estado N/C anterior aunque otra edición haya guardado una meta numérica mientras esperaba.

Referencias: migración 062 líneas 68–71 y 170–173. Reproducir con dos sesiones locales coordinadas y proteger lectura/validación de estado vigente dentro del candado. Esta revisión no ejecutó ese escenario concurrente; no presentarlo como resultado observado.

## Contratos y pase
- **JSON null:** RF-6202 dice que tipos distintos de booleano se rechazan, pero implementación y encargo permiten null explícito. El guardado por lote genera null para claves omitidas. Resolver la discrepancia y probar ausencia/false/true/null individualmente y en lote; no romper clientes previos por endurecer la validación sin adaptar el lote.
- **Sesiones antiguas:** la RPC conserva compatibilidad con claves omitidas, pero el formulario publicado exige metas numéricas al editar una tarea N/C y el porcentaje antiguo por canal incluye esos resultados. Documentar actualización/recarga de clientes antes de usar N/C; la compatibilidad del backend no demuestra compatibilidad completa de la PWA antigua.
- **Cobros:** la spec afirma que verificación excluye N/C automáticamente, pero el filtro histórico admite meta O resultado. Una tarea N/C con compartidas registradas puede aparecer. Aclarar el comportamiento esperado y corregir documentación o prueba según la decisión.
- **D6 y texto:** siguen pendientes de validación con ventas según la spec. El detalle de etiqueta «(opcional)» es menor y no es el bloqueo principal.
- **Reversión:** los comentarios de la migración restauran funciones y eliminan marcas; si ya existen tareas N/C, se pierde esa distinción. Preparar respaldo por ID y un procedimiento revisado antes de depender de ese rollback.

## Producción: consulta efectuada en modo de solo lectura
Se usó Supabase CLI con `--remote --read-only`, consultando metadatos, funciones y versiones; sin datos personales ni cambios.
- Los cuerpos de `org_upsert`, `org_save_many`, `org_copy_day_v2`, `org_list`, `goals_for_day` y `_calendar_rows` coinciden, tras quitar espacios externos, con los antecedentes indicados por la spec.
- Las seis conservan `SECURITY DEFINER` y `search_path` vacío en producción.
- Columnas `goal_na` y `share_goal_na`: ausentes.
- Migraciones recientes registradas: `20261210000100`, `20261210000200`, `20261210000300`. La 062 no está registrada.

El cotejo es válido para el momento de la revisión. Repetirlo si producción o main cambian antes del pase.

## Siguiente trabajo
1. Convertir R1 en prueba de regresión en rojo; separar total y cumplimiento, implementar y repetir pruebas.
2. Reproducir R2 con dos sesiones locales y corregir la lectura bajo candado si se confirma.
3. Resolver los contratos de null, Cobros y sesiones antiguas; concretar el pase/reversión y la validación D6.
4. QA independiente del diff corregido y recorrido de navegador de la tarjeta y N/C; repetir verificaciones afectadas y controles de cierre del repo.
5. Emitir nuevo veredicto y presentar el pase para autorización explícita. Esta revisión no autoriza producción.

Consumo exacto de esta revisión: no expuesto por las herramientas; se registra como desconocido, no cero.
