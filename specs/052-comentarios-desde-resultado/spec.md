# Tarea 052 · Los textos escritos desde «Resultado» también son comentarios

**Rama**: `fix/052-comentarios-desde-resultado` · **Creada**: 2026-12-07 · **Estado**: En curso.

**Origen**: después de subir la 050, el usuario vio «GRABO» y «REALIZO LLAMADAS A CLIENTES» como indicaciones. Los
escribió Flavia Cabral desde «Resultado» al registrar el resultado de otra persona. La regla de la 050 (D5) solo movía
lo escrito por la persona asignada y suponía que la auditoría no decía desde qué pantalla se escribió. **Sí lo dice**:
un cambio de `notes` hecho desde «Resultado» trae en la misma fila de `audit_log` alguna de `result`, `share_result`,
`done`, `result_at` o `result_by`; «Editar» (`org_save`) nunca cambia esas columnas. Producción, 2026-12-07: 785 filas.

## Regla (aprobada por el usuario, 2026-12-07)

- **Cambio desde Resultado**: fila de `audit_log` de `org_assignments` con la clave `notes` en `old` y alguna de
  `result`, `share_result`, `done`, `result_at`, `result_by` en `new`.
- Se corrigen las filas con `notes` no nulo, `result_notes` nulo y cuyo **último** cambio de `notes` fue desde Resultado
  (sea quien sea el autor):
  - `result_notes` = `notes`; `result_notes_by` = actor de ese cambio;
  - `notes` = el último valor escrito **no** desde Resultado: `new ->> 'notes'` del último cambio de `notes` que no fue
    desde Resultado; si no hay, `old ->> 'notes'` del primer cambio (valor de creación); si no, null.
- No se tocan: lo ya separado (con `result_notes`), lo escrito por último desde «Editar», filas sin cambios de `notes`.
- Respaldo previo en `org_notes_backup_052`; idempotente; no cambia `review_version`; función interna.
- Riesgo aceptado: alguna instrucción escrita desde «Resultado» pasa a comentario (sigue visible, con autor).

## Requisitos

- **RF-01** Migración `supabase/migrations/20261207000400_result_comments_from_result.sql` (la 051 de otra sesión usa
  `20261207000300`).
- **RF-02** `public._org_result_comments_052() returns jsonb` → `{ "moved": n, "restored": m }`; sin `execute` para
  `public`, `anon`, `authenticated`. Tabla `public.org_notes_backup_052 (assignment_id uuid, notes text,
  result_notes text, result_notes_by uuid, backed_at timestamptz default now())`, RLS activa, sin permisos. La
  migración la ejecuta una vez.

## Pruebas

`supabase/tests/result_comments_052_test.sql`.
