begin;
select plan(79);

-- Spec 073: freelancers como personas (ficha única con CI, varias sucursales, solo Sistemas administra).
-- Usuarios del seed: 1 admin (Sistemas), 2 gerente, 3 enc.verdolago (5), 4 aux.verdolago (5), 9 jefe.ventas (5 y 7),
-- d001 demo.ana (aux, 7). Sucursales: 1 RURRE, 5 VERDOLAGO, 7 TRINIDAD.

-- Spec 053: la encargada planifica solo con «Planificar».
insert into public.profile_permissions (profile_id, permission)
values ('00000000-0000-4000-8000-000000000003', 'plan') on conflict do nothing;

create temp table k as
select (select id from public.products where active order by id limit 1) as product,
       (select id from public.channels where name = 'Freelance o personal') as channel,
       '81' || lpad((floor(random() * 1e5))::int::text, 5, '0') as ci1,
       '82' || lpad((floor(random() * 1e5))::int::text, 5, '0') as ci2,
       '83' || lpad((floor(random() * 1e5))::int::text, 5, '0') as ci3,
       '84' || lpad((floor(random() * 1e5))::int::text, 5, '0') as ci4,
       '85' || lpad((floor(random() * 1e5))::int::text, 5, '0') as ci5,
       '86' || lpad((floor(random() * 1e5))::int::text, 5, '0') as ci6;
grant select on k to authenticated;
create temp table ids (k text primary key, v bigint);
grant all on ids to authenticated;

-- Venta directa con freelancer nuevo escrito al registrar (spec 033/058 + CI).
create function pg_temp.sale(p_name text, p_ci text) returns jsonb
language sql as $$
  select jsonb_build_object('id', gen_random_uuid(), 'full_name', 'Cliente 073',
    'phone', '7' || lpad((floor(random() * 1e7))::int::text, 7, '0'),
    'channel_id', (select channel from k), 'client_created_at', now(), 'sold', true,
    'product_id', (select product from k),
    'referrer_new', jsonb_strip_nulls(jsonb_build_object('name', p_name, 'kind', 'freelance', 'ci', p_ci)))
$$;
grant execute on function pg_temp.sale(text, text) to authenticated;

-- Ejecuta un SQL y devuelve 'ok' o «mensaje:detalle».
create function pg_temp.try(p_sql text) returns text
language plpgsql as $$
declare v_detail text;
begin
  execute p_sql;
  return 'ok';
exception when others then
  get stacked diagnostics v_detail = pg_exception_detail;
  return sqlerrm || ':' || coalesce(v_detail, '');
end $$;
grant execute on function pg_temp.try(text) to authenticated;

-- Guarda una venta y devuelve el referidor que quedó en la captación.
create function pg_temp.sale_ref(p_name text, p_ci text) returns smallint
language plpgsql as $$
declare v jsonb := pg_temp.sale(p_name, p_ci);
begin
  perform public.submit_capture(v);
  return (select referrer_id from pg_temp.pr((v ->> 'id')::uuid));
end $$;

create function pg_temp.pr(p_id uuid) returns public.prospects
language sql security definer as $$ select * from public.prospects where id = p_id $$;
grant execute on function pg_temp.pr(uuid) to authenticated;
grant execute on function pg_temp.sale_ref(text, text) to authenticated;

create function pg_temp.person(p_ci text) returns integer
language sql security definer as $$
  select f.id from public.freelancers f where f.ci_key = public.freelancer_ci_key(p_ci)
$$;
grant execute on function pg_temp.person(text) to authenticated;

create function pg_temp.ref_at(p_ci text, p_branch smallint) returns public.referrers
language sql security definer as $$
  select r.* from public.referrers r where r.freelancer_id = pg_temp.person(p_ci) and r.branch_id = p_branch
$$;
grant execute on function pg_temp.ref_at(text, smallint) to authenticated;

create function pg_temp.events(p_person integer, p_action text) returns integer
language sql security definer as $$
  select count(*)::int from public.freelancer_events e where e.freelancer_id = p_person and e.action = p_action
