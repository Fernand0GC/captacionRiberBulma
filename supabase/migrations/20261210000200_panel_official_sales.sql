-- Spec 060: official loaded sales and multi-branch dashboard scope.
create or replace function public.scoped_branches(p_requested smallint) returns smallint[]
language plpgsql stable security definer set search_path = ''
as $function$
declare
  v smallint[];
begin
  case public.app_role()
    when 'branch_manager' then
      if p_requested is not null and p_requested <> public.app_branch() then raise exception 'forbidden'; end if;
      return array[public.app_branch()];
    when 'sales_lead' then
      if p_requested is null then
        select array_agg(pb.branch_id order by pb.branch_id) into v
        from public.profile_branches pb where pb.profile_id = auth.uid();
        if v is null then raise exception 'forbidden'; end if;
        return v;
      end if;
      if not public.manages_branch(p_requested) then raise exception 'forbidden'; end if;
      return array[p_requested];
    else
      return case when p_requested is null then null else array[p_requested] end;
  end case;
end;
$function$;
revoke execute on function public.scoped_branches(smallint) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.dashboard_metrics(f jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  tz constant text := 'America/La_Paz';
  v_branches smallint[];
  v_from date;
  v_to date;
  v_start timestamptz;
  v_end timestamptz;
begin
  if not public.app_is_active() or not public.is_manager() then raise exception 'forbidden'; end if;
  v_branches := public.scoped_branches(nullif(f ->> 'branch_id', '')::smallint);
  v_from := coalesce(nullif(f ->> 'from', '')::date, (now() at time zone tz)::date);
  v_to := coalesce(nullif(f ->> 'to', '')::date, v_from);
  if v_to < v_from or v_to - v_from > 366 then raise exception 'invalid_input' using detail = 'to'; end if;
  v_start := v_from::timestamp at time zone tz;
  v_end := (v_to + 1)::timestamp at time zone tz;

  return (
    with caps as (
      select p.* from public.prospects p
      where p.status = 'active' and (v_branches is null or p.branch_id = any(v_branches))
        and p.client_created_at >= v_start and p.client_created_at < v_end
    ),
    contacts as (
      select fu.*, p.branch_id from public.followups fu join public.prospects p on p.id = fu.prospect_id
      where p.status = 'active' and (v_branches is null or p.branch_id = any(v_branches))
        and fu.contacted_at >= v_start and fu.contacted_at < v_end
    ),
    moves as (
      select e.*, p.branch_id from public.stage_events e join public.prospects p on p.id = e.prospect_id
      where p.status = 'active' and (v_branches is null or p.branch_id = any(v_branches))
        and e.created_at >= v_start and e.created_at < v_end
    )
    select jsonb_build_object(
      'kpis', jsonb_build_object(
        'captures', (select count(*) from caps),
        'contacts', (select count(*) from contacts),
        'effective', (select count(*) from contacts where effective),
        'potential', (select count(distinct prospect_id) from moves where to_stage = 'interested'),
        'sales', (select count(distinct prospect_id) from moves where to_stage = 'sale'),
        'sales_loaded', (select coalesce(sum(d.units), 0) from public.daily_sales d
                         where d.day between v_from and v_to and (v_branches is null or d.branch_id = any(v_branches))),
        'visits', (select count(*) from public.prospects p where p.status = 'active' and (v_branches is null or p.branch_id = any(v_branches))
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
      'by_branch', case when v_branches is null or cardinality(v_branches) > 1 then coalesce((
        select jsonb_agg(jsonb_build_object('name', b.name, 'captures',
                 (select count(*) from caps c where c.branch_id = b.id),
                 'sales_loaded', (select coalesce(sum(d.units), 0) from public.daily_sales d
                   where d.branch_id = b.id and d.day between v_from and v_to),
                 'sales', (select count(distinct m.prospect_id) from moves m where m.branch_id = b.id and m.to_stage = 'sale'))
               order by b.id)
        from public.branches b where b.active and (v_branches is null or b.id = any(v_branches))
      ), '[]'::jsonb) else null end
    )
  );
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
  v_branches smallint[];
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
  v_branches := public.scoped_branches(nullif(f ->> 'branch_id', '')::smallint);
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
      and (v_branches is null or p.branch_id = any(v_branches))
      and (v_origin = 'all' or p.referrer_id is not null)
      and (v_referrer is null or p.referrer_id = v_referrer)
      and p.client_created_at >= v_start and p.client_created_at < v_end
  ),
  new_ as (select * from new_all where v_person is null or created_by = v_person),
  week as (
    select count(*) as n from public.prospects p
    where p.status = 'active'
      and (v_branches is null or p.branch_id = any(v_branches))
      and (v_origin = 'all' or p.referrer_id is not null)
      and (v_referrer is null or p.referrer_id = v_referrer)
      and (v_person is null or p.created_by = v_person)
      and p.client_created_at >= ((v_to - 6)::timestamp at time zone tz) and p.client_created_at < v_end
  ),
  contacts_all as (
    select fu.prospect_id, fu.effective, fu.actor_id from public.followups fu
    join public.prospects p on p.id = fu.prospect_id
    where p.status = 'active'
      and (v_branches is null or p.branch_id = any(v_branches))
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
        and (v_branches is null or p.branch_id = any(v_branches))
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
        and (v_branches is null or p.branch_id = any(v_branches))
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

CREATE OR REPLACE FUNCTION public.goals_for_day(p_branch smallint DEFAULT NULL::smallint, p_day date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_day date := coalesce(p_day, (now() at time zone 'America/La_Paz')::date);
  v_branches smallint[];
begin
  if not public.app_is_active() or not public.is_manager() then raise exception 'forbidden'; end if;
  v_branches := public.scoped_branches(p_branch);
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
      where b.active and (v_branches is null or b.id = any(v_branches))
    )
    select jsonb_build_object(
      'day', v_day,
      'adjusted', coalesce(bool_or(adjusted), false),
      'note', (select string_agg(note, ' · ') from eff where note is not null),
      'captures_from_plan', coalesce(bool_or(from_plan), false),
      'goals', jsonb_build_object('captures', sum(captures), 'contacts', sum(contacts), 'potential', sum(potential), 'sales', sum(sales), 'shares', sum(plan_shares)),
      'actuals', (case when v_branches is null then public.day_actuals(null, v_day)
                   else (select jsonb_object_agg(a.key, a.total) from (
                     select x.key, sum(x.value::numeric) as total
                     from unnest(v_branches) b(branch_id)
                     cross join lateral jsonb_each_text(public.day_actuals(b.branch_id, v_day)) x
                     group by x.key
                   ) a) end) || jsonb_build_object('shares', coalesce(sum(plan_share_done), 0))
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

CREATE OR REPLACE FUNCTION public.data_quality_alerts(p_from date, p_to date, p_branch smallint DEFAULT NULL::smallint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_branches smallint[];
  v_today date := (now() at time zone 'America/La_Paz')::date;
begin
  if not public.app_is_active() or not public.is_manager() then raise exception 'forbidden'; end if;
  v_branches := public.scoped_branches(p_branch);
  return public._data_quality_rows(p_from, p_to, array(
    select b.id from public.branches b where b.active and (v_branches is null or b.id = any(v_branches))
  ));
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
  v_branches smallint[];
  v_rows jsonb;
begin
  if public.app_is_active() is not true then raise exception 'forbidden'; end if;
  if public.app_role() = 'field_supervisor' then
    v_branch := public.app_branch();
    if v_branch is null or (p_branch is not null and p_branch <> v_branch) then raise exception 'forbidden'; end if;
    v_branches := array[v_branch];
  elsif public.is_manager() then
    v_branches := public.scoped_branches(p_branch);
  else
    raise exception 'forbidden';
  end if;
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'invalid_input' using detail = 'range';
  end if;

  return public._channel_performance_rows(p_from, p_to, array(
    select b.id from public.branches b where (v_branches is null or b.id = any(v_branches))
      and (public.manages_branch(b.id) or b.id = v_branch)
  ));
end;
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
  v_branches smallint[];
begin
  if not public.app_is_active() or not public.is_manager() then raise exception 'forbidden'; end if;
  v_branches := public.scoped_branches(p_branch);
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
    where b.active and (v_branches is null or b.id = any(v_branches))
  ), '[]'::jsonb);
end;
$function$
;

-- CREATE OR REPLACE preserves existing privileges.
grant execute on function public.dashboard_metrics(jsonb), public.daily_report(jsonb),
  public.goals_for_day(smallint, date), public.data_quality_alerts(date, date, smallint),
  public.channel_performance(date, date, smallint), public.monthly_goals_progress(date, smallint)
  to authenticated;

create or replace function public.daily_sales_by_channel(p_from date, p_to date, p_branch smallint default null)
returns jsonb language plpgsql stable security definer set search_path = ''
as $function$
declare
  v_branches smallint[];
  v_since constant date := date '2026-12-10';
  v_from date := greatest(p_from, v_since);
begin
  if not public.app_is_active() or not public.is_manager() then raise exception 'forbidden'; end if;
  v_branches := public.scoped_branches(p_branch);
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'invalid_input' using detail = 'range';
  end if;
  return (
    with sales as (
      select coalesce(sum(d.units), 0) as total from public.daily_sales d
      where d.day between v_from and p_to and (v_branches is null or d.branch_id = any(v_branches))
    ), media as (
      select c.id, c.name, sum(d.units) as units
      from public.daily_sales_channels d join public.channels c on c.id = d.channel_id
      where d.day between v_from and p_to and (v_branches is null or d.branch_id = any(v_branches))
      group by c.id, c.name
    ), coverage as (
      select coalesce(sum(units), 0) as total from media
    )
    select jsonb_build_object('since', v_since, 'from', v_from, 'to', p_to,
      'total', s.total, 'with_channel', c.total, 'unknown', greatest(s.total - c.total, 0),
      'rows', (select coalesce(jsonb_agg(to_jsonb(m) order by m.units desc, m.name), '[]'::jsonb)
               from media m where m.units > 0))
    from sales s cross join coverage c
  );
end;
$function$;
revoke execute on function public.daily_sales_by_channel(date, date, smallint) from public, anon;
grant execute on function public.daily_sales_by_channel(date, date, smallint) to authenticated;
