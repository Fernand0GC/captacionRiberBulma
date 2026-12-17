# Especificación: Captación · Strikes justos, un cliente = una persona y traspaso por ausencia

**Rama**: `feat/074-seguimiento-strikes-exclusivo` · **Worktree**: `worktrees/captacion-074` · **Creada**: 2026-12-15 ·
**Estado**: **En producción 2026-12-15 (v2)**: migraciones aplicadas con `db query --linked` (precheck y poscheck OK, funciones idénticas a local) y app desplegada en Vercel (`main` `a573225`). Implementada antes en local, commit `661cf40`. Evidencia: pgTAP
`strikes_transfer_074` 122/122; suite completa igual a la línea base (salvo `supervisor_branch_lead` 183, dato del
día, falla también sin la 074); Vitest 989/989; tipos, lint y build OK; navegador `qa/qa-navegador-v2.mjs` 28/28;
reverso probado (7 funciones vuelven al md5 de producción, corre dos veces) y migración reaplicada. Pendiente: validar
con Ventas (sección «Por validar»).

**Origen**: observaciones de Ventas (2026-12-15) sobre registro, asignación, exclusividad del seguimiento y los
3 strikes. Análisis con reproducción en local el mismo día: con la cuenta `aux.verdolago` se registraron tres
«Mensaje → No contestó» en minutos y el cliente quedó **Descartado** («No contesta (3 intentos)»). El usuario aprobó
las tres recomendaciones del análisis (2026-12-15). **Aclaración de Ventas (2026-12-15, v2)**: el cliente asignado es
de **una sola persona**, que lo sigue todo el proceso hasta la venta o el descarte; si esa persona sale de vacaciones,
tiene libre o se retira, sus clientes se **traspasan** a otra (con 20–40 clientes, repartidos entre varias). El
usuario aprobó las recomendaciones del 2026-12-15: los clientes se quedan con quien los recibe, se traspasan todos los
que están en proceso (con opción de dejar alguno), a mano para vacaciones/libre y ofrecido al dar de baja una cuenta.
Modifica la **001** (FR-011d, FR-035, FR-037), la regla de intentos de `add_followup`, la **065** D6 (el supervisor ya
no registra gestiones en clientes ajenos), limita la reasignación de las **015/020/025** (D11) y suma a Seguimientos
(**002/015**) el acceso «Sin contactar +5 días» (H7).

## Qué resuelve

- La auxiliar que escribe por WhatsApp ya no «quema» al cliente: un mensaje sin respuesta no es un strike.
- Un cliente no se puede descartar en cinco minutos: cuenta como máximo un strike por día.
- **Un cliente, una persona**: solo el responsable asignado registra contactos, de principio a fin. La encargada y el
  supervisor ven el cliente, pero no lo trabajan.
- **Traspaso por ausencia**: si alguien sale de vacaciones, tiene libre o se retira, la encargada pasa **todos sus
  clientes en proceso** de una vez, repartidos entre una o varias personas, con el motivo en el historial.
- Ningún cliente se asigna solo al captarlo: todos pasan por el reparto de la encargada o del supervisor.
- **Sin contactar +5 días**: Seguimientos muestra solo, sin que nadie lo marque, los clientes que su vendedor no
  contactó en más de 5 días; esos (y las correcciones del mismo día) son los únicos que se reasignan sueltos.

## Lo que ya funciona y no se toca

- **Autor de la captación**: `update_prospect(uuid, jsonb)` no cambia `created_by` ni `client_created_at`
  (verificado en la base local 2026-12-15). La observación de Ventas sobre el registro ya se cumple.
- **Quién asigna**: `assign_prospects` y `distribute_prospects` exigen `is_branch_lead()` / `leads_branch()`
  (encargado, supervisor desde la 065, jefe de ventas, gerencia, Sistemas). Sin cambio.
- **`can_work_prospect(smallint, uuid)` no se toca**: además de `add_followup` la usa `get_prospect` para dejar **ver**
  la ficha; cambiarla le quitaría a la encargada la vista de los clientes de su sucursal. La exclusividad se aplica
  dentro de `add_followup` (RF-7403).
- **Auto-tomar un cliente sin responsable**: `add_followup` asigna a quien registra si el cliente no tiene
  responsable (solo un líder puede hacerlo). Se conserva: es «asignarse a sí mismo», que la observación permite.
- **Repartir** (`distribute_prospects`) y **Cargar referidos** (`referral_batch_save`): solo asignan clientes sin
  responsable o recién creados. Sin cambio.

## Cómo encaja en el sistema

- Base: `add_followup(jsonb)`, `assign_prospects(uuid[], uuid)` (vuelve a la firma de producción), `submit_capture(jsonb)`,
  `get_prospect(uuid)`, `my_contacts()`; funciones nuevas `transfer_preview`, `transfer_clients`, `transfer_pending`
  (RF-7411); tablas `followups` y `assignment_events`. Cambios por fragmento con `pg_temp.patch_function` (patrón de la
  017/048/065) para no pisar parches de producción.
