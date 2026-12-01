# Spec 042 · Cada cliente dice de qué tarea vino + alertas de calidad de datos

- Estado: **Implementada en local 2026-12-01** (rama `feat/042-captacion-tarea`, sale de `feat/041-ventas-manuales`;
  sin push). Evidencia: pgTAP `capture_task_test.sql` 26/26 en local **y 26/26 sobre una `submit_capture` reconstruida
  como la de producción** (con «interés alto»; script en el scratchpad de la sesión); batería completa igual que antes
  (solo los 6 archivos que ya fallaban); Vitest 489/489; tsc y eslint limpios; migración reaplicada dos veces;
  `deshacer.sql` probado: deja `submit_capture` con el mismo md5 que antes; navegador 18/18 (volantera, auxiliar,
  sin señal, Panel, 360 px). Pendiente: producción (Fer) y, ~4 semanas después, la spec del tablero de rendimiento.
- Cambios de contrato: `no_task` («Ninguna de estas», visto por Codex); `goals_test.sql` vacía la meta de Verdolago al
  empezar (dependía de datos locales). Diferencia a propósito: Codex sumó «Origen: … · Cambiar» en el formulario.
- Pedido: usuario, 2026-12-01. Objetivo de fondo: medir qué actividad produce ventas (tablero de rendimiento y alertas
  de ventas, spec futura, ~4 semanas después de esta en producción). Esta spec arregla los datos en el origen.
- Diagnóstico de producción (2026-12-01, `RB-union/diagnostico-rendimiento-canales.sql` y
  `RB-union/diagnostico-captados-sin-tarea.sql` v2), desde que existe la Planificación (~17-19/11):
  - 1.135 captados: **24 %** con una sola tarea en el turno, **60 %** con varias (2 a 4+), **16 %** sin tarea (122
    volanteras); 76 tenían tarea ese día en el otro turno.
  - Atribución exacta por persona y turno: 0–4 %. Ventas marcadas por cada 100 captados: de 2,0 (Trinidad) a 25,6
    (Santa Cruz): parece disciplina de marcado, no ventas reales. Tareas con resultado cargado: de 0 % a 96 %.
- Decisiones del usuario (todas las recomendadas): (1) con varias tareas, una viene marcada según el origen y solo se
  cambia si hace falta; (2) sin tarea se registra igual y se avisa; (3) las tres alertas de calidad van acá; (4) la
  tabla origen ↔ canal la arma Claude y **el usuario la revisa con ventas antes de programar** (ver «Tabla origen ↔
  canal»).

## Qué ya existe (se reutiliza)

- Registro: `src/features/capture/CaptureForm.tsx` (origen con `ChannelPicker`), cola offline
  `src/features/sync/db.ts` (`CapturePayload`) y `submit_capture(p jsonb)` (idempotente por `id`).
- **`submit_capture` de producción tiene el bloque «interés alto» que la base local no tiene: se cambia SOLO con
  parches de texto** (`pg_temp.patch_function`, modelo `20261127000300_freelance_sale.sql`).
- Turno: `public.shift_for(ts)` en la base y `shiftFor(date)` en `src/lib/dates.ts` (mismo corte, `settings.shift_cutoff`).
- Tareas: `org_assignments` (`profile_id` dueña; `flyer_ids` volanteras que acompañan, spec 006; `work_date`, `shift`,
  `channel_id`, `subchannel_id`, `place`).
- Catálogos offline: `useCatalogs.ts` (cache en `localStorage`).
- Ventas a mano: `daily_sales` (spec 041). Fecha de inicio de reglas: patrón `org_day_close_since()` (spec 032).
- Panel: `src/features/dashboard/DashboardPage.tsx` (tarjetas `Card`).

## Historias

**H1 · Una sola tarea: se vincula sola**
1. La volantera que va en una sola tarea de Volantes esta mañana registra un cliente: no ve ninguna pregunta nueva; el
   cliente queda vinculado a esa tarea.

**H2 · Varias tareas: una ya marcada**
1. La auxiliar con Volantes, Llamadas y RRSS-Mensajería esta mañana registra con origen «Volanteo»: ve «¿De qué tarea
   vino?» con sus tareas del turno como botones y **Volantes ya marcada**. Guarda sin tocar nada.
2. Si cambia el origen a «Messenger», la marcada pasa a RRSS-Mensajería (si nadie la tocó a mano).
3. Si el origen no corresponde a ninguna de sus tareas, ninguna viene marcada y elige una, o «Ninguna de estas».
4. Elegir la tarea es obligatorio para guardar cuando hay varias (aunque sea «Ninguna de estas»): un toque.

**H3 · Sin tarea en el turno o en el día**
1. Sin tarea en el turno pero con tareas en el otro turno del día: se ofrecen esas (mismas reglas de H1/H2).
2. Sin tareas en el día: se registra como antes, sin pregunta; queda «sin tarea». Nunca se bloquea.

**H4 · Sin señal**
1. Las tareas de hoy se guardan en el celular al abrir «Registrar» con señal; sin señal se usan las guardadas (solo si
   son de hoy). Sin tareas guardadas de hoy, registra como «sin tarea» y el servidor intenta vincular al sincronizar
   (H5).

