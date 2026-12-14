begin;
select plan(23);

-- Spec 061: estrategias del día (RF-6101, RF-6102).
-- Usuarios del seed: 2 gerente, 3 enc.verdolago (5), 4 aux, 5 sup, 6 vol (5), 9 jefe.ventas (5 y 7).
-- org_channels: Calle 3 Negociación, 2 Activación, 1 Volantes; Tienda 7 RRSS-Mensajería, 4 Llamadas,
-- 11 Tareas administrativas, 14 Atención en tienda y venta, 32 Kardex.
-- Medios: 1 Volanteo, 3 Negociación, 5 Facebook, 11 Convenio, 26 Clientes del sistema, 28 Tienda.
create temp table k as
select (now() at time zone 'America/La_Paz')::date as today,
       (now() at time zone 'America/La_Paz')::date - 1 as yesterday;
grant select on k to authenticated;

-- Día limpio: las tareas de hoy y ayer se mueven al 2000 (hay prospectos que las referencian) y se borran las ventas.
update public.org_assignments set work_date = date '2000-01-01'
where work_date in ((select today from k), (select yesterday from k));
delete from public.daily_sales where day in ((select today from k), (select yesterday from k));

-- Tareas de hoy.
insert into public.org_assignments (branch_id, work_date, shift, profile_id, strategy_id, channel_id, goal, result, done)
select b, (select today from k), 'morning', '00000000-0000-4000-8000-000000000004', s, c, g, r, d
from (values
  (5, 1, 3, 10, 6, null::boolean),     -- Verdolago Negociación, hecha con 6
  (5, 1, 3, 10, null, null),            -- Verdolago Negociación, pendiente
  (5, 2, 4, 5, 3, null),                -- Verdolago Llamadas (sin medio, con captados)
  (5, 2, 32, null, null, true),         -- Verdolago Kardex (apoyo, hecha)
  (5, 2, 11, null, null, false),        -- Verdolago Tareas administrativas (apoyo, no hecha)
  (7, 1, 1, 8, 4, null),                -- Trinidad Volantes con 4
  (1, 1, 2, 10, 9, null)                -- Rurre Activación con 9
) v(b, s, c, g, r, d);
-- Tarea de ayer.
insert into public.org_assignments (branch_id, work_date, shift, profile_id, strategy_id, channel_id, goal, result)
values (5, (select yesterday from k), 'morning', '00000000-0000-4000-8000-000000000004', 1, 3, 10, 2);

-- Ventas de hoy: Verdolago 10 (Negociación 2, Tienda 8), Trinidad 4
-- (Facebook 1, Convenio 1, 2 sin medio), Rurre 6 (Clientes del sistema).
insert into public.daily_sales (branch_id, day, shift, line, payment, units, created_by, updated_by)
select b, (select today from k), s, l::public.product_line, p, u,
       '00000000-0000-4000-8000-000000000003'::uuid, '00000000-0000-4000-8000-000000000003'::uuid
from (values (5, 'morning', 'phones', 'credit', 7), (5, 'afternoon', 'appliances', 'cash', 3),
             (7, 'morning', 'phones', 'cash', 4), (1, 'morning', 'phones', 'credit', 6)) v(b, s, l, p, u);
insert into public.daily_sales_channels (branch_id, day, shift, line, payment, channel_id, units)
select b, (select today from k), s, l::public.product_line, p, c, u
from (values (5, 'morning', 'phones', 'credit', 3, 2), (5, 'morning', 'phones', 'credit', 28, 5),
             (5, 'afternoon', 'appliances', 'cash', 28, 3),
             (7, 'morning', 'phones', 'cash', 5, 1), (7, 'morning', 'phones', 'cash', 11, 1),
             (1, 'morning', 'phones', 'credit', 26, 6)) v(b, s, l, p, c, u);

create function pg_temp.sd(p_day date, p_branch int) returns jsonb language plpgsql as $$
begin
  return public.strategy_day(p_day, p_branch::smallint);
end $$;
create function pg_temp.map_of(p_medio text) returns text language plpgsql security definer as $$
declare v text;
begin
  execute $q$ select s.name || ' › ' || oc.name from public.channels c
    left join public.org_channels oc on oc.id = c.org_channel_id
    left join public.org_strategies s on s.id = oc.strategy_id where c.name = $1 $q$ into v using p_medio;
  return v;
end $$;
grant execute on function pg_temp.sd(date, int), pg_temp.map_of(text) to authenticated;

-- RF-6101: equivalencia medio → canal de Planificación.
select has_column('public', 'channels', 'org_channel_id', 'RF-6101: channels.org_channel_id');
select is(pg_temp.map_of('Negociación'), 'Calle › Negociación', 'RF-6101: Negociación');
select is(pg_temp.map_of('Activación'), 'Calle › Activación', 'RF-6101: Activación');
select is(pg_temp.map_of('Volanteo'), 'Calle › Volantes', 'RF-6101: Volanteo');
select is(pg_temp.map_of('Freelance o personal'), 'Tienda › Freelancers', 'RF-6101: Freelance o personal');
select is(pg_temp.map_of('Tienda'), 'Tienda › Atención en tienda y venta', 'RF-6101: Tienda');
select is((select array_agg(m order by m) from unnest(array['Facebook', 'Messenger', 'WhatsApp', 'TikTok', 'Marketplace']) m
           where pg_temp.map_of(m) = 'Tienda › RRSS-Mensajería'),
  array['Facebook', 'Marketplace', 'Messenger', 'TikTok', 'WhatsApp'], 'RF-6101: redes y mensajería');
