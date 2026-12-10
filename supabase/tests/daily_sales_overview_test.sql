begin;
select plan(25);

-- Spec 059: guardar exige el medio. Ayudante que reparte todo a Facebook (5) para no cambiar lo que prueba este archivo.
create function pg_temp.full_split(p_units jsonb) returns jsonb language sql immutable as $$
  select coalesce(jsonb_object_agg(key, jsonb_build_object('5', value)), '{}'::jsonb)
  from jsonb_each(coalesce(p_units, '{}'::jsonb)) where jsonb_typeof(value) = 'number' and value::numeric > 0
$$;
grant execute on function pg_temp.full_split(jsonb) to authenticated;

-- Spec 055: Metas › Ventas del día con «Todas las sucursales» (RF-5501: daily_sales_overview).
-- Usuarios del seed: 1 admin, 2 gerente, 3 enc.verdolago (5), 4 aux.verdolago (5), 5 sup.verdolago (5),
-- 7 enc.trinidad (7), 9 jefe.ventas (5 y 7), 10 cobros.
create temp table k as
select (now() at time zone 'America/La_Paz')::date as today,
       (now() at time zone 'America/La_Paz')::date + 1 as tomorrow;
grant select on k to authenticated;

-- Fila de una sucursal en el resultado de quien está logueado.
create function pg_temp.ov(p_branch int) returns jsonb language plpgsql as $$
begin
  return (select e from jsonb_array_elements(public.daily_sales_overview((select today from k)) -> 'branches') e
          where (e ->> 'branch_id')::int = p_branch);
end;
$$;
grant execute on function pg_temp.ov(int) to authenticated;

-- Datos: 5 carga mañana y tarde con meta 10; 7 carga el día completo sin meta; 3 sin nada; 12 inactiva.
delete from public.daily_sales where branch_id in (3, 5, 7, 12) and day = (select today from k);
delete from public.daily_goal_overrides where branch_id in (3, 5, 7) and day = (select today from k);
delete from public.daily_goal_base where branch_id in (3, 7);
update public.branches set active = false where id = 12;

select has_function('public', 'daily_sales_overview', array['date'], 'RF-5501: existe daily_sales_overview(date)');
select ok(not has_function_privilege('anon', 'public.daily_sales_overview(date)', 'execute'), 'RF-5501: anon no la ejecuta');

select tests.login_as('00000000-0000-4000-8000-000000000003');
select public.daily_sales_save(5::smallint, (select today from k), 'morning', '{"phones_credit":3,"appliances_cash":2}', pg_temp.full_split('{"phones_credit":3,"appliances_cash":2}'));
select public.daily_sales_save(5::smallint, (select today from k), 'afternoon', '{"small_appliances_credit":1}', pg_temp.full_split('{"small_appliances_credit":1}'));
select tests.login_as('00000000-0000-4000-8000-000000000007');
select public.daily_sales_save_full_day(7::smallint, (select today from k), '{"phones_cash":4}', pg_temp.full_split('{"phones_cash":4}'));
select tests.login_as('00000000-0000-4000-8000-000000000002');
select public.set_daily_base(5::smallint, '{"sales":10}');

-- H1.6: quién NO la ve.
select tests.login_as('00000000-0000-4000-8000-000000000003');
select throws_ok($$ select public.daily_sales_overview((select today from k)) $$, 'P0001', 'forbidden', 'H1.6: la encargada no');
select tests.login_as('00000000-0000-4000-8000-000000000005');
select throws_ok($$ select public.daily_sales_overview((select today from k)) $$, 'P0001', 'forbidden', 'H1.6: el supervisor no');
select tests.login_as('00000000-0000-4000-8000-000000000004');
select throws_ok($$ select public.daily_sales_overview((select today from k)) $$, 'P0001', 'forbidden', 'H1.6: el auxiliar no');
select tests.login_as('00000000-0000-4000-8000-000000000010');
select throws_ok($$ select public.daily_sales_overview((select today from k)) $$, 'P0001', 'forbidden', 'H1.6: cobros no');

