begin;
select plan(27);

-- Spec 071: estrategias para Administración (RF-7101, RF-7102, RF-7103).
-- Usuarios del seed: 2 gerente, 3 enc.verdolago (5), 4 aux (5), 5 sup (5), 6 vol (5), 9 jefe.ventas (5 y 7).
-- Sucursales: 1 RURRE, 5 VERDOLAGO, 7 TRINIDAD.
-- org_channels: Calle 3 Negociación, 2 Activación, 1 Volantes; Tienda 8 Freelancers, 7 RRSS-Mensajería, 4 Llamadas,
-- 11 Tareas administrativas, 14 Atención en tienda y venta, 15 Seguimiento de contactos de la app, 32 Kardex.
-- Medios: 1 Volanteo, 3 Negociación, 5 Facebook, 11 Convenio, 16 Freelance o personal, 26 Clientes del sistema, 28 Tienda.
create temp table k as
select (now() at time zone 'America/La_Paz')::date as today,
       (now() at time zone 'America/La_Paz')::date - 1 as yesterday,
       (now() at time zone 'America/La_Paz')::date - 30 as old_day;
grant select on k to authenticated;

-- Días limpios: las tareas se mueven al 2000 (hay prospectos que las referencian) y se borran las ventas.
update public.org_assignments set work_date = date '2000-01-01'
where work_date in ((select today from k), (select yesterday from k), (select old_day from k));
delete from public.daily_sales where day in ((select today from k), (select yesterday from k), (select old_day from k));

-- Tareas (persona: auxiliar 4).
insert into public.org_assignments (branch_id, work_date, shift, start_time, end_time, profile_id, strategy_id,
  channel_id, goal, goal_na, result, done)
select b, d, s::public.shift, st::time, et::time, '00000000-0000-4000-8000-000000000004', e, c, g, coalesce(na, false), r, dn
from (values
  (5, (select today from k), 'morning', null, null, 1, 3, 10, null::boolean, 6, null::boolean),   -- Negociación hecha con 6
  (5, (select today from k), 'afternoon', '15:00', '17:00', 1, 3, 10, null, null, null),         -- Negociación pendiente
  (5, (select today from k), 'morning', null, null, 2, 4, 5, null, 3, null),                      -- Llamadas (sin medio)
  (5, (select today from k), 'morning', null, null, 2, 32, null, null, null, true),               -- Kardex (apoyo, hecha)
  (5, (select today from k), 'afternoon', null, null, 2, 11, null, null, null, false),            -- Tareas administrativas pendiente
  (7, (select today from k), 'morning', null, null, 1, 1, 8, null, 4, null),                      -- Trinidad Volantes con 4
  (1, (select today from k), 'morning', null, null, 1, 2, 10, null, 9, null),                     -- Rurre Activación con 9
  (5, (select today from k), 'morning', null, null, 2, 15, null, true, 5, null),                  -- Seguimiento «No corresponde» con 5
  (5, (select yesterday from k), 'morning', null, null, 1, 3, 10, null, 2, null),                 -- ayer Negociación con 2
  (5, (select yesterday from k), 'afternoon', null, null, 1, 3, null, null, null, null)           -- ayer Negociación pendiente, sin meta
) v(b, d, s, st, et, e, c, g, na, r, dn);

-- Ventas de hoy: Verdolago mañana 7 (Negociación 2, Tienda 5) y tarde 3 (Tienda 3); Trinidad mañana 4
-- (Facebook 1, Convenio 1, 2 sin medio); Rurre mañana 6 (Clientes del sistema). Ayer: Verdolago mañana 2 (Negociación).
insert into public.daily_sales (branch_id, day, shift, line, payment, units, created_by, updated_by)
select b, d, s, l::public.product_line, p, u,
       '00000000-0000-4000-8000-000000000003'::uuid, '00000000-0000-4000-8000-000000000003'::uuid
from (values (5, (select today from k), 'morning', 'phones', 'credit', 7),
             (5, (select today from k), 'afternoon', 'appliances', 'cash', 3),
             (7, (select today from k), 'morning', 'phones', 'cash', 4),
             (1, (select today from k), 'morning', 'phones', 'credit', 6),
             (5, (select yesterday from k), 'morning', 'phones', 'cash', 2)) v(b, d, s, l, p, u);
