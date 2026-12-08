# Spec 056 · Llamadas: clientes en la lista, llamadas hechas y efectivas

**Rama**: `feat/056-llamadas-lista-efectivas` · **Creada**: 2026-12-08 · **Estado**: Implementada 2026-12-08, sin push (pgTAP 40/40, Vitest 783/783, QA navegador 18/18).

**Origen**: observación de ventas del 2026-12-08 sobre el modal «Nueva asignación»: en las llamadas debe haber un espacio
para la cantidad de clientes de la lista asignada y la cantidad de llamadas efectivas que se requieren. Decisiones del
usuario el mismo día: reemplaza la «Meta de captación (contactos)» en las llamadas; las efectivas **siguen sumando** a
Captaciones en Metas y Rendimiento; al registrar el resultado se anotan **llamadas hechas y efectivas**.

## Qué resuelve

Hoy una tarea de llamadas pide «Meta de captación (contactos)» igual que la calle: no se sabe de cuántos clientes era la
lista ni cuántos se llamaron. Con esta spec, quien planifica escribe «Clientes en la lista» y «Llamadas efectivas
requeridas», y la persona registra «Llamadas hechas» y «Llamadas efectivas». Se ve si no llamó a toda la lista o si llamó
y no tuvo efectividad.

## Cómo encaja en el sistema

- **Se reutiliza** `org_assignments.goal` / `result` para las efectivas requeridas / logradas (D1). Metas
  (`goals_for_day`), Rendimiento (`_channel_performance_rows`), avisos (`_data_quality_rows`), cierre del día
  (`org_results_pending`) y calendario **no cambian**.
- **Se agrega**: la marca de catálogo `uses_call_list` (canal y subcanal, como `uses_goal`), y en la tarea
  `call_list` (clientes en la lista) y `calls_made` (llamadas hechas).
- **Se extiende**: `org_upsert`, `org_save_many`, `org_copy_day_v2`, `org_list`, `org_report_result`,
  `org_add_subchannel`, el disparador de `review_version`; pantallas Nueva/Editar asignación, Resultado, tabla de
  Planificación, Excel y Catálogo.
- **No se toca**: compartidas, verificación de Cobros, permisos (053), una tarea por horario (051), horas 24 h (054).

## Decisiones

- **D1 · Efectivas = meta y resultado de siempre.** La llamada efectiva requerida se guarda en `goal` y la lograda en
  `result`. Motivo: el usuario decidió que sigan sumando a Captaciones; así las 614 tareas de llamadas desde el 18/11
  conservan su significado y ningún tablero cambia. Costo aceptado: en Metas, «Captaciones» incluye llamadas efectivas
  (igual que hoy).
- **D2 · Marca de catálogo `uses_call_list`**, no el nombre «Llamadas». Motivo: un renombre no rompe nada y Sistemas la
  activa desde Catálogo. Vale la del subcanal; sin subcanal, la del canal. La migración la prende en el canal
  Tienda › «Llamadas» y en **todos** sus subcanales.
- **D3 · Con la marca, se piden lista y efectivas y no la meta de captación.** Las dos obligatorias, aunque el subcanal
  tenga `uses_goal = false`. Efectivas ≤ lista. Sin la marca, `call_list` queda vacío.
- **D4 · Resultado: hechas y efectivas juntas.** En una tarea con lista, o se escriben las dos o ninguna (vacío = sin
  resultado). Hechas ≤ lista; efectivas ≤ hechas. El cierre del día sigue mirando `goal`/`result`.
- **D5 · Historia intacta.** Las tareas viejas (sin `call_list`) se ven y se registran como antes («Captados»). Editar
  una tarea vieja de un subcanal con marca sí pide la lista.
- **D6 · Copiar día** copia `call_list` junto con la meta; nunca copia resultados.
- **D7 · Las pruebas pgTAP viejas** que usan Llamadas › pedidos con `goal` apagan la marca al empezar (una línea, la
  transacción se deshace). Cambia el entorno de la prueba, no su contrato.

