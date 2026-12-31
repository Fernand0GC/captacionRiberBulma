# Continuidad · captación / 083-mcp-superusuario

Actualizado: 2026-12-21 (America/La_Paz). Responsable: Claude (PM/QA). Programa: Codex.

- Pedido del usuario 2026-12-21: MCP de superusuario para Seguimiento, Captación y la web, con un solo conector
  (ChatGPT y Claude). Decisiones: leer y escribir todo, con datos de contacto, un conector desde ya, llaves para
  Daniel (admin) y Mauricio Sanchez Semo (general_manager). Orden: E1 = puerta `rb-mcp` + Seguimiento + Captación
  completa; E2 = web. Esta spec es la parte de Captación de E1.
- Worktree `worktrees/captacion-083`, rama `feat/083-mcp-superusuario` desde `feat/082-jarvis-mcp` 6487b69 (commit de
  la 082 hecho el 2026-12-21 a pedido del usuario). `node_modules` enlazado al checkout principal.
- Pruebas en rojo 2026-12-21 (por la razón correcta: falta `mcp_tokens.scope` / falta `@/features/mcp/superuser`):
  `supabase/tests/mcp_superuser_test.sql` (pgTAP 49) y `tests/unit/mcp_superuser_083.test.ts`. La prueba de la 082 sigue
  en verde. Migración vacía `supabase/migrations/20261230000100_mcp_superuser.sql`. Sin commit (git lo hace el usuario).
- Encargo `codex/paso-1.md`: Codex entregó 2026-12-21 (catálogo 106 funciones: 53 lectura, 53 escritura).
- **QA en verde 2026-12-21**: migración aplicada a mano con psql en la base local; pgTAP 083 49/49 y 082 40/40;
  Vitest 1104/1104; tsc y lint limpios; Edge Function servida en local (API en 56321, no 54321) y contrato HTTP 29/29
  con `scratchpad/qa083.sh` (incluye prepare → confirm real de `void_prospect`, revertido al final). Errores míos
  corregidos en las pruebas: función volátil en un WHERE, `deactivated_at`, celular dentro de `prospect`. Cambio de
  contrato: prueba D7 de la 082 (ver spec). Exclusiones D8 y `my_*` validadas por el usuario.
- Base local: Colima + `supabase start -x realtime,storage-api,imgproxy,logflare,vector` desde `captacionRiberBulma`
  (contenedor `supabase_db_riber-captacion`, 56322). Correr pgTAP con
  `docker exec -i supabase_db_riber-captacion psql -U postgres -At < supabase/tests/<archivo>.sql`.
- Próximo: commit (lo hace el usuario), luego spec `rb-mcp` 001 (puerta única) y llaves de Seguimiento. Producción de la 083
  junto con la puerta, con autorización del usuario.
- Commit `99151ca` 2026-12-21 (a pedido del usuario). **En producción 2026-12-21** (autorizado por el usuario):
  migración por `db query --linked` con pre/poscheck (`RB-union/precheck|migraciones|poscheck-083-produccion.sql`,
  poscheck 9/9, catálogo 106), función `superuser-mcp` publicada con `--no-verify-jwt`. Llaves superuser de Daniel y
  Mauricio Sanchez Semo creadas insertando solo el sha256; las llaves están en `~/rb-llaves/captacion-*.txt` (600).
  Prueba en producción con la llave de Daniel: 4 herramientas, catálogo, `read duty_today` sin error.
  Dirección: `https://bivyhhanipdgmxzrmrll.supabase.co/functions/v1/superuser-mcp`.
- Estado: TERMINADO (producción). Falta: merge a main y push (usuario/Fer).
