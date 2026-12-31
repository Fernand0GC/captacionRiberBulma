# Especificación: Captación · MCP de superusuario (lectura y escritura completas)

**Rama**: `feat/083-mcp-superusuario` (desde `feat/082-jarvis-mcp` 6487b69) · **Creada**: 2026-12-21 · **Estado**: Implementada en local 2026-12-21 (pgTAP 49/49 + 082 40/40, Vitest 1104/1104, tsc y lint limpios, QA HTTP 29/29). Sin commit ni producción.

**Origen**: pedido del usuario (2026-12-21): «quiero MCP superusuario de Seguimiento, Captación y la página web; todo
quiero MCP para conectarme», para usar desde ChatGPT y Claude. Esta spec es la parte de **Captación** de la etapa E1.
La puerta única que junta los tres sistemas es otra spec (`RB-union/rb-mcp`, 001). La web es la etapa E2.

## Decisiones del usuario (2026-12-21)

- **Leer y escribir todo** lo que la app de Captación permite a esa persona.
- **Con datos de contacto** (celular, dirección, carnet). El usuario sabe que salen hacia OpenAI o Anthropic.
- **Un solo conector** (lo resuelve `rb-mcp`). Esta función recibe la llave de Captación de cada persona desde la puerta.
- **Llaves para Daniel Mendez Amutari (`admin`) y Mauricio Sanchez Semo (`general_manager`)**, una por persona.
- **Orden**: E1 = puerta + Seguimiento + Captación completa; E2 = la web.

## Cómo encaja en el sistema

- **Se reutilizan sin cambios** las ~100 funciones que ya usa la app (inventario en «Catálogo»). Cada una sigue
  decidiendo con `auth.uid()` / `app_role()` quién puede y qué ve. El MCP no agrega permisos: **cada persona puede
  exactamente lo mismo que en la app** (por ejemplo, `void_prospect` solo le sirve a un `admin`).
- **Se reutiliza de la 082**: `mcp_tokens`, `mcp_calls`, `mcp_as(p_profile)` (fija la identidad y exige rol global),
  `mcp_log_call`, `mcp_revoke_token`, el contrato MCP de `jarvis-mcp` y `src/features/jarvis/mcp.ts`
  (`bearerToken`, `digestToken`, `capText`, `isRecord`).
- **No se toca**: `jarvis-mcp` ni las llaves de Agapito, que siguen siendo de solo lectura y sin contactos. Tampoco se
  modifica ninguna función, tabla ni pantalla existente.

## Decisiones técnicas

- **D1 · Cuatro herramientas genéricas en vez de una por función.** `catalog`, `read`, `prepare`, `confirm`. Motivo:
  son ~100 funciones; ChatGPT se degrada con muchas herramientas por conector y la puerta ya suma las de Seguimiento.
  Una función nueva se habilita agregando una fila al catálogo, sin tocar el servidor.
- **D2 · Lista blanca en la base.** Tabla `mcp_catalog`: solo se puede llamar lo que está ahí, con su tipo
  (`read`/`write`). Nada fuera de la lista, aunque exista en `public`.
- **D3 · Ámbito en la llave.** `mcp_tokens.scope` (`reader` | `superuser`, por defecto `reader`). Las llaves de la 082
  quedan `reader`. La función nueva solo acepta `superuser`; `jarvis-mcp` no cambia.
- **D4 · Escritura en dos pasos con ensayo real.** `prepare` ejecuta la función dentro de una subtransacción, guarda el
  resultado y **la deshace**. Devuelve ese resultado (lo que pasaría) y un código de un solo uso. `confirm(código)`
  ejecuta lo guardado, sin poder cambiar la función ni los argumentos. El código vence a los 10 minutos, sirve una vez y
  solo con la misma llave. Motivo: el modelo muestra al usuario el efecto real antes del «sí», y nadie puede colar
  otros argumentos en la confirmación.