- Pantallas que se extienden:
  - Diálogo de resultado `src/features/followup/ResultDialog.tsx` y bandeja `InboxPage.tsx` (strikes, «Esperando
    respuesta»).
  - Ficha `src/features/client/ClientPage.tsx`: «Registrar contacto» solo para quien puede (RF-7409).
  - Reasignación `src/features/prospects/AssignSelection.tsx` (Captaciones, Seguimientos, Clientes asignados, Agenda) y
    el selector de responsable de la ficha: muestran el rechazo de D11.
  - **Nuevo diálogo** `src/features/prospects/TransferDialog.tsx` («Traspasar clientes»), abierto desde el modal
    «Clientes asignados» de Actividad (`src/features/monitoring/AssignedPanel.tsx`), desde un aviso en Gestión y al dar
    de baja una cuenta en `src/features/admin/UsersPage.tsx`.
  - Seguimientos `src/features/monitoring/FollowupStatusView.tsx`: interruptor «Sin contactar +5 días» debajo de
    «Solo vencidos» (H7), con la consulta `list_followup_status` (RF-7412).
  - Etiquetas: `followupRules.ts`, `src/features/monitoring/labels.ts`, `exportFollowups.ts`.
- **No se toca**: `distribute_prospects`, `referral_batch_save`, `can_work_prospect`, `update_prospect`,
  `admin-users` (la baja sigue igual; el traspaso va después), Planificación, Metas, Ventas.

### ⚠️ `submit_capture` difiere entre producción y local

Producción tiene el bloque «interés alto» de la migración `20261113000200_capture_high_interest.sql`; la base local
**no** (lo perdió al recrear la función; ya lo advirtieron la 033 y la 042). Por eso:
- La migración lo quita con `patch_function` y un texto exacto. Si el bloque no está, **no falla** (la base local
  queda igual); si está, lo reemplaza. Ver RF-7408.
- Desde el 2026-12-15 la base local es copia de producción (ver «Base local = copia de producción»): el bloque está en
  local y `capture_high_interest_test.sql` prueba que desaparece, sin copias a mano.
- Pase a producción: precheck con el md5 de `submit_capture` y conteo de que el bloque está presente.

## Decisiones

- **D1 · Solo las llamadas sin respuesta son strike.** «No contestó» existe solo con método **Llamada WhatsApp**
  (`whatsapp_call`) o **Llamada** (`call`, histórico). Con **Mensaje** el resultado equivalente es el nuevo
  **«Esperando respuesta»** (`awaiting_reply`), que no suma strike. Motivo: un mensaje sin responder no es un rechazo;
  la respuesta puede tardar (observación de Ventas). Aprobado por el usuario 2026-12-15.
- **D2 · Un strike por día como máximo.** Si el cliente ya sumó un strike hoy (día de Bolivia), otro «No contestó» se
  **registra** como gestión (cuenta en la actividad de la persona) pero **no suma** strike. Se registra en lugar de
  rechazarse para no perder el rastro de llamadas reales. Motivo: evita descartar a un cliente en minutos; con 3
  strikes en 3 días distintos el descarte es justo. Aprobado 2026-12-15.
- **D3 · «Esperando respuesta» programa volver a contactar al día siguiente a las 09:00** (hora de Bolivia), igual
  que «No contestó» hoy. No reinicia ni suma strikes (no es contacto efectivo). La etapa sube a «Recaptación» si
  estaba en «Captación» y nunca retrocede (misma regla de etapas positivas). Recomendación del análisis («1 o 2 días»):
  se elige 1 día para no enfriar al cliente. **Por validar con Ventas** (alternativa: 2 días).
- **D4 · Un cliente, una persona.** Si el cliente tiene responsable **activo** distinto de quien registra, `add_followup`
  responde `forbidden`, también para encargada, supervisor, jefe de ventas, gerencia y Sistemas. Reemplaza la v1
  («cubrir con motivo») y la 065 D6. Aprobado 2026-12-15 (aclaración de Ventas). «Actuar como» (027) sigue funcionando:
  quien actúa como el responsable **es** el responsable.
- **D5 · Se cambia de dueño por traspaso, con motivo.** El motivo es **Vacaciones**, **Libre** o **Retirado**
  (`vacation`, `day_off`, `retired`); se guarda en `assignment_events.reason` de cada cliente traspasado. Se quita «Otro»
  de la v1: el traspaso es solo por ausencia. Aprobado 2026-12-15.
- **D6 · Ningún cliente se asigna solo al captarlo.** Se quita la asignación automática del bloque «interés alto»
  (FR-011d). El cliente de interés alto **sigue entrando directo como Cliente potencial**, pero **sin responsable**:
  aparece en «sin asignar» y en Repartir. Aplica a todos los roles, también al caso «volantero → encargada más
  antigua»: la observación dice que solo el encargado/supervisor/gerente asigna. Aprobado 2026-12-15.
- **D7 · Las ventas directas de freelancer no cambian.** `submit_capture` con `sold` (spec 033) sigue asignando la
  venta a quien la registra: es una venta cerrada, no un cliente a seguir.
- **D8 · Datos existentes se conservan.** No se recalculan los `contact_attempts` actuales ni se reabren clientes ya
  descartados por mensajes. Un descartado por «No contesta» ya se puede reabrir hoy registrando un contacto (regla de
  recaptura `can_recapture`). **Por validar con Ventas** si quieren reabrir en bloque (ver Fuera de alcance).
- **D9 · Dos migraciones.** Agregar un valor a un enum y usarlo en la misma transacción falla en Postgres; va
  primero `…_awaiting_reply_enum.sql` (solo el `alter type`) y luego `…_followup_strikes_cover.sql` (patrón de
  `pase-063-1-enum.sql`). Como la v1 nunca salió de local, la migración 2 se **reescribe** (no se agrega una tercera).