**H5 · El servidor completa o corrige**
1. Si llega `assignment_id` válido (tarea de esa persona como dueña o volantera, de la misma sucursal y del día de la
   captación en La Paz), se guarda.
2. Si no llega o no es válido, el servidor aplica la misma regla: tareas del turno (o del día si no hay en el turno);
   una sola → esa; varias → la única que corresponda al origen; si no, null. La captación nunca falla por la tarea.

**H6 · Alertas de calidad en el Panel** (encargada: su sucursal; jefe de ventas: las suyas; gerente/Sistemas: todas)
1. 🔴 Ventas sin marcar: «VERDOLAGO cargó 60 ventas a mano y solo 4 están marcadas en clientes (últimos 7 días).»
2. 🟠 Tareas sin resultado: «TRINIDAD: 86 % de las tareas con meta sin resultado (últimos 7 días).»
3. 🟠 Registran sin tarea: «Nataly Guachalla (COBIJA) registró 15 clientes sin estar en ninguna tarea. Agrégala en la
   Planificación.»
4. Sin nada que avisar: «Datos al día ✓».

## Requisitos

### Base — migración `20261201000400_capture_task.sql`

- **RF-01** `alter table public.prospects add column if not exists assignment_id uuid references
  public.org_assignments(id) on delete set null;` + índice parcial `where assignment_id is not null`.
- **RF-02** Tabla `public.channel_org_map (channel_id smallint references public.channels(id), org_channel_id smallint
  references public.org_channels(id), primary key (channel_id, org_channel_id))`, RLS activada con política de
  lectura para `authenticated` (es catálogo, viaja al celular). Carga **por nombre** (los ids pueden diferir en
  producción) desde la tabla de abajo; idempotente (`on conflict do nothing`).
- **RF-03** `public.capture_task_since() returns date` (inmutable en la migración: la fecha en que se aplica; las
  pruebas la reemplazan). Las alertas «sin tarea» solo cuentan captaciones desde esa fecha.
- **RF-04** `public.my_tasks_today() returns jsonb`: tareas de hoy (La Paz) donde `profile_id = auth.uid()` o
  `auth.uid() = any(flyer_ids)`; para cualquier perfil activo. Cada una: `id`, `shift`, `start_time`, `end_time`,
  `strategy` (nombre), `org_channel_id`, `channel` (nombre), `subchannel` (nombre o null), `place`. Ordenadas por turno
  y hora. Además `day` (la fecha).
- **RF-05** `public._capture_task(p_uid uuid, p_branch smallint, p_client timestamptz, p_channel smallint, p_wanted
  uuid) returns uuid` (interna): devuelve `p_wanted` si es válida (H5.1); si no, la regla H5.2. Día = `(p_client at
  time zone 'America/La_Paz')::date`; turno = `public.shift_for(p_client)`.
- **RF-06** `submit_capture`: con **parches de texto** (no reescribir): calcula `v_task :=
  public._capture_task(v_uid, v_branch, v_client, <canal del payload>, nullif(p ->> 'assignment_id', '')::uuid)`
  (un `assignment_id` mal formado cuenta como null, no da error) y lo inserta en `assignment_id`. Si el payload trae
  `no_task: true` («Ninguna de estas»), `v_task` es null sin inferir nada (corrección del paso 1, visto por Codex).
  Idempotencia igual.
- **RF-07** `public.data_quality_alerts(p_from date, p_to date, p_branch smallint default null) returns jsonb`:
  `is_manager()` y `scoped_branch(p_branch)` como `monthly_goals_progress`. Por sucursal activa del alcance:
  `branch_id`, `branch_name`, `manual_sales` (suma `daily_sales.units` en el rango), `marked_sales` (prospectos activos
  con `sold_at` en el rango, La Paz), `tasks_with_goal` y `tasks_with_result` (tareas con `goal` no null y
  `work_date` en el rango y **antes de hoy**; con resultado = `result is not null`), `without_task` (lista
  `profile_id`, `name`, `captures` de captaciones activas en el rango, desde `capture_task_since()`, con
  `assignment_id` null, agrupadas por quien registró, de mayor a menor).

### App

- **RF-08** `src/features/capture/taskPick.ts` (pruebas `tests/unit/taskPick.test.ts`):
  - `type TaskOption = { id: string; shift: Shift; org_channel_id: number; channel: string; subchannel: string | null;
    place: string | null; start_time: string | null }`;
  - `pickTask(tasks: TaskOption[], shift: Shift, originChannelId: number | null, map: Record<number, number[]>):
    { mode: 'none' | 'auto' | 'choose'; options: TaskOption[]; preselected: string | null }`
    (H1–H3: pool = las del turno; si no hay, las del día; 0 → `none`; 1 → `auto` con esa; varias → `choose` con
    `preselected` = la única cuyo `org_channel_id` está en `map[origen]`, si no null);
  - `taskLabel(t: TaskOption): string` → «Volantes · Volanteras semáforos · Plaza principal» (omite lo null).