- **D5 · Sin redacción de contactos** en el ámbito `superuser` (decisión del usuario).
- **D6 · Rastro completo de escrituras.** Cada llamada queda en `mcp_calls` (herramienta, función, éxito). En
  escrituras confirmadas también los argumentos (`args jsonb`), para auditoría. Además, los triggers `audit_row()` de
  la app ya registran a la persona como autora.
- **D7 · Edge Function nueva `superuser-mcp`**, separada de `jarvis-mcp`: un error en la nueva no afecta a Agapito
  («primero no romper»). Comparten la lógica de `src/features/jarvis/mcp.ts` y una nueva `src/features/mcp/`.
- **D8 · Fuera del catálogo** (se habilitan después solo si el usuario lo pide):
  - `impersonation_start` / `impersonation_end` (Actuar como: no tiene sentido desde un chat y confunde la autoría);
  - `push_subscribe` / `push_unsubscribe` (son del navegador);
  - la Edge Function `admin-users` (crear usuarios, **cambiar contraseñas**, borrar cuentas) y la escritura directa del
    catálogo de organización (`saveCatalogItem`). Motivo: tocan credenciales y cuentas; un error por chat es
    difícil de revertir.
- **D9 · Nombres en inglés, descripciones en español** (regla del repo).

## Vocabulario

- **Catálogo**: lista de funciones habilitadas para el MCP, con su tipo y una descripción corta.
- **Ensayo**: ejecutar una escritura y deshacerla para ver qué haría.
- **Código de confirmación**: texto `cap-` + 10 caracteres que entrega `prepare` y gasta `confirm`.

## Historias

### H1 · Ver qué se puede hacer (P1)

1. **Dado** una llave `superuser` válida, **cuando** se llama `catalog` sin filtros, **entonces** devuelve cada función
   del catálogo con `name`, `kind` (`read`/`write`), `area`, `summary` y sus parámetros (nombre, tipo, si tiene valor
   por defecto), tomados de `pg_proc`.
2. **Cuando** se llama `catalog` con `area` o `search`, **entonces** filtra por área o por texto en nombre o resumen.

### H2 · Leer (P1)

1. **Cuando** se llama `read` con `fn` de tipo `read` y `args` (objeto con los nombres de parámetro de la función),
   **entonces** devuelve el resultado de la función corriendo como el dueño de la llave, **con** datos de contacto.
2. **Error**: `fn` fuera del catálogo → `isError` con «Función no habilitada.». `fn` de tipo `write` → «Es una
   escritura: usa prepare.». Un argumento que la función no tiene → «Parámetro desconocido: <nombre>.».
3. **Error de la función** (por ejemplo `forbidden` porque la persona no puede): `isError` con el mensaje de
   `toAppError`, igual que en la app.

### H3 · Escribir en dos pasos (P1)

1. **Cuando** se llama `prepare` con una `fn` de tipo `write` y `args`, **entonces** la función se ejecuta y se deshace;
   la respuesta trae `preview` (lo que devolvió), `code` y `expires_at` (hora de Bolivia), y **la base queda igual**.
2. **Si el ensayo falla** (sin permiso, datos inválidos), `prepare` devuelve `isError` con el mensaje y **no** entrega
   código.
3. **Cuando** se llama `confirm` con ese `code` dentro de 10 minutos y con la misma llave, **entonces** se ejecuta la
   misma función con los mismos argumentos y devuelve su resultado. El código queda usado.
4. **Error**: código inexistente, vencido, ya usado o de otra llave → «Código inválido o vencido.» y no ejecuta nada.
5. **Si al confirmar la función falla** (los datos cambiaron desde el ensayo), devuelve `isError` con el mensaje y el
   código queda usado.

### H4 · Llaves (P1)

1. **Dado** `scripts/create-mcp-token.mjs <correo> [etiqueta] --superuser`, **cuando** la persona es `admin` o
   `general_manager` activa, **entonces** emite una llave `cap_…` con `scope = 'superuser'`. Sin `--superuser`, la
   llave es `reader` como hoy.
2. **Dado** una llave `reader`, **cuando** llama a `superuser-mcp`, **entonces** 401 «Llave inválida o revocada.».
3. **Dado** una llave `superuser` de una persona que dejó de estar activa o de ser global, **entonces** 401.
4. `mcp_revoke_token` sigue cortando cualquier llave desde el siguiente pedido.

