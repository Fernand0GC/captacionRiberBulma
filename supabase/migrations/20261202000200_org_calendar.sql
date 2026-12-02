-- Spec 046: calendario de calle.
-- Deshacer:
-- drop function public.org_calendar(date, date, smallint);
-- drop function public._calendar_rows(date, date, smallint[], uuid);
-- alter table public.org_strategies drop column in_calendar;

alter table public.org_strategies add column if not exists in_calendar boolean not null default false;
update public.org_strategies set in_calendar = true where lower(replace(name, ' ', '')) = 'calle';

create or replace function public._calendar_rows(
  p_from date, p_to date, p_branches smallint[], p_profile uuid default null
) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id, 'branch_id', a.branch_id, 'branch', b.name,
    'work_date', a.work_date, 'shift', a.shift,
    'start_time', to_char(a.start_time, 'HH24:MI'), 'end_time', to_char(a.end_time, 'HH24:MI'),
    'profile_id', a.profile_id, 'person', p.full_name,
    'channel_id', a.channel_id, 'channel', c.name,
    'subchannel_id', a.subchannel_id, 'subchannel', sc.name, 'place', a.place,
    'goal', a.goal, 'result', a.result, 'share_goal', a.share_goal, 'share_result', a.share_result,
    'done', a.done, 'is_done', coalesce(a.done, a.result is not null or a.share_result is not null)
  ) order by a.work_date, a.start_time nulls last, p.full_name, a.id), '[]'::jsonb)
  from public.org_assignments a
  join public.branches b on b.id = a.branch_id
  join public.profiles p on p.id = a.profile_id
  join public.org_strategies s on s.id = a.strategy_id and s.in_calendar
  join public.org_channels c on c.id = a.channel_id
  left join public.org_subchannels sc on sc.id = a.subchannel_id
  where a.branch_id = any(p_branches) and a.work_date between p_from and p_to
    and (p_profile is null or a.profile_id = p_profile)
    and (a.work_date >= (now() at time zone 'America/La_Paz')::date
      or coalesce(a.done, a.result is not null or a.share_result is not null));
$$;
revoke execute on function public._calendar_rows(date, date, smallint[], uuid) from public, anon, authenticated;
grant execute on function public._calendar_rows(date, date, smallint[], uuid) to service_role;

create or replace function public.org_calendar(p_from date, p_to date, p_branch smallint default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_role public.app_role := public.app_role();
  v_branches smallint[];
begin
  if not public.app_is_active() or v_role is null or v_role in ('field_volunteer', 'collections') then
    raise exception 'forbidden';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 41 then
    raise exception 'invalid_input' using detail = 'range';
  end if;
  if v_role in ('general_manager', 'admin') then
    v_branches := case when p_branch is null
      then (select array_agg(b.id) from public.branches b) else array[p_branch] end;
  elsif v_role = 'sales_lead' then
    if p_branch is null then
      select array_agg(pb.branch_id) into v_branches
      from public.profile_branches pb where pb.profile_id = auth.uid();
    else
      if not public.manages_branch(p_branch) then raise exception 'forbidden'; end if;
      v_branches := array[p_branch];
    end if;
  else
    if public.app_branch() is null or (p_branch is not null and p_branch <> public.app_branch()) then
      raise exception 'forbidden';
    end if;
    v_branches := array[public.app_branch()];
  end if;
  return jsonb_build_object(
    'today', (now() at time zone 'America/La_Paz')::date,
    'rows', public._calendar_rows(p_from, p_to, v_branches,
      case when v_role = 'field_assistant' then auth.uid() else null end)
  );
end;
$$;
revoke execute on function public.org_calendar(date, date, smallint) from public, anon;
grant execute on function public.org_calendar(date, date, smallint) to authenticated;