## Vocabulario

- **Clientes en la lista** (`call_list`): cuántos clientes trae la lista que se entrega. 1..9999.
- **Llamadas efectivas requeridas** (`goal`): meta de la tarea. 0..lista.
- **Llamadas hechas** (`calls_made`): a cuántos de la lista llamó. 0..lista.
- **Llamadas efectivas** (`result`): llamadas que cumplieron (definición por validar con ventas). 0..hechas.

## Historias

### H1 · Planificar una tarea de llamadas (P1)

1. **Dado** un subcanal con marca, **cuando** se marca en «Nueva asignación», **entonces** aparecen «Clientes en la
   lista *» y «Llamadas efectivas requeridas *» y **no** «Meta de captación (contactos)».
2. **Dado** lista 80 y efectivas 20, **cuando** se guarda, **entonces** la tarea queda con `call_list = 80`, `goal = 20`.
3. Lista vacía → `invalid_input` / `call_list`, mensaje «Escribe cuántos clientes tiene la lista.»
4. Efectivas 90 con lista 80 → `invalid_input` / `goal_over_list`, mensaje «Las llamadas efectivas requeridas no pueden
   superar los clientes de la lista.»
5. Efectivas vacías → `invalid_input` / `goal` (mensaje de hoy).
6. Subcanal sin marca (o canal sin subcanal sin marca) con `call_list` en el pedido → se guarda con `call_list` vacío.
7. Varios subcanales marcados a la vez (`org_save_many`): cada uno guarda su lista y sus efectivas.
8. Permisos: los de la 053 sin cambios (quien no planifica → `forbidden`).

### H2 · Registrar el resultado (P1)

1. **Dado** una tarea con lista 80 y meta 20, **cuando** se abre «Resultado», **entonces** pide «Llamadas hechas»
   (ayuda «Lista: 80») y «Llamadas efectivas» (ayuda «Meta: 20»), y no «Captados».
2. Hechas 60 y efectivas 18 → se guardan `calls_made = 60`, `result = 18`, «Registrado por».
3. Solo una de las dos → `invalid_input` / `calls_made`, «Escribe las llamadas hechas y las efectivas.»
4. Hechas 90 con lista 80 → `invalid_input` / `calls_over_list`, «Las llamadas hechas no pueden superar los clientes de
   la lista.»
5. Efectivas 70 con hechas 60 → `invalid_input` / `result_over_calls`, «Las llamadas efectivas no pueden superar las
   llamadas hechas.»
6. Las dos vacías → vuelve a «sin resultado» (`calls_made` y `result` vacíos).
7. Tarea sin lista (vieja o de calle) → `p_calls_made` se ignora y queda vacío; todo como antes.
8. `result_locked`, día pasado y permisos: igual que la 039/053.

### H3 · Ver y exportar (P2)

1. Tabla de Planificación (y tarjeta del celular): columna de metas «Lista 80 · Efect. 20»; resultado
   «Efectivas 18 de 20 · 90%» y debajo «Hechas 60 de 80».
2. Excel: columnas «Clientes en lista» y «Llamadas hechas» después de «Resul.».
3. Metas y Rendimiento: sin cambios (las efectivas suman como captados).

### H4 · Catálogo (P2)

1. Sistemas ve la casilla «Lista de llamadas» en canales y subcanales; un subcanal nuevo empieza con la del canal.
2. «+ Agregar otro…» desde la asignación (`org_add_subchannel`) hereda la marca del canal.

### H5 · Copiar día y revisión (P2)

1. Copiar día copia `call_list` y `goal` de las tareas con marca; no copia `calls_made` ni `result`.
2. Cambiar `call_list` o `calls_made` sube `review_version` (la revisión vuelve a pedir visto, como con la meta).

## Requisitos

- **RF-01**: `org_channels.uses_call_list boolean not null default false`; `org_subchannels.uses_call_list boolean not
  null default false`. La migración prende ambos en Tienda › «Llamadas» y todos sus subcanales.
