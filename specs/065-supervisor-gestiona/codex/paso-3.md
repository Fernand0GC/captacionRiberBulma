# Encargo para Codex · Spec 065 · paso 3 (blindaje de D9)

Mismo lugar, rama y límites que `paso-1.md`. La revalidación independiente (`qa/qa-independiente-2.md`, punto 1)
señala dos casos teóricos de D9 que QA no pudo reproducir con la interfaz (al salir, la vista se desmonta), pero que
conviene cerrar:

1. **Vista montada con datos de otro usuario.** Si `user.id` de la sesión cambia sin desmontar la pantalla,
   `keepPreviousData` conserva el último resultado aunque la caché se haya vaciado. Arreglo pedido: en
   `src/app/guards.tsx`, envolver `children` en un `Fragment` con `key` = `session?.user.id` (y nada más), para que
   todo lo de abajo se vuelva a montar al cambiar de usuario.
2. **Perfil viejo que llega tarde.** En `AuthProvider.tsx`, una carga de perfil iniciada para el usuario anterior no
   debe publicarse si al terminar la sesión ya es de otro usuario (compara el `user.id` con el actual antes de
   `setProfile`).

No toques nada más (en particular `sync/`, `lib/supabase.ts`, `lib/impersonation.ts`). Comprueba con
`npx vitest run`, `npx tsc -b`, `npx eslint .`. Entrega un resumen corto con el diff de los dos archivos.
