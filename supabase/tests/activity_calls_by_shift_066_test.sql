-- Spec 066: llamadas por turno en Actividad (calls_morning / calls_afternoon con public.shift_for).
begin;
select plan(14);

-- Personas del seed: 02 gerente, 03 encargado Verdolago (5), 04 auxiliar Verdolago, 07 encargado Trinidad (7).
-- Datos en mayo de 2025 para no chocar con demo ni con otras pruebas.
insert into public.prospects (id, full_name, phone_raw, phone_norm, branch_id, created_by, client_created_at, shift,
  stage, assigned_to, status)
values
  ('01900000-0000-7000-8000-0000000066a1', 'Turno Cliente A', '79166001', '79166001', 5, '00000000-0000-4000-8000-000000000006', '2025-05-01 09:00-04', 'morning', 'followup', '00000000-0000-4000-8000-000000000004', 'active'),
  ('01900000-0000-7000-8000-0000000066a2', 'Turno Cliente B', '79166002', '79166002', 5, '00000000-0000-4000-8000-000000000006', '2025-05-01 09:00-04', 'morning', 'followup', '00000000-0000-4000-8000-000000000004', 'active');

insert into public.followups (id, prospect_id, contacted_at, result, method, effective, actor_id) values
  -- Auxiliar 04, 20/05 (hora La Paz): llamadas 09:10 y 12:59 = mañana; 13:00 y WhatsApp 16:00 = tarde; el mensaje no cuenta.
  ('01900000-0000-7000-8000-0000000066b1', '01900000-0000-7000-8000-0000000066a1', '2025-05-20 09:10-04', 'no_answer', 'call', false, '00000000-0000-4000-8000-000000000004'),
  ('01900000-0000-7000-8000-0000000066b2', '01900000-0000-7000-8000-0000000066a1', '2025-05-20 12:59-04', 'looking_product', 'call', true, '00000000-0000-4000-8000-000000000004'),
  ('01900000-0000-7000-8000-0000000066b3', '01900000-0000-7000-8000-0000000066a2', '2025-05-20 13:00-04', 'no_answer', 'call', false, '00000000-0000-4000-8000-000000000004'),
  ('01900000-0000-7000-8000-0000000066b4', '01900000-0000-7000-8000-0000000066a2', '2025-05-20 10:00-04', 'looking_product', 'message', true, '00000000-0000-4000-8000-000000000004'),
  ('01900000-0000-7000-8000-0000000066b5', '01900000-0000-7000-8000-0000000066a2', '2025-05-20 16:00-04', 'no_answer', 'whatsapp_call', false, '00000000-0000-4000-8000-000000000004'),
  -- Encargado 03, 20/05 13:30: tarde con corte 13:00, mañana con corte 14:00.
  ('01900000-0000-7000-8000-0000000066b6', '01900000-0000-7000-8000-0000000066a1', '2025-05-20 13:30-04', 'no_answer', 'call', false, '00000000-0000-4000-8000-000000000003'),
  -- Auxiliar 04, 21/05 08:00: solo entra en el rango de dos días.
  ('01900000-0000-7000-8000-0000000066b7', '01900000-0000-7000-8000-0000000066a1', '2025-05-21 08:00-04', 'no_answer', 'call', false, '00000000-0000-4000-8000-000000000004');

create temp table r (k text primary key, v jsonb);
grant all on r to authenticated;
create function pg_temp.row_of(k text, actor uuid) returns jsonb language sql as $$
  select x from r, jsonb_array_elements(r.v -> 'rows') x where r.k = $1 and x ->> 'actor_id' = $2::text
$$;
create function pg_temp.branch_of(k text, branch int) returns jsonb language sql as $$
  select x from r, jsonb_array_elements(r.v -> 'by_branch') x where r.k = $1 and (x ->> 'branch_id')::int = $2
$$;
grant execute on function pg_temp.row_of(text, uuid) to authenticated;
grant execute on function pg_temp.branch_of(text, int) to authenticated;

