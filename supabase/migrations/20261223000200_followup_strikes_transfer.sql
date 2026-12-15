-- Spec 074: strikes justos y seguimiento exclusivo.

alter table public.followups add column strike boolean not null default false;

alter table public.assignment_events add column reason text check (reason in ('vacation', 'day_off', 'retired'));

create or replace function pg_temp.patch_function(p_sig text, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig::regprocedure);
begin
  if position(p_old in d) = 0 then raise exception 'patch_function: no se encontró el texto en %: %', p_sig, p_old; end if;
  if position(p_old in substr(d, position(p_old in d) + length(p_old))) > 0 then raise exception 'patch_function: texto ambiguo en %: %', p_sig, p_old; end if;
  execute replace(d, p_old, p_new);
end; $$;

select pg_temp.patch_function('public.add_followup(jsonb)', $old$  v_reopen boolean;$old$, $new$  v_reopen boolean;
  v_strike_today boolean;
  v_strike_counted boolean := false;$new$);

select pg_temp.patch_function('public.add_followup(jsonb)', $old$'visit_at', v_pr.visit_at);$old$, $new$'visit_at', v_pr.visit_at,
                              'strike_counted', (select strike from public.followups where id = v_id),
                              'strike_today', exists (select 1 from public.followups f where f.prospect_id = v_pr.id and f.strike and (f.created_at at time zone tz)::date = (now() at time zone tz)::date));$new$);

select pg_temp.patch_function('public.add_followup(jsonb)', $old$  select * into v_pr from public.prospects where id = (p ->> 'prospect_id')::uuid for update;$old$, $new$  if (v_result = 'no_answer' and v_method not in ('call', 'whatsapp_call'))
     or (v_result = 'awaiting_reply' and v_method <> 'message') then
    raise exception 'invalid_input' using detail = 'result';
  end if;
  select * into v_pr from public.prospects where id = (p ->> 'prospect_id')::uuid for update;$new$);

select pg_temp.patch_function('public.add_followup(jsonb)', $old$  if v_pr.assigned_to is null then$old$, $new$  if v_pr.assigned_to is not null and v_pr.assigned_to <> auth.uid() then
    if exists (select 1 from public.profiles owner where owner.id = v_pr.assigned_to and owner.active) then
      raise exception 'forbidden';
    end if;
    update public.prospects set assigned_to = auth.uid(), updated_at = now(), updated_by = auth.uid() where id = v_pr.id;
    insert into public.assignment_events (prospect_id, from_user, to_user, actor_id, reason)
    values (v_pr.id, v_pr.assigned_to, auth.uid(), auth.uid(), 'retired');
  end if;
  if v_pr.assigned_to is null then$new$);

select pg_temp.patch_function('public.add_followup(jsonb)', $old$    when 'no_answer' then
      v_attempts := case when v_reopen then 0 else v_pr.contact_attempts end + 1;
      if v_attempts >= 3 then v_target := 'lost'; v_reason := 'No contesta (3 intentos)';
      else v_target := 'recapture'; v_next := v_tomorrow9;
      end if;$old$, $new$    when 'no_answer' then
      v_strike_today := not v_reopen and exists (select 1 from public.followups f
        where f.prospect_id = v_pr.id and f.strike
          and (f.created_at at time zone tz)::date = (now() at time zone tz)::date);
      v_attempts := case when v_reopen then 0 else v_pr.contact_attempts end;
      if not v_strike_today then
        v_attempts := v_attempts + 1;
        v_strike_counted := true;
      end if;
      if v_attempts >= 3 then v_target := 'lost'; v_reason := 'No contesta (3 intentos)';
      else v_target := 'recapture'; v_next := v_tomorrow9;
      end if;
    when 'awaiting_reply' then
      v_attempts := case when v_reopen then 0 else v_pr.contact_attempts end;
      v_target := 'recapture'; v_next := v_tomorrow9;$new$);

