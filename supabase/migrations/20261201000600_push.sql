-- Spec 044: suscripciones y lecturas compartidas de alertas.
-- Deshacer: recrear data_quality_alerts y channel_performance con sus cuerpos completos de
-- 20261201000400_capture_task.sql y 20261201000500_channel_performance.sql, respectivamente;
-- después ejecutar:
-- drop function public.push_targets(), public.push_subscribe(jsonb), public.push_unsubscribe(text);
-- drop function public._alert_branches(uuid), public._data_quality_rows(date,date,smallint[]),
--   public._channel_performance_rows(date,date,smallint[]);
-- drop table public.push_subscriptions;

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_sent_at timestamptz
);
alter table public.push_subscriptions enable row level security;

create or replace function public.push_subscribe(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.app_is_active() is not true or public.app_role() not in
    ('branch_manager', 'field_supervisor', 'sales_lead', 'general_manager', 'admin') then
    raise exception 'forbidden';
  end if;
  if coalesce(p ->> 'endpoint', '') not like 'https://%'
    or nullif(trim(p #>> '{keys,p256dh}'), '') is null
    or nullif(trim(p #>> '{keys,auth}'), '') is null then
    raise exception 'invalid_input' using detail = 'subscription';
  end if;
  insert into public.push_subscriptions(profile_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p ->> 'endpoint', p #>> '{keys,p256dh}', p #>> '{keys,auth}', p ->> 'user_agent')
  on conflict (endpoint) do update set profile_id = excluded.profile_id,
    p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent;
end;
$$;
create or replace function public.push_unsubscribe(p_endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and profile_id = auth.uid();
$$;
revoke all on function public.push_subscribe(jsonb), public.push_unsubscribe(text) from public, anon;
grant execute on function public.push_subscribe(jsonb), public.push_unsubscribe(text) to authenticated;

create or replace function public._alert_branches(p_profile uuid) returns smallint[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(b.id order by b.id), '{}'::smallint[])
  from public.profiles p join public.branches b on (
    (p.role in ('branch_manager', 'field_supervisor') and b.id = p.branch_id)
    or (p.role = 'sales_lead' and exists (select 1 from public.profile_branches pb
      where pb.profile_id = p.id and pb.branch_id = b.id))
    or (p.role in ('general_manager', 'admin') and b.active)
  ) where p.id = p_profile and p.active;
$$;

create or replace function public._data_quality_rows(p_from date, p_to date, p_branches smallint[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'America/La_Paz')::date;
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'branch_id', b.id, 'branch_name', b.name,
      'manual_sales', (select coalesce(sum(d.units), 0) from public.daily_sales d
        where d.branch_id = b.id and d.day between p_from and p_to),
      'marked_sales', (select count(*) from public.prospects p
        where p.branch_id = b.id and p.status = 'active'
          and (p.sold_at at time zone 'America/La_Paz')::date between p_from and p_to),
      'tasks_with_goal', t.total, 'tasks_with_result', t.reported,
      'without_task', coalesce((
        select jsonb_agg(jsonb_build_object('profile_id', x.created_by, 'name', x.full_name, 'captures', x.captures)
          order by x.captures desc, x.full_name, x.created_by)
        from (
          select p.created_by, pr.full_name, count(*) as captures
          from public.prospects p join public.profiles pr on pr.id = p.created_by
          where p.branch_id = b.id and p.status = 'active' and p.assignment_id is null
            and (p.client_created_at at time zone 'America/La_Paz')::date between p_from and p_to
            and (p.client_created_at at time zone 'America/La_Paz')::date >= public.capture_task_since()
          group by p.created_by, pr.full_name
        ) x
      ), '[]'::jsonb)
    ) order by b.name, b.id)
    from public.branches b
    cross join lateral (
      select count(*) as total, count(*) filter (where a.result is not null) as reported
      from public.org_assignments a where a.branch_id = b.id and a.goal is not null
        and a.work_date between p_from and p_to and a.work_date < v_today
    ) t
    where b.active and b.id = any(p_branches)
  ), '[]'::jsonb);
end;
$$;
create or replace function public._channel_performance_rows(p_from date, p_to date, p_branches smallint[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_since date := public.capture_task_since();
  v_from date := greatest(p_from, v_since);
  v_today date := (now() at time zone 'America/La_Paz')::date;
  v_rows jsonb;
begin
  with scoped as (
    select a.* from public.org_assignments a
    where a.branch_id = any(p_branches)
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
create or replace function public.data_quality_alerts(p_from date, p_to date, p_branch smallint default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_branch smallint;
  v_today date := (now() at time zone 'America/La_Paz')::date;
begin
  if not public.app_is_active() or not public.is_manager() then raise exception 'forbidden'; end if;
  v_branch := public.scoped_branch(p_branch);
  return public._data_quality_rows(p_from, p_to, array(
    select b.id from public.branches b where b.active and (v_branch is null or b.id = v_branch)
  ));
end;
$$;
revoke all on function public.data_quality_alerts(date, date, smallint) from public, anon;
grant execute on function public.data_quality_alerts(date, date, smallint) to authenticated;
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

  return public._channel_performance_rows(p_from, p_to, array(
    select b.id from public.branches b where (v_branch is null or b.id = v_branch)
      and (public.manages_branch(b.id) or b.id = v_branch)
  ));
end;
$$;
revoke all on function public.channel_performance(date, date, smallint) from public, anon;
grant execute on function public.channel_performance(date, date, smallint) to authenticated;

create or replace function public.push_targets() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth, 'created_at', s.created_at,
    'profile_id', s.profile_id, 'branches', public._alert_branches(s.profile_id),
    'branch_names', (select coalesce(jsonb_agg(b.name order by b.id), '[]'::jsonb)
      from public.branches b where b.id = any(public._alert_branches(s.profile_id)))
  ) order by s.id), '[]'::jsonb)
  from public.push_subscriptions s join public.profiles p on p.id = s.profile_id
  where p.active and p.role in ('branch_manager', 'field_supervisor', 'sales_lead', 'general_manager', 'admin');
$$;
revoke all on function public._alert_branches(uuid), public._data_quality_rows(date,date,smallint[]),
  public._channel_performance_rows(date,date,smallint[]), public.push_targets() from public, anon, authenticated;
grant execute on function public._alert_branches(uuid), public._data_quality_rows(date,date,smallint[]),
  public._channel_performance_rows(date,date,smallint[]), public.push_targets() to service_role;
