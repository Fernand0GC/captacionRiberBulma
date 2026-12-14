# Continuidad · captación / 071 Estrategias para Administración

Actualizado: 2026-12-12 18:45 (America/La_Paz). Responsable: Claude (PM y QA); desarrollo: Codex (perfil mauricio).

- Objetivo y criterios: `spec.md` de esta carpeta (amplía la 061: sucursal en la tarjeta, período, por turno, por sucursal,
  meta y %, conversión, tareas no hechas, totales y Excel; D1 Clientes del sistema → Seguimiento de contactos).
- Etapa: desarrollo (encargo `codex/paso-1.md` lanzado).
- Estado de entrega: en curso.
- Repo, worktree, rama y HEAD: `worktrees/captacion-071`, `feat/071-estrategias-administracion`, base `main` `4cc5b41`.
- Cambios locales (sin commit; el repo pide que el usuario haga los commits):
  - spec y encargo;
  - pruebas nuevas `supabase/tests/strategy_report_test.sql` y `tests/unit/strategyReport071.test.ts`;
  - ajuste de `supabase/tests/strategy_day_test.sql` por D1;
  - migración `supabase/migrations/20261220000100_strategy_report.sql`;
  - datos y script de QA en `qa/`.
- Datos locales de QA cargados: `qa/datos-qa071.sql`. Borrar con `qa/limpiar-qa071.sql` al cerrar, con permiso del usuario.
- Evidencia (2026-12-12): pruebas en rojo por la razón correcta.
  - pgTAP: no existe `strategy_report`; D1 sin aplicar.
  - Vitest: no existe el módulo `strategyReport`.
- Próximo paso: revisar lo que entregue Codex. Después:
  1. aplicar la migración con `docker exec ... psql -1`;
  2. correr pgTAP 071 y 061, vitest, tsc y eslint;
  3. levantar vite en el puerto 5181 y correr `node qa/qa071.js`.
- Límites: sin push ni producción. La migración va a producción con Fer o con el usuario.

## Corrección C1 · 2026-12-14 · Codex

- Estado: TERMINADO el encargo `codex/paso-1-correcciones.md`, código local sin commit ni push.
- Revisión: rama `feat/071-estrategias-administracion`, HEAD `4cc5b41a05a6ff0e07befa0549e84d0d5982d40c` más cambios locales preexistentes preservados.
- Archivo de producto modificado en esta entrega: `src/features/dashboard/StrategyDayCard.tsx`.
- Todas las tablas del reporte y el total general comparten un colgroup y `lg:table-fixed`: Canal 24 %, Tareas 16 %, Captados 10 %, Meta 12 %, Ventas 12 %, Conversión 11 %, Medio que suma 15 %. Aplica a Total, Por turno y Por sucursal. El medio se ajusta en varias líneas.
- Bajo 1024 px el colgroup está oculto y se conserva el layout automático y los contenedores de desplazamiento existentes.
- Evidencia propia (2026-12-14): `npx vitest run --configLoader runner`: 78 archivos, 899 pruebas aprobadas; `npx tsc --noEmit -p tsconfig.app.json`: salida vacía, código 0; `npx eslint src tests`: salida vacía, código 0; `git diff --check`: sin errores.
- Revisión del diff de esta corrección: solo presentación; sin cambios en pruebas, migraciones, lógica de reportes, textos ni roles accesibles. Ajuste visual de bajo riesgo, verificado por revisión de código según excepción de CALIDAD.md; no se repitió QA de navegador y no se atribuyen a esta revisión sus resultados previos.
- Siguiente: disponible para revisión visual de QA; integración y producción fuera de este encargo.

## QA de Claude · 2026-12-14 — TERMINADO en local
- Migración `20261220000100` aplicada en local (`docker exec … psql -1`), esquema recargado.
- pgTAP: strategy_report 27/27, strategy_day 23/23, supervisor_branch_lead 216/216. `panel_official_sales_test` 39/40:
  la 29 depende de la fecha (espera `from` = hoy de cuando se escribió); prueba `daily_sales_by_channel`, ajena a la 071.
- Vitest 899/899, tsc y eslint 0.
- Navegador `qa/qa071.cjs` (gerente, jefe.ventas, enc.verdolago; 1440 y 360 px): 48/48. Errores del script corregidos por
  Claude: extensión `.cjs`, localizador de la tarjeta y tipos en las llamadas SQL.
- Corrección C1 (Codex, `codex/paso-1-correcciones.md`): columnas con los mismos anchos en todas las tablas. Verificada.
- Spec: se quitó «modo noche» (la app no lo tiene).
- Datos QA071 recargados con fecha 14/12 (los del 11-12/12 borrados). Borrar con `qa/limpiar-qa071.sql` **el mismo día**.
- Recorrido guiado `qa/tour071.cjs` (10 pasos; `QUEDAR=1` deja Chrome abierto).
- Pendiente: validar con Maya (D1), pase a producción cuando el usuario lo pida (precheck/pase/poscheck como la 068).

## Pase a producción · 2026-12-14
- Estado: **TERMINADO · EN PRODUCCIÓN**.
- Commit `ea58d22`; `main` (con la 068) traído a la rama, merge `87f9556`. Vitest 908/908, tsc y eslint 0, pgTAP 068 24/24,
  followup_status 34, supervisor_branch_lead 216. strategy_report 27/27 y strategy_day 23/23 **sin los turnos de la 072**:
  la sesión 072 aplicó `20261221000100_duty_shifts.sql` en la base local compartida y puso a jefe.ventas de turno hoy,
  lo que le da todas las sucursales (3 fallos de jefa en cada prueba). No es de la 071; producción no tiene la 072.
- Base: precheck 7/7 (`RB-union/precheck-071-produccion.sql`), pase (`pase-071-migracion.sql`, una transacción),
  `migration repair` 20261220000100 applied, poscheck 4/4 (`poscheck-071-produccion.sql`). Ensayo local con rollback OK.
- App: merge a `main` `735849d` + push; Vercel Production Ready; el sitio sirve la tarjeta nueva (`DashboardPage`).
- Volver atrás: `RB-union/reversion-071-produccion.sql` + `git revert -m 1 735849d`.
- Pendiente: validar D1 con Maya; borrar datos QA071 locales (hoy, con `qa/limpiar-qa071.sql`).
