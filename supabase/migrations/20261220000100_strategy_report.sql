-- Spec 071: range report and on-demand pending tasks. Keep strategy_day unchanged.
update public.channels c set org_channel_id = oc.id
from public.org_strategies s
join public.org_channels oc on oc.strategy_id = s.id and oc.name = 'Seguimiento de contactos de la app'
where s.name = 'Tienda' and c.name = 'Clientes del sistema';

create or replace function public.strategy_report(
  p_from date default null, p_to date default null, p_branch smallint default null
) returns jsonb language plpgsql stable security definer set search_path = ''
as $function$
declare
  v_today date := (now() at time zone 'America/La_Paz')::date;
  v_from date := coalesce(p_from, v_today);
  v_to date := coalesce(p_to, v_from);
  v_branches smallint[];
begin
  if not public.app_is_active() or not public.is_branch_lead() then raise exception 'forbidden'; end if;
  v_branches := public.scoped_branches(p_branch);
  if v_to < v_from or v_to - v_from > 366 or v_to > v_today then raise exception 'invalid_input'; end if;
  return (
    with assignments as (
      select a.* from public.org_assignments a
      where a.work_date between v_from and v_to and (v_branches is null or a.branch_id = any(v_branches))
    ), daily as (
      select d.* from public.daily_sales d
      where d.day between v_from and v_to and (v_branches is null or d.branch_id = any(v_branches))
    ), sales as (
      select d.channel_id, d.branch_id, d.shift, sum(d.units) as units
      from public.daily_sales_channels d
      where d.day between v_from and v_to and (v_branches is null or d.branch_id = any(v_branches))
      group by d.channel_id, d.branch_id, d.shift
    ), media as (
      select c.org_channel_id,
        jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.sort, c.name) as media
      from public.channels c where c.active and c.org_channel_id is not null
      group by c.org_channel_id
    ), tasks as (
      select a.channel_id, a.branch_id, a.shift::text as shift, count(*) as tasks,
        count(*) filter (where a.result is not null or a.share_result is not null or a.done = true) as done,
        sum(a.goal) filter (where not a.goal_na) as goal,
        sum(a.result) as captures,
        case when count(a.goal) filter (where not a.goal_na) > 0
          then coalesce(sum(a.result) filter (where a.goal is not null and not a.goal_na), 0)
          else null end as captures_on_goal
      from assignments a group by a.channel_id, a.branch_id, a.shift
    ), mapped_sales as (
      select c.org_channel_id as channel_id, s.branch_id, s.shift, sum(s.units) as sales
      from sales s join public.channels c on c.id = s.channel_id
      where c.active and c.org_channel_id is not null
      group by c.org_channel_id, s.branch_id, s.shift
    ), report_rows as (
      select coalesce(t.channel_id, s.channel_id) as channel_id,
        coalesce(t.branch_id, s.branch_id) as branch_id, coalesce(t.shift, s.shift) as shift,
        coalesce(t.tasks, 0) as tasks, coalesce(t.done, 0) as done, t.goal, t.captures, t.captures_on_goal,
        case when m.org_channel_id is not null then coalesce(s.sales, 0) else null end as sales
      from tasks t full join mapped_sales s using (channel_id, branch_id, shift)
      left join media m on m.org_channel_id = coalesce(t.channel_id, s.channel_id)
    ), catalog as (
      select c.id, c.name, c.strategy_id, c.sort, coalesce(m.media, '[]'::jsonb) as media
      from public.org_channels c left join media m on m.org_channel_id = c.id
      where m.org_channel_id is not null or exists (select 1 from report_rows r where r.channel_id = c.id)
    ), strategies as (
      select s.id, s.name, s.sort, jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'media', c.media)
        order by c.sort, c.name, c.id) as channels
      from public.org_strategies s join catalog c on c.strategy_id = s.id group by s.id, s.name, s.sort
    ), unmapped as (
      select c.id, c.name, s.branch_id, s.shift, s.units
      from sales s join public.channels c on c.id = s.channel_id
      where c.org_channel_id is null and s.units > 0
    ), active_days as (
      select branch_id, work_date as day from assignments
      union select branch_id, day from daily
    ), expected as (
      select branch_id, count(*) as expected_days from active_days group by branch_id
    ), loaded as (
      select branch_id, shift, sum(units) as total, count(distinct day) as loaded_days
      from daily group by branch_id, shift
    ), channel_totals as (
      select branch_id, shift, sum(units) as with_channel from sales group by branch_id, shift
    ), loads as (
      select e.branch_id, s.shift, coalesce(l.total, 0) as total, coalesce(c.with_channel, 0) as with_channel,
        coalesce(l.loaded_days, 0) as loaded_days, e.expected_days
      from expected e cross join (values ('morning'), ('afternoon')) s(shift)
      left join loaded l on l.branch_id = e.branch_id and l.shift = s.shift
      left join channel_totals c on c.branch_id = e.branch_id and c.shift = s.shift
    ), branch_ids as (
      select branch_id from report_rows union select branch_id from unmapped union select branch_id from loads
    )
    select jsonb_build_object(
      'from', v_from, 'to', v_to,
      'branches', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.name), '[]'::jsonb)
        from public.branches b join branch_ids i on i.branch_id = b.id),
      'strategies', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'channels', s.channels)
        order by s.sort, s.name, s.id), '[]'::jsonb) from strategies s),
      'rows', (select coalesce(jsonb_agg(to_jsonb(r) order by r.channel_id, r.branch_id,
        case r.shift when 'morning' then 0 else 1 end), '[]'::jsonb) from report_rows r),
      'unmapped', (select coalesce(jsonb_agg(to_jsonb(u) order by u.units desc, u.name, u.branch_id,
        case u.shift when 'morning' then 0 else 1 end), '[]'::jsonb) from unmapped u),
      'loads', (select coalesce(jsonb_agg(to_jsonb(l) order by l.branch_id,
        case l.shift when 'morning' then 0 else 1 end), '[]'::jsonb) from loads l)
    )
  );
