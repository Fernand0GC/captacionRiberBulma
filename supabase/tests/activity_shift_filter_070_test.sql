-- Spec 070: filtro de turno en Actividad (f.shift en agent_activity y list_agent_contacts).
begin;
select plan(27);

-- Personas del seed: 02 gerente, 03 encargado Verdolago (5), 04 auxiliar Verdolago, 07 encargado Trinidad (7).
-- Datos en julio de 2025 para no chocar con demo ni con otras pruebas.
insert into public.prospects (id, full_name, phone_raw, phone_norm, branch_id, created_by, client_created_at, shift,
  stage, assigned_to, status)
values
  ('01900000-0000-7000-8000-0000000070a1', 'Filtro Cli A', '79170001', '79170001', 5, '00000000-0000-4000-8000-000000000006', '2025-07-01 09:00-04', 'morning', 'followup', '00000000-0000-4000-8000-000000000004', 'active'),
  ('01900000-0000-7000-8000-0000000070a2', 'Filtro Cli B', '79170002', '79170002', 5, '00000000-0000-4000-8000-000000000006', '2025-07-01 09:00-04', 'morning', 'followup', '00000000-0000-4000-8000-000000000004', 'active');

-- Auxiliar 04, 10/07 (hora La Paz).
--   Mañana: A llamada 09:00 (primer contacto, no contestó) y A llamada 12:59 (recontacto, efectiva).
--   Tarde:  B mensaje 15:00 con visita pactada (primer contacto) y A mensaje 15:30 (recontacto de la mañana).
insert into public.followups (id, prospect_id, contacted_at, result, method, effective, visit_at, actor_id) values
  ('01900000-0000-7000-8000-0000000070b1', '01900000-0000-7000-8000-0000000070a1', '2025-07-10 09:00-04', 'no_answer', 'call', false, null, '00000000-0000-4000-8000-000000000004'),
  ('01900000-0000-7000-8000-0000000070b2', '01900000-0000-7000-8000-0000000070a1', '2025-07-10 12:59-04', 'looking_product', 'call', true, null, '00000000-0000-4000-8000-000000000004'),
  ('01900000-0000-7000-8000-0000000070b3', '01900000-0000-7000-8000-0000000070a2', '2025-07-10 15:00-04', 'visit_store', 'message', true, '2025-07-12 10:00-04', '00000000-0000-4000-8000-000000000004'),
  ('01900000-0000-7000-8000-0000000070b4', '01900000-0000-7000-8000-0000000070a1', '2025-07-10 15:30-04', 'looking_product', 'message', true, null, '00000000-0000-4000-8000-000000000004');

-- B se le asignó a la auxiliar a las 08:00 (carga del día: no depende del turno).
insert into public.assignment_events (prospect_id, from_user, to_user, actor_id, created_at) values
  ('01900000-0000-7000-8000-0000000070a2', null, '00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000003', '2025-07-10 08:00-04');

create temp table r (k text primary key, v jsonb);
grant all on r to authenticated;
create function pg_temp.m(k text, metric text) returns int language sql as $$
  select (x ->> metric)::int from r, jsonb_array_elements(r.v -> 'rows') x
  where r.k = $1 and x ->> 'actor_id' = '00000000-0000-4000-8000-000000000004'
$$;
create function pg_temp.b(k text, metric text) returns int language sql as $$
  select (x ->> metric)::int from r, jsonb_array_elements(r.v -> 'by_branch') x where r.k = $1 and (x ->> 'branch_id')::int = 5
$$;
create function pg_temp.detail(shift text, metric text) returns int language sql as $$
  select (public.list_agent_contacts(jsonb_build_object('from', '2025-07-10', 'to', '2025-07-10',
    'actor_id', '00000000-0000-4000-8000-000000000004', 'metric', metric, 'shift', shift)) ->> 'total')::int
$$;
grant execute on function pg_temp.m(text, text), pg_temp.b(text, text), pg_temp.detail(text, text) to authenticated;

select tests.login_as('00000000-0000-4000-8000-000000000003');
insert into r values ('all', public.agent_activity('{"from":"2025-07-10","to":"2025-07-10"}'));
insert into r values ('am',  public.agent_activity('{"from":"2025-07-10","to":"2025-07-10","shift":"morning"}'));
insert into r values ('pm',  public.agent_activity('{"from":"2025-07-10","to":"2025-07-10","shift":"afternoon"}'));
insert into r values ('nul', public.agent_activity('{"from":"2025-07-10","to":"2025-07-10","shift":""}'));

