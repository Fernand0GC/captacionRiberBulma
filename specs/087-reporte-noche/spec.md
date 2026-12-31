# Especificación: Reporte de la noche, mercadería en tránsito, comparativas y kárdex

**Rama**: `feat/087-reporte-noche` (desde `origin/main` `0bd3a07`, worktree `RB-union/worktrees/captacion-087`) ·
**Creada**: 2026-12-30 · **Estado**: Paso 1 en producción (2026-12-30). Pasos 2 a 4 en producción (2026-12-30) con la lectura automática encendida. Paso 5 pendiente.

**Origen**: artefactos «Kardex y reporte diario» (`713e0730-ab0e-4e80-9080-49253f2b5c18`) y «Mercadería en tránsito»
(`48bfc289-92ac-43f6-a510-c7e16b2814fe`). Son el modelo: no se modifican. Lo mismo ya existe en Visión (specs 148, 149 y 150,
publicadas el 2026-12-30). El usuario decidió ese día que **Captación guarda y muestra todo y Visión solo responde preguntas**.

## Qué resuelve

Gerencia y jefas de ventas ven cada noche, por sucursal, qué se vendió, qué queda, qué está por llegar y cuánto falta para la
meta, sin armar el Excel a mano. Compras carga los envíos en un solo lugar.

## Evidencia (solo lectura, 2026-12-30)

Consulta: `qa/diagnostico-ventas-metas.sql`.

- `daily_sales` ya usa las seis categorías del artefacto. Del 1 al 29/12 suma 1.042 celulares; el sistema, 1.491. El 29/12, 49
  contra 66. Faltan días en casi todas las sucursales y San Ignacio no cargó ninguno.
- `monthly_goals` de diciembre: 6 de las 11 sucursales, todas iguales al artefacto. Faltan Cobija, Reyes, San Ignacio, Santa Cruz
  Roca y Coronado, y Mutualista.
- Producción no tiene `pg_cron` ni `pg_net`: la lectura automática necesita encenderlos.
- `mcp_catalog` (083) está en producción, pero no en `main`.
- No hay cuentas de Compras, ni un rol para ellas.

## Cómo encaja

- **Se reutiliza**: `branches`, `monthly_goals`, `daily_sales`, `scoped_branches`, Excel (`exceljs`), tabla con filtros por columna,
  `mcp_catalog`, y las reglas de cálculo de Visión (`src/modulos/reporte-noche/reglas.ts`, `kardex/reglas.ts`), adaptadas.
- **Se extiende**: el menú, las rutas y «Metas › Ventas del día» (dos casillas para «En cobros»).
- **No se toca**: Panel, Metas, carga de ventas, Planificación, Estrategias (086) ni la página «Rendimiento».

## Decisiones

- **D1 · El kárdex se sigue llenando y cerrando en Riber Bulma Web** (usuario). Captación lo lee.
  *Cambiada el 2026-12-30 por la spec 088: se puede llenar en las dos aplicaciones.*
- **D2 · El reporte usa las ventas del sistema y muestra la diferencia con lo cargado a mano** (usuario). El Panel no cambia.
- **D3 · Ven el reporte Gerencia, Sistemas y jefas de ventas**, estas solo sus sucursales (usuario). Encargada y supervisor, no.
- **D4 · «En cobros» lo carga la encargada** (usuario), en «Ventas del día», que ya usa cada día: no ve el reporte.
- **D5 · Rol nuevo `purchasing` (Compras)**, como se hizo con Cobros. Un permiso sobre un rol existente le abriría datos de clientes.
- **D6 · La encargada ve los envíos de su sucursal y marca la llegada**, nada más. Es quien recibe el camión.
- **D7 · Metas: las de Captación.** Una sucursal sin meta se nombra y no entra en el total. Las jefas cargan las cinco que faltan.
- **D8 · La lectura pasa por la Puerta (`rb-mcp`)**, con una llave propia de Captación limitada a leer Riber Bulma. Así no se copian
  claves, y el cambio del 14/01/2027 se hace en una sola pieza (`supabase/functions/riber-sync/source.ts`).
