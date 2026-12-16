begin;
select plan(48);
-- Spec 056 (D7): sin la marca «lista de llamadas», Llamadas pide la meta como antes; la transacción se deshace.
update public.org_channels set uses_call_list = false;
update public.org_subchannels set uses_call_list = false;

-- Spec 053 · Planificación solo para gerentes. Crear, editar, copiar y quitar tareas: jefe de ventas, gerente y
-- Sistemas, o la encargada / el supervisor con el permiso por persona «plan» (Planificar), solo en su sucursal.
-- La tienda sin ese permiso: registra SU resultado de hoy y, encargada y supervisor, dan visto y observan.
-- Usuarios del seed: 1 admin, 2 gerente, 3 enc.verdolago (5), 4 aux.verdolago (5), 5 sup.verdolago (5),
-- 6 vol.verdolago (5), 7 enc.trinidad (7), 9 jefe.ventas (5 y 7).
delete from public.org_assignments where branch_id in (5, 7);
delete from public.profile_permissions where profile_id in (
  '00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000007');
-- Las reglas de la spec 032 rigen desde hace 30 días, para que no dependa del día en que se corre.
create or replace function public.org_day_close_since() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'America/La_Paz')::date - 30 $$;

create temp table k as
select (now() at time zone 'America/La_Paz')::date as today,
       (now() at time zone 'America/La_Paz')::date + 1 as tomorrow,
       (select id from public.org_strategies where name = 'Calle') as calle,
       (select id from public.org_strategies where name = 'Tienda') as tienda,
       (select id from public.org_channels where name = 'Activación') as activacion,
       (select id from public.org_channels where name = 'Llamadas') as llamadas,
       (select id from public.org_subchannels where name = 'Activaciones en barrios') as barrios,
       (select id from public.org_subchannels where name = 'Llamadas a clientes de pedidos') as pedidos;
grant select on k to authenticated;
create temp table ids (name text, id uuid);
grant all on ids to authenticated;

-- 'ok' o «mensaje:detalle» del error.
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

-- Inserta directo (como dato que ya existía). Solo se usa sin sesión.
-- p_result: las de ayer ya traen resultado, para que el cierre del día (spec 032) no bloquee crear.
create function pg_temp.put(p_name text, p_day date, p_start time, p_owner text, p_result int default null) returns void
language sql as $$
  with x as (
    insert into public.org_assignments (branch_id, work_date, shift, start_time, end_time, profile_id, strategy_id,
      channel_id, subchannel_id, goal, result, created_by)
    values (5, p_day, 'morning', p_start, p_start + interval '30 minutes',
      ('00000000-0000-4000-8000-00000000000' || p_owner)::uuid,
      (select tienda from k), (select llamadas from k), (select pedidos from k), 20, p_result,
      '00000000-0000-4000-8000-000000000009')
    returning id)
  insert into ids select p_name, x.id from x
$$;

-- Tarea nueva para mañana en la sucursal indicada, a nombre de la persona y a la hora dadas.
create function pg_temp.payload(p_branch int, p_profile text, p_start text) returns jsonb
language sql as $$
  select jsonb_build_object('branch_id', p_branch, 'work_date', (select tomorrow from k), 'shift', 'morning',
    'start_time', p_start, 'end_time', (p_start::time + interval '1 hour')::text,
    'profile_id', '00000000-0000-4000-8000-00000000000' || p_profile, 'strategy_id', (select calle from k),
    'channel_id', (select activacion from k), 'subchannel_id', (select barrios from k), 'place', 'Barrio 053', 'goal', 30)
$$;
grant execute on function pg_temp.payload(int, text, text) to authenticated;

create function pg_temp.save(p_name text, p_branch int, p_profile text, p_start text) returns text
language plpgsql as $$
declare v_id uuid;
begin
  v_id := public.org_save(pg_temp.payload(p_branch, p_profile, p_start));
  insert into ids values (p_name, v_id);
  return 'ok';
exception when others then
  return sqlerrm || ':';
end $$;
grant execute on function pg_temp.save(text, int, text, text) to authenticated;

