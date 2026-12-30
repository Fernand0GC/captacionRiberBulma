# Encargo para Codex · Spec 086, paso 1: base de datos

## Dónde trabajas
- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-086`, rama `feat/086-estrategias-guia`.
- Lee `specs/086-estrategias-guia/spec.md` completa (manda) y `supabase/tests/strategy_guide_086_test.sql` (contrato exacto).
- `specs/086-estrategias-guia/codex/vigentes.sql` trae las funciones **vigentes en producción** (md5 verificado). Parte de ellas, no de migraciones viejas.
- Estilo a seguir: `supabase/migrations/20261213000100_copy_day_notes.sql`, `20261227000100_rulebook_permission.sql`.
- **Solo creas o cambias estos archivos**: `supabase/migrations/20270102000100_strategy_guide.sql` (ya existe, con un comentario),
  `supabase/migrations/20270102000200_strategy_guide_seed.sql`, `specs/086-estrategias-guia/qa/generar-seed.py`, `specs/086-estrategias-guia/reversion-086.sql`.
  Otro proceso trabaja a la vez en `src/`: no toques `src/` ni `tests/`.

## Qué construir
1. **Estructura** (RF-8601, 8602, 8611): columnas de `org_subchannels` y `org_assignments.auto_fields`, checks, tabla de historial con RLS y
   sin privilegios, disparadores. El de antes sube `revision` y pone `updated_by = auth.uid()`/`updated_at` solo si cambió algo real
   (ignorando esos tres campos); el de después escribe el historial con `old`/`new` como `to_jsonb`. El alta también deja historial y
   `updated_by`. Los disparadores funcionan con UPDATE directo desde Catálogo (rol admin por RLS) y desde `org_add_subchannel`.
2. **Funciones** (RF-8603, 8604, 8605, 8613): `security definer`, `search_path = ''`, revoke/grant explícitos.
   `org_strategy_save` bloquea la fila (`for update`) antes de comparar `revision`; compara nombres con `org_norm` y espacios colapsados, y
   toma un candado por canal para que dos altas simultáneas no se dupliquen; el canal debe estar activo al crear. Recibe también `active` y `place_required`. No toca horarios ni
   `sort` al editar; al crear, `sort` = máximo + 1. Con lista de llamadas, la meta por hora es la de llamadas efectivas y guarda
   `uses_goal = true`. Orden de validación: permiso, existe, revisión, canal, nombre, textos, metas, nombre repetido.
   `org_strategy_history` devuelve arreglo de `{revision, at, actor, old, new}` (`actor` = nombre completo o null).
   `org_guide_values`: multiplica antes de dividir (`tasa * minutos / 60`) y usa un epsilon de 1e-9: `ceil(x - 1e-9)`, `round(x + 1e-9)`.
3. **`org_upsert` y `org_list`**: parche con `pg_temp.patch_function` (como en `20261207000500_plan_permission.sql`; falla en voz alta si
   el texto no está). No pegues copias enteras: la base local tiene además los parches de la spec 077 y deben sobrevivir. Los textos que
   busques deben existir una sola vez y existir también con la 077 aplicada (`../captacion-077/supabase/migrations/20261225000100_org_plan.sql`).
   `auto_fields`: solo valores permitidos (`invalid_input` / `auto_fields`), sin repetidos, en el orden `call_list, goal, share_goal, notes`.
   Presente = se guarda, quitando los campos que quedaron en null. Ausente al editar = los que tenía menos los que cambiaron de valor.
4. **`org_save_many`**: `items[].notes` y `items[].auto_fields` (RF-8606). Distingue ausente de null.
5. **`org_copy_day_v2`** (RF-8614): reemplazo completo a partir de `vigentes.sql`. Conserva todo lo demás. Un campo automático que la guía
   vigente ya no sugiere conserva el valor de origen. Si la lista es manual, el texto y el tope de la meta usan esa lista. Una meta automática se
   recalcula aunque la lista sea manual. «No corresponde» se conserva. `paused_names`: nombres distintos en orden alfabético.
   `paused` cuenta tareas de personas activas; una tarea pausada no cuenta en `skipped` ni `overlap`.
6. **Carga** (RF-8612, H6, D16): `generar-seed.py` (Python estándar) lee `insumo-estrategias.json` y escribe la migración 200. Une por
   `(e, c, s)` exactos con Calle/Tienda, canal y subcanal. Mapa: x→instructions, r→result_example, cu→when_due, lh→list_per_hour,
   t=capt|lista: mh→goal_per_hour o fija→goal_fixed; t=comp: mh→share_per_hour o fija→share_fixed; t=texto: sin metas. `lh` solo si t=lista.
   Vacíos → null. `place_required` = Calle y sin meta fija. **No** cambia marcas `uses_*`, nombres ni `active`. Solo filas sin guía
   (`instructions is null`). `raise notice` con cuántas cargó y los nombres sin coincidencia; no falla por ellos.
7. **`reversion-086.sql`**: deja todo como antes, sin perder tareas. Debe quitar los parches sin pisar los de la 077.

## Límites
- No cambies pruebas ni migraciones anteriores. Sin commit ni push. Sin `config.toml` ni `.env*`.
- No tienes Docker: QA corre la base. Relee el SQL entero buscando errores de sintaxis, comillas y nombres de columna.

## Qué entregar
Resumen corto: archivos, dónde se resuelve cada requisito, decisiones propias y dudas.
