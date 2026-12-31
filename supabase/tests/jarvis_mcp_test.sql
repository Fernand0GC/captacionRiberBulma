begin;
select plan(40);

-- Spec 082: conector MCP de solo lectura para Agapito (Jarvis). Llaves personales solo para Gerencia y Sistemas.
-- Usuarios del seed: 1 admin, 2 gerente, 3 enc.verdolago (5), 9 jefe.ventas (5 y 7).

-- RF-01 / RF-02: tablas cerradas, solo por funciones.
select has_table('public', 'mcp_tokens', 'RF-01: existe mcp_tokens');
select has_table('public', 'mcp_calls', 'RF-02: existe mcp_calls');
select ok((select relrowsecurity from pg_class where oid = 'public.mcp_tokens'::regclass), 'RF-01: mcp_tokens con RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.mcp_calls'::regclass), 'RF-02: mcp_calls con RLS');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename in ('mcp_tokens', 'mcp_calls')),
  0, 'RF-01/02: sin políticas: nadie de la app las lee');
select ok(not has_table_privilege('authenticated', 'public.mcp_tokens', 'select'), 'RF-01: authenticated no lee mcp_tokens');
select ok(not has_table_privilege('anon', 'public.mcp_calls', 'select'), 'RF-02: anon no lee mcp_calls');
select col_is_unique('public', 'mcp_tokens', 'digest', 'RF-01: digest único');

-- H6.4: solo el servidor ejecuta las funciones mcp_*.
create temp table fns (sig text primary key, internal boolean);
insert into fns values
  ('public.mcp_token_owner(text)', false),
  ('public.mcp_as(uuid)', true),
  ('public.mcp_branches(uuid)', false),
  ('public.mcp_sales_overview(uuid, date)', false),
  ('public.mcp_sales_by_channel(uuid, date, date, smallint)', false),
  ('public.mcp_monthly_goals(uuid, date, smallint)', false),
  ('public.mcp_strategies_day(uuid, date, smallint)', false),
  ('public.mcp_daily_report(uuid, jsonb)', false),
  ('public.mcp_recontact_agenda(uuid, jsonb)', false),
  ('public.mcp_quality_rows(uuid, date, date, smallint)', false),
  ('public.mcp_performance_rows(uuid, date, date, smallint)', false),
  ('public.mcp_log_call(uuid, text, boolean)', false),
  ('public.mcp_revoke_token(uuid)', false);

select is((select count(*)::int from fns where to_regprocedure(sig) is null), 0, 'RF-03..06: existen las 13 funciones con su firma');
select is((select string_agg(sig, ', ') from fns where to_regprocedure(sig) is not null
           and (has_function_privilege('authenticated', sig, 'execute') or has_function_privilege('anon', sig, 'execute'))),
  null, 'H6.4: ninguna se ejecuta con la sesión de la app (authenticated/anon)');
select is((select string_agg(sig, ', ') from fns where not internal and to_regprocedure(sig) is not null
           and not has_function_privilege('service_role', sig, 'execute')),
  null, 'H6.4: el servidor (service_role) ejecuta las públicas del conector');
select ok(not has_function_privilege('service_role', 'public.mcp_as(uuid)', 'execute'), 'RF-04: mcp_as es interna (ni el servidor la llama suelta)');
select is((select string_agg(p.proname, ', ') from pg_proc p join fns on p.oid = to_regprocedure(fns.sig) where not p.prosecdef),
  null, 'RF-05: todas security definer');
select is((select string_agg(p.proname, ', ') from pg_proc p join fns on p.oid = to_regprocedure(fns.sig)
           where not coalesce(p.proconfig @> array['search_path=""'], false)),
  null, 'RF-05: todas con search_path vacío');

