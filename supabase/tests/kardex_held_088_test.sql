begin;
select no_plan();
-- Spec 088, D21: garantía y prestados pasan al día siguiente. enc.verdolago = 5, enc.trinidad = 7, jefe.ventas (9) = 5 y 7.
create temp table k as select (now() at time zone 'America/La_Paz')::date d;
grant select on k to authenticated, service_role;
delete from public.profile_branches where profile_id = '00000000-0000-4000-8000-000000000009';
insert into public.profile_branches (profile_id, branch_id) values ('00000000-0000-4000-8000-000000000009', 5), ('00000000-0000-4000-8000-000000000009', 7);
delete from public.kardex_daily; delete from public.riber_sales_daily; delete from public.riber_reads;
delete from public.shipment_events where shipment_id in (select id from public.shipments where branch_id in (5, 7));
delete from public.shipments where branch_id in (5, 7);
delete from public.kardex_entry_events; delete from public.kardex_entries;

create function pg_temp.falla(p_sql text) returns text language plpgsql as $$
declare v_d text; v_m text; v_h text; begin
  execute p_sql; return 'no falló';
exception when others then get stacked diagnostics v_m = message_text, v_d = pg_exception_detail, v_h = pg_exception_hint;
  return concat_ws('/', v_m, nullif(v_d, ''), nullif(v_h, ''));
