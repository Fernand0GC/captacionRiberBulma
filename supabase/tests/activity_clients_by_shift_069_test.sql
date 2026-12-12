-- Spec 069: clientes distintos por turno en Actividad (clients_morning / clients_afternoon con public.shift_for).
begin;
select plan(14);

-- Personas del seed: 02 gerente, 03 encargado Verdolago (5), 04 auxiliar Verdolago, 07 encargado Trinidad (7).
-- Datos en junio de 2025 para no chocar con demo ni con otras pruebas.
insert into public.prospects (id, full_name, phone_raw, phone_norm, branch_id, created_by, client_created_at, shift,
  stage, assigned_to, status)
values
  ('01900000-0000-7000-8000-0000000069a1', 'Turno Cli A', '79169001', '79169001', 5, '00000000-0000-4000-8000-000000000006', '2025-06-01 09:00-04', 'morning', 'followup', '00000000-0000-4000-8000-000000000004', 'active'),
  ('01900000-0000-7000-8000-0000000069a2', 'Turno Cli B', '79169002', '79169002', 5, '00000000-0000-4000-8000-000000000006', '2025-06-01 09:00-04', 'morning', 'followup', '00000000-0000-4000-8000-000000000004', 'active');

insert into public.followups (id, prospect_id, contacted_at, result, method, effective, actor_id) values
  -- Auxiliar 04, 10/06: A a las 10:00 (llamada) y 15:00 (mensaje) = mañana y tarde; B dos veces en la mañana.
  ('01900000-0000-7000-8000-0000000069b1', '01900000-0000-7000-8000-0000000069a1', '2025-06-10 10:00-04', 'no_answer', 'call', false, '00000000-0000-4000-8000-000000000004'),
  ('01900000-0000-7000-8000-0000000069b2', '01900000-0000-7000-8000-0000000069a1', '2025-06-10 15:00-04', 'looking_product', 'message', true, '00000000-0000-4000-8000-000000000004'),
  ('01900000-0000-7000-8000-0000000069b3', '01900000-0000-7000-8000-0000000069a2', '2025-06-10 09:00-04', 'no_answer', 'call', false, '00000000-0000-4000-8000-000000000004'),
  ('01900000-0000-7000-8000-0000000069b4', '01900000-0000-7000-8000-0000000069a2', '2025-06-10 11:00-04', 'no_answer', 'whatsapp_call', false, '00000000-0000-4000-8000-000000000004'),
  -- Encargado 03, 10/06 16:00: también atiende a A en la tarde.
  ('01900000-0000-7000-8000-0000000069b5', '01900000-0000-7000-8000-0000000069a1', '2025-06-10 16:00-04', 'no_answer', 'call', false, '00000000-0000-4000-8000-000000000003');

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

-- Criterios 1 y 2: encargado de Verdolago, un día
select tests.login_as('00000000-0000-4000-8000-000000000003');
insert into r values ('d', public.agent_activity('{"from":"2025-06-10","to":"2025-06-10"}'));
select is((pg_temp.row_of('d', '00000000-0000-4000-8000-000000000004') ->> 'clients')::int, 2, 'clientes distintos del día');
select is((pg_temp.row_of('d', '00000000-0000-4000-8000-000000000004') ->> 'clients_morning')::int, 2, 'mañana: A y B (B dos veces cuenta 1)');
select is((pg_temp.row_of('d', '00000000-0000-4000-8000-000000000004') ->> 'clients_afternoon')::int, 1, 'tarde: A (el mensaje también cuenta)');
select is((pg_temp.row_of('d', '00000000-0000-4000-8000-000000000003') ->> 'clients_morning')::int, 0, 'encargado: nada en la mañana');
select is((pg_temp.row_of('d', '00000000-0000-4000-8000-000000000003') ->> 'clients_afternoon')::int, 1, 'encargado: A en la tarde');
select ok((select bool_and((x ->> 'clients_morning')::int <= (x ->> 'clients')::int
                       and (x ->> 'clients_afternoon')::int <= (x ->> 'clients')::int
                       and (x ->> 'clients_morning')::int + (x ->> 'clients_afternoon')::int >= (x ->> 'clients')::int)
           from r, jsonb_array_elements(v -> 'rows') x where k = 'd'), 'invariante por persona: cada turno ≤ clientes ≤ M + T');

-- Criterio 4: gerente, por sucursal (clientes distintos de la sucursal)
select tests.login_as('00000000-0000-4000-8000-000000000002');
insert into r values ('g', public.agent_activity('{"from":"2025-06-10","to":"2025-06-10"}'));
select is((pg_temp.branch_of('g', 5) ->> 'clients_morning')::int, 2, 'por sucursal: mañana A y B');
select is((pg_temp.branch_of('g', 5) ->> 'clients_afternoon')::int, 1, 'por sucursal: tarde solo A (auxiliar y encargado = 1 cliente)');
select ok((select bool_and((x ->> 'clients_morning')::int + (x ->> 'clients_afternoon')::int >= (x ->> 'clients')::int)
           from r, jsonb_array_elements(v -> 'by_branch') x where k = 'g'), 'invariante por sucursal: clientes ≤ M + T');

-- Criterio 9: las llamadas por turno de la 066 siguen
select is((pg_temp.row_of('g', '00000000-0000-4000-8000-000000000004') ->> 'calls_morning')::int, 3, '066 intacta: 3 llamadas de mañana');
select is((pg_temp.row_of('g', '00000000-0000-4000-8000-000000000004') ->> 'calls_afternoon')::int, 0, '066 intacta: el mensaje de la tarde no es llamada');

-- Criterio 7: alcance y permisos sin cambio
select tests.login_as('00000000-0000-4000-8000-000000000007');
insert into r values ('t', public.agent_activity('{"from":"2025-06-10","to":"2025-06-10"}'));
select is(coalesce((pg_temp.row_of('t', '00000000-0000-4000-8000-000000000004') ->> 'clients_morning')::int, 0), 0, 'Trinidad no cuenta clientes de Verdolago');
select throws_ok($$ select public.agent_activity('{"branch_id":5}') $$, 'P0001', 'forbidden', 'encargado de Trinidad: Verdolago prohibido');
select tests.login_as('00000000-0000-4000-8000-000000000004');
select throws_ok($$ select public.agent_activity('{}') $$, 'P0001', 'forbidden', 'auxiliar: prohibido');

select * from finish();
rollback;
