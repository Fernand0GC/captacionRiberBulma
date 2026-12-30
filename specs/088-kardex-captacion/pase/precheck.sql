-- 088 · Solo lectura. Todo «ok» debe ser true antes del pase.
select 'spec 087 aplicada' as control, to_regclass('public.kardex_daily') is not null and to_regprocedure('public.night_kardex(date,smallint)') is not null as ok, null as detalle
union all select 'sin objetos de la 088', to_regclass('public.kardex_entries') is null and to_regprocedure('public.kardex_get(smallint,date)') is null, null
union all select 'historial sin 20270105', count(*) = 0, null from supabase_migrations.schema_migrations where version like '20270105%'
union all select 'permisos de sucursal', to_regprocedure('public._daily_sales_access(smallint)') is not null and to_regprocedure('public.acting_actor()') is not null, null
union all select 'kárdex leídos de Riber Bulma', count(*) > 0, count(*)::text || ' · último ' || max(day)::text from public.kardex_daily where status = 'closed';
