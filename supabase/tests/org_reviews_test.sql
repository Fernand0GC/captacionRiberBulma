begin;
select plan(66);
-- Spec 056 (D7): sin la marca «lista de llamadas», Llamadas pide la meta como antes; la transacción se deshace.
update public.org_channels set uses_call_list = false;
update public.org_subchannels set uses_call_list = false;

-- Spec 049: visto, observaciones y respuestas en la Planificación (org_assignment_reviews), con versión de revisión
-- (review_version) que hace caducar el visto. Modelo: tarea_revision de Seguimiento.
-- Usuarios del seed: 2 gerente, 3 enc.verdolago (5), 4 aux.verdolago (5), 5 sup.verdolago (5), 6 vol.verdolago (5),
-- 7 enc.trinidad (7), 9 jefe.ventas. La sucursal 5 se vacía dentro de la transacción.
delete from public.org_assignments where branch_id = 5;
create or replace function public.org_day_close_since() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'America/La_Paz')::date - 30 $$;

create temp table k as
select (now() at time zone 'America/La_Paz')::date as today,
       (select id from public.org_strategies where name = 'Tienda') as tienda,
       (select id from public.org_channels where name = 'Llamadas') as llamadas,
       (select id from public.org_subchannels where name = 'Llamadas a clientes de pedidos') as pedidos;
grant select on k to authenticated;
create temp table ids (name text, id uuid);
grant select on ids to authenticated;

create function pg_temp.put(p_name text, p_day date, p_start time, p_owner uuid) returns void
language sql as $$
  with x as (
    insert into public.org_assignments (branch_id, work_date, shift, start_time, end_time, profile_id, strategy_id,
      channel_id, subchannel_id, goal, created_by)
    values (5, p_day, 'morning', p_start, p_start + interval '30 minutes', p_owner,
      (select tienda from k), (select llamadas from k), (select pedidos from k), 20, '00000000-0000-4000-8000-000000000003')
    returning id)
  insert into ids select p_name, x.id from x
$$;

create function pg_temp.id(p_name text) returns uuid
language sql stable as $$ select id from ids where name = p_name $$;
grant execute on function pg_temp.id(text) to authenticated;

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

-- Versión de revisión actual de la asignación.
create function pg_temp.ver(p_name text) returns int
language sql security definer as $$
  select a.review_version from public.org_assignments a where a.id = (select id from ids where name = p_name)
$$;
grant execute on function pg_temp.ver(text) to authenticated;

-- org_review_sign(id, versión, solicitud, texto). p_version null = la actual.
create function pg_temp.sign(p_name text, p_request text, p_text text default null, p_version int default null)
returns text
language sql as $$
  select pg_temp.try(format('select public.org_review_sign(%L::uuid, %s, %L::uuid, %s)',
    pg_temp.id(p_name), coalesce(p_version, pg_temp.ver(p_name)), p_request,
    coalesce(quote_literal(p_text), 'null')))
$$;
grant execute on function pg_temp.sign(text, text, text, int) to authenticated;

-- org_review_reply(observación, solicitud, texto).
create function pg_temp.reply(p_to uuid, p_request text, p_text text) returns text
language sql as $$
  select pg_temp.try(format('select public.org_review_reply(%L::uuid, %L::uuid, %s)',
    p_to, p_request, coalesce(quote_literal(p_text), 'null')))
$$;
grant execute on function pg_temp.reply(uuid, text, text) to authenticated;

-- org_review_sign_many con [{id, version}] de las asignaciones nombradas (versión actual salvo p_bump).
create function pg_temp.many(p_names text[], p_stale text default null) returns text
language sql as $$
  select pg_temp.try(format('select public.org_review_sign_many(%L::jsonb)', (
    select jsonb_agg(jsonb_build_object('id', pg_temp.id(n),
      'version', pg_temp.ver(n) - case when n = p_stale then 1 else 0 end))
    from unnest(p_names) n)))
$$;
grant execute on function pg_temp.many(text[], text) to authenticated;

-- Filas del historial (sin sesión: la tabla no se lee directo).
create function pg_temp.n(p_name text, p_kind text) returns int
language sql security definer as $$
  select count(*)::int from public.org_assignment_reviews r
  where r.assignment_id = (select id from ids where name = p_name) and r.kind = p_kind
