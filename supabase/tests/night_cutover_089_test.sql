begin;
select no_plan();
-- Spec 089, paso 1: el último día del sistema actual es un ajuste; después no se guardan ni se muestran lecturas congeladas.
create temp table k as select (now() at time zone 'America/La_Paz')::date d;
grant select on k to authenticated, service_role;
delete from public.riber_sales_daily; delete from public.riber_stock_daily; delete from public.riber_warranty_daily; delete from public.riber_reads;
delete from public.riber_months; delete from public.kardex_daily; delete from public.kardex_entry_events; delete from public.kardex_entries;
create function pg_temp.falla(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'no falló'; exception when others then return sqlerrm; end $$;
create function pg_temp.lectura(p_day date, p_units int) returns jsonb language sql as $$
  select jsonb_build_object('branch', 'trinidad', 'day', p_day, 'read_at', now(), 'ok', true, 'months', jsonb_build_array(to_char(p_day, 'YYYY-MM')),
    'sales', jsonb_build_array(jsonb_build_object('day', p_day, 'class', 'phone', 'payment', 'credit', 'units', p_units)), 'top', '[]'::jsonb,
    'stock', '{"phone":7,"phone_used":1,"major":6,"minor":2,"appliance_used":2}'::jsonb, 'warranty', '{"phones":2,"appliances":1}'::jsonb) $$;
create function pg_temp.kardex(p_day date) returns jsonb language sql as $$
  select jsonb_build_object('day', p_day, 'read_at', now(), 'rows', jsonb_build_array(jsonb_build_object('branch', 'trinidad', 'status', 'missing', 'reopens', 0, 'mismatches', 0, 'items', '[]'::jsonb))) $$;
create function pg_temp.suc(p_fn text, p_day date) returns jsonb language plpgsql as $$
declare r jsonb; begin
  execute format('select x from jsonb_array_elements(public.%I($1) -> %L) x where coalesce(x ->> ''id'', x ->> ''branch_id'')::int = 7', p_fn, case when p_fn = 'night_kardex' then 'rows' else 'branches' end) into r using p_day;
  return r; end $$;
grant execute on all functions in schema pg_temp to authenticated, service_role;

-- Estructura y permisos.
select ok((select relrowsecurity from pg_class where oid = 'public.night_source'::regclass), 'RLS');
select ok(not has_table_privilege('authenticated', 'public.night_source', 'select,insert,update,delete') and not has_table_privilege('anon', 'public.night_source', 'select'), 'sin acceso directo');
select ok(has_function_privilege('authenticated', 'public.night_cutover_set(date)', 'execute') and not has_function_privilege('anon', 'public.night_cutover_set(date)', 'execute'), 'anon no lo cambia');
select is((select count(*)::int from public.night_source), 1, 'una sola fila');
select is(public.riber_sync_plan() ->> 'last_day', '2027-01-14', 'sin ajuste rige el 14/01/2027');

-- Antes del corte todo se guarda como siempre.
set local role service_role;
select is(pg_temp.falla($$ select public.riber_sync_save(pg_temp.lectura((select d from k), 5)) $$), 'no falló', 'antes del corte guarda ventas');
select is(pg_temp.falla($$ select public.kardex_sync_save(pg_temp.kardex((select d from k))) $$), 'no falló', 'y kárdex');
reset role;

-- Quién lo cambia.
select tests.login_as('00000000-0000-4000-8000-000000000009');
select is(pg_temp.falla($$ select public.night_cutover_set((select d from k)) $$), 'forbidden', 'la jefa no');
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.falla($$ select public.night_cutover_set((select d from k)) $$), 'forbidden', 'la encargada no');
select tests.login_as('00000000-0000-4000-8000-000000000001');
select is(public.night_cutover_set((select d from k)) ->> 'cutover_day', (select d::text from k), 'Sistemas sí');
select tests.login_as('00000000-0000-4000-8000-000000000002');
select is(pg_temp.falla('select public.night_cutover_set(null)'), 'invalid_input', 'sin fecha no');
select is(pg_temp.falla($$ select public.night_cutover_set('infinity') $$), 'invalid_input', 'fecha infinita no');
select is(pg_temp.falla($$ select public.night_cutover_set('2026-11-30') $$), 'invalid_input', 'antes de diciembre de 2026 es un error de tipeo');
-- El mismo día del corte todavía vale.
select is(public.night_report((select d from k)) ->> 'last_day', (select d::text from k), 'el reporte lo informa');
select is((pg_temp.suc('night_report', (select d from k)) #>> '{stock,phone}')::int, 7, 'el día del corte se ve completo');

-- La fecha se anota tarde: ayer fue el corte y ya se había guardado la lectura de hoy.
select is(public.night_cutover_set((select d - 1 from k)) ->> 'cutover_day', (select (d - 1)::text from k), 'Gerencia lo adelanta');
reset role;
select is((select updated_by from public.night_source), '00000000-0000-4000-8000-000000000002'::uuid, 'queda quién');
select ok((select updated_at from public.night_source) is not null, 'y cuándo');
select is(public.riber_sync_plan() ->> 'last_day', (select (d - 1)::text from k), 'la lectura automática lo respeta');
set local role service_role;
select is(pg_temp.falla($$ select public.riber_sync_save(pg_temp.lectura((select d from k), 0)) $$), 'after_cutover', 'no guarda ventas congeladas');
select is(pg_temp.falla($$ select public.riber_sync_save(jsonb_build_object('branch', 'trinidad', 'day', (select d from k), 'read_at', now(), 'ok', false)) $$), 'after_cutover', 'ni una falla');
select is(pg_temp.falla($$ select public.kardex_sync_save(pg_temp.kardex((select d from k))) $$), 'after_cutover', 'ni kárdex');
select is(pg_temp.falla($$ select public.kardex_sync_save(pg_temp.kardex((select d - 1 from k))) $$), 'no falló', 'el día del corte todavía se puede corregir');
reset role;
select is((select units from public.riber_sales_daily where branch_id = 7 and day = (select d from k)), 5, 'lo guardado no se borra');

select tests.login_as('00000000-0000-4000-8000-000000000002');
select is(pg_temp.suc('night_report', (select d from k)) -> f, 'null'::jsonb, 'después del corte es sin dato: ' || f) from unnest(array['read_at', 'failed_at', 'stock', 'warranty']) f;
select is((select count(*)::int from jsonb_array_elements(public.night_report((select d from k)) -> 'sales') s where s ->> 1 = (select d::text from k)), 0, 'ni suma en el mes');
select is(pg_temp.suc('night_summary', (select d from k)) -> 'day', 'null'::jsonb, 'el resumen para Visión tampoco');
select is((select count(*)::int from jsonb_array_elements(public.night_comparison((select d from k)) -> 'sales') s where s ->> 1 = (select d::text from k)), 0, 'ni las comparativas');
select is(pg_temp.suc('night_kardex', (select d from k)) ->> 'status', 'not_read', 'kárdex: no dice «Falta»');
select is(public.kardex_get(7::smallint, (select d from k)) -> 'sales', 'null'::jsonb, 'llenar el kárdex no compara con ventas que no llegan');
select is(public.kardex_get(7::smallint, (select d from k)) -> 'riber', 'null'::jsonb, 'ni con el kárdex de Riber Bulma');
select is(public.kardex_get(7::smallint, (select d from k)) ->> 'can_edit', 'true', 'y se sigue pudiendo llenar');

-- La fecha estaba mal: se corrige y vuelve.
select lives_ok($$ select public.night_cutover_set((select d + 5 from k)) $$, 'se corrige');
select is((pg_temp.suc('night_report', (select d from k)) #>> '{stock,phone}')::int, 7, 'vuelve lo guardado');
select is((public.kardex_get(7::smallint, (select d from k)) #>> '{sales,phone}')::int, 5, 'y la comparación del kárdex');
select * from finish();
rollback;