-- org_report_result(id, result, share_result, done, notes).
create function pg_temp.report(p_name text, p_result int) returns text
language sql as $$
  select pg_temp.try(format('select public.org_report_result(%L::uuid, %s, null, null, null)',
    pg_temp.id(p_name), p_result))
$$;
grant execute on function pg_temp.report(text, int) to authenticated;

-- Versión de revisión actual (la tabla no se lee directo con sesión).
create function pg_temp.ver(p_name text) returns int
language sql security definer as $$
  select a.review_version from public.org_assignments a where a.id = (select id from ids where name = p_name)
$$;
grant execute on function pg_temp.ver(text) to authenticated;

-- org_review_sign(id, versión, solicitud, texto): sin texto = visto; con texto = observación.
create function pg_temp.sign(p_name text, p_text text default null) returns text
language sql as $$
  select pg_temp.try(format('select public.org_review_sign(%L::uuid, %s, gen_random_uuid(), %s)',
    pg_temp.id(p_name), pg_temp.ver(p_name), coalesce(quote_literal(p_text), 'null')))
$$;
grant execute on function pg_temp.sign(text, text) to authenticated;

-- Última observación de una asignación (para responderla).
create function pg_temp.last_obs(p_name text) returns uuid
language sql security definer as $$
  select r.id from public.org_assignment_reviews r
  where r.assignment_id = (select id from ids where name = p_name) and r.kind = 'observation'
  order by r.created_at desc limit 1
$$;
grant execute on function pg_temp.last_obs(text) to authenticated;

-- Quién registró el resultado (sin sesión).
create function pg_temp.result_by(p_name text) returns uuid
language sql security definer as $$
  select a.result_by from public.org_assignments a where a.id = (select id from ids where name = p_name)
$$;
grant execute on function pg_temp.result_by(text) to authenticated;

-- org_list de la sucursal 5 (ayer a mañana) para quien tiene la sesión.
create function pg_temp.list() returns jsonb
language sql as $$
  select public.org_list((select today - 1 from k), (select tomorrow from k), array[5]::smallint[])
$$;
grant execute on function pg_temp.list() to authenticated;
create function pg_temp.listed(p_name text, p_field text) returns text
language sql as $$
  select r ->> p_field from jsonb_array_elements(pg_temp.list() -> 'rows') r where r ->> 'id' = pg_temp.id(p_name)::text
$$;
grant execute on function pg_temp.listed(text, text) to authenticated;

-- Tareas de ayer que ya existían (con resultado). Las de hoy se agregan antes de la parte B.
select pg_temp.put('aux_past', (select today - 1 from k), '08:00', '4', 10);
select pg_temp.put('sup_past', (select today - 1 from k), '09:00', '5', 10);

-- A. Planificar ------------------------------------------------------------------------------------------------
select tests.login_as('00000000-0000-4000-8000-000000000009');
select is(pg_temp.save('lead_tomorrow', 5, '4', '08:00'), 'ok', 'A1 el jefe de ventas crea en su sucursal');
select is(pg_temp.list() ->> 'can_manage', 'true', 'A1 el jefe de ventas gestiona la Planificación');
select tests.login_as('00000000-0000-4000-8000-000000000002');
select is(pg_temp.save('gm_tomorrow', 5, '5', '10:00'), 'ok', 'A1 el gerente crea');

select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.save('enc_try', 5, '4', '12:00'), 'forbidden:', 'A2 la encargada sin Planificar no crea');
select is(pg_temp.try(format('select public.org_delete(%L::uuid)', pg_temp.id('lead_tomorrow'))), 'forbidden:',
  'A2 la encargada sin Planificar no quita');
select is(pg_temp.try(format('select public.org_copy_day_v2(5::smallint, %L::date, %L::date)',
  (select today from k), (select tomorrow from k))), 'forbidden:', 'A2 la encargada sin Planificar no copia un día');
select is(pg_temp.try($$ select public.org_add_freelancer(5::smallint, 'Freelancer 053') $$), 'forbidden:',
  'A2 la encargada sin Planificar no agrega freelancers');
