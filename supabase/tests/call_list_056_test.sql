begin;
select plan(40);

-- Spec 056: llamadas con «Clientes en la lista» (call_list), «Llamadas efectivas requeridas» (goal),
-- «Llamadas hechas» (calls_made) y «Llamadas efectivas» (result). Marca de catálogo uses_call_list.
-- Usuarios del seed: 2 gerente (planifica sin el cierre del día de la 032), 4 aux.verdolago (5), 5 sup.verdolago (5).
delete from public.org_assignments where branch_id = 5;
create or replace function public.org_day_close_since() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'America/La_Paz')::date - 30 $$;

create temp table k as
select (now() at time zone 'America/La_Paz')::date as today,
       (select id from public.org_strategies where name = 'Tienda') as tienda,
       (select id from public.org_channels where name = 'Llamadas') as llamadas,
       (select id from public.org_subchannels where name = 'Llamadas a clientes de pedidos') as pedidos,
       (select id from public.org_subchannels where name = 'Llamadas a clientes de negociaciones') as negociaciones,
       (select id from public.org_subchannels where name = 'Llamadas a clientes de convenio') as convenio;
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
-- La fila tal como quedó (org_assignments es solo por RPC).
create function pg_temp.r(p_name text) returns jsonb
language sql security definer as $$
  select to_jsonb(a) from public.org_assignments a where a.id = (select id from ids where name = p_name)
$$;
grant execute on function pg_temp.r(text) to authenticated;

-- Pedido base: aux, hoy, Llamadas › pedidos, lista 80, efectivas 20.
create function pg_temp.p(p_start text, extra jsonb default '{}') returns jsonb
language sql as $$
  select jsonb_build_object('branch_id', 5, 'work_date', (select today from k), 'shift', 'morning',
    'start_time', p_start, 'end_time', (p_start::time + interval '30 minutes')::time::text,
    'profile_id', '00000000-0000-4000-8000-000000000004',
    'strategy_id', (select tienda from k), 'channel_id', (select llamadas from k),
    'subchannel_id', (select pedidos from k), 'goal', 20, 'call_list', 80) || extra
$$;
grant execute on function pg_temp.p(text, jsonb) to authenticated;

-- Esquema y catálogo (RF-01 a RF-03, RF-05) ------------------------------------------------------------------------
select has_column('public', 'org_channels', 'uses_call_list', 'RF-01: org_channels.uses_call_list');
select has_column('public', 'org_subchannels', 'uses_call_list', 'RF-01: org_subchannels.uses_call_list');
select has_column('public', 'org_assignments', 'call_list', 'RF-02: org_assignments.call_list');
select has_column('public', 'org_assignments', 'calls_made', 'RF-02: org_assignments.calls_made');
select ok((select uses_call_list from public.org_channels where id = (select llamadas from k))
  and (select bool_and(uses_call_list) from public.org_subchannels where channel_id = (select llamadas from k)),
  'RF-01: la migración marca el canal Llamadas y todos sus subcanales');
select ok(not exists (select 1 from public.org_channels where uses_call_list and id <> (select llamadas from k)),
  'RF-01: ningún otro canal queda marcado');
select ok(coalesce((select not has_function_privilege('authenticated', p.oid, 'execute') from pg_proc p
  where p.oid = to_regprocedure('public.org_call_list_flag(smallint, smallint)')), false),
  'RF-03: org_call_list_flag existe y es interna');
select is(public.org_call_list_flag((select llamadas from k), (select pedidos from k)), true,
  'RF-03: subcanal marcado');
select is(public.org_call_list_flag((select llamadas from k), null), true, 'RF-03: sin subcanal vale el canal');
select ok(to_regprocedure('public.org_report_result(uuid, integer, integer, boolean, text, integer)') is not null
  and to_regprocedure('public.org_report_result(uuid, integer, integer, boolean, text)') is null,
  'RF-05: org_report_result tiene p_calls_made y la de 5 parámetros ya no existe');

-- D3: un subcanal sin marca (se apaga dentro de la transacción) no guarda lista.
update public.org_subchannels set uses_call_list = false where id = (select convenio from k);
select is(public.org_call_list_flag((select llamadas from k), (select convenio from k)), false,
  'RF-03: manda el subcanal aunque el canal tenga la marca');

