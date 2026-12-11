begin;
select plan(40);

-- Spec 060: ventas oficiales en el Panel (RF-6001 a RF-6004).
-- Usuarios del seed: 2 gerente, 3 enc.verdolago (5), 4 aux.verdolago (5), 5 sup.verdolago (5),
-- 6 vol.verdolago (5), 7 enc.trinidad (7), 9 jefe.ventas (5 y 7), 10 cobros (5).
-- Medios: 3 Negociación, 5 Facebook, 26 Clientes del sistema, 28 Tienda.
create temp table k as
select (now() at time zone 'America/La_Paz')::date as today, date '2026-12-09' as before_since;
grant select on k to authenticated;

delete from public.daily_sales where day between (select before_since from k) and (select today from k);

-- Hoy: Verdolago 10 (todo con medio: Facebook 3, Tienda 5, Negociación 2), Trinidad 4 (1 con medio), Rurre 6 (Clientes del sistema).
insert into public.daily_sales (branch_id, day, shift, line, payment, units, created_by, updated_by)
select b, (select today from k), s, l::public.product_line, p, u, '00000000-0000-4000-8000-000000000003'::uuid, '00000000-0000-4000-8000-000000000003'::uuid
from (values (5, 'morning', 'phones', 'credit', 8), (5, 'afternoon', 'appliances', 'cash', 2),
             (7, 'morning', 'phones', 'cash', 4), (1, 'morning', 'phones', 'credit', 6)) v(b, s, l, p, u);
insert into public.daily_sales_channels (branch_id, day, shift, line, payment, channel_id, units)
select b, (select today from k), s, l::public.product_line, p, c, u
from (values (5, 'morning', 'phones', 'credit', 5, 3), (5, 'morning', 'phones', 'credit', 28, 5),
             (5, 'afternoon', 'appliances', 'cash', 3, 2), (7, 'morning', 'phones', 'cash', 5, 1),
             (1, 'morning', 'phones', 'credit', 26, 6)) v(b, s, l, p, c, u);
-- Antes del 10/12: cuenta como venta cargada, pero no en «Ventas por medio».
insert into public.daily_sales (branch_id, day, shift, line, payment, units, created_by, updated_by)
values (5, (select before_since from k), 'morning', 'phones', 'credit', 100, '00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000003');
insert into public.daily_sales_channels (branch_id, day, shift, line, payment, channel_id, units)
values (5, (select before_since from k), 'morning', 'phones', 'credit', 5, 100);

create function pg_temp.dm(p_branch int, p_from date, p_to date) returns jsonb language sql as $$
  select public.dashboard_metrics(jsonb_build_object('branch_id', p_branch, 'from', p_from, 'to', p_to))
$$;
create function pg_temp.bbs(p_branch int, p_from date, p_to date) returns jsonb language plpgsql as $$
begin
  return public.daily_sales_by_channel(p_from, p_to, p_branch::smallint);
end $$;
create function pg_temp.branch_set(p jsonb) returns int[] language sql as $$
  select coalesce(array_agg(distinct (e ->> 'branch_id')::int order by (e ->> 'branch_id')::int), '{}')
  from jsonb_array_elements(p) e
$$;

create function pg_temp.sb(p smallint) returns smallint[] language plpgsql security definer as $$
begin
  return public.scoped_branches(p);
end $$;
grant execute on function pg_temp.sb(smallint) to authenticated;
grant execute on function pg_temp.dm(int, date, date), pg_temp.bbs(int, date, date), pg_temp.branch_set(jsonb)
  to authenticated;

-- RF-6001: helper interno.
select has_function('public', 'scoped_branches', array['smallint'], 'RF-6001: existe scoped_branches(smallint)');
select ok(to_regprocedure('public.scoped_branches(smallint)') is not null
  and not has_function_privilege('authenticated', 'public.scoped_branches(smallint)', 'execute'),
  'RF-6001: scoped_branches es interna');