- **D9 · Se guardan solo cantidades**: nunca precios, clientes, garantes ni series.
- **D10 · El mes anterior sale del sistema.** El artefacto lo pedía a mano porque no podía leerlo.
- **D11 · Un envío llega cuando alguien lo marca**, no al pasar la fecha, igual que en el artefacto.
- **D12 · No se porta** la carga manual del kárdex, la lista de equipos, el cierre a medianoche ni la pestaña «Para Sistemas».
  *La carga manual del kárdex sí se hace, en la spec 088.*
- **D13 · Los devueltos sin verificar no cuentan como vendidos**, como en Riber Bulma Web. Por eso noviembre da 1.482 y no 1.497.

## Historias

### H1 · Compras carga los envíos (P1)
1. **Cuando** Compras guarda 25 celulares para Trinidad que llegan el 31, **entonces** el reporte cuenta 25 en tránsito desde ese día.
2. Lleva sucursal, línea, cantidad, proveedor, ciudad, salida, llegada, hora, guía, transporte, **contacto** y observación.
   Obligatorios: sucursal, línea y cantidad. Lo demás puede quedar pendiente, como en la planilla.
3. **Cuando** la encargada de Trinidad marca que llegó el 31, **entonces** desde el 31 deja de contar. Se puede deshacer.
4. **Dado** un envío vencido sin marcar, **entonces** sigue contando y se ve «Atrasado».
5. **Cuando** Compras anula, **entonces** pide motivo; nada se borra y queda quién y cuándo.
6. **Cuando** otra persona lo cambió antes, **entonces** no se guarda: «Otra persona cambió este envío. Vuelve a abrirlo.».
7. Parte del día: qué sucursales enviaron su stock, nota por línea y «Listo». Si algo cambia después, «Listo» se quita.
8. Descarga en Excel e imagen con las 14 columnas de la planilla de Compras.
9. **Permisos**: Compras no entra a ninguna otra pantalla. Una encargada no ve envíos de otra sucursal, tampoco llamando a la base.

### H2 · Reporte de la noche (P1)
1. **Cuando** gerencia lo abre, **entonces** ve 11 sucursales y el total: ventas del día, existencias, en tránsito, en cobros, garantía,
   acumulado, mes anterior y metas por semana, con la hora de lectura.
2. **Dada** una jefa, **entonces** ve solo sus sucursales; también en el total y en el Excel.
3. **Dada** una sucursal cuya carga a mano no coincide, **entonces** se ven los dos números.
4. **Dada** una lectura fallida en una sucursal, **entonces** dice «sin dato» y no hay total. Nunca cero.
5. **Dado** un día sin lectura guardada, **entonces** lo dice y no muestra otro día.
6. **Dada** una sucursal sin «En cobros» de ese día, **entonces** dice «sin dato» y la fecha del último.
7. Excel con el mismo orden de columnas y los mismos números. Se usa desde 360 px.

### H3 · Comparativas (P2)
1. Mes contra julio y noviembre de 2026, del día 1 al mismo día, crédito y contado, por sucursal y con variación en %.
2. Gráfico de acumulado, «solo ese día» y más vendidos por modelo, marca y tipo.
3. Días de stock de celulares, electro mayor con semi nuevo y electro menor, con las ventas de 14 días. Menos de 7, en rojo.

### H4 · Kárdex, garantías y prestados (P2)
1. Por sucursal: «Cerrado» (quién y hora), «En borrador», «Pide reabrir» o «Falta».
2. Señala los equipos que no cuadran y la diferencia de ventas y existencias con el sistema. No corrige nada.
3. El detalle lista equipos y, aparte, garantías y prestados. Si la lectura falla, dice «no se pudo leer», nunca «Falta».

### H5 · Visión pregunta y se hace el cambio (P1, al final)
1. **Cuando** alguien autorizado pregunta en Visión, **entonces** responde con los datos de Captación y su hora de lectura.
2. Una cuenta de Visión con algunas sucursales no recibe datos de otras.
3. Se comparan los dos reportes tres noches seguidas. Con las cifras iguales o explicadas, se pasan los envíos y las existencias
   guardadas en Visión, y después se apagan sus dos pantallas. Hasta ese día, **Compras carga solo en Visión**.

## Requisitos

