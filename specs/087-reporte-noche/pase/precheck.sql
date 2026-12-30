-- 087 paso 1 · Solo lectura. Todo «ok» debe ser true antes del pase.
with f(sig, guard) as (values
  ('public.phone_available(text)', 'if not public.app_is_active() then'),
  ('public.my_captures(date,date)', 'if auth.uid() is null or not public.app_is_active() then'),
  ('public.my_rejections(timestamptz)', 'if auth.uid() is null then'),
  ('public.my_capture_stats()', 'if not public.app_is_active() then'),
  ('public.agenda_day(smallint,date)', 'if not (public.manages_branch(p_branch)'))
select 'guarda ' || sig as control, strpos(pg_get_functiondef(sig::regprocedure), guard) > 0 as ok, md5(pg_get_functiondef(sig::regprocedure)) as detalle from f
union all select 'sin objetos 087', to_regclass('public.shipments') is null and to_regclass('public.riber_branches') is null, null
union all select 'once sucursales', count(*) = 11, string_agg(id || ' ' || name, ', ' order by id) from public.branches where id in (2,7,1,4,5,6,9,3,8,10,12)
union all select 'restricción de sucursal', true, pg_get_constraintdef(oid) from pg_constraint where conname = 'profiles_branch_required'
union all select 'política referrers_read', true, qual from pg_policies where policyname = 'referrers_read'
union all select 'roles', true, enum_range(null::public.app_role)::text
union all select 'historial sin 20270103', count(*) = 0, null from supabase_migrations.schema_migrations where version like '20270103%'
union all select 'funciones para authenticated', true, md5(string_agg(p.oid::regprocedure::text, ',' order by p.oid::regprocedure::text)) || ' ' || count(*)
  from pg_proc p where pronamespace = 'public'::regnamespace and has_function_privilege('authenticated', p.oid, 'execute');