select tests.login_as('00000000-0000-4000-8000-000000000009');
select is(pg_temp.sb(null), array[5, 7]::smallint[], 'RF-6001: jefa sin sucursal = todas las suyas');
select is(pg_temp.sb(7::smallint), array[7]::smallint[], 'RF-6001: jefa con una suya');
select throws_ok($$ select pg_temp.sb(1::smallint) $$, 'P0001', 'forbidden', 'RF-6001: jefa con una ajena');
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.sb(null), array[5]::smallint[], 'RF-6001: encargada = la suya');
select throws_ok($$ select pg_temp.sb(7::smallint) $$, 'P0001', 'forbidden', 'RF-6001: encargada con otra');
select tests.login_as('00000000-0000-4000-8000-000000000002');
select is(pg_temp.sb(null), null::smallint[], 'RF-6001: gerencia sin sucursal = todas (null)');
select is(pg_temp.sb(1::smallint), array[1]::smallint[], 'RF-6001: gerencia con una');

-- RF-6003: dashboard_metrics suma ventas cargadas (gerencia).
select is((pg_temp.dm(null, (select today from k), (select today from k)) -> 'kpis' ->> 'sales_loaded')::int, 20,
  'RF-6003: gerencia ve todas las ventas cargadas de hoy');
select is((pg_temp.dm(5, (select before_since from k), (select today from k)) -> 'kpis' ->> 'sales_loaded')::int, 110,
  'RF-6003: sales_loaded suma el período (antes del 10/12 también)');
select ok(pg_temp.dm(null, (select today from k), (select today from k)) -> 'kpis' ? 'sales',
  'RF-6003: kpis.sales (marcadas) sigue');
select is((select (e ->> 'sales_loaded')::int from jsonb_array_elements(
    pg_temp.dm(null, (select today from k), (select today from k)) -> 'by_branch') e where e ->> 'name' = 'VERDOLAGO'),
  10, 'RF-6003: by_branch trae sales_loaded por sucursal');
select is(pg_temp.dm(5, (select today from k), (select today from k)) -> 'by_branch', 'null'::jsonb,
  'RF-6003: con una sucursal elegida no hay by_branch');

-- RF-6002/6003: jefa con «Todas mis sucursales».
select tests.login_as('00000000-0000-4000-8000-000000000009');
select is((pg_temp.dm(null, (select today from k), (select today from k)) -> 'kpis' ->> 'sales_loaded')::int, 14,
  'RF-6003: jefa sin sucursal suma Verdolago + Trinidad, no Rurre');
select is((select array_agg(e ->> 'name' order by e ->> 'name') from jsonb_array_elements(
    pg_temp.dm(null, (select today from k), (select today from k)) -> 'by_branch') e),
  array['TRINIDAD', 'VERDOLAGO'], 'RF-6003: jefa ve by_branch solo con sus sucursales');
select is((pg_temp.dm(7, (select today from k), (select today from k)) -> 'kpis' ->> 'sales_loaded')::int, 4,
  'RF-6002: jefa con Trinidad ve solo Trinidad');
select throws_ok($$ select pg_temp.dm(1, (select today from k), (select today from k)) $$, 'P0001', 'forbidden',
  'RF-6002: jefa con una ajena en el Panel');
select is((pg_temp.dm(null, (select today - 30 from k), (select today from k)) -> 'kpis' ->> 'captures')::int,
  (select (pg_temp.dm(5, today - 30, today) -> 'kpis' ->> 'captures')::int
        + (pg_temp.dm(7, today - 30, today) -> 'kpis' ->> 'captures')::int from k),
  'RF-6002: captaciones de la jefa sin sucursal = Verdolago + Trinidad');

-- RF-6002: las demás funciones del Panel con la jefa sin sucursal.
select is((public.goals_for_day(null, (select today from k)) -> 'actuals' ->> 'sales')::int, 14,
  'RF-6002: goals_for_day suma las ventas de sus sucursales');
select is((public.goals_for_day(null, (select today from k)) -> 'actuals' ->> 'contacts')::int,
  (select (public.goals_for_day(5::smallint, today) -> 'actuals' ->> 'contacts')::int
        + (public.goals_for_day(7::smallint, today) -> 'actuals' ->> 'contacts')::int from k),
  'RF-6002: goals_for_day contactos = Verdolago + Trinidad (no todas)');
select is(pg_temp.branch_set(public.data_quality_alerts((select today - 7 from k), (select today from k), null)),
  array[5, 7], 'RF-6002: data_quality_alerts trae sus dos sucursales');
