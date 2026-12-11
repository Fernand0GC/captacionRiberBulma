# Continuidad · Captación 062

Actualizado: 2026-12-11, Codex. Etapa: paso 4 implementado; QA SQL y commit pendientes de Claude.

## Paso 4: marcas null equivalen a clave ausente · 2026-12-11

- **TERMINADO el alcance de implementación del encargo `codex/paso-4-null.md`.** Base comprobada: `b1c6d30`, rama `feat/062-meta-no-corresponde`, worktree `RB-union/worktrees/captacion-062`.
- Solo se cambiaron el comentario y los cálculos de `v_goal_na` / `v_share_na` en `org_upsert`: usar el valor recibido únicamente si `jsonb_typeof(...) = 'boolean'`; ausente o null sigue la rama D7 existente. Al crear resulta false; al editar conserva la marca con meta vacía y la apaga con meta numérica. Validación de otros tipos intacta.
- Verificación propia sobre el cambio local: `pnpm test` **852/852**, 71 archivos, salida **0**; `pnpm exec tsc -b` y `git diff --check`: salida **0**.
- Prueba SQL recibida `supabase/tests/goal_na_null_062_test.sql` preservada sin cambios. El resultado rojo **10/12** (casos 3 y 7) es evidencia heredada del encargo, no una ejecución propia. No se tocó la base ni se ejecutó QA SQL, según el alcance indicado.
- Se preservaron los dos archivos inicialmente sin seguimiento (encargo y prueba SQL). Sin commit ni push. Consumo: contador no disponible; no se estimaron tokens ni costos ni se añadieron archivos fuera del alcance.
- Siguiente: Claude ejecuta la QA SQL de null y realiza el commit según el encargo. Este cierre corresponde únicamente al paso 4, no a la aceptación completa de la 062 ni a producción.

## Paso 3: corrección R2 · 2026-12-11

- Base: `09c4f1f`, rama `feat/062-meta-no-corresponde`. Se preservaron los archivos sin seguimiento del encargo y la reproducción.
- Solo se modificó `org_upsert` en la migración 062: al editar, la primera lectura obtiene sucursal/día; después toma el candado y relee la fila antes de permisos, D7, notas, volanteras y freelancers. Comentario R2 incluido. Se conserva la lectura posterior para movimiento/hermanas y el orden de creación (`org_check_results` antes del candado).
- Verificación propia: `pnpm test` **852/852**, 71 archivos; `pnpm exec tsc -b`, `pnpm lint` y `git diff --check`: salida **0**.
- **BLOQUEADA la validación SQL:** `docker ps --format '{{.Names}}'` salió **1**, `permission denied` sobre `/Users/daniel/.colima/default/docker.sock`. No se aplicó la función ni se ejecutaron las tres corridas concurrentes o las suites pgTAP; no se atribuyen resultados heredados a este cambio.
- Desarrollo realizado por el coordinador; revisión estática independiente **aprobada** por `gpt-6.2-astra`, esfuerzo `xhigh`, sobre HEAD `09c4f1f` → blob `3f82373` (4 inserciones, 2 eliminaciones), sin hallazgos en el cambio. QA comprobó también `bash -n qa/r2-concurrencia.sh` y `git diff --check`, ambos aprobados. No se pudo ejecutar la regresión roja en este entorno; reproducción previa descrita en el encargo.
- Limitación del reproductor existente detectada por QA: el criterio automático exige `invalid_input` y `5|false`, pero no `DETAIL: goal`; usa esperas temporizadas sin verificar solapamiento. Confirmar ambos puntos al ejecutar la QA SQL; no se modificó el script recibido.
- Siguiente: Claude, en un entorno con acceso a Docker, debe aplicar únicamente `CREATE OR REPLACE FUNCTION public.org_upsert`, ejecutar `qa/r2-concurrencia.sh` tres veces (salida 0, error `invalid_input`/detalle `goal`, meta 5 conservada) y las suites pgTAP del encargo, comparando cualquier fallo con la función anterior sin stash. Sin reset ni reaplicar la migración completa.
- Sin commit, push ni cambios en producción. La 062 sigue pendiente de los demás puntos del pase; esta corrección no declara lista la spec completa.

