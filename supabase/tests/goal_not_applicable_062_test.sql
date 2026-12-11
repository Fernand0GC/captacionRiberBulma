begin;
select plan(43);

-- Spec 062: meta «No corresponde» (goal_na / share_goal_na) en las asignaciones de Planificación.
-- Usuarios del seed: 2 gerente (planifica sin el cierre del día de la 032), 4 aux.verdolago (5).
-- Catálogo: Tienda › RRSS-Mensajería › Mensajería WhatsApp (captación + compartidas), Tienda › Llamadas › pedidos
-- (lista de llamadas), Tienda › Comentarios › Comentarios TikTok (sin metas), Tienda › Compartidas y estados ›
-- Compartidas WhatsApp (solo compartidas), Calle › Negociación › Negociaciones convenio (captación, va al calendario).
delete from public.org_assignments where branch_id = 5;
create or replace function public.org_day_close_since() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'America/La_Paz')::date - 30 $$;

create temp table k as
select (now() at time zone 'America/La_Paz')::date as today,
       (select id from public.org_strategies where name = 'Tienda') as tienda,
       (select id from public.org_strategies where name = 'Calle') as calle,
       (select id from public.org_channels where name = 'RRSS-Mensajería') as mensajeria,
       (select id from public.org_subchannels where name = 'Mensajería WhatsApp') as whatsapp,
       (select id from public.org_channels where name = 'Llamadas') as llamadas,
       (select id from public.org_subchannels where name = 'Llamadas a clientes de pedidos') as pedidos,
       (select id from public.org_channels where name = 'Comentarios') as comentarios,
       (select id from public.org_subchannels where name = 'Comentarios TikTok') as tiktok,
       (select id from public.org_channels where name = 'Compartidas y estados') as compartidas,
       (select id from public.org_subchannels where name = 'Compartidas WhatsApp') as comp_whatsapp,
       (select id from public.org_channels c where c.name = 'Negociación'
          and c.strategy_id = (select id from public.org_strategies where name = 'Calle')) as negociacion,
       (select id from public.org_subchannels where name = 'Negociaciones convenio') as convenio;
grant select on k to authenticated;
create temp table ids (name text, id uuid);
grant all on ids to authenticated;

create function pg_temp.try(q text) returns text
language plpgsql as $$
declare v_detail text;
begin
  execute q;
  return 'ok';
exception when others then
  get stacked diagnostics v_detail = pg_exception_detail;
  return sqlerrm || ':' || coalesce(v_detail, '');
end;
$$;
grant execute on function pg_temp.try(text) to authenticated;
create function pg_temp.id(p_name text) returns uuid
language sql as $$ select id from ids where name = p_name $$;
grant execute on function pg_temp.id(text) to authenticated;
create function pg_temp.r(p_name text) returns jsonb
language sql security definer as $$
  select to_jsonb(a) from public.org_assignments a where a.id = (select id from ids where name = p_name)
$$;
grant execute on function pg_temp.r(text) to authenticated;
-- Marcas y metas tal como quedaron: goal/goal_na/share_goal/share_goal_na.
create function pg_temp.g(p_name text) returns text
language sql as $$
  select coalesce(pg_temp.r(p_name) ->> 'goal', 'null') || '/' || coalesce(pg_temp.r(p_name) ->> 'goal_na', 'null')
    || '/' || coalesce(pg_temp.r(p_name) ->> 'share_goal', 'null') || '/' || coalesce(pg_temp.r(p_name) ->> 'share_goal_na', 'null')
$$;
grant execute on function pg_temp.g(text) to authenticated;

-- Pedido base: aux, hoy, Tienda › RRSS-Mensajería › Mensajería WhatsApp, captación 10 y compartidas 5.
create function pg_temp.p(p_start text, extra jsonb default '{}') returns jsonb
language sql as $$
  select jsonb_build_object('branch_id', 5, 'work_date', (select today from k), 'shift', 'morning',
    'start_time', p_start, 'end_time', (p_start::time + interval '30 minutes')::time::text,
    'profile_id', '00000000-0000-4000-8000-000000000004',
    'strategy_id', (select tienda from k), 'channel_id', (select mensajeria from k),
    'subchannel_id', (select whatsapp from k), 'goal', 10, 'share_goal', 5) || extra
