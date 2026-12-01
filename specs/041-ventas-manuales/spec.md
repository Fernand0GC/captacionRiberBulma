# Spec 041 · Ventas del día cargadas a mano (mañana y tarde) en Metas

- Estado: **Implementada en local 2026-12-01, pasos 1, 2 y 3** (rama `feat/041-ventas-manuales`, sin push).
  Evidencia: pgTAP `daily_sales_test.sql` 33/33, `daily_sales_order_test.sql` 20/20, `sales_goals_test.sql` 20/20 y
  metas 68/68 (batería completa: solo los 6 archivos que ya fallaban antes); Vitest 476/476; tsc y eslint limpios;
  migraciones reaplicadas dos veces; navegador paso 1 20/20, paso 2 23/23 (regresión incluida) y paso 3 14/14.
  Pendiente: prueba del usuario, validar con ventas y publicar (Fer).
- Cambio de contrato en el paso 2: `daily_sales_test.sql` cargaba la tarde de ayer sin mañana; con RF-12 eso es
  `shift_order`, así que ahora carga la mañana (misma cantidad).
- Pedido: usuario, 2026-12-01. Decisiones A–E aprobadas el mismo día.
- Origen: la encargada hoy reporta por WhatsApp con este formato:

```
VENTAS DE LA MAÑANA: 20
CELULARES CREDITO: 8
CELULARES AL CONTADO: 0
ELECTRODOMESTICOS CREDITO: 10
ELECTRODOMESTICOS AL CONTADO: 0
ELECTRO MENOR CREDITO: 1
ELECTRO MENOR AL CONTADO: 1
```

## Qué ya existe (se reutiliza, no se rehace)

- `/metas` (`src/features/goals/GoalsPage.tsx`): píldoras **Diarias | Mensuales**, selector de sucursal para quien ve varias.
- Mensuales: `monthly_goals` (meta por sucursal, línea y mes) y `monthly_goals_progress(p_month, p_branch)`, que hoy
  cuenta como «Vendidas» los clientes captados que llegaron a la etapa venta (`stage_events`).
- Líneas: enum `product_line` = `phones`, `appliances`. `products.line` es una columna generada (celulares → phones;
  todo lo demás → appliances) y **no cambia** con esta spec.
- Permisos: `manages_branch(b)`, `app_role()`, `app_branch()`, `scoped_branch()`.
- Estilo de pestañas: `worktrees/seguimiento-marketing/src/app/(app)/marketing/estrategias/pestanas.tsx`
  (raya inferior, flechas del teclado).

## Historias

### H1 · La encargada carga la venta de la mañana y la de la tarde
Escenarios:
1. `enc.verdolago` entra a Metas: ve pestañas **Ventas del día | Diarias | Mensuales**, con «Ventas del día» abierta.
2. En «Mañana» escribe Celulares crédito 8, Electrodomésticos crédito 10, Electro menor crédito 1 y contado 1; ve
   «Ventas de la mañana: 20» mientras escribe, antes de guardar; guarda.
3. En «Tarde» carga **solo lo vendido en la tarde** (por ejemplo 5); el sistema suma.
4. «Total del día» muestra por línea crédito, contado y total, la fila Total (25) y «Mañana 20 · Tarde 5».
5. «Acumulado del mes» muestra por línea lo cargado desde el día 1 hasta el día elegido.

### H2 · Solo el mismo día para la encargada y el supervisor
1. El mismo día, la encargada y el supervisor de esa sucursal corrigen la mañana o la tarde, o la quitan.
2. Al día siguiente, el día anterior se ve **solo lectura** con el aviso «Este día ya cerró. Solo el jefe de ventas o
   gerencia puede corregirlo.» Si llaman a la base igual, reciben `day_closed`.
3. Jefe de ventas (sus sucursales), gerente y Sistemas cargan o corrigen cualquier día pasado o de hoy.
4. Nadie carga días futuros (`invalid_input`, detalle `day`).
5. Cada turno muestra «Cargado por X» y, si lo cambió otra persona, «Cargado por X · corregido por Y».

### H3 · Lo cargado se refleja en Mensuales
1. Mensuales muestra 3 líneas: CELULARES, ELECTRODOMÉSTICOS, ELECTRO MENOR, cada una con su meta.
2. «Vendidas» = suma de lo cargado a mano en el mes (crédito + contado), con columnas Crédito y Contado.
3. Saldo, Avance y Obj. por día se calculan con lo cargado a mano.
4. Columna «Del sistema»: el conteo automático de antes (clientes captados que llegaron a venta), como referencia.

