begin;
select plan(10);

-- Spec 067: el rótulo «Gerente:» de Planificación muestra en vivo a la gerente nacional (sales_lead activa)
-- asignada hoy a la sucursal por profile_branches, no el lead_id guardado al crear la asignación.
-- Usuarios del seed: 2 gerente, 3 enc.verdolago, 4 aux.verdolago, 7 enc.trinidad,
-- 9 jefe.ventas (Verdolago y Trinidad), 10 cobros (tiene Verdolago en profile_branches).
update public.org_channels set uses_call_list = false;
update public.org_subchannels set uses_call_list = false;
insert into public.profile_permissions (profile_id, permission) values
  ('00000000-0000-4000-8000-000000000003', 'plan') on conflict do nothing;
delete from public.org_assignments where branch_id in (5, 7);
create or replace function public.org_day_close_since() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'America/La_Paz')::date - 30 $$;

create temp table k as
select (now() at time zone 'America/La_Paz')::date as today,
       (select id from public.org_strategies where name = 'Calle') as calle,
       (select id from public.org_channels where name = 'Activación') as activacion,
       (select id from public.org_subchannels where name = 'Activaciones en barrios') as barrios;
grant select on k to authenticated;
create temp table ids (name text, id uuid);
grant all on ids to authenticated;

create function pg_temp.payload(p_start text) returns jsonb
language sql as $$
  select jsonb_build_object('branch_id', 5, 'work_date', (select today from k), 'shift', 'morning',
    'start_time', p_start, 'end_time', (p_start::time + interval '30 minutes')::time::text,
    'profile_id', '00000000-0000-4000-8000-000000000004', 'strategy_id', (select calle from k),
    'channel_id', (select activacion from k), 'subchannel_id', (select barrios from k), 'place', 'Barrio', 'goal', 10)
$$;
grant execute on function pg_temp.payload(text) to authenticated;

-- «lead» de una asignación creada por este test, tal como la lee org_list (ayer a hoy).
create function pg_temp.lead_of(p_name text) returns text
language sql as $$
  select r ->> 'lead' from jsonb_array_elements(
    public.org_list((select today from k) - 1, (select today from k)) -> 'rows') r
  where r ->> 'id' = (select id::text from ids where name = p_name)
$$;
grant execute on function pg_temp.lead_of(text) to authenticated;
create function pg_temp.visible(p_name text) returns boolean
language sql as $$
  select exists (select 1 from jsonb_array_elements(
    public.org_list((select today from k) - 1, (select today from k)) -> 'rows') r
  where r ->> 'id' = (select id::text from ids where name = p_name))
$$;
grant execute on function pg_temp.visible(text) to authenticated;

-- Dos asignaciones de Verdolago creadas por la encargada.
select tests.login_as('00000000-0000-4000-8000-000000000003');
insert into ids select 'hoy', public.org_save(pg_temp.payload('09:00'));
insert into ids select 'ayer', public.org_save(pg_temp.payload('10:00'));
reset role;

-- Caracterización: al crear, la asignación guarda a la nacional de la sucursal.
select is((select lead_id from public.org_assignments where id = (select id from ids where name = 'hoy')),
  '00000000-0000-4000-8000-000000000009'::uuid, 'caracterización: org_save guarda lead_id = branch_lead');

-- Congelado viejo: lead_id apunta a otra persona (como Fabricio en Cobija); una de ellas es de ayer.
update public.org_assignments set lead_id = '00000000-0000-4000-8000-000000000002'
  where id in (select id from ids);
update public.org_assignments set work_date = (select today from k) - 1
  where id = (select id from ids where name = 'ayer');

select tests.login_as('00000000-0000-4000-8000-000000000002');
-- CA1
select is(pg_temp.lead_of('hoy'), 'Jefe de Ventas Prueba',
  'CA1: muestra a la nacional asignada hoy a la sucursal, no el lead_id guardado');
-- CA2
select is(pg_temp.lead_of('ayer'), 'Jefe de Ventas Prueba',
  'CA2: en días pasados también muestra a la nacional de hoy');
reset role;

-- CA3: dos sales_lead activos en la sucursal → ambos, alfabético, separados por « · ».
update public.profiles set role = 'sales_lead', full_name = 'Ana Segunda Nacional'
  where id = '00000000-0000-4000-8000-000000000010';
select tests.login_as('00000000-0000-4000-8000-000000000002');
select is(pg_temp.lead_of('hoy'), 'Ana Segunda Nacional · Jefe de Ventas Prueba',
  'CA3: con dos nacionales en la sucursal se muestran ambas en orden alfabético');
reset role;

-- CA4: la dada de baja no se muestra.
update public.profiles set active = false, deactivated_at = now() where id = '00000000-0000-4000-8000-000000000010';
select tests.login_as('00000000-0000-4000-8000-000000000002');
select is(pg_temp.lead_of('hoy'), 'Jefe de Ventas Prueba', 'CA4: una nacional dada de baja no se muestra');
reset role;

-- Solo cuentan sales_lead: otro rol con la sucursal en profile_branches no es «Gerente».
update public.profiles set active = true, deactivated_at = null, role = 'collections' where id = '00000000-0000-4000-8000-000000000010';
select tests.login_as('00000000-0000-4000-8000-000000000002');
select is(pg_temp.lead_of('hoy'), 'Jefe de Ventas Prueba', 'CA4: solo cuenta el rol sales_lead');
reset role;

-- CA4/CA7: sucursal sin nacional → lead null (la app muestra «Sin gerente») y la lista carga igual.
delete from public.profile_branches where branch_id = 5;
select tests.login_as('00000000-0000-4000-8000-000000000002');
select ok(pg_temp.visible('hoy'), 'CA7: sin nacional la planificación carga igual');
select is(pg_temp.lead_of('hoy'), null, 'CA4: sin nacional activa, lead es null («Sin gerente»)');

-- CA6: permisos sin cambios.
select tests.login_as('00000000-0000-4000-8000-000000000003');
select ok(pg_temp.visible('hoy'), 'CA6: la encargada sigue viendo su sucursal');
select tests.login_as('00000000-0000-4000-8000-000000000007');
select ok(not pg_temp.visible('hoy'), 'CA6: la encargada de otra sucursal no ve Verdolago');
reset role;

select * from finish();
rollback;
