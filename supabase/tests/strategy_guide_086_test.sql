begin;
select no_plan();

-- Spec 086 · Guía por subcanal, historial, guardado, autollenado y copia. Catálogo propio: no depende del local.
-- Usuarios del seed: 1 admin, 2 gerente, 3 encargada (suc. 5), 4 auxiliar (5), 5 supervisor (5), 9 jefe de ventas (5 y 7), 10 Cobros.
delete from public.org_assignments where branch_id = 5;

create function pg_temp.try(q text) returns text language plpgsql as $$
declare v_detail text;
begin
  execute q; return 'ok';
exception when others then
  get stacked diagnostics v_detail = pg_exception_detail;
  return sqlerrm || ':' || coalesce(v_detail, '');
end $$;
create function pg_temp.u(n int) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;

insert into public.org_strategies (name, sort, uses_place) values ('Calle 086', 90, true), ('Tienda 086', 91, false);
insert into public.org_channels (strategy_id, name, sort, uses_goal)
select id, 'Canal A 086', 1, true from public.org_strategies where name = 'Tienda 086'
union all select id, 'Canal B 086', 2, true from public.org_strategies where name = 'Tienda 086'
union all select id, 'Canal C 086', 1, true from public.org_strategies where name = 'Calle 086';
create temp table ch as select c.id, c.strategy_id, substr(c.name, 7, 1) k from public.org_channels c where c.name like 'Canal _ 086';
create temp table k as select (now() at time zone 'America/La_Paz')::date + 40 d1, (now() at time zone 'America/La_Paz')::date + 41 d2;
create temp table s (name text primary key, id smallint);
create temp table t (name text, id uuid);
create temp table res (name text, r jsonb);
grant all on ch, k, s, t, res to authenticated;
create function pg_temp.s(n text) returns smallint language sql stable as $$ select id from s where name = n $$;
create function pg_temp.ch(n text) returns smallint language sql stable as $$ select id from ch where k = n $$;

-- RF-8613 · Cálculo. Estos casos los lee también tests/unit/strategyGuide086.test.ts: son la única fuente.
create temp table cases as select * from jsonb_array_elements($cases$[
  {"name":"lista por hora, 2 h","flags":"calls","list":15,"goal":6,"min":120,"text":"Llamar a los [lista] clientes.","want":{"call_list":30,"goal":12,"share_goal":null,"notes":"Llamar a los 30 clientes."}},
  {"name":"lista por hora, 40 min","flags":"calls","list":15,"goal":6,"min":40,"text":"Llamar a [lista].","want":{"call_list":10,"goal":4,"share_goal":null,"notes":"Llamar a 10."}},
  {"name":"la lista redondea hacia arriba","flags":"calls","list":15,"goal":6,"min":30,"text":null,"want":{"call_list":8,"goal":3,"share_goal":null,"notes":null}},
  {"name":"la meta redondea al más cercano, .5 sube","flags":"goal","goal":5,"min":30,"text":"X","want":{"call_list":null,"goal":3,"share_goal":null,"notes":"X"}},
  {"name":"nunca menos de 1","flags":"goal","goal":2.5,"min":5,"text":"X","want":{"call_list":null,"goal":1,"share_goal":null,"notes":"X"}},
  {"name":"efectivas no superan la lista","flags":"calls","list":2,"goal":9,"min":60,"text":null,"want":{"call_list":2,"goal":2,"share_goal":null,"notes":null}},
  {"name":"decimales","flags":"goal","goal":3.4,"min":90,"text":"X","want":{"call_list":null,"goal":5,"share_goal":null,"notes":"X"}},
  {"name":"tiempo que no divide exacto","flags":"calls","list":15,"goal":6,"min":17.142857142857142,"text":null,"want":{"call_list":5,"goal":2,"share_goal":null,"notes":null}},
  {"name":"meta fija","flags":"goal","fixed":10,"min":15,"text":"X","want":{"call_list":null,"goal":10,"share_goal":null,"notes":"X"}},
  {"name":"meta fija sin horario","flags":"goal","fixed":10,"min":null,"text":"X","want":{"call_list":null,"goal":10,"share_goal":null,"notes":"X"}},
  {"name":"por hora sin horario","flags":"calls","list":15,"goal":6,"min":null,"text":"Llamar a los [lista] clientes.","want":{"call_list":null,"goal":null,"share_goal":null,"notes":"Llamar a los clientes."}},
  {"name":"compartidas fija","flags":"share","sfixed":6,"min":60,"text":"X","want":{"call_list":null,"goal":null,"share_goal":6,"notes":"X"}},
  {"name":"compartidas por hora","flags":"share","share":4,"min":90,"text":"X","want":{"call_list":null,"goal":null,"share_goal":6,"notes":"X"}},
  {"name":"lista y compartidas a la vez","flags":"calls share","list":20,"goal":10,"sfixed":5,"min":60,"text":"X","want":{"call_list":20,"goal":10,"share_goal":5,"notes":"X"}},
  {"name":"[lista] donde no hay lista","flags":"goal","goal":10,"min":60,"text":"Contactar a [lista] clientes de tu lista.","want":{"call_list":null,"goal":10,"share_goal":null,"notes":"Contactar a clientes de tu lista."}},
  {"name":"sin medida ignora las metas cargadas","flags":"","goal":5,"list":5,"min":60,"text":"X","want":{"call_list":null,"goal":null,"share_goal":null,"notes":"X"}},
  {"name":"sin guía","flags":"goal","min":60,"text":null,"want":{"call_list":null,"goal":null,"share_goal":null,"notes":null}}
]$cases$::jsonb) with ordinality c(c, n);
insert into public.org_subchannels (channel_id, name, uses_goal, uses_share_goal, uses_call_list, list_per_hour, goal_per_hour,
  goal_fixed, share_per_hour, share_fixed, instructions)