select pg_temp.patch_function('public.add_followup(jsonb)', $old$insert into public.followups (id, prospect_id, result, method, effective, note, reject_reason, visit_at, callback_at, actor_id)
  values (v_id, v_pr.id, v_result, v_method, v_result <> 'no_answer', v_note, v_reject_reason,
          case when v_result = 'visit_store' then v_visit end,
          case when v_result = 'call_later' then v_callback end, auth.uid());$old$, $new$insert into public.followups (id, prospect_id, result, method, effective, note, reject_reason, visit_at, callback_at, actor_id, strike)
  values (v_id, v_pr.id, v_result, v_method, v_result not in ('no_answer', 'awaiting_reply'), v_note, v_reject_reason,
          case when v_result = 'visit_store' then v_visit end,
          case when v_result = 'call_later' then v_callback end, auth.uid(), v_strike_counted);$new$);

select pg_temp.patch_function('public.add_followup(jsonb)', $old$'visit_at', case when v_result = 'visit_store' then v_visit else v_pr.visit_at end);$old$, $new$'visit_at', case when v_result = 'visit_store' then v_visit else v_pr.visit_at end,
                            'strike_counted', v_strike_counted,
                            'strike_today', (v_strike_counted or coalesce(v_strike_today, false) or exists (select 1 from public.followups f where f.prospect_id = v_pr.id and f.strike and (f.created_at at time zone tz)::date = (now() at time zone tz)::date)));$new$);

create function public._uncontacted_days(p_prospect uuid) returns integer
language sql stable security definer set search_path = '' as $function$
  select case when p.status <> 'active' or p.stage in ('sale', 'lost') or p.assigned_to is null
    or not coalesce(owner.active, false)
    or exists (select 1 from public.followups f where f.prospect_id = p.id and f.actor_id = p.assigned_to)
    then null
    else (now() at time zone 'America/La_Paz')::date -
      greatest((p.client_created_at at time zone 'America/La_Paz')::date,
        coalesce((select (max(e.created_at) at time zone 'America/La_Paz')::date
                  from public.assignment_events e where e.prospect_id = p.id and e.to_user = p.assigned_to),
                 (p.client_created_at at time zone 'America/La_Paz')::date)) end
  from public.prospects p left join public.profiles owner on owner.id = p.assigned_to
  where p.id = p_prospect
