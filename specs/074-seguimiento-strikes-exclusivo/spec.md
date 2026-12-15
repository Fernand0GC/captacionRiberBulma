# Especificación: Captación · Strikes justos, seguimiento exclusivo y reparto sin asignación automática

**Rama**: `feat/074-seguimiento-strikes-exclusivo` · **Worktree**: `worktrees/captacion-074` · **Creada**: 2026-12-15 ·
**Estado**: **Implementada en local (2026-12-15)**, sin push ni producción. Evidencia sobre la base local = copia de
producción: pgTAP `strikes_cover_074_test.sql` 57/57, suite completa 95 archivos sin diferencias frente a
`linea-base-pgtap.txt`; ciclo `reverso.sql` → migraciones OK (las 6 funciones vuelven con el md5 de producción);
Vitest 983/983; typecheck, lint y build OK; navegador 22/22 (`qa/qa-navegador.mjs`). Desarrollo: Codex `gpt-6-sol`
(paso 1, 106.611 tokens, sin correcciones). QA: Claude.

**Origen**: observaciones de Ventas (2026-12-15) sobre registro, asignación, exclusividad del seguimiento y los
3 strikes. Análisis con reproducción en local el mismo día: con la cuenta `aux.verdolago` se registraron tres
«Mensaje → No contestó» en minutos y el cliente quedó **Descartado** («No contesta (3 intentos)»). El usuario aprobó
las tres recomendaciones del análisis (2026-12-15). Modifica la **001** (FR-011d, FR-035, FR-037), la regla de intentos
de `add_followup` (001 / migración `20261028000900_followup.sql`) y la **065** D6 (el supervisor registra gestiones en
clientes ajenos, ahora con motivo).

## Qué resuelve

- La auxiliar que escribe por WhatsApp ya no «quema» al cliente: un mensaje sin respuesta no es un strike.
- Un cliente no se puede descartar en cinco minutos: cuenta como máximo un strike por día.
- El cliente es de quien lo tiene asignado. Si la encargada, el supervisor o la gerencia lo atienden o lo reasignan,
  dejan escrito por qué (retiro, día libre, vacaciones), y eso queda en el historial.
- Ningún cliente se asigna solo al captarlo: todos pasan por el reparto de la encargada o del supervisor.

## Lo que ya funciona y no se toca

- **Autor de la captación**: `update_prospect(uuid, jsonb)` no cambia `created_by` ni `client_created_at`
  (verificado en la base local 2026-12-15). La observación de Ventas sobre el registro ya se cumple.
- **Quién asigna**: `assign_prospects` y `distribute_prospects` exigen `is_branch_lead()` / `leads_branch()`
  (encargado, supervisor desde la 065, jefe de ventas, gerencia, Sistemas). Sin cambio.
- **Quién puede registrar gestiones**: `can_work_prospect(smallint, uuid)` sigue igual (el asignado, o un líder de la
  sucursal). Lo nuevo es el **motivo obligatorio**, no un bloqueo.
- **Auto-tomar un cliente sin responsable**: `add_followup` asigna a quien registra si el cliente no tiene
  responsable (solo un líder puede hacerlo). Se conserva: es «asignarse a sí mismo», que la observación permite.

## Cómo encaja en el sistema

- Base: `add_followup(jsonb)`, `assign_prospects(uuid[], uuid)`, `submit_capture(jsonb)`, `get_prospect(uuid)`,
  `list_my_followups(text)` y las tablas `followups` y `assignment_events`. Cambios por fragmento con
  `pg_temp.patch_function` (patrón de la 017/048/065) para no pisar parches de producción.
- Pantallas que se extienden (no hay pantallas nuevas):
  - Diálogo de resultado `src/features/followup/ResultDialog.tsx` (Mis contactos y ficha del cliente).
  - Bandeja `src/features/followup/InboxPage.tsx` (subpestaña «No contestó» y sus puntos de strikes).
  - Selector de reasignación `src/features/prospects/AssignSelection.tsx` (Gestión, Agenda de recontacto) y la ficha
    `src/features/client/ClientPage.tsx` (selector de responsable e historial).
  - Etiquetas: `src/features/followup/followupRules.ts`, `src/features/monitoring/labels.ts`,
    `src/features/monitoring/exportFollowups.ts`.