select pg_temp.ch('B'), 'Caso ' || n, c ->> 'flags' ~ 'goal|calls', c ->> 'flags' ~ 'share', c ->> 'flags' ~ 'calls',
  (c ->> 'list')::numeric, (c ->> 'goal')::numeric, (c ->> 'fixed')::smallint, (c ->> 'share')::numeric, (c ->> 'sfixed')::smallint, c ->> 'text'
from cases;
select is(public.org_guide_values(sc.id, (c ->> 'min')::numeric), c -> 'want', 'RF-8613: ' || (c ->> 'name'))
from cases join public.org_subchannels sc on sc.channel_id = pg_temp.ch('B') and sc.name = 'Caso ' || n order by n;
select ok(not has_function_privilege('authenticated', 'public.org_guide_values(smallint, numeric)', 'execute'), 'RF-8613: es interna');

-- RF-8601 · Límites en la tabla
select matches(pg_temp.try(format('update public.org_subchannels set goal_fixed = 5, goal_per_hour = 5 where id = %s',
  (select id from public.org_subchannels where channel_id = pg_temp.ch('B') limit 1))), 'check constraint', 'RF-8601: por hora y fija no conviven');
select matches(pg_temp.try(format('update public.org_subchannels set instructions = repeat(''a'', 301) where id = %s',
  (select id from public.org_subchannels where channel_id = pg_temp.ch('B') limit 1))), 'check constraint', 'RF-8601: indicaciones hasta 300');

-- H1 · Permisos ------------------------------------------------------------------------------------------------------
create function pg_temp.save(p jsonb) returns text language sql as $$
  select pg_temp.try(format('select public.org_strategy_save(%L::jsonb)', p)) $$;
create function pg_temp.new(p_name text, p_ch text default 'A') returns jsonb language sql stable as $$
  select jsonb_build_object('channel_id', pg_temp.ch(p_ch), 'name', p_name, 'instructions', 'Llamar a los [lista] clientes.',
    'uses_call_list', true, 'uses_goal', true, 'uses_share_goal', false, 'list_per_hour', 15, 'goal_per_hour', 6, 'active', true) $$;