$$;
grant execute on function pg_temp.p(text, jsonb) to authenticated;

-- RF-6201 · Esquema -------------------------------------------------------------------------------------------------
select has_column('public', 'org_assignments', 'goal_na', 'RF-6201: org_assignments.goal_na');
select has_column('public', 'org_assignments', 'share_goal_na', 'RF-6201: org_assignments.share_goal_na');
select col_not_null('public', 'org_assignments', 'goal_na', 'RF-6201: goal_na no admite nulos');
select col_default_is('public', 'org_assignments', 'share_goal_na', 'false', 'RF-6201: share_goal_na parte en false');
select is(pg_temp.try(format($$ insert into public.org_assignments (branch_id, work_date, shift, start_time, end_time,
    profile_id, strategy_id, channel_id, subchannel_id, goal, goal_na)
  values (5, %L, 'morning', '06:00', '06:30', '00000000-0000-4000-8000-000000000004', %s, %s, %s, 10, true) $$,
  (select today from k), (select tienda from k), (select mensajeria from k), (select whatsapp from k))) like '%check%',
  true, 'RF-6201: no se puede guardar meta con goal_na');

-- H1 · Planificar con «No corresponde» ------------------------------------------------------------------------------
select tests.login_as('00000000-0000-4000-8000-000000000002');
select lives_ok(format($$ insert into ids select 'na1', public.org_save(%L) $$,
  pg_temp.p('07:00', '{"goal": null, "goal_na": true}')), 'H1.1: captación N/C se guarda sin número');
select is(pg_temp.g('na1'), 'null/true/5/false', 'H1.1: goal vacío y goal_na; compartidas intacta');
select is(pg_temp.try(format('select public.org_save(%L)', pg_temp.p('07:30', '{"goal": null, "share_goal_na": true}'))),
  'invalid_input:goal', 'H1.2: compartidas N/C no libera la captación');
select lives_ok(format($$ insert into ids select 'na2', public.org_save(%L) $$,
  pg_temp.p('08:00', '{"share_goal": null, "share_goal_na": true}')), 'H1.2: solo compartidas N/C');
select is(pg_temp.g('na2'), '10/false/null/true', 'H1.2: captación 10, compartidas N/C');
select lives_ok(format($$ insert into ids select 'na3', public.org_save(%L) $$,
  pg_temp.p('08:30', '{"goal": 30, "goal_na": true, "share_goal_na": true}')), 'RF-6202: N/C manda sobre el número');
select is(pg_temp.g('na3'), 'null/true/null/true', 'RF-6202: con N/C la meta queda vacía aunque llegue');
select is(pg_temp.try(format('select public.org_save(%L)', pg_temp.p('09:00', '{"goal_na": "si"}'))),
  'invalid_input:goal_na', 'RF-6202: goal_na que no es booleano se rechaza');
select is(pg_temp.try(format('select public.org_save(%L)', pg_temp.p('09:00', '{"share_goal_na": 1}'))),
  'invalid_input:share_goal_na', 'RF-6202: share_goal_na que no es booleano se rechaza');
select lives_ok(format($$ insert into ids select 'plain', public.org_save(%L) $$, pg_temp.p('09:30')),
  'RF-6202: sin las claves, como antes');
select is(pg_temp.g('plain'), '10/false/5/false', 'RF-6202: al crear, clave ausente = false');

-- D4 · Lista de llamadas: goal_na no aplica.
select is(pg_temp.try(format('select public.org_save(%L)', pg_temp.p('10:00', jsonb_build_object(
    'channel_id', (select llamadas from k), 'subchannel_id', (select pedidos from k),
    'goal', null, 'goal_na', true, 'call_list', 80)))),
  'invalid_input:goal', 'H1.4: en lista de llamadas, N/C no libera las efectivas');
select lives_ok(format($$ insert into ids select 'calls', public.org_save(%L) $$, pg_temp.p('10:00', jsonb_build_object(
    'channel_id', (select llamadas from k), 'subchannel_id', (select pedidos from k),
    'goal', 20, 'goal_na', true, 'call_list', 80))), 'H1.4: lista con efectivas se guarda');