$function$;
revoke all on function public._uncontacted_days(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.assign_prospects(p_ids uuid[], p_to uuid)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
declare
  v_to public.profiles;
  v_n integer := 0;
  r record;
  v_followup boolean := false;
  v_soon boolean := false;
begin
  if not public.app_is_active() or not public.is_branch_lead() then raise exception 'forbidden'; end if;
  if p_to is not null then
    select * into v_to from public.profiles where id = p_to;
    if not found or not v_to.active or v_to.role not in ('field_assistant', 'field_supervisor', 'branch_manager') then
      raise exception 'invalid_input' using detail = 'to_user';
    end if;
  end if;
  for r in select p.id, p.branch_id, p.assigned_to, owner.active as owner_active
    from public.prospects p left join public.profiles owner on owner.id = p.assigned_to
    where p.id = any (p_ids) for update of p loop
    if not public.leads_branch(r.branch_id) then raise exception 'forbidden'; end if;
    if p_to is not null and v_to.branch_id <> r.branch_id then raise exception 'invalid_input' using detail = 'to_user'; end if;
    if r.assigned_to is not null and r.owner_active and r.assigned_to is distinct from p_to then
      if exists (select 1 from public.followups f where f.prospect_id = r.id and f.actor_id = r.assigned_to) then
        v_followup := true;
      elsif not exists (select 1 from public.assignment_events e where e.prospect_id = r.id and e.to_user = r.assigned_to
         and (e.created_at at time zone 'America/La_Paz')::date = (now() at time zone 'America/La_Paz')::date)
         and coalesce(public._uncontacted_days(r.id), 0) <= 5 then
        v_soon := true;
      end if;
    end if;
  end loop;
  if v_followup then raise exception 'invalid_input' using detail = 'in_followup'; end if;
  if v_soon then raise exception 'invalid_input' using detail = 'too_soon'; end if;
  for r in select id, branch_id, assigned_to from public.prospects where id = any (p_ids) for update loop
    if r.assigned_to is distinct from p_to then
      update public.prospects set assigned_to = p_to, updated_at = now(), updated_by = auth.uid() where id = r.id;
      insert into public.assignment_events (prospect_id, from_user, to_user, actor_id) values (r.id, r.assigned_to, p_to, auth.uid());
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end;
$function$;
revoke execute on function public.assign_prospects(uuid[], uuid) from public, anon;
grant execute on function public.assign_prospects(uuid[], uuid) to authenticated, service_role;

select pg_temp.patch_function('public.my_contacts()', $old$p.stage, p.contact_attempts, p.next_contact_at$old$, $new$p.stage, p.contact_attempts,
             exists (select 1 from public.followups fs where fs.prospect_id = p.id and fs.strike and (fs.created_at at time zone 'America/La_Paz')::date = (now() at time zone 'America/La_Paz')::date) as strike_today, p.next_contact_at$new$);

select pg_temp.patch_function('public.get_prospect(uuid)', $old$'assigned_to', p.assigned_to, 'assigned_to_name', s.full_name, 'contact_attempts', p.contact_attempts,$old$, $new$'assigned_to', p.assigned_to, 'assigned_to_name', s.full_name, 'contact_attempts', p.contact_attempts,
        'strike_today', exists (select 1 from public.followups fs where fs.prospect_id = p.id and fs.strike and (fs.created_at at time zone 'America/La_Paz')::date = (now() at time zone 'America/La_Paz')::date),$new$);

select pg_temp.patch_function('public.get_prospect(uuid)', $old$    'can_edit', v_manage and v.status = 'active',$old$,
  $new$    'strike_today', exists (select 1 from public.followups fs where fs.prospect_id = p_id and fs.strike and (fs.created_at at time zone 'America/La_Paz')::date = (now() at time zone 'America/La_Paz')::date),
    'can_edit', v_manage and v.status = 'active',$new$);

select pg_temp.patch_function('public.get_prospect(uuid)',
  $old$  v_manage boolean;$old$,
  $new$  v_manage boolean;
  v_block text;
  v_owner_active boolean;
  v_days integer;$new$);
select pg_temp.patch_function('public.get_prospect(uuid)',
  $old$  return jsonb_build_object($old$,
  $new$  v_days := public._uncontacted_days(p_id);
  select owner.active into v_owner_active from public.profiles owner where owner.id = v.assigned_to;
  if v.assigned_to is not null and coalesce(v_owner_active, false) then
    if exists (select 1 from public.followups f where f.prospect_id = p_id and f.actor_id = v.assigned_to) then
      v_block := 'in_followup';
    elsif not exists (select 1 from public.assignment_events e where e.prospect_id = p_id and e.to_user = v.assigned_to
      and (e.created_at at time zone 'America/La_Paz')::date = (now() at time zone 'America/La_Paz')::date)
      and coalesce(v_days, 0) <= 5 then
      v_block := 'too_soon';
    end if;
  end if;
  return jsonb_build_object($new$);
select pg_temp.patch_function('public.get_prospect(uuid)',
  $old$    'can_assign', public.leads_branch(v.branch_id) and v.status = 'active',$old$,
  $new$    'can_register', v.status = 'active' and
      (v.assigned_to = auth.uid() or (public.leads_branch(v.branch_id) and
        (v.assigned_to is null or not coalesce(v_owner_active, false)))),
    'uncontacted_days', v_days, 'assign_block', v_block,
    'can_assign', public.leads_branch(v.branch_id) and v.status = 'active' and v_block is null,$new$);

select pg_temp.patch_function('public.get_prospect(uuid)', $old$jsonb_build_object('to', t.full_name, 'from', f.full_name)$old$, $new$jsonb_build_object('to', t.full_name, 'from', f.full_name, 'reason', e.reason)$new$);

create or replace function pg_temp.patch_function_tolerant(p_sig text, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig::regprocedure);
begin
  if position(p_old in d) = 0 then raise notice 'patch_function: bloque de interés alto ausente en %', p_sig; return; end if;
  if position(p_old in substr(d, position(p_old in d) + length(p_old))) > 0 then raise exception 'patch_function: texto ambiguo en %', p_sig; end if;
  execute replace(d, p_old, p_new);
end; $$;

select pg_temp.patch_function_tolerant('public.submit_capture(jsonb)', $old$    if p ->> 'interest' = 'high' then
      if v_prof.role = 'field_volunteer' or not v_prof.active then
        select u.id into v_owner from public.profiles u
        where u.branch_id = v_branch and u.active and u.role = 'branch_manager'
        order by u.created_at, u.id limit 1;
      else
        v_owner := v_uid;
      end if;

      update public.prospects set stage = 'interested', stage_changed_at = v_now, assigned_to = v_owner
      where id = v_id;
      insert into public.stage_events (prospect_id, from_stage, to_stage, note, actor_id)
      values (v_id, 'capture', 'interested', 'Interés alto al captar', v_uid);
      if v_owner is not null then
        insert into public.assignment_events (prospect_id, from_user, to_user, actor_id)
        values (v_id, null, v_owner, v_uid);
      end if;
    end if;$old$, $new$    if p ->> 'interest' = 'high' then
      update public.prospects set stage = 'interested', stage_changed_at = v_now, assigned_to = null
      where id = v_id;
      insert into public.stage_events (prospect_id, from_stage, to_stage, note, actor_id)
      values (v_id, 'capture', 'interested', 'Interés alto al captar', v_uid);
    end if;$new$);

-- A transfer moves the whole active portfolio in one transaction.
select pg_temp.patch_function('public.list_followup_status(jsonb, integer, integer)',
  $old$  v_overdue boolean := coalesce(nullif(f ->> 'overdue', '')::boolean, false);$old$,
  $new$  v_overdue boolean := coalesce(nullif(f ->> 'overdue', '')::boolean, false);
  v_uncontacted boolean := coalesce(nullif(f ->> 'uncontacted', '')::boolean, false);$new$);
select pg_temp.patch_function('public.list_followup_status(jsonb, integer, integer)',
  $old$  v_by_tab jsonb;$old$, $new$  v_by_tab jsonb;
  v_uncontacted_total bigint;$new$);
select pg_temp.patch_function('public.list_followup_status(jsonb, integer, integer)',
  $old$           v_today - (coalesce(lf.contacted_at, p.client_created_at) at time zone tz)::date as days_without_contact$old$,
  $new$           v_today - (coalesce(lf.contacted_at, p.client_created_at) at time zone tz)::date as days_without_contact,
           public._uncontacted_days(p.id) as uncontacted_days$new$);
select pg_temp.patch_function('public.list_followup_status(jsonb, integer, integer)',
  $old$  base as (
    select * from filtered s where (v_tab is null and s.stage <> 'lost') or s.stage = any (v_stages)
  ),$old$,
  $new$  base as (
    select * from filtered s where ((v_tab is null and s.stage <> 'lost') or s.stage = any (v_stages))
      and (not v_uncontacted or s.uncontacted_days > 5)
  ),$new$);
select pg_temp.patch_function('public.list_followup_status(jsonb, integer, integer)',
  $old$           b.next_contact_at, b.overdue, b.days_without_contact,$old$,
  $new$           b.next_contact_at, b.overdue, b.days_without_contact, b.uncontacted_days,$new$);
select pg_temp.patch_function('public.list_followup_status(jsonb, integer, integer)',
  $old$    order by b.overdue desc, case when b.overdue then b.next_contact_at end, b.days_without_contact desc, b.client_created_at, b.id$old$,
  $new$    order by case when v_uncontacted then b.uncontacted_days end desc nulls last,
      b.overdue desc, case when b.overdue then b.next_contact_at end, b.days_without_contact desc, b.client_created_at, b.id$new$);
select pg_temp.patch_function('public.list_followup_status(jsonb, integer, integer)',
  $old$         coalesce((select jsonb_agg(row_to_json(pg)
                     order by pg.overdue desc, case when pg.overdue then pg.next_contact_at end,$old$,
  $new$         (select count(*) from filtered where uncontacted_days > 5),
         coalesce((select jsonb_agg(row_to_json(pg)
                     order by case when v_uncontacted then pg.uncontacted_days end desc nulls last,
                              pg.overdue desc, case when pg.overdue then pg.next_contact_at end,$new$);
select pg_temp.patch_function('public.list_followup_status(jsonb, integer, integer)',
  $old$  into v_total, v_by_tab, v_rows;$old$, $new$  into v_total, v_by_tab, v_uncontacted_total, v_rows;$new$);
select pg_temp.patch_function('public.list_followup_status(jsonb, integer, integer)',
  $old$  return jsonb_build_object('total', v_total, 'by_tab', v_by_tab, 'rows', v_rows);$old$,
  $new$  return jsonb_build_object('total', v_total, 'by_tab', v_by_tab,
    'uncontacted_total', v_uncontacted_total, 'rows', v_rows);$new$);

create function public.transfer_preview(p_from uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $function$
declare v_from public.profiles; v_clients jsonb; v_recipients jsonb;
begin
  if not public.app_is_active() then raise exception 'forbidden'; end if;
  select * into v_from from public.profiles where id = p_from;
  if found and not public.leads_branch(v_from.branch_id) then raise exception 'forbidden'; end if;
  if not found then raise exception 'not_found'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'full_name', p.full_name, 'stage', p.stage,
      'next_contact_at', p.next_contact_at, 'last_contacted_at',
      (select max(f.contacted_at) from public.followups f where f.prospect_id = p.id))
      order by p.next_contact_at asc nulls first, p.client_created_at, p.id), '[]'::jsonb)
    into v_clients from public.prospects p where p.assigned_to = p_from and p.status = 'active' and p.stage not in ('sale', 'lost');
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'full_name', u.full_name, 'role', u.role,
    'load', (select count(*) from public.prospects p where p.assigned_to = u.id and p.status = 'active' and p.stage not in ('sale', 'lost')))
    order by u.full_name, u.id), '[]'::jsonb) into v_recipients
    from public.profiles u where u.branch_id = v_from.branch_id and u.active and u.id <> p_from
      and u.role in ('field_assistant', 'field_supervisor', 'branch_manager');
  return jsonb_build_object('from', jsonb_build_object('id', v_from.id, 'full_name', v_from.full_name,
    'active', v_from.active, 'branch_id', v_from.branch_id), 'clients', v_clients, 'recipients', v_recipients);
end;
$function$;
revoke all on function public.transfer_preview(uuid) from public, anon;
grant execute on function public.transfer_preview(uuid) to authenticated;

create function public.transfer_clients(p_from uuid, p_reason text, p_quotas jsonb, p_exclude uuid[] default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $function$
declare
  v_from public.profiles;
  v_quota jsonb;
  v_user public.profiles;
  v_remaining integer[] := '{}';
  v_users uuid[] := '{}';
  v_counts jsonb := '{}'::jsonb;
  v_total integer := 0;
  v_expected integer;
  v_index integer := 1;
  v_count integer;
  v_moved integer := 0;
  r record;
begin
  if not public.app_is_active() then raise exception 'forbidden'; end if;
  select * into v_from from public.profiles where id = p_from;
  if found and not public.leads_branch(v_from.branch_id) then raise exception 'forbidden'; end if;
  if not found then raise exception 'not_found'; end if;
  if p_reason not in ('vacation', 'day_off', 'retired') or p_reason is null then
    raise exception 'invalid_input' using detail = 'reason';
  end if;
  if p_quotas is null or jsonb_typeof(p_quotas) <> 'array' then raise exception 'invalid_input' using detail = 'to_user'; end if;
  for v_quota in select value from jsonb_array_elements(p_quotas) loop
    begin
      if v_quota ->> 'to_user' is null or (v_quota ->> 'n') !~ '^[0-9]+$' then raise exception 'invalid_input'; end if;
      select * into v_user from public.profiles where id = (v_quota ->> 'to_user')::uuid;
      v_count := (v_quota ->> 'n')::integer;
    exception when others then raise exception 'invalid_input' using detail = 'to_user'; end;
    if not found or not v_user.active or v_user.branch_id is distinct from v_from.branch_id
       or v_user.id = p_from or v_user.role not in ('field_assistant', 'field_supervisor', 'branch_manager')
       or v_user.id = any(v_users) then raise exception 'invalid_input' using detail = 'to_user'; end if;
    v_users := array_append(v_users, v_user.id);
    v_remaining := array_append(v_remaining, v_count);
    v_counts := v_counts || jsonb_build_object(v_user.id::text, 0);
    v_total := v_total + v_count;
  end loop;
  select count(*) into v_expected from public.prospects p where p.assigned_to = p_from and p.status = 'active'
    and p.stage not in ('sale', 'lost') and p.id <> all(coalesce(p_exclude, '{}'));
  if v_total <> v_expected then raise exception 'invalid_input' using detail = 'quotas'; end if;
  -- Lock and recount before any update so a concurrent assignment cannot change the portfolio.
  v_expected := 0;
  for r in select p.id from public.prospects p where p.assigned_to = p_from and p.status = 'active'
    and p.stage not in ('sale', 'lost') and p.id <> all(coalesce(p_exclude, '{}')) for update loop
    v_expected := v_expected + 1;
  end loop;
  if v_total <> v_expected then raise exception 'invalid_input' using detail = 'quotas'; end if;
  for r in select p.id from public.prospects p where p.assigned_to = p_from and p.status = 'active'
    and p.stage not in ('sale', 'lost') and p.id <> all(coalesce(p_exclude, '{}'))
    order by p.next_contact_at asc nulls first, p.client_created_at, p.id for update loop
    while v_remaining[v_index] = 0 loop
      v_index := v_index % array_length(v_users, 1) + 1;
    end loop;
    update public.prospects set assigned_to = v_users[v_index], updated_at = now(), updated_by = auth.uid() where id = r.id;
    insert into public.assignment_events (prospect_id, from_user, to_user, actor_id, reason)
      values (r.id, p_from, v_users[v_index], auth.uid(), p_reason);
    v_remaining[v_index] := v_remaining[v_index] - 1;
    v_counts := jsonb_set(v_counts, array[v_users[v_index]::text], to_jsonb((v_counts ->> v_users[v_index]::text)::integer + 1));
    v_moved := v_moved + 1;
    v_index := v_index % array_length(v_users, 1) + 1;
  end loop;
  return jsonb_build_object('moved', v_moved, 'by_user', v_counts);
end;
$function$;
revoke all on function public.transfer_clients(uuid, text, jsonb, uuid[]) from public, anon;
grant execute on function public.transfer_clients(uuid, text, jsonb, uuid[]) to authenticated;

create function public.transfer_pending() returns jsonb
language plpgsql stable security definer set search_path = '' as $function$
begin
  if not public.app_is_active() then raise exception 'forbidden'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'full_name', u.full_name,
    'branch_id', u.branch_id, 'clients', x.clients) order by u.full_name)
    from public.profiles u cross join lateral (
      select count(*) as clients from public.prospects p where p.assigned_to = u.id and p.status = 'active'
        and p.stage not in ('sale', 'lost')) x
    where not u.active and public.leads_branch(u.branch_id) and x.clients > 0), '[]'::jsonb);
end;
$function$;
revoke all on function public.transfer_pending() from public, anon;
grant execute on function public.transfer_pending() to authenticated;

notify pgrst, 'reload schema';
