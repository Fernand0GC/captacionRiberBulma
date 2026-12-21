begin;
select plan(49);

-- Spec 083: MCP de superusuario (lectura y escritura completas, con contactos, escrituras en dos pasos).
-- Usuarios del seed: 1 admin, 2 gerente, 3 enc.verdolago (5), 4 auxiliar verdolago (5), 9 jefe.ventas.

-- RF-01 / RF-02: ámbito de la llave y rastro.
select has_column('public', 'mcp_tokens', 'scope', 'RF-01: mcp_tokens.scope');
select col_default_is('public', 'mcp_tokens', 'scope', 'reader', 'RF-01: las llaves existentes quedan reader');
select throws_like($$ insert into public.mcp_tokens (profile_id, digest, scope)
  values ('00000000-0000-4000-8000-000000000001', 'dig-x', 'root') $$, '%check%', 'RF-01: scope solo reader o superuser');
select has_column('public', 'mcp_calls', 'fn', 'RF-02: mcp_calls.fn');
select has_column('public', 'mcp_calls', 'args', 'RF-02: mcp_calls.args');

-- RF-03 / RF-04: catálogo y pendientes, cerrados.
select has_table('public', 'mcp_catalog', 'RF-03: existe mcp_catalog');
select has_table('public', 'mcp_pending', 'RF-04: existe mcp_pending');
select ok((select bool_and(relrowsecurity) from pg_class where oid in ('public.mcp_catalog'::regclass, 'public.mcp_pending'::regclass)),
  'RF-03/04: con RLS');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename in ('mcp_catalog', 'mcp_pending')),
  0, 'RF-03/04: sin políticas');
select ok(not has_table_privilege('authenticated', 'public.mcp_pending', 'select'), 'RF-04: la app no lee pendientes');
select is((select string_agg(c.fn, ', ') from public.mcp_catalog c
           where not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                             where n.nspname = 'public' and p.proname = c.fn)),
  null, 'RF-03: toda función del catálogo existe');
select is((select kind from public.mcp_catalog where fn = 'get_prospect'), 'read', 'Catálogo: get_prospect es lectura');
select is((select kind from public.mcp_catalog where fn = 'void_prospect'), 'write', 'Catálogo: void_prospect es escritura');
select is((select kind from public.mcp_catalog where fn = 'rulebook_publish'), 'write', 'Catálogo: rulebook_publish es escritura');
select is((select count(*)::int from public.mcp_catalog
           where fn in ('impersonation_start', 'impersonation_end', 'push_subscribe', 'push_unsubscribe', 'my_contacts', 'my_captures')),
  0, 'D8: fuera Actuar como, notificaciones y los my_*');
select cmp_ok((select count(*)::int from public.mcp_catalog where kind = 'write'), '>=', 50, 'Catálogo: carga las escrituras del inventario');

-- RF-11: permisos de las funciones nuevas.
create temp table fns (sig text primary key, internal boolean);
insert into fns values
  ('public.mcp_issue_superuser_token(text, text, text)', false),
  ('public.mcp_superuser_owner(text)', false),
  ('public.mcp_catalog_list(text, text)', false),
  ('public.mcp_call(uuid, text, jsonb, text)', true),
  ('public.mcp_read(uuid, text, jsonb)', false),
  ('public.mcp_prepare(uuid, uuid, text, jsonb, text)', false),
  ('public.mcp_confirm(uuid, uuid, text)', false),
  ('public.mcp_log_superuser_call(uuid, text, text, boolean)', false);
select is((select string_agg(sig, ', ') from fns where to_regprocedure(sig) is null), null, 'RF-05..10b: existen con su firma');
select is((select string_agg(sig, ', ') from fns where to_regprocedure(sig) is not null
           and (has_function_privilege('authenticated', sig, 'execute') or has_function_privilege('anon', sig, 'execute'))),
  null, 'RF-11: ninguna con la sesión de la app');
select is((select string_agg(sig, ', ') from fns where not internal and to_regprocedure(sig) is not null
           and not has_function_privilege('service_role', sig, 'execute')), null, 'RF-11: el servidor ejecuta las públicas');