- **D10 · Traspaso de todos los clientes en proceso, repartidos.** Se traspasan los clientes **activos y en proceso**
  (etapa distinta de venta y descartado) de la persona. La encargada elige quiénes reciben (una o varias personas de la
  sucursal: auxiliar, supervisor o encargada activos) y cuántos recibe cada una; la pantalla **propone** el reparto
  compensando la carga (quien tiene menos clientes en proceso recibe más) y se puede corregir a mano; la suma debe dar
  el total. Antes de confirmar se pueden **destildar** clientes, que se quedan con la persona. Los clientes se asignan
  **por urgencia e intercalados** (atrasados y sin contactar primero, luego por fecha de próximo contacto), uno a cada
  persona por turno, para que nadie reciba solo los urgentes. Aprobado 2026-12-15.
  **Cambiado por la spec 080 (2026-12-17):** con «Vacaciones» o «Libre» la suma puede ir de 1 al total y lo no
  repartido se queda con la persona (se mueven los más urgentes); con «Retirado» la suma sigue debiendo dar el total.
- **D11 · Reasignar suelto solo lo «Sin contactar +5 días» o la corrección del mismo día.** Hoy cuatro pantallas
  reasignan clientes con dueño: Captaciones, Seguimientos (015), Clientes asignados (020) y Atrasados de la Agenda (025).
  Para cumplir «un cliente, una persona» sin dejar clientes abandonados, `assign_prospects` mueve un cliente con
  responsable activo distinto del destino **solo si** su responsable **nunca lo contactó** y además:
  (a) lleva **más de 5 días sin contactar** (D15), o (b) lo **recibió hoy** (corrección de un error de reparto).
  Si el responsable ya lo contactó → `in_followup`; si no lo contactó pero todavía está dentro de sus 5 días → `too_soon`.
  Responsable dado de baja: siempre pasa (D14). Todo lo demás se mueve con «Traspasar clientes». Pedido de Jessica
  Cortez (Ventas, 2026-12-15) y recomendaciones aprobadas por el usuario el mismo día. Reemplaza la D11 anterior
  («cualquier cliente nunca contactado»).
- **D12 · Los clientes se quedan con quien los recibe.** Cuando la persona vuelve de vacaciones o del libre, sus
  clientes **no** regresan: el traspaso es definitivo, para que un cliente nunca tenga dos dueños. Aprobado 2026-12-15.
- **D13 · Baja de una cuenta.** Al dar de baja en Usuarios a alguien con clientes en proceso, la pantalla ofrece
  traspasarlos en el momento (motivo Retirado). Si se deja para después, un aviso en Gestión lista a las personas dadas de
  baja que todavía tienen clientes en proceso, con su botón «Traspasar». Aprobado 2026-12-15 (traspaso a mano para
  vacaciones y libre; ofrecido al dar de baja).
- **D14 · Clientes de alguien dado de baja.** Para que un cliente nunca quede bloqueado: si su responsable está
  inactivo, un líder de la sucursal puede registrar un contacto y el cliente pasa a quien lo registró (evento con
  motivo `retired`), igual que con un cliente sin responsable. También `assign_prospects` los acepta (D11).

- **D15 · Los 5 días se cuentan desde lo más reciente entre la captación y el día en que lo recibió el responsable
  actual** (días calendario de Bolivia). Jessica pidió «desde el día en que se capta»; en el caso normal (captado y
  asignado el mismo día) da lo mismo, pero así un cliente reasignado no vuelve a la lista el mismo día: cada vendedor
  tiene sus 5 días. Misma regla de «atraso justo» de la 026. «Más de 5» = aparece desde el 6.º día. El 5 es fijo (no es
  un ajuste). Aprobado por el usuario 2026-12-15.
- **D16 · «Automático» sin tareas programadas.** Los días se calculan cada vez que se consulta: al 6.º día el cliente
  aparece solo en la lista y sale apenas su responsable registra un contacto. No se guarda ninguna marca.

## Vocabulario

- **Strike**: llamada sin respuesta que cuenta para el descarte automático (3 strikes → Descartado,
  «No contesta (3 intentos)»). Se guarda en `followups.strike = true`.
- **Líder de la sucursal**: quien pasa `leads_branch(branch_id)`: encargado, supervisor, jefe de ventas, gerencia,
  Sistemas.
- **Cliente ajeno**: cliente con responsable asignado **activo** distinto de quien actúa.
- **En proceso**: cliente activo (`status = 'active'`) cuya etapa no es `sale` ni `lost`.
- **Contactado por su responsable**: existe una gestión del cliente con `actor_id` = su responsable actual.
- **Recibido el**: fecha Bolivia del último `assignment_events.created_at` del cliente con `to_user` = su responsable
  actual; si no hay evento, `client_created_at`.
- **Días sin contactar** (`uncontacted_days`): para un cliente en proceso, con responsable activo que nunca lo
  contactó: hoy (Bolivia) − la fecha más reciente entre la captación y «Recibido el». En cualquier otro caso, nulo.
- **Sin contactar +5 días**: `uncontacted_days > 5`.
- **Traspaso**: cambio de responsable hecho con `transfer_clients`; en el historial se distingue porque
  `assignment_events.reason` no es nulo.
- **Día**: fecha calendario en `America/La_Paz` de `followups.created_at` (hora del servidor).

## Historias

### H1 · Mensaje sin respuesta no quema al cliente (P1)

1. **Dado** un cliente asignado a la auxiliar con 0 strikes, **cuando** registra «Mensaje → Esperando respuesta»
   tres veces, **entonces** el cliente sigue activo, con `contact_attempts = 0`, etapa «Recaptación» y próximo
   contacto mañana 09:00; hay tres gestiones con `result = 'awaiting_reply'`, `effective = false`, `strike = false`.
2. **Dado** el diálogo con método **Mensaje**, **entonces** no aparece «No contestó» y sí «Esperando respuesta»
   (con el texto «no cuenta como intento»); con **Llamada WhatsApp** aparece «No contestó» y no «Esperando respuesta».
   Con **En tienda** no aparece ninguno de los dos.
