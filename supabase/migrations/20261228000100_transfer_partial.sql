-- Spec 080 · Partial client transfers.
-- Rollback: recreate public.transfer_clients(uuid, text, jsonb, uuid[]) with the
-- function body from 20261223000200_followup_strikes_transfer.sql, then repeat
-- its revoke/grant statements.

create or replace function public.transfer_clients(p_from uuid, p_reason text, p_quotas jsonb, p_exclude uuid[] default '{}') returns jsonb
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
  if v_total = 0 or (p_reason = 'retired' and v_total <> v_expected)
     or (p_reason <> 'retired' and v_total > v_expected) then
    raise exception 'invalid_input' using detail = 'quotas';
  end if;
  -- Lock and recount before any update so a concurrent assignment cannot change the portfolio.
  v_expected := 0;
  for r in select p.id from public.prospects p where p.assigned_to = p_from and p.status = 'active'
    and p.stage not in ('sale', 'lost') and p.id <> all(coalesce(p_exclude, '{}')) for update loop
    v_expected := v_expected + 1;
  end loop;
  if v_total = 0 or (p_reason = 'retired' and v_total <> v_expected)
     or (p_reason <> 'retired' and v_total > v_expected) then
    raise exception 'invalid_input' using detail = 'quotas';
  end if;
  for r in select p.id from public.prospects p where p.assigned_to = p_from and p.status = 'active'
    and p.stage not in ('sale', 'lost') and p.id <> all(coalesce(p_exclude, '{}'))
    order by p.next_contact_at asc nulls first, p.client_created_at, p.id for update loop
    exit when v_moved = v_total;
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