-- H1.1 / D3: el gerente ve todas las activas, en orden de sucursal.
select tests.login_as('00000000-0000-4000-8000-000000000002');
select is((public.daily_sales_overview((select today from k)) ->> 'day')::date, (select today from k), 'RF-5501: devuelve el día');
select is((select array_agg((e ->> 'branch_id')::int order by o)
           from jsonb_array_elements(public.daily_sales_overview((select today from k)) -> 'branches') with ordinality x(e, o)),
          (select array_agg(id::int order by id) from public.branches where active),
          'H1.1: gerente = todas las sucursales activas, por número');
select is(pg_temp.ov(12), null, 'RF-5501: la sucursal inactiva no aparece');

-- H1.2: sucursal con mañana y tarde.
select is(pg_temp.ov(5) ->> 'branch_name', (select name from public.branches where id = 5), 'H1.2: nombre de la sucursal');
select is((pg_temp.ov(5) ->> 'morning')::boolean, true, 'H1.2: mañana cargada');
select is((pg_temp.ov(5) ->> 'afternoon')::boolean, true, 'H1.2: tarde cargada');
select is((pg_temp.ov(5) ->> 'full_day')::boolean, false, 'H1.2: no es día completo');
select is(pg_temp.ov(5) -> 'lines', '{"phones":{"credit":3,"cash":0},"appliances":{"credit":0,"cash":2},"small_appliances":{"credit":1,"cash":0}}'::jsonb,
          'H1.2: líneas por crédito y contado, sumando ambos turnos');
select is((pg_temp.ov(5) ->> 'total')::int, 6, 'H1.2: total 6');
select is((pg_temp.ov(5) ->> 'day_goal')::int, 10, 'H1.2: meta del día 10 (base)');
select is((pg_temp.ov(5) ->> 'total')::int,
          (select (g #>> '{shifts,morning,total}')::int + (g #>> '{shifts,afternoon,total}')::int
           from (select public.daily_sales_get(5::smallint, (select today from k)) as g) s),
          'RF-5501: paridad con daily_sales_get');

-- H1.3: sin nada cargado ni meta.
select is(pg_temp.ov(3) - 'branch_name',
          '{"branch_id":3,"morning":false,"afternoon":false,"full_day":false,"lines":{"phones":{"credit":0,"cash":0},"appliances":{"credit":0,"cash":0},"small_appliances":{"credit":0,"cash":0}},"total":0,"day_goal":null}'::jsonb,
          'H1.3: sin cargar, ceros y sin meta');

-- H1.4 / D9: día completo.
select is((pg_temp.ov(7) ->> 'full_day')::boolean, true, 'H1.4: día completo');
select is((pg_temp.ov(7) ->> 'afternoon')::boolean, true, 'H1.4: la tarde cuenta como cargada');
select is((pg_temp.ov(7) ->> 'total')::int, 4, 'H1.4: total 4');

-- H1.7: día futuro; nulo = hoy.
select throws_ok($$ select public.daily_sales_overview((select tomorrow from k)) $$, 'P0001', 'invalid_input', 'H1.7: día futuro rechazado');
select is((public.daily_sales_overview(null) ->> 'day')::date, (select today from k), 'RF-5501: día nulo = hoy');

-- D3: Sistemas también; el jefe de ventas solo sus sucursales.
select tests.login_as('00000000-0000-4000-8000-000000000001');
select is(jsonb_array_length(public.daily_sales_overview((select today from k)) -> 'branches'),
          (select count(*)::int from public.branches where active), 'D3: Sistemas ve todas');
select tests.login_as('00000000-0000-4000-8000-000000000009');
select is((select array_agg((e ->> 'branch_id')::int order by o)
           from jsonb_array_elements(public.daily_sales_overview((select today from k)) -> 'branches') with ordinality x(e, o)),
          array[5, 7], 'H4.1: jefe de ventas = solo Verdolago y Trinidad');

select * from finish();
rollback;
