begin;
select plan(24);

-- Spec 068: los cerrados «Sin interés» (etapa lost, cualquier motivo) se ocultan solos en Seguimientos («Todos») y en
-- «Clientes asignados» de Actividad, sin borrar nada ni cambiar números. Al reabrirse, vuelven a aparecer.
-- Personas del seed: 03 encargado Verdolago (5), 04 auxiliar Verdolago, 07 encargado Trinidad (7).
-- Fecha 2025-07-14/15 para no chocar con otros datos. Todos asignados a la auxiliar (04) el 15/07 y contactados por ella.
insert into public.prospects (id, full_name, phone_raw, phone_norm, branch_id, created_by, client_created_at, shift,
  stage, contact_attempts, assigned_to, lost_reason_id)
values
  ('01900000-0000-7000-8000-0000000068a1', 'Sl No Interesa', '79680001', '79680001', 5, '00000000-0000-4000-8000-000000000006',
   '2025-07-14 09:00-04', 'morning', 'lost', 0, '00000000-0000-4000-8000-000000000004',
   (select id from public.lost_reasons where name = 'No le interesa')),
  ('01900000-0000-7000-8000-0000000068a2', 'Sl Numero', '79680002', '79680002', 5, '00000000-0000-4000-8000-000000000006',
   '2025-07-14 09:00-04', 'morning', 'lost', 0, '00000000-0000-4000-8000-000000000004',
   (select id from public.lost_reasons where name = 'Número equivocado')),
  ('01900000-0000-7000-8000-0000000068a3', 'Sl Rechazado', '79680003', '79680003', 5, '00000000-0000-4000-8000-000000000006',
   '2025-07-14 09:00-04', 'morning', 'lost', 0, '00000000-0000-4000-8000-000000000004',
   (select id from public.lost_reasons where name = 'Rechazado: cliente moroso')),
  ('01900000-0000-7000-8000-0000000068a4', 'Sl No Contesta', '79680004', '79680004', 5, '00000000-0000-4000-8000-000000000006',
   '2025-07-14 09:00-04', 'morning', 'lost', 3, '00000000-0000-4000-8000-000000000004',
   (select id from public.lost_reasons where name = 'No contesta (3 intentos)')),
  ('01900000-0000-7000-8000-0000000068a5', 'Sl Activo', '79680005', '79680005', 5, '00000000-0000-4000-8000-000000000006',
   '2025-07-14 09:00-04', 'morning', 'followup', 0, '00000000-0000-4000-8000-000000000004', null),
  ('01900000-0000-7000-8000-0000000068a6', 'Sl Reabrir', '79680006', '79680006', 5, '00000000-0000-4000-8000-000000000006',
   '2025-07-14 09:00-04', 'morning', 'lost', 0, '00000000-0000-4000-8000-000000000004',
   (select id from public.lost_reasons where name = 'No le interesa'));

insert into public.assignment_events (prospect_id, from_user, to_user, actor_id, created_at)
select id, null, '00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000003', '2025-07-15 09:00-04'
from public.prospects where id::text like '01900000-0000-7000-8000-0000000068a%';

insert into public.followups (id, prospect_id, contacted_at, result, method, effective, actor_id) values
  ('01900000-0000-7000-8000-0000000068b1', '01900000-0000-7000-8000-0000000068a1', '2025-07-15 10:00-04', 'not_interested', 'call', true, '00000000-0000-4000-8000-000000000004'),
  ('01900000-0000-7000-8000-0000000068b2', '01900000-0000-7000-8000-0000000068a2', '2025-07-15 10:00-04', 'wrong_number', 'call', false, '00000000-0000-4000-8000-000000000004'),
  ('01900000-0000-7000-8000-0000000068b3', '01900000-0000-7000-8000-0000000068a3', '2025-07-15 10:00-04', 'not_interested', 'call', true, '00000000-0000-4000-8000-000000000004'),
  ('01900000-0000-7000-8000-0000000068b4', '01900000-0000-7000-8000-0000000068a4', '2025-07-15 10:00-04', 'no_answer', 'call', false, '00000000-0000-4000-8000-000000000004'),
  ('01900000-0000-7000-8000-0000000068b5', '01900000-0000-7000-8000-0000000068a5', '2025-07-15 10:00-04', 'looking_product', 'call', true, '00000000-0000-4000-8000-000000000004'),
  ('01900000-0000-7000-8000-0000000068b6', '01900000-0000-7000-8000-0000000068a6', '2025-07-15 10:00-04', 'not_interested', 'call', true, '00000000-0000-4000-8000-000000000004');

create temp table r (k text primary key, v jsonb);
grant all on r to authenticated;
create function pg_temp.reload() returns void language sql as $$
  delete from r;
  insert into r values ('seg', public.list_followup_status('{"from":"2025-07-14","to":"2025-07-14","branch_id":5}'));
  insert into r values ('lost', public.list_followup_status('{"from":"2025-07-14","to":"2025-07-14","branch_id":5,"tab":"sin_interes"}'));
  insert into r values ('asg', public.list_agent_assigned('{"from":"2025-07-15","to":"2025-07-15","actor_id":"00000000-0000-4000-8000-000000000004"}'));
$$;
grant execute on function pg_temp.reload() to authenticated;
create function pg_temp.row_of(p_key text, p_name text) returns jsonb language sql as $$
  select x from r, jsonb_array_elements(r.v -> 'rows') x where r.k = p_key and x ->> 'full_name' = p_name
$$;
grant execute on function pg_temp.row_of(text, text) to authenticated;

