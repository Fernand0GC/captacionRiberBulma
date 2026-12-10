begin;
select plan(40);

-- Spec 057: Ventas del día por medio de captación (RF-5701 a RF-5705).
-- Usuarios del seed: 2 gerente, 3 enc.verdolago (5), 4 aux.verdolago (5), 5 sup.verdolago (5), 7 enc.trinidad (7),
-- 9 jefe.ventas (5 y 7). Medios: 1 Volanteo, 5 Facebook, 13 Visita, 27 WhatsApp (activos), 8 E-commerce (inactivo).
create temp table k as
select (now() at time zone 'America/La_Paz')::date as today,
       (now() at time zone 'America/La_Paz')::date - 1 as yesterday,
       (now() at time zone 'America/La_Paz')::date - 40 as old_day;
grant select on k to authenticated;

-- Lectura directa de la tabla (sin políticas) desde cualquier sesión de la prueba.
create function pg_temp.split(p_branch int, p_day date, p_shift text) returns bigint language sql security definer as $$
  select coalesce(sum(units), 0) from public.daily_sales_channels
  where branch_id = p_branch and day = p_day and shift = p_shift
$$;
create function pg_temp.nrows(p_branch int, p_day date) returns int language sql security definer as $$
  select count(*)::int from public.daily_sales_channels where branch_id = p_branch and day = p_day
$$;
grant execute on function pg_temp.split(int, date, text), pg_temp.nrows(int, date) to authenticated;

delete from public.daily_sales where branch_id in (5, 7) and day in ((select today from k), (select yesterday from k), (select old_day from k));

-- RF-5701 / RF-5702 / RF-5703 / RF-5704: estructura y permisos.
select has_table('public', 'daily_sales_channels', 'RF-5701: existe la tabla daily_sales_channels');
select ok((select relrowsecurity from pg_class where oid = 'public.daily_sales_channels'::regclass), 'RF-5701: RLS activada');
select is((select count(*)::int from pg_policies where tablename = 'daily_sales_channels'), 0, 'RF-5701: sin políticas (solo por RPC)');
select has_function('public', 'daily_sales_save', array['smallint', 'date', 'text', 'jsonb', 'jsonb'], 'RF-5702: daily_sales_save con p_channels');
select hasnt_function('public', 'daily_sales_save', array['smallint', 'date', 'text', 'jsonb'], 'RF-5702: ya no existe la firma de 4 parámetros');
select has_function('public', 'daily_sales_save_full_day', array['smallint', 'date', 'jsonb', 'jsonb'], 'RF-5703: daily_sales_save_full_day con p_channels');
select ok(not has_function_privilege('anon', 'public.daily_sales_save(smallint, date, text, jsonb, jsonb)', 'execute'), 'RF-5702: anon no la ejecuta');
select ok(not has_function_privilege('authenticated', 'public._daily_sales_check_channels(smallint, date, text, jsonb, jsonb)', 'execute'), 'RF-5704: la validación es interna');

-- Uso viejo (fuera de la ventana de 30 días): WhatsApp con 50 hace 40 días no debe ganar el orden (D6).
insert into public.daily_sales (branch_id, day, shift, line, payment, units, created_by, updated_by)
values (5, (select old_day from k), 'morning', 'phones', 'credit', 50,
        '00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000003');
insert into public.daily_sales_channels (branch_id, day, shift, line, payment, channel_id, units)
values (5, (select old_day from k), 'morning', 'phones', 'credit', 27, 50);

-- H1 / H3.1: la encargada guarda cantidades y reparto en una sola llamada.
select tests.login_as('00000000-0000-4000-8000-000000000003');
select lives_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning',
  '{"phones_credit":7,"appliances_credit":10}', '{"phones_credit":{"5":3,"13":4},"appliances_credit":{"13":10,"1":0}}') $$,
  'H3.1: guarda cantidades y reparto juntos');
select tests.logout();
select is(pg_temp.nrows(5, (select today from k)), 3,
  'RF-5701: solo se guardan valores mayores que 0');
select is(pg_temp.split(5, (select today from k), 'morning'), 17::bigint, 'RF-5701: suma del reparto de la mañana');

select tests.login_as('00000000-0000-4000-8000-000000000003');
select is((public.daily_sales_get(5::smallint, (select today from k)) #>> '{shifts,morning,channels,phones_credit,5}')::int, 3,
  'RF-5705: el turno devuelve su reparto por casilla');
select is(public.daily_sales_get(5::smallint, (select today from k)) #> '{shifts,morning,channels,phones_cash}', null,
  'RF-5705: una casilla sin reparto no aparece');
select is((public.daily_sales_get(5::smallint, (select today from k)) #>> '{channel_options,0,id}')::int, 13,
  'D6: el más usado en 30 días (Visita 14) va primero; lo de hace 40 días no cuenta');
select is((public.daily_sales_get(5::smallint, (select today from k)) #>> '{channel_options,0,uses}')::int, 14,
  'RF-5705: uses = unidades repartidas en la ventana');
select is((select count(*)::int from jsonb_array_elements(public.daily_sales_get(5::smallint, (select today from k)) -> 'channel_options')),
  (select count(*)::int from public.channels where active),
  'D5: channel_options trae todos los medios activos');
select ok(not exists (select 1 from jsonb_array_elements(public.daily_sales_get(5::smallint, (select today from k)) -> 'channel_options') e
  where (e ->> 'id')::int = 8), 'D5: un medio inactivo sin uso ese día no aparece');
select is((select e ->> 'name' from jsonb_array_elements(public.daily_sales_get(5::smallint, (select today from k)) -> 'channel_options') e
  where (e ->> 'id')::int = 5), 'Facebook', 'RF-5705: cada opción trae su nombre');

-- H4.3: rechazos con channel_split.
select throws_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning',
  '{"phones_credit":8}', '{"phones_credit":{"5":9}}') $$, 'P0001', 'channel_split', 'H4.3: reparto mayor que la cantidad');
select throws_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning',
  '{"phones_credit":8}', '{"tablets_credit":{"5":1}}') $$, 'P0001', 'channel_split', 'H4.3: clave que no es casilla');
