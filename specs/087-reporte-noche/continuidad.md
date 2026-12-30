# Relevo · Spec 087 Reporte de la noche

Actualizado: 2026-12-30. Responsable: Claude.

- Objetivo y criterios: `spec.md`. Estado: PARCIAL. Spec aprobada por el usuario el 2026-12-30 («si»), para el paso 1 en local. Sin commit.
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
- Próximo paso: visto bueno del usuario, commit (lo ejecuta él) y paso 2.
- Límites: no modificar los artefactos; sin push ni producción. No apagar nada en Visión hasta el paso 5.
