CREATE OR REPLACE FUNCTION public._channel_performance_rows(p_from date, p_to date, p_branches smallint[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$
;

CREATE OR REPLACE FUNCTION public._data_quality_rows(p_from date, p_to date, p_branches smallint[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$
;

CREATE OR REPLACE FUNCTION public.channel_performance(p_from date, p_to date, p_branch smallint DEFAULT NULL::smallint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$
;

CREATE OR REPLACE FUNCTION public.daily_report(f jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  tz constant text := 'America/La_Paz';
  max_rows constant integer := 2000;
  v_branch smallint;
  v_from date;
  v_to date;
  v_origin text := coalesce(nullif(f ->> 'origin', ''), 'all');
  v_referrer smallint := nullif(f ->> 'referrer_id', '')::smallint;
  v_person_txt text := nullif(f ->> 'person_id', '');
  v_person uuid;
  v_lists boolean := coalesce(nullif(f ->> 'lists', '')::boolean, true);
  v_start timestamptz;
  v_end timestamptz;
  v_totals jsonb;
  v_people jsonb := '[]';
  v_new jsonb := '[]';
  v_followed jsonb := '[]';
  v_truncated boolean := false;
begin
  if not public.app_is_active() or not public.is_manager() then raise exception 'forbidden'; end if;
  v_branch := public.scoped_branch(nullif(f ->> 'branch_id', '')::smallint);
  v_from := coalesce(nullif(f ->> 'from', '')::date, (now() at time zone tz)::date);
  v_to := coalesce(nullif(f ->> 'to', '')::date, v_from);
  if v_to < v_from or v_to - v_from > 366 then raise exception 'invalid_input' using detail = 'to'; end if;
  if v_origin not in ('all', 'referred') then raise exception 'invalid_input' using detail = 'origin'; end if;
  if v_person_txt is not null then
    if v_person_txt !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'invalid_input' using detail = 'person_id';
    end if;
    v_person := v_person_txt::uuid;
  end if;
  -- Ventana en hora de Bolivia (research R3 de la 009).
  v_start := v_from::timestamp at time zone tz;
  v_end := (v_to + 1)::timestamp at time zone tz;

  -- Clientes que cuentan, en cada consulta: activos, del alcance y del origen elegido (FR-003, FR-004 de la 009).
  with new_all as (
    select p.id, p.created_by from public.prospects p
    where p.status = 'active'
      and (v_branch is null or p.branch_id = v_branch)
      and (v_origin = 'all' or p.referrer_id is not null)
      and (v_referrer is null or p.referrer_id = v_referrer)
      and p.client_created_at >= v_start and p.client_created_at < v_end
  ),
  new_ as (select * from new_all where v_person is null or created_by = v_person),
  week as (
    select count(*) as n from public.prospects p
    where p.status = 'active'
      and (v_branch is null or p.branch_id = v_branch)
      and (v_origin = 'all' or p.referrer_id is not null)
      and (v_referrer is null or p.referrer_id = v_referrer)
      and (v_person is null or p.created_by = v_person)
      and p.client_created_at >= ((v_to - 6)::timestamp at time zone tz) and p.client_created_at < v_end
  ),
  contacts_all as (
    select fu.prospect_id, fu.effective, fu.actor_id from public.followups fu
    join public.prospects p on p.id = fu.prospect_id
    where p.status = 'active'
      and (v_branch is null or p.branch_id = v_branch)
      and (v_origin = 'all' or p.referrer_id is not null)
      and (v_referrer is null or p.referrer_id = v_referrer)
      and fu.contacted_at >= v_start and fu.contacted_at < v_end
  ),
  contacts as (select * from contacts_all where v_person is null or actor_id = v_person),
  people as (
    select pr.id, pr.full_name as name
    from (select created_by as pid from new_all union select actor_id from contacts_all) x
    join public.profiles pr on pr.id = x.pid
  )
  select jsonb_build_object(
      'new', (select count(*) from new_),
      'new_people', (select count(distinct created_by) from new_),
      'week_new', (select n from week),
      'followed', (select count(distinct prospect_id) from contacts),
      'effective', (select count(distinct prospect_id) from contacts where effective),
      'contacts', (select count(*) from contacts)
    ),
    (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name, id), '[]') from people)
  into v_totals, v_people;

  if v_lists then
    -- Registros nuevos, por hora (FR-002 de la 009).
    select coalesce(jsonb_agg(x.j order by x.at, x.id), '[]'), count(*) > max_rows
      into v_new, v_truncated
    from (
      select p.client_created_at as at, p.id, jsonb_build_object(
        'id', p.id, 'registered_at', p.client_created_at, 'full_name', p.full_name, 'phone', p.phone_raw,
        'phone_norm', p.phone_norm,
        'channel', ch.name, 'channel_detail', p.channel_detail, 'referrer', r.name,
        'created_by', cb.full_name, 'assigned_to', asg.full_name, 'stage', p.stage, 'branch', b.name) as j
      from public.prospects p
      join public.branches b on b.id = p.branch_id
      join public.profiles cb on cb.id = p.created_by
      left join public.profiles asg on asg.id = p.assigned_to
      left join public.channels ch on ch.id = p.channel_id
      left join public.referrers r on r.id = p.referrer_id
      where p.status = 'active'
        and (v_branch is null or p.branch_id = v_branch)
        and (v_origin = 'all' or p.referrer_id is not null)
        and (v_referrer is null or p.referrer_id = v_referrer)
        and (v_person is null or p.created_by = v_person)
        and p.client_created_at >= v_start and p.client_created_at < v_end
      order by p.client_created_at, p.id
      limit max_rows + 1
    ) x;
    if v_truncated then v_new := v_new - max_rows; end if;

    -- Clientes con seguimiento: uno por fila, con sus contactos del período y el último. Con persona, solo los suyos.
    select coalesce(jsonb_agg(x.j order by x.at desc, x.id), '[]'), v_truncated or count(*) > max_rows
      into v_followed, v_truncated
    from (
      select c.last_at as at, p.id, jsonb_build_object(
        'id', p.id, 'full_name', p.full_name, 'phone', p.phone_raw, 'phone_norm', p.phone_norm,
        'contacts', c.contacts, 'effective', c.effective, 'last_at', c.last_at,
        'last_method', c.last_method, 'last_result', c.last_result, 'last_actor', ac.full_name,
        'registered_at', p.client_created_at, 'channel', ch.name, 'referrer', r.name,
        'stage', p.stage, 'branch', b.name) as j
      from (
        select fu.prospect_id, count(*) as contacts, bool_or(fu.effective) as effective,
               max(fu.contacted_at) as last_at,
               (array_agg(fu.method order by fu.contacted_at desc))[1] as last_method,
               (array_agg(fu.result order by fu.contacted_at desc))[1] as last_result,
               (array_agg(fu.actor_id order by fu.contacted_at desc))[1] as last_actor
        from public.followups fu
        where fu.contacted_at >= v_start and fu.contacted_at < v_end
          and (v_person is null or fu.actor_id = v_person)
        group by fu.prospect_id
      ) c
      join public.prospects p on p.id = c.prospect_id
      join public.branches b on b.id = p.branch_id
      join public.profiles ac on ac.id = c.last_actor
      left join public.channels ch on ch.id = p.channel_id
      left join public.referrers r on r.id = p.referrer_id
      where p.status = 'active'
        and (v_branch is null or p.branch_id = v_branch)
        and (v_origin = 'all' or p.referrer_id is not null)
        and (v_referrer is null or p.referrer_id = v_referrer)
      order by c.last_at desc, p.id
      limit max_rows + 1
    ) x;
    if jsonb_array_length(v_followed) > max_rows then v_followed := v_followed - max_rows; end if;
  end if;

  return jsonb_build_object('from', v_from, 'to', v_to, 'totals', v_totals, 'people', v_people,
    'new_rows', v_new, 'followed_rows', v_followed, 'truncated', v_truncated);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.dashboard_metrics(f jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  tz constant text := 'America/La_Paz';
  v_branch smallint;
  v_from date;
  v_to date;
  v_start timestamptz;
  v_end timestamptz;
begin
  if not public.app_is_active() or not public.is_manager() then raise exception 'forbidden'; end if;
  v_branch := public.scoped_branch(nullif(f ->> 'branch_id', '')::smallint);
  v_from := coalesce(nullif(f ->> 'from', '')::date, (now() at time zone tz)::date);
  v_to := coalesce(nullif(f ->> 'to', '')::date, v_from);
  if v_to < v_from or v_to - v_from > 366 then raise exception 'invalid_input' using detail = 'to'; end if;
  v_start := v_from::timestamp at time zone tz;
  v_end := (v_to + 1)::timestamp at time zone tz;

  return (
    with caps as (
      select p.* from public.prospects p
      where p.status = 'active' and (v_branch is null or p.branch_id = v_branch)
        and p.client_created_at >= v_start and p.client_created_at < v_end
    ),
    contacts as (
      select fu.*, p.branch_id from public.followups fu join public.prospects p on p.id = fu.prospect_id
      where p.status = 'active' and (v_branch is null or p.branch_id = v_branch)
        and fu.contacted_at >= v_start and fu.contacted_at < v_end
    ),
    moves as (
      select e.*, p.branch_id from public.stage_events e join public.prospects p on p.id = e.prospect_id
      where p.status = 'active' and (v_branch is null or p.branch_id = v_branch)
        and e.created_at >= v_start and e.created_at < v_end
    )
    select jsonb_build_object(
      'kpis', jsonb_build_object(
        'captures', (select count(*) from caps),
        'contacts', (select count(*) from contacts),
        'effective', (select count(*) from contacts where effective),
        'potential', (select count(distinct prospect_id) from moves where to_stage = 'interested'),
        'sales', (select count(distinct prospect_id) from moves where to_stage = 'sale'),
        'visits', (select count(*) from public.prospects p where p.status = 'active' and (v_branch is null or p.branch_id = v_branch)
                     and p.visit_at >= v_start and p.visit_at < v_end),
        'captures_sold', (select count(*) from caps where stage = 'sale'),
        'unassigned', (select count(*) from caps where assigned_to is null and stage not in ('sale', 'lost'))
      ),
      'funnel', (select jsonb_object_agg(s, coalesce((select count(*) from caps c where c.stage::text = s), 0))
                 from unnest(array['capture', 'recapture', 'followup', 'interested', 'sale', 'lost']) s),
      'by_day', coalesce((
        select jsonb_agg(jsonb_build_object('day', d::date, 'n',
               (select count(*) from caps c where (c.client_created_at at time zone tz)::date = d::date)) order by d)
        from generate_series(v_from, v_to, interval '1 day') d
      ), '[]'::jsonb),
      'by_channel', coalesce((
        select jsonb_agg(jsonb_build_object('name', x.name, 'n', x.n) order by x.n desc, x.name)
        from (select coalesce(ch.name, 'Sin canal') as name, count(*) as n
              from caps c left join public.channels ch on ch.id = c.channel_id group by ch.name) x
      ), '[]'::jsonb),
      'by_author', coalesce((
        select jsonb_agg(jsonb_build_object('name', x.full_name, 'role', x.role, 'captures', x.captures,
                                            'contacted', x.contacted, 'sales', x.sales) order by x.captures desc, x.full_name)
        from (select a.full_name, a.role, count(*) as captures,
                     count(*) filter (where c.stage not in ('capture', 'lost') or exists
                        (select 1 from public.followups fu where fu.prospect_id = c.id and fu.effective)) as contacted,
                     count(*) filter (where c.stage = 'sale') as sales
              from caps c join public.profiles a on a.id = c.created_by group by a.full_name, a.role) x
      ), '[]'::jsonb),
      'by_agent', coalesce((
        select jsonb_agg(jsonb_build_object('name', x.full_name, 'role', x.role, 'contacts', x.contacts,
                                            'effective', x.effective, 'visits', x.visits, 'sales', x.sales) order by x.contacts desc, x.full_name)
        from (select a.full_name, a.role, count(*) as contacts,
                     count(*) filter (where k.effective) as effective,
                     count(*) filter (where k.result = 'visit_store') as visits,
                     count(*) filter (where k.result = 'sold') as sales
              from contacts k join public.profiles a on a.id = k.actor_id group by a.full_name, a.role) x
      ), '[]'::jsonb),
      'by_branch', case when v_branch is null then coalesce((
        select jsonb_agg(jsonb_build_object('name', b.name, 'captures',
                 (select count(*) from caps c where c.branch_id = b.id),
                 'sales', (select count(distinct m.prospect_id) from moves m where m.branch_id = b.id and m.to_stage = 'sale'))
               order by b.id)
        from public.branches b where b.active
      ), '[]'::jsonb) else null end
    )
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.data_quality_alerts(p_from date, p_to date, p_branch smallint DEFAULT NULL::smallint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$
;

CREATE OR REPLACE FUNCTION public.goals_for_day(p_branch smallint DEFAULT NULL::smallint, p_day date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_day date := coalesce(p_day, (now() at time zone 'America/La_Paz')::date);
  v_branch smallint := p_branch;
begin
  if not public.app_is_active() or not public.is_manager() then raise exception 'forbidden'; end if;
  v_branch := public.scoped_branch(p_branch);
  return (
    with eff as (
      select b.id as branch_id,
             coalesce(o.branch_id is not null, false) as adjusted,
             coalesce(p.plan_captures, case when o.branch_id is not null then o.captures else g.captures end) as captures,
             p.plan_captures,
             p.plan_captures is not null as from_plan,
             case when p.plan_captures is not null then p.plan_result
                  else (public.day_actuals(b.id, v_day) ->> 'captures')::int end as captures_done,
             p.plan_shares,
             p.plan_share_done,
             case when o.branch_id is not null then o.contacts else g.contacts end as contacts,
             case when o.branch_id is not null then o.potential else g.potential end as potential,
             case when o.branch_id is not null then o.sales else g.sales end as sales,
             o.note
      from public.branches b
      left join public.daily_goal_base g on g.branch_id = b.id
      left join public.daily_goal_overrides o on o.branch_id = b.id and o.day = v_day
      left join lateral (
        select sum(a.goal) filter (where a.goal is not null) as plan_captures,
               coalesce(sum(a.result) filter (where a.goal is not null), 0) as plan_result,
               sum(a.share_goal) filter (where a.share_goal is not null) as plan_shares,
               coalesce(sum(a.share_result), 0) as plan_share_done
        from public.org_assignments a
        where a.branch_id = b.id and a.work_date = v_day
      ) p on true
      where b.active and (v_branch is null or b.id = v_branch)
    )
    select jsonb_build_object(
      'day', v_day,
      'adjusted', coalesce(bool_or(adjusted), false),
      'note', (select string_agg(note, ' · ') from eff where note is not null),
      'captures_from_plan', coalesce(bool_or(from_plan), false),
      'goals', jsonb_build_object('captures', sum(captures), 'contacts', sum(contacts), 'potential', sum(potential), 'sales', sum(sales), 'shares', sum(plan_shares)),
      'actuals', public.day_actuals(v_branch, v_day) || jsonb_build_object('shares', coalesce(sum(plan_share_done), 0))
                 || jsonb_build_object('captures', coalesce(sum(captures_done), 0))
                 || jsonb_build_object('sales', (select coalesce(sum(d.units), 0) from public.daily_sales d
                    where d.day = v_day and d.branch_id in (select branch_id from eff))),
      'by_channel', (
        select coalesce(jsonb_agg(to_jsonb(ch) order by ch.goal desc, ch.channel), '[]'::jsonb)
        from (
          select c.name as channel,
                 coalesce(sum(a.goal), 0) as goal,
                 coalesce(sum(a.result), 0) as result,
                 coalesce(sum(a.share_goal), 0) as share_goal,
                 coalesce(sum(a.share_result), 0) as share_result
          from public.org_assignments a
          join public.org_channels c on c.id = a.channel_id
          where a.work_date = v_day and a.branch_id in (select branch_id from eff)
          group by c.name
          having bool_or(a.goal is not null or a.share_goal is not null)
        ) ch
      )
    ) from eff
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.manages_branch(b smallint)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.app_is_active() and (
    public.is_global()
    or (public.app_role() = 'branch_manager' and public.app_branch() = b)
    or (public.app_role() = 'sales_lead'
        and exists (select 1 from public.profile_branches pb where pb.profile_id = auth.uid() and pb.branch_id = b))
  )
$function$
;

CREATE OR REPLACE FUNCTION public.monthly_goals_progress(p_month date, p_branch smallint DEFAULT NULL::smallint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  tz constant text := 'America/La_Paz';
  v_month date := date_trunc('month', p_month)::date;
  v_today date := (now() at time zone tz)::date;
  v_days_left integer;
  v_branch smallint := p_branch;
begin
  if not public.app_is_active() or not public.is_manager() then raise exception 'forbidden'; end if;
  v_branch := public.scoped_branch(p_branch);
  v_days_left := case
    when v_today < v_month then (v_month + interval '1 month')::date - v_month
    when v_today >= (v_month + interval '1 month')::date then 0
    else (v_month + interval '1 month')::date - v_today end;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'branch_id', b.id, 'branch_name', b.name, 'line', l.line, 'goal', mg.units,
      'sales', s.credit + s.cash, 'sales_credit', s.credit, 'sales_cash', s.cash,
      'system_sales', system_sales.n, 'remaining', greatest(coalesce(mg.units, 0) - (s.credit + s.cash), 0), 'days_left', v_days_left,
      'daily_target', case when v_days_left > 0 and mg.units is not null then ceil(greatest(mg.units - (s.credit + s.cash), 0)::numeric / v_days_left) end
    ) order by b.id, l.line)
    from public.branches b
    cross join (select unnest(enum_range(null::public.product_line)) as line) l
    left join public.monthly_goals mg on mg.branch_id = b.id and mg.line = l.line and mg.month = v_month
    cross join lateral (
      select count(distinct e.prospect_id) as n
      from public.stage_events e
      join public.prospects p on p.id = e.prospect_id
      join public.products pr on pr.id = p.product_id
      where e.to_stage = 'sale' and p.status = 'active' and p.branch_id = b.id and pr.line = l.line
        and e.created_at >= (v_month::timestamp at time zone tz)
        and e.created_at < ((v_month + interval '1 month')::timestamp at time zone tz)
    ) system_sales
    cross join lateral (
      select coalesce(sum(d.units) filter (where d.payment = 'credit'), 0) as credit,
             coalesce(sum(d.units) filter (where d.payment = 'cash'), 0) as cash
      from public.daily_sales d
      where d.branch_id = b.id and d.line = l.line
        and d.day >= v_month and d.day < (v_month + interval '1 month')::date
    ) s
    where b.active and (v_branch is null or b.id = v_branch)
  ), '[]'::jsonb);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.scoped_branch(p_requested smallint)
 RETURNS smallint
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v smallint;
begin
  case public.app_role()
    when 'branch_manager' then
      if p_requested is not null and p_requested <> public.app_branch() then raise exception 'forbidden'; end if;
      return public.app_branch();
    when 'sales_lead' then
      if p_requested is null then
        select min(pb.branch_id) into v from public.profile_branches pb where pb.profile_id = auth.uid();
        if v is null then raise exception 'forbidden'; end if;
        return v;
      end if;
      if not public.manages_branch(p_requested) then raise exception 'forbidden'; end if;
      return p_requested;
    else
      return p_requested;
  end case;
end;
$function$
;
