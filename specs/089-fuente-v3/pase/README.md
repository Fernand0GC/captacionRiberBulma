# Spec 089 · Paso 1 · Pase a producción

1. `precheck.sql` (solo lectura).
2. `20270107000100_night_cutover.sql` en una transacción.
3. `poscheck.sql` (solo lectura).
4. Registrar la versión con `migration repair --status applied` y subir a `main` → Vercel.

El último día queda igual que hoy (14/01/2027): no cambia ninguna cifra hasta que Gerencia lo mueva en «Reporte de la noche».
No toca la función `riber-sync` ni sus secretos.

## Volver atrás
Primero la app anterior, después `../reversion-089-paso-1.sql`. Se pierde solo la fecha elegida: anotarla antes.