$$;
grant execute on function pg_temp.events(integer, text) to authenticated;

-- RF-004 · llave del CI ----------------------------------------------------------------------------------------
select is(public.freelancer_ci_key('1234567 LP'), '1234567', 'RF-004: quita la extensión de departamento');
select is(public.freelancer_ci_key(' 1.234.567-1b '), '1234567-1B', 'RF-004: sin puntos ni espacios, complemento en mayúsculas');
select is(public.freelancer_ci_key('abc'), null, 'RF-004: CI inválido = null');
select is(public.freelancer_ci_key('123'), null, 'RF-004: menos de 4 dígitos = null');

-- D10 · el CI no se lee directo --------------------------------------------------------------------------------
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(pg_temp.try('select count(*) from public.freelancers'), 'permission denied for table freelancers:',
  'D10: la tabla freelancers no se lee directo');
select is(pg_temp.try('select count(*) from public.freelancer_events'), 'permission denied for table freelancer_events:',
  'D10: el historial no se lee directo');

-- RF-005 · búsqueda por CI ------------------------------------------------------------------------------------
select is(public.freelancer_lookup(5::smallint, (select ci1 from k)) ->> 'status', 'new', 'RF-005: CI que no existe = new');
select is(public.freelancer_lookup(5::smallint, 'abc') ->> 'status', 'invalid', 'RF-005: CI inválido = invalid');

-- H1.2 · CI nuevo crea la persona y su fila en la sucursal ------------------------------------------------------
insert into ids select 'r1_5', pg_temp.sale_ref('Dalia Prueba 073', (select ci1 from k));
select tests.logout();
select ok((select v from ids where k = 'r1_5') is not null, 'H1.2: la venta queda con referidor');
select is((select full_name from public.freelancers where id = pg_temp.person((select ci1 from k))), 'Dalia Prueba 073',
  'H1.2: se crea la persona con el nombre escrito');
select is((pg_temp.ref_at((select ci1 from k), 5::smallint)).id::bigint, (select v from ids where k = 'r1_5'),
  'H1.2: el referidor de la venta es la fila de la persona en Verdolago');
select is((select kind || '/' || source || '/' || (reviewed_at is null)::text from public.referrers where id = (select v from ids where k = 'r1_5')),
  'freelance/capture/true', 'H1.2 + D5: freelance, desde el registro y sin revisar');
select is(pg_temp.events(pg_temp.person((select ci1 from k)), 'created'), 1, 'RF-003: historial «created»');

-- H1.4 · mismo CI en la misma sucursal usa la misma fila --------------------------------------------------------
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(public.freelancer_lookup(5::smallint, (select ci1 from k)) ->> 'status', 'here', 'RF-005: ya está en esta sucursal = here');
select ok(not (public.freelancer_lookup(5::smallint, (select ci1 from k)) ? 'ci'), 'D10: la búsqueda no devuelve el CI');
insert into ids select 'r1_5b', pg_temp.sale_ref('Otro Nombre', (select ci1 || ' LP' from k));
select is((select v from ids where k = 'r1_5b'), (select v from ids where k = 'r1_5'), 'H1.4: mismo CI (con extensión) = misma fila');

-- H1.3 · CI de otra sucursal: se suma sola ---------------------------------------------------------------------
select tests.login_as('00000000-0000-4000-8000-00000000d001');
select is(public.freelancer_lookup(7::smallint, (select ci1 from k)) ->> 'status', 'elsewhere', 'RF-005: en otra sucursal = elsewhere');
select is(public.freelancer_lookup(7::smallint, (select ci1 from k)) ->> 'name', 'Dalia Prueba 073', 'RF-005: devuelve el nombre de la ficha');
insert into ids select 'r1_7', pg_temp.sale_ref('Nombre Distinto', (select ci1 from k));
select tests.logout();
select is((select count(*)::int from public.freelancers where ci_key = public.freelancer_ci_key((select ci1 from k))), 1,
  'D2: un CI repetido no crea otra persona');
