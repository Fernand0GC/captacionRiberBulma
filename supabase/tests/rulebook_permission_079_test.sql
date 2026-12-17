begin;
select plan(46);
-- Spec 079 · Permiso por persona «Reglas» (rulebook): da lo mismo que Gerencia en el reglamento (078).
-- Lo reciben jefe de ventas, encargada y supervisor; lo otorgan y quitan solo Gerencia y Sistemas.
-- Usuarios del seed: 1 admin, 2 gerente, 3 enc.verdolago (5), 4 aux.verdolago (5), 5 sup.verdolago (5),
-- 6 vol.verdolago (5), 7 enc.trinidad (7), 9 jefe.ventas (5 y 7), 10 cobros.verdolago.
-- La base local es copia de producción: se parte sin permisos guardados para las cuentas de prueba.
delete from public.profile_permissions where profile_id::text like '00000000-0000-4000-8000-0000000000%';

create temp table k as select (now() at time zone 'America/La_Paz')::date as today;
grant select on k to authenticated;
create temp table v (name text, val text);
grant all on v to authenticated;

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

create function pg_temp.val(p_name text) returns text language sql as $$ select val from v where name = p_name $$;
grant execute on function pg_temp.val(text) to authenticated;

create function pg_temp.keep(p_name text, q text) returns text
language plpgsql as $$
declare r text;
begin
  execute q into r;
  insert into v values (p_name, r);
  return 'ok';
exception when others then
  return sqlerrm;
end $$;
grant execute on function pg_temp.keep(text, text) to authenticated;

create function pg_temp.uid(n int) returns uuid language sql as $$
  select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
grant execute on function pg_temp.uid(int) to authenticated;

-- permission_set como texto: 'ok' o el error.
create function pg_temp.grant_(n int, p text, p_on boolean) returns text language sql as $$
  select pg_temp.try(format('select public.permission_set(%L::uuid, %L, %L)', pg_temp.uid(n), p, p_on)) $$;
grant execute on function pg_temp.grant_(int, text, boolean) to authenticated;

-- Fila de permissions_list de una persona (null si no aparece).
create function pg_temp.row_of(n int) returns jsonb language sql as $$
  select r from jsonb_array_elements(public.permissions_list()) r where r ->> 'id' = pg_temp.uid(n)::text $$;
grant execute on function pg_temp.row_of(int) to authenticated;

-- 1. Qué roles admiten el permiso (D2) ----------------------------------------------------------------------------
select is(public.permission_applies('rulebook', 'sales_lead'), true, '1 jefe de ventas admite «Reglas»');
select is(public.permission_applies('rulebook', 'branch_manager'), true, '1 encargada admite «Reglas»');
select is(public.permission_applies('rulebook', 'field_supervisor'), true, '1 supervisor admite «Reglas»');
select is(public.permission_applies('rulebook', 'field_assistant'), false, '1 auxiliar no');
select is(public.permission_applies('rulebook', 'field_volunteer'), false, '1 volantera no');
select is(public.permission_applies('rulebook', 'collections'), false, '1 Cobros no');
select is(public.permission_applies('plan', 'sales_lead'), false, '1 los demás permisos no cambian: plan no aplica al jefe');

-- 2. Sin el permiso no hay acceso (C3) ----------------------------------------------------------------------------
select tests.login_as(pg_temp.uid(9));
select is(public.rulebook_can(), false, '2 jefe sin permiso: rulebook_can = false');
select matches(pg_temp.try('select public.rulebook_current()'), '^forbidden', '2 jefe sin permiso no lee');
select matches(pg_temp.try('select public.rulebook_draft()'), '^forbidden', '2 jefe sin permiso no abre borrador');
select tests.login_as(pg_temp.uid(3));
select matches(pg_temp.try('select public.rulebook_versions()'), '^forbidden', '2 encargada sin permiso no ve historial');
select tests.login_as(pg_temp.uid(5));
select is(public.rulebook_can(), false, '2 supervisor sin permiso: rulebook_can = false');

-- 3. Solo Gerencia y Sistemas otorgan (C4, D3) -------------------------------------------------------------------
select tests.login_as(pg_temp.uid(9));
select matches(pg_temp.grant_(9, 'rulebook', true), '^forbidden', '3 el jefe no se da «Reglas» a sí mismo');
select matches(pg_temp.grant_(3, 'rulebook', true), '^forbidden', '3 el jefe no da «Reglas» a su encargada');
select is(pg_temp.grant_(3, 'referrals', true), 'ok', '3 el jefe sigue dando Referidos en su sucursal');
select is(pg_temp.grant_(3, 'referrals', false), 'ok', '3 y lo quita');
select is(public.permissions_list() @? '$[*] ? (@.role == "sales_lead")', false, '3 el jefe no ve jefes en Permisos');
select tests.login_as(pg_temp.uid(2));
select is((select count(*)::int from public.profile_permissions where permission = 'rulebook'
           and profile_id::text like '00000000-0000-4000-8000-0000000000%'), 0, '3 los intentos del jefe no guardaron nada');