**R1 TERMINADO en local.** Usuario autorizó «ok resuelvelo» después de la fase roja. Desarrollo Astra high y QA independiente Astra high.
- `GoalProgress.tsx` y `goals/logic.ts` separan avance computable del total realizado: 2/10 + 8 N/C → 20 %, faltan 8, total 10 visible. Compatible con respuesta antigua; sin cambios SQL.
- Última verificación: **852/852 Vitest**, build con typecheck y lint aprobados; navegador del componente aislado a 360/1280 px aprobado; QA independiente sin bloqueantes R1.
- Cambios sin commit sobre `e0935c4`: dos archivos de producto, prueba de tarjeta ampliada y documentación/evidencia. Prueba SQL R1 heredada intacta.
- [Informe final R1](qa/correccion-r1-2026-12-11.md). No se publicó ni se aplicaron migraciones.
- **Siguiente para el pase de la 062:** reproducir R2 y revisar pendientes de contratos, clientes antiguos y validación comercial. No declarar lista toda la 062 por cerrar R1.

## Paso 2: verificación para commit R1 · 2026-12-11

- Base comprobada: `e0935c42294515802887726d13f5c9673ed1dba7`, rama `feat/062-meta-no-corresponde`.
- Ejecutados de nuevo: `pnpm exec vitest run tests/unit/goalProgress062.test.ts` **7/7** y `pnpm exec tsc -b` **aprobado**, ambos con salida 0.
- `git diff --check` aprobado. Revisión de pendientes sin secretos detectados; capturas del componente con datos ficticios.
- **BLOQUEADO el commit:** `git add` falla con `Operation not permitted` al crear `/Users/daniel/Documents/RB-union/captacionRiberBulma/.git/worktrees/captacion-062/index.lock`. El entorno no permite escritura en ese directorio ni elevación de permisos. No se creó commit.
- Siguiente acción: ejecutar el paso de commit en un entorno con escritura en los metadatos Git del repositorio. Verificaciones aprobadas; sin cambios de código adicionales, push ni migraciones.

## Historial: revisión y fase roja previas

**Revisión terminada; NO LISTA para producción.** [Informe y evidencia](qa/revision-produccion-2026-12-11.md).
- Bloqueante reproducido: compartidas N/C inflan el cumplimiento de Metas › Hoy (2/10 + 8 N/C se presenta como cumplida). Conservar total 10, computar 2 para el porcentaje.
- Revisar concurrencia D7, contrato null, Cobros y comportamiento de clientes antiguos. Ver informe para distinguir hallazgos reproducidos de revisión estática.
- Verificación nueva: 845 Vitest, 127 comprobaciones SQL relacionadas, lint y build aprobados. No se repitió navegador ni suite SQL completa.
- Producción consultada con `--read-only`: seis cuerpos iguales a antecedentes esperados; 062 no aplicada. GitHub main permanece en `eb6497e`; rama 062 sin publicar.
- **Regresión R1 añadida y ejecutada (2026-12-11):** `tests/unit/goalProgress062.test.ts` renderiza la tarjeta real: caso 2/10 + 8 N/C falla por mostrar «cumplida» en lugar de 20 %; dos controles pasan. Suite completa: **847 pasan, 1 falla**, exclusivamente el caso nuevo. `tsc -b` y lint del test pasan.
- `supabase/tests/goal_progress_062_test.sql`: **4/4**, confirma total realizado 10 y avance computable 2 mediante las RPC reales en la base local; transacción revertida. Protege que la futura corrección no borre las compartidas N/C del total.
- El usuario autorizó en esta etapa la prueba de regresión, no la corrección. No se modificó código de producto. [Evidencia](qa/regresion-r1-2026-12-11.md).
- Próximo paso: corregir R1 para llevar la prueba a verde, reproducir R2 y realizar nueva QA. No publicar el HEAD actual.

## Antecedentes del primer relevo

- Spec: `spec.md` de esta carpeta. Encargo: `codex/paso-1.md`.
- Worktree: `RB-union/worktrees/captacion-062`; rama `feat/062-meta-no-corresponde`.
- HEAD revisado: `e0935c4`; commit anterior `713092c`; base local `origin/main` `eb6497e`. Dos commits adelante; árbol limpio antes de añadir este relevo.
- Implementación terminada según spec y commits. Evidencia heredada: pgTAP 062 43/43, Vitest 845/845, tsc, lint, build, navegador 21/21. No se volvieron a ejecutar en esta revisión.
- Pendientes según tablero: validar D6 con ventas; detalle de etiqueta «(opcional)» con N/C; autorización de push y producción; comparar las seis funciones de producción antes de aplicar migración `20261211000100`; nota para Fer en la spec.
- Próximo paso: revalidar Git y consultar los pendientes de la spec. No rehacer la implementación ni tratar aprobación de este protocolo como autorización de producción.
- Consumo histórico completo: no disponible. Este relevo añade un archivo local sin commit.
