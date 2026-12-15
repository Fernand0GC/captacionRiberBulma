begin;
select * from no_plan();

-- Spec 065: el supervisor gestiona el seguimiento, el reparto y las salidas de SU sucursal, igual que la encargada.
-- Usuarios del seed: 3 enc.verdolago (5), 4 aux.verdolago (5), 5 sup.verdolago (5), 6 vol.verdolago (5),
-- 7 enc.trinidad (7), 8 vol.trinidad (7). Sucursal A = 5, B = 7.
-- Método principal (paridad): cada consulta se corre como encargada de A y como supervisor de A y el resultado
-- (o el error) debe ser idéntico. Las escrituras se deshacen solas dentro de pg_temp.run.

-- Spec 074: P5 es un cliente propio de la auxiliar, sin contactar hace más de 5 días (D11: se puede reasignar suelto);
-- antes se tomaba de los datos de la base, que cambian con el día.
insert into public.prospects (id, full_name, phone_raw, phone_norm, branch_id, created_by, client_created_at, shift, stage, assigned_to)
values ('01900000-0000-7000-8065-000000074005', 'Sup Lider P5', '79065005', '79065005', 5, '00000000-0000-4000-8000-000000000006',
        now() - interval '10 days', 'morning', 'capture', '00000000-0000-4000-8000-000000000004');
insert into public.assignment_events (prospect_id, from_user, to_user, actor_id, created_at)
values ('01900000-0000-7000-8065-000000074005', null, '00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000003',
        now() - interval '10 days');

create temp table k as
select (now() at time zone 'America/La_Paz')::date as today,
       '01900000-0000-7000-8065-000000074005'::uuid as p5,
       (select id from public.prospects where branch_id = 7 and status = 'active' and stage not in ('sale', 'lost')
          and assigned_to is not null order by received_at desc, id limit 1) as p7,
       (select id from public.prospects where branch_id = 7 and status = 'active' and assigned_to is null
          order by received_at desc, id limit 1) as p7null,
       (select s.id from public.org_subchannels s join public.org_channels c on c.id = s.channel_id
        where c.volunteer_outings and c.active and s.active order by s.sort, s.name limit 1) as strat;
grant select on k to authenticated;

select isnt((select p5 from k), null, 'datos: hay un cliente activo en A');
select isnt((select p7 from k), null, 'datos: hay un cliente activo en B');

-- Ejecuta q y devuelve su resultado (o {"error": …}); siempre deshace lo que haya escrito.
-- kind = 'write': solo importa si pasó o qué error dio (los ids nuevos cambian en cada corrida).
create function pg_temp.run(q text, kind text) returns jsonb language plpgsql as $f$
declare r text;
begin
  begin
    execute 'select (' || q || ')::text' into r;
    raise exception 'run065_rollback';
  exception when others then
    if sqlerrm = 'run065_rollback' then
      return case when kind = 'write' then '"ok"'::jsonb else coalesce(to_jsonb(r), 'null'::jsonb) end;
    end if;
    return jsonb_build_object('error', sqlerrm);
  end;
end $f$;
grant execute on function pg_temp.run(text, text) to authenticated;

create function pg_temp.q(t text) returns text language sql as $f$
  select replace(replace(replace(replace(t,
    '{D}', quote_literal((select today from k)) || '::date'),
    '{P5}', quote_literal((select p5 from k))),
    '{P7}', quote_literal((select p7 from k))),
    '{S}', coalesce((select strat from k)::text, 'null'));
$f$;

