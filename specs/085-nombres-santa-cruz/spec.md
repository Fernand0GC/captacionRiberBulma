# Spec 085 · Nombres de las sucursales de Santa Cruz

Pedido del usuario el 2026-12-26. Solo cambia `public.branches.name`; id y code quedan igual (el code forma los usuarios de volanteras).

| id | code | antes | ahora |
|---|---|---|---|
| 10 | SANTACRUZ | SANTA CRUZ | SANTA CRUZ ROCA Y CORONADO |
| 12 | SANTACRUZCONTADO | SANTA CRUZ CONTADO | SANTA CRUZ MUTUALISTA |

## Criterios
1. Las dos muestran el nombre nuevo; id, code, activa, personal y clientes no cambian; las otras sucursales tampoco.
2. Ejecutarla otra vez no cambia nada.
3. Si una fila falta, o tiene un code o nombre inesperado, falla con error y no cambia ninguna.
4. Un encargado no puede cambiar nombres de sucursal.

Deshacer: volver a poner los nombres de la columna «antes».