- **No se toca**: `distribute_prospects` y `referral_batch_save` (solo asignan clientes sin responsable o recién
  creados, sin dueño anterior), `can_work_prospect`, `update_prospect`, Planificación, Metas, Ventas.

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
- **D4 · Atender un cliente ajeno exige motivo.** Si quien registra la gestión no es el responsable asignado (y el
  cliente tiene responsable), debe elegir el motivo: **Retirado**, **Libre** (día libre) o **Vacaciones**. Queda en la
  gestión y se ve en el historial. No se bloquea: si nadie cubre a la persona ausente, el cliente queda abandonado.
  Aprobado 2026-12-15.
- **D5 · Reasignar exige motivo.** Cambiar de responsable a un cliente que **ya tiene** uno pide el motivo: Retirado,
  Libre, Vacaciones u **Otro** (con observación obligatoria). La primera asignación (de «sin asignar» a alguien) no
  pide motivo. Se agrega «Otro» porque en la práctica también se reasigna para equilibrar la carga; sin esa opción la
  encargada elegiría un motivo falso. **Por validar con Ventas.**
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
  `pase-063-1-enum.sql`).

## Vocabulario

- **Strike**: llamada sin respuesta que cuenta para el descarte automático (3 strikes → Descartado,
  «No contesta (3 intentos)»). Se guarda en `followups.strike = true`.
- **Líder de la sucursal**: quien pasa `leads_branch(branch_id)`: encargado, supervisor, jefe de ventas, gerencia,
  Sistemas.
- **Cliente ajeno**: cliente con responsable asignado distinto de quien actúa.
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

### H3 · Cubrir a un compañero con motivo (P1)

1. **Dado** un cliente asignado a la auxiliar, **cuando** la encargada (o el supervisor de la sucursal) registra una
   gestión, **entonces** el diálogo le pide «¿Por qué lo atiendes tú?» con Retirado / Libre / Vacaciones; sin elegir,
   «Guardar» queda deshabilitado.
2. Con motivo, la gestión se guarda con `cover_reason` y el cliente **sigue asignado a la auxiliar**.
3. En la ficha, el historial muestra «Encargada Verdolago · cubre a Auxiliar Verdolago (Vacaciones)».
4. **Dado** un cliente asignado a la propia encargada, o sin responsable, **cuando** ella registra una gestión,
   **entonces** no se pide motivo (y si no tenía responsable, queda asignado a ella, como hoy).
5. Permiso: una auxiliar que no es la responsable sigue recibiendo `forbidden` (sin cambio).
6. Error: `add_followup` de un líder sobre un cliente ajeno sin `cover_reason`, o con un valor fuera de
   (`retired`, `day_off`, `vacation`) → `invalid_input`, detalle `cover_reason`. El responsable que manda
   `cover_reason` no recibe error: se guarda `null`.

### H4 · Reasignar con motivo (P1)

1. **Dado** clientes con responsable, **cuando** la encargada los reasigna desde Gestión, la Agenda de recontacto o la
   ficha, **entonces** debe elegir motivo (Retirado, Libre, Vacaciones, Otro); con «Otro» la observación es
   obligatoria. Queda en `assignment_events.reason` / `note`, y el historial muestra «Reasignado de X a Y ·
   Vacaciones».
2. **Dado** clientes sin responsable, **cuando** los asigna, **entonces** no se pide motivo (`reason` queda nulo).
3. **Dado** una selección mixta (con y sin responsable), **entonces** se pide motivo una vez y se guarda solo en las
   filas que tenían responsable distinto del nuevo.
4. Error: `assign_prospects` sobre un cliente con otro responsable y sin `p_reason` → `invalid_input`, detalle
   `reason`; con `p_reason = 'other'` y `p_note` vacía → `invalid_input`, detalle `note`. Nada se reasigna (todo o
   nada).
