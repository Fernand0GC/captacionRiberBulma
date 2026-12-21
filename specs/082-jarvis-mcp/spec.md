# Especificación: Captación · Conector para Agapito (MCP de solo lectura)

**Rama**: `feat/082-jarvis-mcp` · **Creada**: 2026-12-17 · **Estado**: En producción 2026-12-19 (pgTAP 40/40, Vitest 1089/1089, contrato H7 con curl en local y en producción).

**Origen**: Jarvis, el asistente de escritorio por voz de gerencia (`RB-union/jarvis`, spec 001; hoja de ruta
`jarvis/specs/HOJA-DE-RUTA.md`, etapa 2). Jarvis es un cliente MCP: cada sistema publica sus herramientas con sus
permisos. Seguimiento ya tiene el suyo (`seguimiento/src/datos/mcp/servidor.ts`, llaves en `token_mcp`, funciones
`mcp_*` que corren «como la persona» con `como_persona()`, migraciones 24 y 51). Esta spec hace lo mismo en Captación
para responder «¿cuánto vamos de venta?», «¿cómo van las metas?», «¿qué alertas hay?».

## Qué resuelve

El gerente y el subgerente le preguntan a Jarvis por las ventas, metas, estrategias y alertas de Captación sin abrir la
app. Hoy esos números existen en el Panel, Metas, «Del día» y la campanita, pero hay que entrar y buscarlos. Con esta
spec, Jarvis los consulta con la llave personal del gerente y ve **exactamente lo mismo que esa persona ve en la app**.

## Cómo encaja en el sistema

- **Se reutilizan sin cambios** las funciones que ya calculan los números (mismos permisos y alcance por sucursal):
  `daily_sales_overview(p_day)`, `daily_sales_by_channel(p_from, p_to, p_branch)`,
  `monthly_goals_progress(p_month, p_branch)`, `goals_for_day(p_branch, p_day)`, `strategy_day(p_day, p_branch)`,
  `daily_report(f)`, `channel_performance(p_from, p_to, p_branch)`, `data_quality_alerts(p_from, p_to, p_branch)` y
  `recontact_agenda(f)`. Las alertas usan `collectAlerts` de `src/features/alerts/summary.ts` y `alertRanges` /
  `laPazDate` de `src/lib/dates.ts`, igual que `daily-alerts`: Jarvis dice lo mismo que el aviso de las 8:00.
- **Se toma de Seguimiento (el patrón)**: llave personal guardada como resumen sha256, una función interna que fija la
  identidad de la persona para la transacción (`request.jwt.claims`), funciones `mcp_*` `security definer` que solo el
  servidor puede ejecutar, y el contrato MCP (JSON-RPC por `POST`, sin estado, `Authorization: Bearer`, `GET` → 405,
  `annotations.readOnlyHint`).
- **Se reutiliza de Captación**: `app_role()`, `app_is_active()`, `GLOBAL_ROLES`, `scoped_branches`, la tabla
  `branches`, `src/lib/errors.ts` y la estructura de Edge Functions de `supabase/functions/` (`_shared`, alias `@/`).
- **No se toca**: ninguna función, tabla ni pantalla existente. No hay escrituras de negocio.

## Decisiones

- **D1 · Solo lectura en esta versión.** Ninguna herramienta modifica datos de negocio. Las acciones (asignar,
  reasignar, pedir referidos) serán otra spec, con el patrón de revisión + código de Seguimiento. Motivo: entregar
  rápido las consultas que más pide gerencia, sin riesgo.
- **D2 · Edge Function `jarvis-mcp`** en `supabase/functions/jarvis-mcp/`. Ya existe el patrón (`daily-alerts`,
  `admin-users`) con acceso a la base y a la lógica compartida del front (`@/features/...`). No suma infraestructura.
- **D3 · Llave personal, solo para Gerencia y Sistemas.** Tabla `mcp_tokens` (resumen sha256, nunca la llave),
  emitida por un script local para perfiles activos con rol `general_manager` o `admin`. Si la persona deja de estar
  activa o cambia a un rol que no es global, la llave deja de servir (se revisa en cada llamada).
- **D4 · Corre como la persona.** Cada `mcp_*` fija la identidad del dueño de la llave y llama a la función existente:
  rigen los mismos permisos y el mismo alcance por sucursal que en la app. Nadie ve más por usar Jarvis.
- **D5 · Sin celulares ni carnets de clientes.** Las herramientas devuelven números y nombres de sucursal, canal y
  persona del equipo; no datos de contacto de clientes. Motivo: lo que sale por Jarvis pasa por un servicio de IA externo.
- **D6 · Fechas en hora de Bolivia.** Sin fecha, «hoy» es `laPazDate()`; «este mes» es el mes calendario de La Paz.
- **D7 · Rastro de uso sin datos.** Cada llamada actualiza `mcp_tokens.last_used_at` y agrega una fila en `mcp_calls`
  (llave, herramienta, hora, éxito/error), sin argumentos ni resultados.