select throws_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning',
  '{"phones_credit":8}', '{"phones_credit":{"999":1}}') $$, 'P0001', 'channel_split', 'H4.3: medio que no existe');
select throws_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning',
  '{"phones_credit":8}', '{"phones_credit":{"8":1}}') $$, 'P0001', 'channel_split', 'H4.3: medio inactivo nuevo en la casilla');
select throws_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning',
  '{"phones_credit":8}', '{"phones_credit":{"5":-1}}') $$, 'P0001', 'channel_split', 'H4.3: valor negativo');
select throws_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning',
  '{"phones_credit":8}', '{"phones_credit":{"5":1.5}}') $$, 'P0001', 'channel_split', 'H4.3: valor no entero');
select is(pg_temp.split(5, (select today from k), 'morning'), 17::bigint, 'H4.3: un rechazo no cambia el reparto guardado');

-- H4.4: p_channels nulo conserva el reparto; si ya no cabe, rechaza (si falta, lo prueba la 059).
select lives_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning',
  '{"phones_credit":7,"appliances_credit":10}') $$, 'H4.4: sin p_channels y el reparto guardado cubre todo');
select is(pg_temp.split(5, (select today from k), 'morning'), 17::bigint, 'H4.4: el reparto se conserva');
select throws_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning',
  '{"phones_credit":6,"appliances_credit":10}') $$, 'P0001', 'channel_split', 'H4.4: sin p_channels y ya no cabe');

-- RF-5702: p_channels no nulo reemplaza todo el reparto del turno.
select lives_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning',
  '{"phones_credit":6,"appliances_credit":10}', '{"phones_credit":{"5":6},"appliances_credit":{"1":10}}') $$, 'RF-5702: reemplaza el reparto');
select is(pg_temp.nrows(5, (select today from k)), 2,
  'RF-5702: quedan solo las filas del reparto nuevo');

-- Medio inactivo ya guardado en esa casilla: se acepta (RF-5704) y aparece en channel_options (RF-5705).
select tests.logout();
insert into public.daily_sales_channels (branch_id, day, shift, line, payment, channel_id, units)
values (5, (select today from k), 'morning', 'appliances', 'credit', 8, 2);
select tests.login_as('00000000-0000-4000-8000-000000000003');
select lives_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning',
  '{"phones_credit":6,"appliances_credit":10}', '{"phones_credit":{"5":6},"appliances_credit":{"8":2,"1":8}}') $$,
  'RF-5704: un inactivo ya guardado en la casilla se acepta');
select is((select e ->> 'active' from jsonb_array_elements(public.daily_sales_get(5::smallint, (select today from k)) -> 'channel_options') e
  where (e ->> 'id')::int = 8), 'false', 'RF-5705: el inactivo usado ese día aparece con active false');

-- H3.6: quitar el turno borra su reparto.
select public.daily_sales_save(5::smallint, (select today from k), 'morning', null);
select is(pg_temp.split(5, (select today from k), 'morning'), 0::bigint, 'H3.6: quitar el reporte borra el reparto (cascada)');

-- H4.1 / H4.2: permisos iguales a la 041.
select tests.login_as('00000000-0000-4000-8000-000000000004');
select throws_ok($$ select public.daily_sales_save(5::smallint, (select today from k), 'morning',
  '{"phones_credit":1}', '{"phones_credit":{"5":1}}') $$, 'P0001', 'forbidden', 'H4.1: el auxiliar no');
select tests.login_as('00000000-0000-4000-8000-000000000005');
select throws_ok($$ select public.daily_sales_save(5::smallint, (select yesterday from k), 'morning',
  '{"phones_credit":1}', '{"phones_credit":{"5":1}}') $$, 'P0001', 'day_closed', 'H4.2: el supervisor no corrige ayer');
select tests.login_as('00000000-0000-4000-8000-000000000009');
select lives_ok($$ select public.daily_sales_save(5::smallint, (select yesterday from k), 'morning',
  '{"phones_credit":2}', '{"phones_credit":{"1":2}}') $$, 'H4.2: el jefe de ventas carga ayer con reparto');
select tests.logout();
select is(pg_temp.split(5, (select yesterday from k), 'morning'), 2::bigint, 'H4.2: quedó el reparto de ayer');

-- H3.5: día completo guarda el reparto en la mañana.
select tests.login_as('00000000-0000-4000-8000-000000000007');
select lives_ok($$ select public.daily_sales_save_full_day(7::smallint, (select today from k),
  '{"phones_cash":4}', '{"phones_cash":{"5":2,"27":2}}') $$, 'H3.5: día completo con reparto');
select is((public.daily_sales_get(7::smallint, (select today from k)) #>> '{shifts,morning,channels,phones_cash,27}')::int, 2,
  'H3.5: el reparto queda en la mañana');
select is(public.daily_sales_get(7::smallint, (select today from k)) #> '{shifts,afternoon,channels}', '{}'::jsonb,
  'RF-5705: un turno cargado sin reparto devuelve channels vacío');

select * from finish();
rollback;