end;
$function$;
revoke execute on function public.strategy_report(date, date, smallint) from public, anon;
grant execute on function public.strategy_report(date, date, smallint) to authenticated;

create or replace function public.strategy_pending_tasks(
  p_from date, p_to date, p_branch smallint default null, p_channel smallint default null,
  p_shift public.shift default null
) returns jsonb language plpgsql stable security definer set search_path = ''
as $function$
declare
  v_today date := (now() at time zone 'America/La_Paz')::date;
  v_from date := coalesce(p_from, v_today);
  v_to date := coalesce(p_to, v_from);
  v_branches smallint[];
begin
  if not public.app_is_active() or not public.is_branch_lead() then raise exception 'forbidden'; end if;
  v_branches := public.scoped_branches(p_branch);
  if v_to < v_from or v_to - v_from > 366 or v_to > v_today then raise exception 'invalid_input'; end if;
  return (
    with pending as (
      select a.id, a.work_date, a.branch_id, b.name as branch, a.shift,
        to_char(a.start_time, 'HH24:MI') as start_time, to_char(a.end_time, 'HH24:MI') as end_time,
        p.full_name as person, s.name as strategy, a.channel_id, c.name as channel,
        sc.name as subchannel, case when not a.goal_na then a.goal else null end as goal
      from public.org_assignments a
      join public.branches b on b.id = a.branch_id
      join public.profiles p on p.id = a.profile_id
      join public.org_strategies s on s.id = a.strategy_id
      join public.org_channels c on c.id = a.channel_id
      left join public.org_subchannels sc on sc.id = a.subchannel_id
      where a.work_date between v_from and v_to
        and (v_branches is null or a.branch_id = any(v_branches))
        and (p_channel is null or a.channel_id = p_channel)
        and (p_shift is null or a.shift = p_shift)
        and a.result is null and a.share_result is null and a.done is distinct from true
    ), limited as (
      select * from pending order by work_date, branch, case shift when 'morning' then 0 else 1 end,
        start_time nulls last, person, id limit 500
    )
    select jsonb_build_object('total', (select count(*) from pending),
      'rows', (select coalesce(jsonb_agg(to_jsonb(p) order by p.work_date, p.branch,
        case p.shift when 'morning' then 0 else 1 end, p.start_time nulls last, p.person, p.id), '[]'::jsonb) from limited p))
  );
end;
$function$;
revoke execute on function public.strategy_pending_tasks(date, date, smallint, smallint, public.shift) from public, anon;
grant execute on function public.strategy_pending_tasks(date, date, smallint, smallint, public.shift) to authenticated;