### H5 · Contrato MCP (P1)

Igual que la 082 (H7): `POST` JSON-RPC sin estado, `Authorization: Bearer`, `GET`/`DELETE` → 405, notificación → 202,
JSON inválido → 400, método desconocido → -32601, herramienta desconocida → -32602, recorte a 50.000 caracteres con
`"truncated": true`. `serverInfo.name = "captacion-superuser"`. `read` y `catalog` con `readOnlyHint: true`; `prepare`
con `readOnlyHint: true` (no cambia nada); `confirm` con `readOnlyHint: false, destructiveHint: true`.
`initialize.instructions` explica en español el flujo: `catalog` → `read`, o `prepare` → mostrar el `preview` y pedir
un «sí» explícito → `confirm`. Fechas `AAAA-MM-DD` en hora de Bolivia.

## Requisitos

Base (migración `supabase/migrations/20261230000100_mcp_superuser.sql`):

- **RF-01** `alter table mcp_tokens add column scope text not null default 'reader' check (scope in ('reader','superuser'))`.
  `mcp_issue_token` no cambia; se agrega `mcp_issue_superuser_token(p_email text, p_digest text, p_label text) returns uuid`
  (mismas reglas, `scope = 'superuser'`).
- **RF-02** `mcp_calls` suma `fn text` y `args jsonb` (nulos para lo existente).
- **RF-03** Tabla `mcp_catalog (fn text primary key, kind text not null check (kind in ('read','write')), area text not
  null, summary text not null)`; RLS activa sin políticas. Se carga en la misma migración con el «Catálogo» de abajo.
  Toda `fn` debe existir como función de `public` (la migración falla si no).
- **RF-04** Tabla `mcp_pending (id uuid pk, token_id uuid not null references mcp_tokens, digest text unique not null,
  fn text not null references mcp_catalog, args jsonb not null, created_at timestamptz default now(), expires_at
  timestamptz not null default now() + interval '10 minutes', used_at timestamptz)`; RLS activa sin políticas.
- **RF-05** `mcp_superuser_owner(p_digest text) returns uuid`: como `mcp_token_owner` pero exige `scope = 'superuser'`.
- **RF-06** `mcp_catalog_list(p_area text default null, p_search text default null) returns jsonb`: filas del catálogo
  con `params` = `[{name, type, has_default}]` desde `pg_proc` (identidad de argumentos de la función).
- **RF-07** `mcp_call(p_actor uuid, p_fn text, p_args jsonb, p_kind text) returns jsonb` (interna): valida que `p_fn`
  esté en el catálogo con ese `p_kind`, que cada clave de `p_args` sea un parámetro de la función, llama
  `mcp_as(p_actor)` y ejecuta la función **con argumentos nombrados**. Conversión de cada valor: parámetro `jsonb` →
  el valor tal cual; arreglos (`uuid[]`, `smallint[]`, `text[]`) → desde arreglo JSON; el resto → texto convertido al
  tipo del parámetro (incluye enums y fechas). Devuelve `to_jsonb(resultado)` (`null` para `void`).
  Si la función tiene varias versiones (`org_add_freelancer`), decide Postgres por los nombres de los argumentos;
  si queda ambigua, error «Llamada ambigua: indica todos los parámetros.».
- **RF-08** `mcp_read(p_actor uuid, p_fn text, p_args jsonb) returns jsonb` = `mcp_call(..., 'read')`.
- **RF-09** `mcp_prepare(p_token uuid, p_actor uuid, p_fn text, p_args jsonb, p_digest text) returns jsonb`: ejecuta
  `mcp_call(..., 'write')` dentro de un bloque que **siempre** se deshace al final (el resultado se conserva en una
  variable); si el ensayo terminó bien, guarda `mcp_pending` con `p_digest` (resumen sha256 del código, que genera el
  servidor) y devuelve `{preview, expires_at}`; si falló, propaga el error sin guardar nada.