end $$;
create function pg_temp.eq(p_name text, p_initial int, p_extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('class', 'phone', 'name', p_name, 'initial', p_initial, 'initial_reason', '', 'supplier', 0, 'collections', 0, 'other_branch', 0,
    'from_branch', null, 'sold', 0, 'sent', 0, 'to_branch', null, 'adjusted', 0, 'adjusted_reason', '', 'warranty', 0, 'loaned', 0) || p_extra $$;
create function pg_temp.get(p_branch int, p_back int default 0) returns jsonb language sql as $$ select public.kardex_get(p_branch::smallint, (select d - p_back from k)) $$;
create function pg_temp.rev(p_branch int, p_back int default 0) returns int language sql as $$ select (pg_temp.get(p_branch, p_back) ->> 'revision')::int $$;
create function pg_temp.guarda(p_branch int, p_items jsonb, p_back int default 0, p_note text default '') returns jsonb language sql as $$
  select public.kardex_save(p_branch::smallint, (select d - p_back from k), pg_temp.rev(p_branch, p_back), p_items, p_note) $$;
create function pg_temp.cierra(p_branch int, p_items jsonb, p_back int default 0, p_note text default '') returns jsonb language sql as $$
  select public.kardex_close(p_branch::smallint, (select d - p_back from k), pg_temp.rev(p_branch, p_back), p_items, p_note) $$;
create function pg_temp.riber(p_branch text, p_back int, p_status text, p_items jsonb) returns void language sql as $$
  select public.kardex_sync_save(jsonb_build_object('day', (select d - p_back from k), 'read_at', now(), 'rows', jsonb_build_array(jsonb_build_object('branch', p_branch,
    'status', p_status, 'closed_by', 'Ana Riber', 'closed_at', now(), 'reopens', 0, 'mismatches', 0,
    'classes', '{"phone":{"sold":1,"final":3}}'::jsonb, 'items', p_items)))) $$;
create function pg_temp.noche(p_branch int, p_back int default 0) returns jsonb language sql as $$
  select x from jsonb_array_elements(public.night_kardex((select d - p_back from k), p_branch::smallint) -> 'rows') x $$;
grant execute on all functions in schema pg_temp to authenticated, service_role;


-- Cadena en Captación: se anota, sigue igual dos días y vuelve.
select tests.login_as('00000000-0000-4000-8000-000000000009');
select lives_ok($$ select pg_temp.cierra(7, jsonb_build_array(pg_temp.eq('REDMI 14C 4-128', 1, '{"warranty":1}'), pg_temp.eq('SPARK 40', 5, '{"loaned":2,"sold":1}'), pg_temp.eq('AGOTADO', 1, '{"sold":1}')), 4) $$, 'día 1: garantía y prestados');
select is(pg_temp.get(7, 3) #> '{previous,items}', '[{"class":"phone","name":"REDMI 14C 4-128","units":1,"warranty":1,"loaned":0},{"class":"phone","name":"SPARK 40","units":4,"warranty":0,"loaned":2}]'::jsonb, 'el saldo dice cuánto es garantía y cuánto prestado');
select is(pg_temp.get(7, 3) -> 'items', jsonb_build_array(pg_temp.eq('REDMI 14C 4-128', 1, '{"warranty":1}'), pg_temp.eq('SPARK 40', 4, '{"loaned":2}')), 'día 2: abre con lo mismo');
select is(pg_temp.get(7, 3) ->> 'status', 'none', 'mirar no crea');
select lives_ok($$ select pg_temp.cierra(7, pg_temp.get(7, 3) -> 'items', 3) $$, 'se cierra sin tocar nada');
select is(pg_temp.noche(7, 3) #>> '{classes,phone,final}', '2', 'el reporte no cuenta como disponible lo que está afuera');
select is(pg_temp.get(7, 2) -> 'items', pg_temp.get(7, 3) -> 'items', 'día 3: sigue igual');
select lives_ok($$ select pg_temp.cierra(7, jsonb_build_array(pg_temp.eq('REDMI 14C 4-128', 1), pg_temp.eq('SPARK 40', 4, '{"loaned":1,"sold":1}')), 2) $$, 'día 3: volvió la garantía y se vendió un prestado');
select tests.login_as('00000000-0000-4000-8000-000000000007');
select is(pg_temp.get(7, 1) -> 'items', jsonb_build_array(pg_temp.eq('REDMI 14C 4-128', 1), pg_temp.eq('SPARK 40', 3, '{"loaned":1}')), 'día 4: la encargada ya no ve la garantía');
select is(pg_temp.falla($$ select pg_temp.cierra(7, jsonb_build_array(pg_temp.eq('REDMI 14C 4-128', 1, '{"warranty":1,"loaned":1}'), pg_temp.eq('SPARK 40', 3)), 1) $$), 'invalid_input/negative/REDMI 14C 4-128', 'más de lo disponible no cierra');

-- Un borrador ya empezado no se modifica solo.
select lives_ok($$ select pg_temp.guarda(7, jsonb_build_array(pg_temp.eq('REDMI 14C 4-128', 1), pg_temp.eq('SPARK 40', 3, '{"loaned":1}'))) $$, 'hoy se empieza antes de cerrar ayer');
select lives_ok($$ select pg_temp.cierra(7, jsonb_build_array(pg_temp.eq('REDMI 14C 4-128', 1, '{"warranty":1}'), pg_temp.eq('SPARK 40', 3, '{"loaned":1}')), 1) $$, 'ayer cierra con garantía');
select is(pg_temp.get(7) #> '{items,0,warranty}', '0'::jsonb, 'el borrador queda como estaba');
select is(pg_temp.get(7) #> '{previous,items,0,warranty}', '1'::jsonb, 'y la pantalla puede avisarlo');

-- Desde Riber Bulma: suma nombres repetidos y tolera que falten las claves.
reset role; set local role service_role;
select pg_temp.riber('riberalta', 1, 'closed', '[{"class":"phone","name":"HONOR X6 4-128","sold":0,"final":1,"warranty":1,"loaned":0},{"class":"phone","name":"honor x6 4/128","sold":0,"final":0,"warranty":1,"loaned":1},{"class":"minor","name":"PLANCHA","sold":0,"final":2}]');
reset role;
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is((select jsonb_object_agg(i ->> 'class', i - array['class','name']) from jsonb_array_elements(pg_temp.get(5) #> '{previous,items}') i),
  '{"phone":{"units":4,"warranty":2,"loaned":1},"minor":{"units":2,"warranty":0,"loaned":0}}'::jsonb, 'viene de Riber Bulma');
select is((select sum((i ->> 'warranty')::int) from jsonb_array_elements(pg_temp.get(5) -> 'items') i), 2::bigint, 'y abre con ella');

-- Permisos sin cambios.
select is(pg_temp.falla($$ select pg_temp.get(7) $$), 'forbidden', 'no ve otra sucursal');
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(pg_temp.falla($$ select pg_temp.get(5) $$), 'forbidden', 'auxiliar no');
reset role;
select ok(not has_function_privilege('authenticated', 'public._kardex_previous(smallint,date)', 'execute') and not has_function_privilege('anon', 'public.kardex_get(smallint,date)', 'execute'), 'la ayudante sigue cerrada');
select * from finish();
rollback;