3. **Dado** un cliente con 2 strikes, **cuando** registra «Esperando respuesta», **entonces** conserva sus 2 strikes
   (no los reinicia ni los suma).
4. Error: `add_followup` con `result = 'no_answer'` y `method` en (`message`, `store`) → `invalid_input`,
   detalle `result`. Con `result = 'awaiting_reply'` y `method <> 'message'` → `invalid_input`, detalle `result`.
5. Un contacto efectivo (por ejemplo «Busca un producto») sigue reiniciando los strikes a 0.

### H2 · Un strike por día (P1)

1. **Dado** un cliente con 0 strikes, **cuando** la auxiliar registra «Llamada WhatsApp → No contestó» tres veces el
   mismo día, **entonces** el cliente queda con `contact_attempts = 1`, sigue activo; la primera gestión tiene
   `strike = true` y las otras dos `strike = false`.
2. **Dado** un cliente con 2 strikes, el último de ayer, **cuando** hoy registra «No contestó», **entonces** suma el
   3.º y pasa a Descartado con motivo «No contesta (3 intentos)» (sin cambio respecto a hoy).
3. **Dado** un cliente con 2 strikes, el último de hoy, **cuando** registra otro «No contestó», **entonces** no pasa a
   Descartado.
4. **Dado** un cliente descartado que se reabre (recaptura) con «No contestó» el mismo día de su último strike,
   **entonces** cuenta como strike 1 del nuevo ciclo (la reapertura reinicia el conteo, como hoy).
5. En el diálogo, el botón «No contestó» muestra «quedan N de 3» si hoy no sumó strike, o «hoy ya contó · no suma»
   si ya sumó. Los puntos de la bandeja y la respuesta de `add_followup` usan el mismo dato (`strike_today`).

### H3 · Un cliente, una persona (P1)

1. **Dado** un cliente en proceso asignado a la auxiliar (activa), **cuando** la encargada, el supervisor, el jefe de
   ventas o la gerencia llaman `add_followup`, **entonces** reciben `forbidden` y no se registra nada.
2. **Dado** ese cliente, **cuando** la encargada abre la ficha, **entonces** no ve «Registrar contacto»; ve
   «Lo sigue Auxiliar Verdolago. Si no está, traspasa sus clientes desde Actividad.» Sí ve los datos y el historial.
3. **Dado** un cliente sin responsable, o asignado a la propia encargada, **cuando** ella registra un contacto,
   **entonces** se registra (y si no tenía responsable queda para ella, como hoy).
4. **Dado** un cliente de una auxiliar **dada de baja**, **cuando** la encargada registra un contacto, **entonces** se
   registra y el cliente pasa a la encargada, con un evento de asignación con motivo Retirado (D14).
5. La responsable registra contactos como siempre. Una auxiliar que no es la responsable sigue con `forbidden`.

### H4 · Reasignar suelto solo lo «Sin contactar +5 días» o lo recibido hoy (P1)

1. **Dado** un cliente que su responsable recibió hace 8 días y nunca contactó, **cuando** la encargada lo reasigna
   desde Captaciones, Seguimientos, Clientes asignados, Agenda o la ficha, **entonces** se reasigna como hoy, sin motivo.
2. **Dado** un cliente que la encargada asignó **hoy** a Juan por error y Juan no lo contactó, **cuando** lo reasigna a
   Ana, **entonces** se reasigna (corrección del mismo día).
3. **Dado** un cliente recibido hace 3 días y nunca contactado, **cuando** se intenta reasignar, **entonces**
   `assign_prospects` responde `invalid_input` con detalle `too_soon` y la pantalla muestra «Algunos clientes todavía
   están dentro de los 5 días de su responsable. Se pueden reasignar cuando aparezcan en «Sin contactar +5 días».»
4. **Dado** un cliente que su responsable **ya contactó**, **cuando** se intenta reasignar (o quitarle el responsable),
   **entonces** `invalid_input`/`in_followup`; la pantalla muestra «Algunos clientes ya están en seguimiento con su
   responsable. Para moverlos usa «Traspasar clientes» desde Actividad.»
5. En 3 y 4 **no cambia ninguna** fila de la selección (todo o nada). Si la selección tiene de los dos casos, manda
   `in_followup`.
6. **Dado** un cliente cuyo responsable está dado de baja, **entonces** se puede reasignar (D14).
7. **Dado** un cliente captado hace 10 días y reasignado a Ana hace 2 días, que Ana no contactó, **entonces** tiene
   `uncontacted_days = 2`: no está en la lista y no se puede volver a reasignar (D15).
8. En la ficha, el selector de responsable queda deshabilitado si `can_assign` es falso, con el texto de 3 o 4.
9. Clientes sin responsable y repetir el mismo responsable: sin cambio.

### H6 · Traspasar clientes por ausencia (P1)

1. **Dado** que la auxiliar María tiene 40 clientes en proceso, **cuando** la encargada abre su modal «Clientes
   asignados» (Actividad) y toca **Traspasar clientes**, **entonces** ve «Traspasar clientes de María · 40 clientes en
   proceso», el motivo (Vacaciones / Libre / Retirado), la lista de personas que pueden recibir con «Ya tiene» y
   «Recibe», y el total «0 de 40».
2. **Cuando** marca a Juan (12), Ana (5) y al Supervisor (8), **entonces** «Recibe» se completa con la propuesta que
   compensa la carga y el total dice «40 de 40». Puede cambiar los números; si la suma no da 40, el botón queda
   deshabilitado y el total se marca en rojo. *(Spec 080: esto rige solo con «Retirado»; con Vacaciones/Libre vale
   una parte.)*