select is((select name from public.referrers where id = (select v from ids where k = 'r1_7')), 'Dalia Prueba 073',
  'H1.3: en Trinidad queda con el nombre de la ficha');
select is((pg_temp.ref_at((select ci1 from k), 7::smallint)).id::bigint, (select v from ids where k = 'r1_7'),
  'H1.3: es una fila de la misma persona en Trinidad');
select is(pg_temp.events(pg_temp.person((select ci1 from k)), 'branch_added'), 1, 'RF-003: historial «branch_added»');

-- H1.1 / RF-006 · errores del registro -------------------------------------------------------------------------
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(pg_temp.try(format('select public.submit_capture(%L::jsonb)', pg_temp.sale('Con CI Malo', 'abc'))),
  'invalid_input:referrer_ci', 'H1.1: CI inválido se rechaza');
-- D12: la app publicada manda freelancers sin CI; siguen entrando como «Falta CI».
insert into ids select 'legacy', pg_temp.sale_ref('Sin CI Legado 073', null);
select is((select freelancer_id from public.referrers where id = (select v from ids where k = 'legacy')), null,
  'D12: sin CI (app vieja o cola) entra como «Falta CI»');

-- H1.7 · nombre ocupado en la sucursal ------------------------------------------------------------------------
select tests.login_as('00000000-0000-4000-8000-000000000001');
select public.referrer_save('{"branch_id":5,"name":"Nombre Ocupado 073","kind":"staff"}');
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(pg_temp.try(format('select public.submit_capture(%L::jsonb)', pg_temp.sale('Nombre Ocupado 073', (select ci2 from k)))),
  'invalid_input:referrer_name_taken', 'H1.7: nombre de otro referidor de la sucursal se rechaza');
-- …pero si es un freelancer «Falta CI» con ese nombre, se le asigna la persona.
insert into ids select 'legacy_b', pg_temp.sale_ref('Sin CI Legado 073', (select ci2 from k));
select is((select v from ids where k = 'legacy_b'), (select v from ids where k = 'legacy'), 'H1.7: usa la fila «Falta CI» del mismo nombre');
select tests.logout();
select is((select freelancer_id from public.referrers where id = (select v from ids where k = 'legacy')), pg_temp.person((select ci2 from k)),
  'H1.7: la fila «Falta CI» queda con su persona');

-- H2 · Planificación ------------------------------------------------------------------------------------------
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is((public.org_add_freelancer(5::smallint, 'Plan Nuevo 073', (select ci3 from k)) ->> 'existed')::boolean, false,
  'H2.1: alta con CI desde la Planificación');
select is((public.org_add_freelancer(5::smallint, 'Plan Nuevo 073', (select ci3 from k)) ->> 'existed')::boolean, true,
  'H2.1: mismo CI = el existente');
select is(pg_temp.try(format('select public.org_add_freelancer(7::smallint, %L, %L)', 'Ajeno 073', (select ci4 from k))),
  'forbidden:', 'H2.2: sucursal que no gestiona');
select is(pg_temp.try($$ select public.org_add_freelancer(5::smallint, 'Plan Sin CI 073', 'xx') $$),
  'invalid_input:referrer_ci', 'H2.1: CI inválido');
select is((public.org_add_freelancer(5::smallint, 'Plan Legado 073') ->> 'existed')::boolean, false,
  'D12: la firma vieja sigue funcionando');
select tests.logout();
select ok(pg_temp.person((select ci3 from k)) is not null, 'H2.1: la Planificación crea la persona');