insert into public.profile_permissions (profile_id, permission) values (pg_temp.u(3), 'plan'), (pg_temp.u(5), 'plan') on conflict do nothing;

select tests.login_as(pg_temp.u(3)); select is(pg_temp.save(pg_temp.new('No 3')), 'forbidden:', 'H1.6: encargada con «Planificar» no guarda');
select tests.login_as(pg_temp.u(4)); select is(pg_temp.save(pg_temp.new('No 4')), 'forbidden:', 'H1.6: auxiliar no guarda');
select tests.login_as(pg_temp.u(5)); select is(pg_temp.save(pg_temp.new('No 5')), 'forbidden:', 'H1.6: supervisor no guarda');
select tests.login_as(pg_temp.u(6)); select is(pg_temp.save(pg_temp.new('No 6')), 'forbidden:', 'H1.6: volantera no guarda');
select tests.login_as(pg_temp.u(10)); select is(pg_temp.save(pg_temp.new('No 10')), 'forbidden:', 'H1.6: Cobros no guarda');
select is(public.org_strategy_can(), false, 'RF-8603: Cobros no puede');
select tests.login_as(pg_temp.u(1)); select is(public.org_strategy_can(), true, 'RF-8603: Sistemas puede');
select tests.login_as(pg_temp.u(2)); select is(public.org_strategy_can(), true, 'RF-8603: gerente puede');
select tests.login_as(pg_temp.u(9)); select is(public.org_strategy_can(), true, 'RF-8603: jefe de ventas puede');

-- H1 · Crear y cambiar -----------------------------------------------------------------------------------------------
insert into res select 'alta', public.org_strategy_save(pg_temp.new('Recompra 086'));
insert into s select 'rec', (r ->> 'id')::smallint from res where name = 'alta';
select is((select r ->> 'revision' from res where name = 'alta'), '1', 'H1.2: nace en revisión 1');
select is((select (name, list_per_hour, goal_per_hour, uses_call_list, active, updated_by)::text from public.org_subchannels where id = pg_temp.s('rec')),
  ('Recompra 086', 15.00, 6.00, true, true, pg_temp.u(9))::text, 'H1.2: guarda la guía y quién la creó');

create function pg_temp.edit(p jsonb) returns jsonb language sql stable as $$
  select pg_temp.new('Recompra 086') || jsonb_build_object('id', pg_temp.s('rec'),
    'revision', (select revision from public.org_subchannels where id = pg_temp.s('rec'))) || p $$;
select is(pg_temp.save(pg_temp.new('  RECOMPRA   086 ')), 'invalid_input:name_taken', 'H1.7: nombre repetido sin distinguir mayúsculas ni espacios');
select is(pg_temp.save(pg_temp.new('Recompra 086', 'B')), 'ok', 'H1.7: el mismo nombre en otro canal sí vale');
select is(pg_temp.save(pg_temp.new('X')), 'invalid_input:name', 'H1.7: nombre muy corto');
select is(pg_temp.save(pg_temp.new('Sin texto') || '{"instructions":"  "}'), 'invalid_input:instructions', 'H1.7: exige cómo se realiza');
select is(pg_temp.save(pg_temp.new('Largo') || jsonb_build_object('instructions', repeat('a', 301))), 'invalid_input:instructions', 'H1.7: tope de 300');
select is(pg_temp.save(pg_temp.new('Largo') || jsonb_build_object('result_example', repeat('a', 161))), 'invalid_input:result_example', 'RF-8604: tope del ejemplo');
select is(pg_temp.save(pg_temp.new('Largo') || jsonb_build_object('when_due', repeat('a', 81))), 'invalid_input:when_due', 'RF-8604: tope de cuándo toca');
select is(pg_temp.save(pg_temp.new('Sin meta') || '{"goal_per_hour":null}'), 'invalid_input:goal', 'H1.7: exige la meta');
select is(pg_temp.save(pg_temp.new('Dos metas') || '{"goal_fixed":5}'), 'invalid_input:goal', 'RF-8604: por hora o fija, no ambas');
select is(pg_temp.save(pg_temp.new('Sin lista') || '{"list_per_hour":null}'), 'invalid_input:list', 'H1.7: exige clientes por hora');
select is(pg_temp.save(pg_temp.new('Sin comp') || '{"uses_share_goal":true}'), 'invalid_input:share_goal', 'RF-8604: exige compartidas si se miden');
select is(pg_temp.save(pg_temp.new('Canal') || '{"channel_id":32000}'), 'invalid_input:channel', 'RF-8604: el canal existe');
select is(pg_temp.save(pg_temp.edit(jsonb_build_object('channel_id', pg_temp.ch('B')))), 'invalid_input:channel_locked', 'D8: no cambia de canal');
select is(pg_temp.save(pg_temp.edit('{"id":32000}')), 'not_found:', 'RF-8604: no existe');
select is(pg_temp.save(pg_temp.edit('{"revision":99}')), 'stale_revision:', 'H1.8: no pisa el cambio de otra persona');