5. Permiso: sin cambio (auxiliar → `forbidden`; supervisor de otra sucursal → `forbidden`).
6. Repartir (`distribute_prospects`) y la carga de referidos (`referral_batch_save`) no piden motivo.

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
  - `followups.cover_reason text null check (cover_reason in ('retired', 'day_off', 'vacation'))`.
  - `assignment_events.reason text null check (reason in ('retired', 'day_off', 'vacation', 'other'))` y
    `assignment_events.note text null check (char_length(note) <= 300)`.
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
  - Motivo: si `v_pr.assigned_to is not null and v_pr.assigned_to <> auth.uid()`, exige `p ->> 'cover_reason'` válido
    (H3.6) y lo guarda; si no, guarda `null`.
  - Respuesta: agrega `strike_counted boolean` y `strike_today boolean` (después de registrar).
- **RF-7404**: `assign_prospects(p_ids uuid[], p_to uuid, p_reason text default null, p_note text default null)
  returns <igual que hoy>`. Se **elimina** la firma de 2 argumentos (evita ambigüedad en PostgREST) y se crea la nueva
  copiando el cuerpo vivo y cambiando solo lo necesario; mismos `grant`/`revoke`. Valida motivo por fila (H4) antes de
  modificar nada; guarda `reason` y `note` (recortada, `nullif` vacía) en `assignment_events`.
- **RF-7405**: `my_contacts()` (la bandeja «Mis contactos» de `InboxPage`) agrega por fila `strike_today boolean`;
  su `last_result` reconoce `awaiting_reply`. `strike_today` = existe una gestión del cliente con `strike = true` y
  fecha Bolivia de `created_at` = hoy.
  `get_prospect(uuid)` agrega `strike_today` al cliente, `cover_reason` y `cover_for` (nombre del responsable en ese
  momento: el `to_user` de la última `assignment_event` anterior a la gestión) en cada `contact`, y `reason`/`note` en
  cada `assignment` del historial.
- **RF-7406**: Lógica pura con pruebas Vitest (`tests/unit/strikesCover074.test.ts`):
  - En `src/features/followup/followupRules.ts`: `ContactResult` suma `'awaiting_reply'`;
    `type CoverReason = 'retired' | 'day_off' | 'vacation'` y `COVER_REASON_LABEL`;
    `resultsForMethod(method: ContactMethod): ContactResult[]` (H1.2);
    `needsCoverReason(row: { assigned_to: string | null }, userId: string): boolean`;
    `FollowupDraft` suma `coverReason?: CoverReason | null` (opcional, para no romper usos actuales) y
    `followupMissing(draft, opts?: { needsCover?: boolean })` exige el motivo solo si `needsCover`;
    `strikeHint(attempts: number, strikeToday: boolean): string` → «quedan N de 3» / «hoy ya contó · no suma».
  - Módulo nuevo `src/features/prospects/reassignRules.ts`:
    `type ReassignReason = 'retired' | 'day_off' | 'vacation' | 'other'`, `REASSIGN_REASON_LABEL`,
    `reassignNeedsReason(rows: { assigned_to: string | null }[], to: string): boolean`,
    `reassignMissing(needsReason: boolean, reason: ReassignReason | null, note: string): boolean`.
- **RF-7407**: Etiquetas: `awaiting_reply` → «Esperando respuesta» en `RESULT_LABEL`, `labels.ts` (actividad,
  agenda, filtros) y exportación; motivos `retired` «Retirado», `day_off` «Libre», `vacation` «Vacaciones»,
  `other` «Otro». La columna de Excel «No contestó seguidos» pasa a «Strikes (llamadas sin respuesta)».
  Métricas de actividad: «Esperando respuesta» cuenta en Mensajes y no en Efectivos ni en No contestó.
- **RF-7408**: `submit_capture(jsonb)`: con `patch_function` en modo tolerante (si el texto no está, avisa con
  `raise notice` y sigue), reemplazar en el bloque «interés alto» la elección de responsable y la inserción de
  `assignment_events` para que quede `assigned_to = null`, conservando el paso a `interested` y su `stage_event`.
  La variable `v_owner` puede quedar sin uso.
- **RF-7409**: Bandeja: en la subpestaña «No contestó», una fila cuyo último resultado es «Esperando respuesta» muestra
  esa etiqueta junto a los puntos de strikes. El diálogo muestra el selector de motivo (H3) arriba de «Resultado».
- **RF-7410**: Reverso `specs/074-…/reverso.sql`: restaura las funciones previas (cuerpos guardados en el precheck),
  borra columnas nuevas. El valor de enum no se puede quitar: queda sin uso (documentado).