insert into public.daily_sales_channels (branch_id, day, shift, line, payment, channel_id, units)
select b, d, s, l::public.product_line, p, c, u
from (values (5, (select today from k), 'morning', 'phones', 'credit', 3, 2),
             (5, (select today from k), 'morning', 'phones', 'credit', 28, 5),
             (5, (select today from k), 'afternoon', 'appliances', 'cash', 28, 3),
             (7, (select today from k), 'morning', 'phones', 'cash', 5, 1),
             (7, (select today from k), 'morning', 'phones', 'cash', 11, 1),
             (1, (select today from k), 'morning', 'phones', 'credit', 26, 6),
             (5, (select yesterday from k), 'morning', 'phones', 'cash', 3, 2)) v(b, d, s, l, p, c, u);

-- 501 tareas pendientes hace 30 días (tope de 500 filas).
insert into public.org_assignments (branch_id, work_date, shift, profile_id, strategy_id, channel_id, goal)
select 5, (select old_day from k), 'morning', '00000000-0000-4000-8000-000000000004', 1, 3, 1
from generate_series(1, 501);

create function pg_temp.sr(p_from date, p_to date, p_branch int) returns jsonb language plpgsql as $$
begin
  return public.strategy_report(p_from, p_to, p_branch::smallint);
end $$;
create function pg_temp.sp(p_from date, p_to date, p_branch int, p_channel int, p_shift text) returns jsonb
language plpgsql as $$
begin
  return public.strategy_pending_tasks(p_from, p_to, p_branch::smallint, p_channel::smallint, p_shift::public.shift);
end $$;
create function pg_temp.map_of(p_medio text) returns text language plpgsql security definer as $$
declare v text;
begin
  execute $q$ select s.name || ' › ' || oc.name from public.channels c
    left join public.org_channels oc on oc.id = c.org_channel_id
    left join public.org_strategies s on s.id = oc.strategy_id where c.name = $1 $q$ into v using p_medio;
  return v;
end $$;
-- Filas de un canal, sin la clave del canal (para comparar más corto).
create function pg_temp.rows_of(p jsonb, p_channel int) returns jsonb language sql as $$
  select coalesce(jsonb_agg(r - 'channel_id' order by ord), '[]'::jsonb)
  from jsonb_array_elements(p -> 'rows') with ordinality x(r, ord)
  where (r ->> 'channel_id')::int = p_channel
$$;
grant execute on function pg_temp.sr(date, date, int), pg_temp.sp(date, date, int, int, text),
  pg_temp.map_of(text), pg_temp.rows_of(jsonb, int) to authenticated;

-- RF-7101: D1.
select is(pg_temp.map_of('Clientes del sistema'), 'Tienda › Seguimiento de contactos de la app',
  'RF-7101: Clientes del sistema suma a Seguimiento de contactos de la app');

-- RF-7102: gerencia, hoy, todas las sucursales.
select tests.login_as('00000000-0000-4000-8000-000000000002');
select is(pg_temp.sr(null, null, null) ->> 'from', (select today::text from k), 'RF-7102: p_from nulo = hoy');
select is(pg_temp.sr(null, null, null), pg_temp.sr((select today from k), (select today from k), null),
  'RF-7102: p_to nulo = p_from');
select is(pg_temp.sr((select today from k), null, null) -> 'branches',
  '[{"id":1,"name":"RURRE"},{"id":7,"name":"TRINIDAD"},{"id":5,"name":"VERDOLAGO"}]'::jsonb,
  'RF-7102: sucursales con actividad, por nombre');
select is((select jsonb_agg(jsonb_build_object('id', s -> 'id', 'channels',
            (select jsonb_agg(c -> 'id') from jsonb_array_elements(s -> 'channels') c)))
           from jsonb_array_elements(pg_temp.sr((select today from k), null, null) -> 'strategies') s),
  '[{"id":1,"channels":[3,2,1]},{"id":2,"channels":[8,7,4,11,14,15,32]}]'::jsonb,
  'RF-7102: estrategias y canales en orden de catálogo (con filas o con medios)');
