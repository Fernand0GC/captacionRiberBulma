-- 088, D21 · Solo lectura. Todo «ok» debe ser true después del pase.
select 'el día nuevo abre con garantía y prestados' as control, prosrc like '%i->''warranty''%' and prosrc like '%i->''loaned''%' and prosrc like '%night_source%' as ok from pg_proc where oid = to_regprocedure('public.kardex_get(smallint,date)')
union all select 'el saldo anterior los separa', prosrc like '%t.warranty%' and prosrc like '%t.loaned%' from pg_proc where oid = to_regprocedure('public._kardex_previous(smallint,date)')
union all select 'la app puede leer y anon no', has_function_privilege('authenticated', 'public.kardex_get(smallint,date)', 'execute') and not has_function_privilege('anon', 'public.kardex_get(smallint,date)', 'execute')
union all select 'la ayudante sigue cerrada', not has_function_privilege('authenticated', 'public._kardex_previous(smallint,date)', 'execute');