### H4 · El supervisor entra a Metas
1. `sup.verdolago` ve «Metas» en su menú; adentro ve **solo** «Ventas del día» de su sucursal (Diarias y Mensuales
   siguen siendo de encargado para arriba).

## Requisitos

### Base

- **RF-01** Migración `20261201000100_small_appliances_line.sql`: `alter type public.product_line add value if not
  exists 'small_appliances';` (archivo propio: un valor nuevo de enum no se puede usar en la misma transacción).
- **RF-02** Migración `20261201000200_daily_sales.sql`, tabla `public.daily_sales`:
  `branch_id smallint not null references public.branches(id)`, `day date not null`,
  `shift text not null check (shift in ('morning','afternoon'))`, `line public.product_line not null`,
  `payment text not null check (payment in ('credit','cash'))`, `units integer not null check (units between 0 and 9999)`,
  `created_by uuid not null references public.profiles(id)`, `created_at timestamptz not null default now()`,
  `updated_by uuid not null references public.profiles(id)`, `updated_at timestamptz not null default now()`,
  `primary key (branch_id, day, shift, line, payment)`. RLS activada **sin políticas**: solo por RPC.
- **RF-03** `public.daily_sales_save(p_branch smallint, p_day date, p_shift text, p_units jsonb) returns void`,
  `security definer`, `search_path = ''`, solo `authenticated`.
  - Claves de `p_units`: `phones_credit`, `phones_cash`, `appliances_credit`, `appliances_cash`,
    `small_appliances_credit`, `small_appliances_cash`. Falta o `null` = 0. Clave desconocida, número no entero,
    negativo o > 9999 → `invalid_input` detalle `units`.
  - `p_units` `null` = quitar ese turno (borra sus 6 filas).
  - Orden de controles: (1) sin acceso a la sucursal → `forbidden`; (2) `p_shift` inválido → `invalid_input` detalle
    `shift`; (3) `p_day` > hoy (La Paz) → `invalid_input` detalle `day`; (4) día pasado sin ser jefe de ventas,
    gerente o admin → `day_closed`; (5) unidades.
  - Acceso: `manages_branch(p_branch)` **o** (`app_is_active()` y `app_role() = 'field_supervisor'` y
    `app_branch() = p_branch`).
  - Días pasados: solo `app_role() in ('sales_lead','general_manager','admin')` (con acceso a la sucursal).
  - Guarda las 6 filas (upsert); al actualizar conserva `created_by/created_at` y cambia `updated_by/updated_at`.
- **RF-04** `public.daily_sales_get(p_branch smallint, p_day date) returns jsonb`, mismo acceso que RF-03 para leer
  (cualquier día). Forma:
  ```json
  { "day": "2026-12-01", "branch_id": 5, "can_edit": true,
    "shifts": { "morning": null | { "units": { "phones_credit": 8, "...": 0 }, "total": 20,
                "created_by_name": "…", "created_at": "…", "updated_by_name": "…", "updated_at": "…" },
                "afternoon": null | { … } },
    "month": { "phones": { "credit": 8, "cash": 0 }, "appliances": { … }, "small_appliances": { … } } }
  ```
  `can_edit` aplica la regla de RF-03 a ese día. `month` = suma desde el día 1 del mes de `p_day` hasta `p_day`
  inclusive. `units` trae siempre las 6 claves.
- **RF-05** `monthly_goals_progress(p_month, p_branch)` (mismo nombre, firma y permisos; cuerpo vigente en
  `codex/vigentes.sql`): por fila suma `sales_credit`, `sales_cash` (de `daily_sales` del mes),
  `sales` = `sales_credit + sales_cash`, y `system_sales` = el conteo de antes. `remaining` y `daily_target` usan el
  nuevo `sales`. Aparece la línea `small_appliances` (sale sola de `enum_range`).

### App

- **RF-06** `src/features/goals/sales.ts` (lógica pura, pruebas en `tests/unit/dailySales.test.ts`):
  - `SALES_LINES = ['phones','appliances','small_appliances'] as const`, `type SalesLine`.
  - `SALES_KEYS` (las 6 claves de RF-03, en ese orden), `type SalesKey`, `type SalesUnits = Record<SalesKey, number>`.
  - `salesKey(line: SalesLine, payment: 'credit' | 'cash'): SalesKey`.
  - `emptyUnits(): SalesUnits` (todo 0).
  - `unitsTotal(u: SalesUnits | null): number` (null = 0).
  - `dayTotals(morning: SalesUnits | null, afternoon: SalesUnits | null): { lines: Record<SalesLine, { credit: number;
    cash: number; total: number }>; morning: number; afternoon: number; total: number }`.
  - `auditText(s: { created_by_name: string; updated_by_name: string } | null): string | null` →
    `'Cargado por X'` o, si difieren, `'Cargado por X · corregido por Y'`; null sin turno.
  - `SALES_LINE_LABEL = { phones: 'CELULARES', appliances: 'ELECTRODOMÉSTICOS', small_appliances: 'ELECTRO MENOR' }`.
