# Relevo · Spec 067

- Fecha: 2026-12-12. Repo: `/Users/daniel/Documents/RB-union/captacionRiberBulma`.
- Rama: `fix/067-gerente-nacional`; HEAD: `b1b679275ee65659e948f672d6f0357618415344`.
- Preexistentes sin seguimiento: carpeta de esta spec y `supabase/tests/branch_lead_live_067_test.sql`. Se preservan el encargo, la spec y la prueba.
- Alcance: migración `20261216000100_branch_lead_live.sql`; `lead` se calcula con las nacionales activas de la sucursal al listar. Conservar `lead_id`, permisos y app; sin commit ni push.
- Reparto: implementación `gpt-6.2-astra/high`, revisión separada `gpt-6.2-astra/xhigh`.

## Evidencia propia

- `pnpm test`: PASS, 75 archivos y 878 pruebas.
- `pnpm typecheck`: PASS.
- `pnpm lint`: PASS.
- `pnpm exec supabase test db supabase/tests/branch_lead_live_067_test.sql`: bloqueado antes de ejecutar SQL por `EPERM` al escribir `~/.supabase/telemetry.json.tmp.*`.
- `docker info --format '{{.ServerVersion}}'`: acceso denegado al socket `/Users/daniel/.colima/default/docker.sock`.
- `pnpm exec supabase migration up`: bloqueado por el mismo `EPERM` de telemetría; migración no aplicada.
- `pnpm exec supabase test db`: bloqueado por el mismo `EPERM`; no se ejecutaron casos pgTAP.
- Implementador: verificación estática de anclas únicas y de que el parche solo cambia `lead` y elimina el join obsoleto; `patch_function` coincide con el patrón 065.
- QA independiente: APROBADA, sin hallazgos estáticos. Revisión del HEAD indicado y migración SHA-256 `78ad14cbafcf6f6021493a79b0cc8c4a29d162feeb57ed264534bbfdd5c22cbd`. Confirmó anclas únicas, eliminación de referencias a `l`, preservación de `lead_id` y permisos de `org_list`. No sustituye pgTAP ni verifica los datos reales de Cobija.
- `git diff --check` y comprobación del archivo nuevo con `git diff --no-index --check`: sin diagnósticos de espacios.
- No se reprodujo el rojo de pgTAP en esta sesión; el resultado previo de la spec es evidencia heredada.

## Estado y siguiente acción

**TERMINADO — implementación y revisión estática; aplicación y pgTAP pendientes por sandbox.** El helper revoca también `authenticated` para mantenerlo interno incluso ante concesiones predeterminadas. El usuario autorizó entregar el SQL aunque el sandbox impida aplicar y probar la base. Claude deberá ejecutar `supabase migration up` (nunca `db reset`) y `supabase test db`, verificando los 10 casos de `branch_lead_live_067_test.sql`, `org_assignments_test.sql` y el resto de la suite. Sin aplicación en producción. Sin dudas funcionales pendientes.

Consumo registrado con `herramientas/sdd_consumo.py` en `consumo.jsonl`; contador no disponible, sin estimaciones.

## Evidencia de Claude (QA, 2026-12-12)

- Migración aplicada en local con `docker exec ... psql -v ON_ERROR_STOP=1` (el historial local de `supabase migration up` está desfasado: `MigrationMissingRemoteError`).
- pgTAP `branch_lead_live_067_test.sql`: 10/10 (antes 4/10: rojo correcto en 2, 3, 4, 5, 6, 8).
- Suite pgTAP 88 archivos: sin regresiones frente a `specs/065-supervisor-gestiona/linea-base-pgtap.txt` (mismos 10 archivos con fallos previos, iguales o menos).
- QA navegador `qa/qa067.cjs`: 7/7 (gerente: Verdolago y Trinidad con lead_id congelado muestran «Jefe de Ventas Prueba»; Trinidad sin nacional «Sin gerente»; encargada solo su sucursal).
- Recorrido guiado `qa/tour067.cjs` corrido a la vista.
- Datos QA locales: 2 asignaciones de hoy «QA 067» en Verdolago y Trinidad (limpiar con `pnpm db:clean`).

## Pase a producción

`pase/precheck-067.sql` → migración `20261216000100_branch_lead_live.sql` → `pase/poscheck-067.sql`. Volver atrás: `pase/reversion-067.sql`.

## En producción (2026-12-12)

- Precheck: anclas 1/1, función nueva inexistente. Fabricio Vaca Claure = `sales_lead` dado de baja (venía del `lead_id` congelado).
- Migración aplicada con `supabase db query --linked --yes`; poscheck OK (función creada, `org_list` parcheada, join quitado, definer postgres).
- `main`: commit `15b8f54`, merge `161a0c5`, push; `migration repair 20261216000100 applied`. Sin deploy de app (solo base).
- Datos a revisar con ventas: Verdolago tiene a Isabel Vega y Jessica (se muestran ambas; el Excel dice solo Jessica); Santa Rosa sin nacional («Sin gerente»).
- Volver atrás: `pase/reversion-067.sql` + `git revert -m 1 161a0c5`.
