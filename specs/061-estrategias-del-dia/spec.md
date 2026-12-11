# Spec 061 · Estrategias del día en el Panel

- Estado: implementada en local 2026-12-10 (QA en verde; falta subir a producción). Aprobada por el usuario el 2026-12-10 (plan y prototipo
  https://claude.ai/artifact/MABUJ6QcC7rGWAbHan5KMZ).
- Depende de: 060 (`scoped_branches`, ventas cargadas oficiales), 047 (regla de tarea hecha), 059 (medio obligatorio).

## Por qué

La gerencia (Maya) quiere ver en el Panel, con todas las sucursales, **qué estrategias se usaron en el día** (según la
Planificación) y **cuáles resultaron en ventas** (según el medio que la sucursal eligió al cargar las ventas). Hoy los
dos catálogos no se tocan: Planificación usa Estrategia › Canal (`org_strategies`/`org_channels`) y las ventas usan
medios (`channels`).

## Decisiones

- **D1 · Equivalencia medio → canal de Planificación** guardada en una columna nueva `channels.org_channel_id`
  (muchos medios pueden apuntar al mismo canal; un medio, a uno solo o a ninguno). Carga inicial por nombre:

  | Medio (`channels`) | Canal de Planificación |
  |---|---|
  | Negociación | Calle › Negociación |
  | Activación | Calle › Activación |
  | Volanteo | Calle › Volantes |
  | Freelance o personal | Tienda › Freelancers |
  | Tienda | Tienda › Atención en tienda y venta |
  | Facebook, Messenger, WhatsApp, TikTok, Marketplace | Tienda › RRSS-Mensajería |
  | Clientes del sistema, Convenio, Visita | (ninguno) |

  **Por decidir con el usuario:** si «Clientes del sistema» va con Tienda › Llamadas o con Tienda › Seguimiento de
  contactos de la app. Mientras tanto queda sin canal y aparece en «Medios sin estrategia». Cambiarlo es un `update`
  de una línea.
- **D2 · Atribución por medio**: las ventas de una estrategia son las ventas cargadas del día cuyo medio apunta a uno
  de sus canales. Una venta de hoy puede venir de captados de días anteriores; la tarjeta lo dice.
- **D3 · Tarea hecha = regla de la 047/039**: tiene número (`result` o `share_result`) o `done = true`.
- **D4 · Solo hoy y ayer** en esta etapa (lo que pidió la gerencia: «en el día»).
- **D5 · Canales sin medio ni números** (Tareas administrativas, Kardex, Acomodo…) se agrupan en una sola línea
  «Tareas de apoyo · N canales» para no llenar la tarjeta.

## Base de datos

Migración `supabase/migrations/20261210000300_strategy_day.sql`.

- **RF-6101** · `alter table public.channels add column org_channel_id smallint references public.org_channels(id)
  on delete set null`, con índice, y la carga de D1 por nombre de estrategia + canal y nombre de medio (si un nombre
  no existe, no falla: queda nulo).
- **RF-6102** · Función nueva `public.strategy_day(p_day date default null, p_branch smallint default null)
  returns jsonb`, `stable security definer`, `search_path = ''`, solo `authenticated`:
  - Permisos: `app_is_active()` e `is_manager()`; si no → `forbidden`. Alcance con `public.scoped_branches(p_branch)`
    (060): jefa sin sucursal = todas las suyas; ajena → `forbidden`.
  - `p_day` nulo = hoy en `America/La_Paz`. Si `p_day` es posterior a hoy → `invalid_input`.
  - Por cada canal de Planificación (`org_channels`) en el alcance y el día (`org_assignments.work_date = p_day`,
    `branch_id` en el alcance):
    - `tasks` = cantidad de tareas; `done` = tareas hechas (D3);
    - `captures` = suma de `result` de las tareas con `result` no nulo; `null` si ninguna tiene número;
    - `media` = medios activos con `org_channel_id` = el canal: `[{"id":28,"name":"Tienda"}]`, orden `sort, name`;
    - `sales` = suma de `daily_sales_channels.units` del día y alcance de esos medios; `null` si `media` está vacío.
  - Qué canal sale como fila (en `strategies[].channels`):
    1. tiene medios **y** (`tasks > 0` o `sales > 0`), o
    2. no tiene medios **y** `captures` no es nulo.
    Los demás canales con `tasks > 0` suman a `support`.
  - Devuelve:
    ```json
    {"day":"2026-12-10",
     "strategies":[{"id":1,"name":"Calle","channels":[
        {"id":3,"name":"Negociación","tasks":23,"done":20,"captures":160,
         "media":[{"id":3,"name":"Negociación"}],"sales":4}]}],
     "support":{"channels":6,"tasks":183},
     "unmapped":[{"id":26,"name":"Clientes del sistema","units":44}],
     "sales_total":61,"with_channel":58}
    ```
    - `strategies` en orden `org_strategies.sort`, canales por `org_channels.sort`; sin estrategias vacías.
    - `unmapped` = medios **sin** `org_channel_id` con ventas del día y alcance (`units > 0`), orden `units desc, name`.
    - `sales_total` = suma de `daily_sales.units` del día y alcance; `with_channel` = suma de
      `daily_sales_channels.units` del día y alcance.

## Pantalla (`src/features/dashboard/`)

- **H1 · Tarjeta «Estrategias del día»** en el Panel, después de «Ventas por medio» (060). Usa la sucursal elegida en
  el Panel (con «Todas…» consulta sin sucursal). No usa el período del Panel: tiene su propio selector **Hoy / Ayer ·
  dd/mm** (botones; Hoy al abrir).
  - Subtítulo: «Qué se hizo según la Planificación y cuántas ventas cargadas trajo el medio de cada estrategia».
  - Una tabla por estrategia con encabezado en mayúsculas (CALLE, TIENDA) y columnas **Canal · Tareas · Captados ·
    Ventas**. Tareas se muestra «hechas de total» (ej. «20 de 23»). Captados o Ventas nulos = «—».
  - En computadora (≥ 1024 px) suma la columna **Medio que suma** con los nombres de `media` separados por coma.
  - Si `support.channels > 0`: fila final gris «Tareas de apoyo · N canales» con sus tareas.
  - Si `unmapped` tiene filas: «Medios sin estrategia: Convenio 1 · Clientes del sistema 44».
  - Nota final chica: «Las ventas se atribuyen por el medio que eligió la sucursal; una venta del día puede venir de
    captados de días anteriores.»
  - Sin tareas ni ventas ese día: «No hay tareas planificadas ni ventas cargadas para este día.»
  - Error: «No se pudo cargar las estrategias del día.»
- **H2** · Celular de 360 px sin desbordes (la tabla puede desplazarse en horizontal dentro de la tarjeta); modo noche
  legible.

## Criterios de aceptación

1. La gerencia ve, para hoy y todas las sucursales, las estrategias con sus canales, tareas hechas/total, captados y
   ventas por medio equivalente.
2. Con «Ayer» ve el día anterior.
3. La jefa ve solo sus sucursales; una ajena da `forbidden`. La encargada, solo la suya.
4. Un canal con medio y ventas pero sin tareas aparece (tareas 0, ventas N).
5. Los canales sin medio y sin captados van a «Tareas de apoyo».
6. Las ventas con medio sin estrategia aparecen en «Medios sin estrategia».
7. En computadora se ve «Medio que suma»; en celular no.
8. Auxiliar, supervisor de campo o volantera: `forbidden`.

## Pruebas

- pgTAP nueva: `supabase/tests/strategy_day_test.sql`.
- Navegador: script de QA de Claude (gerente, jefe.ventas, enc.verdolago; 360 px, 1440 px, modo noche).