3. **Cuando** abre «Ver los 40 clientes» y destilda 2, **entonces** el total pasa a 38 y la propuesta se recalcula.
4. **Cuando** elige el motivo y toca **Traspasar 38 clientes**, **entonces** los 38 pasan de una vez a sus nuevos
   responsables, intercalados por urgencia; cada uno tiene un evento «Traspasado de María a Ana · Vacaciones»; los 2
   destildados siguen con María; aviso «✓ 38 clientes traspasados».
5. Los clientes traspasados aparecen en «Mis contactos» de quien los recibe como trabajo de hoy, con la marca de
   reasignado que ya existe (spec 022).
6. **Dado** que en Usuarios se da de baja a alguien con clientes en proceso, **entonces** aparece «María tiene 40
   clientes en proceso. ¿Los traspasas ahora?» con **Traspasar ahora** (abre el mismo diálogo, motivo Retirado
   elegido) y **Después**.
7. **Dado** que hay personas dadas de baja con clientes en proceso, **cuando** la encargada abre Gestión, **entonces** ve
   el aviso «N personas dadas de baja todavía tienen clientes en proceso» con un botón «Traspasar» por persona.
8. Permisos: solo líderes de la sucursal de la persona (`leads_branch`). Auxiliar → `forbidden`; supervisor de otra
   sucursal → `forbidden`. Solo se reciben personas activas de la misma sucursal con rol auxiliar, supervisor o
   encargada, distintas de quien se va.
9. Errores (`transfer_clients`): sin motivo válido → `invalid_input`/`reason`; persona receptora inválida →
   `invalid_input`/`to_user`; la suma de cupos no coincide con los clientes a mover (spec 080: con «Retirado»; con Vacaciones/Libre, suma 0
   o mayor a los que hay) → `invalid_input`/`quotas`; nada se
   mueve (todo o nada). Si mientras tanto otro cambió los clientes, la suma no coincide y la pantalla pide recargar.

### H7 · Seguimientos: «Sin contactar +5 días» (P1)

1. **Dado** Seguimientos, **entonces** en la barra de filtros, debajo de «Solo vencidos» (lugar que marcó Jessica), hay
   un interruptor **«Sin contactar +5 días»** con la cantidad de clientes que cumplen la regla con los demás filtros
   (período, sucursal, responsable, etc.), visible aunque esté apagado; si es 0 muestra «0».
2. **Cuando** se enciende, **entonces** la tabla muestra solo los clientes con `uncontacted_days > 5`, ordenados de más
   a menos días, y cada fila lleva la marca «Sin contactar · N días». El interruptor queda en la URL
   (`sin_contactar_5d=true`) como «Solo vencidos».
3. **Dado** un cliente captado y asignado hace 6 días sin gestiones de su responsable, **entonces** aparece; con 5 días,
   no. **Cuando** su responsable registra un contacto, **entonces** sale de la lista.
4. **Dado** un cliente sin responsable, o cuyas gestiones las hizo otra persona pero no su responsable actual,
   **entonces**: sin responsable no aparece (se ve en «Sin asignar»); con responsable que nunca lo contactó, sí cuenta
   aunque otra persona lo haya contactado antes.
5. Con el interruptor encendido, **Seleccionar** → **Asignar** reasigna los marcados sin el rechazo de H4.
6. Las pestañas de estado y el Excel siguen funcionando; el Excel suma la columna «Días sin contactar (responsable)».
7. `uncontacted` vacío o ausente = apagado, igual que `overdue`.

### H5 · Interés alto entra sin responsable (P1)

1. **Dado** una auxiliar que capta con interés alto, **entonces** el cliente entra en etapa «Cliente potencial»
   (`interested`) con `assigned_to = null`, con el `stage_event` «Interés alto al captar» y **sin**
   `assignment_events`.
2. Igual para volantero (ya no va a la encargada más antigua), supervisor, encargado, gerencia y Sistemas.
3. El cliente aparece en «sin asignar» de Gestión y en el pozo de Repartir.
4. Una venta directa de freelancer (`sold`) sigue asignada a quien la registra (D7).
5. Interés medio o bajo: sin cambio.

## Requisitos

- **RF-7401** (migración 1, sola): `alter type public.contact_result add value 'awaiting_reply';`
- **RF-7402**: Columnas nuevas:
  - `followups.strike boolean not null default false`: la gestión sumó un strike.
  - `assignment_events.reason text null check (reason in ('vacation', 'day_off', 'retired'))`: motivo del traspaso.
  - Se quitan de la v1: `followups.cover_reason` y `assignment_events.note`.
  - Relleno: `update followups set strike = true where result = 'no_answer'` **no** se hace (no se puede saber cuáles
    contaron): los históricos quedan `false` (D8). Consecuencia aceptada: el primer «No contestó» de cada cliente
    después del pase siempre suma.
- **RF-7403**: `add_followup(p jsonb) returns jsonb` (firma sin cambio):
  - Valida método y resultado (H1.4).
  - `awaiting_reply`: `effective = false`, `strike = false`, no cambia `contact_attempts`, `v_target = 'recapture'`,
    `next_contact_at` = mañana 09:00 Bolivia.
  - `no_answer`: `v_strike_today := exists (followup del cliente con strike = true y fecha Bolivia de created_at =
    hoy)`, salvo reapertura (`v_reopen`), en cuyo caso es `false`. Si `v_strike_today`, no suma ni descarta, mantiene
    `contact_attempts` y programa mañana 09:00; si no, suma 1 y guarda `strike = true` (3 → `lost`, como hoy).
  - Exclusividad (D4): después de `can_work_prospect`, si `v_pr.assigned_to is not null and v_pr.assigned_to <>
    auth.uid()` y el responsable está activo → `forbidden`. Si está inactivo (D14), el cliente pasa a quien registra,
    con `assignment_events (from_user = anterior, to_user = auth.uid(), reason = 'retired')`. Se quita `cover_reason`.
  - Respuesta: agrega `strike_counted boolean` y `strike_today boolean` (después de registrar).
