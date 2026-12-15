# Encargo para Codex · Spec 074 v2: un cliente = una persona, traspaso por ausencia y «Sin contactar +5 días»

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-074`, rama `feat/074-seguimiento-strikes-exclusivo`.
- Lee `CLAUDE.md`, `.specify/memory/constitution.md` y **`specs/074-seguimiento-strikes-exclusivo/spec.md` completa**
  (v2: decisiones D1–D16, historias H1–H7, requisitos RF-7401…RF-7413). La v2 **reemplaza** la exclusividad de la v1
  («cubrir con motivo», «reasignar con motivo»). Se conservan H1, H2 y H5 de la v1.
- **Definición viva de cada función que cambias** (la base local está otra vez igual a producción; la v1 se quitó con
  `reverso.sql`): `specs/074-seguimiento-strikes-exclusivo/codex/funciones-vivas.sql`, con md5 de producción. Los
  textos que reemplaces con `patch_function` tienen que existir **literalmente** ahí. Ahora incluye
  `list_followup_status`.
- Tu trabajo del paso 1 (commit `21936d1`) sirve de base para H1, H2 y H5: la lógica de strikes de `add_followup`,
  `awaiting_reply`, `submit_capture`, `my_contacts`, `strike_today` y las pantallas de strikes **se conservan**.
- Modelos: parches `supabase/migrations/20261214000100_supervisor_branch_lead.sql`; modal
  `src/features/monitoring/AssignedPanel.tsx`; selección/reparto `src/features/prospects/AssignSelection.tsx`
  (`distribute_prospects` muestra cómo repartir en ronda).

## Pruebas que ya existen y hoy fallan

- `supabase/tests/strikes_transfer_074_test.sql` (pgTAP, 122 casos, 88 en rojo): contrato completo de la base.
  Errores como `'ERR:<mensaje>|<detalle>'`, por ejemplo `ERR:invalid_input|too_soon`.
- `supabase/tests/capture_high_interest_test.sql` (4 en rojo, D6), `followup_test.sql`, `rejected_063_test.sql` y
  `take_on_followup_test.sql` (1 en rojo cada una: ahora esperan `forbidden`, D4).
- `tests/unit/strikesTransfer074.test.ts` (Vitest): `transferRules.ts` y lo que queda de `followupRules.ts`.

Deben seguir pasando (ya adaptadas): `agenda_reassign_test.sql`, `contact_priority_test.sql`, `agent_assigned_test.sql`,
`referrals_supervisor_test.sql`, `supervisor_branch_lead_test.sql` (salvo su caso 183, que falla por datos antes de la
074), `my_contacts_assigned_test.sql`, `freelancers_assignment_test.sql`, `submit_capture_test.sql`,
`recontacto_test.sql`, `agent_activity_test.sql`, `followup_status*` y toda la suite Vitest.

No tienes Docker: no puedes correr pgTAP. Escribe con cuidado; QA (Claude) las corre y te devuelve lo que falle.

## Qué construir

1. **Migración 1** `supabase/migrations/20261223000100_awaiting_reply_enum.sql`: sin cambio.

2. **Migración 2**: renombra `20261223000200_followup_strikes_cover.sql` a
   **`20261223000200_followup_strikes_transfer.sql`** y **reescríbela** para la v2 (nunca salió de local, D9):
   - Columnas RF-7402: `followups.strike`, `assignment_events.reason` con `check (reason in ('vacation', 'day_off',
     'retired'))`. **Sin** `followups.cover_reason` ni `assignment_events.note`.
   - **`public._uncontacted_days(p_prospect uuid) returns integer`** (RF-7404, vocabulario de la spec): `stable`,
     `security definer`, `search_path = ''`, `revoke all … from public, anon, authenticated` (interna). Nulo si el
     cliente no está en proceso (`status <> 'active'` o etapa `sale`/`lost`), si no tiene responsable, si su
     responsable está inactivo o si existe una gestión con `actor_id` = responsable actual. Si no:
     `hoy_Bolivia − greatest(fecha_Bolivia(client_created_at), fecha_Bolivia(último assignment_events.created_at con
     to_user = assigned_to))` (sin evento → solo la captación).
   - **`add_followup(jsonb)`** (RF-7403): lo del paso 1 para strikes y `awaiting_reply`, **sin** `cover_reason`, más la
     exclusividad D4/D14: después de `can_work_prospect`, si el cliente tiene responsable distinto de `auth.uid()`:
     responsable activo → `raise exception 'forbidden'`; inactivo → el cliente pasa a quien registra
     (`assigned_to = auth.uid()`) con `assignment_events (from_user = anterior, to_user = auth.uid(), actor_id =
     auth.uid(), reason = 'retired')`. La idempotencia por id sigue primero.
   - **`assign_prospects(p_ids uuid[], p_to uuid)`**: **firma y cuerpo de producción** (borra la de 4 argumentos si
     existe), más una validación previa sobre toda la selección (RF-7404) antes de modificar nada: para cada fila con
     responsable **activo** distinto de `p_to` (incluye `p_to = null`): si el responsable tiene gestiones sobre el
     cliente → marca `in_followup`; si no, si la fecha Bolivia de su último evento de asignación no es hoy y
     `coalesce(_uncontacted_days(id), 0) <= 5` → marca `too_soon`. Al final: si hubo algún `in_followup` →
     `invalid_input` detalle `in_followup`; si no, si hubo `too_soon` → detalle `too_soon`. Mismos `grant` que hoy.
   - **`get_prospect(uuid)`** (RF-7405): `strike_today`, `can_register`, `uncontacted_days`, `assign_block`
     (`null` | `'in_followup'` | `'too_soon'`, la misma regla de `assign_prospects`), `can_assign` falso si
     `assign_block` no es nulo; en el historial, `reason` en cada `assignment`. Quita `cover_reason`/`cover_for`.
   - **`my_contacts()`**: `strike_today` y `awaiting_reply` como en el paso 1. `my_closed_contacts()` solo si lo
     necesitas para la etiqueta (como en el paso 1).
   - **`submit_capture(jsonb)`** (RF-7408): igual que en el paso 1 (parche tolerante).
   - **`list_followup_status(jsonb, integer, integer)`** (RF-7412), con `patch_function` estricto: filtro
     `f ->> 'uncontacted'` (`coalesce(nullif(…, '')::boolean, false)`), `uncontacted_days` por fila (debe dar lo
     mismo que `_uncontacted_days`; puedes calcularlo en conjunto en el CTE `scope`), `uncontacted_total` sobre el
     conjunto de `scope` (todos los filtros salvo pestaña, `overdue`/`stale_days` sí aplican, y sin el interruptor:
     cuéntalo sobre las filas de `filtered` calculadas **sin** la condición `uncontacted`), y con el interruptor
     encendido ordenar por `uncontacted_days desc` primero.
   - **Funciones nuevas** RF-7411 (`transfer_preview`, `transfer_clients`, `transfer_pending`), `security definer`,
     `search_path = ''`, solo `authenticated`. Detalles:
     - Errores en este orden en `transfer_clients`: permisos (`app_is_active`, `leads_branch` de la sucursal de
       `p_from`) → `forbidden`; persona inexistente → `not_found`; motivo → `invalid_input`/`reason`; cada
       `to_user` (existe, activo, rol `field_assistant`/`field_supervisor`/`branch_manager`, misma sucursal,
       `<> p_from`, `n >= 0`) → `invalid_input`/`to_user`; suma de `n` ≠ clientes en proceso de `p_from` menos
       `p_exclude` → `invalid_input`/`quotas`. Recién entonces bloquea (`for update`) y mueve.
     - Orden de reparto (D10): `next_contact_at asc nulls first, client_created_at, id`. Ronda en el orden de
       `p_quotas`, saltando a quien ya completó su cupo. Actualiza `assigned_to`, `updated_at`, `updated_by` como
       `assign_prospects`, e inserta un `assignment_events` por cliente con `reason`.
     - `transfer_pending()`: para quien no lidera ninguna sucursal devuelve `[]`.
   - Al final: `notify pgrst, 'reload schema';`.

3. **Reverso** `specs/074-seguimiento-strikes-exclusivo/reverso.sql` (RF-7410): restaura las 7 funciones de
   `funciones-vivas.sql` (incluida `list_followup_status` y la firma de 2 argumentos de `assign_prospects`), borra
   las funciones nuevas y las columnas nuevas, y borra de `supabase_migrations.schema_migrations` la versión
   `20261223000200`. El valor de enum queda. Debe poder correrse dos veces sin error (`if exists`).

4. **Dominio** (lo que pide `tests/unit/strikesTransfer074.test.ts`, firmas en RF-7406):
   - `src/features/followup/followupRules.ts`: quita `CoverReason`, `COVER_REASON_LABEL`, `needsCoverReason` y el
     segundo argumento de `followupMissing` (vuelve a `followupMissing(draft)`; `FollowupDraft` sin `coverReason`).
   - **Nuevo** `src/features/prospects/transferRules.ts`: `TransferReason`, `TRANSFER_REASON_LABEL`,
     `suggestTransferQuotas`, `transferReady`, `UNCONTACTED_LIMIT`, `uncontactedLabel`, `assignBlockMessage`.
   - **Borra** `src/features/prospects/reassignRules.ts` y `src/features/prospects/ReassignFields.tsx` (v1).

5. **Datos**: `src/features/followup/api.ts` (`useAddFollowup` sin `cover_reason`); `src/features/prospects/api.ts`
   (`useAssign` vuelve a `p_ids`, `p_to`; hooks nuevos `useTransferPreview(from)`, `useTransferClients()`,
   `useTransferPending()` que invalidan lo mismo que `useAssign`); `src/features/client/api.ts` (tipos de
   `get_prospect` con los campos nuevos); `src/features/monitoring/api.ts` (`FollowupStatusFilters.uncontacted`,
   fila con `uncontacted_days`, respuesta con `uncontacted_total`).

6. **Pantallas**. Criterios de aceptación que QA prueba en el navegador (textos exactos):
   1. **Quitar lo de la v1**: el bloque «¿Por qué lo atiendes tú?» del diálogo de resultado y el paso «¿Por qué
      cambias el responsable?» de reasignar (Gestión, Agenda, ficha). Lo de strikes y «Esperando respuesta» queda.
   2. **Ficha** (`ClientPage.tsx`): «Registrar contacto» solo si `can_register`; si no, en su lugar el texto
      **«Lo sigue {responsable}. Si no está, traspasa sus clientes desde Actividad.»** El botón «Seguimiento» de
      Captaciones/Seguimientos (`ContactDialog`) muestra el mismo texto en vez del diálogo cuando la ficha dice
      `can_register = false`. Selector de responsable deshabilitado si `can_assign` es falso, con
      `assignBlockMessage(assign_block)` como ayuda. Historial: un traspaso se lee
      **«Traspasado de {from} a {to} · {Vacaciones|Libre|Retirado}»**.
   3. **Reasignar** (`AssignSelection.tsx`, todas sus pantallas): si `assign_prospects` responde `too_soon` o
      `in_followup`, muestra `assignBlockMessage(detalle)` y no cierra.
   4. **Traspasar clientes** (nuevo `src/features/prospects/TransferDialog.tsx`, H6): botón **«Traspasar clientes»**
      en el modal «Clientes asignados» de Actividad (`AssignedPanel.tsx`), visible para líderes cuando la persona
      tiene clientes en proceso. El diálogo: título **«Traspasar clientes de {nombre}»** y
      **«{N} clientes en proceso»**; motivo con tres opciones (Vacaciones / Libre / Retirado); lista de personas que
      pueden recibir (de `transfer_preview.recipients`) con casilla, **«Ya tiene {load}»** y un número **«Recibe»**
      editable; al marcar/desmarcar se recalcula con `suggestTransferQuotas`; total **«{suma} de {N}»** en rojo si no
      coincide; enlace **«Ver los {N} clientes»** que despliega la lista con casillas (destildar baja el total y
      recalcula); botón **«Traspasar {N} clientes»** habilitado con `transferReady`. Al terminar: aviso
      **«✓ {moved} clientes traspasados»**, cierra y refresca. Error `quotas`: **«Los clientes cambiaron mientras
      tanto. Vuelve a abrir el traspaso.»**
   5. **Aviso en Gestión** (H6.7): si `transfer_pending()` trae personas, arriba de Gestión
      **«{N} personas dadas de baja todavía tienen clientes en proceso»** (1 → «1 persona dada de baja todavía tiene
      clientes en proceso»), con su nombre, cantidad y un botón **«Traspasar»** que abre el diálogo con motivo
      Retirado elegido.
   6. **Baja en Usuarios** (`src/features/admin/UsersPage.tsx`, H6.6): al desactivar a alguien con clientes en
      proceso (usa `transfer_preview` después de la baja), pregunta **«{nombre} tiene {N} clientes en proceso.
      ¿Los traspasas ahora?»** con **«Traspasar ahora»** (abre el diálogo con Retirado) y **«Después»**. No cambies
      la función `admin-users`.
   7. **Seguimientos** (`FollowupStatusView.tsx`, H7): interruptor **«Sin contactar +5 días · {uncontacted_total}»**
      con el mismo estilo de «Solo vencidos», justo después de él en la barra de filtros; parámetro de URL
      `sin_contactar_5d` (booleano, en el esquema de búsqueda de `/gestion` junto a `vencidos`). Encendido manda
      `uncontacted: true`. Filas y tarjetas con `uncontactedLabel(uncontacted_days)` como marca (estilo de «Vencido»).
      Excel (`exportFollowups.ts`): columna **«Días sin contactar (responsable)»**.
   8. Etiquetas RF-7407 como en el paso 1 (`labels.ts`, `exportFollowups.ts`, `RESULT_LABEL`), más los motivos de
      traspaso donde se muestre el historial.
   9. Celular de 360 px: el diálogo de traspaso no desborda (la lista de personas y la de clientes hacen scroll).

## Límites

- No modifiques pruebas (`supabase/tests/*`, `tests/unit/*`) ni migraciones anteriores a la 074.
- No toques `distribute_prospects`, `referral_batch_save`, `can_work_prospect`, `update_prospect`, `admin-users`,
  Planificación, Metas ni Ventas.
- Sin dependencias nuevas. Sin `config.toml` ni `.env*`. Sin commit ni push. No toques `node_modules` (es un enlace).
- TypeScript estricto, sin `any`. Mismo formato que los archivos vecinos.

## Al terminar

Corre `corepack pnpm exec vitest run`, `corepack pnpm exec tsc -b --noEmit` (o el typecheck del `package.json`) y
`corepack pnpm lint`. Resume: archivos tocados, qué quedó de la v1 y qué se quitó, y cualquier punto de la spec que
no pudiste cumplir o interpretaste.
