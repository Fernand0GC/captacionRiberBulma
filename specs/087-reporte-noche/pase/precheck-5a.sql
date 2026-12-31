-- 087 · 5A · Solo lectura. Todo «ok» debe ser true antes del pase.
select 'reporte de la noche instalado' as control, to_regprocedure('public.night_report(date,smallint)') is not null as ok
union all select 'sin night_summary', to_regprocedure('public.night_summary(date,smallint)') is null
union all select 'historial sin 20270106', count(*) = 0 from supabase_migrations.schema_migrations where version like '20270106%'
union all select 'catálogo del conector', to_regclass('public.mcp_catalog') is not null;