- **RF-09** Hook `useMyTasks()` en `src/features/capture/`: llama `my_tasks_today` con señal y guarda en
  `localStorage` (clave por usuario); sin señal usa lo guardado solo si `day` es hoy. El mapa origen → canales viaja con
  los catálogos (`useCatalogs`, clave nueva `captacion.catalogs.v6` con `channel_org_map`; v5 de respaldo sin mapa).
- **RF-10** `CaptureForm`: debajo del origen, si `pickTask` da `choose`: grupo «¿De qué tarea vino?» (botones con
  `taskLabel`, `aria-pressed`, más «Ninguna de estas»), con `preselected` marcada; si el origen cambia y la persona no
  tocó la elección, se recalcula. Obligatorio elegir para guardar en `choose`. En `auto` no se muestra nada (se manda
  esa). El payload suma `assignment_id?: string` y `no_task?: boolean` (`CapturePayload`): con «Ninguna de estas» manda
  `no_task: true` y sin `assignment_id`; con `none` no manda ninguno de los dos (el servidor intenta vincular).
- **RF-11** `src/features/dashboard/qualityAlerts.ts` (pruebas `tests/unit/qualityAlerts.test.ts`):
  `qualityAlerts(rows: QualityRow[]): { kind: 'unmarked_sales' | 'missing_results' | 'no_task'; severity: 'high' |
  'medium'; text: string }[]` con umbrales: ventas sin marcar si `manual_sales >= 5` y `marked_sales < manual_sales *
  0.5` (high); tareas sin resultado si `tasks_with_goal >= 5` y pendientes > 30 % (medium, % redondeado); sin tarea por
  persona con `captures >= 5` (medium). Textos exactos de H6. Orden: high primero, luego por sucursal.
- **RF-12** Panel: tarjeta «Calidad de los datos» (últimos 7 días terminados: de hoy − 7 a ayer) con la lista de
  `qualityAlerts` o «Datos al día ✓». Para quienes ven el Panel.

## Tabla origen ↔ canal (revisada con ventas el 2026-12-01)

Origen al registrar (activo) → canal(es) de la Planificación. Solo sirve para **marcar de entrada** una tarea cuando
la persona tiene varias; siempre se puede cambiar.

| Origen al registrar | Canal de la Planificación | Duda para ventas |
|---|---|---|
| Volanteo | Calle › Volantes | |
| Activación | Calle › Activación | |
| Negociación | Calle › Negociación | |
| Convenio | Calle › Negociación | Ventas: los convenios salen de las negociaciones |
| Visita | Tienda › Atención en tienda y venta | Ventas: es el cliente que va a la tienda |
| Freelance | Tienda › Freelancers | |
| Marketplace | Tienda › RRSS-Mensajería | |
| Messenger | Tienda › RRSS-Mensajería | |
| WhatsApp | Tienda › RRSS-Mensajería · Tienda › Compartidas y estados | Ventas: viene de ambos |
| TikTok | Tienda › Comentarios · Tienda › RRSS-Mensajería | |
| Facebook | Tienda › Comentarios · Tienda › RRSS-Mensajería | |
| Clientes del sistema | Tienda › Llamadas | |
| Tienda | Tienda › Atención en tienda y venta · Tienda › Captación de contactos | |

Sin origen correspondiente (no marcan nada de entrada): Acomodo de tienda, Creación de contenido, Kardex, Tareas
administrativas, Referidos, Seguimiento de contactos de la app. Los orígenes inactivos no se cargan.

## Decisiones

- **D1** La tarea se elige en el celular (rápido y offline) y el servidor la valida y completa: así funciona con apps
  viejas y sin caché.
- **D2** «Ninguna de estas» existe para no forzar una tarea falsa; la alerta «sin tarea» la hace visible.
- **D3** Las alertas «sin tarea» cuentan desde `capture_task_since()` para no acusar lo anterior a esta spec.
- **D4** Rango de alertas: 7 días terminados (sin hoy, que está a medias).
- **D5** Fuera de alcance: que el resultado de la tarea se cuente solo con los clientes vinculados; tablero de
  rendimiento y alertas de ventas (spec futura).

## Por validar con ventas

- Umbrales de las alertas (50 % de ventas marcadas, 30 % de tareas sin resultado, 5 clientes sin tarea).

## Nota para Fer

- Va después de las migraciones de la spec 041. Migración `20261201000400_capture_task.sql`: parche de texto a
  `submit_capture` (producción tiene el bloque «interés alto»; precheck md5 de `submit_capture`). `capture_task_since()`
  queda con la fecha de aplicación. Deshacer: `specs/042-captacion-tarea/deshacer.sql` (probado).
- Archivos de app: `src/features/capture/*` (nuevos `taskPick.ts`, `useMyTasks.ts`; `CaptureForm.tsx`, `useCatalogs.ts`
  con caché `v6`), `src/features/sync/db.ts`, `src/features/dashboard/*` (nuevo `qualityAlerts.ts`). Sin variables de
  entorno nuevas. Tras publicar, los celulares bajan el mapa origen ↔ canal al abrir la app con señal.