- **RF-07** Pestañas subrayadas (modelo de Seguimiento) en Metas: **Ventas del día | Diarias | Mensuales**, entrada en
  «Ventas del día», `role="tablist"`/`tab`, flechas, raya dorada en la activa.
- **RF-08** Pestaña «Ventas del día»: campo Día (hasta hoy), tarjetas «Mañana» y «Tarde» con una grilla 3 líneas ×
  Crédito/Contado, total del turno en vivo («Ventas de la mañana: 20»), botón «Guardar mañana/tarde» y «Quitar» si ya
  hay datos; tarjeta «Total del día» y tabla «Acumulado del mes». Sin `can_edit`: campos deshabilitados y el aviso de
  H2.2. Mensaje para `day_closed`: «Este día ya cerró. Solo el jefe de ventas o gerencia puede corregirlo.»
- **RF-09** Mensuales: 3 líneas con `SALES_LINE_LABEL`; columnas Línea, Meta, Vendidas, Crédito, Contado, Saldo, Avance,
  Obj. por día, Del sistema.
- **RF-10** Supervisor: «Metas» en su menú; la ruta `/metas` admite `ORG_MANAGE_ROLES`; para `field_supervisor` la
  página muestra solo «Ventas del día» de su sucursal.

## Decisiones

- **D1** Una fila por sucursal, día, turno, línea y forma de pago: suma por línea sin columnas fijas y crece si mañana
  aparece otra línea.
- **D2** «Electro menor» entra como valor del enum `product_line` para reutilizar `monthly_goals` y Mensuales. Los
  productos no cambian: su línea generada sigue siendo phones/appliances (en «Del sistema», electro menor cuenta 0).
- **D3** Error propio `day_closed` en vez de `forbidden`, para que la encargada entienda por qué no puede.
- **D4** El supervisor ve solo «Ventas del día»: las demás funciones de Metas exigen encargado para arriba.
- **D5** Turno vacío ≠ 0: si nadie guardó, el turno sale `null` («Sin cargar»); guardar con todo vacío guarda ceros.
- **D6** La etiqueta «ELECTROS» de Mensuales pasa a «ELECTRODOMÉSTICOS», como en el reporte de las encargadas.
- **D7** Fuera de alcance: la meta diaria de «Ventas» (pestaña Diarias) sigue contando del sistema.

## Paso 2 · Carga en un modal y turno por orden (revisión del usuario, 2026-12-01)

El usuario vio la pantalla del paso 1: «no me gusta así eso de meter, debería ser un modal y cerrarse; lo mismo la
tarde; y todo tiene que cuadrar». Luego: que sea a prueba de errores **sin que la encargada elija** mañana o tarde.
Decidió **no** agregar «Copiar para WhatsApp» y no pedir el total escrito a mano.

Reemplaza RF-08 (los campos siempre abiertos). El resto del paso 1 sigue igual.

### Historias

**H5 · Un solo botón y el turno lo decide el orden**
1. Sin nada cargado en el día, el botón **«Registrar ventas»** abre el modal «Ventas de la MAÑANA · dd/mm/aaaa ·
   SUCURSAL».
2. Con la mañana cargada, el mismo botón abre «Ventas de la TARDE · …».
3. Con los dos cargados, el botón no aparece.
4. La base rechaza cargar la tarde sin mañana y quitar la mañana si hay tarde (`shift_order`).

**H6 · El modal guarda y se cierra; la pantalla solo lee**
1. El modal tiene las 6 casillas en el orden del reporte (CELULARES CRÉDITO, CELULARES AL CONTADO,
   ELECTRODOMÉSTICOS CRÉDITO, ELECTRODOMÉSTICOS AL CONTADO, ELECTRO MENOR CRÉDITO, ELECTRO MENOR AL CONTADO), el total
   en vivo («VENTAS DE LA MAÑANA: 20»), «Guardar» y «Cancelar». Vacío = 0.
2. «Guardar» guarda y **cierra**; si la base rechaza, el mensaje se ve dentro del modal y no se cierra.
3. Las tarjetas Mañana y Tarde muestran **solo lo guardado** con el formato del reporte (título con total y las 6
   líneas), o «Sin cargar». Debajo, «Cargado por … · corregido por …».
