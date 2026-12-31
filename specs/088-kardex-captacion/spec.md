# Especificación: Kárdex diario que se llena en Captación

**Rama**: `feat/088-kardex-captacion` (sobre la 087, worktree `RB-union/worktrees/captacion-087`) · **Creada**: 2026-12-30 ·
**Estado**: Implementada en local (2026-12-30). Falta el pase a producción.

**Origen**: pedido de Jessica Cortez (2026-12-30) y artefacto «Kardex y reporte diario», pantalla «Kardex». Modelo de cálculo:
`dailyKardex` de Riber Bulma Web (solo lectura).

## Qué resuelve

La encargada o el supervisor llena el kárdex de su sucursal en Captación, sin entrar a otra aplicación. Parte del saldo de ayer y
solo anota lo que se movió. La jefa y Gerencia lo ven cerrado en «Reporte de la noche».

## Evidencia (kárdex reales del 14 al 29/12, solo lectura)

- El inicial del día siguiente es `final + garantía + prestados`: 756 de 756 casos con garantía o prestados, y 3.985 de 3.993 sin ellos.
- Un kárdex tiene hasta 92 equipos; los nombres, hasta 119 letras. La mayoría no se mueve en el día.
- Cinco sucursales lo llenan a diario; Trinidad, San Ignacio, Reyes y Mutualista, a medias; San José, nunca.

## Decisiones

- **D1 · Se puede llenar en Riber Bulma o en Captación** (usuario, 2026-12-30). Cambia D1 y D12 de la 087. Captación no escribe en Riber Bulma.
- **D2 · Vale uno por sucursal y día.** Cerrado gana a borrador; si empatan, gana Captación. Si están los dos cerrados y no coinciden, se avisa.
- **D3 · Llenan y cierran la encargada y el supervisor de su sucursal**, también la jefa (sus sucursales) y Gerencia/Sistemas (usuario).
- **D4 · Reabren solo jefa de ventas, Gerencia y Sistemas**, con motivo (usuario). Lo reabierto lo puede corregir la encargada.
- **D5 · Plazo.** Encargada y supervisor: hoy y ayer (para cerrar el que quedó abierto) y lo que les reabran. Los demás, cualquier día pasado.
- **D6 · No hay cierre automático a medianoche.** Un kárdex sin revisar no debe figurar como cerrado; se ve «En borrador».
- **D7 · Cuenta de Riber Bulma**, no la del artefacto:
  `final = inicial + ingresos − vendidos − enviados − ajustes − garantía − prestados`; saldo para mañana = `final + garantía + prestados`.
- **D8 · Inicial precargado** del último kárdex cerrado de cualquiera de las dos aplicaciones. Cambiarlo pide motivo. El primero de una
  sucursal es libre. Un equipo con saldo no se puede quitar. Garantía y prestados se arrastran (D21; antes se anotaban cada día).
- **D9 · Las ventas del sistema se muestran al lado y avisan; no bloquean el cierre.** Se leen cada 30 minutos: una venta recién hecha
  dejaría a la sucursal sin poder cerrar.
- **D10 · Usados**: el ingreso es «De cobros». En el resto, «De proveedor». «De otra sucursal» y «Enviados» piden cuál.
- **D11 · Nombres repetidos.** Se comparan sin espacios, guiones, tildes ni GB/RAM, pero un «+» de modelo sí cuenta («PRO+» no es «PRO»). El mismo equipo dos veces no se puede cerrar. Si solo
  cambia el orden de las palabras o los números, se avisa: «Spark 3 4-128» y «Spark 4 3-128» son distintos.
- **D12 · Dos personas a la vez**: el segundo guardado se rechaza y se pide recargar. Nunca se pisa.
- **D15 · Si cambia el saldo anterior** (se cierra o corrige un día previo), el borrador lo dice y ofrece «Actualizar iniciales» sin tocar lo anotado hoy;
  un día ya cerrado muestra el aviso, también en el Reporte de la noche. No se recalcula solo.
- **D16 · Lo no guardado queda en el teléfono** (por persona, sucursal y día) hasta que la base lo confirme, y se recupera al volver a abrir.
- **D13 · Solo cantidades**: sin precios, clientes, series ni forma de pago (esa ya viene del sistema).
- **D17 · Total por sección** (pedido y aprobado por el usuario, 2026-12-31). Fila «Total» al final de cada tabla: Inicial, Ingresos, Vendidos, Otras salidas y
  Final. No se suman clases distintas. Suma todos los equipos de la sección aunque haya búsqueda, filtros o «solo movidos»; si esconden filas, una nota lo dice.
  Cambia al escribir y también se ve en los cerrados. Sin equipos no hay fila. Solo pantalla: la base no cambia.
- **D14 · «En cobros»** sigue en Metas › Ventas del día. **Estrategias** sigue como en la 086: encargada y supervisor solo ven (usuario).

