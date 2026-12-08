begin;
select plan(26);
-- Spec 056 (D7): sin la marca «lista de llamadas», Llamadas pide la meta como antes; la transacción se deshace.
update public.org_channels set uses_call_list = false;
update public.org_subchannels set uses_call_list = false;

-- Spec 042: cada cliente queda vinculado a la tarea de la Planificación de la que vino (assignment_id), elegida en el
-- celular y validada/completada por el servidor; alertas de calidad de datos (data_quality_alerts).
-- Usuarios del seed: 2 gerente, 3 enc.verdolago (5), 4 aux.verdolago (5), 5 sup.verdolago (5), 6 vol.verdolago (5).
delete from public.org_assignments where branch_id = 5;
delete from public.daily_sales where branch_id = 5;
-- Las alertas «sin tarea» cuentan desde hace 30 días, para no depender del día en que se corre.
create or replace function public.capture_task_since() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'America/La_Paz')::date - 30 $$;

create temp table k as
select (now() at time zone 'America/La_Paz')::date as today,
       (((now() at time zone 'America/La_Paz')::date + time '09:00') at time zone 'America/La_Paz') as morning_ts,
       (((now() at time zone 'America/La_Paz')::date + time '18:00') at time zone 'America/La_Paz') as afternoon_ts,
       (select id from public.org_strategies where name = 'Calle') as calle,
       (select id from public.org_strategies where name = 'Tienda') as tienda,
       (select id from public.org_channels where name = 'Volantes') as volantes,
       (select id from public.org_channels where name = 'Llamadas') as llamadas,
       (select id from public.org_channels where name = 'RRSS-Mensajería') as rrss,
       (select id from public.org_channels where name = 'Activación') as activacion,
       (select id from public.channels where name = 'Volanteo') as o_volanteo,
       (select id from public.channels where name = 'Messenger') as o_messenger,
       (select id from public.channels where name = 'Tienda') as o_tienda;
grant select on k to authenticated;
-- Lo que la auxiliar ya tenía sin tarea en el rango (datos locales de otras pruebas): la prueba suma sobre eso.
create temp table base_sin_tarea as
select count(*)::int as n from public.prospects p, k
where p.created_by = '00000000-0000-4000-8000-000000000004' and p.status = 'active' and p.assignment_id is null
  and (p.client_created_at at time zone 'America/La_Paz')::date between k.today - 1 and k.today;
grant select on base_sin_tarea to authenticated;

-- Tareas de hoy en Verdolago (insertadas directo: la Planificación no es lo que se prueba acá).
create temp table t (name text, id uuid);
grant select on t to authenticated;
with ins as (
  insert into public.org_assignments (branch_id, work_date, shift, profile_id, strategy_id, channel_id, flyer_ids)
  select 5, k.today, 'morning', '00000000-0000-4000-8000-000000000004', k.calle, k.volantes,
         array['00000000-0000-4000-8000-000000000006'::uuid] from k
  returning id)
insert into t select 'aux_volantes', id from ins;
with ins as (
  insert into public.org_assignments (branch_id, work_date, shift, profile_id, strategy_id, channel_id)
  select 5, k.today, 'morning', '00000000-0000-4000-8000-000000000004', k.tienda, k.llamadas from k returning id)
insert into t select 'aux_llamadas', id from ins;
with ins as (
  insert into public.org_assignments (branch_id, work_date, shift, profile_id, strategy_id, channel_id)
  select 5, k.today, 'afternoon', '00000000-0000-4000-8000-000000000004', k.tienda, k.rrss from k returning id)
insert into t select 'aux_rrss_tarde', id from ins;
with ins as (
  insert into public.org_assignments (branch_id, work_date, shift, profile_id, strategy_id, channel_id)
  select 5, k.today, 'morning', '00000000-0000-4000-8000-000000000005', k.calle, k.activacion from k returning id)