-- Datos: llaves como postgres (el script las crea con la clave de servicio).
insert into public.mcp_tokens (id, profile_id, digest, label) values
  ('00000000-0000-4000-8000-0000000a0001', '00000000-0000-4000-8000-000000000002', 'dig-gerente', 'Agapito de Gerente'),
  ('00000000-0000-4000-8000-0000000a0002', '00000000-0000-4000-8000-000000000001', 'dig-admin', 'Agapito de Sistemas'),
  ('00000000-0000-4000-8000-0000000a0003', '00000000-0000-4000-8000-000000000003', 'dig-encargado', 'No debería servir'),
  ('00000000-0000-4000-8000-0000000a0004', '00000000-0000-4000-8000-000000000009', 'dig-jefe', 'No debería servir'),
  ('00000000-0000-4000-8000-0000000a0005', '00000000-0000-4000-8000-000000000002', 'dig-revocada', 'Revocada');
update public.mcp_tokens set revoked_at = now() where digest = 'dig-revocada';

-- RF-03: dueño de la llave.
select is(public.mcp_token_owner('dig-gerente'), '00000000-0000-4000-8000-000000000002'::uuid, 'RF-03: llave del gerente → su perfil');
select is(public.mcp_token_owner('dig-admin'), '00000000-0000-4000-8000-000000000001'::uuid, 'RF-03: llave de Sistemas → su perfil');
select is(public.mcp_token_owner('dig-encargado'), null, 'H6.1: rol no global (encargado) → null');
select is(public.mcp_token_owner('dig-jefe'), null, 'H6.1: jefe de ventas tampoco (D3: solo Gerencia y Sistemas)');
select is(public.mcp_token_owner('dig-revocada'), null, 'H6.1: llave revocada → null');
select is(public.mcp_token_owner('no-existe'), null, 'H6.1: llave inexistente → null');
select ok((select last_used_at is not null from public.mcp_tokens where digest = 'dig-gerente'), 'RF-03: marca last_used_at');
select ok((select last_used_at is null from public.mcp_tokens where digest = 'dig-encargado'), 'RF-03: la llave rechazada no marca uso');

-- RF-04: corre como la persona (se prueba a través de una función de lectura).
select throws_like($$ select public.mcp_branches('00000000-0000-4000-8000-000000000003') $$, '%forbidden%',
  'RF-04: actor no global → forbidden');

-- RF-05: mismos números que la app para esa persona.
create temp table k as select (now() at time zone 'America/La_Paz')::date as today;
create temp table via_mcp (name text primary key, v jsonb);
insert into via_mcp values
  ('overview', public.mcp_sales_overview('00000000-0000-4000-8000-000000000002', (select today from k))),
  ('channel', public.mcp_sales_by_channel('00000000-0000-4000-8000-000000000002', (select today - 6 from k), (select today from k), null)),
  ('monthly', public.mcp_monthly_goals('00000000-0000-4000-8000-000000000002', date_trunc('month', (select today from k))::date, null)),
  ('strategy', public.mcp_strategies_day('00000000-0000-4000-8000-000000000002', (select today from k), 5::smallint)),
  ('branches', public.mcp_branches('00000000-0000-4000-8000-000000000002')),
  ('report', public.mcp_daily_report('00000000-0000-4000-8000-000000000002', jsonb_build_object('branch', 5))),
  ('agenda', public.mcp_recontact_agenda('00000000-0000-4000-8000-000000000002', jsonb_build_object('branch', 5))),
  ('quality', (public.mcp_quality_rows('00000000-0000-4000-8000-000000000002', (select today - 6 from k), (select today from k), null))),
  ('performance', (public.mcp_performance_rows('00000000-0000-4000-8000-000000000002', (select today - 6 from k), (select today from k), null)));
grant select on k, via_mcp to authenticated;

select tests.login_as('00000000-0000-4000-8000-000000000002');
select is((select v from via_mcp where name = 'overview'), public.daily_sales_overview((select today from k)),
  'H1.1: sales_overview = Metas › Ventas del día (Todas)');
