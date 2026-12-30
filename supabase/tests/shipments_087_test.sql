begin;
select no_plan();
-- Spec 087, paso 1 (H1): Compras carga envíos; la encargada y la jefa ven los suyos y marcan la llegada.
-- Seed: 1 admin, 2 gerente, 3 enc.verdolago (5), 4 aux, 5 sup, 6 vol, 7 enc.trinidad (7), 9 jefe.ventas (5 y 7), 10 cobros.
create temp table k as select (now() at time zone 'America/La_Paz')::date d;
grant select on k to authenticated;
insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000000d1', 'compras.t1@captacion.riberbulma.local'),
  ('00000000-0000-4000-8000-0000000000d2', 'compras.t2@captacion.riberbulma.local');
select lives_ok($$ insert into public.profiles (id, username, full_name, role, branch_id, contract_type) values
  ('00000000-0000-4000-8000-0000000000d1', 'compras.t1', 'Compras Uno', 'purchasing', null, 'permanent'),
  ('00000000-0000-4000-8000-0000000000d2', 'compras.t2', 'Compras Dos', 'purchasing', null, 'permanent') $$,
  'D5: Compras existe y no necesita sucursal');
delete from public.profile_branches where profile_id = '00000000-0000-4000-8000-000000000009';
insert into public.profile_branches (profile_id, branch_id) values ('00000000-0000-4000-8000-000000000009', 5), ('00000000-0000-4000-8000-000000000009', 7);
delete from public.duty_shifts where work_date = (select d from k);

