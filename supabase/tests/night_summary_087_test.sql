begin;
select no_plan();
-- Spec 087, paso 5: resumen compacto que Visión puede leer entero (el conector corta en 50.000 caracteres).
create temp table k as select d, date_trunc('month', d)::date m, (date_trunc('month', d) - interval '1 month')::date p
  from (select (now() at time zone 'America/La_Paz')::date d) x;
grant select on k to authenticated, service_role;
delete from public.duty_shifts where work_date = (select d from k);
delete from public.profile_branches where profile_id = '00000000-0000-4000-8000-000000000009';
insert into public.profile_branches (profile_id, branch_id) values ('00000000-0000-4000-8000-000000000009', 5), ('00000000-0000-4000-8000-000000000009', 7);
delete from public.riber_sales_daily; delete from public.riber_stock_daily; delete from public.riber_warranty_daily; delete from public.riber_reads; delete from public.held_units;
-- Trinidad (7) y Verdolago (5) con lectura; Cobija (2) solo con una falla.
insert into public.riber_reads (day, branch_id, read_at, failed_at) select d, b, now(), null::timestamptz from k, unnest(array[5, 7]) b union all select d, 2, null, now() from k;
insert into public.riber_stock_daily (day, branch_id, class, units) select d, b, c, 10 from k, unnest(array[5, 7]) b, unnest(array['phone','phone_used','major','minor','appliance_used']) c;
insert into public.riber_warranty_daily (day, branch_id, line, units) select d, b, l, 2 from k, unnest(array[5, 7]) b, unnest(array['phones','appliances']) l;
-- Todos los días del mes hasta hoy, el mes anterior completo, julio y noviembre: 1 de cada clase y forma de pago.
insert into public.riber_sales_daily (branch_id, day, class, payment, units)
select b, g::date, c, y, case when b = 7 and g::date = k.d and c = 'phone' and y = 'credit' then 4 else 1 end
from k, unnest(array[5, 7]) b, unnest(array['phone','phone_used','major','minor','appliance_used']) c, unnest(array['credit','cash']) y,
  lateral (select generate_series(k.p, k.d, interval '1 day') g union select generate_series('2026-07-01'::date, '2026-07-31', interval '1 day')
    union select generate_series('2026-11-01'::date, '2026-11-30', interval '1 day')) g;