select is(pg_temp.g('calls'), '20/false/null/false', 'H1.4: en lista de llamadas goal_na se ignora');

-- D1 · Sin metas en el catálogo: las marcas se ignoran.
select lives_ok(format($$ insert into ids select 'nogoal', public.org_save(%L) $$, pg_temp.p('10:30', jsonb_build_object(
    'channel_id', (select comentarios from k), 'subchannel_id', (select tiktok from k),
    'goal', null, 'share_goal', null, 'goal_na', true, 'share_goal_na', true))), 'H1.5: canal sin metas');
select is(pg_temp.g('nogoal'), 'null/false/null/false', 'H1.5: sin metas en el catálogo, las marcas quedan en false');
select lives_ok(format($$ insert into ids select 'shareonly', public.org_save(%L) $$, pg_temp.p('11:00', jsonb_build_object(
    'channel_id', (select compartidas from k), 'subchannel_id', (select comp_whatsapp from k),
    'goal', null, 'share_goal', null, 'goal_na', true, 'share_goal_na', true))), 'H1.5: solo compartidas, ambas N/C');
select is(pg_temp.g('shareonly'), 'null/false/null/true', 'H1.5: goal_na se ignora si no hay captación');

-- H1.3 · Varios subcanales en una carga.
select lives_ok(format($$ insert into ids select 'm' || ordinality, x from unnest(public.org_save_many(%L)) with ordinality x $$,
  pg_temp.p('12:00') - 'subchannel_id' - 'goal' - 'share_goal' || jsonb_build_object(
    'strategy_id', (select calle from k), 'channel_id', (select negociacion from k),
    'items', jsonb_build_array(
      jsonb_build_object('subchannel_id', (select convenio from k), 'goal', null, 'goal_na', true),
      jsonb_build_object('subchannel_id', (select id from public.org_subchannels where name = 'Negociaciones puerta a puerta'),
        'goal', 12)))),
  'H1.3: dos subcanales, uno N/C');
select is(pg_temp.g('m1') || ' ' || pg_temp.g('m2'), 'null/true/null/false 12/false/null/false',
  'RF-6203: cada ítem guarda su marca');

-- D7 · Editar con la app publicada (sin las claves).
select lives_ok(format('select public.org_save(%L)', pg_temp.p('07:00', jsonb_build_object('id', pg_temp.id('na1'),
  'goal', null))), 'D7: editar sin claves y meta vacía');
select is(pg_temp.g('na1'), 'null/true/5/false', 'D7: conserva goal_na si la meta llega vacía');
select lives_ok(format('select public.org_save(%L)', pg_temp.p('07:00', jsonb_build_object('id', pg_temp.id('na1'),
  'goal', 15))), 'D7: editar sin claves con número');
select is(pg_temp.g('na1'), '15/false/5/false', 'D7: con número, la marca se apaga');
select lives_ok(format('select public.org_save(%L)', pg_temp.p('07:00', jsonb_build_object('id', pg_temp.id('na1'),
  'goal', null, 'goal_na', true))), 'H1.6: volver a marcar N/C al editar');

-- RF-6205 · org_list devuelve las marcas.
select is((select (e ->> 'goal_na') || '/' || (e ->> 'share_goal_na')
  from jsonb_array_elements(public.org_list((select today from k), (select today from k), array[5]::smallint[]) -> 'rows') e
  where (e ->> 'id')::uuid = pg_temp.id('na3')), 'true/true', 'RF-6205: org_list devuelve goal_na y share_goal_na');

-- H2 · Resultado opcional y Metas › Por canal ------------------------------------------------------------------------
select lives_ok(format('select public.org_report_result(%L, 4, null, null, null, null)', pg_temp.id('na3')),
  'D3: se puede cargar captados en una tarea N/C');
select ok((select r from (select e as r from jsonb_array_elements(public.goals_for_day(5::smallint, null) -> 'by_channel') e) x
  where r ->> 'channel' = 'Negociación') ->> 'goal_na' = '1',
  'RF-6206: Negociación cuenta 1 tarea N/C (convenio) junto a puerta a puerta');
