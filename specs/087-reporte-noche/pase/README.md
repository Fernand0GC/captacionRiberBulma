# Spec 087 · Paso 1 · Pase a producción

1. `precheck.sql` (solo lectura).
2. `20270103000100_purchasing_role.sql` y, aparte, `20270103000200_shipments.sql` en una transacción.
3. `poscheck.sql` (solo lectura).
4. `supabase functions deploy admin-users`.
5. `main` → Vercel. Después, registrar las dos versiones con `migration repair --status applied`.

## Volver atrás
Primero la app y la función anteriores; exportar `shipments` y `shipment_events`; después `reversion-087-paso-1.sql` (falla si quedan cuentas de Compras).

# Pasos 2 a 4 · Reporte de la noche, comparativas y kárdex

1. `precheck-2.sql` (solo lectura).
2. `20270104000100_night_report.sql` y `20270104000200_night_mcp.sql`, cada una en una transacción.
3. `poscheck-2.sql` (solo lectura).
4. `main` → Vercel. La pantalla ya abre y dice «Todavía no hay lectura de hoy.». Registrar las dos versiones con `migration repair --status applied`.
5. Secretos de la función: `RIBER_SYNC_SECRET` (propio; `CRON_SECRET` es de `daily-alerts`, no tocarlo), `RIBER_GATE_URL`, `RIBER_GATE_KEY` (llave propia, solo lectura de Riber Bulma), `KARDEX_URL`, `KARDEX_KEY`. Nunca en git.
6. `supabase functions deploy riber-sync`.
7. Una lectura a mano. Comparar con el reporte de Visión de ese día. Si una sucursal falla siempre, revisar que no pase de 200 modelos con existencia (tope de la Puerta).
8. `programar-lectura.sql`.

## Volver atrás
Apagar las dos tareas programadas, volver la app anterior, exportar `held_units` y las lecturas, y después `../reversion-087-paso-2.sql`.

# Paso 5A · Resumen compacto

1. `precheck-5a.sql`. 2. `20270106000100_night_summary.sql` en una transacción. 3. `poscheck-5a.sql`. 4. Registrar la versión y subir a `main`.
No cambia datos ni pantallas. Volver atrás: `../reversion-087-paso-5a.sql`.