- **RF-10** `mcp_confirm(p_token uuid, p_actor uuid, p_digest text) returns jsonb`: busca la fila pendiente de esa llave
  sin usar y sin vencer (si no hay: excepción `invalid_code`, sin cambios), la marca usada y ejecuta `mcp_call(..., 'write')`
  con la `fn` y `args` guardados **dentro de un bloque que atrapa el error**: si la función falla, devuelve
  `{"ok": false, "error": <mensaje>}` y la marca de usado queda; si va bien, `{"ok": true, "result": <resultado>}`.
  En ambos casos inserta en `mcp_calls` (`tool = 'confirm'`, `fn`, `args`, `ok`).
- **RF-10b** `mcp_log_superuser_call(p_token uuid, p_tool text, p_fn text, p_ok boolean) returns void` para `catalog`,
  `read` y `prepare` (sin argumentos). `confirm` no se registra dos veces.
- **RF-11** Todas las funciones `mcp_*` nuevas: `security definer`, `search_path = ''`, solo `service_role`; `mcp_call`
  interna (ni `service_role`).

Servidor:

- **RF-12** Edge Function `supabase/functions/superuser-mcp/index.ts` con el contrato H5 y las herramientas `catalog`
  (`area?`, `search?`), `read` (`fn`, `args?`), `prepare` (`fn`, `args?`), `confirm` (`code`). El código se genera en el
  servidor (`cap-` + 10 caracteres base32 en minúsculas) y solo se guarda su sha256.
- **RF-13** Lógica pura en `src/features/mcp/superuser.ts`: `SUPERUSER_TOOLS`, `parseToolArgs(tool, args)` (`fn` solo
  `[a-z0-9_]`, `args` objeto), `newConfirmCode()`, `isConfirmCode(text)`, `SUPERUSER_ERRORS` y `superuserMessage(code)`,
  con pruebas Vitest. Errores de la base (excepciones con código estable, como el resto de Captación): `not_enabled`,
  `use_prepare`, `unknown_param:<nombre>`, `invalid_code`, `ambiguous_call`; `superuserMessage` los traduce y el resto
  lo traduce `toAppError` (no se toca `src/lib/errors.ts`).
- **RF-14** `scripts/create-mcp-token.mjs` acepta `--superuser`.

## Catálogo (carga inicial de `mcp_catalog`)

Áreas y funciones (fuente: inventario del 2026-12-21 sobre `feat/082-jarvis-mcp`).

**Lectura (`read`)**
- `panel`: `dashboard_metrics`, `daily_sales_by_channel`, `daily_sales_overview`, `daily_sales_get`, `strategy_day`,
  `strategy_report`, `strategy_pending_tasks`, `channel_performance`, `data_quality_alerts`.
- `metas`: `monthly_goals_progress`, `goals_for_day`, `daily_goals_config`.
- `clientes`: `list_prospects`, `get_prospect`, `staff_options`, `assignee_options`, `phone_available`.
- `seguimiento`: `list_followup_status`, `recontact_agenda`, `agent_activity`, `list_agent_assigned`,
  `list_agent_contacts`, `daily_report`.
- `reparto`: `distribution_preview`, `distribution_dates_summary`, `transfer_pending`, `transfer_preview`.
- `organizacion`: `org_list`, `org_staff`, `org_calendar`, `org_share_list`, `org_review_summary`, `org_review_thread`,
  `org_review_inbox`, `agenda_day`.
- `referidos`: `referral_assignees`, `referral_phone_check`, `referral_report`, `referral_report_range`,
  `referrer_followup`, `referrer_history`, `freelancer_lookup`, `freelancer_list`, `freelancer_get`.
- `equipo`: `team_members`, `volunteer_outings`, `duty_list`, `duty_today`, `permissions_list`, `my_branches`.
- `reglamento`: `rulebook_current`, `rulebook_versions`, `rulebook_version`.