select tests.login_as(pg_temp.u(2));
select is(pg_temp.save(pg_temp.edit('{"goal_per_hour":8,"result_example":"Citas: 3"}')), 'ok', 'H1.3: gerencia cambia la meta');
select is((select revision from public.org_subchannels where id = pg_temp.s('rec')), 2, 'RF-8602: sube la revisión');
select is(pg_temp.save(pg_temp.edit('{"uses_call_list":false,"uses_goal":false}')), 'ok', 'RF-8604: pasa a sin número');
select is((select (list_per_hour, goal_per_hour)::text from public.org_subchannels where id = pg_temp.s('rec')), '(,)', 'RF-8604: limpia las metas que no se miden');
select is(pg_temp.save(pg_temp.edit('{}')), 'ok', 'Vuelve a lista 15 y meta 6');

-- H2 · Historial -----------------------------------------------------------------------------------------------------
insert into res select 'hist', public.org_strategy_history(pg_temp.s('rec'));
select is((select jsonb_array_length(r) from res where name = 'hist'), 4, 'H2.1: alta y tres cambios');
select is((select r -> 0 ->> 'revision' from res where name = 'hist'), '4', 'H2.1: del más nuevo al más viejo');
select is((select r -> 2 ->> 'actor' from res where name = 'hist'), (select full_name from public.profiles where id = pg_temp.u(2)), 'H2.1: dice quién');
select is((select (r -> 2 -> 'old' ->> 'goal_per_hour')::numeric || '>' || (r -> 2 -> 'new' ->> 'goal_per_hour')::numeric from res where name = 'hist'), '6.00>8.00', 'H2.1: antes y después');
select tests.login_as(pg_temp.u(3));
select is(pg_temp.try(format('select public.org_strategy_history(%s::smallint)', pg_temp.s('rec'))), 'forbidden:', 'RF-8605: la encargada no ve el historial');
select matches(pg_temp.try('select 1 from public.org_subchannel_history'), 'permission denied', 'RF-8602: sin acceso directo');
select tests.logout();
update public.org_subchannels set name = name where id = pg_temp.s('rec');
select is((select revision from public.org_subchannels where id = pg_temp.s('rec')), 4, 'RF-8602: guardar sin cambios no crea versión');
select tests.login_as(pg_temp.u(1));
update public.org_subchannels set sort = 7 where id = pg_temp.s('rec');
select tests.logout();
select is((select count(*)::int from public.org_subchannel_history where subchannel_id = pg_temp.s('rec')), 5, 'H2.3: Catálogo también deja historial');

-- H3 / RF-8606 · Guardar tareas --------------------------------------------------------------------------------------
insert into public.org_subchannels (channel_id, name, uses_goal, uses_call_list, list_per_hour, goal_per_hour, instructions)
values (pg_temp.ch('A'), 'Lista 2', true, true, 15, 6, 'Dos: [lista].'), (pg_temp.ch('A'), 'Lista 3', true, true, 15, 6, 'Tres: [lista].');
insert into public.org_subchannels (channel_id, name, uses_goal, instructions) values (pg_temp.ch('A'), 'Texto 1', false, 'Ordenar.');
insert into s select case name when 'Lista 2' then 'l2' when 'Lista 3' then 'l3' else 'tx' end, id from public.org_subchannels
  where channel_id = pg_temp.ch('A') and name in ('Lista 2', 'Lista 3', 'Texto 1');
