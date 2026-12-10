begin;
select plan(20);

-- Spec 059: guardar exige el medio. Ayudante que reparte todo a Facebook (5) para no cambiar lo que prueba este archivo.
create function pg_temp.full_split(p_units jsonb) returns jsonb language sql immutable as $$
  select coalesce(jsonb_object_agg(key, jsonb_build_object('5', value)), '{}'::jsonb)
  from jsonb_each(coalesce(p_units, '{}'::jsonb)) where jsonb_typeof(value) = 'number' and value::numeric > 0
$$;
grant execute on function pg_temp.full_split(jsonb) to authenticated;

-- Spec 041 paso 2: el turno lo decide el orden (primero mañana, después tarde; shift_order), «día completo» de una vez
-- (daily_sales_save_full_day, full_day) y todo cuadra (días = acumulado del mes = Mensuales).
-- Usuarios del seed: 2 gerente, 3 enc.verdolago (5), 5 sup.verdolago (5), 9 jefe.ventas (5 y 7).
create temp table k as
select (now() at time zone 'America/La_Paz')::date as today,
       (now() at time zone 'America/La_Paz')::date - 1 as yesterday;
grant select on k to authenticated;
delete from public.daily_sales where branch_id in (5, 7);

select has_column('public', 'daily_sales', 'full_day', 'RF-11: columna full_day');

-- H5.4 / RF-12: orden de los turnos.
select tests.login_as('00000000-0000-4000-8000-000000000003');
select throws_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'afternoon', '{"phones_cash":1}', pg_temp.full_split('{"phones_cash":1}')) $$,
  'P0001', 'shift_order', 'RF-12a: la tarde no va sin la mañana');
select lives_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning', '{"phones_credit":4}', pg_temp.full_split('{"phones_credit":4}')) $$, 'H5.1: primero la mañana');
select lives_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'afternoon', '{"phones_cash":1}', pg_temp.full_split('{"phones_cash":1}')) $$, 'H5.2: después la tarde');
select throws_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning', null) $$,
  'P0001', 'shift_order', 'RF-12b: no se quita la mañana si hay tarde');
select lives_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'afternoon', null) $$, 'H6.5: se quita el último (la tarde)');
select lives_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning', null) $$, 'H6.5: y después la mañana');

-- H7 / RF-13: día completo.
select throws_ok($$ select public.daily_sales_save_full_day(5::smallint, (select today from k), null) $$,
  'P0001', 'invalid_input', 'RF-13: día completo exige números');
select lives_ok($$ select public.daily_sales_save_full_day(5::smallint, (select today from k), '{"phones_credit":3,"appliances_cash":2}', pg_temp.full_split('{"phones_credit":3,"appliances_cash":2}')) $$,
  'H7.2: carga el día completo de una vez');
select is(coalesce(nullif(public.daily_sales_get(5::smallint, (select today from k)) #> '{shifts,afternoon}', 'null'::jsonb), '{}') - 'created_by_name' - 'created_at'
            - 'updated_by_name' - 'updated_at' - 'units' - 'channels',
          '{"total":0,"full_day":true}'::jsonb, 'H7.2: la tarde queda en 0 y marcada día completo');
select is((public.daily_sales_get(5::smallint, (select today from k)) #>> '{shifts,morning,full_day}')::boolean, true, 'RF-14: la mañana también');
select is((public.daily_sales_get(5::smallint, (select today from k)) #>> '{shifts,morning,total}')::int, 5, 'H7.2: la mañana con lo escrito');
select throws_ok($$ select public.daily_sales_save_full_day(5::smallint, (select today from k), '{"phones_credit":1}', pg_temp.full_split('{"phones_credit":1}')) $$,
  'P0001', 'shift_order', 'RF-13: no se repite si el día ya tiene reportes');
select throws_ok($$ select public.daily_sales_save_full_day(5::smallint, (select yesterday from k), '{"phones_credit":1}', pg_temp.full_split('{"phones_credit":1}')) $$,
  'P0001', 'day_closed', 'RF-13: la encargada no carga ayer');
select lives_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'afternoon', '{"phones_cash":2}', pg_temp.full_split('{"phones_cash":2}')) $$,
  'H7.3: corregir la tarde con números');
select is((public.daily_sales_get(5::smallint, (select today from k)) #>> '{shifts,morning,full_day}')::boolean, false,
  'H7.3: el día deja de ser «día completo»');

select tests.login_as('00000000-0000-4000-8000-000000000005');
select throws_ok($$ select public.daily_sales_save_full_day(7::smallint, (select today from k), '{"phones_credit":1}', pg_temp.full_split('{"phones_credit":1}')) $$,
  'P0001', 'forbidden', 'RF-13: supervisor no carga otra sucursal');

-- H8: todo cuadra. El jefe de ventas carga ayer (si es del mismo mes, suma al acumulado).
select tests.login_as('00000000-0000-4000-8000-000000000009');
select public.daily_sales_save(5::smallint, (select yesterday from k), 'morning', '{"phones_credit":6,"small_appliances_cash":1}', pg_temp.full_split('{"phones_credit":6,"small_appliances_cash":1}'));
select public.daily_sales_save(5::smallint, (select yesterday from k), 'afternoon', '{"appliances_credit":2}', pg_temp.full_split('{"appliances_credit":2}'));
select tests.login_as('00000000-0000-4000-8000-000000000002');
create temp table g as
select public.daily_sales_get(5::smallint, (select today from k)) as today_get,
       (select coalesce(sum(coalesce((x #>> '{shifts,morning,total}')::int, 0) + coalesce((x #>> '{shifts,afternoon,total}')::int, 0)), 0)
        from generate_series(date_trunc('month', (select today from k)), (select today from k), interval '1 day') d,
             lateral (select public.daily_sales_get(5::smallint, d::date) as x) s) as days_sum,
       public.monthly_goals_progress((select today from k), 5::smallint) as monthly;
select is((select (select sum((v ->> 'credit')::int + (v ->> 'cash')::int) from jsonb_each(today_get -> 'month') e(l, v)) from g)::int,
          (select days_sum from g)::int, 'H8.2: suma de los días del mes = acumulado del mes');
select is((select jsonb_object_agg(x ->> 'line', jsonb_build_object('credit', (x ->> 'sales_credit')::int, 'cash', (x ->> 'sales_cash')::int))
           from g, jsonb_array_elements(g.monthly) x),
          (select today_get -> 'month' from g), 'H8.3: Mensuales (crédito y contado por línea) = acumulado del mes');
select ok((select bool_and((x ->> 'sales')::int = (x ->> 'sales_credit')::int + (x ->> 'sales_cash')::int) from g, jsonb_array_elements(g.monthly) x),
          'H8.3: Vendidas = crédito + contado en cada línea');

select * from finish();
rollback;