-- H1.1 / H1.2: un día, encargado de Verdolago
select tests.login_as('00000000-0000-4000-8000-000000000003');
insert into r values ('d', public.agent_activity('{"from":"2025-05-20","to":"2025-05-20"}'));
select is((pg_temp.row_of('d', '00000000-0000-4000-8000-000000000004') ->> 'calls')::int, 4, 'llamadas del día: el mensaje no cuenta');
select is((pg_temp.row_of('d', '00000000-0000-4000-8000-000000000004') ->> 'calls_morning')::int, 2, 'mañana: 09:10 y 12:59');
select is((pg_temp.row_of('d', '00000000-0000-4000-8000-000000000004') ->> 'calls_afternoon')::int, 2, 'tarde: 13:00 en punto y WhatsApp 16:00');
select is((pg_temp.row_of('d', '00000000-0000-4000-8000-000000000003') ->> 'calls_afternoon')::int, 1, 'encargado: 13:30 es tarde con corte 13:00');
select ok((select bool_and((x ->> 'calls_morning')::int + (x ->> 'calls_afternoon')::int = (x ->> 'calls')::int)
           from r, jsonb_array_elements(v -> 'rows') x where k = 'd'), 'invariante por persona: mañana + tarde = llamadas');

-- H1.5: rango de dos días, cada llamada según su propia hora
insert into r values ('w', public.agent_activity('{"from":"2025-05-20","to":"2025-05-21"}'));
select is((pg_temp.row_of('w', '00000000-0000-4000-8000-000000000004') ->> 'calls_morning')::int, 3, 'rango: suma la mañana del 21/05');
select is((pg_temp.row_of('w', '00000000-0000-4000-8000-000000000004') ->> 'calls_afternoon')::int, 2, 'rango: tarde sin cambios');

-- H1.6: gerente, tabla por sucursal
select tests.login_as('00000000-0000-4000-8000-000000000002');
insert into r values ('g', public.agent_activity('{"from":"2025-05-20","to":"2025-05-20"}'));
select is((pg_temp.branch_of('g', 5) ->> 'calls_morning')::int, 2, 'por sucursal: mañana de Verdolago');
select is((pg_temp.branch_of('g', 5) ->> 'calls_afternoon')::int, 3, 'por sucursal: tarde de Verdolago (auxiliar + encargado)');
select ok((select bool_and((x ->> 'calls_morning')::int + (x ->> 'calls_afternoon')::int = (x ->> 'calls')::int)
           from r, jsonb_array_elements(v -> 'by_branch') x where k = 'g'), 'invariante por sucursal: mañana + tarde = llamadas');

-- H2.2: alcance — el encargado de Trinidad no ve las llamadas de Verdolago
select tests.login_as('00000000-0000-4000-8000-000000000007');
insert into r values ('t', public.agent_activity('{"from":"2025-05-20","to":"2025-05-20"}'));
select is(coalesce((pg_temp.row_of('t', '00000000-0000-4000-8000-000000000004') ->> 'calls_morning')::int, 0), 0, 'Trinidad no cuenta llamadas de clientes de Verdolago');

-- H1.7: la hora de corte se lee de settings (sin cambiar el código)
reset role;
update public.settings set value = '"14:00"' where key = 'shift_cutoff';
select tests.login_as('00000000-0000-4000-8000-000000000003');
insert into r values ('c', public.agent_activity('{"from":"2025-05-20","to":"2025-05-20"}'));
select is((pg_temp.row_of('c', '00000000-0000-4000-8000-000000000003') ->> 'calls_morning')::int, 1, 'corte 14:00: la llamada de las 13:30 pasa a mañana');
select is((pg_temp.row_of('c', '00000000-0000-4000-8000-000000000004') ->> 'calls_morning')::int, 3, 'corte 14:00: la de las 13:00 también es mañana');

-- H2.1: permisos sin cambios
select tests.login_as('00000000-0000-4000-8000-000000000004');
select throws_ok($$ select public.agent_activity('{}') $$, 'P0001', 'forbidden', 'auxiliar: prohibido');

select * from finish();
rollback;