select is((select count(*)::int from unnest(array['Convenio', 'Visita']) m
           where pg_temp.map_of(m) is not null), 0, 'RF-6101: Convenio y Visita sin canal');
-- Spec 071 D1: «Clientes del sistema» pasa a Seguimiento de contactos de la app.
select is(pg_temp.map_of('Clientes del sistema'), 'Tienda › Seguimiento de contactos de la app',
  'spec 071 D1: Clientes del sistema con Seguimiento de contactos de la app');

-- RF-6102: gerencia, hoy, todas las sucursales.
select tests.login_as('00000000-0000-4000-8000-000000000002');
select is(pg_temp.sd(null, null) -> 'strategies', $j$[
  {"id":1,"name":"Calle","channels":[
    {"id":3,"name":"Negociación","tasks":2,"done":1,"captures":6,"media":[{"id":3,"name":"Negociación"}],"sales":2},
    {"id":2,"name":"Activación","tasks":1,"done":1,"captures":9,"media":[{"id":2,"name":"Activación"}],"sales":0},
    {"id":1,"name":"Volantes","tasks":1,"done":1,"captures":4,"media":[{"id":1,"name":"Volanteo"}],"sales":0}]},
  {"id":2,"name":"Tienda","channels":[
    {"id":7,"name":"RRSS-Mensajería","tasks":0,"done":0,"captures":null,"media":[
      {"id":7,"name":"Marketplace"},{"id":6,"name":"Messenger"},{"id":4,"name":"TikTok"},
      {"id":5,"name":"Facebook"},{"id":27,"name":"WhatsApp"}],"sales":1},
    {"id":4,"name":"Llamadas","tasks":1,"done":1,"captures":3,"media":[],"sales":null},
    {"id":14,"name":"Atención en tienda y venta","tasks":0,"done":0,"captures":null,
     "media":[{"id":28,"name":"Tienda"}],"sales":8},
    {"id":15,"name":"Seguimiento de contactos de la app","tasks":0,"done":0,"captures":null,
     "media":[{"id":26,"name":"Clientes del sistema"}],"sales":6}]}]$j$::jsonb,
  'RF-6102: estrategias y canales con tareas, captados y ventas por medio');
select is(pg_temp.sd(null, null) -> 'support', '{"channels":2,"tasks":2}'::jsonb,
  'RF-6102: Kardex y Tareas administrativas van a Tareas de apoyo');
select is(pg_temp.sd(null, null) -> 'unmapped',
  '[{"id":11,"name":"Convenio","units":1}]'::jsonb,
  'RF-6102: medios sin estrategia (spec 071 D1: sin Clientes del sistema)');
select is(pg_temp.sd(null, null) - 'strategies' - 'support' - 'unmapped',
  jsonb_build_object('day', (select today from k), 'sales_total', 20, 'with_channel', 18),
  'RF-6102: día, total cargado y con medio');
select is(pg_temp.sd(null, null), pg_temp.sd((select today from k), null), 'RF-6102: p_day nulo = hoy');

-- Ayer.
select is(pg_temp.sd((select yesterday from k), null) -> 'strategies', $j$[
  {"id":1,"name":"Calle","channels":[
    {"id":3,"name":"Negociación","tasks":1,"done":1,"captures":2,"media":[{"id":3,"name":"Negociación"}],"sales":0}]}]$j$::jsonb,
  'RF-6102: ayer');
select throws_ok($$ select pg_temp.sd((select today + 1 from k), null) $$, 'P0001', 'invalid_input',
  'RF-6102: día futuro');

-- Jefa: solo sus sucursales.
select tests.login_as('00000000-0000-4000-8000-000000000009');
select is((select jsonb_agg(c ->> 'name') from jsonb_array_elements(pg_temp.sd(null, null) -> 'strategies') s,
           jsonb_array_elements(s -> 'channels') c),
  '["Negociación","Volantes","RRSS-Mensajería","Llamadas","Atención en tienda y venta"]'::jsonb,
  'RF-6102: jefa sin sucursal, sin Activación de Rurre');
select is(pg_temp.sd(null, null) - 'strategies' - 'support' - 'day',
  '{"unmapped":[{"id":11,"name":"Convenio","units":1}],"sales_total":14,"with_channel":12}'::jsonb,
  'RF-6102: jefa, ventas de sus sucursales');
select throws_ok($$ select pg_temp.sd(null, 1) $$, 'P0001', 'forbidden', 'RF-6102: jefa con una ajena');

-- Encargada: la suya.
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is((pg_temp.sd(null, null) ->> 'sales_total')::int, 10, 'RF-6102: encargada, su sucursal');

select tests.login_as('00000000-0000-4000-8000-000000000004');
select throws_ok($$ select pg_temp.sd(null, null) $$, 'P0001', 'forbidden', 'RF-6102: auxiliar no');
select tests.login_as('00000000-0000-4000-8000-000000000005');
select is((pg_temp.sd(null, null) ->> 'sales_total')::int, 10, 'spec 065: supervisor, su sucursal');
select tests.login_as('00000000-0000-4000-8000-000000000006');
select throws_ok($$ select pg_temp.sd(null, null) $$, 'P0001', 'forbidden', 'RF-6102: volantera no');

select * from finish();
rollback;