select is((select v from via_mcp where name = 'channel'),
  public.daily_sales_by_channel((select today - 6 from k), (select today from k), null),
  'H1.2: sales_by_channel = Ventas por medio del Panel');
select is((select v from via_mcp where name = 'monthly'),
  public.monthly_goals_progress(date_trunc('month', (select today from k))::date, null),
  'H2.1: monthly_goals = avance del mes');
select is((select v from via_mcp where name = 'strategy'), public.strategy_day((select today from k), 5::smallint),
  'H2.2: strategies_day = tarjeta Estrategias del día');
select ok(jsonb_typeof((select v from via_mcp where name = 'branches')) = 'array'
  and jsonb_array_length((select v from via_mcp where name = 'branches')) = (select count(*)::int from public.branches where active),
  'H5.1: el gerente ve todas las sucursales');
select ok((select bool_and(b ? 'id' and b ? 'name') from jsonb_array_elements((select v from via_mcp where name = 'branches')) b),
  'H5.1: cada sucursal trae id y name');
select tests.logout();

-- D5: sin datos de contacto en ningún nivel del resultado.
create function pg_temp.contact_keys(j jsonb) returns int language sql as $$
  select count(*)::int from jsonb_path_query(j, 'lax $.**') v,
    jsonb_object_keys(case when jsonb_typeof(v) = 'object' then v else '{}' end) k
  where k ~* '^(phone|ci|document|email)';
$$;select is(pg_temp.contact_keys((select v from via_mcp where name = 'report')), 0, 'D5/H4.1: daily_report sin celulares, carnets ni correos');
select is(pg_temp.contact_keys((select v from via_mcp where name = 'agenda')), 0, 'D5/H4.2: recontact_agenda sin datos de contacto');
select is(pg_temp.contact_keys(public.mcp_daily_report('00000000-0000-4000-8000-000000000002',
  jsonb_build_object('branch', 5, 'phone', 'x'))), 0, 'D5: tampoco si el pedido trae campos raros');

-- RF-06: rastro sin argumentos y revocación.
select lives_ok($$ select public.mcp_log_call('00000000-0000-4000-8000-0000000a0001', 'sales_overview', true) $$, 'RF-06: registra la llamada');
select is((select count(*)::int from public.mcp_calls where token_id = '00000000-0000-4000-8000-0000000a0001' and tool = 'sales_overview' and ok),
  1, 'H6.5: una fila por llamada');
-- Spec 083 agregó mcp_calls.fn/args para el superusuario; las llamadas de Agapito siguen sin argumentos.
select is((select count(*)::int from public.mcp_calls where token_id = '00000000-0000-4000-8000-0000000a0001'
           and (args is not null or fn is not null)),
  0, 'D7: mcp_calls no guarda argumentos ni resultados');
select lives_ok($$ select public.mcp_revoke_token('00000000-0000-4000-8000-0000000a0002') $$, 'RF-06: revoca la llave de Sistemas');
select is(public.mcp_token_owner('dig-admin'), null, 'H6.3: la llave revocada deja de servir desde el siguiente pedido');

-- H6.1: si la persona deja de estar activa o cambia de rol, la llave deja de servir.
update public.profiles set active = false, deactivated_at = now() where id = '00000000-0000-4000-8000-000000000002';
select is(public.mcp_token_owner('dig-gerente'), null, 'H6.1: perfil inactivo → null');
update public.profiles set active = true, deactivated_at = null, role = 'branch_manager', branch_id = 5 where id = '00000000-0000-4000-8000-000000000002';
select is(public.mcp_token_owner('dig-gerente'), null, 'H6.1: pasó a rol no global → null');
select throws_like($$ select public.mcp_sales_overview('00000000-0000-4000-8000-000000000002', current_date) $$, '%forbidden%',
  'RF-04: con rol no global, las lecturas fallan aunque se llamen directo');

select * from finish();
rollback;
