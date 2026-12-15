# Continuidad · Captación / spec 074 strikes justos, un cliente = una persona, traspaso por ausencia

Actualizado: 2026-12-15 (America/La_Paz). Responsable: Claude (PM/QA). Programa: Codex.

- Objetivo y criterios: `spec.md` (**v2** + ajuste de Jessica Cortez: «Sin contactar +5 días», H7, D11, D15, D16).
  Etapa: **encargo v2 a Codex en curso** (`codex/paso-2.md`, lanzado 2026-12-15). Estado: **PARCIAL**.
- Historia: la v1 (commits `9c3742c`, `e65f9e0`, `21936d1`) implementó H1, H2, H5 y una exclusividad equivocada. La v2
  (`bcf6a3b` spec, `1935a46` +5 días, `0a145c0` pruebas, `d998887` encargo) la reemplaza.
- Base local: la v1 se **quitó** con `reverso.sql` (6 funciones con md5 de producción). Para probar la v2: aplicar las
  migraciones `20261223000100` (ya aplicada, el enum queda) y la nueva `20261223000200_followup_strikes_transfer.sql`
  con `supabase migration up` o psql.
- Pruebas en rojo (antes de Codex): `strikes_transfer_074_test.sql` 122 casos / 88 rojos; `followup`, `rejected_063`,
  `take_on_followup` 1 rojo cada una; `capture_high_interest` 4; Vitest `strikesTransfer074` no compila (falta
  `transferRules.ts`). `supervisor_branch_lead` caso 183 falla también sin la 074 (dato del día).
- Por validar con Ventas: D3, D6 volantero, D8, D11/H7 (efecto en Agenda 025 / Clientes asignados 020; contador
  respeta el período), botón «Traspasar clientes», nombre de subpestaña.
- Siguiente acción: al terminar Codex → QA (fase 5 del skill): migración local, pgTAP completo vs línea base, Vitest,
  tsc, lint, build, QA navegador y nuevo recorrido guiado; correcciones en `codex/paso-2-correcciones.md` si hace falta.
- Consumo: `consumo.jsonl` (Codex paso 1: 106.611 tokens; paso 2 pendiente; Claude no medido).
