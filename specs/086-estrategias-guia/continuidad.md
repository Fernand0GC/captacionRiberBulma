# Relevo · Spec 086 Estrategias con guía

Actualizado: 2026-12-30. Responsable: Claude (PM y QA); código de Codex (perfil mauricio).

- Estado: **TERMINADO en local**. Sin commit, push ni producción.
- Worktree `RB-union/worktrees/captacion-086`, rama `feat/086-estrategias-guia`, base `0bd3a07`. `node_modules` y `.env.local` son enlaces: no van al commit.
- Decisiones del usuario: D1 a D5 y D13 a D16. Precisiones de Claude tras la revisión: D17 y D18.
- Evidencia (2026-12-30): Vitest 1104/1104, tsc, eslint y build en 0; pgTAP 086 84/84 y el resto igual a la línea base (`qa/linea-base-pgtap.txt`);
  navegador 48/48 (`qa/qa-navegador.cjs`); con la 077 en ambos órdenes, permisos sin cambios y reversión exacta (`qa/convivencia-077.sh`).
- Revisión independiente: 6 hallazgos. 5 corregidos con prueba en rojo antes (`codex/paso-2-correcciones.md`); el sexto es el orden del pase (D18).
  Las correcciones las verificó Claude con pruebas; el revisor no volvió a pasar.
- Base local: 086 aplicada (120 guías; faltan 21 nombres en el catálogo local). Respaldo previo en el contenedor: `/tmp/local-antes-086.dump`.
- `qa/pgtap.sh` necesita la copia `t086_tpl`; se recrea restaurando `/tmp/d086.dump` del contenedor.
- App para verla: `npx vite --config specs/086-estrategias-guia/qa/vite.qa.config.ts` (5186). Recorrido: `node specs/086-estrategias-guia/qa/tour086.cjs`.
- Pendiente: recorrido con el usuario, commit (lo hace el usuario), validar con Ventas (`spec.md`, «Por validar») y pase (`pase/README.md`).
