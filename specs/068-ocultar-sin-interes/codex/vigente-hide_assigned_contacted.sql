CREATE OR REPLACE FUNCTION public.hide_assigned_contacted(f jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  tz constant text := 'America/La_Paz';
  v_branch smallint;
  v_from date;
  v_to date;
  v_actor uuid := nullif(f ->> 'actor_id', '')::uuid;
  v_ids uuid[];
  v_n int;
begin
  if not public.app_is_active() or not public.is_branch_lead() then raise exception 'forbidden'; end if;
  v_branch := public.scoped_branch(nullif(f ->> 'branch_id', '')::smallint);
  if v_actor is null then raise exception 'invalid_input' using detail = 'actor_id'; end if;
  v_from := coalesce(nullif(f ->> 'from', '')::date, (now() at time zone tz)::date);
  v_to := coalesce(nullif(f ->> 'to', '')::date, v_from);
  if v_to < v_from or v_to - v_from > 366 then raise exception 'invalid_input' using detail = 'to'; end if;

  with asg as (
    select distinct on (ae.prospect_id) ae.prospect_id, ae.created_at as assigned_at
    from public.assignment_events ae
    join public.prospects p on p.id = ae.prospect_id
    where ae.to_user = v_actor and p.status = 'active'
      and (v_branch is null or p.branch_id = v_branch)
      and ae.created_at >= (v_from::timestamp at time zone tz)
      and ae.created_at < ((v_to + 1)::timestamp at time zone tz)
    order by ae.prospect_id, ae.created_at
  )
  select coalesce(array_agg(a.prospect_id), '{}') into v_ids
  from asg a
  where exists (select 1 from public.followups fu
                where fu.prospect_id = a.prospect_id and fu.actor_id = v_actor and fu.contacted_at >= a.assigned_at)
    and not exists (select 1 from public.assigned_hidden h where h.prospect_id = a.prospect_id and h.agent_id = v_actor);

  if cardinality(v_ids) = 0 then return 0; end if;
  perform public.assigned_hidden_check(v_ids);
  insert into public.assigned_hidden (prospect_id, agent_id, hidden_by)
  select x.id, v_actor, auth.uid() from unnest(v_ids) as x(id)
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end;
$function$

