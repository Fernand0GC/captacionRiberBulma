CREATE OR REPLACE FUNCTION public.add_followup(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  tz constant text := 'America/La_Paz';
  v_id uuid;
  v_result public.contact_result;
  v_method public.contact_method;
  v_note text := nullif(trim(coalesce(p ->> 'note', '')), '');
  v_visit timestamptz;
  v_callback timestamptz;
  v_product integer;
  v_pr public.prospects;
  v_target public.prospect_stage;
  v_stage public.prospect_stage;
  v_attempts smallint;
  v_next timestamptz;
  v_reason text;
  v_reopen boolean;
  v_tomorrow9 timestamptz := (((now() at time zone tz)::date + 1)::timestamp + time '09:00') at time zone tz;
begin
  begin
    v_id := (p ->> 'id')::uuid;
    v_result := (p ->> 'result')::public.contact_result;
    v_method := coalesce(nullif(p ->> 'method', '')::public.contact_method, 'call');
    v_visit := nullif(p ->> 'visit_at', '')::timestamptz;
    v_callback := nullif(p ->> 'callback_at', '')::timestamptz;
    v_product := nullif(p ->> 'product_id', '')::integer;
  exception when others then
    raise exception 'invalid_input' using detail = 'result';
  end;
  if v_id is null or v_result is null then raise exception 'invalid_input' using detail = 'result'; end if;

  if exists (select 1 from public.followups where id = v_id) then
    select * into v_pr from public.prospects where id = (select prospect_id from public.followups where id = v_id);
    return jsonb_build_object('stage', v_pr.stage, 'contact_attempts', v_pr.contact_attempts,
                              'next_contact_at', v_pr.next_contact_at, 'visit_at', v_pr.visit_at);
  end if;

  select * into v_pr from public.prospects where id = (p ->> 'prospect_id')::uuid for update;
  if not found or v_pr.status <> 'active' then raise exception 'not_found'; end if;
  if not public.can_work_prospect(v_pr.branch_id, v_pr.assigned_to) then raise exception 'forbidden'; end if;
  v_reopen := public.can_recapture(v_pr);
  if v_pr.stage in ('sale', 'lost') and not v_reopen then raise exception 'invalid_transition'; end if;
  if v_pr.assigned_to is null then
    update public.prospects set assigned_to = auth.uid() where id = v_pr.id;
    insert into public.assignment_events (prospect_id, from_user, to_user, actor_id) values (v_pr.id, null, auth.uid(), auth.uid());
  end if;

  v_attempts := 0;  -- todo contacto efectivo reinicia los intentos
  case v_result
    when 'no_answer' then
      v_attempts := case when v_reopen then 0 else v_pr.contact_attempts end + 1;
      if v_attempts >= 3 then v_target := 'lost'; v_reason := 'No contesta (3 intentos)';
      else v_target := 'recapture'; v_next := v_tomorrow9;
      end if;
    when 'looking_product' then
      v_target := 'followup'; v_next := (((now() at time zone tz)::date + 2)::timestamp + time '09:00') at time zone tz;
    when 'visit_store' then
      if v_visit is null or v_visit < now() - interval '1 hour' then raise exception 'invalid_input' using detail = 'visit_at'; end if;
      v_target := 'followup'; v_next := v_visit;
    when 'call_later' then
      if v_callback is null or v_callback < now() - interval '1 hour' then raise exception 'invalid_input' using detail = 'callback_at'; end if;
      v_target := 'followup'; v_next := v_callback;
    when 'very_interested' then
      v_target := 'interested'; v_next := v_tomorrow9;
    when 'sold' then
      v_product := coalesce(v_product, v_pr.product_id);
      if v_product is null or not exists (select 1 from public.products x where x.id = v_product and x.active) then
        raise exception 'invalid_input' using detail = 'product_id';
      end if;
      v_target := 'sale';
    when 'not_interested' then v_target := 'lost'; v_reason := 'No le interesa';
    when 'wrong_number' then v_target := 'lost'; v_reason := 'Número equivocado';
  end case;

  -- Las etapas positivas no retroceden (1 < 2 < 3 < 4); venta y sin interés se aplican siempre.
  v_stage := case
    when v_target in ('sale', 'lost') or v_reopen then v_target
    when array_position(enum_range(null::public.prospect_stage), v_target)
         > array_position(enum_range(null::public.prospect_stage), v_pr.stage) then v_target
    else v_pr.stage
  end;

  insert into public.followups (id, prospect_id, result, method, effective, note, visit_at, callback_at, actor_id)
  values (v_id, v_pr.id, v_result, v_method, v_result <> 'no_answer', v_note,
          case when v_result = 'visit_store' then v_visit end,
          case when v_result = 'call_later' then v_callback end, auth.uid());

  update public.prospects set
    stage = v_stage,
    stage_changed_at = case when v_stage <> v_pr.stage or v_reopen then now() else stage_changed_at end,
    contact_attempts = v_attempts,
    next_contact_at = case when v_stage in ('sale', 'lost') then null else v_next end,
    visit_at = case when v_result = 'visit_store' then v_visit else visit_at end,
    product_id = case when v_result = 'sold' then v_product else product_id end,
    sold_at = case when v_stage = 'sale' then now() else sold_at end,
    lost_reason_id = case when v_stage = 'lost' then (select id from public.lost_reasons where name = v_reason) end,
    updated_at = now(), updated_by = auth.uid()
  where id = v_pr.id;

  if v_stage <> v_pr.stage or v_reopen then
    insert into public.stage_events (prospect_id, from_stage, to_stage, lost_reason_id, note, actor_id)
    values (v_pr.id, v_pr.stage, v_stage,
            case when v_stage = 'lost' then (select id from public.lost_reasons where name = v_reason) end, v_note, auth.uid());
  end if;

  return jsonb_build_object('stage', v_stage, 'contact_attempts', v_attempts,
                            'next_contact_at', case when v_stage in ('sale', 'lost') then null else v_next end,
                            'visit_at', case when v_result = 'visit_store' then v_visit else v_pr.visit_at end);
end;
$function$