insert into t select 'sup_activacion', id from ins;
with ins as (
  insert into public.org_assignments (branch_id, work_date, shift, profile_id, strategy_id, channel_id)
  select 5, k.today - 1, 'morning', '00000000-0000-4000-8000-000000000004', k.tienda, k.llamadas from k returning id)
insert into t select 'aux_ayer', id from ins;

-- El personal de campo no ve captaciones (RLS): estas ayudas leen como dueño de la prueba.
create function pg_temp.task_of(p uuid) returns uuid language sql security definer set search_path = ''
as $$ select assignment_id from public.prospects where id = p $$;
create function pg_temp.saved(p uuid) returns boolean language sql security definer set search_path = ''
as $$ select exists (select 1 from public.prospects where id = p) $$;
grant execute on function pg_temp.task_of(uuid) to authenticated;
grant execute on function pg_temp.saved(uuid) to authenticated;
create function pg_temp.marked(p_from date, p_to date) returns int language sql security definer set search_path = ''
as $$ select count(*)::int from public.prospects p where p.branch_id = 5 and p.status = 'active'
        and (p.sold_at at time zone 'America/La_Paz')::date between p_from and p_to $$;
grant execute on function pg_temp.marked(date, date) to authenticated;

-- RF-07: alertas de calidad (rango: hoy, para tener datos de la prueba).
-- Ventas a mano 10 hoy; marcadas en clientes: las que tengan sold_at hoy en Verdolago.
insert into public.daily_sales (branch_id, day, shift, line, payment, units, created_by, updated_by)
select 5, k.today, 'morning', 'phones', 'credit', 10, '00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000003' from k;
-- Una tarea con meta de ayer sin resultado y otra con resultado.
insert into public.org_assignments (branch_id, work_date, shift, profile_id, strategy_id, channel_id, goal, result)
select 5, k.today - 1, 'afternoon'::public.shift, '00000000-0000-4000-8000-000000000004'::uuid, k.tienda, k.llamadas, 10, null::smallint from k
union all
select 5, k.today - 1, 'afternoon'::public.shift, '00000000-0000-4000-8000-000000000005'::uuid, k.calle, k.activacion, 10, 4 from k;


-- RF-01 / RF-02
select has_column('public', 'prospects', 'assignment_id', 'RF-01: prospects.assignment_id');
select ok(exists (select 1 from public.channel_org_map m join public.channels c on c.id = m.channel_id
                  join public.org_channels o on o.id = m.org_channel_id where c.name = 'Volanteo' and o.name = 'Volantes'),
          'RF-02: Volanteo ↔ Volantes cargado por nombre');