- **RF-7404**: `assign_prospects(p_ids uuid[], p_to uuid)` con **la firma y el cuerpo de producción** (se descarta la
  firma de 4 argumentos de la v1) más una validación previa sobre toda la selección (D11, D15): para cada fila con
  responsable activo distinto de `p_to`: si existe una gestión de ese responsable sobre el cliente → `invalid_input`
  detalle `in_followup`; si no, si «Recibido el» no es hoy y `uncontacted_days <= 5` → `invalid_input` detalle
  `too_soon`. `in_followup` tiene prioridad. No se modifica ninguna fila. Responsable inactivo: pasa. El cálculo de
  `uncontacted_days` vive en una función interna `public._uncontacted_days(p_prospect uuid) returns integer`
  (`stable`, `security definer`, `search_path = ''`, sin `grant` a `authenticated`) que usan `assign_prospects`,
  `get_prospect` y `list_followup_status`, para que las tres digan lo mismo.
- **RF-7405**: `my_contacts()` (la bandeja «Mis contactos» de `InboxPage`) agrega por fila `strike_today boolean`;
  su `last_result` reconoce `awaiting_reply`. `strike_today` = existe una gestión del cliente con `strike = true` y
  fecha Bolivia de `created_at` = hoy.
  `get_prospect(uuid)` agrega `strike_today`, `can_register boolean` (activo y: sin responsable y líder de la sucursal,
  o responsable = quien consulta, o responsable inactivo y líder), `uncontacted_days integer` (nulo si no aplica) y
  `assign_block text` (nulo, `'in_followup'` o `'too_soon'`, con la regla de RF-7404); ajusta `can_assign` (falso si
  `assign_block` no es nulo); en el historial, `reason` en cada `assignment`.
- **RF-7406**: Lógica pura con pruebas Vitest:
  - `src/features/followup/followupRules.ts`: `ContactResult` suma `'awaiting_reply'`;
    `resultsForMethod(method: ContactMethod): ContactResult[]` (H1.2);
    `strikeHint(attempts: number, strikeToday: boolean): string` → «quedan N de 3» / «hoy ya contó · no suma».
    Se quitan de la v1 `CoverReason`, `COVER_REASON_LABEL`, `needsCoverReason` y `coverReason`/`needsCover` de
    `followupMissing` (vuelve a su firma original).
  - `src/features/prospects/transferRules.ts` (reemplaza `reassignRules.ts` de la v1):
    `type TransferReason = 'vacation' | 'day_off' | 'retired'`, `TRANSFER_REASON_LABEL` (Vacaciones, Libre, Retirado);
    `suggestTransferQuotas(total: number, recipients: { id: string; load: number }[]): Record<string, number>`:
    reparte `total` dando cada cliente a quien tenga menor `load + recibidos` (empate: el primero de la lista); con
    `total = 0` o sin personas, todo en 0;
    `transferReady(total: number, quotas: Record<string, number>, reason: TransferReason | null): boolean`: hay
    motivo, `total > 0`, ningún cupo negativo y la suma es `total`.
  - `src/features/prospects/transferRules.ts` también: `UNCONTACTED_LIMIT = 5`;
    `uncontactedLabel(days: number | null): string | null` → «Sin contactar · N días» si `days > 5`, si no `null`;
    `assignBlockMessage(detail: string): string | null` → los textos de H4.3 (`too_soon`) y H4.4 (`in_followup`).
- **RF-7407**: Etiquetas: `awaiting_reply` → «Esperando respuesta» en `RESULT_LABEL`, `labels.ts` (actividad,
  agenda, filtros) y exportación; motivos de traspaso `vacation` «Vacaciones», `day_off` «Libre», `retired`
  «Retirado». La columna de Excel «No contestó seguidos» pasa a «Strikes (llamadas sin respuesta)». Historial de la
  ficha: un traspaso se lee «Traspasado de {from} a {to} · {motivo}».
  Métricas de actividad: «Esperando respuesta» cuenta en Mensajes y no en Efectivos ni en No contestó.
- **RF-7408**: `submit_capture(jsonb)`: con `patch_function` en modo tolerante (si el texto no está, avisa con
  `raise notice` y sigue), reemplazar en el bloque «interés alto» la elección de responsable y la inserción de
  `assignment_events` para que quede `assigned_to = null`, conservando el paso a `interested` y su `stage_event`.
  La variable `v_owner` puede quedar sin uso.
- **RF-7409**: Bandeja: en la subpestaña «No contestó», una fila cuyo último resultado es «Esperando respuesta» muestra
  esa etiqueta junto a los puntos de strikes. Se quita del diálogo el bloque «¿Por qué lo atiendes tú?» de la v1. La
  ficha muestra «Registrar contacto» solo con `can_register` (si no, el texto de H3.2); el botón «Seguimiento» de
  Captaciones/Seguimientos (`ContactDialog`) muestra el mismo texto en lugar del diálogo cuando no se puede registrar.
