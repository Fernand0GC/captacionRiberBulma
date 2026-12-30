# Spec 087 · Paso 1 · Pase a producción

1. `precheck.sql` (solo lectura).
2. `20270103000100_purchasing_role.sql` y, aparte, `20270103000200_shipments.sql` en una transacción.
3. `poscheck.sql` (solo lectura).
4. `supabase functions deploy admin-users`.
5. `main` → Vercel. Después, registrar las dos versiones con `migration repair --status applied`.

## Volver atrás
Primero la app y la función anteriores; exportar `shipments` y `shipment_events`; después `reversion-087-paso-1.sql` (falla si quedan cuentas de Compras).
