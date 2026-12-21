-- Spec 082 · Agapito. Only the service can use these RPCs.
create table public.mcp_tokens (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id),
  digest text unique not null,
  label text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

create table public.mcp_calls (
  id bigint generated always as identity primary key,
  token_id uuid references public.mcp_tokens(id),
  tool text not null,
  at timestamptz not null default now(),
  ok boolean not null
);

alter table public.mcp_tokens enable row level security;
alter table public.mcp_calls enable row level security;
revoke all on public.mcp_tokens, public.mcp_calls from public, anon, authenticated;

-- Auth owns the email. Check eligibility and store the digest in one statement.
create function public.mcp_issue_token(p_email text, p_digest text, p_label text) returns uuid
language sql security definer set search_path = '' as $$
  insert into public.mcp_tokens(profile_id, digest, label)
  select p.id, p_digest, p_label
  from public.profiles p join auth.users u on u.id = p.id
  where lower(u.email) = lower(p_email) and p.active and p.role in ('general_manager', 'admin')
  returning id
$$;

create function public.mcp_token_owner(p_digest text) returns uuid
language sql security definer set search_path = '' as $$
  update public.mcp_tokens t set last_used_at = now()
  from public.profiles p
  where t.digest = p_digest and t.revoked_at is null and p.id = t.profile_id
    and p.active and p.role in ('general_manager', 'admin')
  returning t.profile_id
$$;

create function public.mcp_token_id(p_digest text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.mcp_tokens where digest = p_digest and revoked_at is null
$$;

create function public.mcp_as(p_profile uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_profile, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', p_profile::text, true);
  if p_profile is null or not public.app_is_active() or not public.is_global() then
    raise exception 'forbidden';
  end if;
end;
$$;

create function public.mcp_redact(v jsonb) returns jsonb
language plpgsql immutable security definer set search_path = '' as $$
begin
  case jsonb_typeof(v)
    when 'object' then
      return (select coalesce(jsonb_object_agg(key, public.mcp_redact(value)), '{}')
              from jsonb_each(v) where key !~* '^(phone|ci|document|email)');
    when 'array' then
      return (select coalesce(jsonb_agg(public.mcp_redact(value) order by ordinality), '[]')
              from jsonb_array_elements(v) with ordinality);
    else return v;
  end case;
end;
$$;

create function public.mcp_branches(p_actor uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  scope smallint[];
begin
  perform public.mcp_as(p_actor);
  scope := public.scoped_branches(null);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name, id), '[]')
          from public.branches where active and (scope is null or id = any(scope)));
end;
$$;

create function public.mcp_sales_overview(p_actor uuid, p_day date) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.mcp_as(p_actor);
  return public.daily_sales_overview(p_day);
end;
$$;

create function public.mcp_sales_by_channel(p_actor uuid, p_from date, p_to date, p_branch smallint) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.mcp_as(p_actor);
  return public.daily_sales_by_channel(p_from, p_to, p_branch);
end;
$$;

create function public.mcp_monthly_goals(p_actor uuid, p_month date, p_branch smallint) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.mcp_as(p_actor);
  return public.monthly_goals_progress(p_month, p_branch);
end;
$$;

create function public.mcp_strategies_day(p_actor uuid, p_day date, p_branch smallint) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.mcp_as(p_actor);
  return public.strategy_day(p_day, p_branch);
end;
$$;