4. Cada tarjeta cargada tiene **«Corregir»** (si `can_edit`), que abre el modal de ese turno con lo guardado.
5. En el modal de corrección del último turno cargado hay **«Quitar este reporte»** (con confirmación).

**H7 · Día completo de una vez**
1. En el modal de la mañana nueva hay una casilla «Es el día completo (no habrá reporte de la tarde)».
2. Marcada: se guarda la mañana con lo escrito y la tarde en 0, las dos marcadas `full_day`; la tarjeta Tarde dice
   «Incluida en la mañana (día completo)» y el botón «Registrar ventas» ya no aparece.
3. Si después se corrige la tarde con números o se quita, el día deja de ser «día completo».

**H8 · Todo cuadra**
1. Mañana + Tarde = Total del día, por línea y por forma de pago.
2. Suma de los días del mes = Acumulado del mes.
3. Acumulado del mes (al último día con datos) = «Vendidas», «Crédito» y «Contado» de Mensuales.

### Requisitos

- **RF-11** (se edita `20261201000200_daily_sales.sql`, que aún no está en producción; debe seguir siendo
  idempotente): columna `full_day boolean not null default false` en `daily_sales`
  (`add column if not exists`).
- **RF-12** `daily_sales_save`: después de los controles de RF-03, `shift_order` si (a) `p_shift = 'afternoon'` y la
  mañana de ese día no tiene filas, o (b) `p_shift = 'morning'`, `p_units is null` y la tarde tiene filas.
  Guardar o quitar la tarde pone `full_day = false` en las filas del día. Guardar la mañana no cambia `full_day`.
- **RF-13** `public.daily_sales_save_full_day(p_branch smallint, p_day date, p_units jsonb) returns void`: mismos
  controles que RF-03 (con `p_shift` = mañana; `p_units` obligatorio, null → `invalid_input` detalle `units`);
  `shift_order` si la mañana o la tarde ya tienen filas; guarda la mañana con `p_units` y la tarde en 0, todo con
  `full_day = true`, en una sola llamada.
- **RF-14** `daily_sales_get`: cada turno cargado suma `'full_day'` (boolean).
- **RF-15** `src/features/goals/sales.ts` suma:
  - `type Shift = 'morning' | 'afternoon'`;
  - `nextShift(s: { morning: unknown | null; afternoon: unknown | null }): Shift | null`;
  - `removableShift(s: { morning: unknown | null; afternoon: unknown | null }): Shift | null` (la tarde si está; si
    no, la mañana si está; si no, null);
  - `shiftReport(shift: Shift, u: SalesUnits): { title: string; total: number; rows: { key: SalesKey; label: string;
    value: number }[] }` con `title` = `'VENTAS DE LA MAÑANA'` / `'VENTAS DE LA TARDE'` y etiquetas
    `'CELULARES CRÉDITO'`, `'CELULARES AL CONTADO'`, … en el orden de `SALES_KEYS`.
- **RF-16** Mensaje de `shift_order`: «Primero va el reporte de la mañana y después el de la tarde.»

### Decisiones

- **D8** El turno lo decide el orden, no la hora: con un corte por hora, la mañana cargada tarde caería en la tarde
  sin aviso.
- **D9** El orden lo controla también la base, no solo la pantalla.
- **D10** Sin «Copiar para WhatsApp» ni total escrito a mano (decisión del usuario).

## Paso 3 · La meta de ventas la pone gerencia; meta del día y % de avance (2026-12-01)

Pedido (ventas, vía el usuario): «gerente ingresa meta y encargado de sucursal ingresa sus ventas diarias
manualmente; agregar meta del día y porcentaje de ventas al final». Decisiones aprobadas por el usuario: (1) la meta de
ventas la ponen **gerente, jefe de ventas y Sistemas**; la encargada ya no; (2) solo las metas de **ventas** (Ventas
diaria —base y ajuste de un día— y las mensuales por línea); Captaciones, Contactos y Clientes potenciales las sigue
poniendo la encargada; (3) la meta del día es **un solo número total**. Reemplaza D7.

### Historias

**H9 · Solo gerencia pone la meta de ventas**
1. Encargada en Diarias: el campo «Ventas» de «Meta base» y de «Ajustar un día» está deshabilitado con la nota
   «La pone gerencia»; los demás campos los sigue editando. En Mensuales, la columna Meta es solo lectura para ella.
