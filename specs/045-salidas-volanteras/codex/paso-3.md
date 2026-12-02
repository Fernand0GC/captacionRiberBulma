# Encargo para Codex · Spec 045 paso 3: minutos exactos

Misma carpeta y rama. El usuario descartó los minutos de 15 en 15: el campo de hora permite cualquier minuto (00–59).

- `tests/unit/time12.test.ts` cambió `minuteOptions` (NO la modifiques): ahora devuelve `[0, 1, …, 59]`.
- Ajusta `src/lib/time12.ts` (`minuteOptions` sin parámetro obligatorio; si conservas el parámetro, que no cambie el
  resultado) y `src/ui/TimeField.tsx` si hace falta. Los minutos se siguen mostrando con dos dígitos («07»).
- Nada más cambia. Mismos límites que `paso-1.md` (sin tocar pruebas ni migraciones, sin commit).

Comprobar: `npx vitest run`, `pnpm typecheck`, `pnpm lint`. Entrega: archivos cambiados y salida de los comandos.