create temp table qs (name text primary key, q text not null, kind text not null default 'read');
grant select on qs to authenticated;
insert into qs (name, q, kind)
select name, pg_temp.q(q), kind from (values
  -- /gestion
  ('list_prospects A',        $$public.list_prospects('{"branch_id":5}', 50, 0)$$, 'read'),
  ('list_prospects B',        $$public.list_prospects('{"branch_id":7}', 50, 0)$$, 'read'),
  ('list_prospects sin suc.', $$public.list_prospects('{}', 50, 0)$$, 'read'),
  ('list_followup_status A',  $$public.list_followup_status('{"branch_id":5}', 50, 0)$$, 'read'),
  ('list_followup_status B',  $$public.list_followup_status('{"branch_id":7}', 50, 0)$$, 'read'),
  ('list_followup_status ss', $$public.list_followup_status('{}', 50, 0)$$, 'read'),
  ('staff_options A',           $$public.staff_options()$$, 'read'),
  ('assignee_options A',      $$public.assignee_options(5::smallint)$$, 'read'),
  ('assignee_options B',      $$public.assignee_options(7::smallint)$$, 'read'),
  ('agent_activity A',        $$public.agent_activity(jsonb_build_object('branch_id', 5, 'from', {D}, 'to', {D}))$$, 'read'),
  ('agent_activity B',        $$public.agent_activity(jsonb_build_object('branch_id', 7, 'from', {D}, 'to', {D}))$$, 'read'),
  ('agent_activity sin suc.', $$public.agent_activity(jsonb_build_object('from', {D}, 'to', {D}))$$, 'read'),
  ('daily_report A',          $$public.daily_report(jsonb_build_object('branch_id', 5, 'from', {D}, 'to', {D}))$$, 'read'),
  ('daily_report B',          $$public.daily_report(jsonb_build_object('branch_id', 7, 'from', {D}, 'to', {D}))$$, 'read'),
  ('daily_report sin suc.',   $$public.daily_report(jsonb_build_object('from', {D}, 'to', {D}))$$, 'read'),
  ('recontact_agenda A',      $$public.recontact_agenda('{"branch_id":5}')$$, 'read'),
  ('recontact_agenda B',      $$public.recontact_agenda('{"branch_id":7}')$$, 'read'),
  ('recontact_agenda ss',     $$public.recontact_agenda('{}')$$, 'read'),
  ('list_agent_assigned A',   $$public.list_agent_assigned(jsonb_build_object('actor_id', '00000000-0000-4000-8000-000000000004', 'branch_id', 5, 'from', {D}, 'to', {D}))$$, 'read'),
  ('list_agent_assigned B',   $$public.list_agent_assigned(jsonb_build_object('actor_id', '00000000-0000-4000-8000-000000000007', 'branch_id', 7, 'from', {D}, 'to', {D}))$$, 'read'),
  ('list_agent_contacts A',   $$public.list_agent_contacts(jsonb_build_object('actor_id', '00000000-0000-4000-8000-000000000004', 'branch_id', 5, 'from', {D}, 'to', {D}), 50, 0)$$, 'read'),
  ('list_agent_contacts B',   $$public.list_agent_contacts(jsonb_build_object('actor_id', '00000000-0000-4000-8000-000000000007', 'branch_id', 7, 'from', {D}, 'to', {D}), 50, 0)$$, 'read'),
  ('get_prospect A sin can_edit', $$public.get_prospect({P5}) - 'can_edit'$$, 'read'),
  ('get_prospect B',          $$public.get_prospect({P7})$$, 'read'),
  -- reasignar, ocultar, poner para hoy, gestiones
  ('assign A a A',            $$public.assign_prospects(array[{P5}::uuid], '00000000-0000-4000-8000-000000000004')$$, 'write'),
  ('assign B a B',            $$public.assign_prospects(array[{P7}::uuid], '00000000-0000-4000-8000-000000000007')$$, 'write'),
  ('assign A a otra persona de A', $$public.assign_prospects(array[{P5}::uuid], '00000000-0000-4000-8000-000000000003')$$, 'write'),
  ('assign A a B',            $$public.assign_prospects(array[{P5}::uuid], '00000000-0000-4000-8000-000000000007')$$, 'write'),
  ('set_assigned_hidden A',   $$public.set_assigned_hidden('00000000-0000-4000-8000-000000000004', array[{P5}::uuid], true)$$, 'write'),
  ('set_assigned_hidden B',   $$public.set_assigned_hidden('00000000-0000-4000-8000-000000000007', array[{P7}::uuid], true)$$, 'write'),
  ('hide_assigned_contacted A', $$public.hide_assigned_contacted(jsonb_build_object('actor_id', '00000000-0000-4000-8000-000000000004', 'branch_id', 5, 'from', '2025-06-10'))$$, 'write'),
  ('hide_assigned_contacted B', $$public.hide_assigned_contacted(jsonb_build_object('actor_id', '00000000-0000-4000-8000-000000000007', 'branch_id', 7, 'from', '2025-06-10'))$$, 'write'),
  ('set_contact_priority A',  $$public.set_contact_priority('00000000-0000-4000-8000-000000000004', array[{P5}::uuid], true)$$, 'write'),
  ('set_contact_priority B',  $$public.set_contact_priority('00000000-0000-4000-8000-000000000007', array[{P7}::uuid], true)$$, 'write'),
  ('add_followup A ajeno',    $$public.add_followup(jsonb_build_object('id', gen_random_uuid(), 'prospect_id', {P5}, 'result', 'looking_product'))$$, 'write'),
  ('add_followup B',          $$public.add_followup(jsonb_build_object('id', gen_random_uuid(), 'prospect_id', {P7}, 'result', 'looking_product'))$$, 'write'),
  -- /repartir
  ('distribution_preview A',  $$public.distribution_preview(5::smallint, {D}, {D}, false)$$, 'read'),
  ('distribution_preview B',  $$public.distribution_preview(7::smallint, {D}, {D}, false)$$, 'read'),
  ('distribution_dates A',    $$public.distribution_dates_summary(5::smallint, extract(year from {D}::date)::int, extract(month from {D}::date)::int)$$, 'read'),
  ('distribution_dates B',    $$public.distribution_dates_summary(7::smallint, extract(year from {D}::date)::int, extract(month from {D}::date)::int)$$, 'read'),
  ('distribute A',            $$public.distribute_prospects(5::smallint, {D}, {D}, true, '{"00000000-0000-4000-8000-000000000004": 1}'::jsonb)$$, 'write'),
  ('distribute B',            $$public.distribute_prospects(7::smallint, {D}, {D}, true, '{}'::jsonb)$$, 'write'),
  -- /panel
  ('dashboard_metrics A',     $$public.dashboard_metrics(jsonb_build_object('branch_id', 5, 'from', {D}, 'to', {D}))$$, 'read'),
  ('dashboard_metrics B',     $$public.dashboard_metrics(jsonb_build_object('branch_id', 7, 'from', {D}, 'to', {D}))$$, 'read'),
  ('dashboard_metrics ss',    $$public.dashboard_metrics(jsonb_build_object('from', {D}, 'to', {D}))$$, 'read'),
  ('daily_sales_by_channel A', $$public.daily_sales_by_channel({D}, {D}, 5::smallint)$$, 'read'),
  ('daily_sales_by_channel B', $$public.daily_sales_by_channel({D}, {D}, 7::smallint)$$, 'read'),
  ('daily_sales_by_channel ss', $$public.daily_sales_by_channel({D}, {D}, null)$$, 'read'),
  ('data_quality_alerts A',   $$public.data_quality_alerts({D}, {D}, 5::smallint)$$, 'read'),
  ('data_quality_alerts B',   $$public.data_quality_alerts({D}, {D}, 7::smallint)$$, 'read'),
  ('data_quality_alerts ss',  $$public.data_quality_alerts({D}, {D}, null)$$, 'read'),
  ('strategy_day A',          $$public.strategy_day({D}, 5::smallint)$$, 'read'),
  ('strategy_day B',          $$public.strategy_day({D}, 7::smallint)$$, 'read'),
  ('strategy_day ss',         $$public.strategy_day({D}, null)$$, 'read'),
  -- /equipo (D4: salidas con pago sí)
  ('team_members A',          $$public.team_members(5::smallint)$$, 'read'),
  ('team_members B',          $$public.team_members(7::smallint)$$, 'read'),
  ('volunteer_outings A',     $$public.volunteer_outings(5::smallint, {D} - 7, {D})$$, 'read'),
  ('volunteer_outings B',     $$public.volunteer_outings(7::smallint, {D} - 7, {D})$$, 'read'),
  ('outing_save A hoy',       $$public.volunteer_outing_save(jsonb_build_object('volunteer_id', '00000000-0000-4000-8000-000000000006', 'work_date', {D}, 'start_time', '08:00', 'end_time', '10:00', 'paid', 40, 'zone', 'Centro', 'subchannel_id', {S}))$$, 'write'),
  ('outing_save A ayer',      $$public.volunteer_outing_save(jsonb_build_object('volunteer_id', '00000000-0000-4000-8000-000000000006', 'work_date', {D} - 1, 'start_time', '08:00', 'end_time', '10:00', 'paid', 40, 'zone', 'Centro', 'subchannel_id', {S}))$$, 'write'),
  ('outing_save B',           $$public.volunteer_outing_save(jsonb_build_object('volunteer_id', '00000000-0000-4000-8000-000000000008', 'work_date', {D}, 'start_time', '08:00', 'end_time', '10:00', 'paid', 40, 'zone', 'Centro', 'subchannel_id', {S}))$$, 'write'),
  -- Metas y Rendimiento (regresión de D5)
  ('goals_for_day A',         $$public.goals_for_day(5::smallint, {D})$$, 'read'),
  ('goals_for_day B',         $$public.goals_for_day(7::smallint, {D})$$, 'read'),
  ('goals_for_day ss',        $$public.goals_for_day(null, {D})$$, 'read'),
  ('monthly_goals A',         $$public.monthly_goals_progress(date_trunc('month', {D}::date)::date, 5::smallint)$$, 'read'),
  ('monthly_goals B',         $$public.monthly_goals_progress(date_trunc('month', {D}::date)::date, 7::smallint)$$, 'read'),
  ('channel_performance A',   $$public.channel_performance({D}, {D}, 5::smallint)$$, 'read'),
  ('channel_performance B',   $$public.channel_performance({D}, {D}, 7::smallint)$$, 'read'),
  ('channel_performance ss',  $$public.channel_performance({D}, {D}, null)$$, 'read'),
  -- D5: alcance
  ('scoped_branch null',      $$public.scoped_branch(null)$$, 'read'),
  ('scoped_branch B',         $$public.scoped_branch(7::smallint)$$, 'read')
) v(name, q, kind);

