begin;
select plan(20);
-- Spec 056 (D7): sin la marca «lista de llamadas», Llamadas pide la meta como antes; la transacción se deshace.
update public.org_channels set uses_call_list = false;
update public.org_subchannels set uses_call_list = false;

-- Tarea 054 · La hora de inicio corresponde al turno: mañana 05:00–17:59, tarde desde las 12:00.
-- Red de seguridad en org_upsert (org_save y org_save_many) para quien guarde con la app vieja (a. m./p. m.).
-- Usuarios del seed: 3 enc.verdolago (5), 4 aux.verdolago (5), 9 jefe.ventas (5 y 7).
delete from public.org_assignments where branch_id = 5;
delete from public.profile_permissions where profile_id = '00000000-0000-4000-8000-000000000003';

create temp table k as
select (now() at time zone 'America/La_Paz')::date + 27 as d,
       (now() at time zone 'America/La_Paz')::date + 28 as d2,
       (select id from public.org_strategies where name = 'Tienda') as tienda,
       (select id from public.org_channels where name = 'Llamadas') as llamadas,
       (select id from public.org_subchannels where name = 'Llamadas a clientes de pedidos') as pedidos,
       (select id from public.org_subchannels where name = 'Llamadas a clientes de convenio') as convenio;
grant select on k to authenticated;
create temp table ids (name text, id uuid);
grant all on ids to authenticated;

-- Base: aux, Tienda › Llamadas › pedidos, meta 10. Se cambian turno y horario con extra.
create function pg_temp.p(extra jsonb default '{}') returns jsonb
language sql as $$
  select jsonb_build_object('branch_id', 5, 'work_date', (select d from k), 'shift', 'afternoon',
    'start_time', '18:00', 'end_time', '18:30', 'profile_id', '00000000-0000-4000-8000-000000000004',
    'strategy_id', (select tienda from k), 'channel_id', (select llamadas from k),
    'subchannel_id', (select pedidos from k), 'goal', 10) || extra
$$;
grant execute on function pg_temp.p(jsonb) to authenticated;
-- 'ok' o el mensaje del error.
create function pg_temp.try(q text) returns text
language plpgsql as $$
begin
  execute q;
  return 'ok';
exception when others then
  return sqlerrm;
end $$;
grant execute on function pg_temp.try(text) to authenticated;
create function pg_temp.save(extra jsonb) returns text
language sql as $$ select pg_temp.try(format('select public.org_save(%L)', pg_temp.p(extra))) $$;
grant execute on function pg_temp.save(jsonb) to authenticated;
-- Filas del aux en un día, turno e inicio.
create function pg_temp.n(p_day date, p_shift text, p_start time) returns int
language sql security definer as $$
  select count(*)::int from public.org_assignments
  where branch_id = 5 and work_date = p_day and profile_id = '00000000-0000-4000-8000-000000000004'
    and shift::text = p_shift and start_time = p_start
$$;
grant execute on function pg_temp.n(date, text, time) to authenticated;
-- Meta e inicio de la tarea vieja (la tabla solo se lee por RPC).
create function pg_temp.old_goal() returns int
language sql security definer as $$
  select goal::int from public.org_assignments where id = (select id from ids where name = 'old') $$;
grant execute on function pg_temp.old_goal() to authenticated;
create function pg_temp.old_start() returns time
language sql security definer as $$
  select start_time from public.org_assignments where id = (select id from ids where name = 'old') $$;
grant execute on function pg_temp.old_start() to authenticated;

select tests.login_as('00000000-0000-4000-8000-000000000009');

-- C8 · Turno tarde: desde las 12:00 ----------------------------------------------------------------------------------
select is(pg_temp.save('{"start_time": "06:00", "end_time": "06:30"}'), 'shift_time', 'C8: tarde a las 06:00 se rechaza');
select is(pg_temp.n((select d from k), 'afternoon', '06:00'), 0, 'C8: no se guardó nada');
select is(pg_temp.save('{"start_time": "11:30", "end_time": "12:00"}'), 'shift_time', 'C8: tarde a las 11:30 se rechaza');
select is(pg_temp.save('{"start_time": "12:00", "end_time": "12:30"}'), 'ok', 'C8: tarde a las 12:00 se guarda');
select is(pg_temp.save('{"start_time": "18:00", "end_time": "18:30"}'), 'ok', 'C8: tarde a las 18:00 se guarda');