select ok(not has_function_privilege('service_role', 'public.mcp_call(uuid, text, jsonb, text)', 'execute'), 'RF-11: mcp_call es interna');
select is((select string_agg(p.proname, ', ') from pg_proc p join fns on p.oid = to_regprocedure(fns.sig)
           where not p.prosecdef or not coalesce(p.proconfig @> array['search_path=""'], false)),
  null, 'RF-11: security definer y search_path vacío');

-- Datos.
insert into public.mcp_tokens (id, profile_id, digest, label, scope) values
  ('00000000-0000-4000-8000-0000000b0001', '00000000-0000-4000-8000-000000000001', 'su-admin', 'Superusuario Sistemas', 'superuser'),
  ('00000000-0000-4000-8000-0000000b0002', '00000000-0000-4000-8000-000000000002', 'su-gerente', 'Superusuario Gerencia', 'superuser'),
  ('00000000-0000-4000-8000-0000000b0003', '00000000-0000-4000-8000-000000000002', 'rd-gerente', 'Agapito', 'reader'),
  ('00000000-0000-4000-8000-0000000b0004', '00000000-0000-4000-8000-000000000003', 'su-encargado', 'No debería servir', 'superuser');
create temp table t as
  select (select id from public.prospects where branch_id = 5 and status = 'active' order by id limit 1) as pid,
         (current_date + 30) as duty_day;

-- RF-05 / H4: dueño solo con ámbito superuser y rol global.
select is(public.mcp_superuser_owner('su-admin'), '00000000-0000-4000-8000-000000000001'::uuid, 'RF-05: llave superuser de Sistemas');
select is(public.mcp_superuser_owner('rd-gerente'), null, 'H4.2: una llave reader no entra');
select is(public.mcp_superuser_owner('su-encargado'), null, 'H4.3: rol no global no entra');
select is(public.mcp_issue_superuser_token((select email from auth.users where id = '00000000-0000-4000-8000-000000000003'), 'dig-enc', 'x'),
  null, 'H4.1: no se emite a un encargado');
create temp table emitida as select public.mcp_issue_superuser_token(
  (select email from auth.users where id = '00000000-0000-4000-8000-000000000002'), 'dig-new', 'Gerencia ChatGPT') as id;
select is((select scope from public.mcp_tokens where id = (select id from emitida)),
  'superuser', 'H4.1: se emite superuser al gerente');

-- RF-06 / H1: catálogo con parámetros.
select is((select e->'params' from jsonb_array_elements(public.mcp_catalog_list(null, null)) e where e->>'name' = 'get_prospect'),
  '[{"name": "p_id", "type": "uuid", "has_default": false}]'::jsonb, 'H1.1: get_prospect con su parámetro');
select is((select count(*)::int from jsonb_array_elements(public.mcp_catalog_list('reglamento', null)) e where e->>'area' <> 'reglamento'),
  0, 'H1.2: filtro por área');
select ok((select bool_and(e->>'name' like '%duty%' or e->>'summary' ilike '%turno%')
           from jsonb_array_elements(public.mcp_catalog_list(null, 'turno')) e), 'H1.2: filtro por texto');

-- RF-08 / H2: lectura con contactos y validaciones.
select ok(public.mcp_read('00000000-0000-4000-8000-000000000002', 'get_prospect', jsonb_build_object('p_id', (select pid from t)))->'prospect' ? 'phone_raw',
  'H2.1 / D5: lectura con celular');
select throws_like($$ select public.mcp_read('00000000-0000-4000-8000-000000000002', 'impersonation_start', '{}') $$,
  '%not_enabled%', 'H2.2: función fuera del catálogo');
select throws_like($$ select public.mcp_read('00000000-0000-4000-8000-000000000001', 'void_prospect', '{}') $$,
  '%use_prepare%', 'H2.2: una escritura no se ejecuta por read');
select throws_like($$ select public.mcp_read('00000000-0000-4000-8000-000000000002', 'get_prospect', '{"p_id": null, "p_hack": 1}') $$,
  '%unknown_param%', 'H2.2: parámetro desconocido');
select lives_ok($$ select public.mcp_read('00000000-0000-4000-8000-000000000001', 'referral_phone_check',
  '{"p_branch": 5, "p_phones": ["70000000"]}') $$, 'RF-07: convierte arreglos y smallint');

