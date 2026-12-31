# Pase a producción · Spec 088

Solo con el sí del usuario. Orden:

1. `precheck.sql` (solo lectura): todo `true`.
2. Migración `20270105000100_kardex_entry.sql` en una transacción. No cambia datos: crea dos tablas y seis funciones, y reemplaza `night_kardex`. La app vieja sigue funcionando.
3. `poscheck.sql` (solo lectura): todo `true`.
4. `git push origin HEAD:main`: Vercel publica la app. Después, registrar la migración como aplicada.
5. Mirar: Reporte de la noche › Kárdex sigue mostrando lo de Riber Bulma, con «Llenado en».

Volver atrás: primero la app y después `reversion-088.sql`. **Borra los kárdex llenados en Captación**: respaldar antes las dos tablas.

## D21 · Garantía y prestados (2026-12-31)

Solo con el sí del usuario. **Primero la base, después la app**: la app anterior funciona con la base nueva.

1. `garantia-precheck.sql` (solo lectura): todo `true`.
2. `garantia-migracion.sql`: la migración `20270108000100_kardex_held.sql` en una transacción. Reemplaza dos funciones; no cambia tablas ni datos.
3. `garantia-poscheck.sql` (solo lectura): todo `true`. `garantia-datos.sql` muestra la garantía y los prestados que arrastra cada sucursal. Registrar la migración como aplicada.
4. Publicar la app.
5. Mirar una sucursal que cerró con garantía: el día siguiente sin empezar abre con ella.

Volver atrás: primero la app y después `reversion-088-garantia.sql`. No se pierde nada guardado.