-- C8 · Turno mañana: 05:00–17:59 --------------------------------------------------------------------------------------
select is(pg_temp.save('{"shift": "morning", "start_time": "04:30", "end_time": "05:00"}'), 'shift_time',
  'C8: mañana a las 04:30 se rechaza');
select is(pg_temp.save('{"shift": "morning", "start_time": "05:00", "end_time": "05:30"}'), 'ok',
  'C8: mañana a las 05:00 se guarda');
select is(pg_temp.save('{"shift": "morning", "start_time": "17:30", "end_time": "18:00"}'), 'ok',
  'C8: mañana a las 17:30 se guarda (supervisores)');
select is(pg_temp.save('{"shift": "morning", "start_time": "18:00", "end_time": "18:30", "subchannel_id": null}'
    ::jsonb || jsonb_build_object('subchannel_id', (select convenio from k))), 'shift_time',
  'C8: mañana a las 18:00 se rechaza');

-- C8 · Carga múltiple ------------------------------------------------------------------------------------------------
select is(pg_temp.try(format('select public.org_save_many(%L)',
  pg_temp.p(jsonb_build_object('start_time', '07:00', 'end_time', '07:30', 'subchannel_id', null, 'items', jsonb_build_array(
    jsonb_build_object('subchannel_id', (select pedidos from k), 'goal', 5),
    jsonb_build_object('subchannel_id', (select convenio from k), 'goal', 5)))))),
  'shift_time', 'C8: carga múltiple de tarde a las 07:00 se rechaza');
select is(pg_temp.n((select d from k), 'afternoon', '07:00'), 0, 'C8: no quedó ninguno de sus subcanales');

-- C9 · Tarea vieja mal cargada (tarde a las 06:00, como en producción) ---------------------------------------------
reset role;
insert into public.org_assignments (branch_id, work_date, shift, start_time, end_time, profile_id, strategy_id,
  channel_id, subchannel_id, goal, created_by, updated_by)
select 5, d2, 'afternoon', '06:00', '06:30', '00000000-0000-4000-8000-000000000004', tienda, llamadas, convenio, 10,
  '00000000-0000-4000-8000-000000000009', '00000000-0000-4000-8000-000000000009'
from k;
insert into ids select 'old', id from public.org_assignments
where branch_id = 5 and work_date = (select d2 from k) and start_time = '06:00';
select tests.login_as('00000000-0000-4000-8000-000000000009');

select is(pg_temp.save(jsonb_build_object('id', (select id from ids where name = 'old'), 'work_date', (select d2 from k),
    'subchannel_id', (select convenio from k), 'start_time', '06:00', 'end_time', '06:30', 'goal', 12)),
  'shift_time', 'C9: cambiar solo la meta de una tarea vieja mal cargada se rechaza');
select is(pg_temp.old_goal(), 10,
  'C9: la meta no cambió');
select is(pg_temp.save(jsonb_build_object('id', (select id from ids where name = 'old'), 'work_date', (select d2 from k),
    'subchannel_id', (select convenio from k), 'start_time', '18:00', 'end_time', '18:30', 'goal', 12)),
  'ok', 'C9: con la hora corregida a 18:00 se guarda');
select is(pg_temp.old_start(), '18:00'::time, 'C9: quedó a las 18:00');

-- C10 · Copiar día copia tal cual las tareas viejas mal cargadas -----------------------------------------------------
reset role;
update public.org_assignments set start_time = '06:00', end_time = '06:30'
where id = (select id from ids where name = 'old');
select tests.login_as('00000000-0000-4000-8000-000000000009');
select is((public.org_copy_day_v2(5::smallint, (select d2 from k), (select d2 from k) + 1) ->> 'copied')::int, 1,
  'C10: la copia no se bloquea');
select is(pg_temp.n((select d2 from k) + 1, 'afternoon', '06:00'), 1, 'C10: la tarea vieja se copió igual');

-- C11 · Permisos: la regla nueva no abre ni cierra accesos ----------------------------------------------------------
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.save('{"start_time": "19:00", "end_time": "19:30"}'), 'forbidden',
  'C11: encargada sin «Planificar» con hora válida → forbidden');
select is(pg_temp.save('{"start_time": "06:00", "end_time": "06:30"}'), 'forbidden',
  'C11: encargada sin «Planificar» con hora inválida → forbidden (no shift_time)');
select is(pg_temp.n((select d from k), 'afternoon', '19:00'), 0, 'C11: no se guardó nada');

select * from finish();
rollback;