select is(pg_temp.try($$ select public.org_staff(5::smallint) $$), 'forbidden:',
  'A2 la encargada sin Planificar no pide la lista para asignar');
select is(pg_temp.list() ->> 'can_manage', 'false', 'A2 org_list: la encargada sin Planificar no gestiona');
select is(pg_temp.listed('lead_tomorrow', 'can_replan'), 'false', 'A2 org_list: sin «Editar» en la tarea de mañana');

select tests.login_as('00000000-0000-4000-8000-000000000005');
select is(pg_temp.save('sup_try', 5, '4', '12:00'), 'forbidden:', 'A2 el supervisor sin Planificar no crea');
select is(pg_temp.try(format('select public.org_add_subchannel(5::smallint, %s::smallint, %L)',
  (select activacion from k), 'Subcanal 053')), 'forbidden:', 'A2 el supervisor sin Planificar no agrega subcanales');
select is(pg_temp.list() ->> 'can_manage', 'false', 'A2 org_list: el supervisor sin Planificar no gestiona');

-- A4: «Editar días pasados» sin «Planificar» no alcanza.
select tests.login_as('00000000-0000-4000-8000-000000000009');
select is(pg_temp.try($$ select public.permission_set('00000000-0000-4000-8000-000000000003', 'replan_past', true) $$), 'ok',
  'el jefe le da «Editar días pasados» a la encargada');
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.try(format('select public.org_delete(%L::uuid)', pg_temp.id('aux_past'))), 'forbidden:',
  'A4 con días pasados pero sin Planificar: no quita un día pasado');

-- E. La casilla «Planificar» ----------------------------------------------------------------------------------
select tests.login_as('00000000-0000-4000-8000-000000000009');
select is(pg_temp.try($$ select public.permission_set('00000000-0000-4000-8000-000000000003', 'plan', true) $$), 'ok',
  'E15 el jefe le da «Planificar» a la encargada de su sucursal');
select is(pg_temp.try($$ select public.permission_set('00000000-0000-4000-8000-000000000005', 'plan', true) $$), 'ok',
  'E15 y al supervisor');
select is(pg_temp.try($$ select public.permission_set('00000000-0000-4000-8000-000000000004', 'plan', true) $$),
  'invalid_input:role', 'E16 a una auxiliar no se le da Planificar');
select is(pg_temp.try($$ select public.permission_set('00000000-0000-4000-8000-000000000006', 'plan', true) $$),
  'invalid_input:role', 'E16 a una volantera tampoco');
select ok(coalesce(public.permissions_list(5::smallint) @>
  '[{"id":"00000000-0000-4000-8000-000000000003","permissions":["plan","replan_past"]}]', false),
  'E15 la lista de Permisos muestra Planificar');

-- A3: con Planificar, su sucursal como antes; otra sucursal no.
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(public.has_permission('plan'), true, 'A3 la encargada tiene Planificar');
select is(pg_temp.save('enc_tomorrow', 5, '5', '12:00'), 'ok', 'A3 con Planificar la encargada crea en su sucursal');
select is(pg_temp.list() ->> 'can_manage', 'true', 'A3 org_list: con Planificar gestiona');
select is(pg_temp.try($$ select public.org_staff(5::smallint) $$), 'ok', 'A3 con Planificar ve a quién asignar');
select is(pg_temp.save('enc_other', 7, '7', '12:00'), 'forbidden:', 'A3 con Planificar, otra sucursal: forbidden');
select is(pg_temp.try(format('select public.org_delete(%L::uuid)', pg_temp.id('aux_past'))), 'ok',
  'A3/A4 con Planificar y días pasados quita un día pasado');
select tests.login_as('00000000-0000-4000-8000-000000000005');
select is(pg_temp.save('sup_tomorrow', 5, '4', '14:00'), 'ok', 'A3 con Planificar el supervisor crea');

