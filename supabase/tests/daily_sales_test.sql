begin;
select plan(33);

-- Spec 059: guardar exige el medio. Ayudante que reparte todo a Facebook (5) para no cambiar lo que prueba este archivo.
create function pg_temp.full_split(p_units jsonb) returns jsonb language sql immutable as $$
  select coalesce(jsonb_object_agg(key, jsonb_build_object('5', value)), '{}'::jsonb)
  from jsonb_each(coalesce(p_units, '{}'::jsonb)) where jsonb_typeof(value) = 'number' and value::numeric > 0
$$;
grant execute on function pg_temp.full_split(jsonb) to authenticated;

-- Spec 041: ventas del día cargadas a mano (mañana y tarde) por línea y forma de pago; la encargada y el supervisor
-- solo el mismo día; jefe de ventas, gerente y Sistemas cualquier día pasado; Mensuales suma lo cargado a mano.
-- Usuarios del seed: 1 admin, 2 gerente, 3 enc.verdolago (5), 4 aux.verdolago (5), 5 sup.verdolago (5),
-- 6 vol.verdolago (5), 7 enc.trinidad (7), 9 jefe.ventas (5 y 7).
create temp table k as
select (now() at time zone 'America/La_Paz')::date as today,
       (now() at time zone 'America/La_Paz')::date - 1 as yesterday,
       (now() at time zone 'America/La_Paz')::date + 1 as tomorrow,
       -- Si hoy es día 1, ayer cae en el mes anterior y no suma al acumulado de este mes.
       extract(day from (now() at time zone 'America/La_Paz')::date) > 1 as yesterday_in_month;
grant select on k to authenticated;

-- RF-01 / RF-02: línea nueva y tabla solo por RPC.
select ok('small_appliances' = any (enum_range(null::public.product_line)::text[]), 'RF-01: existe la línea small_appliances');
select ok((select relrowsecurity from pg_class where oid = 'public.daily_sales'::regclass), 'RF-02: daily_sales con RLS');
delete from public.daily_sales where branch_id in (5, 7);

-- H1: la encargada carga la mañana y la tarde de hoy.
select tests.login_as('00000000-0000-4000-8000-000000000003');
select lives_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning',
  '{"phones_credit":8,"phones_cash":0,"appliances_credit":10,"appliances_cash":0,"small_appliances_credit":1,"small_appliances_cash":1}', pg_temp.full_split('{"phones_credit":8,"phones_cash":0,"appliances_credit":10,"appliances_cash":0,"small_appliances_credit":1,"small_appliances_cash":1}')) $$,
  'H1: encargada guarda la mañana de hoy');
