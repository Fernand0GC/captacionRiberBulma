# Spec 084 · Sucursales CABAÑA RB y RIBER CINEMA

Pedido y aprobado por el usuario el 2026-12-26 (alta y subida a producción).

| id | code | name |
|---|---|---|
| 13 | CABANARB | CABAÑA RB |
| 14 | RIBERCINEMA | RIBER CINEMA |

Una sola migración de datos en `public.branches`. Sin cambios en la app: las listas leen esa tabla.

## Criterios
1. Dado el alta, cuando se listan las sucursales, entonces están las dos activas y las 12 anteriores quedan igual.
2. Dada la migración ya aplicada, cuando se ejecuta otra vez, entonces no duplica ni falla.
3. Dado un id 13 o 14 (o un code nuevo) ocupado por otra sucursal, entonces falla con error y no crea ninguna.
4. Dado un usuario de la app que no es Sistemas, cuando intenta crear una sucursal, entonces la base lo rechaza.

Deshacer (solo si nadie las usó): `delete from public.branches where (id, code) in ((13,'CABANARB'),(14,'RIBERCINEMA'));`
Si ya tienen registros: `active = false`.
