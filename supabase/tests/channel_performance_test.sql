begin;
select plan(24);
-- Spec 056 (D7): sin la marca «lista de llamadas», Llamadas pide la meta como antes; la transacción se deshace.
update public.org_channels set uses_call_list = false;
update public.org_subchannels set uses_call_list = false;

-- Spec 043: rendimiento por canal (channel_performance). Escenario calculable a mano en Verdolago (sucursal 5).
-- Usuarios del seed: 2 gerente, 3 enc.verdolago (5), 4 aux.verdolago (5), 5 sup.verdolago (5), 6 vol.verdolago (5).
delete from public.org_assignments where branch_id = 5;
-- La atribución (spec 042) rige desde hace 40 días: madura desde hace 10.
create or replace function public.capture_task_since() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'America/La_Paz')::date - 40 $$;

create temp table k as
select (now() at time zone 'America/La_Paz')::date as today,
       (select id from public.org_strategies where name = 'Calle') as calle,
       (select id from public.org_strategies where name = 'Tienda') as tienda,
       (select id from public.org_channels where name = 'Volantes') as volantes,
       (select id from public.org_channels where name = 'Llamadas') as llamadas,
       (select id from public.org_channels where name = 'Activación') as activacion;
grant select on k to authenticated;
create temp table t (name text, id uuid);
grant select on t to authenticated;
create function pg_temp.task(p_name text, p_days int, p_shift public.shift, p_who uuid, p_strategy smallint, p_channel smallint,
  p_flyers uuid[] default '{}', p_goal smallint default null, p_result smallint default null) returns void language sql as $$
  with x as (
    insert into public.org_assignments (branch_id, work_date, shift, profile_id, strategy_id, channel_id, flyer_ids, goal, result)
    select 5, k.today - p_days, p_shift, p_who, p_strategy, p_channel, p_flyers, p_goal, p_result from k returning id)
  insert into t select p_name, id from x $$;
-- A y B: la auxiliar con 2 tareas a la vez hace 3 días (0,5 turno cada una); la volantera solo en A (1 turno).
select pg_temp.task('A', 3, 'morning', '00000000-0000-4000-8000-000000000004', (select calle from k), (select volantes from k),
  array['00000000-0000-4000-8000-000000000006'::uuid], 20::smallint, 15::smallint);
select pg_temp.task('B', 3, 'morning', '00000000-0000-4000-8000-000000000004', (select tienda from k), (select llamadas from k));
-- C: Activación hace 20 días, con meta 10 y resultado 4.
select pg_temp.task('C', 20, 'afternoon', '00000000-0000-4000-8000-000000000005', (select calle from k), (select activacion from k),
  '{}', 10::smallint, 4::smallint);
-- E: Volantes hace 35 días (sola). F: Volantes hace 45 días, antes de que rija la atribución.
select pg_temp.task('E', 35, 'morning', '00000000-0000-4000-8000-000000000004', (select calle from k), (select volantes from k));
select pg_temp.task('F', 45, 'morning', '00000000-0000-4000-8000-000000000004', (select calle from k), (select volantes from k));
-- G: la auxiliar con 3 tareas en la misma tarde hace 7 días (2 de RRSS-Mensajería y 1 de Llamadas): 1/3 de turno cada una.
select pg_temp.task('G1', 7, 'afternoon', '00000000-0000-4000-8000-000000000004', (select tienda from k), (select id from public.org_channels where name = 'RRSS-Mensajería'));
select pg_temp.task('G2', 7, 'afternoon', '00000000-0000-4000-8000-000000000004', (select tienda from k), (select id from public.org_channels where name = 'RRSS-Mensajería'));
select pg_temp.task('G3', 7, 'afternoon', '00000000-0000-4000-8000-000000000004', (select tienda from k), (select llamadas from k));

-- Captaciones (a las 10:00 de ese día) vinculadas a su tarea.
create function pg_temp.cap(p_who uuid, p_id uuid, p_phone text, p_days int, p_task text) returns void language plpgsql as $$
begin
  perform tests.login_as(p_who);
  perform public.submit_capture(jsonb_build_object('id', p_id, 'full_name', 'Rend ' || p_phone, 'phone', p_phone,
    'client_created_at', ((select today - p_days from k) + time '10:00') at time zone 'America/La_Paz',
    'assignment_id', (select id from t where name = p_task)));
