begin;
select plan(24);

-- Spec 065: corre q como el usuario actual y lo deshace; devuelve 'ok' o el error.
create function pg_temp.r065(q text) returns text language plpgsql as $r065$
begin
  begin
    execute 'select (' || q || ')::text';
    raise exception 'r065_rollback';
  exception when others then
    return case when sqlerrm = 'r065_rollback' then 'ok' else sqlerrm end;
  end;
end $r065$;
grant execute on function pg_temp.r065(text) to authenticated;

-- Spec 048 · El permiso «Referidos» también para el supervisor, en su sucursal.
-- Usuarios del seed: 1 admin, 2 gerente, 3 enc.verdolago (5), 4 aux.verdolago (5), 5 sup.verdolago (5),
-- 7 enc.trinidad (7), 9 jefe.ventas (5 y 7).

create function pg_temp.item(n text, phone text, who text) returns jsonb language sql as $$
  select jsonb_build_object('id', '01900000-0000-7000-8000-0000000480' || n, 'full_name', 'Sup Cliente ' || n,
    'phone', phone, 'assigned_to', case when who is null then null else '00000000-0000-4000-8000-0000000000' || who end)
$$;
grant execute on function pg_temp.item(text, text, text) to authenticated;
create temp table res (k text primary key, v jsonb);
grant all on res to authenticated;

-- Sin permiso, el supervisor no entra ---------------------------------------------------------------------
select tests.login_as('00000000-0000-4000-8000-000000000005');
select is(public.can_see_referrals(5::smallint), false, 'supervisor sin permiso: no ve Referidos');
select throws_ok($$ select public.referral_assignees(5::smallint) $$, 'P0001', 'forbidden', 'supervisor sin permiso: forbidden');

-- Otorgar ----------------------------------------------------------------------------------------------------
select tests.login_as('00000000-0000-4000-8000-000000000002');
select is(public.permission_set('00000000-0000-4000-8000-000000000005', 'referrals', true) ->> 'changed', 'true',
  'gerente otorga Referidos al supervisor');
select throws_ok($$ select public.permission_set('00000000-0000-4000-8000-000000000005', 'replan_past', true) $$,
  'P0001', 'invalid_input', 'Planificar días pasados NO se le da a un supervisor');
select ok(public.permissions_list(5::smallint) @>
  '[{"id":"00000000-0000-4000-8000-000000000005","role":"field_supervisor","permissions":["referrals"]}]',
  'la lista de Permisos incluye al supervisor con su rol');
select ok(public.permissions_list(5::smallint) @> '[{"id":"00000000-0000-4000-8000-000000000003","role":"branch_manager"}]',
  'y sigue incluyendo a la encargada');
select ok(not (public.permissions_list(5::smallint) @> '[{"id":"00000000-0000-4000-8000-000000000004"}]'),
  'la auxiliar no aparece');
select tests.login_as('00000000-0000-4000-8000-000000000004');
select throws_ok($$ select public.permission_set('00000000-0000-4000-8000-000000000005', 'referrals', false) $$,
  'P0001', 'forbidden', 'la auxiliar no quita permisos');
select tests.login_as('00000000-0000-4000-8000-000000000001');
select throws_ok($$ select public.permission_set('00000000-0000-4000-8000-000000000004', 'referrals', true) $$,
  'P0001', 'invalid_input', 'a una auxiliar no se le da Referidos');

-- Con el permiso: su sucursal y nada más ------------------------------------------------------------------
select tests.login_as('00000000-0000-4000-8000-000000000005');
select is(public.has_permission('referrals'), true, 'el supervisor tiene Referidos');
select is(public.can_see_referrals(5::smallint), true, 've Referidos de su sucursal');
select is(public.can_see_referrals(7::smallint), false, 'no los de otra sucursal');
select is(public.referral_branches(null), array[5]::smallint[], '«Todas» = solo la suya');
select lives_ok($$ select public.referral_assignees(5::smallint) $$, 've a quién asignar en su sucursal');
select throws_ok($$ select public.referral_assignees(7::smallint) $$, 'P0001', 'forbidden', 'otra sucursal: forbidden');

-- Cargar y asignar (D4) --------------------------------------------------------------------------------------
insert into res select 'carga', public.referral_batch_save(jsonb_build_object('branch_id', 5,
  'referrer_new', '{"name":"Sup Referidor","kind":"staff"}'::jsonb,
  'items', jsonb_build_array(pg_temp.item('01', '76548001', '04'))));
select is((select (v ->> 'accepted')::int from res where k = 'carga'), 1, 'el supervisor carga un referido');
select tests.logout();
select is((select assigned_to from public.prospects where id = '01900000-0000-7000-8000-000000048001'),
  '00000000-0000-4000-8000-000000000004'::uuid, 'queda asignado a la auxiliar elegida');
select is((select actor_id from public.assignment_events where prospect_id = '01900000-0000-7000-8000-000000048001'
           and to_user = '00000000-0000-4000-8000-000000000004'),
  '00000000-0000-4000-8000-000000000005'::uuid, 'el historial de asignación nombra al supervisor');
select is((select count(*)::int from public.referrer_asks a join public.referrers r on r.id = a.referrer_id
           where r.name = 'Sup Referidor' and a.auto), 1, 'se conserva «Pasó contactos» automático (spec 017)');

select tests.login_as('00000000-0000-4000-8000-000000000005');
insert into res select 'dup', public.referral_batch_save(jsonb_build_object('branch_id', 5,
  'referrer_new', '{"name":"Sup Referidor","kind":"staff"}'::jsonb,
  'items', jsonb_build_array(pg_temp.item('02', '76548001', null))));
select is((select v #>> '{items,0,full_name}' from res where k = 'dup'), 'Sup Cliente 01',
  'un duplicado de su sucursal muestra el nombre (D5)');
select throws_ok($$ select public.referral_batch_save(jsonb_build_object('branch_id', 7,
  'referrer_new', '{"name":"Sup Ajeno","kind":"staff"}'::jsonb,
  'items', jsonb_build_array(pg_temp.item('03', '76548003', null)))) $$, 'P0001', 'forbidden', 'no carga en otra sucursal');
select is(pg_temp.r065($q$public.assign_prospects(array['01900000-0000-7000-8000-000000048001'::uuid],
  '00000000-0000-4000-8000-000000000005', 'vacation')$q$), 'ok', 'spec 065 (reemplaza 048 D4): el supervisor reasigna en su sucursal');

-- Cambio de rol: el permiso se borra (trigger de la 029) -----------------------------------------------------
select tests.logout();
update public.profiles set role = 'field_assistant' where id = '00000000-0000-4000-8000-000000000005';
select is((select count(*)::int from public.profile_permissions where profile_id = '00000000-0000-4000-8000-000000000005'), 0,
  'si deja de ser supervisor, pierde el permiso');
select tests.login_as('00000000-0000-4000-8000-000000000005');
select is(public.can_see_referrals(5::smallint), false, 'y ya no ve Referidos');

select * from finish();
rollback;
