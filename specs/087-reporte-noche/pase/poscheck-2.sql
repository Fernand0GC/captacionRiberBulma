-- 087 pasos 2 a 4 · Solo lectura. Todo «ok» debe ser true después del pase.
with t(n) as (values ('riber_sales_daily'), ('riber_stock_daily'), ('riber_warranty_daily'), ('riber_top_monthly'), ('riber_reads'), ('riber_months'), ('held_units'), ('kardex_daily')),
 leen(f) as (values ('public.night_report(date,smallint)'), ('public.night_comparison(date,smallint)'), ('public.night_kardex(date,smallint)'),
   ('public.held_units_get(smallint,date)'), ('public.held_units_save(smallint,date,integer,integer)')),
 internas(f) as (values ('public.riber_sync_plan()'), ('public.riber_sync_save(jsonb)'), ('public.kardex_sync_save(jsonb)'))
select 'RLS en las ocho tablas' as control, count(*) = 8 and bool_and(c.relrowsecurity) as ok, null as detalle from t join pg_class c on c.oid = to_regclass('public.' || t.n)
union all select 'sin acceso directo', not bool_or(has_table_privilege(r, 'public.' || n, 'select,insert,update,delete')), null from t, unnest(array['anon', 'authenticated']) r
union all select 'la app lee y carga', bool_and(has_function_privilege('authenticated', f, 'execute')), null from leen
union all select 'anon no ejecuta', not bool_or(has_function_privilege('anon', f, 'execute')), null from (select f from leen union all select f from internas) x
union all select 'solo el servicio guarda lecturas', bool_and(has_function_privilege('service_role', f, 'execute') and not has_function_privilege('authenticated', f, 'execute')), null from internas
union all select 'sin lecturas todavía', count(*) = 0, null from public.riber_reads;
