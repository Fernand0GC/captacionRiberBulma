-- Spec 047 (D5): los números mandan sobre la marca «No hecho».
-- Deshacer: volver a aplicar la función _calendar_rows de 20261202000200_org_calendar.sql.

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
    'done', a.done, 'is_done', (a.result is not null or a.share_result is not null or a.done is true)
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
      or (a.result is not null or a.share_result is not null or a.done is true));
$$;
revoke execute on function public._calendar_rows(date, date, smallint[], uuid) from public, anon, authenticated;
grant execute on function public._calendar_rows(date, date, smallint[], uuid) to service_role;
