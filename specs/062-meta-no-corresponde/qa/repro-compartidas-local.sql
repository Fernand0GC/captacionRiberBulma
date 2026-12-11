-- SOLO BASE LOCAL de pruebas riber-captacion. Cambia datos dentro de BEGIN/ROLLBACK. Nunca ejecutar en producción.
begin;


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


select tests.login_as('00000000-0000-4000-8000-000000000002');
insert into ids select 'normal', public.org_save(pg_temp.p('07:00', '{"share_goal":10}'));
insert into ids select 'nc', public.org_save(pg_temp.p('08:00', '{"share_goal":null,"share_goal_na":true}'));
select public.org_report_result(pg_temp.id('normal'), null, 2, null, null, null);
select public.org_report_result(pg_temp.id('nc'), null, 8, null, null, null);
select jsonb_build_object('goal', r->'goals'->'shares', 'actual_used_by_card', r->'actuals'->'shares',
 'eligible_share_result', (select sum((x->>'share_result_on_goal')::int) from jsonb_array_elements(r->'by_channel') x),
 'total_share_result', (select sum((x->>'share_result')::int) from jsonb_array_elements(r->'by_channel') x))
 from (select public.goals_for_day(5::smallint,null) r) data;
rollback;
