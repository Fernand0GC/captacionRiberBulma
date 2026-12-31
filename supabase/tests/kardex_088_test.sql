begin;
select no_plan();
-- Spec 088: kárdex que se llena en Captación. enc.verdolago/sup.verdolago = 5, enc.trinidad = 7, jefe.ventas = 5 y 7.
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

-- Estructura y permisos (H5).
select ok((select bool_and(relrowsecurity) and count(*) = 2 from pg_class where oid in ('public.kardex_entries'::regclass, 'public.kardex_entry_events'::regclass)), 'RLS');
select ok(not has_table_privilege('authenticated', t, 'select,insert,update,delete') and not has_table_privilege('anon', t, 'select')
  and not has_table_privilege('service_role', t, 'select,insert,update,delete'), 'cerrada: ' || t)
from unnest(array['public.kardex_entries', 'public.kardex_entry_events']) t;
select ok(not has_function_privilege('anon', f, 'execute') and has_function_privilege('authenticated', f, 'execute'), 'con sesión: ' || f)
from unnest(array['public.kardex_get(smallint,date)', 'public.kardex_catalog(smallint)', 'public.kardex_save(smallint,date,integer,jsonb,text)',
  'public.kardex_close(smallint,date,integer,jsonb,text)', 'public.kardex_reopen(smallint,date,integer,text)']) f;
select ok(not has_function_privilege('authenticated', 'public.kardex_key(text)', 'execute'), 'kardex_key es interna');
select ok(not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname ~ 'kardex' and p.prosecdef
  and p.proname not in ('kardex_get', 'kardex_catalog', 'kardex_save', 'kardex_close', 'kardex_reopen', 'night_kardex')
  and has_function_privilege('authenticated', p.oid, 'execute')), 'ninguna ayudante queda abierta');

-- D11: misma clave que la app.
select is(public.kardex_key('TECNO SPARK 3 4-128'), public.kardex_key('Tecno Spark-3 4GB/128GB'), 'espacios, guiones y GB');
select is(public.kardex_key('Honor 600 e 8 RAM - 256 GB'), public.kardex_key('HONOR 600E 8-256'), 'RAM');
select is(public.kardex_key('Licuadora Básica'), public.kardex_key('LICUADORA BASICA'), 'tildes');
select isnt(public.kardex_key('SPARK 3 4-128'), public.kardex_key('SPARK 4 3-128'), 'el orden de los números importa');
select isnt(public.kardex_key(a), public.kardex_key(b), a || ' no es ' || b) from (values ('REDMI NOTE 14 PRO+ 8-256', 'REDMI NOTE 14 PRO 8-256'), ('SAMSUNG S24+ 8-256', 'SAMSUNG S24 8-256'), ('HONOR X9+', 'HONOR X9')) x(a, b);
select is(public.kardex_key(a), public.kardex_key(b), a || ' es ' || b) from (values ('REDMI PRO+ 8-256', 'Redmi Pro Plus 8+256'), ('REDMI 14 8+ 256', 'REDMI 14 8-256'), ('REDMI 14 8GB+ 256GB', 'REDMI 14 8-256'), ('BLACK+DECKER X', 'BLACK DECKER X')) x(a, b);
select isnt(public.kardex_key('A1 5-128'), public.kardex_key('A15 128'), 'los números no se pegan');

-- Saldo anterior: el último cerrado de cualquiera (D8). Garantía y prestados suman al saldo (D7).
set local role service_role;
select pg_temp.riber('riberalta', 3, 'closed', jsonb_build_array(
  '{"class":"phone","name":"TECNO SPARK 3 4-128","balanced":true,"initial":5,"supplier":0,"collections":0,"other_branch":0,"sold":1,"sent":0,"adjusted":0,"warranty":1,"loaned":1,"final":2}'::jsonb,
  '{"class":"major","name":"COCINA X","balanced":true,"initial":1,"supplier":0,"collections":0,"other_branch":0,"sold":1,"sent":0,"adjusted":0,"warranty":0,"loaned":0,"final":0}'::jsonb));