-- Una salida de hoy en A para probar el borrado (la crea la encargada, como postgres no hay sesión).
create temp table ids (name text primary key, id uuid);
grant all on ids to authenticated;
select tests.login_as('00000000-0000-4000-8000-000000000003');
insert into ids select 'outing', public.volunteer_outing_save(jsonb_build_object('volunteer_id', '00000000-0000-4000-8000-000000000006',
  'work_date', (select today from k), 'start_time', '14:00', 'end_time', '16:00', 'paid', 55, 'zone', 'Mercado', 'subchannel_id', (select strat from k)));
select tests.login_as('00000000-0000-4000-8000-000000000007');
insert into ids select 'outing_b', public.volunteer_outing_save(jsonb_build_object('volunteer_id', '00000000-0000-4000-8000-000000000008',
  'work_date', (select today from k), 'start_time', '14:00', 'end_time', '16:00', 'paid', 55, 'zone', 'Mercado', 'subchannel_id', (select strat from k)));
select tests.logout();
insert into qs values ('outing_delete B', format('public.volunteer_outing_delete(%L)', (select id from ids where name = 'outing_b')), 'write');
insert into qs values ('outing_edit A', format('public.volunteer_outing_save(%L::jsonb)', jsonb_build_object('id', (select id from ids where name = 'outing'),
  'volunteer_id', '00000000-0000-4000-8000-000000000006', 'work_date', (select today from k), 'start_time', '14:00', 'end_time', '17:00',
  'paid', 60, 'zone', 'Mercado', 'subchannel_id', (select strat from k))), 'write');
