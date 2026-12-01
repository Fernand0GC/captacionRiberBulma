-- Spec 043: rendimiento por canal.
-- Deshacer: drop function public.channel_performance(date, date, smallint);
create or replace function public.channel_performance(p_from date, p_to date, p_branch smallint default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_since date := public.capture_task_since();
  v_from date := greatest(p_from, v_since);
  v_today date := (now() at time zone 'America/La_Paz')::date;
  v_branch smallint;
  v_rows jsonb;
begin
  if public.app_is_active() is not true then raise exception 'forbidden'; end if;
  if public.app_role() = 'field_supervisor' then
    v_branch := public.app_branch();
    if v_branch is null or (p_branch is not null and p_branch <> v_branch) then raise exception 'forbidden'; end if;
  elsif public.is_manager() then
    v_branch := public.scoped_branch(p_branch);
  else
    raise exception 'forbidden';
  end if;
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'invalid_input' using detail = 'range';
  end if;

  with scoped as (
    select a.* from public.org_assignments a
    where (v_branch is null or a.branch_id = v_branch)
      and (public.manages_branch(a.branch_id) or a.branch_id = v_branch)
  ), period_tasks as (
    select * from scoped where work_date between v_from and p_to
  ), people as (
    -- Una persona cuenta una sola vez por tarea; el reparto abarca todas las sucursales del alcance.
    select a.id, 1::numeric / count(*) over (partition by p.person, a.work_date, a.shift) as weight
    from period_tasks a
    cross join lateral (select distinct unnest(array[a.profile_id] || coalesce(a.flyer_ids, '{}'::uuid[])) as person) p
  ), effort as (
    select id, sum(weight) as shifts from people group by id
  ), tasks as (
    select a.branch_id, a.strategy_id, a.channel_id, a.subchannel_id, count(*) as tasks,
      round(sum(e.shifts), 4) as person_shifts, sum(a.goal) as goal,
      sum(a.result) filter (where a.goal is not null) as result
    from period_tasks a join effort e on e.id = a.id
    group by a.branch_id, a.strategy_id, a.channel_id, a.subchannel_id
  ), caps as (
    select a.branch_id, a.strategy_id, a.channel_id, a.subchannel_id, p.client_created_at, p.sold_at,
      coalesce((p.stage = 'sale' or p.sold_at is not null)
        and p.sold_at <= p.client_created_at + interval '30 days', false) as sold_in_window
    from public.prospects p join scoped a on a.id = p.assignment_id
    where p.status = 'active'
      and (p.client_created_at at time zone 'America/La_Paz')::date between v_from and p_to
  ), captures as (
    select branch_id, strategy_id, channel_id, subchannel_id, count(*) as captures,
      count(*) filter (where sold_in_window) as sales,
      count(*) filter (where not sold_in_window and client_created_at > now() - interval '14 days') as maturing,
      (percentile_cont(0.5) within group (order by
        (sold_at at time zone 'America/La_Paz')::date - (client_created_at at time zone 'America/La_Paz')::date)
        filter (where sold_in_window))::numeric as median_days_to_sale
    from caps group by branch_id, strategy_id, channel_id, subchannel_id
  ), keys as (
    select branch_id, strategy_id, channel_id, subchannel_id from tasks
    union
    select branch_id, strategy_id, channel_id, subchannel_id from captures
  ), usage as (
    select branch_id, strategy_id, channel_id, subchannel_id, max(work_date) as last_used,
      count(*) filter (where work_date >= p_to - 13) as uses_recent,
      count(*) filter (where work_date between p_to - 27 and p_to - 14) as uses_previous
    from scoped where work_date <= p_to
    group by branch_id, strategy_id, channel_id, subchannel_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'branch_id', k.branch_id, 'branch_name', b.name, 'strategy', s.name,
    'channel_id', k.channel_id, 'channel', ch.name, 'subchannel_id', k.subchannel_id, 'subchannel', sc.name,
    'tasks', coalesce(t.tasks, 0), 'person_shifts', coalesce(t.person_shifts, 0), 'goal', t.goal, 'result', t.result,
    'captures', coalesce(c.captures, 0), 'sales', coalesce(c.sales, 0), 'maturing', coalesce(c.maturing, 0),
    'median_days_to_sale', c.median_days_to_sale, 'last_used', u.last_used,
    'uses_recent', coalesce(u.uses_recent, 0), 'uses_previous', coalesce(u.uses_previous, 0)
  ) order by b.name, s.name, ch.name, sc.name), '[]'::jsonb) into v_rows
  from keys k
  join public.branches b on b.id = k.branch_id
  join public.org_strategies s on s.id = k.strategy_id
  join public.org_channels ch on ch.id = k.channel_id
  left join public.org_subchannels sc on sc.id = k.subchannel_id
  left join tasks t on t.branch_id = k.branch_id and t.strategy_id = k.strategy_id
    and t.channel_id = k.channel_id and t.subchannel_id is not distinct from k.subchannel_id
  left join captures c on c.branch_id = k.branch_id and c.strategy_id = k.strategy_id
    and c.channel_id = k.channel_id and c.subchannel_id is not distinct from k.subchannel_id
  left join usage u on u.branch_id = k.branch_id and u.strategy_id = k.strategy_id
    and u.channel_id = k.channel_id and u.subchannel_id is not distinct from k.subchannel_id;

  return jsonb_build_object('since', v_since, 'mature_from', v_since + 30, 'mature', v_today >= v_since + 30,
    'from', v_from, 'to', p_to, 'rows', v_rows);
end;
$$;
revoke all on function public.channel_performance(date, date, smallint) from public, anon;
grant execute on function public.channel_performance(date, date, smallint) to authenticated;