-- H3 / H4.9 · solo Sistemas -------------------------------------------------------------------------------------
select tests.login_as('00000000-0000-4000-8000-000000000002');
select is(pg_temp.try('select public.freelancer_list()'), 'forbidden:', 'H3.3: gerencia no ve la lista');
select tests.login_as('00000000-0000-4000-8000-000000000009');
select is(pg_temp.try('select public.freelancer_list()'), 'forbidden:', 'H3.3: jefe de ventas no ve la lista');
select is(pg_temp.try(format('select public.freelancer_branch_add(%s, 1::smallint)', pg_temp.person((select ci1 from k)))),
  'forbidden:', 'H4.9: jefe de ventas no suma sucursales');
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.try(format('select public.freelancer_get(%s)', pg_temp.person((select ci1 from k)))), 'forbidden:',
  'H4.9: encargada no abre la ficha');

-- H3.1 · la lista de Sistemas ---------------------------------------------------------------------------------
select tests.login_as('00000000-0000-4000-8000-000000000001');
create temp table lst as select public.freelancer_list() as v;
select is((select jsonb_array_length(r -> 'branches') from lst, jsonb_array_elements(v) r
  where (r ->> 'freelancer_id')::int = pg_temp.person((select ci1 from k))), 2, 'H3.1: la persona sale una vez con sus 2 sucursales');
select is((select r ->> 'status' from lst, jsonb_array_elements(v) r
  where (r ->> 'freelancer_id')::int = pg_temp.person((select ci1 from k))), 'active', 'H3.1: estado Activo');
select ok(exists (select 1 from lst, jsonb_array_elements(v) r
  where r ->> 'status' = 'missing_ci' and r ->> 'name' = 'Plan Legado 073'), 'H3.1: los «Falta CI» salen en la lista');
select is((select (r ->> 'needs_review')::boolean from lst, jsonb_array_elements(v) r
  where (r ->> 'freelancer_id')::int = pg_temp.person((select ci1 from k))), true, 'H3.2: alta nueva sin revisar');
select is((select r ->> 'ci' from lst, jsonb_array_elements(v) r
  where (r ->> 'freelancer_id')::int = pg_temp.person((select ci1 from k))), (select ci1 from k), 'H3.1: Sistemas ve el CI');

-- H4.1 · ficha -------------------------------------------------------------------------------------------------
select ok(jsonb_array_length(public.freelancer_get(pg_temp.person((select ci1 from k))) -> 'events') >= 2,
  'H4.1: la ficha trae el historial');

-- H4.2 · editar ------------------------------------------------------------------------------------------------
select lives_ok(format($$ select public.freelancer_save(jsonb_build_object('id', %s, 'full_name', 'Dalia Renombrada 073',
  'ci', %L, 'phone', '7651 7073', 'joined_on', '2026-11-01')) $$, pg_temp.person((select ci1 from k)), (select ci1 from k)),
  'H4.2: Sistemas edita la ficha');
select is((select count(*)::int from public.referrers where freelancer_id = pg_temp.person((select ci1 from k)) and name = 'Dalia Renombrada 073'), 2,
  'H4.2: el nombre nuevo se copia a sus 2 sucursales');
select is(pg_temp.try(format($$ select public.freelancer_save(jsonb_build_object('id', %s, 'full_name', 'Dalia Renombrada 073', 'ci', %L)) $$,
  pg_temp.person((select ci1 from k)), (select ci3 from k))), 'invalid_input:ci_taken', 'H4.2: CI de otra persona');
select is(pg_temp.try(format($$ select public.freelancer_save(jsonb_build_object('id', %s, 'full_name', 'Dalia Renombrada 073', 'ci', %L, 'phone', '123')) $$,
  pg_temp.person((select ci1 from k)), (select ci1 from k))), 'invalid_input:phone', 'H4.2: celular inválido');
select is(pg_temp.try(format($$ select public.freelancer_save(jsonb_build_object('id', %s, 'full_name', 'Dalia Renombrada 073', 'ci', %L, 'joined_on', '2099-01-01')) $$,
  pg_temp.person((select ci1 from k)), (select ci1 from k))), 'invalid_input:joined_on', 'H4.2: ingreso en el futuro');
