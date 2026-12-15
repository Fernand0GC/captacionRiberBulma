-- Spec 074: strikes justos y seguimiento exclusivo.

alter table public.followups add column strike boolean not null default false, add column cover_reason text check (cover_reason in ('retired', 'day_off', 'vacation'));

alter table public.assignment_events add column reason text check (reason in ('retired', 'day_off', 'vacation', 'other')), add column note text check (char_length(note) <= 300);

create or replace function pg_temp.patch_function(p_sig text, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig::regprocedure);
begin
  if position(p_old in d) = 0 then raise exception 'patch_function: no se encontró el texto en %: %', p_sig, p_old; end if;
  if position(p_old in substr(d, position(p_old in d) + length(p_old))) > 0 then raise exception 'patch_function: texto ambiguo en %: %', p_sig, p_old; end if;
  execute replace(d, p_old, p_new);
end; $$;

select pg_temp.patch_function('public.add_followup(jsonb)', $old$  v_reopen boolean;$old$, $new$  v_reopen boolean;
  v_cover_reason text := p ->> 'cover_reason';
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
    if v_cover_reason is null or v_cover_reason not in ('retired', 'day_off', 'vacation') then
      raise exception 'invalid_input' using detail = 'cover_reason';
    end if;
  else
    v_cover_reason := null;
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
          case when v_result = 'call_later' then v_callback end, auth.uid());$old$, $new$insert into public.followups (id, prospect_id, result, method, effective, note, reject_reason, visit_at, callback_at, actor_id, strike, cover_reason)
  values (v_id, v_pr.id, v_result, v_method, v_result not in ('no_answer', 'awaiting_reply'), v_note, v_reject_reason,
          case when v_result = 'visit_store' then v_visit end,
          case when v_result = 'call_later' then v_callback end, auth.uid(), v_strike_counted, v_cover_reason);$new$);

select pg_temp.patch_function('public.add_followup(jsonb)', $old$'visit_at', case when v_result = 'visit_store' then v_visit else v_pr.visit_at end);$old$, $new$'visit_at', case when v_result = 'visit_store' then v_visit else v_pr.visit_at end,
                            'strike_counted', v_strike_counted,
                            'strike_today', (v_strike_counted or coalesce(v_strike_today, false) or exists (select 1 from public.followups f where f.prospect_id = v_pr.id and f.strike and (f.created_at at time zone tz)::date = (now() at time zone tz)::date)));$new$);

drop function public.assign_prospects(uuid[], uuid);

CREATE OR REPLACE FUNCTION public.assign_prospects(p_ids uuid[], p_to uuid, p_reason text default null, p_note text default null)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_to public.profiles;
  v_n integer := 0;
  r record;
begin
  if not public.app_is_active() or not public.is_branch_lead() then raise exception 'forbidden'; end if;
  if p_to is not null then
    select * into v_to from public.profiles where id = p_to;
    if not found or not v_to.active or v_to.role not in ('field_assistant', 'field_supervisor', 'branch_manager') then
      raise exception 'invalid_input' using detail = 'to_user';
    end if;
  end if;
  -- Validate the entire selection before changing any row.
  for r in select id, branch_id, assigned_to from public.prospects where id = any (p_ids) for update loop
    if not public.leads_branch(r.branch_id) then raise exception 'forbidden'; end if;
    if p_to is not null and v_to.branch_id <> r.branch_id then raise exception 'invalid_input' using detail = 'to_user'; end if;
    if r.assigned_to is not null and r.assigned_to is distinct from p_to then
      if p_reason is null or p_reason not in ('retired', 'day_off', 'vacation', 'other') then
        raise exception 'invalid_input' using detail = 'reason';
      end if;
      if p_reason = 'other' and nullif(trim(p_note), '') is null then
        raise exception 'invalid_input' using detail = 'note';
      end if;
      if char_length(trim(coalesce(p_note, ''))) > 300 then raise exception 'invalid_input' using detail = 'note'; end if;
    end if;
  end loop;
  for r in select id, branch_id, assigned_to from public.prospects where id = any (p_ids) for update loop
    if not public.leads_branch(r.branch_id) then raise exception 'forbidden'; end if;
    if p_to is not null and v_to.branch_id <> r.branch_id then raise exception 'invalid_input' using detail = 'to_user'; end if;
    if r.assigned_to is distinct from p_to then
      update public.prospects set assigned_to = p_to, updated_at = now(), updated_by = auth.uid() where id = r.id;
      insert into public.assignment_events (prospect_id, from_user, to_user, actor_id, reason, note)
      values (r.id, r.assigned_to, p_to, auth.uid(),
        case when r.assigned_to is not null then p_reason end,
        case when r.assigned_to is not null then nullif(trim(p_note), '') end);
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end;
$function$;

revoke execute on function public.assign_prospects(uuid[], uuid, text, text) from public, anon;

grant execute on function public.assign_prospects(uuid[], uuid, text, text) to authenticated, service_role;

select pg_temp.patch_function('public.my_contacts()', $old$p.stage, p.contact_attempts, p.next_contact_at$old$, $new$p.stage, p.contact_attempts,
             exists (select 1 from public.followups fs where fs.prospect_id = p.id and fs.strike and (fs.created_at at time zone 'America/La_Paz')::date = (now() at time zone 'America/La_Paz')::date) as strike_today, p.next_contact_at$new$);

select pg_temp.patch_function('public.get_prospect(uuid)', $old$'assigned_to', p.assigned_to, 'assigned_to_name', s.full_name, 'contact_attempts', p.contact_attempts,$old$, $new$'assigned_to', p.assigned_to, 'assigned_to_name', s.full_name, 'contact_attempts', p.contact_attempts,
        'strike_today', exists (select 1 from public.followups fs where fs.prospect_id = p.id and fs.strike and (fs.created_at at time zone 'America/La_Paz')::date = (now() at time zone 'America/La_Paz')::date),$new$);

select pg_temp.patch_function('public.get_prospect(uuid)', $old$    'can_edit', v_manage and v.status = 'active',$old$,
  $new$    'strike_today', exists (select 1 from public.followups fs where fs.prospect_id = p_id and fs.strike and (fs.created_at at time zone 'America/La_Paz')::date = (now() at time zone 'America/La_Paz')::date),
    'can_edit', v_manage and v.status = 'active',$new$);

select pg_temp.patch_function('public.get_prospect(uuid)', $old$jsonb_build_object('to', t.full_name, 'from', f.full_name)$old$, $new$jsonb_build_object('to', t.full_name, 'from', f.full_name, 'reason', e.reason, 'note', e.note)$new$);

select pg_temp.patch_function('public.get_prospect(uuid)', $old$'callback_at', fu.callback_at)$old$, $new$'callback_at', fu.callback_at, 'cover_reason', fu.cover_reason,
                 'cover_for', (select owner.full_name from public.assignment_events ae
                   left join public.profiles owner on owner.id = ae.to_user
                   where ae.prospect_id = fu.prospect_id and ae.created_at <= fu.created_at
                   order by ae.created_at desc, ae.id desc limit 1))$new$);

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

notify pgrst, 'reload schema';
