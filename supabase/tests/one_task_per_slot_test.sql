begin;
select plan(36);
-- Spec 056 (D7): sin la marca «lista de llamadas», Llamadas pide la meta como antes; la transacción se deshace.
update public.org_channels set uses_call_list = false;
update public.org_subchannels set uses_call_list = false;
-- Spec 053: esta prueba usa a la encargada y al supervisor como planificadores; con «Planificar», todo como antes.
insert into public.profile_permissions (profile_id, permission) values
  ('00000000-0000-4000-8000-000000000003', 'plan'), ('00000000-0000-4000-8000-000000000005', 'plan'),
  ('00000000-0000-4000-8000-000000000007', 'plan')
  on conflict do nothing;
-- Spec 032: sin resultados pendientes heredados de otras corridas (la transacción se deshace al final).
delete from public.org_assignments where branch_id = 5;

-- Spec 051: una tarea por horario (20261207000300_one_task_per_slot.sql).
-- Tarea = misma sucursal, día, persona, turno, inicio y fin. Dos tareas de una persona no se cruzan; contiguas sí.
-- Usuarios del seed: 3 enc.verdolago (5), 4 aux.verdolago (5), 5 sup.verdolago (5).
create temp table k as
select (now() at time zone 'America/La_Paz')::date + 23 as d,
       (now() at time zone 'America/La_Paz')::date + 24 as d2,
       (now() at time zone 'America/La_Paz')::date + 25 as d3,
       (now() at time zone 'America/La_Paz')::date + 26 as d4,
       (select id from public.org_strategies where name = 'Tienda') as tienda,
       (select id from public.org_channels where name = 'Llamadas') as llamadas,
       (select id from public.org_subchannels where name = 'Llamadas a clientes de pedidos') as pedidos,
       (select id from public.org_subchannels where name = 'Llamadas a clientes de convenio') as convenio,
       (select id from public.org_channels where name = 'Creación de contenido') as creacion,
       (select id from public.org_channels where name = 'Atención en tienda y venta') as atencion;
grant select on k to authenticated;
create temp table ids (name text, id uuid);
grant all on ids to authenticated;

-- Base: aux 09:00–12:00 mañana, Llamadas › pedidos, meta 10.
create function pg_temp.p(extra jsonb default '{}') returns jsonb
language sql as $$
  select jsonb_build_object('branch_id', 5, 'work_date', (select d from k), 'shift', 'morning',
    'start_time', '09:00', 'end_time', '12:00', 'profile_id', '00000000-0000-4000-8000-000000000004',
    'strategy_id', (select tienda from k), 'channel_id', (select llamadas from k),
    'subchannel_id', (select pedidos from k), 'goal', 10) || extra
$$;
grant execute on function pg_temp.p(jsonb) to authenticated;
-- Otro canal sin subcanal ni meta.
create function pg_temp.c(ch text, extra jsonb default '{}') returns jsonb
language sql as $$
  select pg_temp.p(jsonb_build_object('channel_id', (select case ch when 'atencion' then atencion else creacion end from k),
    'subchannel_id', null, 'goal', null)) || extra
$$;
grant execute on function pg_temp.c(text, jsonb) to authenticated;
-- Filas del aux en un horario.
create function pg_temp.n(p_day date, p_shift text, p_start time, p_end time,
  p_profile uuid default '00000000-0000-4000-8000-000000000004') returns int
language sql security definer as $$
  select count(*)::int from public.org_assignments
  where branch_id = 5 and work_date = p_day and profile_id = p_profile and shift::text = p_shift
    and start_time = p_start and end_time = p_end
$$;
grant execute on function pg_temp.n(date, text, time, time, uuid) to authenticated;

select ok(coalesce((select not has_function_privilege('authenticated', p.oid, 'execute') from pg_proc p
  where p.oid = to_regprocedure('public.org_slot_clash(smallint, date, uuid, public.shift, time, time, uuid[])')), false),
  'org_slot_clash existe y es interna');

