# Spec 086 · Pase a producción

Orden obligatorio (D18): **primero la base, después la app**. La app nueva sobre la base anterior pierde las indicaciones sin avisar.

1. Respaldo de `org_subchannels`, `org_assignments` y las 4 funciones (`org_upsert`, `org_list`, `org_save_many`, `org_copy_day_v2`).
2. `1-precheck.sql` (solo lectura). Si una función dice «DISTINTA», no seguir: alguien la cambió (por ejemplo, la 077) y hay que volver a probar.
3. `supabase/migrations/20270102000100_strategy_guide.sql`, en una transacción.
4. `supabase/migrations/20270102000200_strategy_guide_seed.sql`, en una transacción. Debe avisar «141 guías cargadas. Sin coincidencia (0)».
5. `2-poscheck.sql` (solo lectura): 141 guías y la misma cantidad de asignaciones que en el paso 2.
6. Publicar la app.
7. Probar con gerencia: abrir «Estrategias» y «Nueva asignación» → Tienda → Llamadas, sin guardar.

## Volver atrás
Primero la app anterior; después `reversion-086.sql`. Borra guías, historial y la marca de campos automáticos, **incluido lo que Ventas haya escrito
después del pase**. Exportar antes `org_subchannels` y `org_subchannel_history`. Las tareas, con sus metas y textos, no se tocan.

## Convivencia con la 077
Probadas juntas en los dos órdenes. La que se publique segunda debe repetir su precheck: las huellas de las funciones habrán cambiado.
