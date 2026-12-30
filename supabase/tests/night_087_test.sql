begin;
select no_plan();
-- Spec 087, pasos 2 a 4: lectura guardada, «En cobros», reporte, comparativas y kárdex.
create temp table k as select (now() at time zone 'America/La_Paz')::date d;
grant select on k to authenticated, service_role;
delete from public.profile_branches where profile_id = '00000000-0000-4000-8000-000000000009';
insert into public.profile_branches (profile_id, branch_id) values ('00000000-0000-4000-8000-000000000009', 5), ('00000000-0000-4000-8000-000000000009', 7);
delete from public.duty_shifts where work_date = (select d from k);
create function pg_temp.falla(p_sql text, p_msg text, p_detail text) returns text language plpgsql as $$
declare v_d text; v_m text; begin
  execute p_sql; return 'no falló';
exception when others then get stacked diagnostics v_m = message_text, v_d = pg_exception_detail;
  return case when v_m = p_msg and (p_detail is null or v_d = p_detail) then 'ok' else v_m || '/' || coalesce(v_d, '') end;
end $$;
create function pg_temp.mes(p_back int default 0) returns text language sql as $$ select to_char((select d from k) - make_interval(months => p_back), 'YYYY-MM') $$;
create function pg_temp.lectura(p_branch text, p_units int, p_at timestamptz, p_extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('branch', p_branch, 'day', (select d from k), 'read_at', p_at, 'ok', true, 'months', jsonb_build_array(pg_temp.mes()),
    'sales', jsonb_build_array(jsonb_build_object('day', (select d from k), 'class', 'phone', 'payment', 'credit', 'units', p_units)),
    'top', jsonb_build_array(jsonb_build_object('month', pg_temp.mes(), 'class', 'phone', 'name', 'TECNO SPARK', 'units', p_units)),
    'stock', '{"phone":7,"phone_used":1,"major":6,"minor":2,"appliance_used":2}'::jsonb, 'warranty', '{"phones":2,"appliances":1}'::jsonb) || p_extra $$;
create function pg_temp.suc(p_id int, p_day date default null) returns jsonb language sql as $$
  select x from jsonb_array_elements(public.night_report(coalesce(p_day, (select d from k))) -> 'branches') x where (x ->> 'id')::int = p_id $$;
grant execute on all functions in schema pg_temp to authenticated, service_role;

-- Estructura.
select ok((select bool_and(c.relrowsecurity) and count(*) = 8 from pg_class c where c.oid in ('public.riber_sales_daily'::regclass, 'public.riber_stock_daily'::regclass,
  'public.riber_warranty_daily'::regclass, 'public.riber_top_monthly'::regclass, 'public.riber_reads'::regclass, 'public.riber_months'::regclass,
  'public.held_units'::regclass, 'public.kardex_daily'::regclass)), 'RLS en todas');
select ok(not has_table_privilege('authenticated', t, 'select,insert,update,delete') and not has_table_privilege('anon', t, 'select'), 'cerrada: ' || t)
from unnest(array['public.riber_sales_daily', 'public.riber_stock_daily', 'public.riber_warranty_daily', 'public.riber_top_monthly', 'public.riber_reads',
  'public.riber_months', 'public.held_units', 'public.kardex_daily']) t;
select ok(not has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute') and has_function_privilege('service_role', f, 'execute'), 'solo service_role: ' || f)
from unnest(array['public.riber_sync_plan()', 'public.riber_sync_save(jsonb)', 'public.kardex_sync_save(jsonb)']) f;
select ok(not has_function_privilege('anon', f, 'execute') and has_function_privilege('authenticated', f, 'execute'), 'con sesión: ' || f)
from unnest(array['public.night_report(date,smallint)', 'public.night_comparison(date,smallint)', 'public.night_kardex(date,smallint)',
  'public.held_units_get(smallint,date)', 'public.held_units_save(smallint,date,integer,integer)']) f;

-- Lectura guardada (RF-8706).
set local role service_role;
select is(jsonb_array_length(public.riber_sync_plan() -> 'branches'), 11, 'plan: once sucursales');
select is((public.riber_sync_plan() ->> 'today')::date, (select d from k), 'plan: hoy en La Paz');
select is(public.riber_sync_plan() -> 'closed', '[]'::jsonb, 'plan: ningún mes terminado leído');
select lives_ok($$ select public.riber_sync_save(pg_temp.lectura('trinidad', 4, now() - interval '1 hour')) $$, 'guarda Trinidad');
select lives_ok($$ select public.riber_sync_save(pg_temp.lectura('riberalta', 9, now() - interval '1 hour')) $$, 'guarda Verdolago');
select lives_ok($$ select public.riber_sync_save(pg_temp.lectura('trinidad', 5, now() - interval '10 minutes')) $$, 'relee Trinidad');
select lives_ok($$ select public.riber_sync_save(pg_temp.lectura('trinidad', 1, now() - interval '2 hours')) $$, 'llega tarde una lectura vieja');
select lives_ok($$ select public.riber_sync_save(jsonb_build_object('branch', 'trinidad', 'day', (select d from k), 'read_at', now(), 'ok', false)) $$, 'falla una lectura');
select lives_ok($$ select public.riber_sync_save(jsonb_build_object('branch', 'cobija', 'day', (select d from k), 'read_at', now(), 'ok', false)) $$, 'falla sin lectura previa');
select lives_ok($$ select public.riber_sync_save(pg_temp.lectura('trinidad', 5, now() - interval '9 minutes', jsonb_build_object('months', jsonb_build_array(pg_temp.mes(1)), 'sales', '[]'::jsonb, 'top', '[]'::jsonb))) $$,
  'mes terminado sin ventas');
select is(public.riber_sync_plan() -> 'closed', jsonb_build_array('trinidad:' || pg_temp.mes(1)), 'un mes terminado queda leído aunque no tenga ventas');
select isnt(pg_temp.falla($$ select public.riber_sync_save(pg_temp.lectura('feria', 1, now())) $$, '', null), 'no falló', 'sucursal desconocida');
select isnt(pg_temp.falla($$ select public.riber_sync_save(pg_temp.lectura('reyes', 1, now(), '{"sales":[{"day":"2026-12-01","class":"moto","payment":"credit","units":1}]}')) $$, '', null), 'no falló', 'clase desconocida');
select isnt(pg_temp.falla($$ select public.riber_sync_save(pg_temp.lectura('reyes', 1, now(), '{"stock":{"phone":1}}')) $$, '', null), 'no falló', 'existencias incompletas');
reset role;
select is((select count(*)::int from public.riber_sales_daily s where branch_id = 3), 0, 'lo inválido no deja nada a medias');

-- Reporte (H2).
select tests.login_as('00000000-0000-4000-8000-000000000002');
select is(jsonb_array_length(public.night_report((select d from k)) -> 'branches'), 11, 'H2.1: gerencia ve once');
select is((select x -> 3 from jsonb_array_elements(public.night_report((select d from k)) -> 'sales') x where x ->> 0 = '7'), '5'::jsonb, 'queda la lectura más nueva; la fallida no la pisa');
select is(pg_temp.suc(7) #>> '{stock,phone}', '7', 'existencias');
select is(pg_temp.suc(7) #>> '{warranty,phones}', '2', 'garantía');
select ok(pg_temp.suc(7) ->> 'read_at' is not null, 'hora de lectura');
select ok(pg_temp.suc(7) ->> 'failed_at' is not null, 'se sabe que la última falló');
select is(jsonb_typeof(pg_temp.suc(2) -> 'read_at'), 'null', 'H2.4: sin lectura es null');
select is(jsonb_typeof(pg_temp.suc(2) -> 'stock'), 'null', 'H2.4: nunca cero');
select is(jsonb_typeof(pg_temp.suc(7) -> 'held'), 'null', 'H2.6: En cobros sin cargar');
select is(jsonb_typeof(pg_temp.suc(7, (select d - 1 from k)) -> 'read_at'), 'null', 'H2.5: otro día no toma la lectura de hoy');
select is((public.night_report((select d from k)) ->> 'last_day')::date, date '2027-01-14', 'último día del sistema actual');
select is(pg_temp.falla($$ select public.night_report((select d + 1 from k)) $$, 'invalid_input', 'day'), 'ok', 'día futuro');

-- Alcance (D3).
select tests.login_as('00000000-0000-4000-8000-000000000009');
select is((select jsonb_agg(x -> 'id') from jsonb_array_elements(public.night_report((select d from k)) -> 'branches') x), '[7,5]'::jsonb, 'H2.2: la jefa ve las suyas, en orden');
select is((select count(*)::int from jsonb_array_elements(public.night_report((select d from k)) -> 'sales') x where x ->> 0 not in ('5', '7')), 0, 'H2.2: ni ventas de otras');
select is(jsonb_array_length(public.night_report((select d from k), 5::smallint) -> 'branches'), 1, 'filtra una');
select is(pg_temp.falla($$ select public.night_report((select d from k), 2::smallint) $$, 'forbidden', null), 'ok', 'otra sucursal');
select is(pg_temp.falla($$ select public.night_comparison((select d from k), 2::smallint) $$, 'forbidden', null), 'ok', 'comparativa de otra');
select is(pg_temp.falla($$ select public.night_kardex((select d from k), 2::smallint) $$, 'forbidden', null), 'ok', 'kárdex de otra');
reset role;
insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000000d1', 'compras.t1@captacion.riberbulma.local');
insert into public.profiles (id, username, full_name, role, contract_type) values ('00000000-0000-4000-8000-0000000000d1', 'compras.t1', 'Compras Uno', 'purchasing', 'permanent');
select tests.login_as(('00000000-0000-4000-8000-0000000000' || u)::uuid), is(pg_temp.falla(format('select public.%s((select d from k))', f), 'forbidden', null), 'ok', f || ' sin acceso ' || u)
from unnest(array['03', '04', '05', '06', '10', 'd1']) u, unnest(array['night_report', 'night_comparison', 'night_kardex']) f;

-- «En cobros» (D4, RF-8708): mismos permisos que las ventas del día.
select tests.login_as('00000000-0000-4000-8000-000000000007');
select lives_ok($$ select public.held_units_save(7::smallint, (select d from k), 12, 3) $$, 'D4: la encargada carga');
select is(public.held_units_get(7::smallint, (select d from k)) ->> 'phones', '12', 'lee lo suyo');
select is(public.held_units_get(7::smallint, (select d from k)) ->> 'updated_by_name', 'Encargado Trinidad', 'quién lo cargó');
select lives_ok($$ select public.held_units_save(7::smallint, (select d from k), 0, 0) $$, 'cero es un dato');
select is(pg_temp.falla($$ select public.held_units_save(5::smallint, (select d from k), 1, 1) $$, 'forbidden', null), 'ok', 'otra sucursal no');
select is(pg_temp.falla($$ select public.held_units_get(5::smallint, (select d from k)) $$, 'forbidden', null), 'ok', 'ni la lee');
select is(pg_temp.falla($$ select public.held_units_save(7::smallint, (select d - 1 from k), 1, 1) $$, 'day_closed', null), 'ok', 'día cerrado');
select is(pg_temp.falla($$ select public.held_units_save(7::smallint, (select d + 1 from k), 1, 1) $$, 'invalid_input', 'day'), 'ok', 'día futuro');
select is(pg_temp.falla($$ select public.held_units_save(7::smallint, (select d from k), -1, 1) $$, 'invalid_input', 'units'), 'ok', 'negativo');
select is(pg_temp.falla($$ select public.held_units_save(7::smallint, (select d from k), null, 1) $$, 'invalid_input', 'units'), 'ok', 'vacío');
select tests.login_as('00000000-0000-4000-8000-0000000000d1');
select is(pg_temp.falla($$ select public.held_units_save(7::smallint, (select d from k), 1, 1) $$, 'forbidden', null), 'ok', 'Compras no');
select tests.login_as('00000000-0000-4000-8000-000000000009');
select lives_ok($$ select public.held_units_save(5::smallint, (select d - 2 from k), 4, 1) $$, 'la jefa corrige un día pasado');
select is(pg_temp.suc(7) -> 'held', '{"phones":0,"appliances":0}'::jsonb, 'H2.6: cero cargado se ve como cero');
select is(jsonb_typeof(pg_temp.suc(5) -> 'held'), 'null', 'H2.6: sin dato de hoy');
select is((pg_temp.suc(5) ->> 'held_last')::date, (select d - 2 from k), 'H2.6: fecha del último');

-- Tránsito, metas y carga a mano dentro del reporte.
select tests.login_as('00000000-0000-4000-8000-0000000000d1');
select lives_ok($$ select public.shipment_save('{"id":"00000000-0000-4000-8000-0000000e0077","branch_id":7,"line":"phones","units":25}') $$, 'envío');
reset role;
delete from public.monthly_goals where month = date_trunc('month', (select d from k))::date and branch_id in (5, 7);
insert into public.monthly_goals (branch_id, line, month, units) values (7, 'phones', date_trunc('month', (select d from k))::date, 100), (7, 'appliances', date_trunc('month', (select d from k))::date, 0);
delete from public.daily_sales where day = (select d from k) and branch_id in (5, 7);
insert into public.daily_sales (branch_id, day, shift, line, payment, units, created_by, updated_by)
select 7, (select d from k), s, 'phones', 'credit', 2, '00000000-0000-4000-8000-000000000007', '00000000-0000-4000-8000-000000000007' from unnest(array['morning', 'afternoon']) s;
select tests.login_as('00000000-0000-4000-8000-000000000002');
select is(pg_temp.suc(7) -> 'transit', '{"phones":25,"appliances":0}'::jsonb, 'H1.1: en tránsito');
select is(pg_temp.suc(5) -> 'transit', '{"phones":0,"appliances":0}'::jsonb, 'sin envíos es cero');
select is(public.night_report((select d from k)) -> 'transit_ready', 'false'::jsonb, 'Compras no marcó Listo');
select is(pg_temp.suc(7) -> 'goals', '{"phones":100,"appliances":0}'::jsonb, 'D7: meta; cero es cero');
select is(pg_temp.suc(5) -> 'goals', '{"phones":null,"appliances":null}'::jsonb, 'D7: sin meta');
select is(pg_temp.suc(7) -> 'manual', '{"phones":4,"appliances":0,"small":0}'::jsonb, 'D2: carga a mano, los dos turnos');
select is(jsonb_typeof(pg_temp.suc(5) -> 'manual'), 'null', 'D2: sin carga a mano');
select is(public.night_comparison((select d from k)) -> 'months' ->> 0, '2026-07', 'H3.1: julio');
select is((select x ->> 'units' from jsonb_array_elements(public.night_comparison((select d from k)) -> 'top') x where x ->> 'branch_id' = '7'), '5', 'H3.2: más vendidos');

-- Kárdex (H4).
create function pg_temp.kx(p_branch text, p_status text, p_at timestamptz) returns jsonb language sql as $$
  select jsonb_build_object('day', (select d from k), 'read_at', p_at, 'rows', jsonb_build_array(jsonb_build_object('branch', p_branch, 'status', p_status,
    'closed_by', case when p_status = 'closed' then 'Luz Prueba' end, 'closed_at', case when p_status = 'closed' then p_at end, 'reopens', 0, 'mismatches', 1,
    'classes', '{"phone":{"final":9}}'::jsonb, 'items', '[{"class":"phone","name":"TECNO SPARK","final":9,"balanced":false}]'::jsonb))) $$;
grant execute on all functions in schema pg_temp to service_role;
set local role service_role;
select lives_ok($$ select public.kardex_sync_save(pg_temp.kx('trinidad', 'closed', now() - interval '1 hour')) $$, 'guarda kárdex');
select lives_ok($$ select public.kardex_sync_save(pg_temp.kx('trinidad', 'unreadable', now())) $$, 'después falla');
select lives_ok($$ select public.kardex_sync_save(pg_temp.kx('riberalta', 'unreadable', now())) $$, 'falla sin previo');
select isnt(pg_temp.falla($$ select public.kardex_sync_save(pg_temp.kx('reyes', 'otro', now())) $$, '', null), 'no falló', 'estado desconocido');
reset role;
create function pg_temp.kf(p_id int) returns jsonb language sql as $$ select x from jsonb_array_elements(public.night_kardex((select d from k)) -> 'rows') x where (x ->> 'branch_id')::int = p_id $$;
grant execute on all functions in schema pg_temp to authenticated;
select tests.login_as('00000000-0000-4000-8000-000000000009');
select is(pg_temp.kf(7) ->> 'status', 'closed', 'H4.1: una falla no borra lo leído');
select is(pg_temp.kf(7) ->> 'closed_by', 'Luz Prueba', 'H4.1: quién cerró');
select is(pg_temp.kf(5) ->> 'status', 'unreadable', 'H4.3: no se pudo leer, nunca Falta');
select is(jsonb_array_length(public.night_kardex((select d from k)) -> 'rows'), 2, 'la jefa ve sus dos filas, haya o no lectura');
select is(jsonb_typeof(pg_temp.kf(7) -> 'items'), 'null', 'el detalle solo viaja al pedir una sucursal');
select is(public.night_kardex((select d from k), 7::smallint) #>> '{rows,0,items,0,name}', 'TECNO SPARK', 'H4.3: detalle');
select tests.login_as('00000000-0000-4000-8000-000000000002');
select is(pg_temp.kf(2) ->> 'status', 'not_read', 'sin lectura todavía: tampoco es Falta');
-- Revisión independiente (2026-12-30): meses leídos a medias, falla del kárdex y sucursales fuera del reporte.
reset role;
delete from public.riber_months where branch_id = 2;
insert into public.riber_months (branch_id, month, read_at) values (2, '2026-11-01', '2026-11-14 23:55-04'), (2, '2026-07-01', '2026-11-14 23:55-04');
create function pg_temp.listo(p_day date) returns text language sql as $$
  select string_agg(m, ',' order by m) from jsonb_array_elements(public.night_comparison(p_day, 2::smallint) -> 'branches') b, jsonb_array_elements_text(b -> 'ready') m $$;
grant execute on all functions in schema pg_temp to authenticated;
select tests.login_as('00000000-0000-4000-8000-000000000002');
select is(pg_temp.listo('2026-11-10'), '2026-07,2026-11', 'H3: el mes del reporte vale si se leyó ese día o después, aunque el mes haya terminado');
select is(pg_temp.listo('2026-11-14'), '2026-07,2026-11', 'H3: leído ese mismo día');
select is(pg_temp.listo('2026-11-15'), '2026-07', 'H3: leído antes de ese día no alcanza');
select is(pg_temp.listo('2026-12-01'), '2026-07', 'H3: noviembre a medias no sirve para comparar');
select ok(pg_temp.kf(7) ->> 'read_at' is not null and pg_temp.kf(7) ->> 'failed_at' is not null, 'H4.1: conserva lo leído y dice que la última lectura falló');
select ok(pg_temp.kf(5) ->> 'failed_at' is not null, 'H4.3: hora de la falla sin lectura previa');
select is(public.held_units_get(7::smallint, (select d from k)) -> 'in_report', 'true'::jsonb, 'En cobros: Trinidad está en el reporte');
select is(public.held_units_get(11::smallint, (select d from k)) -> 'in_report', 'false'::jsonb, 'En cobros: Santa Rosa no está en el reporte');
select is(pg_temp.falla($$ select public.held_units_save(11::smallint, (select d from k), 1, 1) $$, 'invalid_input', 'branch'), 'ok', 'y no se puede cargar');
reset role;
set local role service_role;
select lives_ok($$ select public.kardex_sync_save(pg_temp.kx('trinidad', 'closed', now() + interval '1 minute')) $$, 'vuelve a leerse');
reset role;
select tests.login_as('00000000-0000-4000-8000-000000000002');
select is(jsonb_typeof(pg_temp.kf(7) -> 'failed_at'), 'null', 'una lectura buena borra el aviso de falla');
select * from finish();
rollback;