select is((select (e ->> 'goal') || '/' || (e ->> 'goal_na') || '/' || (e ->> 'share_goal_na') || '/'
    || (e ->> 'result') || '/' || (e ->> 'result_on_goal')
  from jsonb_array_elements(public.goals_for_day(5::smallint, null) -> 'by_channel') e
  where e ->> 'channel' = 'RRSS-Mensajería'),
  '20/2/2/4/0', 'RF-6206: RRSS-Mensajería suma metas numéricas, cuenta N/C y separa lo captado con meta');
select is((public.goals_for_day(5::smallint, null) -> 'goals' ->> 'captures'), '52',
  'RF-6206: la meta de Captaciones desde la Planificación no cuenta las N/C (10+10+20+12)');
select is((select (e ->> 'goal') || '/' || (e ->> 'share_goal') || '/' || (e ->> 'share_goal_na')
  from jsonb_array_elements(public.goals_for_day(5::smallint, null) -> 'by_channel') e
  where e ->> 'channel' = 'Compartidas y estados'), '0/0/1',
  'RF-6206: un canal planificado solo con N/C aparece en Por canal');

-- H3 · Copiar el día -------------------------------------------------------------------------------------------------
reset role;
delete from public.org_assignments where branch_id = 5 and work_date = (select today from k) and id <> pg_temp.id('na3');
update public.org_assignments set result = null where id = pg_temp.id('na3');
select tests.login_as('00000000-0000-4000-8000-000000000002');
select is(public.org_copy_day_v2(5::smallint, (select today from k), (select today + 40 from k)) ->> 'copied', '1',
  'H3.1: copia la tarea N/C');
reset role;
select is((select goal_na::text || '/' || share_goal_na::text from public.org_assignments
  where branch_id = 5 and work_date = (select today + 40 from k)), 'true/true', 'H3.1: la copia conserva las marcas');

-- RF-6207 · Cierre del día y rendimiento no cambian -----------------------------------------------------------------
update public.org_assignments set work_date = (select today - 1 from k) where id = pg_temp.id('na3');
select is(public.org_results_pending(5::smallint, (select today from k)), null,
  'RF-6207: una tarea N/C sin resultado no queda pendiente para el cierre del día');
update public.org_assignments set result = 7 where id = pg_temp.id('na3');
select is((select coalesce(e ->> 'goal', 'null') || '/' || coalesce(e ->> 'result', 'null')
  from jsonb_array_elements(public._channel_performance_rows((select today - 1 from k), (select today - 1 from k),
    array[5]::smallint[]) -> 'rows') e
  where (e ->> 'channel_id')::int = (select mensajeria from k) limit 1), 'null/null',
  'RF-6207: en Rendimiento, lo captado en una tarea N/C no suma al cumplimiento');

-- RF-6205 · Calendario: Calle › Negociación › convenio con N/C.
insert into public.org_assignments (branch_id, work_date, shift, start_time, end_time, profile_id, strategy_id,
  channel_id, subchannel_id, goal_na, created_by)
values (5, (select today + 1 from k), 'morning', '09:00', '09:30', '00000000-0000-4000-8000-000000000004',
  (select calle from k), (select negociacion from k), (select convenio from k), true, '00000000-0000-4000-8000-000000000002');
select is((select e ->> 'goal_na' from jsonb_array_elements(public._calendar_rows((select today + 1 from k),
  (select today + 1 from k), array[5]::smallint[])) e limit 1), 'true', 'RF-6205: el calendario devuelve goal_na');
select is((select e ->> 'share_goal_na' from jsonb_array_elements(public._calendar_rows((select today + 1 from k),
  (select today + 1 from k), array[5]::smallint[])) e limit 1), 'false', 'RF-6205: el calendario devuelve share_goal_na');

-- Permisos: el auxiliar sigue sin planificar.
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(pg_temp.try(format('select public.org_save(%L)', pg_temp.p('13:00', '{"goal": null, "goal_na": true}'))),
  'forbidden:', 'H1.8: el auxiliar no planifica');

select * from finish();
rollback;
