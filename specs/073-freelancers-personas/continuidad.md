# Continuidad · Spec 073 freelancers como personas

## Paso 1 · spec, pruebas en rojo y encargo · 2026-12-14

- Estado: **PARCIAL**. Spec aprobada por el usuario (D1–D13). Codex trabajando en `codex/paso-1.md`.
- Worktree `RB-union/worktrees/captacion-073`, rama `feat/073-freelancers-personas` desde `main` 2386294.
  `node_modules` es un enlace al checkout principal (no versionar). **Sin commits**: en este repo Git lo ejecuta el usuario.
- Pruebas en rojo: `supabase/tests/freelancer_people_073_test.sql` (79, falla por `public.freelancers` inexistente) y
  `tests/unit/freelancerPeople073.test.ts` (falla por módulo inexistente).
- Pruebas existentes cambiadas por contrato (H5): `referrals_test.sql` y `referrer_asks_test.sql` (freelance → staff
  en referidores creados por jefes). Línea base antes de tocar: todas las relacionadas en verde salvo
  `referrals_test` (10 ok y luego `invalid_input`, ya fallaba).
- Migración: `supabase/migrations/20261222000100_freelancer_people.sql` (vacía hasta que entregue Codex).
- Siguiente: revisar la entrega, aplicar la migración a la base local (`docker exec -i supabase_db_riber-captacion psql …`),
  correr pgTAP y Vitest, QA en navegador (`vite --port 5181`, cuentas admin, enc.verdolago, aux.verdolago, jefe.ventas).

## Correcciones del paso 1 · 2026-12-14

- Encargo: `codex/paso-1-correcciones.md`. Rama `feat/073-freelancers-personas`, HEAD
  `238629458ab0930d958b4da37ed7319e7c0f15e6`, con trabajo previo sin commit preservado.
- CI: el intento de agregar muestra `ciError` debajo del campo con `role="alert"` en Registro,
  Planificación y Cargar. Se conserva validación en blur y bloqueo por `lookupNotice`.
- Referidores y metas: nombre, celular, tipo y orden Freelance deshabilitados con opacidad para
  quienes no son Sistemas; meta editable y Sistemas sin cambios.
- Archivos de producto: `BroughtByPicker.tsx`, `ReferrerPicker.tsx`, `AssignmentDialog.tsx`,
  `FreelancerCiField.tsx`, `ReferrersSection.tsx`. No se modificaron migraciones ni pruebas.
- Verificación propia: `npx vitest run --configLoader runner`: 82 archivos, 951 pruebas OK;
  `npx eslint .`: exit 0 sin salida; `git diff --check`: exit 0.
- `npx tsc -b`: exit 1, TS5033 EPERM al escribir los dos `.tsbuildinfo` dentro de `node_modules`
  (enlace fuera del sandbox). Verificación alternativa de ambos proyectos con
  `npx tsc -p tsconfig.app.json --incremental --tsBuildInfoFile /tmp/captacion-073-correcciones/tsconfig.app.tsbuildinfo`
  y equivalente `tsconfig.node.json`: ambos exit 0 sin salida. Logs en `/tmp/captacion-073-correcciones/`.
- No se ejecutó navegador ni pgTAP en esta corrección. Se respeta el encargo de no tocar pruebas;
  no se atribuye TDD a esta ronda. Revisión independiente de código solicitada a gpt-6.2-astra (high).
- QA independiente gpt-6.2-astra (high): aprobado por revisión estática de los cinco archivos frente a las copias previas; sin hallazgos. No verificó navegador.
- Estado: **TERMINADO** el encargo de correcciones local, con la limitación de caché de `tsc -b` documentada. Sin commit ni despliegue; sin pendientes de implementación de este encargo.

## QA y cierre local · 2026-12-14

- Estado: **TERMINADO en local** (sin commit ni producción).
- pgTAP 073 79/79 (corregí mi prueba: la encargada necesita «Planificar», spec 053). Relacionadas en verde;
  `referrals_range_test` también cambia por contrato («Rango Beto» → staff). Los demás fallos de la suite completa son
  previos (lista de la 072) o por jefe.ventas de turno hoy en la base local (dato de la 072).
- Vitest 951/951 · tsc · lint · build (115 KB gzip inicial) · navegador `qa/qa073.cjs` 33/33.
- `db:clean` ahora borra personas freelancer E2E. **Incidente**: al validarlo envuelto en rollback se ejecutó de
  verdad (el script hace su propio commit): la base local quedó sin captaciones.
- Datos QA: prefijo `QA073`; se borran con `qa/qa073-limpiar.sql` (pedir permiso al usuario).
- Siguiente: recorrido guiado, validar con Sistemas/ventas, commit por el usuario, pase a producción (nota en la spec).

## Producción · 2026-12-14

- Estado: **TERMINADO en producción** (base y código); Vercel no verificado (sin URL de producción a mano y `gh` sin sesión).
- Precheck `RB-union/precheck-073-produccion.sql` 12/12 (fragmentos que parchea presentes) → `pase-073-migracion.sql`
  con `supabase db query --linked --yes` (CLI 3.5 de Homebrew; el de `npx` 2.x no tiene `--read-only`) → poscheck
  `poscheck-073-produccion.sql` 9/9 → commit `b403766` + merge `cfb0c1b` a `main` (951 tests, tsc, build) → push →
  `migration repair --status applied 20261222000100 --linked --yes`.
- Volver atrás: app anterior (revert del merge `cfb0c1b`) y `RB-union/reversion-073-produccion.sql` (probada en local con
  rollback; exportar antes `freelancers` y `freelancer_events`).
- Siguiente: confirmar Vercel Ready; Sistemas completa el CI de los 28 freelancers «Falta CI»; validar formato de CI y
  motivos con Sistemas y ventas; borrar datos QA073 locales (con permiso) y el worktree.

## Paso 2 · barra de filtros (H6) · 2026-12-14

- Origen: el usuario revisó en producción y los filtros por columna no servían (foco, CI con puntos, Estado por texto,
  atajos sin estado activo, dos filtros de sucursal, celular). Decisión D14: barra visible arriba.
- Rama `fix/073-filtros-freelancers` (desde `main` 86e849c), sin commit. Sin cambios de base.
- Vitest 971/971 (nueva `freelancerView073.test.ts`), tsc, lint, build; navegador `qa/qa073-filtros.cjs` 33/33;
  recorrido `qa/tour073-filtros.cjs` corrido a la vista.
- Siguiente: aprobación del usuario para subir (commit + merge a main + push; sin migración).