select is(pg_temp.try(format($$ select public.freelancer_save(jsonb_build_object('id', %s, 'full_name', 'Nombre Ocupado 073', 'ci', %L)) $$,
  pg_temp.person((select ci1 from k)), (select ci1 from k))), 'invalid_input:name_taken', 'H4.2: nombre que choca en una sucursal');

-- H4.3 a H4.5 · sucursales -------------------------------------------------------------------------------------
select lives_ok(format('select public.freelancer_branch_add(%s, 1::smallint)', pg_temp.person((select ci1 from k))), 'H4.3: suma a Rurre');
select is((pg_temp.ref_at((select ci1 from k), 1::smallint)).active, true, 'H4.3: activo en Rurre');
select is(pg_temp.try(format($$ select public.freelancer_branch_remove(%s::smallint, 'other', null) $$, (select v from ids where k = 'r1_5'))),
  'invalid_input:note', 'H4.4: «Otro» pide nota');
select is(pg_temp.try(format($$ select public.freelancer_branch_remove(%s::smallint, 'xyz', null) $$, (select v from ids where k = 'r1_5'))),
  'invalid_input:reason', 'H4.4: motivo inválido');
select lives_ok(format($$ select public.freelancer_branch_remove(%s::smallint, 'quit', null) $$, (select v from ids where k = 'r1_5')),
  'H4.4: baja en Verdolago');
select is((select active::text || '/' || deactivation_reason || '/' || (deactivated_by = '00000000-0000-4000-8000-000000000001')::text
  from public.referrers where id = (select v from ids where k = 'r1_5')), 'false/quit/true', 'H4.4: baja con motivo y quién');
select is((pg_temp.ref_at((select ci1 from k), 7::smallint)).active, true, 'H4.4: sigue activo en Trinidad');

-- D9 · el registro no deshace la baja --------------------------------------------------------------------------
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(public.freelancer_lookup(5::smallint, (select ci1 from k)) ->> 'status', 'removed_here', 'RF-005: con baja aquí = removed_here');
select is(pg_temp.try(format('select public.submit_capture(%L::jsonb)', pg_temp.sale('X', (select ci1 from k)))),
  'invalid_input:referrer_inactive', 'H1.5: CI con baja en la sucursal se rechaza');

select tests.login_as('00000000-0000-4000-8000-000000000001');
select lives_ok(format('select public.freelancer_branch_reactivate(%s::smallint)', (select v from ids where k = 'r1_5')), 'H4.5: reactivar');
select is((select active from public.referrers where id = (select v from ids where k = 'r1_5')), true, 'H4.5: vuelve a estar activo');

-- H4.6 · bloqueo general --------------------------------------------------------------------------------------
select lives_ok(format($$ select public.freelancer_block(%s, 'fraud', null) $$, pg_temp.person((select ci1 from k))), 'H4.6: bloqueo');
select is((select count(*)::int from public.referrers where freelancer_id = pg_temp.person((select ci1 from k)) and active), 0,
  'H4.6: queda sin sucursales activas');
select is(pg_temp.try(format('select public.freelancer_branch_add(%s, 8::smallint)', pg_temp.person((select ci1 from k)))),
  'invalid_input:blocked', 'H4.3: bloqueado no se suma');
select tests.login_as('00000000-0000-4000-8000-00000000d001');
select is(pg_temp.try(format('select public.submit_capture(%L::jsonb)', pg_temp.sale('X', (select ci1 from k)))),
  'invalid_input:referrer_blocked', 'H1.5: CI bloqueado se rechaza');
select tests.login_as('00000000-0000-4000-8000-000000000001');
select lives_ok(format($$ select public.freelancer_unblock(%s, 'Aclarado con ventas') $$, pg_temp.person((select ci1 from k))), 'H4.6: desbloqueo');
select is((select count(*)::int from public.referrers where freelancer_id = pg_temp.person((select ci1 from k)) and active), 0,
  'H4.6: desbloquear no reactiva sucursales');

