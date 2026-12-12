# Continuidad · Captación 063

Actualizado: 2026-12-12, Claude. Etapa: pruebas en rojo escritas; encargo `codex/paso-1.md` enviado a Codex.

- Worktree: `RB-union/worktrees/captacion-063`; rama `feat/063-rechazado` (base `82d6884`, main).
- Línea base antes del cambio: Vitest 71 archivos / 852 pruebas en verde. pgTAP del seguimiento en verde salvo
  `followup_test` n.º 7 («bandeja: aparece lo asignado»), que ya fallaba en main por datos locales.
- Rojo comprobado: `rejected063.test.ts` (falta `followupRules`), `rejected_063_test.sql` (falta catálogo y enum).
- Siguiente: revisar la entrega de Codex, aplicar migraciones en local con `docker exec … psql -1`, correr pruebas y QA en navegador.

## Implementación Codex · 2026-12-12

- Revisión: HEAD `82d6884d7ab3af09c857a244389a80a10b5b4c73`, rama `feat/063-rechazado`, cambios sin commit.
- Implementados enum separado, checks y parches de funciones vigentes; lógica pura, diálogo, transporte del motivo, historial y filtro. No se cambian permisos, recaptación ni pruebas previas.
- Rojo propio: `npx vitest run tests/unit/rejected063.test.ts --configLoader runner` falla por faltar followupRules antes de implementar.
- Verde propio: `npx vitest run --configLoader runner`: 72 archivos, 860 pruebas. `npx eslint .`: salida 0.
- Entorno: `npx vitest run` y `npx tsc -b` no pueden escribir cachés en node_modules (enlace a dependencias fuera de los permisos del worktree). Se usa configLoader runner para Vitest y se verificará TypeScript con buildinfo en /tmp.
- TypeScript detectó incompatibilidad con contactos anteriores sin reject_reason: corregido como campo opcional y nullable; no se modificaron las pruebas.
- Releídas completas ambas migraciones y comprobadas las cinco anclas old con coincidencia exacta única en vigente-*.sql.
- Revisión independiente de código en curso: gpt-6.2-astra, xhigh, por incluir migraciones. Base y navegador corresponden al pase QA posterior del encargo; no ejecutados aquí.

### Comprobación final y cobertura

- `npx tsc -p tsconfig.app.json --incremental --tsBuildInfoFile /tmp/captacion-063-app.tsbuildinfo`: salida 0.
- `npx tsc -p tsconfig.node.json --incremental --tsBuildInfoFile /tmp/captacion-063-node.tsbuildinfo`: salida 0. Ambos proyectos de `tsc -b` comprobados.
- `git diff --check`: salida 0.
- Criterios UI 1–4: `src/features/followup/ResultDialog.tsx` (posición, rojo, radios, limpiar motivo, observación, Guardar, aviso y conservación tras error); reglas en `followupRules.ts`.
- Criterio UI 5: `src/features/client/ClientPage.tsx` y `api.ts` (etiqueta con motivo y tipo del historial).
- Criterio UI 6: `src/features/prospects/search.ts`; Gestión usa `Object.entries(RESULT_LABEL)` en `DailyView.tsx`, así que incorpora la nueva opción automáticamente.
- Criterio UI 7: botones en dos columnas, texto ajustable y min-w-0; comprobación visual a 360 px pendiente de QA navegador.
- Contrato SQL: migraciones `20261212000100_rejected_enum.sql` y `20261212000200_rejected_result.sql`; validación detrás de idempotencia/permisos, tres checks, cierre efectivo, motivo en historial. Reapertura y cerrados reutilizan funciones existentes.
- Datos: `src/features/followup/api.ts` envía reject_reason mediante el payload existente y reexporta tipos/etiquetas.
- Decisiones: campo del historial opcional para contactos previos y respuestas previas al despliegue; helper acepta null/undefined. Uso de dollar quoting en parches para mantener textos legibles y verificables.
- Consumo registrado mediante sdd_consumo.py en consumo.jsonl, sin inventar tokens (contador no disponible).
- No se aplicaron migraciones, no hubo cambios en dependencias, configuración, pruebas o migraciones anteriores; sin commit/push.

### Revisión independiente de código

- Revisor: gpt-6.2-astra, xhigh, agente separado con contexto nuevo. Revisó HEAD indicado más el diff y archivos nuevos, incluida la corrección del tipo opcional.
- Confirmó las cinco anclas únicas, preservación de permisos e idempotencia, cierre efectivo, reapertura, historial y filtro. Inspección CSS compatible con 360 px; sin ejecución en navegador.
- Observación del contrato: SQL usa trim/btrim (espacio ordinario), mientras JavaScript usa String.trim() (incluye tabuladores/saltos de línea). Una llamada directa con motivo other y solo esos caracteres puede superar SQL. Se conserva literalmente el CHECK y v_note prescritos por paso-1; el diálogo los rechaza antes de enviar. QA puede proponer un endurecimiento posterior del contrato.
- Estado: TERMINADO — implementación de paso-1 y verificaciones locales disponibles. Pendiente del pase QA previsto: aplicar ambas migraciones en transacciones separadas, ejecutar pgTAP solicitados y recorrer navegador (incluido 360 px, error de guardado y reapertura). No se afirma validación de base ni producción.

## QA de Claude · 2026-12-12
- Migraciones `20261212000100_rejected_enum.sql` y `20261212000200_rejected_result.sql` aplicadas en local (docker exec psql -1), cada una en su transacción.
- pgTAP: `rejected_063_test` 25/25; regresión del seguimiento en verde (followup_status, followup_status_context, recontacto,
  take_on_followup, my_contacts_assigned, contact_priority, prospect_detail, agenda_assigned_today, agent_assigned, daily_report);
  `followup_test` n.º 7 sigue fallando igual que en main (previo).
- Vitest 72 archivos / 860 en verde; `tsc -b` y `eslint .` sin errores.
- Navegador (`qa/qa-navegador.mjs`, aux.verdolago, 360 px): 12/12 OK. Capturas en `qa/pase-navegador/`.
- Corrección de Claude a su propia prueba: el caso de permisos usaba una ficha sin responsable; ver hallazgo abajo.

## Hallazgo previo (fuera de alcance, sin tocar)
`can_work_prospect(branch, null)` devuelve NULL para quien no administra la sucursal (`p_assigned = auth.uid()` con NULL),
y `add_followup` hace `if not … then raise` → NULL no lanza. Efecto: cualquier usuario con `can_follow_up` (auxiliar,
supervisor, encargado de OTRA sucursal) puede registrar un seguimiento sobre una ficha SIN responsable de cualquier sucursal,
y queda como su responsable. Reproducido en local. Propuesta: tarea aparte (`coalesce(..., false)`), decide el PO.

## Pendiente
- QA de aceptación del PO; commit (propuesto) y pase a producción por Fer.

## Pase a producción · 2026-12-12 (autorizado por el PO)
- Archivos en `RB-union/`: `precheck-063-produccion.sql`, `pase-063-1-enum.sql`, `pase-063-2-migracion.sql`, `poscheck-063-produccion.sql`, `reversion-063-produccion.sql` (ensayada en local con ROLLBACK).
- Precheck prod 9/9 OK → enum → migración (una transacción) → poscheck 8/8 OK → `migration repair --remote` de las 2 versiones.
- `main` avanzó a `c0dfa91` (ff) y se hizo push. Deploy de Vercel no verificado desde la terminal (gh sin sesión).
