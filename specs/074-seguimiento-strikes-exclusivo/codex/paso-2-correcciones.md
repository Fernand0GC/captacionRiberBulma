# Correcciones · Spec 074 v2, paso 2

Carpeta `/Users/daniel/Documents/RB-union/worktrees/captacion-074`. Todo lo demás pasó la QA (pgTAP 122/122 y suite
sin cambios frente a la línea base, Vitest 989, tipos, lint, build, navegador 27/28). Solo esto:

## 1. La marca «Sin contactar · N días» no se ve en la tabla de Seguimientos (H7.2, RF-7413)

- **Dónde**: `src/features/monitoring/FollowupStatusView.tsx`, componente `NextContact` (línea ~314).
- **Qué pasa**: la marca está dentro de `NextContact`, que devuelve `—` cuando el cliente no tiene próximo contacto.
  Los clientes nunca contactados (justo los de esta lista) casi nunca tienen próximo contacto, así que la marca no
  aparece. Además esa columna queda cortada a la derecha en 1280 px.
- **Esperado**: en la **tabla**, la marca va en la celda **Cliente**, debajo del nombre y el celular, siempre que
  `uncontactedLabel(r.uncontacted_days)` no sea nulo, con el estilo de aviso de «Vencido» (`text-xs font-bold
  text-gold-dark`). Quítala de `NextContact`. En las **tarjetas** (vista de celular, `Badge tone="warning"`, línea ~510)
  ya está bien: no la cambies.
- **Cómo lo prueba QA**: con el interruptor encendido, la fila «QA074 Nueve Dias Sin Contacto» muestra
  «Sin contactar · 9 días» visible a 1280 px.

## Límites

Los del paso 2: no toques pruebas, migraciones ni otros archivos. Sin commit. Al terminar corre
`corepack pnpm typecheck` y `corepack pnpm lint`.