$$;
grant execute on function pg_temp.n(text, text) to authenticated;

create function pg_temp.review(p_request text) returns public.org_assignment_reviews
language sql security definer as $$
  select r.* from public.org_assignment_reviews r where r.id = p_request::uuid
$$;
grant execute on function pg_temp.review(text) to authenticated;

-- Campo del resumen de una asignación para quien tiene la sesión (null si se omite).
create function pg_temp.summ(p_name text, p_field text) returns text
language sql as $$
  select e ->> p_field from jsonb_array_elements(public.org_review_summary(array[pg_temp.id(p_name)])) e
$$;
grant execute on function pg_temp.summ(text, text) to authenticated;

select pg_temp.put('a1', (select today from k), '08:00', '00000000-0000-4000-8000-000000000004');
select pg_temp.put('a2', (select today from k), '09:00', '00000000-0000-4000-8000-000000000004');
select pg_temp.put('a3', (select today from k), '10:00', '00000000-0000-4000-8000-000000000004');
select pg_temp.put('a4', (select today from k), '11:00', '00000000-0000-4000-8000-000000000004');
select pg_temp.put('a5', (select today from k), '12:00', '00000000-0000-4000-8000-000000000004');
select pg_temp.put('past', (select today - 1 from k), '08:00', '00000000-0000-4000-8000-000000000004');
select pg_temp.put('sup_own', (select today from k), '08:00', '00000000-0000-4000-8000-000000000005');

-- ===================== RF-01/RF-02 · Estructura ======================================================================
select has_table('public', 'org_assignment_reviews', 'RF-02: existe el historial de revisión');
select has_column('public', 'org_assignments', 'review_version', 'RF-01: org_assignments tiene review_version');
select is(pg_temp.ver('a1'), 0, 'RF-01: una asignación nueva arranca en versión 0');

-- ===================== H1 · Visto por asignación =====================================================================
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.summ('a1', 'can_sign'), 'true', 'RF-06: la encargada puede firmar');
select is(pg_temp.summ('a1', 'my_version'), null, 'RF-06: sin visto todavía');
select is(pg_temp.sign('a1', '10000000-0000-4000-8000-000000000001'), 'ok', 'H1.1: la encargada da visto');
select is(pg_temp.n('a1', 'seen'), 1, 'H1.1: queda una fila seen');
select is((pg_temp.review('10000000-0000-4000-8000-000000000001')).author_name, 'Encargado Verdolago',
  'RF-02: guarda el nombre de quien firmó');
select is((pg_temp.review('10000000-0000-4000-8000-000000000001')).version, 0, 'RF-02: guarda la versión firmada');
select is(pg_temp.summ('a1', 'my_version'), '0', 'H1.1: my_version = 0');
select is(pg_temp.summ('a1', 'signers'), '1', 'H1.1: una persona con visto');
select is(pg_temp.sign('a1', '10000000-0000-4000-8000-000000000002'), 'ok', 'H1.2: volver a dar visto no falla');
select is(pg_temp.n('a1', 'seen'), 1, 'H1.2: y no duplica el visto vigente');
select is(pg_temp.sign('a1', '10000000-0000-4000-8000-000000000001'), 'ok', 'H1.6: reintento con la misma solicitud');
select is(pg_temp.n('a1', 'seen'), 1, 'H1.6: deja una sola fila');
select tests.logout();

-- El auxiliar registra su resultado: la versión sube y el visto queda viejo.
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(pg_temp.try(format('select public.org_report_result(%L::uuid, 12, null, null, null)', pg_temp.id('a1'))), 'ok',
  'H1.3: el auxiliar registra su resultado');
select tests.logout();
select is(pg_temp.ver('a1'), 1, 'D5: cambiar el resultado sube la versión');
update public.org_assignments set share_verified = 3, share_verified_note = 'ok', updated_at = now()
  where id = pg_temp.id('a1');