select pg_temp.riber('riberalta', 2, 'draft', '[]'::jsonb);
reset role;
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.get(5) ->> 'status', 'none', 'H1.7: mirar no crea');
select is(pg_temp.rev(5), 0, 'sin guardar, revisión 0');
select is(pg_temp.get(5) #>> '{previous,source}', 'riber', 'viene de Riber Bulma');
select is((pg_temp.get(5) #>> '{previous,day}')::date, (select d - 3 from k), 'del último cerrado');
select is((pg_temp.get(5) ->> 'unclosed_day')::date, (select d - 2 from k), 'H1.6: avisa el que quedó sin cerrar');
select is(jsonb_typeof(pg_temp.get(5, 2) -> 'unclosed_day'), 'null', 'sin borradores antes');
reset role; set local role service_role;
select pg_temp.riber('riberalta', 9, 'draft', '[]');
reset role;
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(jsonb_typeof(pg_temp.get(5, 2) -> 'unclosed_day'), 'null', 'un borrador anterior al último cerrado ya no se avisa');
select is(jsonb_array_length(pg_temp.get(5) -> 'items'), 1, 'lo que quedó en cero no aparece');
select is(pg_temp.get(5) #> '{items,0}', pg_temp.eq('TECNO SPARK 3 4-128', 4, '{"warranty":1,"loaned":1}'), 'inicial = final + garantía + prestados, que se arrastran (D21)');
select is(pg_temp.get(5) #> '{can_edit}', 'true'::jsonb, 'la encargada llena hoy');
select is(pg_temp.get(5) #> '{can_reopen}', 'false'::jsonb, 'la encargada no reabre');
select is(pg_temp.get(5) #> '{in_report}', 'true'::jsonb, 'su sucursal está en el reporte');
select is(jsonb_typeof(pg_temp.get(5) -> 'sales'), 'null', 'sin lectura, ventas null y no cero');
reset role;
select is((select count(*)::int from public.kardex_entries), 0, 'leer no escribió nada');

-- Guardar (H1.4, D12).
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is((pg_temp.guarda(5, jsonb_build_array(pg_temp.eq('TECNO SPARK 3 4-128', 4, '{"sold":9}'))) ->> 'revision')::int, 1, 'un borrador admite negativos');
select is(pg_temp.get(5) ->> 'status', 'draft', 'queda en borrador');
select is(pg_temp.get(5) ->> 'updated_by_name', (select full_name from public.profiles where id = '00000000-0000-4000-8000-000000000003'), 'quién');
select is(pg_temp.falla($$ select public.kardex_save(5::smallint, (select d from k), 0, '[]', '') $$), 'stale_revision', 'no pisa a otra persona');
select is(pg_temp.falla($$ select public.kardex_save(5::smallint, (select d from k), null, '[]', '') $$), 'stale_revision', 'sin revisión tampoco');
select tests.login_as('00000000-0000-4000-8000-000000000005');
select is((pg_temp.guarda(5, jsonb_build_array(pg_temp.eq('TECNO SPARK 3 4-128', 4)), 0, 'Nota') ->> 'revision')::int, 2, 'el supervisor también');
select is(pg_temp.get(5) ->> 'note', 'Nota', 'observación');

select is((public.kardex_save(5::smallint, (select d from k), 1, jsonb_build_array(pg_temp.eq('TECNO SPARK 3 4-128', 4)), 'Nota') ->> 'revision')::int, 2, 'si se perdió la respuesta, repetir lo mismo no es un choque');
select is(pg_temp.falla($$ select public.kardex_save(5::smallint, (select d from k), 1, jsonb_build_array(pg_temp.eq('TECNO SPARK 3 4-128', 4)), 'Otra') $$), 'stale_revision', 'con otro contenido sí');
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.falla($$ select public.kardex_save(5::smallint, (select d from k), 1, jsonb_build_array(pg_temp.eq('TECNO SPARK 3 4-128', 4)), 'Nota') $$), 'stale_revision', 'y si lo guardó otra persona, también');
select tests.login_as('00000000-0000-4000-8000-000000000005');

-- Entradas inválidas: nunca a medias.
select is(pg_temp.falla(format($$ select pg_temp.guarda(5, %L::jsonb) $$, v)), 'invalid_input/items', 'rechaza ' || n) from (values
  ('objeto', '{}'::jsonb), ('clase', jsonb_build_array(pg_temp.eq('AB', 1, '{"class":"moto"}'))), ('nombre corto', jsonb_build_array(pg_temp.eq(' A ', 1))),
  ('nombre largo', jsonb_build_array(pg_temp.eq(repeat('A', 161), 1))), ('negativo', jsonb_build_array(pg_temp.eq('AB', -1))), ('decimal', jsonb_build_array(pg_temp.eq('AB', 1, '{"sold":1.5}'))),
  ('texto', jsonb_build_array(pg_temp.eq('AB', 1, '{"sold":"1"}'))), ('enorme', jsonb_build_array(pg_temp.eq('AB', 10000))), ('sin clave', jsonb_build_array(pg_temp.eq('AB', 1) - 'sold')),
  ('null', jsonb_build_array(null)), ('motivo largo', jsonb_build_array(pg_temp.eq('AB', 1, jsonb_build_object('initial_reason', repeat('a', 201))))),
  ('demasiados', (select jsonb_agg(pg_temp.eq('EQUIPO ' || i, 1)) from generate_series(1, 501) i))) x(n, v);
select is(pg_temp.falla($$ select pg_temp.guarda(5, null) $$), 'invalid_input/items', 'items null');
select is(pg_temp.falla(format($$ select pg_temp.guarda(5, %L::jsonb) $$, jsonb_build_array(pg_temp.eq('AB', 1, v)))), 'invalid_input/branch', 'sucursal ' || v::text) from unnest(array[
  '{"from_branch":999}', '{"to_branch":5}', '{"from_branch":"7"}']::jsonb[]) v;
select is(pg_temp.falla(format($$ select pg_temp.guarda(5, %L::jsonb) $$, jsonb_build_array(pg_temp.eq('AB', 1, v)))), 'invalid_input/income', 'D10 ' || v::text) from unnest(array[
  '{"collections":1}', '{"class":"phone_used","supplier":1}', '{"class":"minor","collections":1}', '{"class":"appliance_used","supplier":1}']::jsonb[]) v;
select is(pg_temp.falla(format($$ select pg_temp.guarda(5, '[]', 0, %L) $$, repeat('a', 501))), 'invalid_input/note', 'observación larga');
select is(pg_temp.rev(5), 2, 'nada de eso cambió el guardado');
select lives_ok($$ select pg_temp.guarda(5, jsonb_build_array(pg_temp.eq('TECNO SPARK 3 4-128', 4, '{"precio":100}'))) $$, 'una clave de más no molesta');
select ok(not (pg_temp.get(5) #> '{items,0}') ? 'precio', 'D13: y no se guarda');

-- Cerrar (H2).
select is(pg_temp.falla(format($$ select pg_temp.cierra(5, %L::jsonb) $$, v)), 'invalid_input/' || e, 'no cierra: ' || e) from (values
  ('missing_item/TECNO SPARK 3 4-128', '[]'::jsonb),
  ('missing_item/TECNO SPARK 3 4-128', jsonb_build_array(pg_temp.eq('OTRO', 1, '{"initial_reason":"Apareció uno"}'))),
  ('duplicate/Tecno Spark-3 4GB/128GB', jsonb_build_array(pg_temp.eq('TECNO SPARK 3 4-128', 4), pg_temp.eq('Tecno Spark-3 4GB/128GB', 0))),
  ('negative/TECNO SPARK 3 4-128', jsonb_build_array(pg_temp.eq('TECNO SPARK 3 4-128', 4, '{"sold":3,"warranty":1,"loaned":1}'))),
  ('from_branch/TECNO SPARK 3 4-128', jsonb_build_array(pg_temp.eq('TECNO SPARK 3 4-128', 4, '{"other_branch":1}'))),
  ('to_branch/TECNO SPARK 3 4-128', jsonb_build_array(pg_temp.eq('TECNO SPARK 3 4-128', 4, '{"sent":1}'))),
  ('reason/TECNO SPARK 3 4-128', jsonb_build_array(pg_temp.eq('TECNO SPARK 3 4-128', 5, '{"initial_reason":" abc  "}'))),
  ('reason/TECNO SPARK 3 4-128', jsonb_build_array(pg_temp.eq('TECNO SPARK 3 4-128', 3))),
  ('reason/OTRO', jsonb_build_array(pg_temp.eq('TECNO SPARK 3 4-128', 4), pg_temp.eq('OTRO', 1))),
  ('adjusted_reason/TECNO SPARK 3 4-128', jsonb_build_array(pg_temp.eq('TECNO SPARK 3 4-128', 4, '{"adjusted":1,"adjusted_reason":"no"}')))) x(e, v);
select is(pg_temp.get(5) ->> 'status', 'draft', 'sigue en borrador');
select lives_ok($$ select pg_temp.cierra(5, jsonb_build_array(
  pg_temp.eq('tecno spark 3 4/128', 4, '{"sold":1,"sent":1,"to_branch":7,"warranty":1}'), pg_temp.eq('NUEVO UNO', 0, '{"supplier":3}'))) $$, 'cierra con el saldo escrito de otra forma');
select is(pg_temp.get(5) ->> 'status', 'closed', 'cerrado');
select ok(pg_temp.get(5) ->> 'closed_at' is not null and pg_temp.get(5) ->> 'closed_by_name' is not null, 'quién y cuándo');
select is(pg_temp.get(5) #> '{can_edit}', 'false'::jsonb, 'cerrado es solo lectura');
select is(pg_temp.falla($$ select pg_temp.guarda(5, '[]') $$), 'already_closed', 'no se guarda sobre lo cerrado');
select is(pg_temp.falla($$ select pg_temp.cierra(5, '[]') $$), 'already_closed', 'ni se cierra dos veces');

-- Lo que envió Verdolago lo ve Trinidad (H1.6). Trinidad no tiene saldo: el primero es libre (D8).
select tests.login_as('00000000-0000-4000-8000-000000000007');
select is(pg_temp.get(7) #> '{incoming}', jsonb_build_array(jsonb_build_object('branch', (select name from public.branches where id = 5), 'class', 'phone', 'name', 'tecno spark 3 4/128', 'units', 1)), 'aviso de envío');
select is(jsonb_typeof(pg_temp.get(7) -> 'previous'), 'null', 'sin saldo anterior');
select is(pg_temp.falla($$ select pg_temp.cierra(7, '[]') $$), 'invalid_input/empty', 'no cierra vacío');
select lives_ok($$ select pg_temp.cierra(7, jsonb_build_array(pg_temp.eq('PRIMERO', 3))) $$, 'primer conteo sin motivo');
select is(pg_temp.falla($$ select pg_temp.get(5) $$), 'forbidden', 'no ve otra sucursal');
select is(pg_temp.falla($$ select pg_temp.guarda(5, '[]') $$), 'forbidden', 'ni la llena');
select is(pg_temp.falla($$ select public.kardex_catalog(5::smallint) $$), 'forbidden', 'ni pide su lista');
select is(pg_temp.falla($$ select public.night_kardex((select d from k)) $$), 'forbidden', 'ni ve el Reporte de la noche');

-- Reabrir (H3, D4).
select is(pg_temp.falla($$ select public.kardex_reopen(7::smallint, (select d from k), pg_temp.rev(7), 'Me equivoqué') $$), 'forbidden', 'la encargada no reabre');
select tests.login_as('00000000-0000-4000-8000-000000000009');
select is(pg_temp.get(5) #> '{can_reopen}', 'true'::jsonb, 'la jefa puede');
select is(pg_temp.falla($$ select public.kardex_reopen(5::smallint, (select d from k), pg_temp.rev(5), ' no ') $$), 'invalid_input/reason', 'pide motivo');
select is(pg_temp.falla($$ select public.kardex_reopen(5::smallint, (select d from k), 0, 'Faltó una venta') $$), 'stale_revision', 'con la revisión vigente');
select lives_ok($$ select public.kardex_reopen(5::smallint, (select d from k), pg_temp.rev(5), 'Faltó una venta') $$, 'reabre');
select is(pg_temp.falla($$ select public.kardex_reopen(5::smallint, (select d from k), pg_temp.rev(5), 'Faltó una venta') $$), 'not_closed', 'solo lo cerrado');
select is(pg_temp.get(5) -> 'reopens', '1'::jsonb, 'cuenta reaperturas');
select is(pg_temp.falla($$ select pg_temp.get(2) $$), 'forbidden', 'la jefa, solo sus sucursales');
reset role;
select is((select array_agg(action order by id) from public.kardex_entry_events where branch_id = 5), array['close', 'reopen'], 'historial');
select ok((select jsonb_array_length(items) = 2 and reason = 'Faltó una venta' from public.kardex_entry_events where branch_id = 5 and action = 'reopen'), 'con motivo y copia');

-- Plazo (D5).
select tests.login_as('00000000-0000-4000-8000-000000000003');
select lives_ok($$ select pg_temp.guarda(5, jsonb_build_array(pg_temp.eq('TECNO SPARK 3 4-128', 4)), 1) $$, 'ayer sí');
select is(pg_temp.falla($$ select pg_temp.guarda(5, '[]', 2) $$), 'day_closed', 'anteayer no');
select is(pg_temp.get(5, 2) #> '{can_edit}', 'false'::jsonb, 'y la pantalla lo sabe');
select is(pg_temp.falla($$ select pg_temp.get(5, -1) $$), 'invalid_input/day', 'mañana no');
select is(pg_temp.falla($$ select public.kardex_get(5::smallint, null) $$), 'invalid_input/day', 'sin día');
select tests.login_as('00000000-0000-4000-8000-000000000009');
select lives_ok($$ select pg_temp.cierra(5, jsonb_build_array(pg_temp.eq('TECNO SPARK 3 4-128', 4, '{"initial_reason":"Conteo a mano"}')), 6) $$, 'la jefa llena un día pasado');
select lives_ok($$ select public.kardex_reopen(5::smallint, (select d - 6 from k), pg_temp.rev(5, 6), 'Corregir conteo') $$, 'lo reabre');
select tests.login_as('00000000-0000-4000-8000-000000000003');
select lives_ok($$ select pg_temp.guarda(5, jsonb_build_array(pg_temp.eq('TECNO SPARK 3 4-128', 3)), 6) $$, 'la encargada corrige lo que le reabrieron');

-- El saldo anterior cambió después de cerrar (jefa llena y corrige días viejos de Trinidad).
select tests.login_as('00000000-0000-4000-8000-000000000009');
select lives_ok($$ select pg_temp.cierra(7, jsonb_build_array(pg_temp.eq('CADENA', 5)), 20) $$, 'día 20');
select lives_ok($$ select pg_temp.cierra(7, jsonb_build_array(pg_temp.eq('CADENA', 5, '{"sold":1}')), 18) $$, 'día 18, con el 19 sin llenar');
select is(pg_temp.get(7, 18) -> 'balance_changed', 'false'::jsonb, 'cuadra con el anterior');
select is(pg_temp.get(7, 20) -> 'balance_changed', 'false'::jsonb, 'sin anterior no hay nada que comparar');
select lives_ok($$ select pg_temp.cierra(7, jsonb_build_array(pg_temp.eq('CADENA', 5, '{"sold":4}')), 19) $$, 'después se llena el 19');
select is(pg_temp.get(7, 18) -> 'balance_changed', 'true'::jsonb, 'el 18 quedó con un inicial viejo');
select is(pg_temp.noche(7, 18) -> 'balance_changed', 'true'::jsonb, 'y el reporte lo dice');
select is(pg_temp.noche(7, 19) -> 'balance_changed', 'false'::jsonb, 'solo en el que corresponde');
select lives_ok($$ select public.kardex_reopen(7::smallint, (select d - 18 from k), pg_temp.rev(7, 18), 'Cambió el saldo') $$, 'se reabre');
select lives_ok($$ select pg_temp.cierra(7, jsonb_build_array(pg_temp.eq('CADENA', 3, '{"initial_reason":"Conteo a mano"}')), 18) $$, 'y se cierra con motivo');
select is(pg_temp.get(7, 18) -> 'balance_changed', 'false'::jsonb, 'con motivo ya no se avisa');

-- Otros roles y sucursales.
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(pg_temp.falla($$ select pg_temp.get(5) $$), 'forbidden', 'auxiliar no');
select tests.login_as('00000000-0000-4000-8000-000000000002');
select is(pg_temp.get(11) #> '{in_report}', 'false'::jsonb, 'sucursal fuera del reporte');
select is(pg_temp.falla($$ select pg_temp.guarda(11, '[]') $$), 'invalid_input/branch', 'y no se llena');
select is(pg_temp.falla($$ select pg_temp.get(999) $$), 'invalid_input/branch', 'sucursal que no existe');

-- Reporte de la noche (H4, D2).
select is(pg_temp.noche(7) ->> 'source', 'captacion', 'lo llenado en Captación');
select is(pg_temp.noche(7) ->> 'status', 'closed', 'cerrado');
select is(pg_temp.noche(7) #>> '{classes,phone,final}', '3', 'totales por clase');
select is(pg_temp.noche(7) #>> '{classes,major,final}', '0', 'las cinco clases');
select is(pg_temp.noche(7) #> '{items,0}', '{"class":"phone","name":"PRIMERO","balanced":true,"initial":3,"supplier":0,"collections":0,"other_branch":0,"sold":0,"sent":0,"adjusted":0,"warranty":0,"loaned":0,"final":3}'::jsonb, 'misma forma que Riber Bulma');
select ok(pg_temp.noche(7) ->> 'closed_by' is not null and pg_temp.noche(7) ->> 'read_at' is not null, 'quién y hora');
select is(jsonb_typeof(pg_temp.noche(7) -> 'differs'), 'null', 'uno solo: nada que comparar');
select is(pg_temp.noche(5, 3) ->> 'source', 'riber', 'lo de Riber Bulma sigue igual');
select is(pg_temp.noche(2) ->> 'status', 'not_read', 'sin ninguno');
select is(jsonb_typeof(pg_temp.noche(2) -> 'source'), 'null', 'sin ninguno, sin origen');
select is(jsonb_array_length(public.night_kardex((select d from k)) -> 'rows'), 11, 'una fila por sucursal');
reset role; set local role service_role;
select pg_temp.riber('riberalta', 0, 'closed', '[{"class":"phone","name":"TECNO SPARK 3 4-128","sold":1,"final":3,"warranty":0,"loaned":0}]');
select pg_temp.riber('trinidad', 0, 'closed', '[{"class":"phone","name":"primero","sold":0,"final":3,"warranty":0,"loaned":0}]');
select pg_temp.riber('riberalta', 1, 'draft', '[]');
reset role;
select tests.login_as('00000000-0000-4000-8000-000000000002');
select is(pg_temp.noche(5) ->> 'source', 'riber', 'D2: cerrado gana a borrador');
select is(pg_temp.noche(5, 1) ->> 'source', 'captacion', 'D2: empate, gana Captación');
select is(pg_temp.noche(7) ->> 'source', 'captacion', 'D2: los dos cerrados, gana Captación');
select is(pg_temp.noche(7) -> 'differs', 'false'::jsonb, 'coinciden');
reset role; set local role service_role;
select pg_temp.riber('trinidad', 0, 'closed', '[{"class":"phone","name":"primero","sold":1,"final":2,"warranty":0,"loaned":0}]');
reset role;
select tests.login_as('00000000-0000-4000-8000-000000000002');
select is(pg_temp.noche(7) -> 'differs', 'true'::jsonb, 'no coinciden');
reset role; set local role service_role;
select pg_temp.riber('trinidad', 0, 'closed', '[{"class":"phone","name":"primero","sold":0,"final":3,"warranty":0,"loaned":0},{"class":"minor","name":"AGOTADO","sold":0,"final":0,"warranty":0,"loaned":0}]');
reset role;
select tests.login_as('00000000-0000-4000-8000-000000000002');
select is(pg_temp.noche(7) -> 'differs', 'false'::jsonb, 'un equipo en cero que solo está en uno no es diferencia');
select is(pg_temp.get(7) #>> '{riber,status}', 'closed', 'H1.6: la pantalla sabe que hay otro');
select is(pg_temp.get(7) #>> '{riber,closed_by}', 'Ana Riber', 'y de quién');

-- Ventas del sistema y mercadería llegada.
reset role;
insert into public.riber_reads (day, branch_id, read_at) select d, 7, now() from k;
insert into public.riber_sales_daily (branch_id, day, class, payment, units) select 7, d, 'phone', p, 2 from k, unnest(array['credit', 'cash']) p;
insert into public.shipments (id, branch_id, line, units, loaded_on, arrived_on, updated_by) select gen_random_uuid(), 7, 'phones', 6, d, d, '00000000-0000-4000-8000-000000000002' from k;
select tests.login_as('00000000-0000-4000-8000-000000000007');
select is(pg_temp.get(7) -> 'sales', '{"phone":4,"phone_used":0,"major":0,"minor":0,"appliance_used":0}'::jsonb, 'con lectura, las cinco clases');
select ok(pg_temp.get(7) ->> 'sales_read_at' is not null, 'y su hora');
select is(pg_temp.get(7) -> 'arrived', '{"phones":6,"appliances":0}'::jsonb, 'llegó hoy');
select ok(public.kardex_catalog(7::smallint) @> '[{"class":"phone","name":"NUEVO UNO"}]', 'el catálogo suma lo de otras sucursales');
select is((select count(*) from jsonb_array_elements(public.kardex_catalog(7::smallint)) x where x ->> 'name' ilike '%spark%'), 1::bigint, 'sin repetidos');
select * from finish();
rollback;