Todas las funciones: `security definer`, `search_path = ''`, sin acceso `anon`. Tablas con RLS y sin acceso directo.

- **RF-8701** `riber_branches (branch_id smallint pk, riber_key text unique)`: `cobija`, `trinidad`, `rurrenabaque`, `guayara`,
  `riberalta` (Verdolago), `plazacentral` (San José), `sanborja`, `reyes`, `sanignacio`, `santacruz` (Roca y Coronado),
  `hipermaximutualista` (Mutualista). Una sucursal sin par no entra en el reporte.
- **RF-8702** Rol `purchasing` en `app_role`, en su propia migración. No pasa `is_manager()`. Auditado el 2026-12-30 llamando a todas las funciones como
  Compras: tres accesos solo exigían «usuario activo» (`referrers`, `phone_available`, registrar clientes) y se le cierran.
  La revisión independiente sumó cuatro: `my_captures`, `my_rejections` y `my_capture_stats` (una cuenta que ya registró clientes y pasa a
  Compras los seguía viendo) y `agenda_day` (totales de cualquier sucursal). El historial y el parte guardan también a la persona real
  de «Actuar como» (spec 027).
- **RF-8703** `shipments` (con `revision` y las fechas `loaded_on`, `arrived_on`), `shipment_events` (historial) y
  `shipment_days` (parte). Cantidad de 1 a 5.000; llegada no anterior a la salida.
- **RF-8704** `shipments_list(p_day date)`, `shipment_save(p jsonb)`, `shipment_arrive(p_id uuid, p_revision int, p_day date)`,
  `shipment_void(p_id uuid, p_revision int, p_reason text)`, `shipment_day_save(p jsonb)`, `shipment_history(p_id uuid)`, todas `returns jsonb`. Errores: `forbidden`,
  `not_found`, `stale_revision`, `invalid_input` con detalle. Repetir el mismo `id` no duplica.
- **RF-8705** `riber_sales_daily (day, branch_id, class, payment, units)`, `riber_stock_daily (day, branch_id, class, units)`,
  `riber_warranty_daily (day, branch_id, line, units)`, `riber_top_monthly` y `riber_reads (day, branch_id, read_at, ok)`. Clases: `phone`,
  `phone_used`, `major`, `minor`, `appliance_used`.
- **RF-8706** Edge Function `riber-sync`: exige `x-cron-secret`; hasta 6 consultas a la vez; guarda cada sucursal en una transacción
  (`riber_sync_save`, solo `service_role`). Una lectura incompleta no reemplaza a una completa.
- **RF-8707** Horario: cada 30 minutos de 8:00 a 23:30 y cierre a las 23:55, hora de Bolivia. Un mes terminado se lee una vez.
- **RF-8708** `held_units_save(p_branch smallint, p_day date, p_phones int, p_appliances int)`: mismos permisos y cierre del día que `daily_sales`.
- **RF-8709** `night_report(p_day date, p_branch smallint default null) returns jsonb`: rol según D3 y alcance con `scoped_branches`.
- **RF-8710** `night_comparison(p_day date, p_branch smallint default null)` y `night_kardex(p_day date, p_branch smallint default null)`, iguales permisos.
- **RF-8711** Metas: 30 % del 1 al 6, 40 % del 7 al 13, 20 % del 14 al 20 y 10 % del 21 al fin. Solo crédito; electro es mayor con semi
  nuevo. Se redondea el acumulado, para que las cuatro sumen la meta.
- **RF-8712** `kardex_daily` y `kardex_items`, solo cantidades. Cuadra si inicial + ingresos − vendidos − enviados − ajustes − garantía −
  prestados = final.
- **RF-8713** Lógica pura con pruebas en `src/features/night/`. Pantallas `/reporte-noche` y `/transito`, con carga diferida.
- **RF-8714** Lecturas nuevas en `mcp_catalog`, solo si la tabla existe.
- **RF-8715** Migraciones desde `20270103000100` (la 086 usa `20270102…`), con precheck, poscheck y reversión.
- **RF-8716** Constitución 1.4.0: autoriza esta integración, de solo lectura y sin dinero ni datos de clientes.

## Plan por pasos (TDD)

