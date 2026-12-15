# Continuidad · Captación / spec 074 strikes justos, un cliente = una persona, traspaso por ausencia

Actualizado: 2026-12-15 (America/La_Paz). Responsable: Claude (PM/QA). Programa: Codex.

- Objetivo y criterios: `spec.md` (**v2** + «Sin contactar +5 días»). Etapa: **en producción 2026-12-15** (`main`
  `a573225`; scripts `RB-union/{precheck,migraciones-074-1-enum,migraciones-074-2,poscheck}-074-produccion.sql`). Estado: **TERMINADO**; falta validar con Ventas.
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
- QA v2 (2026-12-15): pgTAP 122/122, suite = línea base, Vitest 989, tipos/lint/build OK, navegador 28/28
  (`qa/qa-navegador-v2.mjs`, datos `qa/datos-qa-v2.sql`, borrar con `qa/datos-qa-v2-borrar.sql`). Una corrección a
  Codex (`codex/paso-2-correcciones.md`, marca de días en la tabla). Reverso probado.
- Siguiente acción: validar con Ventas (D3, D6, D8, D11/H7, botón Traspasar). En local, los 115 clientes de Luis Manuel
  Ortiz Bravo quedaron traspasados durante un recorrido (solo local; recopiar producción si hace falta). Datos QA locales (`…8074-0000000001NN`, persona `aux.vacaciones074`) siguen en la base.
- Consumo: `consumo.jsonl` (Codex paso 1: 106.611 tokens; paso 2 pendiente; Claude no medido).