-- H5.1 · Copiar día (antes de crear tareas de hoy) -----------------------------------------------------------------
insert into public.org_assignments (branch_id, work_date, shift, start_time, end_time, profile_id, strategy_id,
  channel_id, subchannel_id, goal, result, call_list, calls_made, created_by)
values (5, (select today - 1 from k), 'morning', '08:00', '08:30', '00000000-0000-4000-8000-000000000004',
  (select tienda from k), (select llamadas from k), (select pedidos from k), 20, 18, 80, 60,
  '00000000-0000-4000-8000-000000000002');
select tests.login_as('00000000-0000-4000-8000-000000000002');
select is(public.org_copy_day_v2(5::smallint, (select today - 1 from k), (select today + 40 from k)) ->> 'copied', '1',
  'H5.1: copia la tarea de llamadas');
reset role;
select is((select jsonb_build_object('call_list', call_list, 'goal', goal, 'calls_made', calls_made, 'result', result)
  from public.org_assignments where branch_id = 5 and work_date = (select today + 40 from k)),
  '{"call_list": 80, "goal": 20, "calls_made": null, "result": null}'::jsonb,
  'H5.1: copia lista y efectivas, no hechas ni resultado');

-- H1 · Planificar -------------------------------------------------------------------------------------------------
select tests.login_as('00000000-0000-4000-8000-000000000002');
select lives_ok(format($$ insert into ids select 'a1', public.org_save(%L) $$, pg_temp.p('09:00')),
  'H1.2: lista 80 y efectivas 20 se guardan');
select is(pg_temp.r('a1') ->> 'call_list', '80', 'H1.2: call_list = 80');
select is(pg_temp.r('a1') ->> 'goal', '20', 'H1.2: goal = 20 (efectivas requeridas)');
select is(pg_temp.try(format('select public.org_save(%L)', pg_temp.p('10:00', '{"call_list": null}'))),
  'invalid_input:call_list', 'H1.3: sin lista se rechaza');
select is(pg_temp.try(format('select public.org_save(%L)', pg_temp.p('10:00', '{"call_list": 0}'))),
  'invalid_input:call_list', 'H1.3: lista 0 se rechaza');
select is(pg_temp.try(format('select public.org_save(%L)', pg_temp.p('10:00', '{"goal": 90}'))),
  'invalid_input:goal_over_list', 'H1.4: efectivas mayores que la lista');
select is(pg_temp.try(format('select public.org_save(%L)', pg_temp.p('10:00', '{"goal": null}'))),
  'invalid_input:goal', 'H1.5: sin efectivas se rechaza');
select lives_ok(format($$ insert into ids select 'c1', public.org_save(%L) $$,
  pg_temp.p('11:00', jsonb_build_object('subchannel_id', (select convenio from k), 'goal', 10, 'call_list', 50))),
  'H1.6: subcanal sin marca se guarda');
select is(pg_temp.r('c1') ->> 'call_list', null, 'H1.6: sin marca, la lista queda vacía');
select lives_ok(format($$ insert into ids select 'm' || ordinality, x from unnest(public.org_save_many(%L)) with ordinality x $$,
  pg_temp.p('12:00') - 'subchannel_id' - 'goal' - 'call_list' || jsonb_build_object('items', jsonb_build_array(
    jsonb_build_object('subchannel_id', (select pedidos from k), 'goal', 5, 'call_list', 30),
    jsonb_build_object('subchannel_id', (select negociaciones from k), 'goal', 7, 'call_list', 40)))),
  'H1.7: dos subcanales con lista en una carga');
select is((pg_temp.r('m1') ->> 'call_list') || '/' || (pg_temp.r('m2') ->> 'call_list'), '30/40',
  'H1.7: cada subcanal guarda su lista');
select ok((select (e ->> 'call_list') = '80' and (e ->> 'uses_call_list')::boolean and e ? 'calls_made'
  from jsonb_array_elements(public.org_list((select today from k), (select today from k), array[5]::smallint[]) -> 'rows') e
  where (e ->> 'id')::uuid = pg_temp.id('a1')), 'RF-06: org_list devuelve call_list, calls_made y uses_call_list');
