# Encargo para Codex · Spec 056: Llamadas con lista, hechas y efectivas

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-056`, rama `feat/056-llamadas-lista-efectivas`.
- Lee `CLAUDE.md`, `.specify/memory/constitution.md` y `specs/056-llamadas-lista-efectivas/spec.md` completa
  (decisiones D1–D7, historias H1–H5, RF-01–RF-08).
- **Cuerpos vigentes de la base**: `specs/056-llamadas-lista-efectivas/codex/vigentes.sql`. Son idénticos en producción
  (comprobado por hash el 2026-12-08), así que puedes redefinir las funciones enteras con `create or replace` partiendo
  de ese texto. Para cambios de una línea en funciones grandes puedes usar `pg_temp.patch_function` (modelo en
  `supabase/migrations/20261207000500_plan_permission.sql`, líneas 27–40).
- Modelos: `20261117000400_org_place_goal_flags.sql` y `20261118000100_org_goals_multi.sql` (marcas de catálogo y
  `org_goal_flags`), `20261207000500_plan_permission.sql` (comentario «Deshacer:» al inicio).

## Pruebas que ya existen y hoy fallan

- `supabase/tests/call_list_056_test.sql` (pgTAP, 40): contrato de la base. Detalles de error que busca:
  `invalid_input` con detalle `call_list`, `goal`, `goal_over_list`, `calls_made`, `calls_over_list`,
  `result_over_calls`.
- `tests/unit/callList056.test.ts` (Vitest): módulo nuevo `src/features/organization/callList.ts`. Los textos exactos
  están en la prueba.

Deben seguir pasando todas las de `tests/unit`. Las 22 pgTAP viejas que usan Llamadas ya apagan la marca al empezar
(D7): no las cambies.

## Qué construir

1. **Migración `supabase/migrations/20261208000200_call_list.sql`** (ya creada con un comentario). Idempotente
   (`add column if not exists`, `create or replace`, `drop function if exists`). En orden:
   1. Comentario «Deshacer:» con los pasos para volver atrás.
   2. `org_channels.uses_call_list boolean not null default false`; `org_subchannels.uses_call_list boolean not null
      default false`.
   3. `org_assignments.call_list smallint` con check `call_list is null or call_list between 1 and 9999`;
      `calls_made smallint` con check `calls_made is null or calls_made between 0 and 9999`.
   4. Datos: `uses_call_list = true` en el canal `Llamadas` de la estrategia `Tienda` (por nombre de estrategia y
      canal, no por id) y en **todos** sus subcanales.
   5. `public.org_call_list_flag(p_channel smallint, p_sub smallint) returns boolean`, `stable security definer set
      search_path = ''`: la marca del subcanal si `p_sub` no es null y existe; si no, la del canal; si no, false.
      `revoke all … from public, anon, authenticated` (es interna; la prueba verifica que `authenticated` no la
      ejecuta).
   6. `org_upsert(p jsonb, p_batch uuid)` (D3): lee `p->>'call_list'`. Si `org_call_list_flag(canal, subcanal)`:
      - `call_list` null o fuera de 1..9999 → `raise exception 'invalid_input' using detail = 'call_list'`;
      - la meta (`goal`) es obligatoria aunque `uses_goal` sea false → `invalid_input` / `goal` (mismo mensaje y mismo
        orden que hoy: primero el rango, después la falta);
      - `goal > call_list` → `invalid_input` / `goal_over_list`;
      - guarda `call_list` en insert y update.
      Sin la marca, `call_list` se guarda null. El orden de las validaciones nuevas: después de las de permisos y
      catálogo de hoy, junto a las de `goal`.
   7. `org_save_many(p jsonb)`: en cada ítem pasa también `'call_list', v_item -> 'call_list'`.
   8. `org_copy_day_v2`: copia `call_list` cuando la marca efectiva es true (igual que copia `goal` con `uses_goal`).
      No copia `calls_made` ni `result` (ya no los copia).
   9. `org_list`: cada fila suma `'call_list'`, `'calls_made'` y `'uses_call_list'` (efectiva, con
      `org_call_list_flag`). Ojo: `jsonb_build_object` admite 100 argumentos; si pasas el límite, junta con
      `|| jsonb_build_object(...)`.
   10. `org_report_result` (D4): `drop function if exists public.org_report_result(uuid, integer, integer, boolean,
       text)` y crea `public.org_report_result(p_id uuid, p_result integer, p_share_result integer, p_done boolean,
       p_notes text, p_calls_made integer default null) returns void` con el cuerpo vigente más:
       - si la fila tiene `call_list` no null:
         - `(p_result is null) <> (p_calls_made is null)` → `invalid_input` / `calls_made`;
         - `p_calls_made > call_list` → `invalid_input` / `calls_over_list`;
         - `p_result > p_calls_made` → `invalid_input` / `result_over_calls`;
         - guarda `calls_made = p_calls_made`;
       - si no tiene lista: `calls_made` queda null (se ignora `p_calls_made`);
       - `result_by`/`result_at` a null solo cuando `result`, `share_result`, `done` **y** `calls_made` quedan null.
       Las validaciones nuevas van **después** de permisos, `result_locked` y día pasado (los errores de hoy mandan).
       Mismos `revoke`/`grant` que la vigente (al final de `vigentes.sql`).
   11. `org_add_subchannel`: el subcanal nuevo hereda `uses_call_list` del canal.
   12. `org_review_version()`: suma `call_list` y `calls_made` a la comparación de filas.
2. **Tipos** `src/features/organization/api.ts`, **opcionales** para no romper fixtures de pruebas viejas:
   `Channel.uses_call_list?: boolean`, `Subchannel.uses_call_list?: boolean`,
   `Assignment.call_list?: number | null`, `Assignment.calls_made?: number | null`,
   `Assignment.uses_call_list?: boolean`. `AssignmentInput.call_list?: number | null`; ítems de
   `AssignmentBatchInput` con `call_list?: number | null`. `setAssignmentResult` manda `p_calls_made`.
   `INVALID_DETAIL`: `call_list` «Escribe cuántos clientes tiene la lista.», `goal_over_list` «Las llamadas efectivas
   requeridas no pueden superar los clientes de la lista.», `calls_made` «Escribe las llamadas hechas y las
   efectivas.», `calls_over_list` «Las llamadas hechas no pueden superar los clientes de la lista.»,
   `result_over_calls` «Las llamadas efectivas no pueden superar las llamadas hechas.»
3. **Dominio** `src/features/organization/callList.ts`: lo que pide `tests/unit/callList056.test.ts`
   (`usesCallList`, `callGoalError`, `callResultError`, `isCallTask`, `callText`, `callScore`). Reutiliza `same` y el
   tipo `Id` de `logic.ts` (expórtalos si hace falta). No cambies `goalFlags`, `resultFields` ni `goalsText`.
4. **Pantallas**. Criterios que QA prueba en el navegador:
   1. **Nueva/Editar asignación** (`AssignmentDialog.tsx`): con un subcanal con marca (o canal sin subcanales con
      marca), en lugar de «Meta de captación (contactos)» aparecen «Clientes en la lista *» (ej. «Ej.: 80») y
      «Llamadas efectivas requeridas *» (ej. «Ej.: 20»). Lo efectivo se manda como `goal`. Valida con
      `callGoalError` antes de mandar y muestra el mensaje en el campo, como los errores de meta de hoy. Funciona en
      selección múltiple (cada subcanal sus dos campos) y al editar una sola. Compartidas sin cambios.
   2. **Resultado** (`ResultDialog.tsx`): si `isCallTask(a)`, en lugar de «Captados» pide «Llamadas hechas» (ayuda
      «Lista: 80») y «Llamadas efectivas» (ayuda «Meta: 20»); valida con `callResultError`. Las tareas sin lista se
      ven como hoy.
   3. **Tabla de Planificación** (`OrganizationPage.tsx`, también la tabla compacta y la tarjeta del celular): en tareas
      de llamadas la columna de metas muestra `callText` y el resultado `callScore` («Efectivas 18 de 20 · 90%» y
      debajo, más chico, «Hechas 60 de 80»). Las demás filas, igual. Las tarjetas de totales no cambian.
   4. **Excel** (`exportOrganization.ts`): columnas «Clientes en lista» y «Llamadas hechas» justo después de «Resul.».
   5. **Catálogo** (`CatalogPage.tsx`): casilla «Lista de llamadas» (`uses_call_list`) en canales y subcanales; un
      subcanal nuevo empieza con la del canal (`emptySub`).
   6. Si la base rechaza, el diálogo muestra el mensaje y no se cierra; al acertar, la tabla se actualiza sin recargar.
   7. Celular de 360 px: los diálogos y la tabla no desbordan.

## Límites

- No modifiques pruebas existentes ni migraciones anteriores.
- No toques Metas, Rendimiento, avisos, calendario ni verificación (D1: no cambian).
- Sin dependencias nuevas. Sin `config.toml` ni `.env*`. Sin commit ni push.
- TypeScript estricto, sin `any`. Mismo formato que los archivos vecinos.

## Cómo comprobar

No tienes Docker: QA corre la base y el navegador.

```sh
pnpm test && pnpm typecheck && pnpm lint
```

Antes de entregar, relee la migración completa buscando líneas cortadas, comas o paréntesis sin cerrar.

## Qué entregar

Un resumen corto con los archivos cambiados, la salida de los comandos, dónde se resuelve cada criterio de pantalla
(1–7) y las decisiones propias.