create function pg_temp.many(p_from time, p_to time, p_items jsonb, p_extra jsonb default '{}') returns uuid[] language sql as $$
  select public.org_save_many(jsonb_build_object('branch_id', 5, 'work_date', (select d1 from k), 'shift', 'morning', 'start_time', p_from,
    'end_time', p_to, 'profile_id', pg_temp.u(4), 'strategy_id', (select strategy_id from ch where k = 'A'), 'channel_id', pg_temp.ch('A'),
    'place', '', 'notes', 'Del lote', 'flyer_ids', '[]'::jsonb, 'items', p_items) || p_extra) $$;
create function pg_temp.it(p_s text, p jsonb) returns jsonb language sql stable as $$
  select jsonb_build_object('subchannel_id', pg_temp.s(p_s), 'goal', null, 'call_list', null, 'share_goal', null) || p $$;
create function pg_temp.at(p_day date, p_start time, p_s text) returns public.org_assignments language sql stable security definer as $$
  select a from public.org_assignments a where a.branch_id = 5 and a.work_date = p_day and a.start_time = p_start and a.subchannel_id = pg_temp.s(p_s) $$;
create function pg_temp.v(a public.org_assignments) returns text language sql immutable as $$
  select concat_ws('|', a.call_list, a.goal, a.notes, array_to_string(a.auto_fields, ',')) $$;

select tests.login_as(pg_temp.u(2));
select pg_temp.many('06:00', '08:00', jsonb_build_array(
  pg_temp.it('rec', '{"call_list":10,"goal":4,"notes":"Llamar a los 10 clientes.","auto_fields":["call_list","goal","notes"]}'),
  pg_temp.it('l2', '{"call_list":10,"goal":9,"notes":"A mano","auto_fields":["call_list"]}'),
  pg_temp.it('l3', '{"call_list":10,"goal":4,"notes":"Tres: 10.","auto_fields":["call_list","goal","notes"]}')));
select pg_temp.many('08:00', '08:30', jsonb_build_array(pg_temp.it('tx', '{}')));
select pg_temp.many('08:30', '09:00', jsonb_build_array(pg_temp.it('tx', '{"notes":null}')));
select pg_temp.many('09:00', '10:00', jsonb_build_array(pg_temp.it('rec', '{"call_list":5,"goal":6,"notes":"Llamar a los 5 clientes.","auto_fields":["goal","notes"]}')));
select tests.logout();
select is(pg_temp.v(pg_temp.at((select d1 from k), '06:00', 'l2')), '10|9|A mano|call_list', 'RF-8606: indicaciones propias y campos automáticos por subcanal');
select is(pg_temp.v(pg_temp.at((select d1 from k), '06:00', 'rec')), '10|4|Llamar a los 10 clientes.|call_list,goal,notes', 'RF-8606: cada subcanal lleva lo suyo');
select is((pg_temp.at((select d1 from k), '08:00', 'tx')).notes, 'Del lote', 'RF-8606: sin notes en el ítem usa las del lote (app anterior)');
select is((pg_temp.at((select d1 from k), '08:00', 'tx')).auto_fields, '{}'::text[], 'RF-8611: app anterior = todo manual');
select is((pg_temp.at((select d1 from k), '08:30', 'tx')).notes, null, 'D3: la base no rechaza sin indicaciones');
select tests.login_as(pg_temp.u(2));
select is(pg_temp.try(format('select pg_temp.many(''10:00'',''10:30'',%L)', jsonb_build_array(pg_temp.it('tx', '{"auto_fields":["place"]}')))),
  'invalid_input:auto_fields', 'RF-8611: rechaza campos desconocidos');