## Criterios de éxito

- Cada escenario de H1–H5 tiene una prueba pgTAP, una prueba Vitest o un `ok()` de QA en el navegador.
- Reproducción del 2026-12-15 (tres «Mensaje → …» en minutos) deja al cliente **activo**.
- Tres «No contestó» por llamada en el mismo día dejan **1** strike.
- Ninguna prueba existente deja de pasar respecto a la línea base (`linea-base-pgtap.txt`). Pruebas existentes que
  cambian porque la 074 cambia el contrato (2026-12-15):
  - `capture_high_interest_test.sql`: el interés alto queda sin responsable y sin `assignment_events` (D6). En rojo
    hasta la implementación.
  - `followup_test.sql`: el 2.º «No contestó» pasa de `message` a `whatsapp_call`; los strikes 1 y 2 se mueven a días
    anteriores con `pg_temp.backdate_074` para seguir probando «3 strikes → Descartado»; la gestión del supervisor en
    un cliente de la auxiliar (065 D6) manda `cover_reason`. Pasa antes y después.
  - Agregan motivo (`'vacation'` / `cover_reason`) a una llamada que reasigna un cliente con responsable o cubre a
    otra persona, sin cambiar lo que verifican: `agenda_reassign_test.sql` (2), `agent_assigned_test.sql`,
    `contact_priority_test.sql`, `referrals_supervisor_test.sql`, `rejected_063_test.sql`, `take_on_followup_test.sql`,
    `supervisor_branch_lead_test.sql` (2).

## Fuera de alcance (después)

- Reabrir en bloque los clientes descartados por «No contesta» cuyos intentos fueron mensajes (consulta de
  diagnóstico disponible si Ventas lo pide).
- Tope o alerta para clientes con muchos «Esperando respuesta» seguidos.
- Marcar al personal como «de vacaciones» en el sistema para que el motivo se proponga solo.
- Priorizar los clientes de interés alto en Repartir.

## Por validar con Ventas

- D3: recordatorio de «Esperando respuesta» a 1 día (o 2).
- D5: opción «Otro» al reasignar.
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

## Nota para Fer

- **Archivos compartidos tocados**: `src/features/followup/{ResultDialog,InboxPage,api,followupRules}.ts(x)`,
  `src/features/prospects/{AssignSelection,api,search}.ts(x)` (+ nuevos `ReassignFields.tsx`, `reassignRules.ts`),
  `src/features/client/{ClientPage,api}.ts(x)`, `src/features/monitoring/exportFollowups.ts`.
- **Migraciones, en orden y cada una en su transacción** (el enum no puede ir junto):
  1. `20261223000100_awaiting_reply_enum.sql`
  2. `20261223000200_followup_strikes_cover.sql`
  Producción tiene huecos en el historial: aplicar solo estas dos (`db query --linked`), no `db push`.
- **Precheck**: md5 de producción (2026-12-15) que los parches esperan — `add_followup` `6096091c…`, `assign_prospects`
  `cc958e80…`, `submit_capture` `cc97c4d2…`, `get_prospect` `aac66af1…`, `my_contacts` `e53135da…`, `my_closed_contacts`
  `bc196c8f…`. Si alguno cambió, la migración aborta (parche estricto) salvo `submit_capture` (tolerante).
- **Sin variables de entorno nuevas.**
- **Verificar**: en la app, «Registrar contacto» con Mensaje muestra «Esperando respuesta»; la encargada en un cliente
  ajeno ve «¿Por qué lo atiendes tú?».
- **Volver atrás**: `specs/074-seguimiento-strikes-exclusivo/reverso.sql` (restaura las 6 funciones exactas y borra
  columnas; el valor de enum queda sin uso) y revertir el commit de la app.
- **Riesgos**: (1) quien tenga la app vieja abierta y registre «No contestó» por Mensaje recibe error hasta recargar
  (PWA, avisar «cierra y abre la app»); (2) desde el pase, reasignar en Gestión/Agenda/ficha pide motivo: avisar a
  Ventas; (3) los clientes de interés alto ya no tienen responsable al captarse: la encargada debe repartirlos.