**Escritura (`write`)**
- `clientes`: `submit_capture`, `update_prospect`, `void_prospect`, `assign_prospects`, `add_followup`.
- `seguimiento`: `set_contact_priority`, `set_assigned_hidden`, `hide_assigned_contacted`.
- `reparto`: `distribute_prospects`, `transfer_clients`.
- `metas`: `set_daily_base`, `set_daily_override`, `set_monthly_goal`, `daily_sales_save`, `daily_sales_save_full_day`.
- `organizacion`: `org_save`, `org_save_many`, `org_report_result`, `org_add_subchannel`, `org_add_freelancer`,
  `org_delete`, `org_copy_day_v2`, `org_review_sign`, `org_review_sign_many`, `org_review_reply`, `org_verify_shares`,
  `save_activity`, `set_activity_result`, `delete_activity`, `copy_agenda`.
- `referidos`: `referral_batch_save`, `referral_goals_save`, `referrer_ask_save`, `referrer_save`, `referrer_merge`,
  `freelancer_save`, `freelancer_branch_add`, `freelancer_branch_remove`, `freelancer_branch_reactivate`,
  `freelancer_block`, `freelancer_unblock`, `freelancer_mark_reviewed`.
- `equipo`: `duty_set`, `duty_clear`, `permission_set`, `admin_set_collections`, `volunteer_outing_save`,
  `volunteer_outing_delete`.
- `reglamento`: `rulebook_draft`, `rulebook_rule_save`, `rulebook_rule_remove`, `rulebook_publish`,
  `rulebook_draft_discard`.

Los `my_*` (`my_captures`, `my_contacts`, `my_closed_contacts`, `my_capture_stats`, `my_rejections`,
`my_tasks_today`) quedan fuera: devuelven lo propio de quien llama y Gerencia no tiene cartera propia.

## Criterios de éxito

Pruebas de aceptación (Claude, en rojo antes del encargo):
`supabase/tests/mcp_superuser_test.sql` (pgTAP) y `tests/unit/mcp_superuser_083.test.ts` (Vitest).

- pgTAP: RF-01 a RF-11. Incluye: ámbito de llaves; catálogo cerrado y todas sus funciones existen; `read` con contactos;
  argumento desconocido; escritura llamada por `read`; **`prepare` no deja cambios** (cuenta de filas antes y después)
  y entrega pendiente; `confirm` aplica una vez, rechaza código vencido, usado o de otra llave; permisos de la app
  respetados (una función de solo `admin` falla para `general_manager`); rastro con `args` en escrituras.
- Vitest: `parseToolArgs`, formato del código, `SUPERUSER_TOOLS` con sus anotaciones.
- QA: `supabase functions serve superuser-mcp` + curl con el contrato H5, una lectura con contactos, y un ciclo
  `prepare` → `confirm` sobre la sucursal de prueba que se revierte al final.
- Ninguna prueba existente deja de pasar. Cambio de contrato: la prueba D7 de la 082 exigía que `mcp_calls` tuviera
  solo `at, id, ok, token_id, tool`; con D6 ahora comprueba que las llamadas de Agapito no guardan `fn` ni `args`.

## Validado con el usuario (2026-12-21)

- Exclusiones D8 (Actuar como, notificaciones, usuarios y contraseñas, catálogo de organización) y los `my_*`: **quedan fuera**.

## Fuera de alcance

La puerta única (`rb-mcp`), Seguimiento y la web. Inicio de sesión con la cuenta única (OAuth) en lugar de llaves.

## Nota para Fer (al pasar a producción)

- Migración nueva `20261230000100_mcp_superuser.sql` (después de la 082 `20261229000100`). Aplicar con pre/poscheck.
- Edge Function nueva `superuser-mcp`, publicar con `--no-verify-jwt`. Sin variables nuevas.
- Toca un archivo existente: `scripts/create-mcp-token.mjs` (opción `--superuser`). Ajusta una prueba de la 082 (D7).
- Volver atrás: `mcp_revoke_token(<id>)` corta una llave al instante; borrar la función `superuser-mcp` apaga todo.
- Riesgo nuevo: una llave superuser lee contactos y escribe en todo lo que su dueño puede en la app.
