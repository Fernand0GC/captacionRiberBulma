# Encargo para Codex · Spec 074: strikes justos, seguimiento exclusivo y sin asignación automática

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-074`, rama `feat/074-seguimiento-strikes-exclusivo`.
- Lee `CLAUDE.md`, `.specify/memory/constitution.md` y **`specs/074-seguimiento-strikes-exclusivo/spec.md` completa**
  (decisiones D1–D9, historias H1–H5, requisitos RF-7401…RF-7410).
- **Definición viva de cada función que vas a cambiar** (base local = copia exacta de producción, 2026-12-15):
  `specs/074-seguimiento-strikes-exclusivo/codex/funciones-vivas.sql`. Los textos que reemplaces con
  `patch_function` tienen que existir **literalmente** ahí. No te guíes por migraciones viejas: varias funciones
  tienen parches encima.
- Modelos a seguir:
  - Parches por fragmento: `supabase/migrations/20261214000100_supervisor_branch_lead.sql` (helper
    `pg_temp.patch_function` estricto: falla si el texto no está o si aparece dos veces).
  - Valor de enum en migración aparte: `RB-union/pase-063-1-enum.sql` y la migración `20261212000200_rejected_result.sql`
    (también muestra cómo se agregó un resultado nuevo a `add_followup` y a la app).
  - Pantallas: `src/features/followup/ResultDialog.tsx`, `InboxPage.tsx`, `src/features/prospects/AssignSelection.tsx`,
    `src/features/client/ClientPage.tsx`.

## Pruebas que ya existen y hoy fallan

- `supabase/tests/strikes_cover_074_test.sql` (pgTAP, 57 pruebas, 41 en rojo): contrato completo de la base.
  Los errores se comparan como `'ERR:<mensaje>|<detalle>'`, por ejemplo `ERR:invalid_input|cover_reason`.
- `supabase/tests/capture_high_interest_test.sql` (4 en rojo): interés alto sin responsable (D6).
- `tests/unit/strikesCover074.test.ts` (Vitest): lógica pura de RF-7406 y etiquetas de RF-7407.

Deben seguir pasando: `followup_test.sql` (ya adaptada; pasa hoy y debe pasar después), `supervisor_branch_lead_test.sql`,
`take_on_followup_test.sql`, `rejected*`, `agenda_reassign_test.sql`, `assigned_*`, `my_contacts_assigned_test.sql`,
`freelancers_assignment_test.sql`, `submit_capture_test.sql`, `recontacto_test.sql`, `agent_activity_test.sql` y toda
la suite Vitest.

## Qué construir

1. **`supabase/migrations/20261223000100_awaiting_reply_enum.sql`** (ya creada con un comentario): solo
   `alter type public.contact_result add value if not exists 'awaiting_reply';`.

2. **`supabase/migrations/20261223000200_followup_strikes_cover.sql`** (ya creada con un comentario):
   - Columnas de RF-7402 con sus `check`. Sin relleno de datos (D8).
   - **`add_followup(jsonb)`** (RF-7403), por fragmentos:
     - Leer `p ->> 'cover_reason'`.
     - Validar método/resultado: `no_answer` solo con `call` o `whatsapp_call`; `awaiting_reply` solo con `message`.
       Si no: `raise exception 'invalid_input' using detail = 'result'`. Va **después** de la idempotencia por id
       (repetir un id ya guardado sigue devolviendo lo guardado) y antes de cambiar nada.
     - Motivo: si `v_pr.assigned_to is not null and v_pr.assigned_to <> auth.uid()`, exigir `cover_reason` en
       (`retired`, `day_off`, `vacation`), si no `invalid_input` / `cover_reason`; si no hace falta, guardar `null`
       aunque venga. Calcularlo **antes** del bloque que auto-asigna cuando `assigned_to is null`.
     - `no_answer`: `v_strike_today` = existe gestión del cliente con `strike` y
       `(created_at at time zone 'America/La_Paz')::date = (now() at time zone 'America/La_Paz')::date`, salvo
       reapertura (`v_reopen` → false). Con `v_strike_today`: no suma, no descarta, mantiene `contact_attempts`,
       `v_target := 'recapture'`, `v_next := v_tomorrow9`. Si no: la regla de hoy (suma 1; 3 → `lost`) y la gestión
       se guarda con `strike = true`.
     - `awaiting_reply`: `v_attempts := v_pr.contact_attempts` (ni suma ni reinicia; en reapertura 0),
       `v_target := 'recapture'`, `v_next := v_tomorrow9`. `effective = false` (hoy es `v_result <> 'no_answer'`:
       cámbialo para que tampoco sea efectivo `awaiting_reply`).
     - Insertar `strike` y `cover_reason` en `followups`.
     - Respuesta: sumar `strike_counted` (esta gestión sumó) y `strike_today` (después de registrar).
       La rama de idempotencia puede devolverlos también.
   - **`assign_prospects`** (RF-7404): nueva firma
     `assign_prospects(p_ids uuid[], p_to uuid, p_reason text default null, p_note text default null)` con el mismo
     tipo de retorno, mismo `security definer`/`search_path` y el **cuerpo vivo** de `funciones-vivas.sql`, más:
     - Antes de modificar ninguna fila, recorrer las filas: si alguna tiene `assigned_to is not null and
       assigned_to is distinct from p_to` (incluye quitar el responsable con `p_to = null`), exigir `p_reason` en
       (`retired`, `day_off`, `vacation`, `other`) → si no, `invalid_input` / `reason`; con `other`,
       `nullif(trim(p_note), '')` obligatoria → si no, `invalid_input` / `note`. Todo o nada.
     - En `assignment_events` guardar `reason`/`note` (nota recortada) **solo** en las filas que tenían otro
       responsable; en las que no tenían, `null`.
     - Borrar la firma de 2 argumentos (`drop function public.assign_prospects(uuid[], uuid)`), y `revoke`/`grant`
       como la vieja (solo `authenticated`; nada para `anon`/`public`). Las llamadas con 2 argumentos siguen
       funcionando por los `default`.
     - Ojo: `referral_batch_save` y `distribute_prospects` **no** llaman a `assign_prospects` (no los toques).
   - **`my_contacts()`** y **`get_prospect(uuid)`** (RF-7405): `strike_today` por fila / en el cliente; en el
     historial de `get_prospect`, `cover_reason` y `cover_for` (nombre del responsable al momento de la gestión:
     `to_user` de la última `assignment_events` del cliente con `created_at <=` la gestión) en cada `contact`, y
     `reason`/`note` en cada `assignment`.
   - **`submit_capture(jsonb)`** (RF-7408): en el bloque «interés alto» dejar `assigned_to = null` y no insertar
     `assignment_events`; se conserva el paso a `interested` y su `stage_event`. Usa una variante **tolerante** del
     helper (si el texto no está, `raise notice` y sigue) solo para esta función. No toques el bloque `v_sold` (D7).
   - Al final: `notify pgrst, 'reload schema';`.

3. **Reverso** `specs/074-seguimiento-strikes-exclusivo/reverso.sql` (RF-7410): restaura las 5 funciones con los
   cuerpos de `funciones-vivas.sql` (y la firma vieja de `assign_prospects`), borra las columnas nuevas. El valor de
   enum queda.

4. **Dominio** (lo que pide `tests/unit/strikesCover074.test.ts`; firmas exactas en RF-7406):
   `src/features/followup/followupRules.ts` y el módulo nuevo `src/features/prospects/reassignRules.ts`.
   `followupMissing` conserva su comportamiento actual cuando no recibe `opts`.

5. **Datos** (`src/features/followup/api.ts`, `src/features/prospects/api.ts`): `FollowupRow` suma `strike_today`;
   `useAddFollowup` manda `cover_reason`; `useAssign` acepta `reason?` y `note?` y los manda como `p_reason`/`p_note`
   solo si vienen. Tipos del historial de la ficha con los campos nuevos.

6. **Pantallas**. Criterios de aceptación que QA prueba en el navegador (textos exactos):
   1. Diálogo «Registrar contacto»: las opciones de resultado salen de `resultsForMethod(method)`. Con **Mensaje**
      aparece **«Esperando respuesta»** con el subtítulo **«no cuenta como intento»**; con **Llamada WhatsApp**
      aparece **«No contestó»** con el subtítulo de `strikeHint(row.contact_attempts, row.strike_today)`. Al cambiar
      de método, si el resultado elegido ya no está disponible, se borra la elección.
   2. Si `needsCoverReason(row, profile.id)`, arriba de «Resultado» aparece **«¿Por qué lo atiendes tú?»** con tres
      opciones (Retirado / Libre / Vacaciones, radios como los de método) y el texto
      **«Le corresponde a {nombre del responsable}»**. Sin elegir, **Guardar** queda deshabilitado.
   3. Bandeja, subpestaña «No contestó»: si el último resultado es «Esperando respuesta», la fila lo muestra junto a
      los puntos de strikes (RF-7409).
   4. Reasignar (Gestión, Agenda de recontacto con `useAssignSelection`, y el selector de responsable de la ficha):
      si `reassignNeedsReason(filas, destino)`, antes de confirmar se pide **«¿Por qué cambias el responsable?»**
      con Retirado / Libre / Vacaciones / Otro; con «Otro», **«Observación»** obligatoria (máx. 300). En
      «Repartir entre varios» (los `buckets` de `AssignSelection`) se pide una sola vez y se usa en todas las
      llamadas. En la ficha, el `select` no reasigna al instante si hace falta motivo: abre ese mismo paso.
   5. Historial de la ficha: gestión de quien cubre → «… · cubre a {cover_for} ({motivo})»; reasignación con
      motivo → «… · {motivo}» y la observación si hay.
   6. Etiquetas RF-7407 (`RESULT_LABEL`, `src/features/monitoring/labels.ts`, `exportFollowups.ts`): «Esperando
      respuesta»; la columna de Excel «No contestó seguidos» pasa a «Strikes (llamadas sin respuesta)».
   7. Si la base rechaza, el diálogo muestra el mensaje y no se cierra; al acertar, la pantalla se actualiza sin
      recargar. Celular de 360 px: los diálogos no desbordan.

## Límites

- No modifiques pruebas existentes (`supabase/tests/*`, `tests/unit/*`) ni migraciones anteriores.
- No toques `distribute_prospects`, `referral_batch_save`, `can_work_prospect`, `update_prospect`, Planificación,
  Metas ni Ventas.
- Sin dependencias nuevas. Sin `config.toml` ni `.env*`. Sin commit ni push.
- TypeScript estricto, sin `any`. Mismo formato que los archivos vecinos.

## Cómo comprobar

No tienes Docker: QA corre la base y el navegador.

```sh
corepack pnpm exec vitest run
corepack pnpm typecheck
corepack pnpm lint
```

Antes de entregar, relee la migración completa buscando líneas cortadas, comillas de `patch_function` mal escapadas o
paréntesis sin cerrar.

## Qué entregar

Un resumen corto con: archivos cambiados; salida de los comandos; dónde se resuelve cada criterio (H1–H5, RF);
decisiones propias.