- **RF-7410**: Reverso `specs/074-…/reverso.sql`: restaura las funciones previas (cuerpos de
  `codex/funciones-vivas.sql`), borra las funciones y columnas nuevas. El valor de enum queda sin uso (documentado).
- **RF-7411**: Funciones nuevas, `security definer`, `search_path = ''`, solo `authenticated`:
  - `transfer_preview(p_from uuid) returns jsonb`: `{ from: {id, full_name, active, branch_id}, clients: [{id,
    full_name, stage, next_contact_at, last_contacted_at}], recipients: [{id, full_name, role, load}] }`. `clients` =
    en proceso de `p_from`, en el orden de reparto (D10: `next_contact_at` ascendente con nulos primero, luego
    `client_created_at`). `recipients` = activos de la sucursal con rol `field_assistant`, `field_supervisor` o
    `branch_manager`, distintos de `p_from`; `load` = sus clientes en proceso. Sin `leads_branch` de la sucursal de
    `p_from` → `forbidden`; persona inexistente → `not_found`.
  - `transfer_clients(p_from uuid, p_reason text, p_quotas jsonb, p_exclude uuid[] default '{}') returns jsonb`:
    `p_quotas` = `[{"to_user": uuid, "n": int}]`. Valida permisos y errores de H6.8–9 antes de modificar nada; bloquea
    las filas (`for update`); recorre los clientes en el orden de reparto y los asigna en ronda entre quienes tienen
    cupo (como `distribute_prospects`); inserta un `assignment_events (from_user = p_from, to_user, actor_id,
    reason)` por cliente. Devuelve `{ moved: int, by_user: {uuid: int} }`.
  - `transfer_pending() returns jsonb`: personas **inactivas** de las sucursales que lidera quien consulta, con su
    cantidad de clientes en proceso (> 0): `[{id, full_name, branch_id, clients}]`.

- **RF-7412**: `list_followup_status(f jsonb, p_limit integer, p_offset integer)` (firma sin cambio; md5 local de
  partida `f05210e6…`): con `patch_function` estricto,
  - nuevo filtro `f ->> 'uncontacted'` (booleano, vacío = falso): si es verdadero, solo filas con
    `uncontacted_days > 5`, ordenadas por `uncontacted_days` descendente (luego el orden actual);
  - cada fila agrega `uncontacted_days` (de `_uncontacted_days`, o el mismo cálculo en conjunto para no hacerlo fila
    por fila; debe dar lo mismo);
  - la respuesta agrega `uncontacted_total integer`: cantidad con `uncontacted_days > 5` sobre el mismo conjunto que
    `by_tab` (todos los filtros salvo la pestaña y el propio interruptor).
- **RF-7413**: Pantalla Seguimientos (`FollowupStatusView.tsx`): parámetro de URL `sin_contactar_5d` (booleano) en el
  esquema de búsqueda de `/gestion`, interruptor con el mismo estilo de «Solo vencidos» y la cantidad
  (`uncontacted_total`), marca «Sin contactar · N días» en tabla y tarjetas (con `uncontactedLabel`), filtro nuevo en
  `FollowupStatusFilters` (`uncontacted?: boolean`), columna en `exportFollowups.ts`. `AssignSelection` muestra
  `assignBlockMessage` cuando `assign_prospects` rechaza con `too_soon` o `in_followup`.

## Criterios de éxito

- Cada escenario de H1–H6 tiene una prueba pgTAP, una prueba Vitest o un `ok()` de QA en el navegador.
- La encargada traspasa los 40 clientes de una persona entre tres compañeros en menos de un minuto, sin elegir cliente
  por cliente, y ninguno de los que reciben se lleva solo los urgentes.
- Ningún cliente en proceso queda con un responsable dado de baja sin que Gestión lo avise.
- Reproducción del 2026-12-15 (tres «Mensaje → …» en minutos) deja al cliente **activo**.
- Tres «No contestó» por llamada en el mismo día dejan **1** strike.
- Ninguna prueba existente deja de pasar respecto a la línea base (`linea-base-pgtap.txt`). Pruebas existentes que
  cambian porque la 074 cambia el contrato (2026-12-15):
  - `capture_high_interest_test.sql`: el interés alto queda sin responsable y sin `assignment_events` (D6). En rojo
    hasta la implementación.
  - `followup_test.sql`: el 2.º «No contestó» pasa de `message` a `whatsapp_call`; los strikes 1 y 2 se mueven a días
    anteriores con `pg_temp.backdate_074`. La gestión del supervisor en un cliente de la auxiliar (065 D6) pasa a
    esperar `forbidden` (D4).
  - v2 (2026-12-15): se deshizo el `'vacation'` / `cover_reason` de la v1. Lista exacta:
    - `followup_test.sql` (supervisor en cliente ajeno) y `rejected_063_test.sql` (supervisor rechaza ficha ajena):
      esperan `forbidden` (D4, reemplaza 065 D6).
    - `take_on_followup_test.sql`: la gestión del encargado en un cliente con responsable pasa a `throws_ok … forbidden`
      (plan 4 → 5).
    - `agent_assigned_test.sql` y `referrals_supervisor_test.sql`: sin cambio de fondo (el cliente reasignado ya cumple
      D11: sin contactar hace meses, o recibido hoy).
    - `agenda_reassign_test.sql` y `contact_priority_test.sql`: los clientes que se reasignan pasan a +5 días sin contactar
      (captados hace 9 días, asignados hace 7–8), porque con D11 un atrasado de 3 días ya no se reasigna suelto.
    - `supervisor_branch_lead_test.sql`: P5 deja de salir de los datos de la base (cambiaban con el día) y es un cliente
      propio de la auxiliar, sin contactar hace 10 días. Su caso 183 («el supervisor reparte 1 cliente») falla también
      sin la 074: depende de que haya clientes sin asignar captados hoy en la sucursal 5 (dato, no código).
  - `strikes_cover_074_test.sql` → `strikes_transfer_074_test.sql` (122 casos: H1–H7 y estructura).
  - `tests/unit/strikesCover074.test.ts` → `strikesTransfer074.test.ts`.