select tests.login_as('00000000-0000-4000-8000-000000000003');

-- H1 · La base no deja cruzar tareas -------------------------------------------------------------------------------
select lives_ok(format($$ insert into ids select 'a1', public.org_save(%L) $$, pg_temp.p()), 'H1: tarea 09–12 se guarda');
select throws_ok(format($$ select public.org_save(%L) $$, pg_temp.c('creacion', '{"start_time": "10:00", "end_time": "11:00"}')),
  'P0001', 'schedule_overlap', 'H1.1: 10–11 se cruza con 09–12');
select lives_ok(format($$ insert into ids select 'c1', public.org_save(%L) $$,
  pg_temp.c('creacion', '{"start_time": "12:00", "end_time": "13:00"}')), 'H1.2: 12–13 es contigua y se guarda');
select lives_ok(format($$ insert into ids select 'a2', public.org_save(%L) $$, pg_temp.c('creacion')),
  'H1.3: mismo horario con otro canal se suma a la tarea');
select throws_ok(format($$ select public.org_save(%L) $$,
  pg_temp.p(jsonb_build_object('shift', 'afternoon', 'start_time', '12:00', 'end_time', '13:00',
    'subchannel_id', (select convenio from k)))),
  'P0001', 'schedule_overlap', 'H1.4: mismo inicio y fin con otro turno se cruza');
select lives_ok(format($$ select public.org_save(%L) $$,
  pg_temp.c('creacion', '{"start_time": "10:00", "end_time": "11:00", "profile_id": "00000000-0000-4000-8000-000000000005"}')),
  'H1.5: otra persona en 10–11 se guarda');
select throws_ok(format($$ select public.org_save_many(%L) $$,
  pg_temp.p(jsonb_build_object('start_time', '11:00', 'end_time', '12:30', 'subchannel_id', null, 'items', jsonb_build_array(
    jsonb_build_object('subchannel_id', (select pedidos from k), 'goal', 5),
    jsonb_build_object('subchannel_id', (select convenio from k), 'goal', 5))))),
  'P0001', 'schedule_overlap', 'H1.6: carga múltiple que se cruza se rechaza');
select is(pg_temp.n((select d from k), 'morning', '11:00', '12:30'), 0, 'H1.6: no quedó ninguno de sus subcanales');
select lives_ok(format($$ insert into ids select 'a3', unnest(public.org_save_many(%L)) $$,
  pg_temp.p(jsonb_build_object('subchannel_id', null, 'items', jsonb_build_array(
    jsonb_build_object('subchannel_id', (select convenio from k), 'goal', 5))))),
  'H1.3: carga múltiple en el mismo horario se suma a la tarea');
select is(pg_temp.n((select d from k), 'morning', '09:00', '12:00'), 3, 'la tarea 09–12 tiene 3 subcanales');
select throws_ok(format($$ select public.org_save(%L) $$, pg_temp.p('{"goal": 7}')),
  'P0001', 'duplicate_assignment', 'H1.7: el mismo subcanal dos veces en la tarea sigue siendo duplicado');

-- H2 · Cambiar el horario mueve la tarea entera -------------------------------------------------------------------
select lives_ok(format($$ select public.org_save(%L) $$,
  pg_temp.p(jsonb_build_object('id', (select id from ids where name = 'a1'), 'shift', 'afternoon',
    'start_time', '14:00', 'end_time', '16:00'))),
  'H2.1: cambiar el horario de un subcanal se guarda');
select is(pg_temp.n((select d from k), 'afternoon', '14:00', '16:00'), 3, 'H2.1: los 3 subcanales pasaron a 14–16 tarde');
select is(pg_temp.n((select d from k), 'morning', '09:00', '12:00'), 0, 'H2.1: no queda nada en 09–12');
reset role;
select is((select array_agg(goal order by goal nulls last) from public.org_assignments
           where id in (select id from ids where name in ('a1', 'a2', 'a3'))), array[5, 10, null]::smallint[],
  'H2.1: cada subcanal conserva su meta');
