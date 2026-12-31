# Encargo para Codex · Spec 083: MCP de superusuario de Captación

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-083`, rama `feat/083-mcp-superusuario`.
- Lee `CLAUDE.md` y `specs/083-mcp-superusuario/spec.md` completa.
- Modelo a seguir: la spec 082 ya en esta rama. Mira `supabase/migrations/20261229000100_jarvis_mcp.sql` (llaves, `mcp_as`,
  permisos, `revoke`/`grant`), `supabase/functions/jarvis-mcp/index.ts` (contrato MCP, registro de llamadas) y
  `src/features/jarvis/mcp.ts` (lógica pura).
- Se reutiliza **sin modificar**: `mcp_as`, `mcp_tokens`, `mcp_calls` (solo se les agregan columnas), `mcp_token_owner`,
  `mcp_issue_token`, `mcp_revoke_token`, `jarvis-mcp` completa, `src/features/jarvis/mcp.ts` (importa `bearerToken`,
  `digestToken`, `capText`, `isRecord`), `src/lib/errors.ts` (`toAppError`).

## Pruebas que ya existen y hoy fallan

- `supabase/tests/mcp_superuser_test.sql` (pgTAP, 49): contrato de la base. Lee cada prueba: los códigos de error se
  buscan por fragmento (`not_enabled`, `use_prepare`, `unknown_param`, `invalid_code`, `forbidden`).
- `tests/unit/mcp_superuser_083.test.ts` (Vitest): `src/features/mcp/superuser.ts`.

Deben seguir pasando: `supabase/tests/jarvis_mcp_test.sql`, `tests/unit/jarvis_mcp_082.test.ts` y toda la suite.

## Qué construir

1. **Migración `supabase/migrations/20261230000100_mcp_superuser.sql`** (ya creada, solo con un comentario). RF-01 a RF-11:
   - `mcp_tokens.scope` con default y check; `mcp_calls.fn` y `mcp_calls.args`.
   - `mcp_catalog` cargado con **todas** las funciones del apartado «Catálogo» de la spec, con su `kind`, `area` y un
     `summary` en español de una línea (qué hace, para quién, en lenguaje de negocio). Al final, un bloque `do` que
     falle si alguna `fn` no existe en `public`.
   - `mcp_pending`.
   - Funciones con las firmas exactas de la prueba. Puntos finos:
     - `mcp_call`: arma la llamada con `format()` y `%I` para el nombre de la función y de cada parámetro; los valores
       van **siempre** como parámetros de `execute ... using p_args`, nunca concatenados. Los tipos salen de `pg_proc`
       (`proargnames`, `proargtypes`, `pronargdefaults`) con `format_type`. Conversión según RF-07: `jsonb` tal cual;
       arreglos con `array(select jsonb_array_elements_text(...))::<tipo>`; el resto `(... #>> '{}')::<tipo>`. Si hay
       varias versiones de la función, usa la que tenga todos los nombres de `p_args`; si quedan varias, `ambiguous_call`.
       Devuelve `to_jsonb(resultado)`.
     - `mcp_prepare`: ensayo en un bloque `begin ... exception` que lanza a propósito una excepción propia al final para
       deshacer; el resultado se guarda en una variable antes. Un error real de la función se vuelve a lanzar con su
       mismo mensaje (así la prueba ve `forbidden`). Solo después del ensayo bueno se inserta en `mcp_pending`.
     - `mcp_confirm`: si no hay pendiente válido para esa llave → `raise exception 'invalid_code'`. Si hay, marca
       `used_at`, ejecuta dentro de `begin ... exception when others` y devuelve `{ok, result}` o `{ok: false, error}`;
       registra en `mcp_calls` (tool `confirm`, `fn`, `args`, `ok`).
     - `mcp_catalog_list` devuelve `params` como en la prueba (`[{"name","type","has_default"}]`, en orden).
   - Todas `security definer`, `set search_path = ''`, nombres calificados con `public.`; `revoke` a `public, anon,
     authenticated` y `grant execute` a `service_role` salvo `mcp_call` (revocada también a `service_role`).
2. **Lógica pura `src/features/mcp/superuser.ts`** (RF-13): lo que pide la prueba de Vitest. El código usa
   `crypto.getRandomValues` (sirve en Deno y en el navegador). Sin dependencias nuevas.
3. **Edge Function `supabase/functions/superuser-mcp/`** (`index.ts` y `deno.json` copiando el de `jarvis-mcp` con los
   alias que uses): contrato H5 de la spec. Diferencias con `jarvis-mcp`: dueño con `mcp_superuser_owner`; el id de la
   llave con `mcp_token_id`; `initialize` con `serverInfo.name = "captacion-superuser"` e `instructions` en español
   (flujo `catalog` → `read`, o `prepare` → mostrar `preview` → pedir «sí» explícito → `confirm`; fechas en hora de
   Bolivia). `prepare` genera el código, manda su `digestToken` a `mcp_prepare` y devuelve `{preview, code, expires_at}`.
   `confirm` manda el digest a `mcp_confirm`; si `ok` es false responde con `isError`. Registro con
   `mcp_log_superuser_call` para `catalog`, `read` y `prepare`. Errores: primero `superuserMessage`, si devuelve null,
   `toAppError(...).message`.
4. **Script `scripts/create-mcp-token.mjs`**: opción `--superuser` que llama a `mcp_issue_superuser_token` (sin ella,
   igual que hoy).
5. **`supabase/config.toml` no se toca.** La función se publica con `--no-verify-jwt` (lo hace QA).

## Límites

- No modifiques pruebas existentes ni migraciones anteriores.
- No toques `jarvis-mcp`, `src/features/jarvis/`, `src/lib/errors.ts` ni ninguna función de negocio existente.
- Sin dependencias nuevas. Sin `config.toml` ni `.env*`. Sin commit ni push.
- TypeScript estricto, sin `any`. Mismo formato que los archivos vecinos.

## Cómo comprobar

No tienes Docker: QA corre la base y la función.

```sh
pnpm test -- tests/unit/mcp_superuser_083.test.ts
pnpm test
pnpm exec tsc -b
pnpm lint
```

Antes de entregar, relee la migración completa buscando líneas cortadas o paréntesis sin cerrar, y comprueba a mano que
cada `fn` del catálogo esté escrita igual que en la spec.

## Qué entregar

Un resumen corto con los archivos cambiados, la salida de los comandos, dónde se resuelve cada RF y las decisiones propias.