- **D18 · «Empezar de nuevo»** (usuario, 2026-12-31: cargó las ventas del 30 en el 31). Vuelve a los iniciales del último cierre y deja en cero ingresos,
  vendidos y otras salidas; quita los equipos sin saldo y conserva la observación. Sin cierre anterior, conserva equipos e iniciales. Pide confirmar y ofrece «Deshacer»
  hasta el siguiente cambio de equipos, porque un borrador no guarda historial.
- **D19 · «Actualizar iniciales» avisa** si algún equipo que cambia ya tiene movimientos: podrían descontarse dos veces.
- **D20 · Imprimir** (usuario, 2026-12-31): hoja con todos los equipos, sin importar filtros ni secciones plegadas, con el detalle de las salidas y el total por sección. Un borrador sale marcado «BORRADOR».
- **D21 · Garantía y prestados, aparte y de un día al otro** (Jessica Cortez, aprobado por el usuario, 2026-12-31). No son salidas: el equipo sigue siendo de la sucursal.
  - «Otras salidas» = enviados + ajuste. Garantía y Prestados tienen columna propia después del Final, en la tabla, el total y la hoja impresa. La cuenta del final (D7) no cambia.
  - El día siguiente abre con la garantía y los prestados del último cierre; el inicial los incluye. Siguen así hasta que alguien los cambie a mano; al bajarlos, el equipo vuelve al final.
  - Si el número difiere del último cierre, la tabla muestra «ayer N» debajo. Un borrador ya empezado no se modifica solo.
  - Cuenta como movimiento que cambie la garantía o el préstamo, no que siga igual. «Empezar de nuevo» vuelve a los del último cierre. «Actualizar iniciales» no toca los de un equipo que ya está
    en la lista, los trae en los que agrega y no borra un equipo en garantía o prestado.

## Historias y criterios

**H1 · Llenar.** Encargada, celular de 360 px, menú «Kárdex».
1. Abre en hoy y en su sucursal, con todos los equipos con saldo y su inicial ya puesto; dice de qué día viene.
2. Secciones: Celulares nuevos, Celulares usados, Electro mayor, Electro menor, Electro usados. Cada una con vendidos cargados contra el sistema.
3. Toca un equipo, se abren sus campos, escribe y ve el final al instante. No hay que tocar los equipos que no se movieron.
4. Se guarda solo a los 1,5 s y dice «Guardado 19:05». Sin conexión conserva lo escrito, lo dice y reintenta. Salir de la pantalla no pierde nada.
5. Agrega un equipo buscándolo en los ya usados o escribiéndolo. Si ya está en la lista, lo lleva a él; si se parece, avisa.
6. Avisos: envíos que otra sucursal cargó hoy hacia esta; mercadería de Compras marcada llegada hoy; kárdex de hoy ya empezado en Riber Bulma; el de un día anterior sin cerrar.
7. Abrir y mirar no crea un kárdex: se crea con el primer cambio, o al cerrar un día sin movimientos.

**H2 · Cerrar.** El botón lista lo que falta, y cada punto lleva al equipo: final negativo, sucursal sin elegir, motivo que falta (mínimo 5
letras), equipo repetido, equipo con saldo quitado. Con diferencias contra el sistema pide confirmar. Cerrado queda solo lectura, con quién y hora.

**H3 · Reabrir.** Jefa o gerencia, con motivo. Queda el historial con la copia de lo que estaba cerrado.

**H4 · Reporte de la noche › Kárdex.** Suma «Llenado en» (Captación o Riber Bulma) y avisa si los dos cerrados no coinciden. El resto no cambia.

**H5 · Permisos.** Auxiliar, volantera, Cobros y Compras no ven la pantalla y la base los rechaza. Encargada y supervisor no ven otra sucursal ni el Reporte de la noche.

**H6 · Corregir y volver a empezar (D18, D19).**
1. Dado un borrador editable con movimientos o iniciales distintos, cuando toca «Empezar de nuevo», se abre un diálogo con el día y las cantidades que se borran. Cancelar no cambia nada.
2. Al confirmar, los iniciales son los del último cierre, todo lo demás queda en cero, la observación sigue y se guarda solo.
3. «Deshacer» devuelve los equipos como estaban. Desaparece al cambiar un equipo, cerrar o recargar.
4. No aparece si está cerrado, fuera de plazo, si otra persona lo cambió o si no hay nada que borrar.
5. Sin conexión: conserva el cambio y reintenta, igual que cualquier otro.
6. «Actualizar iniciales» con movimientos en esos equipos ofrece «Empezar de nuevo», «Actualizar igual» y «Cancelar». Sin movimientos, actualiza directo.

**H7 · Imprimir (D20).** Botón «Imprimir» para quien puede ver el kárdex, abierto o cerrado. La hoja lleva sucursal, día, estado, quién cerró, secciones con equipos y observación;
no lleva menú, botones ni filtros. Imprimir no crea ni cambia el kárdex.

