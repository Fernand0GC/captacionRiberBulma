-- 089 · Paso 1 · Solo lectura. Todo «ok» debe ser true después del pase.
select 'corte igual que antes: 14/01/2027' as control, count(*) = 1 and min(cutover_day) = date '2027-01-14' as ok from public.night_source
union all select 'cambiar el día: con sesión sí, anon no', has_function_privilege('authenticated','public.night_cutover_set(date)','execute') and not has_function_privilege('anon','public.night_cutover_set(date)','execute')
union all select 'tabla cerrada a la app', not has_table_privilege('authenticated','public.night_source','select') and not has_table_privilege('anon','public.night_source','select')
union all select 'la lectura toma el día de la tabla', pg_get_functiondef('public.riber_sync_plan()'::regprocedure) like '%night_source%'
union all select 'la lectura automática conserva su permiso', has_function_privilege('service_role','public.riber_sync_plan()','execute') and has_function_privilege('service_role','public.riber_sync_save(jsonb)','execute') and has_function_privilege('service_role','public.kardex_sync_save(jsonb)','execute');
