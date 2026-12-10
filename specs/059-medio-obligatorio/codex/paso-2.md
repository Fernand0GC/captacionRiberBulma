# Encargo para Codex · Spec 059 · paso 2 (corrección de QA)

Misma carpeta y rama que el paso 1. QA pasó todo; falta que el atajo se descubra.

- Lee **H1.4b** en `specs/059-medio-obligatorio/spec.md`.
- En `src/features/goals/ChannelSplitPanel.tsx`:
  1. Mientras falte algo (no completo y no de más), debajo del contador `remainingText`, en texto chico y atenuado
     (como los textos secundarios del panel): «Toca el nombre de un medio para poner ahí todas las que faltan.»
     Sin faltantes no se muestra.
  2. El nombre de cada medio (el botón con `aria-label` «Poner las que faltan en …») con subrayado punteado
     (`underline decoration-dotted underline-offset-4`) cuando está activo; sin subrayado cuando está desactivado.
     No cambies su tamaño, su `aria-label` ni su comportamiento.
- Nada más. Sin tocar pruebas. Corre `pnpm typecheck`, `pnpm lint` y `pnpm test` y dime el resultado.
