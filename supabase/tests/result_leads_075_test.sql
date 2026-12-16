begin;
select plan(36);
-- Spec 075 · Supervisor y encargada registran el resultado de su sucursal (hoy y ayer), sin el permiso «Planificar».
-- Usuarios del seed: 2 gerente, 3 enc.verdolago (5), 4 aux.verdolago (5), 5 sup.verdolago (5), 6 vol.verdolago (5),
-- 7 enc.trinidad (7), 8 vol.trinidad (7), 9 jefe.ventas (5 y 7).
update public.org_channels set uses_call_list = false;
update public.org_subchannels set uses_call_list = false;
delete from public.org_assignments where branch_id in (5, 7);
delete from public.profile_permissions where profile_id in (
  '00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000007');
-- Las reglas de la spec 032 rigen desde hace 30 días, para que no dependa del día en que se corre.
create or replace function public.org_day_close_since() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'America/La_Paz')::date - 30 $$;

create temp table k as
select (now() at time zone 'America/La_Paz')::date as today,
       (select id from public.org_strategies where name = 'Tienda') as tienda,
       (select id from public.org_strategies where name = 'Calle') as calle,
       (select id from public.org_channels where name = 'Llamadas') as llamadas,
       (select id from public.org_channels where name = 'Activación') as activacion,
       (select id from public.org_subchannels where name = 'Llamadas a clientes de pedidos') as pedidos,
       (select id from public.org_subchannels where name = 'Activaciones en barrios') as barrios;
grant select on k to authenticated;
create temp table ids (name text, id uuid);
grant all on ids to authenticated;

create function pg_temp.try(q text) returns text
language plpgsql as $$
declare v_detail text;
begin
  execute q;
  return 'ok';
exception when others then
  get stacked diagnostics v_detail = pg_exception_detail;
  return sqlerrm || ':' || coalesce(v_detail, '');
end $$;
grant execute on function pg_temp.try(text) to authenticated;

create function pg_temp.id(p_name text) returns uuid
language sql as $$ select id from ids where name = p_name $$;
grant execute on function pg_temp.id(text) to authenticated;

-- Asignación que ya existía (sin sesión), con meta 20, en la sucursal y día (desplazamiento desde hoy) dados.
create function pg_temp.put(p_name text, p_branch int, p_offset int, p_start time, p_owner text) returns void
language sql as $$
  with x as (
    insert into public.org_assignments (branch_id, work_date, shift, start_time, end_time, profile_id, strategy_id,
      channel_id, subchannel_id, goal, created_by)
    values (p_branch, (select today from k) + p_offset, 'morning', p_start, p_start + interval '30 minutes',
      ('00000000-0000-4000-8000-00000000000' || p_owner)::uuid,
      (select tienda from k), (select llamadas from k), (select pedidos from k), 20,
      '00000000-0000-4000-8000-000000000009')
    returning id)
  insert into ids select p_name, x.id from x
$$;

-- org_report_result(id, result, share_result, done, notes).
create function pg_temp.report(p_name text, p_result int, p_notes text default null) returns text
language sql as $$
  select pg_temp.try(format('select public.org_report_result(%L::uuid, %s, null, null, %s)',
    pg_temp.id(p_name), p_result, coalesce(quote_literal(p_notes), 'null')))
$$;
grant execute on function pg_temp.report(text, int, text) to authenticated;

create function pg_temp.field(p_name text, p_field text) returns text
language sql security definer as $$
  select to_jsonb(a) ->> p_field from public.org_assignments a where a.id = (select id from ids where name = p_name)
$$;
grant execute on function pg_temp.field(text, text) to authenticated;

-- org_list de anteayer a mañana, en la sucursal pedida, para quien tiene la sesión.
create function pg_temp.list(p_branch int default 5) returns jsonb
language sql as $$
  select public.org_list((select today - 2 from k), (select today + 1 from k), array[p_branch]::smallint[])