**H8 · Garantía y prestados (D21).**
1. Dado inicial 1, cuando anota Garantía 1, queda Otras salidas 0, Final 0 y Garantía 1. Con Prestados, igual. Enviados y ajuste siguen en Otras salidas.
2. El total suma Garantía y Prestados por separado.
3. Dado ese kárdex cerrado, el día siguiente abre con Inicial 1, Garantía 1 y Final 0, y se puede cerrar sin tocar nada; el tercer día sigue igual.
4. Cuando pone Garantía 0, el Final sube a 1, la tabla dice «ayer 1», y el día siguiente abre con Garantía 0.
5. Si garantía más prestados supera lo disponible, el Final sale negativo en rojo y no deja cerrar.
6. Las columnas tienen filtro y orden, y se leen a 360 px sin desplazarse de lado. Un kárdex cerrado sigue en solo lectura; los permisos no cambian (H5).

## Contratos (`supabase/migrations/20270105000100_kardex_entry.sql`)

Clases: `phone`, `phone_used`, `major`, `minor`, `appliance_used`. Equipo guardado, siempre con estas claves:
`{class, name, initial, initial_reason, supplier, collections, other_branch, from_branch, sold, sent, to_branch, adjusted, adjusted_reason, warranty, loaned}`;
enteros de 0 a 9999, `*_branch` id o null, motivos hasta 200 letras, nombre de 2 a 160.

- Tablas con RLS y sin privilegios directos: `kardex_entries (day, branch_id, status draft|closed, revision, items, note, updated_by, updated_at, acting_by, closed_by, closed_at, reopens)` y
  `kardex_entry_events (id, day, branch_id, action close|reopen, at, actor, acting_by, reason, items)`.
- `kardex_get(p_branch smallint, p_day date) → jsonb`: `{day, today, branch_id, in_report, status none|draft|closed, revision (0 si no hay), items, note, updated_by_name, updated_at, closed_by_name, closed_at, reopens,
  can_edit, can_reopen, previous {day, source, items:[{class,name,units}]}|null, unclosed_day|null, sales {clase:n}|null, sales_read_at, riber {status, closed_by, closed_at}|null, incoming:[{branch, class, name, units}], arrived {phones, appliances}, balance_changed}`.
  Sin kárdex guardado, `items` viene armado desde `previous`. D21 (`20270108000100_kardex_held.sql`): cada equipo de `previous.items` suma `warranty` y `loaned`; `units` sigue siendo el total.
- `kardex_catalog(p_branch smallint) → jsonb`: `[{class, name}]` de los últimos 60 días en todas las sucursales, sin repetidos.
- `kardex_save(p_branch, p_day, p_revision int, p_items jsonb, p_note text) → {revision, updated_at}`: borrador; admite negativos y campos sin completar.
- `kardex_close(p_branch, p_day, p_revision int, p_items jsonb, p_note text) → {revision, closed_at}`: guarda y cierra en una transacción.
- `kardex_reopen(p_branch, p_day, p_revision int, p_reason text) → {revision}`.
- `kardex_key(text)`: interna, inmutable; misma regla que `kardexKey` en la app.
- `night_kardex` suma `source` (`captacion`|`riber`|null) y `differs` (null salvo que los dos estén cerrados), y `balance_changed` (cerrado en Captación, con un inicial sin motivo distinto del saldo anterior de hoy, o un equipo con saldo que falta).

Errores: `forbidden`; `day_closed` (fuera de plazo); `already_closed`; `not_closed`; `stale_revision`; `invalid_input` con `detail`:
`day`, `branch`, `items`, `income`, `note`, y al cerrar `empty`, `duplicate`, `negative`, `from_branch`, `to_branch`, `reason`, `adjusted_reason`, `missing_item`
(con el nombre del equipo en `hint`).

## Fuera de alcance

Escribir en Riber Bulma, traer los borradores de allá, foto del kárdex e informe en PDF.

## Por validar con el área

1. D9: si prefieren que la diferencia con las ventas bloquee el cierre.
2. D5: si «ayer» alcanza para cerrar lo olvidado.

## Evidencia (local, 2026-12-30)

- Base: 152/152 en `kardex_088_test.sql`; los otros 103 archivos dan lo mismo que antes. Lógica: 1.211/1.211. `tsc` y `eslint` limpios. JS inicial 115 KB de 170.
- Navegador: `qa/qa-kardex.cjs` 51/51 dos veces seguidas (360 px y escritorio) y `qa-noche.cjs` de la 087 51/51.
- Reversión: deja el esquema idéntico al anterior.
- Revisión independiente: 8 hallazgos. Corregidos 7, con prueba. El 8 (avisar si coincide el saldo pero no el reparto entre final, garantía y prestados) no se hace: el saldo es el mismo.
- Sin probar: el kárdex en un teléfono real y con cuentas reales.