-- RF-8611 · Editar sin auto_fields: el campo cambiado pasa a manual, el resto sigue automático.
select public.org_save((select jsonb_build_object('id', a.id, 'shift', a.shift, 'start_time', a.start_time, 'end_time', a.end_time, 'profile_id', a.profile_id,
  'strategy_id', a.strategy_id, 'channel_id', a.channel_id, 'subchannel_id', a.subchannel_id, 'call_list', a.call_list, 'goal', 3, 'notes', a.notes)
  from pg_temp.at((select d1 from k), '06:00', 'l3') a));
select tests.logout();
select is(pg_temp.v(pg_temp.at((select d1 from k), '06:00', 'l3')), '10|3|Tres: 10.|call_list,notes', 'RF-8611: editar la meta la vuelve manual');
select tests.login_as(pg_temp.u(2));
select is((select r -> 'auto_fields' from jsonb_array_elements(public.org_list((select d1 from k), (select d1 from k), array[5]::smallint[]) -> 'rows') r
  where (r ->> 'subchannel_id')::smallint = pg_temp.s('l2')), '["call_list"]'::jsonb, 'RF-8611: org_list lo devuelve');

-- H5 · Copiar --------------------------------------------------------------------------------------------------------
-- La guía de «rec» cambia (lista 30, meta 12 por hora) y «l2» se pausa.
select is(pg_temp.save(pg_temp.edit('{"list_per_hour":30,"goal_per_hour":12,"instructions":"Nuevo: [lista]."}')), 'ok', 'Cambia la guía');
select tests.logout();
select is(pg_temp.v(pg_temp.at((select d1 from k), '06:00', 'rec')), '10|4|Llamar a los 10 clientes.|call_list,goal,notes', 'D11: la tarea ya creada no cambia');
update public.org_subchannels set active = false where id = pg_temp.s('l2');
select tests.login_as(pg_temp.u(2));
insert into res select 'copia', public.org_copy_day_v2(5::smallint, (select d1 from k), (select d2 from k));
select tests.logout();
select is((select r from res where name = 'copia'), '{"copied":5,"skipped":0,"overlap":0,"notes_filled":0,"paused":1,"paused_names":["Lista 2"]}'::jsonb,
  'H5.6 / RF-8614: copia 5 y avisa la pausada');
select is((select count(*)::int from public.org_assignments where branch_id = 5 and work_date = (select d2 from k) and subchannel_id = pg_temp.s('l2')), 0, 'D14: la pausada no pasa');
-- 2 h entre las 2 de la carga que no están pausadas = 60 min cada una.
select is(pg_temp.v(pg_temp.at((select d2 from k), '06:00', 'rec')), '30|12|Nuevo: 30.|call_list,goal,notes', 'H5.3: lo automático toma la guía vigente');
select is(pg_temp.v(pg_temp.at((select d2 from k), '06:00', 'l3')), '15|3|Tres: 15.|call_list,notes', 'H5.4: la meta manual se conserva');
select is(pg_temp.v(pg_temp.at((select d2 from k), '09:00', 'rec')), '5|5|Nuevo: 5.|goal,notes', 'H5.3: con lista manual, el texto usa esa lista y la meta no la supera');
select is(pg_temp.v(pg_temp.at((select d2 from k), '08:00', 'tx')), 'Del lote|', 'H5.4: el texto manual se conserva');
select is(pg_temp.v(pg_temp.at((select d2 from k), '08:30', 'tx')), 'Ordenar.|notes', 'H5.5: completa las indicaciones vacías con la guía');
select is((pg_temp.at((select d1 from k), '08:30', 'tx')).notes, null, 'H5.3: el origen no cambia');
select tests.login_as(pg_temp.u(2));
select is(public.org_copy_day_v2(5::smallint, (select d1 from k), (select d2 from k)), '{"copied":0,"skipped":5,"overlap":0,"notes_filled":0,"paused":1,"paused_names":["Lista 2"]}'::jsonb,
  'RF-8614: repetir no duplica ni cuenta la pausada como «ya estaba»');

