-- Spec 062 · R1. SOLO base de pruebas: datos y funciones temporales revertidos al terminar.
-- Contrato real usado por goalProgress062.test.ts; no descontar N/C del total registrado.
begin;
select plan(4);

delete from public.org_assignments where branch_id = 5;
create or replace function public.org_day_close_since() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'America/La_Paz')::date - 30 $$;

create temp table k as
select (now() at time zone 'America/La_Paz')::date as today,
       (select id from public.org_strategies where name = 'Tienda') as tienda,
       (select id from public.org_channels where name = 'RRSS-Mensajería') as mensajeria,
       (select id from public.org_subchannels where name = 'Mensajería WhatsApp') as whatsapp;
grant select on k to authenticated;
create temp table ids (name text, id uuid);
grant all on ids to authenticated;

create function pg_temp.p(p_start text, extra jsonb default '{}') returns jsonb
language sql as $$
  select jsonb_build_object('branch_id', 5, 'work_date', (select today from k), 'shift', 'morning',
    'start_time', p_start, 'end_time', (p_start::time + interval '30 minutes')::time::text,
    'profile_id', '00000000-0000-4000-8000-000000000004',
    'strategy_id', (select tienda from k), 'channel_id', (select mensajeria from k),
    'subchannel_id', (select whatsapp from k), 'goal', 10, 'share_goal', 10) || extra
$$;
grant execute on function pg_temp.p(text, jsonb) to authenticated;

select tests.login_as('00000000-0000-4000-8000-000000000002');
insert into ids select 'normal', public.org_save(pg_temp.p('07:00'));
insert into ids select 'nc', public.org_save(pg_temp.p('08:00', '{"share_goal":null,"share_goal_na":true}'));
select public.org_report_result((select id from ids where name = 'normal'), null, 2, null, null, null);
select public.org_report_result((select id from ids where name = 'nc'), null, 8, null, null, null);

create temp table response as select public.goals_for_day(5::smallint, null) as data;
select is((select (data #>> '{goals,shares}')::int from response), 10,
  'R1: la tarea N/C no agrega una meta numérica');
select is((select (data #>> '{actuals,shares}')::int from response), 10,
  'D3: las 2 compartidas con meta y las 8 N/C se conservan como total realizado');
select is((select sum((ch ->> 'share_result_on_goal')::int)::int
  from response, lateral jsonb_array_elements(data -> 'by_channel') ch), 2,
  'D3: solo 2 compartidas son computables para cumplimiento; la tarjeta debe mostrar 20 %');
select is((select sum((ch ->> 'share_goal_na')::int)::int
  from response, lateral jsonb_array_elements(data -> 'by_channel') ch), 1,
  'R1: el desglose conserva la tarea marcada N/C');

select * from finish();
rollback;
