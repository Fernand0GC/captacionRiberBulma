# Correcciones de QA · Spec 065 · paso 2

Mismo lugar, rama y límites que `paso-1.md`. D8 está bien (no lo toques). D9 se pasó del alcance; el error es en
parte del encargo («sin recargar la página»), que aquí se aclara:

1. **D9 reducido a lo mínimo (bloqueante).** Vuelve **exactamente** al estado de HEAD (`git checkout HEAD -- <archivo>`)
   estos archivos: `src/lib/supabase.ts`, `src/lib/impersonation.ts`, `src/features/sync/sender.ts`,
   `src/features/sync/submit.ts`, `src/features/admin/UsersPage.tsx`, `src/app/providers.tsx`, `src/app/guards.tsx`.
   Motivos: «Actuar como» (spec 027) recarga la app a propósito al empezar y al terminar, y esa recarga ya vacía todo
   en memoria; el envío de captaciones sin conexión no es parte de esta spec y no se puede arriesgar.
2. Lo que **sí** queda de D9: al cerrar sesión (`signOut`) y cuando `AuthProvider` detecta que el usuario de la sesión
   cambió (otro `user.id`), se vacía la caché de React Query **antes** de cargar el perfil nuevo. Puedes conservar
   `src/app/sessionQueryClient.ts` y el cambio de `QueryProvider.tsx` si los necesitas para eso; reduce el diff de
   `AuthProvider.tsx` a ese punto.

No cambies nada más. Comprueba con `npx vitest run`, `npx tsc -b`, `npx eslint .`. Entrega un resumen corto con el
diff final de `AuthProvider.tsx`.
