# Encargo para Codex · Spec 050: indicaciones y comentario del resultado, por separado

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-050`, rama `feat/050-indicaciones-comentario`.
- Lee `CLAUDE.md`, `.specify/memory/constitution.md` y `specs/050-indicaciones-comentario/spec.md` completa (manda la
  spec).
- Modelos a seguir:
  - `supabase/migrations/20261128000100_own_result.sql`: versión vigente de `org_report_result`, las dos
    `org_set_result` y `org_list`. Cópialas **completas** a la migración nueva y cambia solo lo que pide la spec.
  - `supabase/migrations/20261207000100_org_reviews.sql`: `org_review_version()` (049), a la que sumas `result_notes`.
  - `supabase/migrations/20261028000400_audit.sql`: `audit_row()` guarda en `old`/`new` **solo las columnas que
    cambiaron**; un cambio de `notes` es una fila de `audit_log` con `table_name = 'org_assignments'` y la clave
    `notes` en `old`. `audit_log` no admite `update` ni `delete`.
- Pantallas: `src/features/organization/{ResultDialog,AssignmentDialog,OrganizationPage}.tsx`, `api.ts`, `logic.ts`,
  `exportOrganization.ts`.

## Pruebas que hoy fallan

- `supabase/tests/result_notes_test.sql` (40): contrato de base, incluido el arreglo de datos.
- `tests/unit/resultComment.test.ts`: `resultComment` en `logic.ts`.
- Ya ajustadas al contrato nuevo (no las cambies): `own_result_test.sql`, `ajustes_ventas_2_test.sql`,
  `organization.test.ts`, `strategySummary.test.ts`.

Deben seguir pasando: todas las de `tests/unit` y las pgTAP del módulo (`own_result_test`, `org_reviews_test`,
`org_assignments_test`, `ajustes_ventas_2_test`, `day_close_test`, `org_goals_multi_test`, `org_calendar_test`,
`goals_from_plan_test`, `share_goal_required_test`).

## Qué construir

1. **Migración `supabase/migrations/20261207000200_result_notes.sql`** (ya creada con un comentario): RF-01 a RF-07.
   - Idempotente (`if not exists`, `create or replace`).
   - `org_report_result` y las dos `org_set_result`: **misma firma**. `p_notes` → `result_notes` con la regla D4
     (`result_notes_by`: `auth.uid()` si el texto cambió, null si queda null, el anterior si no cambió). **No toques
     `notes`.** El mensaje de error sigue `invalid_input` con detalle `notes`.
   - `org_list`: igual a la vigente + `result_notes`, `result_notes_by` y `result_notes_by_name` (join a `profiles`).
   - `_org_split_result_notes()`: regla D5/D6 exacta de la spec.
     - Autor = actor del último cambio de `notes` en `audit_log` para esa fila (por `at`, desempate por `id`); si no
       hay cambios, `created_by`.
     - Indicación = el `new ->> 'notes'` del último cambio hecho por un actor distinto de `profile_id` (actor null
       cuenta como distinto); si no hay ninguno, el `old ->> 'notes'` del primer cambio; si no hay cambios, null.
     - Solo filas con `notes` no nulo, `result_notes` nulo y autor = `profile_id`.
     - Antes de cambiar: copia a `org_notes_backup_050` (`create table if not exists`, RLS activa, `revoke all` de
       `public, anon, authenticated`).
     - No debe cambiar `review_version`: desactiva el disparador `org_assignments_review_version` durante la
       actualización y vuelve a activarlo (o usa una variable de sesión que `org_review_version()` respete; elige una
       y explícala).
     - `revoke all … from public, anon, authenticated`.
     - Al final de la migración: `select public._org_split_result_notes();`.
2. **App**:
   - `api.ts`: tipo `Assignment` con `result_notes`, `result_notes_by`, `result_notes_by_name`. `setAssignmentResult`
     manda el comentario en `p_notes`.
   - `logic.ts`: `resultComment` (RF-09).
   - `ResultDialog.tsx`: «Indicaciones: …» de solo lectura arriba (solo si hay); campo «Comentario» con
     `result_notes` (límite 300 y contador como hoy).
   - `AssignmentDialog.tsx`: el campo «Observaciones» pasa a «Indicaciones» (también el aviso de carga múltiple, si
     lo nombra).
   - `OrganizationPage.tsx`: encabezado de columna «Indicaciones»; bajo `ResultCell` el comentario con
     `data-testid="result-comment"` (texto chico, gris, itálica); tarjetas: «Indicaciones: …» y el comentario.
   - `exportOrganization.ts`: «Indicaciones» y «Comentario del resultado».

## Límites

- No modifiques pruebas existentes ni migraciones anteriores.
- No toques `org_save`, `org_save_many`, `org_copy_day`, la revisión 049 (salvo `org_review_version`), verificación.
- Sin dependencias nuevas. Sin `config.toml` ni `.env*`. Sin commit ni push. TypeScript estricto, sin `any`.
- `node_modules` es un enlace: no instales nada.

## Cómo comprobar

No tienes Docker: QA corre la base y el navegador.

```sh
npx vitest run
npx tsc -b
npx eslint src tests
```

Antes de entregar, relee la migración completa buscando líneas cortadas o paréntesis sin cerrar, y compara `org_list`
con la vigente para no perder ningún campo.

## Qué entregar

Resumen corto: archivos cambiados; salida de los tres comandos; cómo resolviste `review_version` en el arreglo;
decisiones propias.