select is((public.org_add_subchannel(5::smallint, (select llamadas from k), 'Llamadas prueba 056') ->> 'existed'),
  'false', 'H4.2: agrega un subcanal a Llamadas');
reset role;
select is((select uses_call_list from public.org_subchannels where name = 'Llamadas prueba 056'), true,
  'H4.2: el subcanal agregado hereda la marca del canal');

select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(pg_temp.try(format('select public.org_save(%L)', pg_temp.p('13:00'))), 'forbidden:',
  'H1.8: el auxiliar no planifica');

-- H2 · Resultado (el auxiliar, su tarea de hoy) --------------------------------------------------------------------
select is(pg_temp.try(format('select public.org_report_result(%L, 18, null, null, null, null)', pg_temp.id('a1'))),
  'invalid_input:calls_made', 'H2.3: solo efectivas se rechaza');
select is(pg_temp.try(format('select public.org_report_result(%L, null, null, null, null, 60)', pg_temp.id('a1'))),
  'invalid_input:calls_made', 'H2.3: solo hechas se rechaza');
select is(pg_temp.try(format('select public.org_report_result(%L, 10, null, null, null, 90)', pg_temp.id('a1'))),
  'invalid_input:calls_over_list', 'H2.4: hechas mayores que la lista');
select is(pg_temp.try(format('select public.org_report_result(%L, 70, null, null, null, 60)', pg_temp.id('a1'))),
  'invalid_input:result_over_calls', 'H2.5: efectivas mayores que las hechas');
select lives_ok(format('select public.org_report_result(%L, 18, null, null, null, 60)', pg_temp.id('a1')),
  'H2.2: hechas 60 y efectivas 18 se guardan');
select is(pg_temp.r('a1') ->> 'calls_made', '60', 'H2.2: calls_made = 60');
select is((pg_temp.r('a1') ->> 'result') || '/' || (pg_temp.r('a1') ->> 'result_by'),
  '18/00000000-0000-4000-8000-000000000004', 'H2.2: result = 18 y registrado por el auxiliar');
select lives_ok(format('select public.org_report_result(%L, null, null, null, null, null)', pg_temp.id('a1')),
  'H2.6: las dos vacías vuelven a sin resultado');
select is(coalesce(pg_temp.r('a1') ->> 'calls_made', 'null') || '/' || coalesce(pg_temp.r('a1') ->> 'result', 'null'),
  'null/null', 'H2.6: hechas y efectivas vacías');

-- H2.7 · Tarea vieja sin lista: como antes, sin hechas.
reset role;
with x as (
  insert into public.org_assignments (branch_id, work_date, shift, start_time, end_time, profile_id, strategy_id,
    channel_id, subchannel_id, goal, created_by)
  values (5, (select today from k), 'afternoon', '16:00', '16:30', '00000000-0000-4000-8000-000000000004',
    (select tienda from k), (select llamadas from k), (select pedidos from k), 20, '00000000-0000-4000-8000-000000000002')
  returning id)
insert into ids select 'old', id from x;
select tests.login_as('00000000-0000-4000-8000-000000000004');
select lives_ok(format('select public.org_report_result(%L, 15, null, null, null, 40)', pg_temp.id('old')),
  'H2.7: tarea sin lista registra como antes');
select is(coalesce(pg_temp.r('old') ->> 'calls_made', 'null') || '/' || (pg_temp.r('old') ->> 'result'), 'null/15',
  'H2.7: sin lista, las hechas se ignoran');

-- H5.2 · Cambiar la lista sube review_version -----------------------------------------------------------------------
reset role;
create temp table rv as select coalesce((pg_temp.r('a1') ->> 'review_version')::int, 0) as v;
grant select on rv to authenticated;
select tests.login_as('00000000-0000-4000-8000-000000000002');
select public.org_save(pg_temp.p('09:00', jsonb_build_object('id', pg_temp.id('a1'), 'call_list', 90)));
select ok(coalesce((pg_temp.r('a1') ->> 'review_version')::int, 0) > (select v from rv),
  'H5.2: cambiar call_list sube review_version');

select * from finish();
rollback;