## Fuera de alcance (después)

- Reabrir en bloque los clientes descartados por «No contesta» cuyos intentos fueron mensajes (consulta de
  diagnóstico disponible si Ventas lo pide).
- Tope o alerta para clientes con muchos «Esperando respuesta» seguidos.
- Marcar al personal como «de vacaciones» con fechas, para que el sistema proponga el traspaso solo (D13 lo deja a
  mano) o devuelva los clientes al volver (D12 lo descarta).
- Priorizar los clientes de interés alto en Repartir.

## Por validar con Ventas

- D3: recordatorio de «Esperando respuesta» a 1 día (o 2).
- D11/H7 (pedido de Jessica): consecuencia en Atrasados de la Agenda (025) y «reasignar los sin contactar» de
  Clientes asignados (020): un atrasado de 1 a 5 días ya no se reasigna suelto; solo «Poner para hoy» o esperar al 6.º
  día. Confirmar que lo esperan así.
- H7: el contador respeta el período de Seguimientos («Este mes» por defecto); un cliente captado el mes pasado sin
  contactar no aparece hasta cambiar el período. Confirmar si prefieren que el interruptor ignore el período.
- H6: dónde está el botón «Traspasar clientes» (modal «Clientes asignados» de Actividad) — confirmar que la encargada
  lo encuentra ahí.
- D6: el volantero que capta interés alto ya no lo deja a la encargada; queda para Repartir (riesgo: el cliente
  caliente espera hasta el reparto de la tarde).
- D8: qué hacer con los clientes ya descartados por mensajes.
- Nombre de la subpestaña «No contestó» (¿«Sin respuesta»?), ahora que incluye «Esperando respuesta».

## Base local = copia de producción (2026-12-15)

La base local se reemplazó por una copia de producción (esquema, datos, usuarios y las 104 migraciones registradas;
sin sesiones ni tokens). `submit_capture` local tiene el mismo md5 que producción (`cc97c4d2…`), así que el bloque
«interés alto» ya está en local y las pruebas lo cubren sin copias a mano. Encima se agregaron, solo en local: las 10
cuentas semilla de `seed.sql` y 4 clientes QA `00000000-0000-4000-8074-*`. Todas las cuentas locales usan la clave
`Captacion.2026`. Respaldo de la base local anterior: `RB-union/respaldos-locales/captacion-local-antes-de-prod-2026-12-15.sql.gz`.

## Nota para Fer (v2, 2026-12-15)

- **Archivos compartidos tocados**: `src/features/followup/{ResultDialog,InboxPage,api,followupRules}.ts(x)`,
  `src/features/prospects/{AssignSelection,ContactDialog,ProspectsPage,api,search}.ts(x)` (+ nuevos
  `TransferDialog.tsx`, `transferRules.ts`; se borran `ReassignFields.tsx` y `reassignRules.ts` de la v1),
  `src/features/client/{ClientPage,api}.ts(x)`, `src/features/monitoring/{AssignedPanel,FollowupStatusView,api,exportFollowups}.ts(x)`,
  `src/features/admin/UsersPage.tsx`.
- **Migraciones, en orden y cada una en su transacción** (el enum no puede ir junto):
  1. `20261223000100_awaiting_reply_enum.sql`
  2. `20261223000200_followup_strikes_transfer.sql`
  Producción tiene huecos en el historial: aplicar solo estas dos (`db query --linked`), no `db push`.
- **Precheck**: md5 de `pg_get_functiondef` en producción (2026-12-15) que los parches esperan — `add_followup`
  `6096091c…`, `assign_prospects` `cc958e80…`, `submit_capture` `cc97c4d2…` (parche tolerante), `get_prospect`
  `aac66af1…`, `my_contacts` `e53135da…`, `my_closed_contacts` `bc196c8f…`, `list_followup_status` `d67d3eda…`.
  Si alguno cambió, la migración aborta (parche estricto).
- **Sin variables de entorno nuevas.**
- **Verificar**: la encargada abre la ficha de un cliente de una auxiliar y ve «Lo sigue …» sin «Registrar contacto»;
  Seguimientos muestra «Sin contactar +5 días · N»; en Actividad › Clientes asignados aparece «Traspasar clientes»;
  la gerencia ve el aviso de Luis Manuel Ortiz Bravo (Guayaramerín, 115 clientes, dado de baja).
- **Volver atrás**: `specs/074-seguimiento-strikes-exclusivo/reverso.sql` (restaura las 7 funciones exactas, borra
  las funciones y columnas nuevas y el registro de la migración 2; el valor de enum queda sin uso) y revertir el
  commit de la app.
- **Riesgos**: (1) app vieja abierta (PWA) registrando «No contestó» por Mensaje recibe error hasta recargar: avisar
  «cierra y abre la app»; (2) desde el pase la encargada y el supervisor **ya no registran** en clientes ajenos y un
  atrasado de 1–5 días no se reasigna suelto (Agenda 025, Clientes asignados 020): avisar a Ventas; (3) el interés
  alto entra sin responsable: hay que repartirlo; (4) `transfer_clients` mueve los clientes de la persona según la
  sucursal de su perfil (hoy no hay clientes en una sucursal distinta de la de su responsable).