select is(pg_temp.ver('a1'), 1, 'RF-01: verificar compartidas no sube la versión');
update public.org_assignments set place = 'Av. Japón' where id = pg_temp.id('a1');
select is(pg_temp.ver('a1'), 2, 'RF-01: cambiar el lugar sube la versión');
update public.org_assignments set notes = 'llevar volantes' where id = pg_temp.id('a1');
select is(pg_temp.ver('a1'), 3, 'RF-01: cambiar las observaciones de la asignación sube la versión');

select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.summ('a1', 'version'), '3', 'RF-06: el resumen trae la versión actual');
select is(pg_temp.summ('a1', 'my_version'), '0', 'H1.3: el visto de la encargada quedó antes del último cambio');
select is(pg_temp.sign('a1', '10000000-0000-4000-8000-000000000003', null, 0), 'review_changed:',
  'H1.4: firmar una versión vieja se rechaza');
select is(pg_temp.sign('a1', '10000000-0000-4000-8000-000000000003'), 'ok', 'H1.3: vuelve a dar visto a la versión nueva');
select is(pg_temp.summ('a1', 'my_version'), '3', 'H1.3: ahora el visto está vigente');
select is(pg_temp.sign('sup_own', '10000000-0000-4000-8000-000000000004'), 'ok',
  'D3: la encargada firma la asignación del supervisor');
select is(pg_temp.sign('past', '10000000-0000-4000-8000-000000000005'), 'ok', 'D3: también en días pasados');
select is(pg_temp.try('select public.org_review_sign(gen_random_uuid(), 0, gen_random_uuid(), null)'), 'not_found:',
  'RF-03: asignación inexistente');
select is(pg_temp.sign('a2', '10000000-0000-4000-8000-000000000006', repeat('x', 301)), 'invalid_input:text',
  'H3.2: observación de más de 300 caracteres');
select is(pg_temp.try('select count(*) from public.org_assignment_reviews'),
  'permission denied for table org_assignment_reviews:', 'RF-02: la tabla no se lee directo');
select tests.logout();

select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(pg_temp.summ('a1', 'can_sign'), 'false', 'H1.5: el auxiliar no firma lo suyo');
select is(pg_temp.sign('a1', '10000000-0000-4000-8000-000000000007'), 'forbidden:', 'H1.5: la base lo rechaza');
select tests.logout();

select tests.login_as('00000000-0000-4000-8000-000000000005');
select is(pg_temp.sign('sup_own', '10000000-0000-4000-8000-000000000008'), 'forbidden:',
  'H1.5: el supervisor no firma una asignación propia');
select is(pg_temp.sign('a1', '10000000-0000-4000-8000-000000000009'), 'ok', 'D3: el supervisor firma la del auxiliar');
select tests.logout();

select tests.login_as('00000000-0000-4000-8000-000000000006');
select is(pg_temp.sign('a1', '10000000-0000-4000-8000-000000000010'), 'forbidden:', 'H1.5: la volantera no puede');
select tests.logout();

select tests.login_as('00000000-0000-4000-8000-000000000007');
select is(pg_temp.sign('a1', '10000000-0000-4000-8000-000000000011'), 'forbidden:',
  'H1.5: una encargada de otra sucursal no puede');
select is(pg_temp.summ('a1', 'id'), null, 'RF-06: el resumen omite lo que no puede leer');
select tests.logout();

-- ===================== H2 · Visto a todo =============================================================================
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.many(array['a1', 'a2', 'a3']), 'ok', 'H2.1: visto a todo');
select is(pg_temp.n('a2', 'seen') + pg_temp.n('a3', 'seen'), 2, 'H2.1: firma las que faltaban');
-- a1 ya tenía 3 vistos: dos de la encargada (versiones 0 y 3) y uno del supervisor.
select is(pg_temp.n('a1', 'seen'), 3, 'H2.1: y salta la que ya tenía visto vigente');
select is(pg_temp.many(array['a4', 'a5'], 'a5'), 'review_changed:', 'H2.2: si una cambió se rechaza todo');
select is(pg_temp.n('a4', 'seen'), 0, 'H2.2: no firma ninguna');
select tests.logout();

