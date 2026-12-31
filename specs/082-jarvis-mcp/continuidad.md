# Continuidad · captación / 082-jarvis-mcp

Actualizado: 2026-12-19 (America/La_Paz). Responsable: Claude (PM/QA). Programa: Codex.

- Objetivo y criterios: `spec.md` (aprobada 2026-12-19: solo lectura, sin datos de contacto, llave solo para Mauricio).
- Worktree `worktrees/captacion-082`, rama `feat/082-jarvis-mcp` desde `origin/main` 7b16e49. `node_modules` enlazado
  al checkout principal. Sin commit (regla del repo: git lo ejecuta el usuario).
- Pruebas en rojo: `supabase/tests/jarvis_mcp_test.sql` (40) y `tests/unit/jarvis_mcp_082.test.ts`.
  Migración vacía `supabase/migrations/20261229000100_jarvis_mcp.sql`.
- Encargo: `codex/paso-1.md` (Codex entregó 2026-12-19). **QA local en verde**: pgTAP 40/40 (corregí 2 errores
  míos de la prueba: CTE recursiva y `deactivated_at`), Vitest 1089/1089, tsc y lint limpios; Edge Function servida
  en local (`supabase functions serve jarvis-mcp --no-verify-jwt`): contrato H7 completo con curl (405/401/202/400/
  -32601/-32602/isError) y las 9 herramientas con datos de la copia de producción, rastro en `mcp_calls`.
  Script de llaves probado (rechaza encargado; `--archivo` escribe con permisos 600).
  La migración se aplicó a mano con psql (la base local es copia de producción y su historial no coincide).
- **En producción 2026-12-19** (autorizado por el usuario): migración por `db query --linked` con pre/poscheck
  (`RB-union/precheck|migraciones|poscheck-082-produccion.sql`, poscheck 7/7), función `jarvis-mcp` publicada con
  `--no-verify-jwt`, llave «Agapito de Mauricio» (id b1cfe2fb…) creada insertando solo el sha256; la llave está en
  `~/agapito-llave-captacion.txt` (600), a borrar cuando se pegue en Agapito. Probado con la llave real: 401 sin llave,
  9 herramientas, ventas de hoy de 12 sucursales, 23 alertas.
  Dirección: `https://bivyhhanipdgmxzrmrll.supabase.co/functions/v1/jarvis-mcp`.
- Estado: TERMINADO salvo el commit (lo hace el usuario) y que Mauricio pegue la llave. Nota para Fer: función nueva
  `jarvis-mcp` (redeploy siempre con `--no-verify-jwt`); sin variables nuevas; volver atrás = `mcp_revoke_token` o
  borrar la función.
- Próximo: QA (pgTAP en base local 56322 con `migration up`, Vitest, tsc, lint, `supabase functions serve` + curl),
  luego conectar Agapito localmente; producción con autorización del usuario.
