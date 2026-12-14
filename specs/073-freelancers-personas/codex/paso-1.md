# Encargo para Codex · Spec 073: freelancers como personas

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-073`, rama `feat/073-freelancers-personas`.
- Lee `CLAUDE.md`, `.specify/memory/constitution.md` y `specs/073-freelancers-personas/spec.md` **completa** (D1–D13,
  H1–H5, RF-001–RF-015). Manda la spec.
- Modelos a seguir:
  - Parches de funciones sin copiar el cuerpo: `pg_temp.patch_function` en
    `supabase/migrations/20261120000200_referrer_on_capture.sql` y `20261205000100_referrals_supervisor.sql`
    (producción tiene bloques que la base local no; **nunca** reescribas `submit_capture`, `referral_batch_save`,
    `referrer_save` ni `referrer_merge` enteras: parchea por fragmentos y aborta si un fragmento no está).
  - Datos sensibles sin lectura directa y solo por RPC: `referrer_phones` en `20261121000900_referrer_asks.sql`.
  - Unir referidores: `20261121000500_referrer_merge.sql`.
  - Pantallas de Referidos: `src/features/referrals/` (`ReferralsPage.tsx`, `ReferrersSection.tsx`, `parts.tsx`,
    `api.ts`, `ReferrerDetailDialog.tsx`); filtros por columna como en `ContactsSection.tsx`.
  - Registro: `src/features/capture/BroughtByPicker.tsx`, `broughtBy.ts`, `referrerPick.ts`; cola sin señal:
    `src/features/sync/db.ts` (`referrer_new`) y `syncLoop.ts`.
  - Planificación: `src/features/organization/AssignmentDialog.tsx` y `api.ts` (`addFreelancer`, manejo de
    `invalid_input`).
  - Roles: `src/features/auth/types.ts` (`admin` = «Sistemas»).
- Se reutiliza **sin modificar**: `referrer_key`, `can_see_referrals`, `Dialog` y componentes de `src/app/ui` o los
  que usan hoy las pantallas de Referidos.

## Pruebas que ya existen y hoy fallan

- `supabase/tests/freelancer_people_073_test.sql` (79): contrato de la base. Fija nombres de tablas, columnas,
  funciones, firmas, formatos JSON, códigos de motivo y **detalles exactos** de `invalid_input`.
- `tests/unit/freelancerPeople073.test.ts`: `src/features/referrals/freelancerPeople.ts` con `ciKey`, `ciError`,
  `lookupNotice`, `REMOVE_REASONS`, `BLOCK_REASONS`, `reasonError`, `statusLabel`, `filterFreelancerRows` y el tipo
  `FreelancerRow`. Textos exactos en la prueba.

Deben seguir pasando: `freelance_sale_test`, `freelance_or_staff_058_test`, `freelancers_assignment_test`,
`referrer_on_capture_test`, `referral_batch_test`, `referrals_supervisor_test`, `referrals_range_test`,
`referrer_asks_test`, `referrals_test` (este ya fallaba en el test 11 antes de la spec: no lo empeores) y todo Vitest.

## Qué construir

1. **Migración `supabase/migrations/20261222000100_freelancer_people.sql`** (ya creada con un comentario; agrega el
   bloque «Deshacer» como en las anteriores):
   - Tablas `freelancers` y `freelancer_events` (RF-001, RF-003), columnas nuevas de `referrers` (RF-002) y el índice
     único `(freelancer_id, branch_id)` parcial. RLS activa y `revoke all` para `anon` y `authenticated` en las dos
     tablas nuevas (la prueba espera `permission denied for table …`).
   - `freelancer_ci_key(text)` `immutable` (RF-004) y la interna `_freelancer_resolve(...)` (RF-006b), sin `execute`
     para `public`, `anon` ni `authenticated`.
   - `freelancer_lookup` (RF-005), parches a `submit_capture`, `referral_batch_save` (RF-006, RF-006b), firma nueva de
     `org_add_freelancer` (RF-007; la de dos argumentos **no** se toca), las 9 funciones de Sistemas (RF-008) y los
     parches de `referrer_save` y `referrer_merge` (RF-009).
   - Todas `security definer set search_path = ''`, con `revoke … from public, anon` y `grant … to authenticated`
     solo en las públicas.
   - Al dar de baja, bloquear, reactivar, sumar, editar, completar CI y revisar: escribe `freelancer_events`.
   - `submit_capture` nunca debe tirar la captación por el tope diario de altas (spec 010): con CI válido de una
     persona existente no cuenta como alta nueva.
2. **Tipos** a mano: `referrer_new.ci?: string` en `src/features/sync/db.ts`; tipos de la lista y la ficha en
   `freelancerPeople.ts`.
3. **Dominio** `src/features/referrals/freelancerPeople.ts`: lo que pide la prueba de lógica.
4. **Datos y acciones**: funciones en `src/features/referrals/api.ts` para RF-005 y RF-008; `addFreelancer` con
   `ci` en `src/features/organization/api.ts`; mensajes de error en español para cada detalle de `invalid_input`
   (los de H1 y H4 de la spec).
5. **Pantallas** (criterios que QA prueba en el navegador):
   1. **Referidos → «Freelancers»** (`seccion=freelancers`), después de «Referidores y metas», visible **solo** para
      Sistemas. Tabla con columnas Nombre, CI, Celular, Sucursales, Estado, Alta nueva, Ingreso; embudo con
      buscador y orden en cada título; atajos «Altas nuevas sin revisar (N)» y «Falta CI (N)» arriba. Sin período.
   2. Clic en una fila abre la ficha en un `Dialog`: datos editables, «Sucursales» con estado y botones «Dar de baja»,
      «Reactivar», «Marcar como revisada» y «+ Sumar a una sucursal»; «Bloquear» / «Desbloquear»; «Historial». Las
      bajas y el bloqueo piden motivo (y nota si es «Otro») **dentro del mismo diálogo** (pasos internos, nunca un
      modal encima de otro). En un «Falta CI», el diálogo pide CI y nombre para completarlo; si responde
      `same_branch`, muestra «Ya está en esta sucursal como <nombre>. Únelos.» con botón «Unir» (usa
      `referrer_merge`).
   3. **Registro** (`BroughtByPicker`): en «Nueva persona» con tipo **Freelance**, campo «CI» obligatorio debajo del
      nombre. Al salir del campo, con señal, consulta `freelancer_lookup` y muestra `lookupNotice`; si `blocking`,
      no deja guardar. Sin señal, guarda y manda `referrer_new.ci`. Errores de la cola (`referrer_inactive`,
      `referrer_blocked`, `referrer_ci`, `referrer_name_taken`) se ven con su mensaje en español, como los demás
      errores de envío.
   4. **Planificación**: «+ Agregar freelancer» pide Nombre y CI y usa la firma de tres argumentos; muestra
      `lookupNotice` si corresponde.
   5. **Referidos → «Cargar»**: si el referidor nuevo es Freelance, pide CI (mismas reglas).
   6. **«Referidores y metas»**: para quien no es Sistemas, las filas Freelance no muestran Editar, Desactivar ni
      Unir, sino «Lo gestiona Sistemas»; el tipo «Freelance» no se ofrece al crear. La meta sigue editable.
   7. Si la base rechaza, el diálogo muestra el mensaje y no se cierra; al acertar, la lista se actualiza sin recargar.
   8. Celular de 360 px: nada desborda; la tabla tiene desplazamiento horizontal propio.

## Límites

- No modifiques pruebas existentes ni migraciones anteriores (ya ajusté las dos que cambiaban por contrato).
- No toques `supabase/config.toml`, `.env*`, `seed.sql` ni `node_modules` (es un enlace).
- Sin dependencias nuevas.
- Sin commit ni push.
- TypeScript estricto, sin `any`; async/await; código con el formato de los archivos vecinos.

## Cómo comprobar

No tienes Docker: QA corre la base y el navegador.

```sh
npx vitest run
npx tsc -b
npx eslint .
```

Antes de entregar, relee la migración completa buscando líneas cortadas, comillas de los parches mal escapadas o
paréntesis sin cerrar.

## Qué entregar

Un resumen corto con: archivos cambiados; salida de los comandos; dónde se resuelve cada criterio (H1–H5); decisiones
propias.