end $$;
select pg_temp.cap('00000000-0000-4000-8000-000000000006', '01900000-0000-7000-8000-000000043001', '75043001', 3, 'A');
select pg_temp.cap('00000000-0000-4000-8000-000000000006', '01900000-0000-7000-8000-000000043002', '75043002', 3, 'A');
select pg_temp.cap('00000000-0000-4000-8000-000000000004', '01900000-0000-7000-8000-000000043003', '75043003', 3, 'B');
select pg_temp.cap('00000000-0000-4000-8000-000000000004', '01900000-0000-7000-8000-000000043004', '75043004', 35, 'E');
select pg_temp.cap('00000000-0000-4000-8000-000000000004', '01900000-0000-7000-8000-000000043005', '75043005', 35, 'E');
select pg_temp.cap('00000000-0000-4000-8000-000000000004', '01900000-0000-7000-8000-000000043006', '75043006', 45, 'F');
-- Activación (C, hace 20 días): sin venta y con más de 14 días → ya no está «madurando».
select pg_temp.cap('00000000-0000-4000-8000-000000000005', '01900000-0000-7000-8000-000000043007', '75043007', 20, 'C');
reset role;
-- Ventas: 001 a los 2 días; 004 a los 34 días (fuera de la ventana de 30); 005 a los 5 días.
update public.prospects set stage = 'sale', product_id = (select id from public.products where active order by id limit 1), sold_at = client_created_at + interval '2 days' where id = '01900000-0000-7000-8000-000000043001';
update public.prospects set stage = 'sale', product_id = (select id from public.products where active order by id limit 1), sold_at = client_created_at + interval '34 days' where id = '01900000-0000-7000-8000-000000043004';
update public.prospects set stage = 'sale', product_id = (select id from public.products where active order by id limit 1), sold_at = client_created_at + interval '5 days' where id = '01900000-0000-7000-8000-000000043005';

select has_function('public', 'channel_performance', array['date', 'date', 'smallint'], 'RF-01: channel_performance existe');

create function pg_temp.row_of(d jsonb, p_channel text) returns jsonb language sql as $$
  select x from jsonb_array_elements(d -> 'rows') x where x ->> 'channel' = p_channel and (x ->> 'branch_id')::int = 5 $$;
select tests.login_as('00000000-0000-4000-8000-000000000002');
create temp table r as select public.channel_performance((select today - 40 from k), (select today from k), 5::smallint) as d;
grant select on r to authenticated;

select is((select (d ->> 'mature')::boolean::text || ' ' || (d ->> 'mature_from') from r),
          'true ' || (select (today - 10)::text from k), 'H2: madura 30 días después de capture_task_since()');
select is((select d ->> 'from' from r), (select (today - 40)::text from k), 'RF-01: el período empieza en since (o después)');

-- Volantes: tareas A y E (F queda antes de since).
select is((select (pg_temp.row_of(d, 'Volantes') ->> 'tasks')::int from r), 2, 'RF-01: Volantes, 2 tareas en el período');
select is((select (pg_temp.row_of(d, 'Volantes') ->> 'person_shifts')::numeric from r), 2.50,
  'D1: turnos = 0,5 (auxiliar con 2 tareas) + 1 (volantera) + 1 (E)');
select is((select (pg_temp.row_of(d, 'Volantes') ->> 'goal') || '/' || (pg_temp.row_of(d, 'Volantes') ->> 'result') from r), '20/15',
  'RF-01: meta y resultado de las tareas');
select is((select (pg_temp.row_of(d, 'Volantes') ->> 'captures')::int from r), 4, 'RF-01: 4 captados (la de antes de since no cuenta)');
select is((select (pg_temp.row_of(d, 'Volantes') ->> 'sales')::int from r), 2, 'D3: 2 ventas (la de 34 días no cuenta)');
select is((select (pg_temp.row_of(d, 'Volantes') ->> 'maturing')::int from r), 1, 'RF-01: 1 madurando (la de hace 3 días sin venta)');
select is((select (pg_temp.row_of(d, 'Volantes') ->> 'median_days_to_sale')::numeric from r), 3.5, 'RF-01: mediana de días a venta (2 y 5)');
select is((select pg_temp.row_of(d, 'Volantes') ->> 'last_used' from r), (select (today - 3)::text from k), 'RF-01: última vez');
select is((select (pg_temp.row_of(d, 'Volantes') ->> 'uses_recent') || '/' || (pg_temp.row_of(d, 'Volantes') ->> 'uses_previous') from r),
  '1/0', 'RF-01: usos últimas 2 semanas / 2 anteriores');