-- 4. Roles que no aplican (C5) -------------------------------------------------------------------------------------
select is(pg_temp.grant_(4, 'rulebook', true), 'invalid_input:role', '4 auxiliar: invalid_input role');
select is(pg_temp.grant_(6, 'rulebook', true), 'invalid_input:role', '4 volantera: invalid_input role');
select is(pg_temp.grant_(10, 'rulebook', true), 'invalid_input:role', '4 Cobros: invalid_input role');

-- 5. La gerente ve a los jefes en Permisos (C1, D5) ---------------------------------------------------------------
select isnt(pg_temp.row_of(9), null, '5 la gerente ve al jefe de ventas en Permisos');
select is(pg_temp.row_of(9) ->> 'role', 'sales_lead', '5 con su rol');
select is(pg_temp.row_of(9) -> 'permissions', '[]'::jsonb, '5 sin permisos al inicio');
select ok(position((select name from public.branches where id = 5) in pg_temp.row_of(9) ->> 'branch_name') > 0
      and position((select name from public.branches where id = 7) in pg_temp.row_of(9) ->> 'branch_name') > 0,
  '5 con los nombres de sus sucursales');
select isnt(pg_temp.row_of(3), null, '5 la encargada sigue en la lista');

-- 6. La gerente le da «Reglas» al jefe; el jefe trabaja como Gerencia (C2) ----------------------------------------
select is(pg_temp.grant_(9, 'rulebook', true), 'ok', '6 la gerente le da «Reglas» al jefe');
select is(pg_temp.row_of(9) -> 'permissions', '["rulebook"]'::jsonb, '6 aparece marcado en Permisos');
select tests.logout(); -- audit_log no se lee como usuario
select is((select count(*)::int from public.audit_log where table_name = 'profile_permissions'
           and row_id = pg_temp.uid(9) and new ->> 'permission' = 'rulebook'), 1, '6 queda en la auditoría');
select tests.login_as(pg_temp.uid(9));
select is(public.rulebook_can(), true, '6 jefe con permiso: rulebook_can = true');
select is(pg_temp.try('select public.rulebook_current()'), 'ok', '6 lee el reglamento');
select is(pg_temp.keep('draft', 'select public.rulebook_draft()::text'), 'ok', '6 abre el borrador');
select is(pg_temp.try(format('select public.rulebook_rule_save(%L::uuid, %L::jsonb)', pg_temp.val('draft'),
  '{"group_key":"general","title":"Regla del jefe","body":"Escrita por el jefe de ventas con permiso."}')), 'ok',
  '6 escribe una regla');
select is(pg_temp.try(format('select public.rulebook_publish(%L::uuid, %L::date)', pg_temp.val('draft'),
  (select today from k) + 400)), 'ok', '6 publica con «rige desde»');
select is(public.rulebook_current((select today from k) + 400) #>> '{version,published_by_name}',
  'Jefe de Ventas Prueba', '6 queda a su nombre');
select is(pg_temp.try('select public.rulebook_versions()'), 'ok', '6 ve el historial');
select matches(pg_temp.grant_(3, 'rulebook', true), '^forbidden', '6 con «Reglas» igual no puede otorgarlo');

-- 7. Quitar el permiso (C6) ----------------------------------------------------------------------------------------
select tests.login_as(pg_temp.uid(2));
select is(pg_temp.grant_(9, 'rulebook', false), 'ok', '7 la gerente se lo quita');
select tests.login_as(pg_temp.uid(9));
select is(public.rulebook_can(), false, '7 el jefe ya no entra');
select matches(pg_temp.try('select public.rulebook_current()'), '^forbidden', '7 ni lee');
select tests.login_as(pg_temp.uid(2));
select is(public.rulebook_current((select today from k) + 400) #>> '{version,published_by_name}',
  'Jefe de Ventas Prueba', '7 lo que publicó sigue igual');

-- 8. Encargada y supervisor con el permiso; cambio de rol (C7) --------------------------------------------------
select tests.login_as(pg_temp.uid(1));
select is(pg_temp.grant_(5, 'rulebook', true), 'ok', '8 Sistemas le da «Reglas» al supervisor');
select tests.login_as(pg_temp.uid(5));
select is(public.rulebook_can(), true, '8 el supervisor entra');
select tests.logout();
update public.profiles set role = 'field_assistant' where id = pg_temp.uid(5);
select tests.login_as(pg_temp.uid(5));
select is(public.rulebook_can(), false, '8 al pasar a auxiliar el permiso guardado deja de valer');

-- 9. Gerencia y Sistemas siguen por rol (C9) -----------------------------------------------------------------------
select tests.login_as(pg_temp.uid(2));
select is(public.rulebook_can(), true, '9 la gerente entra sin casilla');
select tests.login_as(pg_temp.uid(1));
select is(public.rulebook_can(), true, '9 Sistemas entra sin casilla');

select tests.logout();
select * from finish();
rollback;