- **RF-02**: `org_assignments.call_list smallint` (null o 1..9999) y `calls_made smallint` (null o 0..9999).
- **RF-03**: `org_call_list_flag(p_channel smallint, p_sub smallint) returns boolean`, interna (sin `execute` para
  `authenticated`): la del subcanal si hay; si no, la del canal.
- **RF-04**: `org_upsert` aplica D3 (detalles `call_list`, `goal`, `goal_over_list`); `org_save_many` pasa `call_list`
  por ítem.
- **RF-05**: `org_report_result(p_id uuid, p_result integer, p_share_result integer, p_done boolean, p_notes text,
  p_calls_made integer default null) returns void` reemplaza la de 5 parámetros (se borra) y aplica D4.
- **RF-06**: `org_list` devuelve por fila `call_list`, `calls_made` y `uses_call_list` (efectiva).
- **RF-07**: `org_copy_day_v2` (D6), `org_add_subchannel` (H4.2) y `org_review_version()` (H5.2).
- **RF-08**: lógica pura en `src/features/organization/callList.ts`, con pruebas:
  `usesCallList(cat, channelId, subchannelId?)`, `callGoalError(list, goal)`, `callResultError(list, made, effective)`,
  `isCallTask(a)`, `callText(a)`, `callScore(a)`.

## Criterios de éxito

- Cada escenario tiene prueba de base (`supabase/tests/call_list_056_test.sql`), de lógica
  (`tests/unit/callList056.test.ts`) o QA en el navegador (H1.1, H2.1, H3, H4.1, 360 px).
- Planificar una tarea de llamadas sigue tomando lo mismo que hoy: un campo más.
- Ninguna prueba existente deja de pasar (con el ajuste de D7).

## Fuera de alcance (después)

- Adjuntar la lista real de clientes a la tarea.
- Separar llamadas de Captaciones en Metas o Rendimiento.
- Mostrar lista y hechas en Metas, Rendimiento o el calendario.

## Por validar con ventas

- Qué cuenta como «llamada efectiva» (contestó / mostró interés / agendó). El sistema solo guarda el número.
- Si «LLAMADAS DE SISTEMAS» (en «Captación de contactos», solo en producción) también lleva lista: Sistemas lo marca en
  Catálogo.

## Evidencia (2026-12-08)

- `call_list_056_test.sql` 40/40. Batería pgTAP completa: mismos 8 archivos rojos que la línea base de `main`
  (acomodo_tienda_channel, capture_high_interest, day_close, followup, list_prospects, org_catalog, referrals,
  volunteer_outings), ninguno nuevo.
- Vitest 66 archivos / 783 pruebas, `tsc` y lint sin errores.
- QA en el navegador (jefe.ventas y admin): H1.1, H1.2, H1.4, H2.1, H2.2, H2.5, H3.1 (tabla y celular), H3.2 (Excel),
  H4.1 y 360 px: 18/18.

## Nota para Fer

- Migración única: `supabase/migrations/20261208000200_call_list.sql` (después de `20261208000100_daily_sales_overview`).
  Agrega columnas, prende la marca en Tienda › Llamadas y todos sus subcanales, y redefine `org_upsert`,
  `org_save_many`, `org_copy_day_v2`, `org_list`, `org_add_subchannel`, `org_review_version` y `org_report_result`
  (ahora con 6 parámetros; la de 5 se borra). Los cuerpos de partida eran idénticos en producción (hash, 2026-12-08).
- Orden de despliegue: **primero la migración, después la app**. La app nueva manda `p_calls_made`; la base vieja no
  la conoce.
- Sin variables de entorno nuevas. Archivos compartidos: solo `src/features/organization/*`.
- Verificar: Planificación → Tienda › Llamadas pide «Clientes en la lista» y «Llamadas efectivas requeridas».
- Volver atrás: el comentario «Deshacer:» al inicio de la migración y `codex/vigentes.sql`.
- Riesgo: las 22 pgTAP viejas con Llamadas apagan la marca al empezar (D7).
