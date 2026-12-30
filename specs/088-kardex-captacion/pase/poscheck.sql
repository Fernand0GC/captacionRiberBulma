-- 088 · Solo lectura. Todo «ok» debe ser true después del pase.
with leen(f) as (values ('public.kardex_get(smallint,date)'), ('public.kardex_catalog(smallint)'), ('public.kardex_save(smallint,date,integer,jsonb,text)'),
  ('public.kardex_close(smallint,date,integer,jsonb,text)'), ('public.kardex_reopen(smallint,date,integer,text)'), ('public.night_kardex(date,smallint)'))
select 'RLS en las dos tablas' as control, count(*) = 2 and bool_and(relrowsecurity) as ok, null as detalle from pg_class where oid in (to_regclass('public.kardex_entries'), to_regclass('public.kardex_entry_events'))
union all select 'sin acceso directo', not bool_or(has_table_privilege(r, t, 'select,insert,update,delete')), null from unnest(array['public.kardex_entries', 'public.kardex_entry_events']) t, unnest(array['anon', 'authenticated']) r
union all select 'la app usa las seis funciones', bool_and(has_function_privilege('authenticated', f, 'execute')), null from leen
union all select 'anon no ejecuta', not bool_or(has_function_privilege('anon', f, 'execute')), null from leen
union all select 'ayudantes cerradas', not bool_or(has_function_privilege('authenticated', oid, 'execute')), count(*)::text from pg_proc
  where pronamespace = 'public'::regnamespace and (proname like '\_kardex%' or proname = 'kardex_key')
union all select 'todavía sin kárdex cargados', count(*) = 0, null from public.kardex_entries;