select tests.login_as('00000000-0000-4000-8000-000000000003');
select throws_ok(format($$ select public.org_save(%L) $$,
  pg_temp.c('creacion', jsonb_build_object('id', (select id from ids where name = 'a2'), 'shift', 'morning',
    'start_time', '12:30', 'end_time', '14:30'))),
  'P0001', 'schedule_overlap', 'H2.3: mover la tarea encima de 12–13 se rechaza');
select is(pg_temp.n((select d from k), 'afternoon', '14:00', '16:00'), 3, 'H2.3: no se movió ninguno');

-- H2.4 · Unirse con otra tarea al mover.
select lives_ok(format($$ insert into ids select 'm', public.org_save(%L) $$,
  pg_temp.p(jsonb_build_object('shift', 'afternoon', 'start_time', '17:00', 'end_time', '18:00',
    'subchannel_id', (select convenio from k)))), 'tarea 17–18 con convenio');
select throws_ok(format($$ select public.org_save(%L) $$,
  pg_temp.p(jsonb_build_object('id', (select id from ids where name = 'm'), 'shift', 'afternoon',
    'start_time', '14:00', 'end_time', '16:00', 'subchannel_id', (select convenio from k)))),
  'P0001', 'duplicate_assignment', 'H2.4: unir dos tareas con el mismo subcanal es duplicado');
select lives_ok(format($$ insert into ids select 'at', public.org_save(%L) $$,
  pg_temp.c('atencion', '{"shift": "afternoon", "start_time": "18:00", "end_time": "19:00"}')), 'tarea 18–19 Atención');
select lives_ok(format($$ select public.org_save(%L) $$,
  pg_temp.c('atencion', jsonb_build_object('id', (select id from ids where name = 'at'), 'shift', 'afternoon',
    'start_time', '14:00', 'end_time', '16:00'))),
  'H2.4: mover al horario exacto de otra tarea las une');
select is(pg_temp.n((select d from k), 'afternoon', '14:00', '16:00'), 4, 'H2.4: la tarea 14–16 tiene 4 subcanales');

-- H2.2 · Cambiar la persona mueve la tarea; si se cruza con la nueva persona, no.
select lives_ok(format($$ select public.org_save(%L) $$,
  pg_temp.c('creacion', jsonb_build_object('id', (select id from ids where name = 'c1'), 'start_time', '12:00',
    'end_time', '13:00', 'profile_id', '00000000-0000-4000-8000-000000000005'))),
  'H2.2: pasar 12–13 al supervisor se guarda');
select is(pg_temp.n((select d from k), 'morning', '12:00', '13:00', '00000000-0000-4000-8000-000000000005'), 1,
  'H2.2: el supervisor tiene la tarea 12–13');
select lives_ok(format($$ select public.org_save(%L) $$,
  pg_temp.c('creacion', '{"profile_id": "00000000-0000-4000-8000-000000000003", "shift": "afternoon", "start_time": "15:00", "end_time": "15:30"}')),
  'la encargada tiene 15:00–15:30');
select throws_ok(format($$ select public.org_save(%L) $$,
  pg_temp.p(jsonb_build_object('id', (select id from ids where name = 'a1'), 'shift', 'afternoon',
    'start_time', '14:00', 'end_time', '16:00', 'profile_id', '00000000-0000-4000-8000-000000000003'))),
  'P0001', 'schedule_overlap', 'H2.2: pasar la tarea a quien tiene un cruce se rechaza');
select is(pg_temp.n((select d from k), 'afternoon', '14:00', '16:00'), 4, 'H2.2: la tarea sigue entera con el aux');