select is((select jsonb_build_object('person_shifts', round((pg_temp.row_of(d, 'Llamadas') ->> 'person_shifts')::numeric, 2),
                                     'captures', (pg_temp.row_of(d, 'Llamadas') ->> 'captures')::int,
                                     'sales', (pg_temp.row_of(d, 'Llamadas') ->> 'sales')::int) from r),
          '{"person_shifts": 0.83, "captures": 1, "sales": 0}'::jsonb, 'D1: Llamadas, medio turno + un tercio (0,83), 1 captado, 0 ventas');
select is((select (pg_temp.row_of(d, 'RRSS-Mensajería') ->> 'person_shifts')::numeric from r), 0.6667,
  'Corrección 3: dos tercios de turno = 0,6667 (4 decimales; la pantalla redondea al mostrar)');
select is((select jsonb_build_object('captures', (pg_temp.row_of(d, 'Activación') ->> 'captures')::int,
                                     'last_used', pg_temp.row_of(d, 'Activación') ->> 'last_used',
                                     'uses_previous', (pg_temp.row_of(d, 'Activación') ->> 'uses_previous')::int,
                                     'result', (pg_temp.row_of(d, 'Activación') ->> 'result')::int) from r),
          jsonb_build_object('captures', 1, 'last_used', (select (today - 20)::text from k), 'uses_previous', 1, 'result', 4),
          'RF-01: Activación con su captado de hace 20 días');
select is((select (pg_temp.row_of(d, 'Activación') ->> 'maturing')::int from r), 0,
  'Corrección 1: sin venta y con más de 14 días ya no está «madurando»');

-- Período más corto: solo lo de hace 3 días.
select is((select (pg_temp.row_of(public.channel_performance((select today - 10 from k), (select today from k), 5::smallint), 'Volantes')
          - 'branch_id' - 'branch_name' - 'strategy' - 'channel_id' - 'channel' - 'subchannel_id' - 'subchannel' - 'person_shifts'
          - 'goal' - 'result' - 'median_days_to_sale' - 'last_used' - 'uses_recent' - 'uses_previous' - 'maturing')),
          '{"tasks": 1, "captures": 2, "sales": 1}'::jsonb, 'RF-01: el período filtra tareas y captados');
select is((select sum((x ->> 'captures')::int)::int from r, jsonb_array_elements(d -> 'rows') x where (x ->> 'branch_id')::int = 5), 6,
  'D2: lo de antes de since no aparece en ninguna fila');

-- Permisos.
select tests.login_as('00000000-0000-4000-8000-000000000005');
select ok((select bool_and((x ->> 'branch_id')::int = 5) and count(*) > 0
           from jsonb_array_elements(public.channel_performance((select today - 40 from k), (select today from k)) -> 'rows') x),
  'H5: el supervisor ve su sucursal');
select throws_ok($$ select public.channel_performance((select today - 40 from k), (select today from k), 7::smallint) $$,
  'P0001', 'forbidden', 'H5: el supervisor no ve otra sucursal');
select tests.login_as('00000000-0000-4000-8000-000000000006');
select throws_ok($$ select public.channel_performance((select today - 40 from k), (select today from k)) $$,
  'P0001', 'forbidden', 'H5: la volantera no ve el tablero');
select tests.login_as('00000000-0000-4000-8000-000000000003');
select ok((select bool_and((x ->> 'branch_id')::int = 5)
           from jsonb_array_elements(public.channel_performance((select today - 40 from k), (select today from k)) -> 'rows') x),
  'H5: la encargada solo su sucursal');
select throws_ok($$ select public.channel_performance((select today from k), (select today - 1 from k)) $$,
  'P0001', 'invalid_input', 'RF-01: rango al revés');

-- Antes de la madurez.
reset role;
create or replace function public.capture_task_since() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'America/La_Paz')::date - 5 $$;
select tests.login_as('00000000-0000-4000-8000-000000000002');
select is((public.channel_performance((select today - 40 from k), (select today from k), 5::smallint) ->> 'mature')::boolean, false,
  'H2: con la atribución recién empezada, todavía madurando');

select * from finish();
rollback;