-- RF-8614 · Como antes: la copia suelta las metas que el catálogo ya no pide, sean manuales o automáticas.
select tests.logout();
update public.org_subchannels set uses_goal = false, uses_call_list = false where id in (pg_temp.s('rec'), pg_temp.s('l3'));
select tests.login_as(pg_temp.u(2));
select public.org_copy_day_v2(5::smallint, (select d1 from k), (select d2 + 1 from k));
select tests.logout();
select is(pg_temp.v(pg_temp.at((select d2 + 1 from k), '06:00', 'l3')), 'Tres: .|notes', 'RF-8614: suelta lista y meta manual que ya no se piden');
select is(pg_temp.v(pg_temp.at((select d2 + 1 from k), '06:00', 'rec')), 'Nuevo: .|notes', 'RF-8614: suelta lista y meta automáticas que ya no se piden');
select tests.login_as(pg_temp.u(2));

-- D17 · Tope con meta manual, y medidas que el catálogo pide después.
select tests.logout();
insert into public.org_subchannels (channel_id, name, uses_goal, uses_call_list, uses_share_goal, list_per_hour, goal_per_hour, share_fixed, instructions)
values (pg_temp.ch('A'), 'Tope', true, true, false, 15, 6, null, 'Tope: [lista].'), (pg_temp.ch('A'), 'Cambia', true, false, false, null, 10, null, 'Cambia: [lista].'),
  (pg_temp.ch('A'), 'Nc', false, false, true, null, null, 5, 'Nc.');
insert into s select lower(name), id from public.org_subchannels where channel_id = pg_temp.ch('A') and name in ('Tope', 'Cambia', 'Nc');
select tests.login_as(pg_temp.u(2));
select pg_temp.many('10:30', '12:30', jsonb_build_array(pg_temp.it('tope', '{"call_list":30,"goal":12,"notes":"Tope: 30.","auto_fields":["call_list","notes"]}')));
select pg_temp.many('12:30', '13:30', jsonb_build_array(pg_temp.it('cambia', '{"goal":10,"notes":"Cambia: .","auto_fields":["goal","notes"]}')));
select pg_temp.many('13:30', '14:00', jsonb_build_array(pg_temp.it('nc', '{"share_goal_na":true,"notes":"Nc.","auto_fields":["notes"]}')));
select tests.logout();
update public.org_subchannels set list_per_hour = 4, goal_per_hour = 2 where id = pg_temp.s('tope');
update public.org_subchannels set uses_call_list = true, uses_share_goal = true, list_per_hour = 15, goal_per_hour = 6, share_fixed = 5 where id = pg_temp.s('cambia');
select tests.login_as(pg_temp.u(2));
select public.org_copy_day_v2(5::smallint, (select d1 from k), (select d2 + 2 from k));
select tests.logout();
select is(pg_temp.v(pg_temp.at((select d2 + 2 from k), '10:30', 'tope')), '12|12|Tope: 12.|call_list,notes', 'D17: la lista automática sube hasta la meta manual');
select is((select (a.call_list, a.goal, a.share_goal, a.notes, (select array_agg(x order by x) from unnest(a.auto_fields) x))::text
  from pg_temp.at((select d2 + 2 from k), '12:30', 'cambia') a),
  (15, 6, 5, 'Cambia: 15.', array['call_list','goal','notes','share_goal'])::text, 'D17: completa lo que el catálogo ahora pide');
select is((select (a.share_goal, a.share_goal_na, a.auto_fields)::text from pg_temp.at((select d2 + 2 from k), '13:30', 'nc') a),
  (null::int, true, array['notes'])::text, 'D17: no toca «No corresponde»');
select tests.login_as(pg_temp.u(2));

-- H2.3 · «+ Agregar otro» sigue igual y deja historial.
insert into s select 'otro', (public.org_add_subchannel(5::smallint, pg_temp.ch('A'), 'Otro 086') ->> 'id')::smallint;
select tests.logout();
select is((select count(*)::int from public.org_subchannel_history where subchannel_id = pg_temp.s('otro')), 1, 'H2.3: «+ Agregar otro» deja historial');

select * from finish();
rollback;