-- H4.7 · completar CI de un «Falta CI» --------------------------------------------------------------------------
select is(pg_temp.try(format($$ select public.freelancer_save(jsonb_build_object('referrer_id', %s, 'full_name', 'Plan Legado 073', 'ci', %L)) $$,
  (select id from public.referrers where branch_id = 5 and name = 'Plan Legado 073'), (select ci3 from k))),
  'invalid_input:same_branch', 'H4.7: la persona ya está en esa sucursal → unir');
select lives_ok(format($$ select public.freelancer_save(jsonb_build_object('referrer_id', %s, 'full_name', 'Plan Legado 073', 'ci', %L)) $$,
  (select id from public.referrers where branch_id = 5 and name = 'Plan Legado 073'), (select ci5 from k)), 'H4.7: completar CI nuevo');
select ok((select freelancer_id from public.referrers where branch_id = 5 and name = 'Plan Legado 073') = pg_temp.person((select ci5 from k)),
  'H4.7: la fila queda enlazada a la persona nueva');

-- H4.8 · revisar alta nueva -------------------------------------------------------------------------------------
select lives_ok(format('select public.freelancer_mark_reviewed(%s::smallint)', (select v from ids where k = 'r1_7')), 'H4.8: marcar revisada');
select is((select reviewed_by from public.referrers where id = (select v from ids where k = 'r1_7')),
  '00000000-0000-4000-8000-000000000001'::uuid, 'H4.8: queda quién la revisó');

-- H5 · los demás ya no administran freelancers ------------------------------------------------------------------
select tests.login_as('00000000-0000-4000-8000-000000000009');
select is(pg_temp.try(format($$ select public.referrer_save(jsonb_build_object('id', %s, 'name', 'Renombre Jefe', 'kind', 'freelance')) $$,
  (select v from ids where k = 'r1_7'))), 'forbidden:', 'H5.2: el jefe no edita un freelancer');
select is(pg_temp.try($$ select public.referrer_save('{"branch_id":5,"name":"Jefe Crea 073","kind":"freelance"}') $$),
  'forbidden:', 'H5.2: el jefe no crea freelancers en Referidores');
select is(pg_temp.try(format($$ select public.referrer_merge(jsonb_build_object('from_id', %s, 'into_id', %s)) $$,
  (select v from ids where k = 'legacy'), (select id from public.referrers where branch_id = 5 and name = 'Plan Legado 073'))),
  'forbidden:', 'H5.2: el jefe no une freelancers');
select lives_ok($$ select public.referrer_save('{"branch_id":5,"name":"Jefe Personal 073","kind":"staff"}') $$,
  'H5.3: los demás tipos siguen igual');
select is(pg_temp.try(format($$ select public.referrer_save(jsonb_build_object('id', %s, 'name', 'Jefe Personal 073', 'kind', 'freelance')) $$,
  (select id from public.referrers where branch_id = 5 and name = 'Jefe Personal 073'))), 'forbidden:', 'H5.2: no pasa a freelance');
select lives_ok(format($$ select public.referral_goals_save(jsonb_build_object('branch_id', 7, 'month', '2026-12-01',
  'referrers', jsonb_build_array(jsonb_build_object('id', %s, 'goal', 5)))) $$, (select v from ids where k = 'r1_7')),
  'D6: el jefe sigue poniendo metas a freelancers');

-- RF-006b · «Cargar» de Referidos con freelancer nuevo y CI ------------------------------------------------------
select is(((public.referral_batch_save(jsonb_build_object('branch_id', 5,
  'referrer_new', jsonb_build_object('name', 'Lote Freelancer 073', 'kind', 'freelance', 'ci', (select ci6 from k)),
  'items', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'full_name', 'Lote 073',
    'phone', '7' || lpad((floor(random() * 1e7))::int::text, 7, '0')))))) ->> 'accepted')::int, 1,
  'RF-006b: «Cargar» con freelancer nuevo y CI');
select tests.logout();
select ok((pg_temp.ref_at((select ci6 from k), 5::smallint)).id is not null, 'RF-006b: «Cargar» crea la persona y su fila');

select * from finish();
rollback;