$$;
grant execute on function pg_temp.list(int) to authenticated;
create function pg_temp.listed(p_name text, p_field text, p_branch int default 5) returns text
language sql as $$
  select r ->> p_field from jsonb_array_elements(pg_temp.list(p_branch) -> 'rows') r
  where r ->> 'id' = pg_temp.id(p_name)::text
$$;
grant execute on function pg_temp.listed(text, text, int) to authenticated;

create function pg_temp.payload() returns jsonb
language sql as $$
  select jsonb_build_object('branch_id', 5, 'work_date', (select today + 1 from k), 'shift', 'morning',
    'start_time', '15:00', 'end_time', '16:00', 'profile_id', '00000000-0000-4000-8000-000000000004',
    'strategy_id', (select calle from k), 'channel_id', (select activacion from k),
    'subchannel_id', (select barrios from k), 'place', 'Barrio 075', 'goal', 30)
$$;
grant execute on function pg_temp.payload() to authenticated;

select pg_temp.put('vol_today', 5, 0, '08:00', '6');
select pg_temp.put('vol_yday', 5, -1, '08:00', '6');
select pg_temp.put('aux_today', 5, 0, '09:00', '4');
select pg_temp.put('aux_yday', 5, -1, '09:00', '4');
select pg_temp.put('enc_today', 5, 0, '10:00', '3');
select pg_temp.put('sup_today', 5, 0, '11:00', '5');
select pg_temp.put('aux_2days', 5, -2, '09:00', '4');
select pg_temp.put('aux_tomorrow', 5, 1, '09:00', '4');
select pg_temp.put('jefe_fixed', 5, 0, '12:00', '4');
select pg_temp.put('vol7_today', 7, 0, '08:00', '8');

-- 1. Supervisor: resultado de la volantera de hoy -------------------------------------------------------------
select tests.login_as('00000000-0000-4000-8000-000000000005');
select is(pg_temp.listed('vol_today', 'can_set_result'), 'true', '1 org_list: el supervisor ve «Resultado» en la volantera de hoy');
select is(pg_temp.report('vol_today', 30, 'Folletos y afiches'), 'ok', '1 el supervisor registra el resultado de la volantera');
select tests.logout();
select is(pg_temp.field('vol_today', 'result'), '30', '1 queda el número');
select is(pg_temp.field('vol_today', 'result_notes'), 'Folletos y afiches', '1 queda el comentario');
select is(pg_temp.field('vol_today', 'result_by'), '00000000-0000-4000-8000-000000000005', '1 a nombre del supervisor');

-- 2. Ayer ------------------------------------------------------------------------------------------------------
select tests.login_as('00000000-0000-4000-8000-000000000005');
select is(pg_temp.listed('aux_yday', 'can_set_result'), 'true', '2 org_list: «Resultado» en una tarea de ayer');
select is(pg_temp.report('aux_yday', 12), 'ok', '2 el supervisor registra el resultado de ayer de la auxiliar');
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.report('vol_yday', 6), 'ok', '2 la encargada registra el resultado de ayer de la volantera');

-- 3. La encargada corrige lo que cargó la auxiliar; supervisor y encargada se corrigen entre sí ------------------
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(pg_temp.report('aux_today', 5), 'ok', '3 la auxiliar registra su resultado de hoy');
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.listed('aux_today', 'can_set_result'), 'true', '3 org_list: la encargada ve «Resultado» en la tarea de la auxiliar');
select is(pg_temp.report('aux_today', 7), 'ok', '3 la encargada corrige el resultado de la auxiliar');
select is(pg_temp.report('enc_today', 4), 'ok', '3 la encargada registra el suyo');
select tests.login_as('00000000-0000-4000-8000-000000000005');
select is(pg_temp.report('enc_today', 6), 'ok', '3 el supervisor corrige el de la encargada');
select tests.logout();
select is(pg_temp.field('aux_today', 'result'), '7', '3 queda la corrección');
select is(pg_temp.field('aux_today', 'result_by'), '00000000-0000-4000-8000-000000000003', '3 a nombre de la encargada');

