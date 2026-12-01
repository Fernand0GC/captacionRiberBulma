# Spec 041 · Ventas del día cargadas a mano (mañana y tarde) en Metas

- Estado: **Implementada en local 2026-12-01** (rama `feat/041-ventas-manuales`, sin push). Evidencia: pgTAP
  `daily_sales_test.sql` 33/33 y metas 48/48 sin cambios; Vitest 466/466; tsc y eslint limpios; navegador 20/20
  (encargada, supervisor, jefe de ventas, 360 px). Pendiente: validar con ventas y publicar (Fer).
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

## Por validar con ventas

- ¿Hace falta un botón «Copiar para WhatsApp» con el formato de arriba?
- ¿La meta mensual se pone también separada en crédito y contado? (hoy: una por línea).

## Nota para Fer

- Archivos de app: `src/features/goals/*` (nuevos `sales.ts`, `DailySalesTab.tsx`, `styles.ts`), `src/lib/errors.ts`
  (`day_closed`), `src/app/router.tsx` (layout de `/metas` admite supervisor), `src/app/AppShell.tsx` (menú del supervisor).
- Orden: migraciones primero, push después. Sin variables de entorno nuevas.

- Migraciones en orden: `20261201000100_small_appliances_line.sql` y luego `20261201000200_daily_sales.sql`
  (archivos separados a propósito). Revisión previa: md5 de `monthly_goals_progress`.
- Deshacer: ver encabezado de `20261201000200`. El valor del enum no se puede quitar sin recrear el tipo; si no hay
  filas que lo usen, es inofensivo dejarlo.