insert into qs values ('outing_delete A', format('public.volunteer_outing_delete(%L)', (select id from ids where name = 'outing')), 'write');

create temp table res (name text, who text, r jsonb, primary key (name, who));
grant all on res to authenticated;

select tests.login_as('00000000-0000-4000-8000-000000000003');
insert into res select name, 'enc', pg_temp.run(q, kind) from qs;
select tests.login_as('00000000-0000-4000-8000-000000000005');
insert into res select name, 'sup', pg_temp.run(q, kind) from qs;
select tests.logout();

-- Paridad: el supervisor de A obtiene exactamente lo mismo que la encargada de A (datos y rechazos).
select is((select r from res where name = qs.name and who = 'sup'),
          (select r from res where name = qs.name and who = 'enc'),
          'paridad · ' || qs.name)
from qs order by qs.name;

-- La encargada no recibe forbidden en lo suyo (si no, la paridad no probaría nada).
select is((select r from res where name = n and who = 'enc'), '"ok"'::jsonb, 'control · encargada hace ' || n)
from unnest(array['outing_edit A', 'outing_delete A', 'outing_save A hoy', 'assign A a otra persona de A', 'distribute A']) n;
select isnt((select r ->> 'error' from res where name = n and who = 'enc'), 'forbidden', 'control · encargada pasa en ' || n)
from unnest(array['list_prospects A', 'agent_activity A', 'recontact_agenda A', 'assign A a A', 'distribution_preview A',
                  'dashboard_metrics A', 'strategy_day A', 'team_members A', 'volunteer_outings A', 'outing_save A hoy',
                  'outing_delete A', 'outing_edit A', 'set_contact_priority A', 'set_assigned_hidden A',
                  'distribute A', 'assign A a otra persona de A']) n;