- **D8 · Nombres de herramienta en inglés, descripciones en español** (regla del repo: código y base en inglés). Las
  descripciones son lo que Claude lee para decidir.

## Vocabulario

- **Llave**: texto secreto que identifica a una persona ante el conector. Se entrega una sola vez.
- **Herramienta**: consulta que Jarvis puede pedir (por ejemplo `sales_overview`).

## Historias

### H1 · Ventas del día y del mes (P1)

1. **Dado** el gerente con llave válida, **cuando** Jarvis llama `sales_overview` sin fecha, **entonces** recibe las
   ventas de hoy por sucursal con meta y avance, igual que Metas › Ventas del día › «Todas las sucursales».
2. **Cuando** llama `sales_by_channel` con un rango, **entonces** recibe las ventas por medio del rango, igual que
   «Ventas por medio» del Panel.
3. **Error**: rango con `from` > `to` o de más de 93 días → `invalid_input` con «Rango de fechas inválido».

### H2 · Metas y estrategias (P1)

1. **Cuando** llama `monthly_goals` sin mes, **entonces** recibe el avance del mes en curso por sucursal.
2. **Cuando** llama `strategies_day` con `day` y `branch_id`, **entonces** recibe las estrategias hechas/total,
   captados y ventas, igual que la tarjeta «Estrategias del día».

### H3 · Alertas (P1)

1. **Cuando** llama `alerts`, **entonces** recibe las mismas alertas que la campanita y el aviso de las 8:00
   (`collectAlerts` con los rangos de `alertRanges`), con su sucursal y un texto corto.
2. **Cuando** llama `quality_alerts` con un rango, **entonces** recibe las filas de calidad de datos del rango.

### H4 · Reporte del día y agenda (P2)

1. **Cuando** llama `daily_report` con fecha y sucursal, **entonces** recibe el resumen de «Del día» (registros
   nuevos, promedios, seguimientos) **sin datos de contacto** (D5).
2. **Cuando** llama `recontact_agenda`, **entonces** recibe por persona: le tocaba hoy, contactó, pendientes y
   atrasados (sin la lista de clientes).

### H5 · Sucursales (P1)

1. **Cuando** llama `branches`, **entonces** recibe id y nombre de las sucursales que esa persona ve, para que Jarvis
   traduzca «la Sur» a un id.

### H6 · Llaves y permisos (P1)

1. **Dado** una llave inexistente, revocada, de una persona inactiva o de un rol no global (por ejemplo
   `branch_manager`), **cuando** llega cualquier pedido, **entonces** responde 401 con «Llave inválida o revocada.»
   y no ejecuta nada.
2. **Dado** el script `scripts/create-mcp-token.mjs <correo>`, **cuando** la persona es `general_manager` o `admin`
   activa, **entonces** imprime la llave **una sola vez** y guarda solo su resumen; con otro rol se niega con «Solo
   Gerencia o Sistemas pueden tener llave».
3. **Dado** `mcp_revoke_token(p_token_id)`, **entonces** la llave deja de servir desde el siguiente pedido.
4. **Permisos**: las funciones `mcp_*` no se pueden ejecutar con la sesión de la app (`authenticated`, `anon`):
   solo el servidor.
5. **Rastro**: cada llamada deja `last_used_at` y una fila en `mcp_calls` sin argumentos.

### H7 · Contrato MCP (P1)

1. `initialize` responde con `serverInfo.name = "captacion"`, `tools/list` con las herramientas de H1–H5, todas con
   `annotations.readOnlyHint = true`, y `tools/call` con `content[0].text` en JSON.
2. `GET` y `DELETE` → 405; notificaciones (sin `id`) → 202; JSON inválido → 400; método desconocido → error -32601;
   herramienta desconocida → -32602 «No existe esa herramienta.»; argumentos inválidos → resultado con `isError`.
3. Una respuesta de más de 50.000 caracteres se recorta con la marca `"truncated": true`.

## Requisitos

Base (migración `supabase/migrations/20261229000100_jarvis_mcp.sql`):

- **RF-01** Tabla `mcp_tokens (id uuid pk, profile_id uuid not null references profiles, digest text unique not null,
  label text, created_at timestamptz default now(), last_used_at timestamptz, revoked_at timestamptz)`; RLS activa, sin
  políticas para `authenticated`/`anon` (solo funciones).
- **RF-02** Tabla `mcp_calls (id bigint identity pk, token_id uuid references mcp_tokens, tool text not null,
  at timestamptz default now(), ok boolean not null)`; RLS activa, sin políticas.
