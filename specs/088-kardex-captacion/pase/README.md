# Pase a producción · Spec 088

Solo con el sí del usuario. Orden:

1. `precheck.sql` (solo lectura): todo `true`.
2. Migración `20270105000100_kardex_entry.sql` en una transacción. No cambia datos: crea dos tablas y seis funciones, y reemplaza `night_kardex`. La app vieja sigue funcionando.
3. `poscheck.sql` (solo lectura): todo `true`.
4. `git push origin HEAD:main`: Vercel publica la app. Después, registrar la migración como aplicada.
5. Mirar: Reporte de la noche › Kárdex sigue mostrando lo de Riber Bulma, con «Llenado en».

Volver atrás: primero la app y después `reversion-088.sql`. **Borra los kárdex llenados en Captación**: respaldar antes las dos tablas.
