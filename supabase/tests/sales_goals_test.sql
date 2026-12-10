begin;
select plan(20);

-- Spec 059: guardar exige el medio. Ayudante que reparte todo a Facebook (5) para no cambiar lo que prueba este archivo.
create function pg_temp.full_split(p_units jsonb) returns jsonb language sql immutable as $$
  select coalesce(jsonb_object_agg(key, jsonb_build_object('5', value)), '{}'::jsonb)
  from jsonb_each(coalesce(p_units, '{}'::jsonb)) where jsonb_typeof(value) = 'number' and value::numeric > 0
$$;
grant execute on function pg_temp.full_split(jsonb) to authenticated;

-- Spec 041 paso 3: la meta de ventas la ponen gerente, jefe de ventas y Sistemas (la encargada ya no); meta del día en
-- daily_sales_get (day_goal); Diarias cuenta las ventas cargadas a mano (goals_for_day.actuals.sales).
-- Usuarios del seed: 2 gerente, 3 enc.verdolago (5), 5 sup.verdolago (5), 9 jefe.ventas (5 y 7).
create temp table k as select (now() at time zone 'America/La_Paz')::date as today;
grant select on k to authenticated;
delete from public.daily_sales where branch_id = 5;
delete from public.daily_goal_overrides where branch_id = 5;
delete from public.daily_goal_base where branch_id = 5;

select has_function('public', '_sets_sales_goals', 'RF-17: función interna _sets_sales_goals');

-- H9.4: el gerente pone la meta base de Ventas.
select tests.login_as('00000000-0000-4000-8000-000000000002');
select lives_ok($$ select public.set_daily_base(5::smallint, '{"sales":30}') $$, 'H9.4: gerente pone Ventas 30 en la base');

-- H9.2 / RF-18: la encargada guarda la base y la Ventas no cambia.
select tests.login_as('00000000-0000-4000-8000-000000000003');
select lives_ok($$ select public.set_daily_base(5::smallint, '{"captures":40,"sales":99}') $$, 'H9.2: encargada guarda la base');
select is((public.daily_goals_config(5::smallint) -> 'base' ->> 'sales')::int, 30, 'RF-18: la Ventas de la base sigue en 30');
select is((public.daily_goals_config(5::smallint) -> 'base' ->> 'captures')::int, 40, 'H9.1: Captaciones sí la cambia la encargada');

-- RF-19: ajustes de un día.
select lives_ok($$ select public.set_daily_override(5::smallint, (select today from k), '{"captures":60,"sales":5}') $$, 'H9.2: encargada crea un ajuste de hoy');
select is((public.goals_for_day(5::smallint) -> 'goals' ->> 'sales')::int, 30, 'RF-19: el ajuste nuevo toma la Ventas de la base');
select tests.login_as('00000000-0000-4000-8000-000000000002');
select lives_ok($$ select public.set_daily_override(5::smallint, (select today from k), '{"captures":60,"sales":40}') $$, 'H9.4: gerente pone 40 hoy');
select tests.login_as('00000000-0000-4000-8000-000000000003');
select lives_ok($$ select public.set_daily_override(5::smallint, (select today from k), '{"captures":70,"sales":1}') $$, 'H9.2: encargada corrige Captaciones del ajuste');
select is((public.goals_for_day(5::smallint) -> 'goals' ->> 'sales')::int, 40, 'RF-19: el ajuste existente conserva su Ventas (40)');
select is((public.goals_for_day(5::smallint) -> 'goals' ->> 'captures')::int, 70, 'H9.1: y Captaciones sí cambió');
select throws_ok($$ select public.set_daily_override(5::smallint, (select today from k), null) $$, 'P0001', 'forbidden',
  'H9.3: la encargada no quita un ajuste con Ventas distinta de la base');

-- RF-20: meta mensual.
select throws_ok($$ select public.set_monthly_goal(5::smallint, 'phones', (select today from k), 100) $$, 'P0001', 'forbidden',
  'RF-20: la encargada no pone la meta mensual');
select tests.login_as('00000000-0000-4000-8000-000000000009');
select lives_ok($$ select public.set_monthly_goal(5::smallint, 'phones', (select today from k), 100) $$, 'RF-20: el jefe de ventas sí');

-- H10 / RF-22: meta del día en Ventas del día.
select tests.login_as('00000000-0000-4000-8000-000000000003');
select public.daily_sales_save(5::smallint, (select today from k), 'morning', '{"phones_credit":8,"appliances_credit":10,"small_appliances_credit":1,"small_appliances_cash":1}', pg_temp.full_split('{"phones_credit":8,"appliances_credit":10,"small_appliances_credit":1,"small_appliances_cash":1}'));
select public.daily_sales_save(5::smallint, (select today from k), 'afternoon', '{"phones_cash":5}', pg_temp.full_split('{"phones_cash":5}'));
select is((public.daily_sales_get(5::smallint, (select today from k)) ->> 'day_goal')::int, 40, 'H10.2: meta del día = la del ajuste (40)');
select tests.login_as('00000000-0000-4000-8000-000000000005');
select is((public.daily_sales_get(5::smallint, (select today from k)) ->> 'day_goal')::int, 40, 'H10.4: el supervisor ve la meta del día');

-- Sin ajuste: vuelve la base (lo quita el gerente).
select tests.login_as('00000000-0000-4000-8000-000000000002');
select public.set_daily_override(5::smallint, (select today from k), null);
select is((public.daily_sales_get(5::smallint, (select today from k)) ->> 'day_goal')::int, 30, 'H10.2: sin ajuste, la meta base (30)');

-- H11: Diarias usa lo cargado a mano y cuadra con Ventas del día.
select is((public.goals_for_day(5::smallint) -> 'actuals' ->> 'sales')::int, 25, 'H11.1: lo logrado de Ventas = 20 + 5 cargados a mano');
select is((select (x -> 'actuals' ->> 'sales')::int from (select public.goals_for_day(5::smallint) as x) s),
          (select (g #>> '{shifts,morning,total}')::int + (g #>> '{shifts,afternoon,total}')::int
           from (select public.daily_sales_get(5::smallint, (select today from k)) as g) s),
          'H11.2: Diarias = total del día de Ventas del día');
select is((public.goals_for_day(5::smallint) -> 'goals' ->> 'sales')::int,
          (public.daily_sales_get(5::smallint, (select today from k)) ->> 'day_goal')::int, 'H11.2: misma meta en los dos lados');

select * from finish();
rollback;
