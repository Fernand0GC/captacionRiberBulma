# Continuidad · Captación / spec 074 strikes justos, un cliente = una persona, traspaso por ausencia

Actualizado: 2026-12-15 (America/La_Paz). Responsable: Claude (PM/QA). Programa: Codex.

- Objetivo y criterios: `spec.md` (**v2**). Etapa: **spec v2 escrita**. Estado: **PARCIAL**.
- Historia: la v1 (commits `9c3742c`, `e65f9e0`, `21936d1`) implementó y probó H1, H2, H5 (strikes, «Esperando
  respuesta», interés alto) y una exclusividad equivocada («cubrir con motivo» y «reasignar con motivo»). El usuario
  aclaró con Ventas el 2026-12-15: un cliente = una persona hasta el final; traspaso por ausencia, en bloque y
  repartido. La v2 reemplaza H3/H4 y agrega H6 (Traspasar clientes).
- Decisiones aprobadas 2026-12-15: D1, D2, D4, D5, D6, D10, D12, D13, D14. Por validar con Ventas: D3, D6 volantero,
  D8, **D11** (reasignar suelto solo lo nunca contactado), ubicación del botón «Traspasar clientes», nombre de la
  subpestaña.
- Worktree `worktrees/captacion-074`, rama `feat/074-seguimiento-strikes-exclusivo` (sin upstream). Base local = copia de
  producción con la migración v1 aplicada: antes de probar la v2, aplicar `reverso.sql` y luego las migraciones v2.
- Siguiente acción: Fase 3 de la v2 (reescribir `strikes_cover_074_test.sql` → `strikes_transfer_074_test.sql`,
  deshacer los `'vacation'`/`cover_reason` de las 7 pruebas adaptadas en la v1 revisando cada llamada, Vitest de
  `transferRules`), luego encargo `codex/paso-2.md`.
- Consumo: `consumo.jsonl` (Codex paso 1: 106.611 tokens; Claude no medido).