select tests.login_as('00000000-0000-4000-8000-000000000005');
select is(pg_temp.many(array['a4', 'sup_own']), 'forbidden:', 'H2.1: con una propia se rechaza todo');
select is(pg_temp.n('a4', 'seen'), 0, 'H2.1: tampoco firma las demás');
select is(pg_temp.try(format('select public.org_review_sign_many(%L::jsonb)', (select jsonb_agg(jsonb_build_object(
  'id', pg_temp.id('a4'), 'version', 0)) from generate_series(1, 51)))), 'invalid_input:items', 'RF-04: hasta 50');
select tests.logout();

-- ===================== H3 · Observaciones ============================================================================
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.sign('a2', '20000000-0000-4000-8000-000000000001', '  Faltó subir la foto del stand  '), 'ok',
  'H3.1: la encargada publica una observación');
select is((pg_temp.review('20000000-0000-4000-8000-000000000001')).text, 'Faltó subir la foto del stand',
  'H3.1: texto recortado');
select is(pg_temp.summ('a2', 'observations'), '1', 'H3.1: contador de observaciones');
select is(pg_temp.summ('a2', 'my_version'), '0', 'D4: la observación cuenta como visto');
select tests.logout();

-- ===================== H4 · Respuestas ===============================================================================
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(pg_temp.summ('a2', 'can_reply'), 'true', 'RF-06: el auxiliar puede responder donde hay observación');
select is(pg_temp.summ('a3', 'can_reply'), 'false', 'RF-06: y no donde no hay');
select is(pg_temp.reply('20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'Ya la subí'),
  'ok', 'H4.1: el auxiliar responde');
select is((pg_temp.review('30000000-0000-4000-8000-000000000001')).reply_to,
  '20000000-0000-4000-8000-000000000001'::uuid, 'H4.1: la respuesta cuelga de la observación');
select is(pg_temp.reply('20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'Ya la subí'),
  'ok', 'RF-05: reintento con la misma solicitud');
select is(pg_temp.n('a2', 'reply'), 1, 'RF-05: deja una sola respuesta');
select is(pg_temp.ver('a2'), 0, 'H4.2: responder no cambia la versión');
select is(pg_temp.reply('20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002', '   '),
  'invalid_input:text', 'H4.5: respuesta vacía');
select is(pg_temp.reply('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000003', 'hola'),
  'invalid_input:reply_to', 'H4.4: no se responde a un visto');
select is(pg_temp.reply(gen_random_uuid(), '30000000-0000-4000-8000-000000000004', 'hola'), 'not_found:',
  'H4.4: observación inexistente');
select tests.logout();

select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.reply('20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000005', 'ok'),
  'forbidden:', 'H4.4: la encargada no responde (no es la persona de la asignación)');
select is(pg_temp.summ('a2', 'my_version'), '0', 'H4.2: el visto de la encargada sigue vigente tras la respuesta');
select tests.logout();

-- ===================== H5 · Hilo y bandeja ===========================================================================
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(jsonb_array_length(public.org_review_thread(pg_temp.id('a2'))), 3,
  'H5.2: el auxiliar lee el hilo (visto, observación y respuesta)');
select ok(exists (select 1 from jsonb_array_elements(public.org_review_inbox()) e
  where e ->> 'kind' = 'observation' and e ->> 'author_name' = 'Encargado Verdolago'
    and e ->> 'text' = 'Faltó subir la foto del stand'), 'H3.3: la observación llega a la bandeja del auxiliar');
select ok(not exists (select 1 from jsonb_array_elements(public.org_review_inbox()) e where e ->> 'kind' = 'reply'),
  'RF-08: su propia respuesta no le llega');
select tests.logout();

select tests.login_as('00000000-0000-4000-8000-000000000003');
select ok(exists (select 1 from jsonb_array_elements(public.org_review_inbox()) e
  where e ->> 'kind' = 'reply' and e ->> 'author_name' = 'Auxiliar Verdolago' and e ->> 'text' = 'Ya la subí'
    and e ->> 'assignment_id' = pg_temp.id('a2')::text), 'H4.3: la respuesta llega a quien observó');
select tests.logout();

select tests.login_as('00000000-0000-4000-8000-000000000006');
select is(pg_temp.try(format('select public.org_review_thread(%L::uuid)', pg_temp.id('a2'))), 'forbidden:',
  'H5.3: la volantera no lee el hilo');
select tests.logout();

select * from finish();
rollback;