-- 4. Después, la auxiliar sigue bloqueada --------------------------------------------------------------------
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(pg_temp.listed('aux_today', 'can_set_result'), 'false', '4 org_list: la auxiliar ya no ve «Resultado»');
select is(pg_temp.report('aux_today', 8), 'result_locked:', '4 la auxiliar ya no lo cambia');

-- 5. Permisos: fecha, sucursal, cuenta desactivada; lo corregido por jefatura -----------------------------------
select tests.login_as('00000000-0000-4000-8000-000000000005');
select is(pg_temp.listed('aux_2days', 'can_set_result'), 'false', '5 org_list: sin «Resultado» anteayer');
select is(pg_temp.report('aux_2days', 3), 'forbidden:', '5 el supervisor no registra anteayer');
select is(pg_temp.listed('aux_tomorrow', 'can_set_result'), 'false', '5 org_list: sin «Resultado» mañana');
select is(pg_temp.report('aux_tomorrow', 3), 'forbidden:', '5 el supervisor no registra mañana');
select is(pg_temp.report('vol7_today', 3), 'forbidden:', '5 el supervisor no registra en otra sucursal');
select tests.login_as('00000000-0000-4000-8000-000000000007');
select is(pg_temp.report('vol_today', 3), 'forbidden:', '5 la encargada de otra sucursal no registra');
select tests.login_as('00000000-0000-4000-8000-000000000009');
select is(pg_temp.report('jefe_fixed', 9), 'ok', '5 el jefe de ventas registra');
select tests.login_as('00000000-0000-4000-8000-000000000005');
select is(pg_temp.listed('jefe_fixed', 'can_set_result'), 'false', '5 org_list: sin «Resultado» en lo que corrigió jefatura');
select is(pg_temp.report('jefe_fixed', 1), 'result_locked:', '5 el supervisor no pisa lo que corrigió jefatura');
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.report('jefe_fixed', 1), 'result_locked:', '5 la encargada tampoco');
select tests.logout();
update public.profiles set active = false, deactivated_at = now() where id = '00000000-0000-4000-8000-000000000005';
select tests.login_as('00000000-0000-4000-8000-000000000005');
select is(pg_temp.report('vol_today', 2), 'forbidden:', '5 el supervisor desactivado no registra');
select tests.logout();
update public.profiles set active = true, deactivated_at = null where id = '00000000-0000-4000-8000-000000000005';

-- 6. Sigue sin planificar ---------------------------------------------------------------------------------------
select tests.login_as('00000000-0000-4000-8000-000000000005');
select is(pg_temp.list() ->> 'can_manage', 'false', '6 el supervisor no gestiona la Planificación');
select is(pg_temp.listed('vol_today', 'can_replan'), 'false', '6 org_list: sin Editar ni ✕');
select is(pg_temp.try('select public.org_save(pg_temp.payload())'), 'forbidden:', '6 el supervisor no crea tareas');
select is(pg_temp.try(format('select public.org_delete(%L::uuid)', pg_temp.id('aux_tomorrow'))), 'forbidden:',
  '6 el supervisor no quita tareas');

-- 8. Sin regresiones: la auxiliar solo lo suyo de hoy -----------------------------------------------------------
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(pg_temp.report('aux_yday', 1), 'forbidden:', '8 la auxiliar no registra ayer');
select is(pg_temp.report('vol_today', 1), 'forbidden:', '8 la auxiliar no registra el de otra persona');

-- 9. Las funciones internas no se llaman desde la app (QA independiente, hallazgo de exposición) ----------------
select is(has_function_privilege('authenticated', 'public.org_result_by_boss(uuid)', 'execute'), false,
  '9 la app no puede preguntar si una persona es de jefatura');
select is(has_function_privilege('authenticated', 'public.org_lead_result_scope(smallint, date)', 'execute'), false,
  '9 ni llamar directo al alcance de líder');

select * from finish();
rollback;