select is((select c -> 'media' from jsonb_array_elements(pg_temp.sr((select today from k), null, null) -> 'strategies') s,
           jsonb_array_elements(s -> 'channels') c where (c ->> 'id')::int = 15),
  '[{"id":26,"name":"Clientes del sistema"}]'::jsonb, 'RF-7102: medios del canal');
select is(pg_temp.rows_of(pg_temp.sr((select today from k), null, null), 3), $j$[
  {"branch_id":5,"shift":"morning","tasks":1,"done":1,"goal":10,"captures":6,"captures_on_goal":6,"sales":2},
  {"branch_id":5,"shift":"afternoon","tasks":1,"done":0,"goal":10,"captures":null,"captures_on_goal":0,"sales":0}]$j$::jsonb,
  'RF-7102: Negociación por turno, mañana antes que tarde');
select is(pg_temp.rows_of(pg_temp.sr((select today from k), null, null), 4), $j$[
  {"branch_id":5,"shift":"morning","tasks":1,"done":1,"goal":5,"captures":3,"captures_on_goal":3,"sales":null}]$j$::jsonb,
  'RF-7102: canal sin medio = ventas nulas');
select is(pg_temp.rows_of(pg_temp.sr((select today from k), null, null), 14), $j$[
  {"branch_id":5,"shift":"morning","tasks":0,"done":0,"goal":null,"captures":null,"captures_on_goal":null,"sales":5},
  {"branch_id":5,"shift":"afternoon","tasks":0,"done":0,"goal":null,"captures":null,"captures_on_goal":null,"sales":3}]$j$::jsonb,
  'RF-7102: ventas sin tareas, separadas por turno');
select is(pg_temp.rows_of(pg_temp.sr((select today from k), null, null), 15), $j$[
  {"branch_id":1,"shift":"morning","tasks":0,"done":0,"goal":null,"captures":null,"captures_on_goal":null,"sales":6},
  {"branch_id":5,"shift":"morning","tasks":1,"done":1,"goal":null,"captures":5,"captures_on_goal":null,"sales":0}]$j$::jsonb,
  'RF-7102: «No corresponde» no suma meta (D8) y Clientes del sistema suma ventas (D1)');
select is((select jsonb_agg(r -> 'channel_id' order by ord)
           from jsonb_array_elements(pg_temp.sr((select today from k), null, null) -> 'rows') with ordinality x(r, ord)),
  '[1,2,3,3,4,7,11,14,14,15,15,32]'::jsonb, 'RF-7102: filas por canal, sucursal y turno');
select is(pg_temp.sr((select today from k), null, null) -> 'unmapped',
  '[{"id":11,"name":"Convenio","branch_id":7,"shift":"morning","units":1}]'::jsonb,
  'RF-7102: medios sin estrategia por sucursal y turno');
select is(pg_temp.sr((select today from k), null, null) -> 'loads', $j$[
  {"branch_id":1,"shift":"morning","total":6,"with_channel":6,"loaded_days":1,"expected_days":1},
  {"branch_id":1,"shift":"afternoon","total":0,"with_channel":0,"loaded_days":0,"expected_days":1},
  {"branch_id":5,"shift":"morning","total":7,"with_channel":7,"loaded_days":1,"expected_days":1},
  {"branch_id":5,"shift":"afternoon","total":3,"with_channel":3,"loaded_days":1,"expected_days":1},
  {"branch_id":7,"shift":"morning","total":4,"with_channel":2,"loaded_days":1,"expected_days":1},
  {"branch_id":7,"shift":"afternoon","total":0,"with_channel":0,"loaded_days":0,"expected_days":1}]$j$::jsonb,
  'RF-7102: cargas por sucursal y turno (tarde sin cargar = 0 de 1)');

-- Rango de dos días.
select is(pg_temp.rows_of(pg_temp.sr((select yesterday from k), (select today from k), 5), 3), $j$[
  {"branch_id":5,"shift":"morning","tasks":2,"done":2,"goal":20,"captures":8,"captures_on_goal":8,"sales":4},
  {"branch_id":5,"shift":"afternoon","tasks":2,"done":0,"goal":10,"captures":null,"captures_on_goal":0,"sales":0}]$j$::jsonb,
  'RF-7102: rango suma los días');
