begin;
select plan(28);

-- Spec 059: el medio de captación es obligatorio al guardar ventas del día (RF-5901 a RF-5904).
-- Usuarios del seed: 3 enc.verdolago (5), 4 aux.verdolago (5), 5 sup.verdolago (5), 7 enc.trinidad (7),
-- 9 jefe.ventas (5 y 7). Medios activos: 1 Volanteo, 5 Facebook, 13 Visita, 28 Tienda.
create temp table k as
select (now() at time zone 'America/La_Paz')::date as today,
       (now() at time zone 'America/La_Paz')::date - 1 as yesterday;
grant select on k to authenticated;

create function pg_temp.nsales(p_branch int, p_day date) returns int language sql security definer as $$
  select count(*)::int from public.daily_sales where branch_id = p_branch and day = p_day
$$;
create function pg_temp.split(p_branch int, p_day date, p_shift text) returns bigint language sql security definer as $$
  select coalesce(sum(units), 0) from public.daily_sales_channels
  where branch_id = p_branch and day = p_day and shift = p_shift
$$;
grant execute on function pg_temp.nsales(int, date), pg_temp.split(int, date, text) to authenticated;

delete from public.daily_sales where branch_id in (5, 7) and day in ((select today from k), (select yesterday from k));

select ok(not has_function_privilege('authenticated',
  'public._daily_sales_check_channels(smallint, date, text, jsonb, jsonb)', 'execute'),
  'RF-5901: la validación sigue siendo interna');

-- RF-5901: sin reparto completo no se guarda.
select tests.login_as('00000000-0000-4000-8000-000000000003');
select throws_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning',
  '{"phones_credit":8}') $$, 'P0001', 'channel_required', 'RF-5901: sin p_channels y sin reparto guardado');
select throws_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning',
  '{"phones_credit":8}', '{}') $$, 'P0001', 'channel_required', 'RF-5901: p_channels vacío');
select throws_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning',
  '{"phones_credit":8}', '{"phones_credit":{"5":5}}') $$, 'P0001', 'channel_required', 'RF-5901: reparto de menos');
select throws_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning',
  '{"phones_credit":8,"appliances_cash":2}', '{"phones_credit":{"5":8}}') $$, 'P0001', 'channel_required',
  'RF-5901: una casilla completa y otra sin reparto');
select is(pg_temp.nsales(5, (select today from k)), 0, 'RF-5901: un rechazo no escribe nada');

-- RF-5904: repartido de más sale antes que la falta.
select throws_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning',
  '{"phones_credit":8,"appliances_cash":2}', '{"phones_credit":{"5":9}}') $$, 'P0001', 'channel_split',
  'RF-5904: channel_split antes que channel_required');

-- Reparto completo: se guarda.
select lives_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning',
  '{"phones_credit":8,"appliances_cash":2}', '{"phones_credit":{"5":3,"13":5},"appliances_cash":{"28":2}}') $$,
  'RF-5901: con todo repartido se guarda');
select is(pg_temp.split(5, (select today from k), 'morning'), 10::bigint, 'RF-5901: quedó el reparto completo');

-- p_channels nulo usa el reparto guardado.
select lives_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning',
  '{"phones_credit":8,"appliances_cash":2}') $$, 'RF-5901: sin p_channels y el reparto guardado cubre todo');
select throws_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning',
  '{"phones_credit":9,"appliances_cash":2}') $$, 'P0001', 'channel_required',
  'RF-5901: sin p_channels y la cantidad subió');
select throws_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning',
  '{"phones_credit":8,"appliances_cash":2,"small_appliances_cash":1}') $$, 'P0001', 'channel_required',
  'RF-5901: sin p_channels y una casilla nueva');

-- RF-5902: turno en 0 y quitar no piden nada.
select lives_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'afternoon', '{}') $$,
  'RF-5902: un turno con todo en 0 se guarda');
select lives_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'afternoon', null) $$,
  'RF-5902: quitar el turno no pide medio');

