-- 087 pasos 2 a 4 · Solo lectura. Todo «ok» debe ser true antes del pase.
select 'paso 1 aplicado' as control, to_regclass('public.shipments') is not null and to_regclass('public.riber_branches') is not null as ok, null as detalle
union all select 'sin objetos del reporte', to_regclass('public.riber_reads') is null and to_regclass('public.held_units') is null
  and to_regclass('public.kardex_daily') is null and to_regprocedure('public.night_report(date,smallint)') is null, null
union all select 'historial sin 20270104', count(*) = 0, null from supabase_migrations.schema_migrations where version like '20270104%'
union all select 'metas de diciembre', true, coalesce(string_agg(distinct b.name, ', '), 'ninguna') from public.monthly_goals g join public.branches b on b.id = g.branch_id
  where g.month = date '2026-12-01'
union all select 'extensiones', true, coalesce(string_agg(extname, ', '), 'pg_cron y pg_net apagadas') from pg_extension where extname in ('pg_cron', 'pg_net');