2. Si la encargada guarda la base o un ajuste, la meta de Ventas **no cambia** (la base guarda lo que ya había; un
   ajuste nuevo toma la Ventas de la base; uno existente conserva la suya).
3. La encargada no puede quitar un ajuste cuya meta de Ventas difiere de la base (`forbidden`): quitarlo cambiaría la
   meta que puso gerencia.
4. Gerente, jefe de ventas (sus sucursales) y Sistemas editan todo como hasta ahora.

**H10 · Meta del día y porcentaje en «Ventas del día»**
1. Debajo de «Total del día», un bloque «Meta del día»: Meta, Vendido (mañana + tarde), Avance en % y «Faltan N» o
   «Superada por N».
2. Meta del día = la Ventas del ajuste de ese día si existe; si no, la de la meta base.
3. Sin meta (null o 0): «Sin meta del día», sin porcentaje.
4. Lo ven la encargada, el supervisor y gerencia (solo lectura).

**H11 · Diarias usa lo cargado a mano**
1. En «Hoy» de Diarias, lo logrado de Ventas = mañana + tarde cargadas a mano (antes: conteo del sistema).
2. Cuadra: `goals_for_day.actuals.sales` = total del día de `daily_sales_get`, y su meta = `day_goal`.

### Requisitos

- **RF-17** Migración nueva `20261201000300_sales_goals_management.sql` (cuerpos vigentes en
  `codex/vigentes-paso-3.sql`). Función interna `public._sets_sales_goals() returns boolean` =
  `app_is_active() and app_role() in ('sales_lead','general_manager','admin')`.
- **RF-18** `set_daily_base`: sin `_sets_sales_goals()`, `sales` = el valor guardado (null si no hay fila).
- **RF-19** `set_daily_override`: sin `_sets_sales_goals()`: con `g` no null, `sales` = el del ajuste existente de ese
  día o, si no hay, el de la base; con `g` null y un ajuste cuya `sales` es distinta (`is distinct from`) de la base →
  `forbidden`.
- **RF-20** `set_monthly_goal`: además de `manages_branch`, exige `_sets_sales_goals()` (si no, `forbidden`).
- **RF-21** `goals_for_day`: `actuals.sales` = suma de `daily_sales.units` del día en las sucursales consultadas.
- **RF-22** `daily_sales_get` suma `'day_goal'`: Ventas del ajuste del día si existe, si no la de la base; null si
  ninguna.
- **RF-23** `sales.ts`: `goalProgress(goal: number | null, sold: number): { pct: number; remaining: number; over: number }
  | null` (null si `goal` es null o 0; `pct` redondeado al entero; `remaining = max(goal − sold, 0)`;
  `over = max(sold − goal, 0)`) y `canSetSalesGoals(role: AppRole): boolean`.

### Decisiones

- **D11** La meta de Ventas sigue en `daily_goal_base`/`daily_goal_overrides` (no se crea otra tabla): la base protege
  el campo según el rol, así la pantalla de Diarias no cambia de forma.
- **D12** Si la encargada guarda, la Ventas se conserva en silencio (la pantalla ya no le deja cambiarla) en vez de
  dar error: así no se le rompe guardar Captaciones.
- **D13** La meta diaria y las mensuales por línea son independientes (el usuario lo sabe); sugerir la diaria desde la
  mensual queda para después.
- Cambio de contrato: `goals_test.sql` y `daily_sales_test.sql` ponían la meta mensual como encargada; ahora la pone
  el jefe de ventas (y `goals_test.sql` consulta la sucursal 5 explícitamente).

## Por validar con ventas

- ¿La meta mensual se pone también separada en crédito y contado? (hoy: una por línea).

## Nota para Fer

- Archivos de app: `src/features/goals/*` (nuevos `sales.ts`, `DailySalesTab.tsx`, `styles.ts`), `src/lib/errors.ts`
  (`day_closed`), `src/app/router.tsx` (layout de `/metas` admite supervisor), `src/app/AppShell.tsx` (menú del supervisor).
- Orden: migraciones primero, push después. Sin variables de entorno nuevas.

- Migraciones en orden: `20261201000100_small_appliances_line.sql`, `20261201000200_daily_sales.sql` y
  `20261201000300_sales_goals_management.sql`. Revisión previa: md5 de `monthly_goals_progress`, `goals_for_day`,
  `set_daily_base`, `set_daily_override` y `set_monthly_goal`.
- Deshacer: ver encabezado de `20261201000200`. El valor del enum no se puede quitar sin recrear el tipo; si no hay
  filas que lo usen, es inofensivo dejarlo.