select tests.login_as('00000000-0000-4000-8000-000000000003');
select pg_temp.reload();

-- Seguimientos (criterios 1–3) ----------------------------------------------------------------------------------------
select is((select (v ->> 'total')::int from r where k = 'seg'), 1, 'Todos: solo el activo; los 5 Sin interés no salen');
select is((select (v -> 'by_tab' ->> 'todos')::int from r where k = 'seg'), 1, 'by_tab.todos no cuenta Sin interés');
select is((select (v -> 'by_tab' ->> 'sin_interes')::int from r where k = 'seg'), 5, 'by_tab.sin_interes sigue contando los 5');
select is((select count(*)::int from r, jsonb_array_elements(r.v -> 'rows') x where r.k = 'seg' and x ->> 'stage' = 'lost'), 0,
  'ninguna fila lost en Todos');
select is((select (v ->> 'total')::int from r where k = 'lost'), 5, 'pestaña Sin interés: los 5');
select is((select string_agg(distinct x ->> 'lost_reason', ' | ' order by x ->> 'lost_reason')
           from r, jsonb_array_elements(r.v -> 'rows') x where r.k = 'lost'),
  'No contesta (3 intentos) | No le interesa | Número equivocado | Rechazado: cliente moroso',
  'pestaña Sin interés: todos los motivos');

-- Clientes asignados (criterios 4–6, 8) -------------------------------------------------------------------------------
select is(pg_temp.row_of('asg', 'Sl No Interesa') ->> 'hidden', 'true', 'No le interesa: oculto sin marcarlo a mano');
select is(pg_temp.row_of('asg', 'Sl No Interesa') ->> 'auto_hidden', 'true', 'No le interesa: auto_hidden');
select is((select count(*)::int from r, jsonb_array_elements(r.v -> 'rows') x
           where r.k = 'asg' and x ->> 'stage_now' = 'lost' and (x ->> 'auto_hidden')::boolean), 5,
  'los 5 Sin interés (todos los motivos) quedan auto_hidden');
select is(pg_temp.row_of('asg', 'Sl Activo') ->> 'hidden' || '/' || (pg_temp.row_of('asg', 'Sl Activo') ->> 'auto_hidden'),
  'false/false', 'el activo sigue visible');
select is((select (v ->> 'hidden_total')::int from r where k = 'asg'), 5, 'hidden_total suma los Sin interés');
select is((select (v ->> 'contacted_visible')::int from r where k = 'asg'), 1, 'el aviso no cuenta a los Sin interés');
select is((select (v ->> 'total')::int from r where k = 'asg'), 6, 'total de asignados no cambia');
select is((select (v -> 'summary' -> 'by_outcome' ->> 'lost')::int from r where k = 'asg'), 5,
  '«A qué proceso pasaron» sigue contando Sin interés');
select is((select (v -> 'summary' ->> 'contacted')::int from r where k = 'asg'), 6, 'contactados no cambia');

-- «Ocultar» del aviso: solo el activo, no marca a los Sin interés (si no, al reabrir quedarían ocultos) -------------------
select is(public.hide_assigned_contacted('{"from":"2025-07-15","to":"2025-07-15","actor_id":"00000000-0000-4000-8000-000000000004"}'),
  1, 'hide_assigned_contacted oculta solo al activo');

-- Reabrir (criterio 7): la auxiliar registra un contacto nuevo sobre el cerrado ----------------------------------------
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(public.add_followup('{"id":"01900000-0000-7000-8000-0000000068c1","prospect_id":"01900000-0000-7000-8000-0000000068a6","result":"looking_product","method":"whatsapp_call"}') ->> 'stage',
  'followup', 'reabrir: vuelve a seguimiento');
select tests.login_as('00000000-0000-4000-8000-000000000003');
select pg_temp.reload();
select ok(pg_temp.row_of('seg', 'Sl Reabrir') is not null, 'reabierto: vuelve a Todos de Seguimientos');
select is((select (v -> 'by_tab' ->> 'todos')::int || '/' || (v -> 'by_tab' ->> 'sin_interes') from r where k = 'seg'), '2/4',
  'reabierto: contadores 2 en Todos, 4 Sin interés');
select is(pg_temp.row_of('asg', 'Sl Reabrir') ->> 'hidden' || '/' || (pg_temp.row_of('asg', 'Sl Reabrir') ->> 'auto_hidden'),
  'false/false', 'reabierto: vuelve a verse en Clientes asignados');
select is(pg_temp.row_of('asg', 'Sl Activo') ->> 'hidden' || '/' || (pg_temp.row_of('asg', 'Sl Activo') ->> 'auto_hidden'),
  'true/false', 'ocultado a mano: hidden sin auto_hidden');

-- Permisos (criterio 9) ------------------------------------------------------------------------------------------------
select tests.login_as('00000000-0000-4000-8000-000000000004');
select throws_ok($$ select public.list_agent_assigned('{"from":"2025-07-15","to":"2025-07-15","actor_id":"00000000-0000-4000-8000-000000000004"}') $$,
  'P0001', 'forbidden', 'auxiliar: Clientes asignados prohibido');
select throws_ok($$ select public.list_followup_status('{"from":"2025-07-14","to":"2025-07-14"}') $$,
  'P0001', 'forbidden', 'auxiliar: Seguimientos prohibido');
select tests.login_as('00000000-0000-4000-8000-000000000007');
select throws_ok($$ select public.list_followup_status('{"from":"2025-07-14","to":"2025-07-14","branch_id":5}') $$,
  'P0001', 'forbidden', 'encargado de Trinidad: Verdolago prohibido');

select * from finish();
rollback;