create function public.mcp_daily_report(p_actor uuid, f jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.mcp_as(p_actor);
  return public.mcp_redact(public.daily_report(jsonb_build_object(
    'branch_id', coalesce(f->>'branch_id', f->>'branch'),
    'from', coalesce(f->>'from', f->>'day'), 'to', f->>'to', 'lists', false
  )));
end;
$$;

create function public.mcp_recontact_agenda(p_actor uuid, f jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  agenda jsonb;
  today date;
  tz constant text := 'America/La_Paz';
begin
  perform public.mcp_as(p_actor);
  agenda := public.recontact_agenda(jsonb_build_object('branch_id', coalesce(f->>'branch_id', f->>'branch')));
  today := (agenda->>'today')::date;

  -- Same buckets as dueStatus/cardOf, before any customer rows leave the database.
  return public.mcp_redact((
    with items as (
      select assigned_to, priority_today, next_contact_at, visit_at, last_contacted_at,
        (next_contact_at at time zone tz)::date as due_day,
        (last_contacted_at at time zone tz)::date as contacted,
        (assigned_at at time zone tz)::date as received
      from jsonb_to_recordset(agenda->'rows') as r(
        assigned_to text, priority_today boolean, next_contact_at timestamptz,
        visit_at timestamptz, last_contacted_at timestamptz, assigned_at timestamptz)
    ), classified as (
      select assigned_to, case
        when contacted = today and not coalesce(due_day = today and next_contact_at > last_contacted_at, false) then 'done'
        when priority_today then 'pending'
        when due_day is null and contacted is not null then null
        when due_day is null and received < today then 'late'
        when due_day < today and received is distinct from today then 'late'
        when due_day is null or due_day <= today or (due_day = today + 1 and visit_at = next_contact_at) then 'pending'
      end as bucket from items
    ), counts as (
      select person, count(*) filter (where bucket = 'pending') as pending,
        count(*) filter (where bucket = 'done') as done, count(*) filter (where bucket = 'late') as late
      from jsonb_array_elements(agenda->'people') person
      left join classified on assigned_to = person->>'id'
      group by person
    )
    select (agenda - 'rows' - 'people') || jsonb_build_object('people', coalesce(jsonb_agg(
      person || jsonb_build_object('due', pending + done, 'done', done, 'pending', pending, 'late', late)
      order by pending + late desc, person->>'full_name', person->>'id'), '[]'))
    from counts
  ));
end;
$$;

create function public.mcp_quality_rows(p_actor uuid, p_from date, p_to date, p_branch smallint) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.mcp_as(p_actor);
  return public.data_quality_alerts(p_from, p_to, p_branch);
end;
$$;

create function public.mcp_performance_rows(p_actor uuid, p_from date, p_to date, p_branch smallint) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.mcp_as(p_actor);
  return public.channel_performance(p_from, p_to, p_branch);
end;
$$;

create function public.mcp_log_call(p_token uuid, p_tool text, p_ok boolean) returns void
language sql security definer set search_path = '' as $$
  insert into public.mcp_calls(token_id, tool, ok) values (p_token, p_tool, p_ok)
$$;

create function public.mcp_revoke_token(p_token_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.mcp_tokens set revoked_at = now() where id = p_token_id and revoked_at is null
$$;

revoke all on function public.mcp_as(uuid), public.mcp_redact(jsonb) from public, anon, authenticated, service_role;

revoke all on function
  public.mcp_issue_token(text,text,text), public.mcp_token_owner(text), public.mcp_token_id(text),
  public.mcp_branches(uuid), public.mcp_sales_overview(uuid,date),
  public.mcp_sales_by_channel(uuid,date,date,smallint), public.mcp_monthly_goals(uuid,date,smallint),
  public.mcp_strategies_day(uuid,date,smallint), public.mcp_daily_report(uuid,jsonb),
  public.mcp_recontact_agenda(uuid,jsonb), public.mcp_quality_rows(uuid,date,date,smallint),
  public.mcp_performance_rows(uuid,date,date,smallint), public.mcp_log_call(uuid,text,boolean),
  public.mcp_revoke_token(uuid)
from public, anon, authenticated;

grant execute on function
  public.mcp_issue_token(text,text,text), public.mcp_token_owner(text), public.mcp_token_id(text),
  public.mcp_branches(uuid), public.mcp_sales_overview(uuid,date),
  public.mcp_sales_by_channel(uuid,date,date,smallint), public.mcp_monthly_goals(uuid,date,smallint),
  public.mcp_strategies_day(uuid,date,smallint), public.mcp_daily_report(uuid,jsonb),
  public.mcp_recontact_agenda(uuid,jsonb), public.mcp_quality_rows(uuid,date,date,smallint),
  public.mcp_performance_rows(uuid,date,date,smallint), public.mcp_log_call(uuid,text,boolean),
  public.mcp_revoke_token(uuid)
to service_role;
