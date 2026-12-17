# Relevo · 080 Traspaso parcial de clientes

- Worktree `worktrees/captacion-080`, rama `fix/080-traspaso-parcial` desde `origin/main` `8019650` (2026-12-17).
- Decisiones y criterios aprobados por el usuario 2026-12-17 (incluye Vacaciones): ver `spec.md`.

## Hecho (2026-12-17)
- Claude: línea base pgTAP 074 122/122 y Vitest 074 18/18. Pruebas en rojo: `tests/unit/transferPartial080.test.ts`
  (7) y casos «080» de `supabase/tests/strikes_transfer_074_test.sql` (6); 074 H6.2/H6.9 ajustadas a «Retirado».
- pgTAP en la base local 56322: la copia tiene usuarios QA `aux.vacaciones074`/`aux.retirada074` que chocan con la
  prueba; se renombran dentro de la misma transacción (rollback). Runner usado: `psql -At` vía `docker exec`.
- Codex (`codex/paso-1.md`): migración `20261228000100_transfer_partial.sql` (solo cambia la validación de cupos y
  corta el reparto en `v_total`; diff contra la 074 revisado), `transferRules.ts` y `TransferDialog.tsx`.
- Evidencia: pgTAP 131/131 (migración aplicada en local), Vitest 88 archivos / 1043, typecheck, lint y build código 0.
  Navegador `qa/qa-navegador.mjs` 14/14 (Dennys Cambero 168 → Yulisa 57; luego `qa/deshacer-qa.sql`, los
  `assignment_events` quedan porque la tabla es inmutable). Botón apagado con Retirado: opacidad 0.5 medida.
  Recorrido `qa/tour080.cjs` corrido a la vista.

## Siguiente
- Usuario: QA de aceptación y confirmar commit. Push y migración a producción (`db query --linked`) solo con confirmación.
