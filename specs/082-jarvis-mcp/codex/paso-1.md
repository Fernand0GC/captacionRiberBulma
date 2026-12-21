# Encargo para Codex · Spec 082: conector MCP de Captación para Agapito (solo lectura)

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-082`, rama `feat/082-jarvis-mcp`.
- Lee `CLAUDE.md`, `.specify/memory/constitution.md` y `specs/082-jarvis-mcp/spec.md` completa (manda la spec).
- Modelos a seguir:
  - Edge Function: `supabase/functions/daily-alerts/` (`index.ts` + `deno.json` con alias `@/` a `src/`).
  - Patrón MCP (otro repo, **solo léelo**): `/Users/daniel/Documents/RB-union/seguimiento/src/datos/mcp/servidor.ts`
    y su migración de `token_mcp` / `como_persona()`. Copia el contrato, no el código de Next.
  - Funciones de base recientes con `security definer`, `search_path = ''`, `revoke`/`grant`: `supabase/migrations/20261210000200_panel_official_sales.sql`.
- Se reutiliza **sin modificarlo**: `daily_sales_overview`, `daily_sales_by_channel`, `monthly_goals_progress`,
  `strategy_day`, `daily_report`, `recontact_agenda`, `data_quality_alerts`, `channel_performance`, `app_role()`,
  `app_is_active()`, `is_global()`, `src/lib/dates.ts` (`laPazDate`, `alertRanges`), `src/lib/errors.ts` (`AppError`),
  `src/features/alerts/summary.ts` (`collectAlerts`).

## Pruebas que ya existen y hoy fallan

- `supabase/tests/jarvis_mcp_test.sql` (pgTAP, 40): tablas, permisos por función, llaves, «corre como la persona»,
  mismos números que la app, sin datos de contacto, rastro y revocación.
- `tests/unit/jarvis_mcp_082.test.ts` (Vitest): `src/features/jarvis/mcp.ts`.

Deben seguir pasando todas las demás (`supabase/tests/*.sql` y `pnpm test`).

## Qué construir

1. **Migración `supabase/migrations/20261229000100_jarvis_mcp.sql`** (ya creada, solo con un comentario):
   - RF-01 y RF-02 tal cual la spec; RLS activa y **sin políticas**; `revoke all` a `anon` y `authenticated`.
   - RF-03 `mcp_token_owner(p_digest text) returns uuid`: solo `service_role`. Devuelve el perfil si la llave no está
     revocada y el perfil está activo con rol `general_manager` o `admin`; si no, `null`. Marca `last_used_at` solo
     cuando la acepta.
   - RF-04 `mcp_as(p_profile uuid) returns void`: interna, **sin** `execute` para `anon`, `authenticated` ni
     `service_role`. Si el perfil no está activo o no es `general_manager`/`admin` → `raise exception 'forbidden'`.
     Si sí, fija para la transacción `request.jwt.claims` = `{"sub": <id>, "role": "authenticated"}` y
     `request.jwt.claim.sub` (con `set_config(..., true)`), para que `auth.uid()` y `app_role()` sean los de esa persona.
   - RF-05 las nueve `mcp_*` de lectura con las firmas exactas de la spec. Cada una: `security definer`,
     `set search_path = ''`, primer paso `perform public.mcp_as(p_actor)`, luego devuelve **exactamente** lo que
     devuelve la función existente (todas devuelven `jsonb`). `mcp_branches` devuelve un arreglo
     `[{id, name}]` de las sucursales activas que esa persona ve (`scoped_branches(null)` o equivalente).
     `mcp_quality_rows` = `data_quality_alerts`; `mcp_performance_rows` = `channel_performance`.
   - D5: `mcp_daily_report` y `mcp_recontact_agenda` quitan **en cualquier nivel** las claves que empiezan con
     `phone`, `ci`, `document` o `email` (una función interna recursiva). Ignoran claves raras del filtro `f`.
   - RF-06 `mcp_log_call` y `mcp_revoke_token`. `mcp_calls` tiene solo `id, token_id, tool, at, ok`.
   - Todas las públicas del conector: `grant execute ... to service_role` y nada más.
2. **Lógica pura `src/features/jarvis/mcp.ts`** (la usa la Edge Function; sin dependencias nuevas, Captación no
   tiene zod): `MCP_TOOLS` (9 herramientas, nombres en inglés, descripción en español de qué devuelve y cuándo usarla,
   `inputSchema` JSON Schema de tipo objeto con fechas `string` AAAA-MM-DD y `branch_id` `integer`,
   `annotations: { readOnlyHint: true }`), `MCP_MAX_TEXT = 50000`, `resolveDay`, `resolveMonth`, `resolveRange`
   (máx. 93 días inclusive; error `new AppError('invalid_input', 'Rango de fechas inválido')`), `capText`,
   `bearerToken`, `digestToken` (sha256 hex con `crypto.subtle`, sirve en Node y Deno). Lo exacto está en la prueba.
3. **Edge Function `supabase/functions/jarvis-mcp/index.ts` + `deno.json`** (contrato H7):
   - Solo `POST` JSON-RPC 2.0 sin estado. `GET`/`DELETE` → 405; notificación (sin `id`) → 202; JSON inválido → 400;
     método desconocido → -32601; herramienta desconocida → -32602 «No existe esa herramienta.».
   - `initialize` → `serverInfo.name = "captacion"`; `tools/list` → `MCP_TOOLS`; `tools/call` →
     `{ content: [{ type: "text", text: capText(resultado) }] }`; argumentos inválidos o error de base →
     `isError: true` con el mensaje en español.
   - Llave: `bearerToken` → `digestToken` → RPC `mcp_token_owner`. Si es `null` → HTTP 401 «Llave inválida o
     revocada.» y no ejecuta nada. Cliente con `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` del entorno.
   - `alerts`: llama `mcp_quality_rows` y `mcp_performance_rows` con `alertRanges(laPazDate(new Date()))` y arma la
     respuesta con `collectAlerts` (igual que `daily-alerts`).
   - Después de cada `tools/call`: `mcp_log_call(token_id, tool, ok)` (necesitas el id de la llave: agrega en la
     migración lo mínimo para obtenerlo, por ejemplo que `mcp_token_owner` también sirva para buscarlo, sin cambiar su firma
     ni su resultado; puedes sumar una función `mcp_token_id(p_digest text) returns uuid` solo para `service_role`).
   - Desactiva la verificación de JWT de Supabase para esta función como lo hace `daily-alerts` (revisa cómo está
     configurado; no toques `config.toml` si no hace falta y, si hace falta, dilo en tu resumen en lugar de tocarlo).
4. **Script `scripts/create-mcp-token.mjs <correo> [etiqueta]`** (RF-08): llave `cap_` + 32 bytes base64url; guarda
   solo el sha256; con rol distinto de `general_manager`/`admin` o perfil inactivo se niega con «Solo Gerencia o
   Sistemas pueden tener llave». Lee `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` del entorno; nunca los escribe.
   Opción `--archivo <ruta>`: en vez de imprimir la llave, la escribe en ese archivo con permisos 600.

## Límites

- No modifiques pruebas existentes ni migraciones anteriores. No toques pantallas ni otras funciones.
- Sin dependencias nuevas. Sin `.env*`. Sin commit ni push (en este repo git lo hace el usuario).
- TypeScript estricto, sin `any`.

## Cómo comprobar

No tienes Docker: QA corre la base y la función.

```sh
pnpm test -- tests/unit/jarvis_mcp_082.test.ts
pnpm test
pnpm exec tsc -b
pnpm lint
```

Antes de entregar, relee la migración completa buscando líneas cortadas o paréntesis sin cerrar.

## Qué entregar

Resumen corto: archivos cambiados, salida de los comandos, dónde se resuelve cada RF, y tus decisiones propias.