- **RF-03** `mcp_token_owner(p_digest text) returns uuid` (security definer, solo `service_role`): devuelve el
  `profile_id` si la llave existe, no está revocada, el perfil está activo y su rol es `general_manager` o `admin`;
  si no, `null`. Actualiza `last_used_at`.
- **RF-04** `mcp_as(p_profile uuid) returns void` (interna): falla con `forbidden` si el perfil no está activo o no es
  global; fija `request.jwt.claims` (`sub`, `role = authenticated`) y `request.jwt.claim.sub` para la transacción.
- **RF-05** Funciones de lectura, todas `security definer`, `search_path = ''`, solo `service_role`, primer parámetro
  `p_actor uuid`, llaman `mcp_as(p_actor)` y luego a la función existente:
  `mcp_branches(p_actor)`, `mcp_sales_overview(p_actor, p_day date)`,
  `mcp_sales_by_channel(p_actor, p_from date, p_to date, p_branch smallint)`,
  `mcp_monthly_goals(p_actor, p_month date, p_branch smallint)`,
  `mcp_strategies_day(p_actor, p_day date, p_branch smallint)`, `mcp_daily_report(p_actor, f jsonb)`,
  `mcp_recontact_agenda(p_actor, f jsonb)` (sin listas de clientes), `mcp_quality_rows(p_actor, p_from, p_to,
  p_branch)` y `mcp_performance_rows(p_actor, p_from, p_to, p_branch)` (insumos de `collectAlerts`).
  `mcp_daily_report` y `mcp_recontact_agenda` quitan del resultado todo campo de contacto (`phone*`, `ci*`,
  `document*`, `email*`).
- **RF-06** `mcp_log_call(p_token uuid, p_tool text, p_ok boolean) returns void` y
  `mcp_revoke_token(p_token_id uuid) returns void` (solo `service_role`).
- **RF-07** Edge Function `supabase/functions/jarvis-mcp/index.ts`: contrato H7; llave → `sha256` →
  `mcp_token_owner`; herramientas `branches`, `sales_overview`, `sales_by_channel`, `monthly_goals`,
  `strategies_day`, `daily_report`, `recontact_agenda`, `quality_alerts`, `alerts` con entradas validadas en `src/features/jarvis/mcp.ts` (sin dependencias nuevas: Captación no usa zod) y
  descripción en español (qué devuelve y cuándo usarla). La lógica de entradas, rangos y recorte vive en
  `src/features/jarvis/mcp.ts` (pura, con pruebas).
- **RF-08** Script `scripts/create-mcp-token.mjs <correo> [etiqueta]` (usa la clave de servicio del entorno local o de
  producción que se le pase; nunca la escribe en disco).

## Criterios de éxito

Pruebas de aceptación (escritas por Claude, en rojo el 2026-12-19): `supabase/tests/jarvis_mcp_test.sql` (pgTAP, 40) y
`tests/unit/jarvis_mcp_082.test.ts` (Vitest). Contrato de `src/features/jarvis/mcp.ts`: `MCP_TOOLS`, `MCP_MAX_TEXT`,
`resolveDay`, `resolveMonth`, `resolveRange`, `capText`, `bearerToken`, `digestToken`.

- pgTAP: RF-01 a RF-06 (permisos por función y rol, llave revocada/inactiva/rol no global, identidad fijada, campos
  de contacto quitados, rastro sin argumentos).
- Vitest: lógica de `src/features/jarvis/mcp.ts` (fechas por defecto en hora de Bolivia, rango inválido, recorte).
- QA: la Edge Function local responde el contrato H7 con `curl`, y Jarvis (spec 001) la agrega en Ajustes y contesta
  «¿cuánto vamos de venta hoy?» con los mismos números que la pantalla Metas.
- Ninguna prueba existente deja de pasar.

## Fuera de alcance (después)

Acciones (asignar, reasignar, pedir referidos), llaves para jefes de ventas o encargadas (otro ámbito), búsqueda de
clientes con datos de contacto, inicio de sesión único con el portal en lugar de llaves.

## Validado con el usuario (2026-12-19)

- El asistente se llama **Agapito** (antes Jarvis; por dentro el código sigue diciendo `jarvis`).
- Primera versión **solo de lectura** (D1) y **sin datos de contacto de clientes** (D5): aprobado.
- **D3 acotada**: en esta entrega la llave es solo para **Mauricio Sanchez Semo** (gerente general). No se le crea rol
  al subgerente. El script sigue aceptando `general_manager` y `admin`, pero solo se emite la llave de Mauricio.
- La llave tiene el prefijo `cap_` + 32 bytes en base64url (como `seg_` en Seguimiento).
- Despliegue: la Edge Function y la migración van a producción por el flujo habitual (pre/poscheck y autorización
  explícita); variables nuevas: ninguna (usa `SUPABASE_SERVICE_ROLE_KEY` y `SUPABASE_URL` del entorno de funciones).