-- RF-04: mis tareas de hoy (dueña o volantera acompañante).
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(jsonb_array_length(public.my_tasks_today() -> 'tasks'), 3, 'RF-04: la auxiliar ve sus 3 tareas de hoy (no la de ayer)');
select is(public.my_tasks_today() #>> '{tasks,0,channel}', 'Volantes', 'RF-04: con el nombre del canal, mañana primero');
select tests.login_as('00000000-0000-4000-8000-000000000006');
select is(jsonb_array_length(public.my_tasks_today() -> 'tasks'), 1, 'RF-04: la volantera ve la tarea en la que acompaña');
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(jsonb_array_length(public.my_tasks_today() -> 'tasks'), 0, 'RF-04: la encargada sin tareas ve 0');

-- H1 / H5: una sola tarea → se vincula sola aunque el celular no mande nada.
select tests.login_as('00000000-0000-4000-8000-000000000006');
select public.submit_capture(jsonb_build_object('id', '01900000-0000-7000-8000-000000042001', 'full_name', 'Tarea Uno',
  'phone', '75042001', 'channel_id', (select o_volanteo from k), 'client_created_at', (select morning_ts from k)));
select is(pg_temp.task_of('01900000-0000-7000-8000-000000042001'),
          (select id from t where name = 'aux_volantes'), 'H1: volantera en una sola tarea → vinculada sola');

-- H2 / H5.1: la tarea elegida en el celular se guarda.
select tests.login_as('00000000-0000-4000-8000-000000000004');
select public.submit_capture(jsonb_build_object('id', '01900000-0000-7000-8000-000000042002', 'full_name', 'Tarea Dos',
  'phone', '75042002', 'channel_id', (select o_volanteo from k), 'client_created_at', (select morning_ts from k),
  'assignment_id', (select id from t where name = 'aux_llamadas')));
select is(pg_temp.task_of('01900000-0000-7000-8000-000000042002'),
          (select id from t where name = 'aux_llamadas'), 'H5.1: se respeta la tarea elegida (Llamadas aunque el origen sea Volanteo)');

-- H5.2: varias tareas y sin elección → la que corresponde al origen.
select public.submit_capture(jsonb_build_object('id', '01900000-0000-7000-8000-000000042003', 'full_name', 'Tarea Tres',
  'phone', '75042003', 'channel_id', (select o_volanteo from k), 'client_created_at', (select morning_ts from k)));
select is(pg_temp.task_of('01900000-0000-7000-8000-000000042003'),
          (select id from t where name = 'aux_volantes'), 'H5.2: varias tareas, origen Volanteo → Volantes');

-- H5.2: varias tareas y el origen no corresponde a ninguna → null.
select public.submit_capture(jsonb_build_object('id', '01900000-0000-7000-8000-000000042004', 'full_name', 'Tarea Cuatro',
  'phone', '75042004', 'channel_id', (select o_tienda from k), 'client_created_at', (select morning_ts from k)));
select is(pg_temp.task_of('01900000-0000-7000-8000-000000042004'), null::uuid,
  'H5.2: varias tareas sin correspondencia → sin tarea');

-- RF-06 / D2: «Ninguna de estas» (no_task) se respeta aunque el origen corresponda a una tarea.
select public.submit_capture(jsonb_build_object('id', '01900000-0000-7000-8000-000000042011', 'full_name', 'Tarea Once',
  'phone', '75042011', 'channel_id', (select o_volanteo from k), 'client_created_at', (select morning_ts from k), 'no_task', true));
select is(pg_temp.task_of('01900000-0000-7000-8000-000000042011'), null::uuid, 'D2: «Ninguna de estas» queda sin tarea aunque el origen sea Volanteo');

-- H5.1: tareas no válidas se ignoran (de otra persona, de ayer, mal formada) y la captación igual entra.
select public.submit_capture(jsonb_build_object('id', '01900000-0000-7000-8000-000000042005', 'full_name', 'Tarea Cinco',
  'phone', '75042005', 'channel_id', (select o_tienda from k), 'client_created_at', (select morning_ts from k),
  'assignment_id', (select id from t where name = 'sup_activacion')));
select is(pg_temp.task_of('01900000-0000-7000-8000-000000042005'), null::uuid,
  'H5.1: la tarea de otra persona no se acepta');
select public.submit_capture(jsonb_build_object('id', '01900000-0000-7000-8000-000000042006', 'full_name', 'Tarea Seis',
  'phone', '75042006', 'channel_id', (select o_tienda from k), 'client_created_at', (select morning_ts from k),
  'assignment_id', (select id from t where name = 'aux_ayer')));
select is(pg_temp.task_of('01900000-0000-7000-8000-000000042006'), null::uuid,
  'H5.1: la tarea de otro día no se acepta');
select lives_ok($$ select public.submit_capture(jsonb_build_object('id', '01900000-0000-7000-8000-000000042007',
  'full_name', 'Tarea Siete', 'phone', '75042007', 'client_created_at', (select morning_ts from k), 'assignment_id', 'no-es-uuid')) $$,
  'RF-06: un assignment_id mal formado no rompe la captación');
select ok(pg_temp.saved('01900000-0000-7000-8000-000000042007'), 'RF-06: y la captación queda guardada');

-- H3.1: tarde, una sola tarea en la tarde → esa.
select public.submit_capture(jsonb_build_object('id', '01900000-0000-7000-8000-000000042008', 'full_name', 'Tarea Ocho',
  'phone', '75042008', 'channel_id', (select o_messenger from k), 'client_created_at', (select afternoon_ts from k)));
select is(pg_temp.task_of('01900000-0000-7000-8000-000000042008'),
          (select id from t where name = 'aux_rrss_tarde'), 'H3.1: en la tarde, su única tarea de la tarde');

-- H3.1: sin tarea en el turno → las del día (el supervisor solo tiene una tarea a la mañana).
select tests.login_as('00000000-0000-4000-8000-000000000005');
select public.submit_capture(jsonb_build_object('id', '01900000-0000-7000-8000-000000042009', 'full_name', 'Tarea Nueve',
  'phone', '75042009', 'client_created_at', (select afternoon_ts from k)));
select is(pg_temp.task_of('01900000-0000-7000-8000-000000042009'),
          (select id from t where name = 'sup_activacion'), 'H3.1: sin tarea en la tarde → su tarea de la mañana');

-- H3.2: sin tareas en el día → sin tarea.
select tests.login_as('00000000-0000-4000-8000-000000000003');
select public.submit_capture(jsonb_build_object('id', '01900000-0000-7000-8000-000000042010', 'full_name', 'Tarea Diez',
  'phone', '75042010', 'client_created_at', (select morning_ts from k)));
select is(pg_temp.task_of('01900000-0000-7000-8000-000000042010'), null::uuid,
  'H3.2: encargada sin tareas → sin tarea');

-- Idempotencia: reenviar el mismo id con otra tarea no cambia nada.
select tests.login_as('00000000-0000-4000-8000-000000000004');
select public.submit_capture(jsonb_build_object('id', '01900000-0000-7000-8000-000000042003', 'full_name', 'Tarea Tres',
  'phone', '75042003', 'client_created_at', (select morning_ts from k), 'assignment_id', (select id from t where name = 'aux_llamadas')));
select is(pg_temp.task_of('01900000-0000-7000-8000-000000042003'),
          (select id from t where name = 'aux_volantes'), 'RF-06: reenviar no cambia la tarea guardada');

-- RF-07: alertas de calidad (rango: ayer y hoy; datos cargados al principio).
select tests.login_as('00000000-0000-4000-8000-000000000003');
create temp table qa as
select x from jsonb_array_elements(public.data_quality_alerts((select today - 1 from k), (select today from k))) x;
grant select on qa to authenticated;
select is((select count(*)::int from qa), 1, 'RF-07: la encargada ve solo su sucursal');
select is((select (x ->> 'manual_sales')::int from qa), 10, 'RF-07: ventas cargadas a mano');
select is((select (x ->> 'marked_sales')::int from qa),
          (select pg_temp.marked(k.today - 1, k.today) from k),
          'RF-07: ventas marcadas en clientes del rango');
select is((select (x ->> 'tasks_with_goal')::int || '/' || (x ->> 'tasks_with_result')::int from qa), '2/1',
  'RF-07: tareas con meta antes de hoy y cuántas con resultado');
select is((select (e ->> 'captures')::int from qa, jsonb_array_elements(x -> 'without_task') e
           where e ->> 'profile_id' = '00000000-0000-4000-8000-000000000004'), (select n + 5 from base_sin_tarea),
  'RF-07: la auxiliar registró 5 sin tarea en el rango (Cuatro, Once, Cinco, Seis y Siete)');

select tests.login_as('00000000-0000-4000-8000-000000000006');
select throws_ok($$ select public.data_quality_alerts(current_date, current_date) $$, 'P0001', 'forbidden', 'RF-07: la volantera no ve alertas');
select tests.login_as('00000000-0000-4000-8000-000000000002');
select ok((select count(*) from jsonb_array_elements(public.data_quality_alerts((select today from k), (select today from k)))) > 1,
  'RF-07: el gerente ve todas las sucursales');

select * from finish();
rollback;