select is(pg_temp.branch_set(public.monthly_goals_progress(date_trunc('month', (select today from k))::date, null)),
  array[5, 7], 'RF-6002: monthly_goals_progress trae sus dos sucursales');
select ok(pg_temp.branch_set(public.channel_performance((select today - 30 from k), (select today from k), null) -> 'rows')
  <@ array[5, 7], 'RF-6002: channel_performance no trae sucursales ajenas');
select lives_ok($$ select public.daily_report('{}'::jsonb) $$, 'RF-6002: daily_report sin sucursal funciona para la jefa');
select throws_ok($$ select public.daily_report('{"branch_id":"1"}'::jsonb) $$, 'P0001', 'forbidden',
  'RF-6002: daily_report con una ajena');

-- Encargada: sin cambios.
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is((pg_temp.dm(null, (select today from k), (select today from k)) -> 'kpis' ->> 'sales_loaded')::int, 10,
  'RF-6002: encargada ve solo su sucursal');
select is(pg_temp.dm(null, (select today from k), (select today from k)) -> 'by_branch', 'null'::jsonb,
  'RF-6003: encargada no recibe by_branch');

-- RF-6004: ventas por medio.
select tests.login_as('00000000-0000-4000-8000-000000000002');
select is(pg_temp.bbs(null, (select before_since from k), (select today from k)) - 'rows',
  jsonb_build_object('since', '2026-12-10', 'from', (select today from k), 'to', (select today from k),
    'total', 20, 'with_channel', 17, 'unknown', 3),
  'RF-6004: gerencia, ventana desde el 10/12 (lo del 09/12 no cuenta)');
select is(pg_temp.bbs(null, (select today from k), (select today from k)) -> 'rows',
  '[{"id":26,"name":"Clientes del sistema","units":6},{"id":28,"name":"Tienda","units":5},
    {"id":5,"name":"Facebook","units":4},{"id":3,"name":"Negociación","units":2}]'::jsonb,
  'RF-6004: filas por medio, mayor primero');
select is(pg_temp.bbs(null, (select before_since from k), (select before_since from k)) - 'from' - 'to' - 'since',
  '{"total":0,"with_channel":0,"unknown":0,"rows":[]}'::jsonb, 'RF-6004: antes del 10/12 todo en cero');
select throws_ok($$ select pg_temp.bbs(null, (select today from k), (select today - 1 from k)) $$, 'P0001',
  'invalid_input', 'RF-6004: rango al revés');
select throws_ok($$ select public.daily_sales_by_channel(null, (select today from k)) $$, 'P0001',
  'invalid_input', 'RF-6004: desde nulo');

select tests.login_as('00000000-0000-4000-8000-000000000009');
select is((pg_temp.bbs(null, (select today from k), (select today from k)) ->> 'total')::int, 14,
  'RF-6004: jefa sin sucursal = sus sucursales');
select is((pg_temp.bbs(null, (select today from k), (select today from k)) ->> 'unknown')::int, 3,
  'RF-6004: jefa ve las sin medio de Trinidad');
select throws_ok($$ select pg_temp.bbs(1, (select today from k), (select today from k)) $$, 'P0001', 'forbidden',
  'RF-6004: jefa con una ajena');

select tests.login_as('00000000-0000-4000-8000-000000000003');
select is((pg_temp.bbs(null, (select today from k), (select today from k)) ->> 'with_channel')::int, 10,
  'RF-6004: encargada, su sucursal');

select tests.login_as('00000000-0000-4000-8000-000000000004');
select throws_ok($$ select pg_temp.bbs(null, (select today from k), (select today from k)) $$, 'P0001', 'forbidden',
  'RF-6004: auxiliar no');
select tests.login_as('00000000-0000-4000-8000-000000000005');
select throws_ok($$ select pg_temp.bbs(null, (select today from k), (select today from k)) $$, 'P0001', 'forbidden',
  'RF-6004: supervisor no');
select tests.login_as('00000000-0000-4000-8000-000000000006');
select throws_ok($$ select pg_temp.bbs(null, (select today from k), (select today from k)) $$, 'P0001', 'forbidden',
  'RF-6004: volantera no');

select * from finish();
rollback;
