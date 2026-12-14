begin;
select plan(45);

-- Spec 072: turno de encargada. Una sales_lead de turno ve todas las sucursales activas ese día (hora Bolivia)
-- con su mismo rol; al día siguiente vuelve a las suyas sin que nadie haga nada.
-- Usuarios del seed: 1 admin, 2 gerente, 3 enc.verdolago, 9 jefe.ventas (Verdolago 5 y Trinidad 7).
-- Este test crea 72a1 «Jefa Otra Prueba» (sales_lead, Cobija 2) y 72a2 (sales_lead dada de baja).

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', id::uuid, 'authenticated', 'authenticated', email, now(), now()
from (values
  ('00000000-0000-4000-8000-0000000072a1', 'jefe.otra072@captacion.riberbulma.local'),
  ('00000000-0000-4000-8000-0000000072a2', 'jefe.baja072@captacion.riberbulma.local')) as u(id, email);
insert into public.profiles (id, username, full_name, role, branch_id, contract_type, active, deactivated_at) values
  ('00000000-0000-4000-8000-0000000072a1', 'jefe.otra072', 'Jefa Otra Prueba', 'sales_lead', null, 'permanent', true, null),
  ('00000000-0000-4000-8000-0000000072a2', 'jefe.baja072', 'Jefa Baja Prueba', 'sales_lead', null, 'permanent', false, now());
insert into public.profile_branches (profile_id, branch_id) values ('00000000-0000-4000-8000-0000000072a1', 2);

-- Independiente de datos previos (QA del navegador): tabla vacía e historial contado desde aquí.
delete from public.duty_shifts;

create temp table k as
select (now() at time zone 'America/La_Paz')::date as today,
       (select array_agg(id order by id) from public.branches where active) as all_active,
       (select count(*)::int from public.audit_log where table_name = 'duty_shifts') as audit0,
       (select count(*)::int from public.audit_log where table_name = 'duty_shifts' and new is null) as bajas0,
       '00000000-0000-4000-8000-000000000009'::uuid as jefe,
       '00000000-0000-4000-8000-0000000072a1'::uuid as otra,
       '00000000-0000-4000-8000-0000000072a2'::uuid as baja;
grant select on k to authenticated;

-- Llama a una función como el usuario dado y vuelve a postgres (para las internas sin grant).
create function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
end $$;

-- ===== Estructura y acceso directo =====
select has_table('public', 'duty_shifts', 'RF-01: existe duty_shifts');
select col_is_unique('public', 'duty_shifts', 'work_date', 'RF-01/D2: una sola encargada por fecha');
select is(has_table_privilege('authenticated', 'public.duty_shifts', 'select'), false,
  'RF-01: authenticated no lee la tabla directo');
select is(has_function_privilege('authenticated', 'public.effective_branches(uuid)', 'execute'), false,
  'RF-03: effective_branches es interna');
select is(has_function_privilege('authenticated', 'public._duty_today(uuid)', 'execute'), false,
  'RF-02: _duty_today es interna');

-- ===== Antes del turno =====
select tests.login_as('00000000-0000-4000-8000-000000000009');
select is(public.my_branches(), array[5, 7]::smallint[], 'H2: sin turno, la jefa ve solo las suyas');
select is(public.manages_branch(2::smallint), false, 'H2: sin turno no maneja Cobija');
select is(public.duty_today(), null::jsonb, 'H3.2: sin turno hoy, duty_today es null');

-- ===== Permisos de duty_set (D4) =====
select throws_ok($$ select public.duty_set((select today from k), (select jefe from k)) $$,
  'P0001', 'forbidden', 'D4: una sales_lead no asigna turnos');
reset role;
select tests.login_as('00000000-0000-4000-8000-000000000003');
select throws_ok($$ select public.duty_set((select today from k), (select jefe from k)) $$,
  'P0001', 'forbidden', 'D4: una encargada de sucursal no asigna turnos');
select throws_ok($$ select public.duty_list((select today from k), (select today from k) + 60) $$,
  'P0001', 'forbidden', 'D11: una encargada de sucursal no ve el calendario');
select lives_ok($$ select public.duty_today() $$, 'H3.1: una encargada sí puede preguntar el turno de hoy');
reset role;

-- ===== Reglas de duty_set =====
select tests.login_as('00000000-0000-4000-8000-000000000002');
select throws_ok($$ select public.duty_set((select today from k) - 1, (select jefe from k)) $$,
  'P0001', 'past_date', 'D8: no se asigna un día pasado');
select throws_ok($$ select public.duty_set((select today from k), '00000000-0000-4000-8000-000000000003') $$,
  'P0001', 'not_sales_lead', 'D3: una branch_manager no puede quedar de turno');
select throws_ok($$ select public.duty_set((select today from k), (select baja from k)) $$,
  'P0001', 'not_sales_lead', 'D3: una sales_lead dada de baja no puede quedar de turno');

select is(public.duty_set((select today from k), (select jefe from k)) ->> 'replaced_profile_id', null,
  'H1.2: gerencia asigna hoy a la jefa (no reemplaza a nadie)');
reset role;