-- RF-09 / H3: el ensayo no deja cambios.
select ok(public.mcp_prepare('00000000-0000-4000-8000-0000000b0001', '00000000-0000-4000-8000-000000000001', 'void_prospect',
  jsonb_build_object('p_id', (select pid from t), 'p_reason', 'Prueba 083'), 'code-1') ? 'preview', 'H3.1: prepare devuelve preview');
select is((select status::text from public.prospects where id = (select pid from t)), 'active', 'H3.1: el cliente sigue activo tras el ensayo');
select is((select fn from public.mcp_pending where digest = 'code-1'), 'void_prospect', 'RF-09: queda pendiente');
select lives_ok($$ select public.mcp_prepare('00000000-0000-4000-8000-0000000b0001', '00000000-0000-4000-8000-000000000001',
  'assign_prospects', jsonb_build_object('p_ids', jsonb_build_array((select pid from t)), 'p_to', '00000000-0000-4000-8000-000000000004'), 'code-arr') $$,
  'RF-07: prepare con uuid[]');
select throws_like($$ select public.mcp_prepare('00000000-0000-4000-8000-0000000b0002', '00000000-0000-4000-8000-000000000002', 'void_prospect',
  jsonb_build_object('p_id', (select pid from t), 'p_reason', 'x'), 'code-bad') $$, '%forbidden%', 'H3.2: sin permiso de la app (anular es de admin)');
select is((select count(*)::int from public.mcp_pending where digest = 'code-bad'), 0, 'H3.2: sin código si el ensayo falla');

-- RF-10 / H3: confirmar.
select throws_like($$ select public.mcp_confirm('00000000-0000-4000-8000-0000000b0002', '00000000-0000-4000-8000-000000000002', 'code-1') $$,
  '%invalid_code%', 'H3.4: el código no sirve con otra llave');
select is(public.mcp_confirm('00000000-0000-4000-8000-0000000b0001', '00000000-0000-4000-8000-000000000001', 'code-1')->>'ok', 'true',
  'H3.3: confirm aplica');
select is((select status::text from public.prospects where id = (select pid from t)), 'voided', 'H3.3: el cliente quedó anulado');
select is((select args->>'p_reason' from public.mcp_calls where tool = 'confirm' and fn = 'void_prospect' order by id desc limit 1),
  'Prueba 083', 'D6: rastro con argumentos');
select throws_like($$ select public.mcp_confirm('00000000-0000-4000-8000-0000000b0001', '00000000-0000-4000-8000-000000000001', 'code-1') $$,
  '%invalid_code%', 'H3.4: un solo uso');

-- Vencido y fallo al confirmar.
select public.mcp_prepare('00000000-0000-4000-8000-0000000b0001', '00000000-0000-4000-8000-000000000001', 'duty_set',
  jsonb_build_object('p_date', (select duty_day from t), 'p_profile', '00000000-0000-4000-8000-000000000009'), 'code-2');
update public.mcp_pending set expires_at = now() - interval '1 minute' where digest = 'code-2';
select throws_like($$ select public.mcp_confirm('00000000-0000-4000-8000-0000000b0001', '00000000-0000-4000-8000-000000000001', 'code-2') $$,
  '%invalid_code%', 'H3.4: vencido');
select public.mcp_prepare('00000000-0000-4000-8000-0000000b0001', '00000000-0000-4000-8000-000000000001', 'duty_set',
  jsonb_build_object('p_date', (select duty_day from t), 'p_profile', '00000000-0000-4000-8000-000000000009'), 'code-3');
select is((select count(*)::int from public.duty_shifts where work_date = (select duty_day from t)), 0, 'RF-09: el ensayo de duty_set no dejó turno');
update public.profiles set active = false, deactivated_at = now() where id = '00000000-0000-4000-8000-000000000009';
select is(public.mcp_confirm('00000000-0000-4000-8000-0000000b0001', '00000000-0000-4000-8000-000000000001', 'code-3')->>'ok', 'false',
  'H3.5: si la función falla al confirmar, ok=false');
select isnt((select used_at from public.mcp_pending where digest = 'code-3'), null, 'H3.5: y el código queda usado');

select * from finish();
rollback;