Cada paso: pruebas en rojo por la razón correcta → encargo a Codex → QA → correcciones hasta verde → revisión independiente.

| Paso | Entrega | Pruebas primero |
|---|---|---|
| 1 | Rol Compras y tránsito (H1) | pgTAP: permisos por rol, dos personas a la vez, reintento, historial. Vitest: qué cuenta cada día. Navegador |
| 2 | Lectura, «En cobros» y reporte (H2) | Vitest: clases, semanas y cifras del 29/12. pgTAP: alcance de la jefa, lectura incompleta. Función con una Puerta simulada |
| 3 | Comparativas (H3) | Vitest: meses cortos, sin ventas, 14 días que cruzan de mes |
| 4 | Kárdex (H4) | Vitest: cuadre, duplicados, estado desconocido. pgTAP: permisos |
| 5 | Preguntas y cambio (H5) | Contrato de la Puerta, aislamiento por sucursal y comparación de tres noches |

### Paso 5 en partes

Hallazgo (2026-12-31, base local): `night_report` completo pesa 73.724 caracteres y `night_comparison` 116.587; el conector corta en 50.000.
Visión recibiría la respuesta recortada.

| Parte | Entrega | Pruebas | Depende de |
|---|---|---|---|
| 5A | **RF-8717** `night_summary(p_day date, p_branch smallint default null) returns jsonb`: lo que Visión responde, ya sumado y por sucursal | `supabase/tests/night_summary_087_test.sql` | Nadie |
| 5B | Visión responde con 5A y filtra por las sucursales de la cuenta | `node --test` en `visionRB` | 5A en producción y reservar el número en `specs/LETRAS.md` |
| 5C | Comparar tres noches | 30/12, 31/12 y 1/1 | Nadie |
| 5D | Pasar envíos y existencias guardadas en Visión, y apagar sus dos pantallas | Conteo antes y después | 5B, 5C y el aviso de Fernando |

La llave del conector es de Gerencia: **el recorte por sucursal de una cuenta de equipo lo tiene que hacer Visión** (H5.2), y es la prueba principal de 5B.

El menú y las rutas se tocan al final de cada paso. **Cambio de contrato**: `nav_groups_081.test.ts` ahora espera «Reporte de la noche» después de «Captaciones» para Sistemas, gerente y jefa. **La 087 se une después de la 086**, que cambia esos dos archivos.

### Cifras de control del 29/12/2026

| Dato | Debe dar |
|---|---|
| Celulares, electro mayor, semi nuevo y menor vendidos | 66, 41, 3 y 4 |
| Existencias: celulares nuevos, semi nuevos y electro semi nuevo | 323, 96 y 52 |
| Existencias: electro mayor y menor juntos | 582 |
| Celulares en tránsito | 49 |
| «En cobros»: celulares y electro | 77 y 43 |

Las existencias de ese día salen de lo guardado en Visión: el sistema no permite reconstruirlas.

## Criterios de éxito

- Tres noches seguidas con las cifras de Visión y Captación iguales o con la diferencia explicada.
- Ninguna prueba que hoy pasa deja de pasar. Un solo lugar para cargar envíos.

## Riesgos

- **14/01/2027**: cambia el sistema. Ese día el reporte dice «falta conectar el sistema nuevo» y conserva lo guardado. Conectarlo es otra
  spec, y necesita saber dónde quedan ventas, inventario y kárdex.
- **`main` no tiene la 083**, que sí está en producción. Hay que unirla antes del paso 5.
- **Seguridad**: el kárdex se lee hoy con la llave pública de la aplicación. Si Sistemas la cierra, hará falta una propia.

## Fuera de alcance

Llenar el kárdex, envíos entre sucursales, avisos por WhatsApp y las demás pantallas de Visión (Pagos, Campañas, Reclamos).

## Por validar

- **Jessica**: ¿la meta de Mutualista es 0 (artefacto) o 100 y 100 (Riber Bulma Web)? · D13 · Quién clasifica los 185 electro sin tipo, que hoy
  van a mayor.
- **Compras**: qué personas necesitan cuenta.
- **Sistemas**: llave propia de Captación en la Puerta, y encender `pg_cron` y `pg_net` en producción.