-- E15: al quitar la casilla deja de poder, sin volver a entrar.
select tests.login_as('00000000-0000-4000-8000-000000000009');
select is(pg_temp.try($$ select public.permission_set('00000000-0000-4000-8000-000000000003', 'plan', false) $$), 'ok',
  'E15 el jefe le quita Planificar a la encargada');
select is(pg_temp.try($$ select public.permission_set('00000000-0000-4000-8000-000000000005', 'plan', false) $$), 'ok',
  'E15 y al supervisor');
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.save('enc_again', 5, '4', '16:00'), 'forbidden:', 'E15 sin la casilla la encargada ya no crea');

-- B. Resultados (encargada y supervisor sin Planificar) ------------------------------------------------------
-- Tareas de hoy de la auxiliar, el supervisor, la encargada y la volantera, sin resultado.
select tests.logout();
select pg_temp.put('aux_today', (select today from k), '08:00', '4');
select pg_temp.put('sup_today', (select today from k), '09:00', '5');
select pg_temp.put('enc_today', (select today from k), '10:00', '3');
select pg_temp.put('vol_today', (select today from k), '11:00', '6');
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(pg_temp.report('aux_today', 5), 'ok', 'B5 la auxiliar registra su resultado de hoy');
select tests.login_as('00000000-0000-4000-8000-000000000005');
select is(pg_temp.listed('sup_today', 'can_set_result'), 'true', 'B5 org_list: el supervisor ve «Resultado» en su tarea');
select is(pg_temp.report('sup_today', 7), 'ok', 'B5 el supervisor registra su resultado de hoy');
-- Spec 075: encargada y supervisor registran el resultado de toda su sucursal, hoy y ayer (reemplaza B6 y B7).
select is(pg_temp.listed('aux_today', 'can_set_result'), 'true', 'B6 (075) org_list: «Resultado» en la tarea de otra persona');
select is(pg_temp.report('aux_today', 9), 'ok', 'B6 (075) el supervisor registra el resultado de la auxiliar');
select is(pg_temp.report('sup_past', 3), 'ok', 'B7 (075) el supervisor registra su resultado de ayer');
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.report('enc_today', 4), 'ok', 'B5 la encargada registra su resultado de hoy');
select is(pg_temp.report('vol_today', 2), 'ok', 'B6 (075) la encargada registra el de la volantera');
select tests.logout();
select is(pg_temp.result_by('sup_today'), '00000000-0000-4000-8000-000000000005'::uuid,
  'B5 «Registrado por» queda a nombre del supervisor');
select tests.login_as('00000000-0000-4000-8000-000000000009');
select is(pg_temp.report('sup_today', 8), 'ok', 'B8 el jefe corrige el resultado del supervisor');
select tests.login_as('00000000-0000-4000-8000-000000000005');
select is(pg_temp.report('sup_today', 9), 'result_locked:', 'B8 después el supervisor ya no lo cambia');

-- C. Visto y observaciones (sin Planificar) -------------------------------------------------------------------
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.sign('aux_today'), 'ok', 'C9 la encargada sin Planificar da visto');
select is((public.org_review_summary(array[pg_temp.id('sup_today')]) -> 0 ->> 'can_sign'), 'true',
  'C9 el resumen le ofrece firmar la tarea del supervisor');
select tests.login_as('00000000-0000-4000-8000-000000000005');
select is(pg_temp.sign('aux_today', 'Faltó llamar a dos clientes'), 'ok', 'C9 el supervisor sin Planificar observa');
select is(pg_temp.sign('sup_today'), 'forbidden:', 'C10 el supervisor no firma su propia tarea');
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(pg_temp.sign('sup_today'), 'forbidden:', 'C11 la auxiliar no firma');
select is(pg_temp.try(format('select public.org_review_reply(%L::uuid, gen_random_uuid(), %L)',
  pg_temp.last_obs('aux_today'), 'Ya los llamé')), 'ok', 'C12 la auxiliar responde la observación de su tarea');
select tests.login_as('00000000-0000-4000-8000-000000000007');
select is(pg_temp.sign('aux_today'), 'forbidden:', 'C11 la encargada de otra sucursal no firma');

select * from finish();
rollback;
