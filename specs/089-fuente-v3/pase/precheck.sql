-- 089 · Paso 1 · Solo lectura. Todo «ok» debe ser true antes del pase.
select 'kárdex 088 instalado' as control, to_regprocedure('public.kardex_get(smallint,date)') is not null as ok
union all select 'resumen 5A instalado', to_regprocedure('public.night_summary(date,smallint)') is not null
union all select 'sin night_source', to_regclass('public.night_source') is null
union all select 'historial sin 20270107', count(*) = 0 from supabase_migrations.schema_migrations where version like '20270107%'
union all select 'el corte vigente es 14/01/2027', pg_get_functiondef('public.riber_sync_plan()'::regprocedure) like '%2027-01-14%';