select is((public.daily_sales_get(5::smallint, (select today from k)) #>> '{shifts,morning,total}')::int, 20, 'H1: total de la mañana = 20');
select is((select count(*)::int from jsonb_object_keys(public.daily_sales_get(5::smallint, (select today from k)) #> '{shifts,morning,units}')), 6,
  'RF-04: units trae las 6 claves');
select is((public.daily_sales_get(5::smallint, (select today from k)) #>> '{shifts,morning,units,phones_cash}')::int, 0, 'RF-04: lo no vendido sale 0');
select is(public.daily_sales_get(5::smallint, (select today from k)) #> '{shifts,afternoon}', 'null'::jsonb, 'D5: tarde sin cargar = null');
select lives_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'afternoon', '{"phones_cash":5}', pg_temp.full_split('{"phones_cash":5}')) $$,
  'H1: la tarde se carga sola (faltantes = 0)');
select is((public.daily_sales_get(5::smallint, (select today from k)) #>> '{shifts,afternoon,total}')::int, 5, 'H1: total de la tarde = 5');
select is((public.daily_sales_get(5::smallint, (select today from k)) #>> '{month,phones,credit}')::int, 8, 'RF-04: acumulado del mes, celulares crédito');
select is((public.daily_sales_get(5::smallint, (select today from k)) #>> '{month,phones,cash}')::int, 5, 'RF-04: acumulado del mes, celulares contado');
select is((public.daily_sales_get(5::smallint, (select today from k)) ->> 'can_edit')::boolean, true, 'H2: encargada edita hoy');

-- Validaciones (orden de RF-03).
select throws_ok($$ select public.daily_sales_save(7::smallint, (select today from k), 'morning', '{}', pg_temp.full_split('{}')) $$, 'P0001', 'forbidden', 'RF-03: otra sucursal');
select throws_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'night', '{}', pg_temp.full_split('{}')) $$, 'P0001', 'invalid_input', 'RF-03: turno inválido');
select throws_ok($$ select public.daily_sales_save(5::smallint, (select tomorrow from k), 'morning', '{}', pg_temp.full_split('{}')) $$, 'P0001', 'invalid_input', 'H2.4: día futuro');
select throws_ok($$ select public.daily_sales_save(5::smallint, (select yesterday from k), 'morning', '{"phones_credit":1}', pg_temp.full_split('{"phones_credit":1}')) $$, 'P0001', 'day_closed',
  'H2.2: encargada no corrige ayer');
select is((public.daily_sales_get(5::smallint, (select yesterday from k)) ->> 'can_edit')::boolean, false, 'H2.2: ayer es solo lectura para la encargada');
select throws_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning', '{"phones_credit":-1}', pg_temp.full_split('{"phones_credit":-1}')) $$, 'P0001', 'invalid_input', 'RF-03: negativo');
select throws_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning', '{"phones_credit":1.5}', pg_temp.full_split('{"phones_credit":1.5}')) $$, 'P0001', 'invalid_input', 'RF-03: no entero');
select throws_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning', '{"tv_credit":1}', pg_temp.full_split('{"tv_credit":1}')) $$, 'P0001', 'invalid_input', 'RF-03: clave desconocida');

-- H2: el supervisor corrige hoy; queda «corregido por».
select tests.login_as('00000000-0000-4000-8000-000000000005');
select lives_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning',
  '{"phones_credit":9,"appliances_credit":10,"small_appliances_credit":1,"small_appliances_cash":1}', pg_temp.full_split('{"phones_credit":9,"appliances_credit":10,"small_appliances_credit":1,"small_appliances_cash":1}')) $$, 'H2.1: supervisor corrige la mañana de hoy');
select ok((select x #>> '{shifts,morning,created_by_name}' <> x #>> '{shifts,morning,updated_by_name}'
           from (select public.daily_sales_get(5::smallint, (select today from k)) as x) s), 'H2.5: conserva quién cargó y quién corrigió');
select throws_ok($$ select public.daily_sales_save(5::smallint, (select yesterday from k), 'morning', '{}', pg_temp.full_split('{}')) $$, 'P0001', 'day_closed', 'H2.2: supervisor no corrige ayer');
select throws_ok($$ select public.daily_sales_get(7::smallint, (select today from k)) $$, 'P0001', 'forbidden', 'RF-04: supervisor no ve otra sucursal');

-- Auxiliar y volantera no cargan ni ven.
select tests.login_as('00000000-0000-4000-8000-000000000004');
select throws_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning', '{}', pg_temp.full_split('{}')) $$, 'P0001', 'forbidden', 'auxiliar no carga');
select tests.login_as('00000000-0000-4000-8000-000000000006');
select throws_ok($$ select public.daily_sales_get(5::smallint, (select today from k)) $$, 'P0001', 'forbidden', 'volantera no ve');

-- D: jefe de ventas y gerente corrigen días pasados, solo en su alcance.
select tests.login_as('00000000-0000-4000-8000-000000000009');
select lives_ok($$ select public.daily_sales_save(5::smallint, (select yesterday from k), 'morning', '{"small_appliances_cash":2}', pg_temp.full_split('{"small_appliances_cash":2}')) $$,
  'H2.3: jefe de ventas carga ayer');
select throws_ok($$ select public.daily_sales_save(1::smallint, (select yesterday from k), 'morning', '{}', pg_temp.full_split('{}')) $$, 'P0001', 'forbidden', 'jefe de ventas: no fuera de sus sucursales');
select tests.login_as('00000000-0000-4000-8000-000000000002');
select lives_ok($$ select public.daily_sales_save(7::smallint, (select yesterday from k), 'morning', '{"phones_credit":3}', pg_temp.full_split('{"phones_credit":3}')) $$, 'H2.3: gerente carga ayer en otra sucursal');

-- Quitar un turno (p_units null) el mismo día.
select tests.login_as('00000000-0000-4000-8000-000000000003');
select lives_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'afternoon', null) $$, 'RF-03: encargada quita la tarde de hoy');
select is(public.daily_sales_get(5::smallint, (select today from k)) #> '{shifts,afternoon}', 'null'::jsonb, 'RF-03: la tarde vuelve a «sin cargar»');

-- H3: Mensuales suma lo cargado a mano (mañana corregida: celulares crédito 9; ayer, electro menor contado 2).
-- Spec 041 paso 3: la meta mensual la pone gerencia (acá, el jefe de ventas).
select tests.login_as('00000000-0000-4000-8000-000000000009');
select public.set_monthly_goal(5::smallint, 'phones', (select today from k), 30);
select is((select x from jsonb_array_elements(public.monthly_goals_progress((select today from k), 5::smallint)) x where x ->> 'line' = 'phones')
            - 'branch_id' - 'branch_name' - 'line' - 'goal' - 'days_left' - 'daily_target' - 'system_sales',
          '{"sales":9,"sales_credit":9,"sales_cash":0,"remaining":21}'::jsonb, 'H3: celulares vendidas, crédito, contado y saldo desde lo cargado');
select is((select (x ->> 'sales_cash')::int from jsonb_array_elements(public.monthly_goals_progress((select today from k), 5::smallint)) x
           where x ->> 'line' = 'small_appliances'),
          case when (select yesterday_in_month from k) then 3 else 1 end, 'H3: aparece electro menor y acumula los días del mes');

select * from finish();
rollback;