-- Turno cargado antes de la 059, sin reparto: corregirlo exige completar; quitarlo no.
select tests.logout();
insert into public.daily_sales (branch_id, day, shift, line, payment, units, created_by, updated_by)
values (5, (select today from k), 'afternoon', 'phones', 'cash', 3,
        '00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000003');
select tests.login_as('00000000-0000-4000-8000-000000000003');
select throws_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'afternoon',
  '{"phones_cash":3}') $$, 'P0001', 'channel_required', 'RF-5901: corregir un turno viejo exige el medio');
select lives_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'afternoon',
  '{"phones_cash":3}', '{"phones_cash":{"28":3}}') $$, 'RF-5901: completado, se guarda');
select tests.logout();
delete from public.daily_sales_channels where branch_id = 5 and day = (select today from k) and shift = 'afternoon';
select tests.login_as('00000000-0000-4000-8000-000000000003');
select lives_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'afternoon', null) $$,
  'RF-5902: un turno sin reparto se puede quitar');

-- RF-5903: día completo.
select tests.login_as('00000000-0000-4000-8000-000000000007');
select throws_ok($$ select public.daily_sales_save_full_day(7::smallint, (select today from k), '{"phones_cash":4}') $$,
  'P0001', 'channel_required', 'RF-5903: día completo sin reparto');
select throws_ok($$ select public.daily_sales_save_full_day(7::smallint, (select today from k), '{"phones_cash":4}',
  '{"phones_cash":{"5":3}}') $$, 'P0001', 'channel_required', 'RF-5903: día completo con reparto de menos');
select is(pg_temp.nsales(7, (select today from k)), 0, 'RF-5903: el rechazo no escribe nada');
select lives_ok($$ select public.daily_sales_save_full_day(7::smallint, (select today from k), '{"phones_cash":4}',
  '{"phones_cash":{"5":4}}') $$, 'RF-5903: día completo con todo repartido');

-- RF-5904: los errores de la 041 salen antes que channel_required.
select tests.login_as('00000000-0000-4000-8000-000000000004');
select throws_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'afternoon',
  '{"phones_cash":1}') $$, 'P0001', 'forbidden', 'RF-5904: el auxiliar recibe forbidden');
select tests.login_as('00000000-0000-4000-8000-000000000007');
select throws_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'afternoon',
  '{"phones_cash":1}') $$, 'P0001', 'forbidden', 'RF-5904: otra sucursal recibe forbidden');
select tests.login_as('00000000-0000-4000-8000-000000000005');
select throws_ok($$ select public.daily_sales_save(5::smallint, (select yesterday from k), 'morning',
  '{"phones_credit":1}') $$, 'P0001', 'day_closed', 'RF-5904: el supervisor recibe day_closed');
select tests.login_as('00000000-0000-4000-8000-000000000003');
select throws_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning',
  '{"phones_credit":-1}') $$, 'P0001', 'invalid_input', 'RF-5904: cantidad inválida recibe invalid_input');
select tests.login_as('00000000-0000-4000-8000-000000000009');
select throws_ok($$ select public.daily_sales_save(5::smallint, (select yesterday from k), 'afternoon',
  '{"phones_cash":1}') $$, 'P0001', 'shift_order', 'RF-5904: tarde antes que mañana recibe shift_order');

-- La regla vale también para quien puede cargar días pasados.
select throws_ok($$ select public.daily_sales_save(5::smallint, (select yesterday from k), 'morning',
  '{"phones_credit":2}') $$, 'P0001', 'channel_required', 'RF-5901: jefe de ventas en un día pasado, sin medio');
select lives_ok($$ select public.daily_sales_save(5::smallint, (select yesterday from k), 'morning',
  '{"phones_credit":2}', '{"phones_credit":{"1":2}}') $$, 'RF-5901: jefe de ventas en un día pasado, con medio');
select tests.logout();

select * from finish();
rollback;
