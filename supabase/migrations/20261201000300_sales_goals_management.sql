-- Spec 041 paso 3: metas de ventas por gerencia y avance con ventas cargadas a mano.
-- Deshacer: recrear goals_for_day, set_daily_base, set_daily_override y set_monthly_goal
-- con specs/041-ventas-manuales/codex/vigentes-paso-3.sql (terminando cada cuerpo con punto y coma).
-- Recrear daily_sales_get desde 20261201000200_daily_sales.sql y después ejecutar:
-- drop function public._sets_sales_goals();

create or replace function public._sets_sales_goals() returns boolean
language sql stable security definer set search_path = ''
as $function$
  select public.app_is_active() and public.app_role() in ('sales_lead', 'general_manager', 'admin');
$function$;
revoke execute on function public._sets_sales_goals() from public, anon, authenticated;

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
$function$;


CREATE OR REPLACE FUNCTION public.set_daily_base(p_branch smallint, g jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.manages_branch(p_branch) then raise exception 'forbidden'; end if;
  insert into public.daily_goal_base as t (branch_id, captures, contacts, potential, sales, updated_by)
  values (p_branch, public._goal_int(g, 'captures'), public._goal_int(g, 'contacts'), public._goal_int(g, 'potential'),
          case when public._sets_sales_goals() then public._goal_int(g, 'sales')
               else (select sales from public.daily_goal_base where branch_id = p_branch) end, auth.uid())
  on conflict (branch_id) do update set captures = excluded.captures, contacts = excluded.contacts,
    potential = excluded.potential, sales = excluded.sales, updated_by = excluded.updated_by, updated_at = now();
end;
$function$;


CREATE OR REPLACE FUNCTION public.set_daily_override(p_branch smallint, p_day date, g jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.manages_branch(p_branch) then raise exception 'forbidden'; end if;
  if p_day < (now() at time zone 'America/La_Paz')::date - 7 then raise exception 'invalid_input' using detail = 'day'; end if;
  if g is null then
    if not public._sets_sales_goals() and exists (
      select 1 from public.daily_goal_overrides o
      where o.branch_id = p_branch and o.day = p_day
        and o.sales is distinct from (select sales from public.daily_goal_base where branch_id = p_branch)
    ) then raise exception 'forbidden'; end if;
    delete from public.daily_goal_overrides where branch_id = p_branch and day = p_day;
    return;
  end if;
  insert into public.daily_goal_overrides as t (branch_id, day, captures, contacts, potential, sales, note, updated_by)
  values (p_branch, p_day, public._goal_int(g, 'captures'), public._goal_int(g, 'contacts'), public._goal_int(g, 'potential'),
          case when public._sets_sales_goals() then public._goal_int(g, 'sales')
               else (select case when o.branch_id is not null then o.sales else b.sales end
                     from (select p_branch as branch_id) requested
                     left join public.daily_goal_base b on b.branch_id = requested.branch_id
                     left join public.daily_goal_overrides o on o.branch_id = requested.branch_id and o.day = p_day)
          end, nullif(trim(g ->> 'note'), ''), auth.uid())
  on conflict (branch_id, day) do update set captures = excluded.captures, contacts = excluded.contacts,
    potential = excluded.potential, sales = excluded.sales, note = excluded.note, updated_by = excluded.updated_by, updated_at = now();
end;
$function$;


CREATE OR REPLACE FUNCTION public.set_monthly_goal(p_branch smallint, p_line product_line, p_month date, p_units integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.manages_branch(p_branch) or not public._sets_sales_goals() then raise exception 'forbidden'; end if;
  if p_units is null then
    delete from public.monthly_goals where branch_id = p_branch and line = p_line and month = date_trunc('month', p_month)::date;
    return;
  end if;
  if p_units < 0 then raise exception 'invalid_input' using detail = 'units'; end if;
  insert into public.monthly_goals as t (branch_id, line, month, units, updated_by)
  values (p_branch, p_line, date_trunc('month', p_month)::date, p_units, auth.uid())
  on conflict (branch_id, line, month) do update set units = excluded.units, updated_by = excluded.updated_by, updated_at = now();
end;
$function$;

revoke execute on function public.goals_for_day(smallint, date),
  public.set_daily_base(smallint, jsonb), public.set_daily_override(smallint, date, jsonb),
  public.set_monthly_goal(smallint, public.product_line, date, integer) from public, anon;
grant execute on function public.goals_for_day(smallint, date),
  public.set_daily_base(smallint, jsonb), public.set_daily_override(smallint, date, jsonb),
  public.set_monthly_goal(smallint, public.product_line, date, integer) to authenticated;

create or replace function public.daily_sales_get(p_branch smallint, p_day date) returns jsonb
language plpgsql stable security definer set search_path = ''
as $function$
declare
  v_shifts jsonb := '{}'::jsonb;
  v_shift text;
  v_units jsonb;
  v_total bigint;
  v_full_day boolean;
  v_created record;
  v_updated record;
  v_month jsonb;
begin
  if public._daily_sales_access(p_branch) is not true then raise exception 'forbidden'; end if;
  foreach v_shift in array array['morning', 'afternoon'] loop
    select d.created_at, p.full_name into v_created
    from public.daily_sales d join public.profiles p on p.id = d.created_by
    where d.branch_id = p_branch and d.day = p_day and d.shift = v_shift
    order by d.created_at, d.line, d.payment limit 1;
    if not found then
      v_shifts := v_shifts || jsonb_build_object(v_shift, null);
      continue;
    end if;
    select d.updated_at, p.full_name into v_updated
    from public.daily_sales d join public.profiles p on p.id = d.updated_by
    where d.branch_id = p_branch and d.day = p_day and d.shift = v_shift
    order by d.updated_at desc, d.line, d.payment limit 1;

    select jsonb_object_agg(l.line || '_' || p.payment, coalesce(d.units, 0)), sum(coalesce(d.units, 0)), bool_or(d.full_day)
      into v_units, v_total, v_full_day
    from (values ('phones'), ('appliances'), ('small_appliances')) l(line)
    cross join (values ('credit'), ('cash')) p(payment)
    left join public.daily_sales d on d.branch_id = p_branch and d.day = p_day and d.shift = v_shift
      and d.line = l.line::public.product_line and d.payment = p.payment;
    v_shifts := v_shifts || jsonb_build_object(v_shift, jsonb_build_object(
      'units', v_units, 'total', v_total, 'full_day', v_full_day,
      'created_by_name', v_created.full_name, 'created_at', v_created.created_at,
      'updated_by_name', v_updated.full_name, 'updated_at', v_updated.updated_at
    ));
  end loop;

  select jsonb_object_agg(l.line, jsonb_build_object('credit', s.credit, 'cash', s.cash)) into v_month
  from (values ('phones'), ('appliances'), ('small_appliances')) l(line)
  cross join lateral (
    select coalesce(sum(d.units) filter (where d.payment = 'credit'), 0) as credit,
           coalesce(sum(d.units) filter (where d.payment = 'cash'), 0) as cash
    from public.daily_sales d
    where d.branch_id = p_branch and d.line = l.line::public.product_line
      and d.day between date_trunc('month', p_day)::date and p_day
  ) s;
  return jsonb_build_object('day', p_day, 'branch_id', p_branch,
    'day_goal', (select case when o.branch_id is not null then o.sales else g.sales end
                 from (select p_branch as branch_id) requested
                 left join public.daily_goal_base g on g.branch_id = requested.branch_id
                 left join public.daily_goal_overrides o on o.branch_id = requested.branch_id and o.day = p_day),
    'can_edit', public._daily_sales_can_edit(p_branch, p_day), 'shifts', v_shifts, 'month', v_month);
end;
$function$;
revoke execute on function public.daily_sales_get(smallint, date) from public, anon;
grant execute on function public.daily_sales_get(smallint, date) to authenticated;