-- H3 · Cruces viejos ---------------------------------------------------------------------------------------------
reset role;
with x as (
  insert into public.org_assignments (branch_id, work_date, shift, start_time, end_time, profile_id, strategy_id, channel_id)
  select 5, k.d, 'morning', v.s, v.e, '00000000-0000-4000-8000-000000000004', k.tienda,
    case v.chn when 'atencion' then k.atencion else k.creacion end
  from k cross join (values ('07:00'::time, '08:30'::time, 'creacion'), ('08:00', '08:30', 'atencion')) v(s, e, chn)
  returning id, start_time)
insert into ids select case when start_time = '07:00' then 'L1' else 'L2' end, id from x;
select tests.login_as('00000000-0000-4000-8000-000000000003');
select lives_ok(format($$ select public.org_save(%L) $$,
  pg_temp.c('atencion', jsonb_build_object('id', (select id from ids where name = 'L2'), 'start_time', '08:00',
    'end_time', '08:30', 'notes', 'sin cambiar horario'))),
  'H2.5: editar sin cambiar horario no revisa cruces viejos');
select lives_ok(format($$ select public.org_save(%L) $$, pg_temp.p('{"start_time": "07:00", "end_time": "08:30"}')),
  'H3.2: sumarse a una tarea con cruce viejo se guarda');
select lives_ok(format($$ select public.org_save(%L) $$,
  pg_temp.c('atencion', jsonb_build_object('id', (select id from ids where name = 'L2'), 'start_time', '08:30',
    'end_time', '09:00'))),
  'H3.3: mover la tarea que se cruzaba a un horario libre se guarda');

-- H6 · Copiar un día ---------------------------------------------------------------------------------------------
-- Origen d2: T1 09–12 (pedidos + convenio), T2 10–11 Atención (cruce viejo), T3 13–14 Creación.
reset role;
insert into public.org_assignments (branch_id, work_date, shift, start_time, end_time, profile_id, strategy_id,
  channel_id, subchannel_id, goal, created_at)
select 5, d2, 'morning', v.s, v.e, '00000000-0000-4000-8000-000000000004', tienda, v.ch, v.sub, v.g, now() + v.o
from k cross join lateral (values
  ('09:00'::time, '12:00'::time, k.llamadas, k.pedidos, 10, interval '1 s'),
  ('09:00', '12:00', k.llamadas, k.convenio, 5, interval '2 s'),
  ('10:00', '11:00', k.atencion, null::smallint, null::int, interval '0 s'),
  ('13:00', '14:00', k.creacion, null, null, interval '3 s')) v(s, e, ch, sub, g, o);
select tests.login_as('00000000-0000-4000-8000-000000000003');
select lives_ok(format($$ select public.org_save(%L) $$,
  pg_temp.c('creacion', jsonb_build_object('work_date', (select d3 from k), 'start_time', '10:00', 'end_time', '11:00'))),
  'destino d3: tarea 10–11');
select is(public.org_copy_day_v2(5::smallint, (select d2 from k), (select d3 from k)),
  '{"copied": 2, "skipped": 0, "overlap": 2, "notes_filled": 0, "paused": 0, "paused_names": []}'::jsonb,
  'H6.1: T1 se cruza (2 no se copian), T2 se suma a 10–11, T3 se copia');
select is(pg_temp.n((select d3 from k), 'morning', '09:00', '12:00'), 0, 'H6.1: no se copió ningún subcanal de T1');
select is(public.org_copy_day_v2(5::smallint, (select d2 from k), (select d4 from k)),
  '{"copied": 3, "skipped": 0, "overlap": 1, "notes_filled": 0, "paused": 0, "paused_names": []}'::jsonb,
  'H6.3: con el destino vacío se copia la que empieza primero y la otra cuenta como cruce');
select is(public.org_copy_day_v2(5::smallint, (select d2 from k), (select d4 from k)),
  '{"copied": 0, "skipped": 3, "overlap": 1, "notes_filled": 0, "paused": 0, "paused_names": []}'::jsonb, 'H6.2: copiar de nuevo salta las iguales');

select * from finish();
rollback;
