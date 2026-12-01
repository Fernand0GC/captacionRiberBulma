# Correcciones · Spec 041 paso 2

QA: pgTAP 101/101 en los archivos de metas y ventas (la batería completa igual que antes), Vitest 471/471, tsc y
eslint limpios, migración reaplicada dos veces sin error, navegador 23/23.

## C1 · El bloqueo de la sucursal frena otros registros

En `supabase/migrations/20261201000200_daily_sales.sql` (líneas con `perform 1 from public.branches where id =
p_branch for update;`): `for update` choca con el `for key share` que toman las claves foráneas, así que mientras se
guarda una venta, cualquier alta en otra tabla que apunte a esa sucursal (captaciones, asignaciones…) espera.

Cámbialo por `for no key update` en las dos funciones (sigue serializando los guardados de ventas de la misma sucursal
y no choca con las claves foráneas). Agrega un comentario de una línea con el motivo. Nada más.

Mismos límites que `paso-2.md`. Entrega: resumen de una línea.