-- Spec 074 D4: en un cliente de otra persona ni la encargada ni el supervisor registran (reemplaza 065 D6).
select is((select r ->> 'error' from res where name = 'add_followup A ajeno' and who = 'enc'), 'forbidden',
  'control · spec 074 D4: la encargada no registra en un cliente ajeno');
-- …y sí recibe forbidden en B (lo que el supervisor debe heredar).
select is((select r ->> 'error' from res where name = n and who = 'enc'), 'forbidden', 'control · encargada rechazada en ' || n)
from unnest(array['assign B a B', 'distribution_preview B', 'team_members B', 'volunteer_outings B',
                  'outing_save B', 'outing_delete B', 'strategy_day B', 'scoped_branch B', 'add_followup B']) n;
select isnt((select r from res where name = 'assign A a B' and who = 'enc'), '"ok"'::jsonb, 'control · encargada no asigna a una persona de B');

-- D5: el supervisor sin sucursal pedida recibe solo la suya, nunca todas (scoped_branches es interna: se llama
-- como postgres con la identidad del supervisor).
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-000000000005', 'role', 'authenticated')::text, true);
select is(public.scoped_branches(null), array[5]::smallint[], 'D5: scoped_branches(null) = {5}');
select throws_ok($$ select public.scoped_branches(7::smallint) $$, 'P0001', 'forbidden', 'D5: scoped_branches(7) → forbidden');
select tests.logout();
select is((select r from res where name = 'scoped_branch null' and who = 'sup'), '"5"'::jsonb, 'D5: scoped_branch(null) = 5');