-- ===== Durante el turno (D5, D6, D7) =====
select tests.login_as('00000000-0000-4000-8000-000000000009');
select is(public.my_branches(), (select all_active from k), 'H2.1: de turno, my_branches = todas las activas');
select is(public.manages_branch(2::smallint), true, 'H2.1: de turno maneja Cobija');
select is(public.duty_today() ->> 'full_name', 'Jefe de Ventas Prueba', 'H3.1: duty_today nombra a la encargada');
select lives_ok($$ select public.org_list((select today from k), (select today from k), array[2]::smallint[]) $$,
  'H2.1: org_list abre Cobija sin forbidden');
select lives_ok($$ select public.org_calendar((select today from k), (select today from k), 2::smallint) $$,
  'H2.1: org_calendar abre Cobija sin forbidden');
select is(public.referral_branches(null), (select array_agg(id order by id) from public.branches where active),
  'H2.1: Referidos ofrece todas las activas');
reset role;
select pg_temp.as_user('00000000-0000-4000-8000-000000000009');
select is(public.scoped_branches(null), (select all_active from k), 'H2.1: Panel «Todas mis sucursales» = todas');
select is(public.scoped_branch(null), 5::smallint, 'RF-05: scoped_branch sin pedido sigue en su primera asignada');
select is(public.scoped_branch(2::smallint), 2::smallint, 'RF-05: scoped_branch acepta Cobija de turno');
select is(public._alert_branches((select jefe from k)), (select all_active from k), 'D6: alertas de todas ese día');
select is((select array_agg(branch_id order by branch_id) from public.profile_branches where profile_id = (select jefe from k)),
  array[5, 7]::smallint[], 'D5: profile_branches no cambia');
select is((select role::text from public.profiles where id = (select jefe from k)), 'sales_lead', 'D5: el rol no cambia');
select isnt(coalesce(public.branch_lead_names(2::smallint), ''), 'Jefe de Ventas Prueba',
  'D9: el rótulo «Gerente:» de Cobija no pasa a la encargada');
select is(public._alert_branches((select otra from k)), array[2]::smallint[], 'D6: la otra nacional sigue con las suyas');

-- ===== Reemplazo (D2) e historial (D8) =====
select tests.login_as('00000000-0000-4000-8000-000000000001');
select is(public.duty_set((select today from k), (select otra from k)) ->> 'replaced_name', 'Jefe de Ventas Prueba',
  'D2: asignar otra reemplaza y avisa a quién');
select is(public.duty_set((select today from k), (select otra from k)) ->> 'replaced_profile_id', null,
  'D2: repetir la misma persona no reemplaza a nadie');
reset role;
select is((select count(*)::int from public.audit_log where table_name = 'duty_shifts') - (select audit0 from k), 2,
  'D8: alta y cambio quedan en audit_log; repetir no escribe');
select pg_temp.as_user('00000000-0000-4000-8000-000000000009');
select is(public.effective_branches((select jefe from k)), array[5, 7]::smallint[], 'D7: reemplazada, vuelve a las suyas');
select is(public.effective_branches((select otra from k)), (select all_active from k), 'D2: la nueva ve todas');
reset role;

-- ===== Turno de mañana no cuenta hoy =====
insert into public.duty_shifts (work_date, profile_id, created_by)
values ((select today from k) + 1, (select jefe from k), '00000000-0000-4000-8000-000000000002');
select is(public.effective_branches((select jefe from k)), array[5, 7]::smallint[], 'H2.3: turno de mañana no cuenta hoy');

-- ===== duty_list =====
select tests.login_as('00000000-0000-4000-8000-000000000009');
select is((public.duty_list((select today from k), (select today from k) + 60) ->> 'can_edit')::boolean, false,
  'D4: la nacional ve el calendario en solo lectura');
select is(jsonb_array_length(public.duty_list((select today from k), (select today from k) + 60) -> 'rows'), 2,
  'H1.1: lista hoy y mañana');
reset role;
select tests.login_as('00000000-0000-4000-8000-000000000002');
select is((select array_agg(c ->> 'full_name' order by c ->> 'full_name')
  from jsonb_array_elements(public.duty_list((select today from k), (select today from k) + 60) -> 'candidates') c
  where c ->> 'id' in ((select jefe from k)::text, (select otra from k)::text, (select baja from k)::text)),
  array['Jefa Otra Prueba', 'Jefe de Ventas Prueba'], 'D3: candidatas = sales_lead activas');
select throws_ok($$ select public.duty_list((select today from k), (select today from k) + 401) $$,
  'P0001', 'range_too_long', 'RF-07: rango máximo');

-- ===== duty_clear =====
select throws_ok($$ select public.duty_clear((select today from k) + 30) $$,
  'P0001', 'not_found', 'RF-09: quitar una fecha sin turno');
select lives_ok($$ select public.duty_clear((select today from k)) $$, 'H1.5: gerencia quita el turno de hoy');
reset role;
select is(public.effective_branches((select otra from k)), array[2]::smallint[], 'H1.5: al quitarlo vuelve a las suyas');
select is((select count(*)::int from public.audit_log where table_name = 'duty_shifts' and new is null) - (select bajas0 from k), 1,
  'D8: la baja queda en audit_log');

-- Día pasado: queda fijo.
insert into public.duty_shifts (work_date, profile_id, created_by)
values ((select today from k) - 7, (select jefe from k), '00000000-0000-4000-8000-000000000002');
select tests.login_as('00000000-0000-4000-8000-000000000002');
select throws_ok($$ select public.duty_clear((select today from k) - 7) $$,
  'P0001', 'past_date', 'D8: un turno pasado no se quita');
reset role;

select * from finish();
rollback;
