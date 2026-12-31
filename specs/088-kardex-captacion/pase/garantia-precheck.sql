-- 088, D21 · Solo lectura. Todo «ok» debe ser true antes del pase.
select 'la 089 está aplicada (night_source)' as control, to_regclass('public.night_source') is not null as ok
union all select 'kardex_get es la versión esperada', prosrc like '%night_source%' and prosrc like '%''warranty'',0,''loaned'',0%' from pg_proc where oid = to_regprocedure('public.kardex_get(smallint,date)')
union all select '_kardex_previous es la versión esperada', prosrc like '%_kardex_totals%' from pg_proc where oid = to_regprocedure('public._kardex_previous(smallint,date)')
union all select 'historial sin 20270108', count(*) = 0 from supabase_migrations.schema_migrations where version like '20270108%';