-- H1.3: sin turno = todo el día, igual que antes
select is(pg_temp.m('all', 'total'), 4, 'todo el día: 4 contactos');
select is(pg_temp.m('nul', 'total'), 4, 'shift vacío = todo el día');

-- H1.1: mañana
select is(pg_temp.m('am', 'calls'), 2, 'mañana: 2 llamadas');
select is(pg_temp.m('am', 'messages'), 0, 'mañana: 0 mensajes');
select is(pg_temp.m('am', 'visits'), 0, 'mañana: 0 visitas');
select is(pg_temp.m('am', 'effective'), 1, 'mañana: 1 efectivo');
select is(pg_temp.m('am', 'total'), 2, 'mañana: total 2');
select is(pg_temp.m('am', 'clients'), 1, 'mañana: 1 cliente (A)');

-- H1.1 / H1.2: tarde
select is(pg_temp.m('pm', 'calls'), 0, 'tarde: 0 llamadas');
select is(pg_temp.m('pm', 'visits'), 1, 'tarde: 1 visita pactada');
select is(pg_temp.m('pm', 'total'), 2, 'tarde: total 2');
select is(pg_temp.m('pm', 'clients'), 2, 'tarde: 2 clientes (A y B)');

-- H1.6: primer contacto / recontacto miran toda la historia
select is(pg_temp.m('pm', 'first_contacts'), 1, 'tarde: B es primer contacto');
select is(pg_temp.m('pm', 'recontacts'), 1, 'tarde: A a las 15:30 es recontacto (ya tenía contacto en la mañana)');
select is(pg_temp.m('am', 'recontacts'), 1, 'mañana: A a las 12:59 es recontacto');

-- H1.5: Asignados no cambia con el turno
select is(pg_temp.m('pm', 'assigned'), pg_temp.m('all', 'assigned'), 'tarde: Asignados igual que todo el día');
select is(pg_temp.m('am', 'assigned'), 1, 'mañana: Asignados 1 (asignado a las 08:00)');

-- H2.1: el detalle respeta el turno y coincide con la celda
select is(pg_temp.detail('morning', 'calls'), pg_temp.m('am', 'calls'), 'detalle mañana llamadas = celda');
select is(pg_temp.detail('afternoon', 'all'), pg_temp.m('pm', 'total'), 'detalle tarde todos = celda');
select is(pg_temp.detail('afternoon', 'recontact'), 1, 'detalle tarde recontacto = 1');

-- H1.4: tabla por sucursal (gerente)
select tests.login_as('00000000-0000-4000-8000-000000000002');
insert into r values ('gam', public.agent_activity('{"from":"2025-07-10","to":"2025-07-10","shift":"morning"}'));
insert into r values ('gpm', public.agent_activity('{"from":"2025-07-10","to":"2025-07-10","shift":"afternoon"}'));
select is(pg_temp.b('gam', 'total'), 2, 'por sucursal mañana: 2');
select is(pg_temp.b('gpm', 'total'), 2, 'por sucursal tarde: 2');
select is(pg_temp.b('gpm', 'assigned'), 1, 'por sucursal tarde: Asignados del día completo');

-- H3.2: valor inválido
select throws_ok($$ select public.agent_activity('{"shift":"noche"}') $$, 'P0001', 'invalid_input', 'agent_activity: turno inválido');
select throws_ok($$ select public.list_agent_contacts('{"actor_id":"00000000-0000-4000-8000-000000000004","shift":"noche"}') $$, 'P0001', 'invalid_input', 'list_agent_contacts: turno inválido');

-- H3.1: permisos sin cambio
select tests.login_as('00000000-0000-4000-8000-000000000004');
select throws_ok($$ select public.agent_activity('{"shift":"morning"}') $$, 'P0001', 'forbidden', 'auxiliar: agent_activity prohibido');
select throws_ok($$ select public.list_agent_contacts('{"actor_id":"00000000-0000-4000-8000-000000000004","shift":"morning"}') $$, 'P0001', 'forbidden', 'auxiliar: detalle prohibido');

select * from finish();
rollback;
