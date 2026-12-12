# Encargo para Codex · Spec 063: resultado «Rechazado»

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-063`, rama `feat/063-rechazado`.
- Lee `AGENTS.md`, `CLAUDE.md` y `specs/063-rechazado/spec.md` completa.
- Modelos a seguir:
  - `supabase/migrations/20261028000900_followup.sql`: `add_followup`, tabla `followups` y `lost_reasons`.
  - `supabase/migrations/20261107000300_recapture_closed.sql`: patrón `pg_temp.patch_function` para parchar la definición viva de `add_followup`. Úsalo también para `get_prospect`; su última versión puede estar en una migración posterior a `20261029000100_prospect_detail.sql`.
  - `src/features/followup/ResultDialog.tsx`: el diálogo actual.
- Se reutilizan **sin modificarlos**: `can_work_prospect`, `can_recapture`, `my_closed_contacts`.

## Pruebas que ya existen y hoy fallan

- `supabase/tests/rejected_063_test.sql`: contrato de la base, con 24 casos.
- `tests/unit/rejected063.test.ts`: lógica pura del diálogo, etiquetas y filtro.

Deben seguir pasando: todo `tests/unit/` y los pgTAP `followup_test`, `recontacto_test`, `followup_status_test`, `followup_status_context_test`, `prospect_detail_test`, `my_contacts_assigned_test`, `contact_priority_test` y `take_on_followup_test`. En local, `followup_test` n.º 7 ya fallaba antes: no lo persigas.

## Qué construir

1. **Migración `supabase/migrations/20261212000100_rejected_enum.sql`**: solo `alter type public.contact_result add value if not exists 'rejected';`. Va en un archivo aparte porque un valor nuevo de enum no se puede usar en la misma transacción en que se crea.
2. **Migración `supabase/migrations/20261212000200_rejected_result.sql`**:
   - `insert into public.lost_reasons (name) values ('Rechazado: cliente moroso'), ('Rechazado: otro') on conflict (name) do nothing;`
   - `followups.reject_reason text`, con estos checks:
     - valor `debtor` u `other`;
     - `result <> 'rejected' or reject_reason is not null`;
     - `reject_reason is distinct from 'other' or nullif(btrim(note), '') is not null`.
   - Parche de `add_followup(jsonb)`:
     - Lee `p ->> 'reject_reason'`. Si `result = 'rejected'`, el valor debe ser `debtor` u `other`; si no, `raise exception 'invalid_input' using detail = 'reject_reason'`.
     - Con `other` sin nota (ya recortada en `v_note`): `invalid_input`, `detail = 'note'`.
     - Con otro resultado, el motivo se ignora y se guarda `null`.
     - Rama nueva en el `case`: `when 'rejected' then v_target := 'lost'; v_reason := case … 'Rechazado: cliente moroso' / 'Rechazado: otro'`.
     - Guarda `reject_reason` en el `insert into public.followups`.
     - Todo lo demás de `add_followup` queda igual: idempotencia por id, permisos, recaptación y `stage_events`.
   - Parche de `get_prospect`: el `jsonb_build_object` de los contactos suma `'reject_reason', fu.reject_reason`.
   - Comentario al inicio con la forma de deshacerlo: quitar la columna y los checks, y volver a parchar las dos funciones. El valor del enum queda sin uso.
3. **Lógica pura `src/features/followup/followupRules.ts`**, sin React ni Supabase:
   - Mueve aquí, desde `api.ts`, `ContactResult` (con `'rejected'`), `ContactMethod`, `RESULT_LABEL` (`rejected: 'Rechazado'`) y `METHOD_LABEL`. `api.ts` los re-exporta para no romper los imports actuales.
   - Nuevos: `RejectReason = 'debtor' | 'other'`, `REJECT_REASON_LABEL`, `contactResultLabel(result, rejectReason)` y `FollowupDraft` con `followupMissing(draft)`. Debe reproducir exactamente las reglas actuales de `missing` en `ResultDialog.tsx`, más las de rechazo.
4. **Datos** (`api.ts`): `useAddFollowup` acepta `reject_reason?: RejectReason` y lo envía. El tipo del historial de la ficha suma `reject_reason`.
5. **Pantallas.** Criterios que QA prueba en el navegador:
   1. `ResultDialog`: «Rechazado» va tercero en el grupo «Sin interés», en rojo al elegirlo, como los demás de ese grupo. `STAGE_AFTER.rejected = 'Sin interés'`.
   2. Al elegir «Rechazado» aparece «Motivo del rechazo *» con dos botones de opción: «Cliente moroso» y «Otro». Usa el mismo estilo de botón que el diálogo y `role="radio"`. Si se cambia a otro resultado, el motivo se borra.
   3. Rótulo de la observación: «(opcional)» por defecto. Con «Otro» dice «(obligatoria: explica el motivo)». Guardar usa `followupMissing`.
   4. Aviso al guardar: «✓ Rechazado → Sin interés». Si la base rechaza, el diálogo queda abierto con el error y no se pierde lo escrito (es el comportamiento actual: no lo rompas).
   5. `ClientPage.tsx`: el título del contacto usa `contactResultLabel(result, reject_reason)`.
   6. `src/features/prospects/search.ts`: `ResultParam` y `RESULTS` suman `'rejected'`. Si el filtro «Resultado» de Gestión tiene una lista de opciones con etiqueta, suma «Rechazado».
   7. A 360 px de ancho, el diálogo no desborda.

## Límites

- No modifiques las pruebas existentes ni las migraciones anteriores.
- Sin dependencias nuevas. Sin `config.toml` ni `.env*`. Sin commit ni push.
- TypeScript estricto, sin `any`. Mismo formato que los archivos vecinos.

## Cómo comprobar

No tienes Docker: QA corre la base y el navegador.

```sh
npx vitest run
npx tsc -b
npx eslint .
```

Antes de entregar, relee las dos migraciones completas buscando líneas cortadas o paréntesis sin cerrar. Revisa también que el texto `old` de cada `patch_function` exista tal cual en la definición vigente.

## Qué entregar

Un resumen corto con: archivos cambiados, salida de los comandos, dónde se resuelve cada criterio y decisiones propias.

- Definiciones vigentes en la base local (para el texto `old` de los parches): `specs/063-rechazado/codex/vigente-add_followup.sql` y `vigente-get_prospect.sql`.