create function pg_temp.falla(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'no falló'; exception when others then return sqlerrm; end $$;
create function pg_temp.res(p_branch int default null) returns jsonb language sql as $$ select public.night_summary((select d from k), p_branch::smallint) $$;
create function pg_temp.suc(p_id int) returns jsonb language sql as $$ select x from jsonb_array_elements(pg_temp.res() -> 'branches') x where (x ->> 'id')::int = p_id $$;
-- Suma directa de la tabla, para no repetir la cuenta de la función.
create function pg_temp.suma(p_branch int, p_from date, p_to date, p_classes text[], p_pay text default null) returns int language sql security definer set search_path = '' as $$
  select coalesce(sum(units), 0)::int from public.riber_sales_daily where branch_id = p_branch and day between p_from and p_to and class = any(p_classes) and (p_pay is null or payment = p_pay) $$;
grant execute on all functions in schema pg_temp to authenticated;

select ok(not has_function_privilege('anon', 'public.night_summary(date,smallint)', 'execute') and has_function_privilege('authenticated', 'public.night_summary(date,smallint)', 'execute'), 'permisos');
select is((select kind || '/' || area from public.mcp_catalog where fn = 'night_summary'), 'read/noche', 'está en el catálogo, de solo lectura');

select tests.login_as('00000000-0000-4000-8000-000000000002');
select is(jsonb_array_length(pg_temp.res() -> 'branches'), 11, 'gerencia: once sucursales');
select ok(length(pg_temp.res()::text) < 25000, 'cabe holgado en el conector');
select is(pg_temp.res() ->> 'day', (select d::text from k), 'dice el día');
select ok(pg_temp.res() ? 'today' and pg_temp.res() ? 'last_day', 'dice hoy y el último día del sistema');

-- Ventas del día y acumulados: [crédito, contado] por clase.
select is(pg_temp.suc(7) #> '{day,phone}', '[4, 1]'::jsonb, 'día: crédito y contado por clase');
select is((select count(*)::int from jsonb_object_keys(pg_temp.suc(7) -> 'day')), 5, 'día: las cinco clases');
select is((pg_temp.suc(7) #>> '{month,phone,0}')::int, pg_temp.suma(7, (select m from k), (select d from k), '{phone}', 'credit'), 'mes: crédito hasta el día');
select is((pg_temp.suc(7) #>> '{previous,phones}')::int, pg_temp.suma(7, (select p from k), (select m - 1 from k), '{phone,phone_used}'), 'mes anterior completo: celulares');
select is((pg_temp.suc(7) #>> '{previous,appliances}')::int, pg_temp.suma(7, (select p from k), (select m - 1 from k), '{major,appliance_used}'), 'mes anterior: electro mayor con semi nuevo');
select is((pg_temp.suc(7) #>> '{last14,phones}')::int, pg_temp.suma(7, (select d - 13 from k), (select d from k), '{phone,phone_used}'), '14 días, para los días de stock');
select is((pg_temp.suc(7) #>> '{july,small}')::int, pg_temp.suma(7, '2026-07-01', least('2026-07-31'::date, '2026-07-01'::date + extract(day from (select d from k))::int - 1), '{minor}'), 'julio hasta el mismo día');
select is((pg_temp.suc(7) #>> '{november,phones}')::int, pg_temp.suma(7, '2026-11-01', least('2026-11-30'::date, '2026-11-01'::date + extract(day from (select d from k))::int - 1), '{phone,phone_used}'), 'noviembre hasta el mismo día; no pasa del 30');
-- Avance semanal: 1-6, 7-13, 14-20 y 21-fin; solo crédito.
select is(jsonb_array_length(pg_temp.suc(7) -> 'credit_weeks'), 4, 'cuatro semanas');
select is((select sum((w ->> 'phones')::int)::int from jsonb_array_elements(pg_temp.suc(7) -> 'credit_weeks') w), pg_temp.suma(7, (select m from k), (select d from k), '{phone,phone_used}', 'credit'), 'las semanas suman el crédito del mes');
select is((pg_temp.suc(7) #>> '{credit_weeks,0,appliances}')::int, pg_temp.suma(7, (select m from k), least((select d from k), (select m + 5 from k)), '{major,appliance_used}', 'credit'), 'primera semana: del 1 al 6');

-- Lo que ya calcula el reporte sale igual.
select is(pg_temp.suc(7) -> f, (select x -> f from jsonb_array_elements(public.night_report((select d from k)) -> 'branches') x where (x ->> 'id')::int = 7), 'igual que night_report: ' || f)
from unnest(array['name', 'read_at', 'stock', 'warranty', 'transit', 'held', 'held_last', 'goals']) f;

-- Sin lectura nunca es cero.
select ok(pg_temp.suc(2) ->> 'read_at' is null and pg_temp.suc(2) ->> 'failed_at' is not null, 'Cobija: falló y lo dice');
select is(pg_temp.suc(2) -> f, 'null'::jsonb, 'sin lectura es null, no cero: ' || f) from unnest(array['day', 'month', 'credit_weeks', 'last14', 'stock', 'warranty']) f;
select is(pg_temp.suc(5) #> '{day,minor}', '[1, 1]'::jsonb, 'cada sucursal, lo suyo');

-- Alcance.
select is((select jsonb_agg(x -> 'id') from jsonb_array_elements(pg_temp.res(7) -> 'branches') x), '[7]'::jsonb, 'una sucursal pedida');
select is(pg_temp.falla($$ select public.night_summary((select d + 1 from k)) $$), 'invalid_input', 'día futuro');
select tests.login_as('00000000-0000-4000-8000-000000000009');
select is((select jsonb_agg(x -> 'id' order by (x ->> 'id')::int) from jsonb_array_elements(pg_temp.res() -> 'branches') x), '[5, 7]'::jsonb, 'jefa: solo las suyas');
select is(pg_temp.falla(format('select public.night_summary((select d from k), %s::smallint)', b)), 'forbidden', 'jefa: otra sucursal, no') from (values (2)) v(b);
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.falla($$ select pg_temp.res() $$), 'forbidden', 'encargada no');
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(pg_temp.falla($$ select pg_temp.res() $$), 'forbidden', 'auxiliar no');
reset role;
-- Como lo pide Visión, por el conector.
select is(jsonb_array_length(public.mcp_read('00000000-0000-4000-8000-000000000002', 'night_summary', jsonb_build_object('p_day', (select d from k))) -> 'branches'), 11, 'por el conector');
select * from finish();
rollback;
