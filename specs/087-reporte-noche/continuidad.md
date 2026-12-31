# Relevo · Spec 087 Reporte de la noche

Actualizado: 2026-12-30. Responsable: Claude.

- Objetivo y criterios: `spec.md`. Estado: PARCIAL (paso 1 de 5 en producción). Spec aprobada por el usuario el 2026-12-30 («si»), para el paso 1.
- Worktree `RB-union/worktrees/captacion-087`, rama `feat/087-reporte-noche`, base `ac127fe` (`origin/main`, que ya trae la 086).
- Decisiones del usuario (2026-12-30): Captación guarda y muestra, Visión solo pregunta; D1 a D4. El resto son propuestas de Claude.
- Evidencia: producción de Captación en solo lectura (`qa/diagnostico-ventas-metas.sql`), specs 148–150 de Visión y los dos artefactos.
- Paso 1 (2026-12-30): pruebas en rojo por la razón correcta (`shipments_087_test.sql`, `transit087.test.ts`). Codex entregó (`codex/paso-1.md`, 105.017 tokens).
- QA (2026-12-30): pgTAP 92/92 y 101 archivos anteriores iguales a la línea base; Vitest 1117/1117; tsc y lint 0; navegador 43/43
  (`qa/qa-navegador.cjs`, app en 5187 con `qa/vite.qa.config.ts`); la reversión deja el esquema igual salvo el valor del enum.
  Correcciones de pantalla en `codex/paso-1-correcciones.md`. En curso: revisión independiente.
- Base local compartida: aplicadas las dos migraciones y la cuenta `compras` (`qa/cuenta-compras-local.sql`).
- Sin probar: crear una cuenta de Compras desde Usuarios (la Edge Function no corre en local).
- pgTAP: `qa/pgtap.sh` en copias desechables de `t087_tpl` (copia de la base local del 2026-12-30, que ya trae la 086). No usa `postgres`.
- Correcciones (2026-12-30, Codex 58.720 tokens): 3 defectos de la revisión independiente y detalles de pantalla. QA repetida: pgTAP 110/110,
  101 archivos anteriores iguales, Vitest 1122/1122, tsc y lint 0, navegador 44/44, reversión comprobada. La corrección la verificó Claude con pruebas; el revisor independiente no la volvió a leer.
- Demostración local: `qa/datos-demo.sql`, `qa/tour087.cjs`; se borra con `qa/borrar-demo.sql`.
- Al convertir en Compras una cuenta con clientes asignados, estos quedan a su nombre: repartirlos antes o crear una cuenta nueva.
- Pase (2026-12-30, «ok súbelo» del usuario): precheck y poscheck correctos, base con las dos migraciones registradas, `main` `d815b7f`.
  `admin-users` v6 publicada con confirmación del usuario; trae también el bloqueo de «Actuar como» de la 027, que faltaba en producción.
  Sin probar en producción: crear una cuenta de Compras.
- Pasos 2 a 5 (2026-12-30): el usuario pidió hacerlos seguidos, en local. Pruebas en rojo: `night_087_test.sql`, `riber087.test.ts`, `night087.test.ts`.
  Parte A lista (`codex/paso-2.md`, 111.140 tokens): pgTAP 104/104, Vitest 1158, tsc y lint 0, anteriores iguales. Parte B entregada (`codex/paso-3.md`, pantallas).
  QA: pgTAP 104/104 y 110/110, anteriores iguales, Vitest 1159, tsc y lint 0, navegador 51/51 (`qa/qa-noche.cjs`), reversión con esquema idéntico,
  `riber-sync` ejecutada con Deno contra una Puerta falsa: primera carga 10,5 s, siguientes 6 s, sucursal caída conserva lo anterior, sin clave 401.
  Correcciones de presentación (`codex/paso-3-correcciones.md`) y de la revisión independiente, 8 defectos (`codex/paso-3-correcciones-2.md`), hechas por Codex.
  QA final: pgTAP 115/115 y 110/110, anteriores iguales, Vitest 1163, tsc y lint 0, navegador 51/51, Puerta colgada: corta a los 100 s, anota la falla y conserva lo leído.
  El revisor no volvió a leer las correcciones: las verificó Claude con pruebas en rojo antes. `riber-sync` nunca se ejecutó contra Riber Bulma ni el kárdex reales.
  Demo local: `qa/datos-demo-noche.sql`, `qa/tour-noche.cjs`; se borra con `qa/borrar-demo-noche.sql`. Pase preparado en `pase/README.md`, sin ejecutar.
- Pase (2026-12-30, «si» del usuario): precheck y poscheck-2 correctos, migraciones registradas, `main` `59e78f5`, Vercel correcto.
- Lectura (2026-12-30, segundo «si»): llave propia en la Puerta (`rb-mcp-six.vercel.app`, entrada «Captación · reporte de la noche», solo base `riber`), Puerta republicada con el mismo código;
  las otras llaves conservan sus herramientas. `riber-sync` publicada con cinco secretos propios. Copias privadas en `~/rb-llaves`, fuera de git.
  Primera lectura real: 11 de 11 en 13 s. Ventas del 29/12 iguales a las de control (66, 41, 3, 4); del 1 al 29 de diciembre y julio, iguales a Visión (1.487, 997, 64; 1.427, 885, 61);
  noviembre, 1.426 celulares contra 1.428 (probables devoluciones posteriores, sin comprobar). Las existencias del 29 no se pueden reconstruir.
- Volver atrás la llave: `~/rb-llaves/RB_MCP_PERSONAS.antes-captacion-reporte.json` y republicar la Puerta.
- Incidente: al probar, dos llaves personales de la Puerta se enviaron a `rb-mcp.vercel.app`, dominio ajeno que Vercel tiene desactivado. Rotarlas queda a decisión del usuario.
- Horario encendido (2026-12-30, 16:52, «hazlo todo» del usuario): `pg_cron`, `pg_net`, dos secretos en Vault y tareas `riber-sync` y `riber-sync-cierre`. Disparo desde la base: 200, 11 de 11.
- Pendiente del usuario: cuenta de Compras, cinco metas de diciembre (los valores están en «Configurar metas» de Riber Bulma; las otras seis coinciden), «En cobros» y rotación de llaves.
- Siguiente: comparar tres noches con Visión (primera, 30/12).
- Paso 5: bloqueado hasta el aviso de Fernando y tres noches iguales.
- Pendiente del usuario: crear la primera cuenta de Compras en producción.
- Límites: no modificar los artefactos; sin push ni producción. No apagar nada en Visión hasta el paso 5.
- Paso 5A (2026-12-31): PARCIAL, terminado en local y sin push. Rama `feat/087-paso-5`, worktree `worktrees/captacion-union-mcp`. `night_summary` porque el conector
  corta en 50.000 caracteres y `night_report` pesa 73.724; el resumen, 10.993. Codex 47.538 tokens. QA: pgTAP 40/40, los otros archivos iguales; 3.344 cifras
  comparadas en ocho fechas contra suma directa, 0 distintas; reversión comprobada. Sin refactor. Falta el sí para producción (`pase/README.md`).
- 082 y 083 unidas a `main` el 2026-12-31 (`c1542e1`, «si hazlo» del usuario): lógica 1.244, base sin fallas nuevas, Vercel correcto.
- Siguiente: 5B en Visión. Reservar antes el número en `specs/LETRAS.md` de `visionRB` (pide un pull request).