select is((select jsonb_agg(l - 'branch_id' - 'total' - 'with_channel')
           from jsonb_array_elements(pg_temp.sr((select yesterday from k), (select today from k), 5) -> 'loads') l),
  '[{"shift":"morning","loaded_days":2,"expected_days":2},{"shift":"afternoon","loaded_days":1,"expected_days":2}]'::jsonb,
  'RF-7102: en el rango falta una carga de la tarde');

-- Validación de fechas.
select throws_ok($$ select pg_temp.sr(null, (select today + 1 from k), null) $$, 'P0001', 'invalid_input', 'RF-7102: día futuro');
select throws_ok($$ select pg_temp.sr((select today from k), (select yesterday from k), null) $$, 'P0001', 'invalid_input',
  'RF-7102: hasta antes de desde');
select throws_ok($$ select pg_temp.sr((select today - 400 from k), (select today from k), null) $$, 'P0001', 'invalid_input',
  'RF-7102: más de 366 días');

-- RF-7103: tareas no hechas.
select is((select jsonb_build_object('total', p -> 'total', 'rows',
            (select jsonb_agg(r - 'id') from jsonb_array_elements(p -> 'rows') r))
           from pg_temp.sp((select today from k), (select today from k), null, null, null) p), jsonb_build_object(
  'total', 2, 'rows', jsonb_build_array(
    jsonb_build_object('work_date', (select today from k), 'branch_id', 5, 'branch', 'VERDOLAGO', 'shift', 'afternoon',
      'start_time', '15:00', 'end_time', '17:00', 'person', 'Auxiliar Verdolago', 'strategy', 'Calle',
      'channel_id', 3, 'channel', 'Negociación', 'subchannel', null, 'goal', 10),
    jsonb_build_object('work_date', (select today from k), 'branch_id', 5, 'branch', 'VERDOLAGO', 'shift', 'afternoon',
      'start_time', null, 'end_time', null, 'person', 'Auxiliar Verdolago', 'strategy', 'Tienda',
      'channel_id', 11, 'channel', 'Tareas administrativas', 'subchannel', null, 'goal', null))),
  'RF-7103: tareas no hechas de hoy, horario nulo al final');
select is((select jsonb_agg(r -> 'work_date') from jsonb_array_elements(
            pg_temp.sp((select yesterday from k), (select today from k), 5, 3, null) -> 'rows') r),
  jsonb_build_array((select yesterday from k), (select today from k)), 'RF-7103: filtro por canal, orden por fecha');
select is(pg_temp.sp((select today from k), (select today from k), null, null, 'morning'), '{"total":0,"rows":[]}'::jsonb,
  'RF-7103: filtro por turno');
select is((select jsonb_build_array(p -> 'total', jsonb_array_length(p -> 'rows'))
           from pg_temp.sp((select old_day from k), (select old_day from k), 5, null, null) p),
  '[501,500]'::jsonb, 'RF-7103: tope de 500 filas con el total');

-- Jefa: solo sus sucursales.
select tests.login_as('00000000-0000-4000-8000-000000000009');
select is(pg_temp.sr((select today from k), null, null) -> 'branches',
  '[{"id":7,"name":"TRINIDAD"},{"id":5,"name":"VERDOLAGO"}]'::jsonb, 'RF-7102: jefa sin sucursal = las suyas');
select throws_ok($$ select pg_temp.sr(null, null, 1) $$, 'P0001', 'forbidden', 'RF-7102: jefa con una ajena');
select throws_ok($$ select pg_temp.sp((select today from k), (select today from k), 1, null, null) $$, 'P0001', 'forbidden',
  'RF-7103: jefa con una ajena');

-- Supervisor: la suya (spec 065). Auxiliar: no.
select tests.login_as('00000000-0000-4000-8000-000000000005');
select is(pg_temp.sr((select today from k), null, null) -> 'branches', '[{"id":5,"name":"VERDOLAGO"}]'::jsonb,
  'RF-7102: supervisor, su sucursal');
select tests.login_as('00000000-0000-4000-8000-000000000004');
select throws_ok($$ select pg_temp.sp((select today from k), (select today from k), null, null, null) $$, 'P0001', 'forbidden',
  'RF-7103: auxiliar no');

select * from finish();
rollback;
