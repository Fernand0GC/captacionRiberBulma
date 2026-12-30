-- 087 paso 1 · Solo lectura. Todo «ok» debe ser true después del pase.
select 'rol Compras' as control, 'purchasing' = any (enum_range(null::public.app_role)::text[]) as ok, null as detalle
union all select 'once sucursales del reporte', count(*) = 11, null from public.riber_branches
union all select 'RLS en las cuatro tablas', bool_and(relrowsecurity) and count(*) = 4, null from pg_class
  where oid in ('public.riber_branches'::regclass, 'public.shipments'::regclass, 'public.shipment_events'::regclass, 'public.shipment_days'::regclass)
union all select 'sin acceso directo', not has_table_privilege('authenticated', 'public.shipments', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.shipment_events', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.shipment_days', 'select,insert,update,delete')
  and not has_table_privilege('anon', 'public.shipments', 'select'), null
union all select 'anon no ejecuta', not has_function_privilege('anon', 'public.shipments_list(date)', 'execute')
  and not has_function_privilege('anon', 'public.shipment_save(jsonb)', 'execute'), null
union all select 'internas cerradas', not has_function_privilege('authenticated', 'public.shipment_record(public.shipments,text)', 'execute')
  and not has_function_privilege('authenticated', 'public.shipment_access(boolean)', 'execute'), null
union all select 'Compras excluida de ' || s, strpos(pg_get_functiondef(s::regprocedure), 'app_role() = ''purchasing''') > 0, null
  from unnest(array['public.phone_available(text)', 'public.my_captures(date,date)', 'public.my_rejections(timestamptz)',
    'public.my_capture_stats()', 'public.agenda_day(smallint,date)']) s
union all select 'referidores cerrados', qual like '%purchasing%', qual from pg_policies where policyname = 'referrers_read'
union all select 'no registra clientes', exists (select 1 from pg_trigger where tgname = 'prospects_block_purchasing' and tgenabled = 'O'), null
union all select 'sin envíos todavía', count(*) = 0, null from public.shipments;