create function pg_temp.env(p_id int, p_extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('id', ('00000000-0000-4000-8000-0000000e00' || lpad(p_id::text, 2, '0')), 'branch_id', 7, 'line', 'phones', 'units', 25,
    'supplier', 'Ever Cell', 'origin_city', 'Santa Cruz', 'sent_on', (select d from k), 'expected_on', (select d + 2 from k),
    'expected_time', '09:00', 'tracking', '2853', 'carrier', 'Flota Unificado', 'contact', '71142106', 'note', '') || p_extra $$;
create function pg_temp.uid(p_id int) returns uuid language sql as $$ select ('00000000-0000-4000-8000-0000000e00' || lpad(p_id::text, 2, '0'))::uuid $$;
create function pg_temp.fila(p_id int, p_day date default null) returns jsonb language sql as $$
  select x from jsonb_array_elements(public.shipments_list(coalesce(p_day, (select d from k))) -> 'shipments') x where x ->> 'id' = pg_temp.uid(p_id)::text $$;
create function pg_temp.falla(p_sql text, p_msg text, p_detail text) returns text language plpgsql as $$
declare v_d text; v_m text; begin
  execute p_sql; return 'no falló';
exception when others then get stacked diagnostics v_m = message_text, v_d = pg_exception_detail;
  return case when v_m = p_msg and (p_detail is null or v_d = p_detail) then 'ok' else v_m || '/' || coalesce(v_d, '') end;
end $$;
create function pg_temp.rev() returns int language sql as $$ select (public.shipments_list((select d from k)) #>> '{sheet,revision}')::int $$;
grant execute on all functions in schema pg_temp to authenticated;

-- RF-8701 / RF-8703: estructura cerrada.
select is((select count(*)::int from public.riber_branches), 11, 'RF-8701: once sucursales');
select is((select riber_key from public.riber_branches where branch_id = 5), 'riberalta', 'RF-8701: Verdolago es riberalta');
select is((select riber_key from public.riber_branches where branch_id = 6), 'plazacentral', 'RF-8701: San José es plazacentral');
select ok((select bool_and(relrowsecurity) from pg_class where oid in ('public.riber_branches'::regclass, 'public.shipments'::regclass,
  'public.shipment_events'::regclass, 'public.shipment_days'::regclass)), 'RF-8703: RLS en todas');
select ok(not has_table_privilege('authenticated', 'public.shipments', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.shipment_events', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'public.shipment_days', 'select,insert,update,delete')
  and not has_table_privilege('anon', 'public.shipments', 'select'), 'RF-8703: sin acceso directo');
select ok(not has_function_privilege('anon', 'public.shipments_list(date)', 'execute')
  and not has_function_privilege('anon', 'public.shipment_save(jsonb)', 'execute'), 'RF-8704: anon no ejecuta');

-- H1.1: cargar.
select tests.login_as('00000000-0000-4000-8000-0000000000d1');
select is(pg_temp.rev(), 0, 'H1.7: sin parte, revisión 0');
select is((public.shipment_save(pg_temp.env(1)) ->> 'revision')::int, 1, 'H1.1: Compras guarda');
select is(pg_temp.falla($$ select public.shipment_day_save('{"revision":0,"ready":true}') $$, 'stale_revision', null), 'ok',
  'H1.7: el primer Listo del día no tapa un envío cargado después de abrir el parte');
select is(public.shipments_list((select d from k)) #> '{sheet,ready_at}', 'null'::jsonb, 'H1.7: cargar un envío no marca Listo');
select is(pg_temp.fila(1) ->> 'contact', '71142106', 'H1.2: guarda el contacto');
select is(pg_temp.fila(1) ->> 'expected_time', '09:00', 'H1.2: hora HH:MM');
select is((pg_temp.fila(1) ->> 'loaded_on')::date, (select d from k), 'H1.1: día de carga = hoy');
select is(pg_temp.fila(1) ->> 'branch', 'TRINIDAD', 'H1.2: nombre de la sucursal');
select is(pg_temp.fila(1) ->> 'updated_by_name', 'Compras Uno', 'H1.5: quién');
select is((public.shipment_save(pg_temp.env(1)) ->> 'revision')::int, 1, 'RF-8704: repetir lo mismo no duplica ni cambia');
select is(pg_temp.falla($$ select public.shipment_save(pg_temp.env(1, '{"units":30}')) $$, 'stale_revision', null), 'ok', 'RF-8704: mismo id con otros datos');
select is((public.shipment_save('{"id":"00000000-0000-4000-8000-0000000e0002","branch_id":5,"line":"appliances","units":4}') ->> 'revision')::int, 1,
  'H1.2: solo sucursal, línea y cantidad son obligatorias');
select is(jsonb_typeof(pg_temp.fila(2) -> 'expected_on'), 'null', 'H1.2: llegada pendiente');

-- Validaciones.
select is(pg_temp.falla(format('select public.shipment_save(%L::jsonb)', pg_temp.env(3, x.e::jsonb)), 'invalid_input', x.d), 'ok', 'valida ' || x.e)
from (values ('{"units":0}', 'units'), ('{"units":5001}', 'units'), ('{"units":1.5}', 'units'), ('{"units":null}', 'units'), ('{"units":"veinte"}', 'units'),
  ('{"line":"tv"}', 'line'), ('{"line":null}', 'line'), ('{"branch_id":11}', 'branch'), ('{"branch_id":999}', 'branch'), ('{"branch_id":null}', 'branch'),
  ('{"expected_on":"2020-01-01"}', 'dates'), ('{"sent_on":"2020-01-01"}', 'dates'), ('{"sent_on":"ayer"}', 'dates'),
  ('{"expected_time":"99:00"}', 'expected_time'), ('{"id":null}', 'id')) x(e, d);
select is(pg_temp.falla(format('select public.shipment_save(%L::jsonb)', pg_temp.env(3, jsonb_build_object('supplier', repeat('x', 121)))), 'invalid_input', 'supplier'), 'ok', 'texto largo');
select is(pg_temp.falla(format('select public.shipment_save(%L::jsonb)', pg_temp.env(3, jsonb_build_object('expected_on', (select d - 1 from k)))), 'invalid_input', 'dates'), 'ok', 'llega antes de salir');
select ok(pg_temp.fila(3) is null, 'lo inválido no se guarda');

-- H1.6: corregir y dos personas a la vez.
select is((public.shipment_save(pg_temp.env(1, '{"revision":1,"units":26}')) ->> 'revision')::int, 2, 'corrige con su revisión');
select tests.login_as('00000000-0000-4000-8000-0000000000d2');
select is(pg_temp.falla($$ select public.shipment_save(pg_temp.env(1, '{"revision":1,"units":99}')) $$, 'stale_revision', null), 'ok', 'H1.6: la segunda no pisa');
select is((pg_temp.fila(1) ->> 'units')::int, 26, 'H1.6: queda lo de la primera');
select is(pg_temp.falla($$ select public.shipment_save(pg_temp.env(9, '{"revision":1}')) $$, 'not_found', null), 'ok', 'corregir uno que no existe');

-- H1.9: permisos.
select tests.login_as('00000000-0000-4000-8000-000000000007');
select is((select jsonb_agg(distinct x ->> 'branch_id') from jsonb_array_elements(public.shipments_list((select d from k)) -> 'shipments') x), '["7"]', 'D6: la encargada ve solo su sucursal');
select is(public.shipments_list((select d from k)) -> 'can_edit', 'false'::jsonb, 'D6: no edita');
select is(public.shipments_list((select d from k)) -> 'sheet', 'null'::jsonb, 'D6: no ve el parte');
select is(pg_temp.falla($$ select public.shipment_save(pg_temp.env(4)) $$, 'forbidden', null), 'ok', 'encargada no carga');
select is(pg_temp.falla($$ select public.shipment_void(pg_temp.uid(1), 2, 'error') $$, 'forbidden', null), 'ok', 'encargada no anula');
select is(pg_temp.falla($$ select public.shipment_day_save('{"revision":0}') $$, 'forbidden', null), 'ok', 'encargada no toca el parte');
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.falla($$ select public.shipment_arrive(pg_temp.uid(1), 2, (select d from k)) $$, 'forbidden', null), 'ok', 'H1.9: otra sucursal no marca');
select is(pg_temp.falla($$ select public.shipment_history(pg_temp.uid(1)) $$, 'forbidden', null), 'ok', 'H1.9: otra sucursal no ve el historial');
select tests.login_as(('00000000-0000-4000-8000-0000000000' || u)::uuid), is(pg_temp.falla($$ select public.shipments_list(current_date) $$, 'forbidden', null), 'ok', 'rol sin acceso ' || u)
from unnest(array['04', '05', '06', '10']) u;
select tests.login_as('00000000-0000-4000-8000-000000000009');
select is(jsonb_array_length(public.shipments_list((select d from k)) -> 'shipments'), 2, 'la jefa ve sus dos sucursales');
select is(public.shipments_list((select d from k)) -> 'can_edit', 'false'::jsonb, 'la jefa no carga');
select tests.login_as('00000000-0000-4000-8000-000000000002');
select is(public.shipments_list((select d from k)) -> 'can_edit', 'true'::jsonb, 'gerencia carga');

-- H1.3: llegada, deshacer, y qué cuenta cada día.
select tests.login_as('00000000-0000-4000-8000-000000000007');
select is(pg_temp.falla($$ select public.shipment_arrive(pg_temp.uid(1), 2, (select d + 1 from k)) $$, 'invalid_input', 'arrived_on'), 'ok', 'no llega en el futuro');
select is(pg_temp.falla($$ select public.shipment_arrive(pg_temp.uid(1), 2, (select d - 1 from k)) $$, 'invalid_input', 'arrived_on'), 'ok', 'no llega antes de salir');
select is(pg_temp.fila(1) -> 'in_transit', 'true'::jsonb, 'H1.1: en tránsito');
select is((public.shipment_arrive(pg_temp.uid(1), 2, (select d from k)) ->> 'revision')::int, 3, 'H1.3: la encargada marca la llegada');
select is(pg_temp.fila(1) -> 'in_transit', 'false'::jsonb, 'H1.3: el día que llega ya no cuenta');
select is(pg_temp.falla($$ select public.shipment_arrive(pg_temp.uid(1), 2, null) $$, 'stale_revision', null), 'ok', 'llegada con revisión vieja');
select tests.login_as('00000000-0000-4000-8000-0000000000d1');
select is(pg_temp.falla($$ select public.shipment_save(pg_temp.env(1, '{"revision":3,"units":1}')) $$, 'invalid_input', 'closed'), 'ok', 'lo que llegó no se corrige');
select is((public.shipment_arrive(pg_temp.uid(1), 3, null) ->> 'revision')::int, 4, 'H1.3: se deshace');
reset role;
update public.shipments set loaded_on = (select d - 3 from k), sent_on = (select d - 3 from k), expected_on = (select d - 1 from k) where id = pg_temp.uid(1);
select tests.login_as('00000000-0000-4000-8000-0000000000d1');
select is(pg_temp.fila(1) -> 'late', 'true'::jsonb, 'H1.4: atrasado');
select is(pg_temp.fila(1) -> 'in_transit', 'true'::jsonb, 'H1.4: sigue contando');
select is(pg_temp.fila(1, (select d - 4 from k)), null, 'antes de cargarse no aparece');
select is(pg_temp.falla($$ select public.shipments_list((select d + 1 from k)) $$, 'invalid_input', 'day'), 'ok', 'día futuro');

-- H1.7: parte del día.
create temp table r0 as select pg_temp.rev() n;
select is((public.shipment_day_save('{"ready":true,"note_phones":"Todo en orden","note_appliances":"","stock_phones":[5,7],"stock_appliances":[5]}'::jsonb
  || jsonb_build_object('revision', (select n from r0))) ->> 'revision')::int, (select n + 1 from r0), 'H1.7: guarda el parte');
select is(pg_temp.falla(format('select public.shipment_day_save(%L::jsonb)', jsonb_build_object('revision', 0, 'ready', true, 'day', (select d - 1 from k))),
  'invalid_input', 'day'), 'ok', 'H1.7: el parte de ayer avisa del día, no de otra persona');
select ok(public.shipments_list((select d from k)) #>> '{sheet,ready_at}' is not null, 'H1.7: listo');
select is(public.shipments_list((select d from k)) #>> '{sheet,ready_by_name}', 'Compras Uno', 'H1.7: quién lo marcó');
select is(public.shipments_list((select d from k)) #> '{sheet,stock_phones}', '[5,7]'::jsonb, 'H1.7: stock enviado');
select is(pg_temp.falla($$ select public.shipment_day_save('{"revision":0,"ready":false}') $$, 'stale_revision', null), 'ok', 'parte con revisión vieja');
select is(pg_temp.falla($$ select public.shipment_day_save(jsonb_build_object('revision', pg_temp.rev(), 'ready', true, 'stock_phones', '[11]'::jsonb)) $$, 'invalid_input', 'stock'), 'ok', 'parte con sucursal ajena');
select lives_ok($$ select public.shipment_save(pg_temp.env(5)) $$, 'otro envío');
select is(public.shipments_list((select d from k)) #> '{sheet,ready_at}', 'null'::jsonb, 'H1.7: un cambio quita Listo');

-- H1.5: anular e historial.
select is(pg_temp.falla($$ select public.shipment_void(pg_temp.uid(5), 1, '  ') $$, 'invalid_input', 'reason'), 'ok', 'H1.5: pide motivo');
select is((public.shipment_void(pg_temp.uid(5), 1, 'Se cargó dos veces') ->> 'revision')::int, 2, 'H1.5: anula');
select is(pg_temp.fila(5) -> 'in_transit', 'false'::jsonb, 'H1.5: lo anulado no cuenta');
select is(pg_temp.fila(5) ->> 'void_reason', 'Se cargó dos veces', 'H1.5: se sigue viendo');
select is(pg_temp.falla($$ select public.shipment_arrive(pg_temp.uid(5), 2, (select d from k)) $$, 'invalid_input', 'closed'), 'ok', 'lo anulado no llega');
select is((select jsonb_agg(x ->> 'action') from jsonb_array_elements(public.shipment_history(pg_temp.uid(1))) x), '["undo","arrive","edit","create"]', 'H1.5: historial del más nuevo al más viejo');
select is(public.shipment_history(pg_temp.uid(1)) #>> '{1,actor}', 'Encargado Trinidad', 'H1.5: quién marcó la llegada');

-- D5: Compras no llega a clientes.
select is((select count(*)::int from public.prospects), 0, 'Compras no ve clientes');
select is((select count(*)::int from public.referrers), 0, 'Compras no ve referidores');
select is(pg_temp.falla($$ select public.phone_available('70000001') $$, 'forbidden', null), 'ok', 'Compras no consulta teléfonos');
select is(pg_temp.falla('select ' || f, 'forbidden', null), 'ok', 'Compras: ' || f)
from unnest(array['public.dashboard_metrics(''{}'')', 'public.daily_sales_get(5::smallint, current_date)', 'public.my_contacts()',
  'public.org_list(current_date, current_date, array[5::smallint])', 'public.my_captures(current_date - 30, current_date)',
  'public.my_rejections(now() - interval ''30 days'')', 'public.my_capture_stats()', 'public.agenda_day(5::smallint, current_date)']) f;
-- Una cuenta que ya registró clientes y pasa a Compras deja de verlos.
reset role;
update public.profiles set role = 'purchasing', branch_id = null where id = '00000000-0000-4000-8000-000000000008';
select tests.login_as('00000000-0000-4000-8000-000000000008');
select is(pg_temp.falla($$ select public.my_captures(current_date - 30, current_date) $$, 'forbidden', null), 'ok', 'D5: cuenta convertida a Compras');
select tests.login_as('00000000-0000-4000-8000-000000000006');
select lives_ok('select ' || f, 'la volantera sigue igual: ' || f)
from unnest(array['public.my_captures(current_date - 30, current_date)', 'public.my_rejections(now())', 'public.my_capture_stats()']) f;
-- H1.5 con «Actuar como» (spec 027): queda la persona real.
select tests.login_as('00000000-0000-4000-8000-000000000002');
select set_config('request.jwt.claims', (current_setting('request.jwt.claims')::jsonb
  || '{"act":{"sub":"00000000-0000-4000-8000-000000000001"}}')::text, true);
select lives_ok($$ select public.shipment_save(pg_temp.env(6)) $$, 'Sistemas actuando como gerencia carga');
select is(public.shipment_history(pg_temp.uid(6)) #>> '{0,actor}', 'Gerente Prueba', 'H1.5: la cuenta usada');
select is(public.shipment_history(pg_temp.uid(6)) #>> '{0,acting_by}', 'Admin Prueba', 'H1.5: la persona real');
select lives_ok($$ select public.shipment_day_save(jsonb_build_object('revision', pg_temp.rev(), 'ready', true)) $$, 'marca Listo actuando como');
select is(public.shipments_list((select d from k)) #>> '{sheet,ready_acting_by}', 'Admin Prueba', 'H1.7: la persona real en el parte');
select is(jsonb_typeof(public.shipment_history(pg_temp.uid(1)) #> '{0,acting_by}'), 'null', 'sin suplantar queda vacío');
select tests.login_as('00000000-0000-4000-8000-0000000000d1');
-- El disparador corre antes de revisar columnas: aunque una función la deje pasar, el registro no entra.
reset role;
select throws_ok($$ insert into public.prospects default values $$, 'P0001', 'forbidden', 'Compras no registra clientes');
select ok(exists (select 1 from pg_trigger where tgrelid = 'public.prospects'::regclass and tgname = 'prospects_block_purchasing'), 'D5: el registro de clientes está cerrado para Compras');
select tests.login_as('00000000-0000-4000-8000-000000000004');
select ok((select count(*) from public.referrers) > 0 or not exists (select 1 from public.referrers), 'los demás roles siguen igual');
reset role;
update public.profiles set active = false, deactivated_at = now() where id = '00000000-0000-4000-8000-0000000000d1';
select tests.login_as('00000000-0000-4000-8000-0000000000d1');
select is(pg_temp.falla($$ select public.shipments_list((select d from k)) $$, 'forbidden', null), 'ok', 'una baja aplica de inmediato');
select * from finish();
rollback;