-- D3: no edita datos de la captación ni anula.
select tests.login_as('00000000-0000-4000-8000-000000000005');
select is(((pg_temp.run(format('public.get_prospect(%L)', (select p5 from k)), 'read') #>> '{}')::jsonb ->> 'can_edit'), 'false',
  'D3: get_prospect · ve la ficha con can_edit = false');
select is(pg_temp.run(format('public.update_prospect(%L, %L)', (select p5 from k), '{"full_name":"Otro"}'), 'write') ->> 'error',
  'forbidden', 'D3: update_prospect → forbidden');
select is(pg_temp.run(format('public.void_prospect(%L, %L)', (select p5 from k), 'prueba'), 'write') ->> 'error',
  'forbidden', 'D3: void_prospect → forbidden');
select is(pg_temp.run(format('public.assign_prospects(array[%L::uuid], %L)', (select p5 from k), '00000000-0000-4000-8000-000000000004'), 'write'),
  '"ok"'::jsonb, 'H2.2: supervisor reasigna en su sucursal');
select is(pg_temp.run(format('public.volunteer_outings(5::smallint, %L, %L)', (select today from k), (select today from k)), 'read') ->> 'error',
  null, 'H4.1: supervisor ve las salidas');
select is((select (r #>> '{}')::jsonb -> 'outings' -> 0 ->> 'paid' from res where name = 'volunteer_outings A' and who = 'sup'),
  (select (r #>> '{}')::jsonb -> 'outings' -> 0 ->> 'paid' from res where name = 'volunteer_outings A' and who = 'enc'),
  'D4: el supervisor ve el pago');

-- El supervisor tampoco gana lo que no está en la spec.
select is(pg_temp.run($$public.permissions_list()$$, 'read') ->> 'error', 'forbidden', 'RF-04: sin /permisos');

-- H1.5: auxiliar y volantera siguen sin acceso (todo lo de A salvo su propia ficha/gestión y Metas/Rendimiento).
create temp table deny as select name, q, kind from qs where name like '% A%'
  and name not in ('get_prospect A sin can_edit', 'add_followup A ajeno', 'goals_for_day A', 'monthly_goals A', 'channel_performance A');
grant select on deny to authenticated;
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(pg_temp.run(q, kind) ->> 'error', 'forbidden', 'H1.5: auxiliar → forbidden · ' || name) from deny order by name;
select tests.login_as('00000000-0000-4000-8000-000000000006');
select is(pg_temp.run(q, kind) ->> 'error', 'forbidden', 'H1.5: volantera → forbidden · ' || name) from deny order by name;

-- Hallazgo previo corregido: una ficha sin responsable de otra sucursal no se abre.
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(pg_temp.run(format('public.get_prospect(%L)', (select p7null from k)), 'read') ->> 'error', 'forbidden',
  'can_work_prospect: auxiliar no abre una ficha sin responsable de otra sucursal');
select tests.login_as('00000000-0000-4000-8000-000000000005');
select is(pg_temp.run(format('public.get_prospect(%L)', (select p7null from k)), 'read') ->> 'error', 'forbidden',
  'can_work_prospect: supervisor no abre una ficha sin responsable de otra sucursal');

-- D8: reasignar desde la ficha.
select is(((pg_temp.run(format('public.get_prospect(%L)', (select p5 from k)), 'read') #>> '{}')::jsonb ->> 'can_assign'), 'true',
  'D8: supervisor · can_assign = true en su sucursal');
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(((pg_temp.run(format('public.get_prospect(%L)', (select p5 from k)), 'read') #>> '{}')::jsonb ->> 'can_assign'), 'true',
  'D8: encargada · can_assign = true');
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(((pg_temp.run(format('public.get_prospect(%L)', (select p5 from k)), 'read') #>> '{}')::jsonb ->> 'can_assign'), 'false',
  'D8: auxiliar responsable · can_assign = false');

-- H2.2 / H4.2: lo que hace el supervisor queda a su nombre (escrituras reales, sin deshacer).
select tests.logout();
create function pg_temp.event_actor(p_prospect uuid) returns uuid language sql security definer as $f$
  select actor_id from public.assignment_events where prospect_id = p_prospect order by created_at desc, id desc limit 1;
$f$;
create function pg_temp.audit_actor(p_id uuid) returns uuid language sql security definer as $f$
  select actor_id from public.audit_log where table_name = 'volunteer_outings' and row_id = p_id order by at desc limit 1;
$f$;
grant execute on function pg_temp.event_actor(uuid), pg_temp.audit_actor(uuid) to authenticated;
select tests.login_as('00000000-0000-4000-8000-000000000005');
select is(public.assign_prospects(array[(select p5 from k)], '00000000-0000-4000-8000-000000000003'), 1,
  'H2.2: el supervisor reasigna a otra persona de su sucursal');
select is(pg_temp.event_actor((select p5 from k)), '00000000-0000-4000-8000-000000000005'::uuid,
  'H2.2: assignment_events a nombre del supervisor');
insert into ids select 'outing_sup', public.volunteer_outing_save(jsonb_build_object('volunteer_id', '00000000-0000-4000-8000-000000000006',
  'work_date', (select today from k), 'start_time', '18:00', 'end_time', '19:00', 'paid', 30, 'zone', 'Plaza', 'subchannel_id', (select strat from k)));
select is(pg_temp.audit_actor((select id from ids where name = 'outing_sup')), '00000000-0000-4000-8000-000000000005'::uuid,
  'H4.2: la salida queda en audit_log a nombre del supervisor');
select is((public.distribute_prospects(5::smallint, (select today from k), (select today from k), true,
  '{"00000000-0000-4000-8000-000000000004": 1}'::jsonb) ->> 'assigned')::int, 1, 'H2.1: el supervisor reparte en su sucursal (1 cliente)');
select lives_ok(format($f$ select public.volunteer_outing_save(%L::jsonb) $f$, jsonb_build_object('id', (select id from ids where name = 'outing_sup'),
  'volunteer_id', '00000000-0000-4000-8000-000000000006', 'work_date', (select today from k), 'start_time', '18:00', 'end_time', '20:00',
  'paid', 45, 'zone', 'Plaza', 'subchannel_id', (select strat from k))), 'H4.2: el supervisor edita su salida de hoy');
select lives_ok(format($f$ select public.volunteer_outing_delete(%L) $f$, (select id from ids where name = 'outing_sup')),
  'H4.2: el supervisor elimina la salida');
select tests.logout();
select is((select count(*)::int from public.audit_log where table_name = 'volunteer_outings' and row_id = (select id from ids where name = 'outing_sup')
  and actor_id = '00000000-0000-4000-8000-000000000005'), 3, 'H4.2: alta, edición y baja en audit_log a nombre del supervisor');

-- H1.5: supervisor inactivo sin acceso.
select tests.logout();
update public.profiles set active = false, deactivated_at = now() where id = '00000000-0000-4000-8000-000000000005';
select tests.login_as('00000000-0000-4000-8000-000000000005');
select is(pg_temp.run(q, kind) ->> 'error', 'forbidden', 'H1.5: supervisor inactivo → forbidden · ' || name)
from qs where name like '% A%' and name not in ('goals_for_day A', 'monthly_goals A', 'channel_performance A') order by name;

select * from finish();
rollback;
