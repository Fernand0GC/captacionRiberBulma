-- Definiciones vivas (base local = copia de producción, 2026-12-15). SOLO LECTURA: referencia para los parches.

-- ===== public.add_followup(jsonb) · md5 6096091c201a1ded841e1d4c5429ac8b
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
  v_reject_reason text := p ->> 'reject_reason';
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

  if v_result = 'rejected' then
    if v_reject_reason is null or v_reject_reason not in ('debtor', 'other') then
      raise exception 'invalid_input' using detail = 'reject_reason';
    end if;
    if v_reject_reason = 'other' and v_note is null then
      raise exception 'invalid_input' using detail = 'note';
    end if;
  else
    v_reject_reason := null;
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
    when 'rejected' then
      v_target := 'lost';
      v_reason := case v_reject_reason when 'debtor' then 'Rechazado: cliente moroso' else 'Rechazado: otro' end;
  end case;

  -- Las etapas positivas no retroceden (1 < 2 < 3 < 4); venta y sin interés se aplican siempre.
  v_stage := case
    when v_target in ('sale', 'lost') or v_reopen then v_target
    when array_position(enum_range(null::public.prospect_stage), v_target)
         > array_position(enum_range(null::public.prospect_stage), v_pr.stage) then v_target
    else v_pr.stage
  end;

  insert into public.followups (id, prospect_id, result, method, effective, note, reject_reason, visit_at, callback_at, actor_id)
  values (v_id, v_pr.id, v_result, v_method, v_result <> 'no_answer', v_note, v_reject_reason,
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

;
grant/revoke: postgres=X/postgres authenticated=X/postgres service_role=X/postgres

-- ===== public.assign_prospects(uuid[],uuid) · md5 cc958e80a4a2eacdcd20209f0d52a88d
CREATE OR REPLACE FUNCTION public.assign_prospects(p_ids uuid[], p_to uuid)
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
  for r in select id, branch_id, assigned_to from public.prospects where id = any (p_ids) for update loop
    if not public.leads_branch(r.branch_id) then raise exception 'forbidden'; end if;
    if p_to is not null and v_to.branch_id <> r.branch_id then raise exception 'invalid_input' using detail = 'to_user'; end if;
    if r.assigned_to is distinct from p_to then
      update public.prospects set assigned_to = p_to, updated_at = now(), updated_by = auth.uid() where id = r.id;
      insert into public.assignment_events (prospect_id, from_user, to_user, actor_id) values (r.id, r.assigned_to, p_to, auth.uid());
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end;
$function$

;
grant/revoke: postgres=X/postgres authenticated=X/postgres service_role=X/postgres

-- ===== public.submit_capture(jsonb) · md5 cc97c4d288c79e658f0422e7b3770fe7
CREATE OR REPLACE FUNCTION public.submit_capture(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := now();
  v_prof public.profiles;
  v_id uuid;
  v_existing record;
  v_client timestamptz;
  v_late boolean := false;
  v_branch smallint;
  v_task uuid;
  v_name text := trim(coalesce(p ->> 'full_name', ''));
  v_phone text := coalesce(p ->> 'phone', '');
  v_norm text;
  v_dup uuid;
  v_status public.prospect_status;
  v_product integer := nullif(p ->> 'product_id', '')::integer;
  v_referrer smallint;
  v_ref_name text;
  v_ref_kind text;
  v_ref_skipped boolean := false;
  v_sold boolean := coalesce((p ->> 'sold')::boolean, false);  -- spec 033
  v_owner uuid;
begin
  if v_uid is null then raise exception 'forbidden'; end if;
  select * into v_prof from public.profiles where id = v_uid;
  if not found then raise exception 'forbidden'; end if;

  begin
    v_id := (p ->> 'id')::uuid;
  exception when others then
    raise exception 'invalid_input' using detail = 'id';
  end;
  if v_id is null then raise exception 'invalid_input' using detail = 'id'; end if;

  -- Idempotencia: el mismo id devuelve el mismo resultado sin crear nada.
  select id, status, created_by into v_existing from public.prospects where id = v_id;
  if found then
    if v_existing.created_by <> v_uid then raise exception 'forbidden'; end if;
    return jsonb_build_object('id', v_id,
      'result', case when v_existing.status = 'duplicate_rejected' then 'duplicate' else 'accepted' end);
  end if;

  begin
    v_client := coalesce((p ->> 'client_created_at')::timestamptz, v_now);
  exception when others then
    raise exception 'invalid_input' using detail = 'client_created_at';
  end;
  v_client := least(v_client, v_now + interval '10 minutes');  -- sin fechas futuras (R9)

  -- Usuario dado de baja: solo lo creado antes de la baja y dentro de 7 días (R9, analyze S1).
  if not v_prof.active then
    if v_client > v_prof.deactivated_at or v_now > v_prof.deactivated_at + interval '7 days' then
      raise exception 'forbidden';
    end if;
    v_late := true;
  end if;

  perform public.hit_rate_limit('submit_capture', 120);

  -- Sucursal: el campo usa la de su perfil; el encargado solo la suya; gerente/admin la eligen.
  if v_prof.role in ('field_volunteer', 'field_assistant', 'field_supervisor') then
    v_branch := v_prof.branch_id;
  elsif v_prof.role = 'branch_manager' then
    v_branch := coalesce(nullif(p ->> 'branch_id', '')::smallint, v_prof.branch_id);
    if v_branch <> v_prof.branch_id then raise exception 'forbidden'; end if;
  else
    v_branch := nullif(p ->> 'branch_id', '')::smallint;
    if v_branch is null or not exists (select 1 from public.branches b where b.id = v_branch and b.active) then
      raise exception 'invalid_input' using detail = 'branch_id';
    end if;
    if v_prof.role = 'sales_lead' and not public.manages_branch(v_branch) then raise exception 'forbidden'; end if;
  end if;

  if length(v_name) not between 3 and 120 then raise exception 'invalid_input' using detail = 'full_name'; end if;
  if not public.is_valid_phone(v_phone) then raise exception 'invalid_phone'; end if;
  -- Solo nombre y teléfono son obligatorios (FR-011); lo opcional se valida si llega.
  if v_product is not null
     and not exists (select 1 from public.products x where x.id = v_product and x.active) then
    raise exception 'invalid_input' using detail = 'product_id';
  end if;
  if nullif(p ->> 'channel_id', '') is not null
     and not exists (select 1 from public.channels x where x.id = (p ->> 'channel_id')::smallint) then
    raise exception 'invalid_input' using detail = 'channel_id';
  end if;
  if nullif(p ->> 'interest', '') is not null and p ->> 'interest' not in ('high', 'medium', 'low') then
    raise exception 'invalid_input' using detail = 'interest';
  end if;

  select r.id into v_referrer from public.referrers r
  where r.branch_id = v_branch
    and r.id = case when p ->> 'referrer_id' ~ '^[0-9]{1,5}$' then (p ->> 'referrer_id')::integer end;

  -- Spec 010: referidor escrito al registrar. Nunca rechaza la captación (R4).
  -- Spec 073: CI resuelto antes de la ruta compatible sin CI.
  if v_referrer is null and p #>> '{referrer_new,kind}' = 'freelance'
    and p #>> '{referrer_new,ci}' is not null then
    v_referrer := public._freelancer_resolve(v_branch,p #>> '{referrer_new,name}',p #>> '{referrer_new,ci}','capture');
    v_ref_skipped := v_referrer is null;
  end if;
  if v_referrer is null and not v_ref_skipped and jsonb_typeof(p -> 'referrer_new') = 'object' then
    v_ref_name := regexp_replace(trim(coalesce(p #>> '{referrer_new,name}', '')), '\s+', ' ', 'g');
    v_ref_kind := p #>> '{referrer_new,kind}';
    if length(v_ref_name) between 2 and 60 then
      select r.id into v_referrer from public.referrers r
      where r.branch_id = v_branch and public.referrer_key(r.name) = public.referrer_key(v_ref_name);
      if v_referrer is null then
        -- Tope por persona y día de La Paz (R5).
        if (select count(*) from public.referrers r
            where r.created_by = v_uid and r.source = 'capture'
              and (r.freelancer_id is null or exists(select 1 from public.freelancer_events e
                where e.referrer_id=r.id and e.action='created'))
              and r.created_at >= ((v_now at time zone 'America/La_Paz')::date::timestamp at time zone 'America/La_Paz')) >= 10 then
          v_ref_skipped := true;
        else
          insert into public.referrers (branch_id, name, kind, created_by, source)
          values (v_branch, v_ref_name,
                  case when v_ref_kind in ('staff', 'freelance', 'client', 'other') then v_ref_kind else 'other' end,
                  v_uid, 'capture')
          on conflict (branch_id, public.referrer_key(name)) do nothing
          returning id into v_referrer;
          if v_referrer is null then
            -- Carrera: otro registro lo creó entre el SELECT y el INSERT.
            select r.id into v_referrer from public.referrers r
            where r.branch_id = v_branch and public.referrer_key(r.name) = public.referrer_key(v_ref_name);
          end if;
        end if;
      end if;
    else
      v_ref_skipped := true;
    end if;
  end if;

  -- Spec 033: una venta directa exige producto y freelancer resueltos.
  if v_sold then
    if v_product is null then
      raise exception 'invalid_input' using detail = 'product_id';
    end if;
    if v_referrer is null and not v_ref_skipped then
      raise exception 'invalid_input' using detail = 'referrer';
    end if;
  end if;

  -- Spec 014: referidor unido → el que quedó.
  if v_referrer is not null then
    select coalesce(r.merged_into, r.id) into v_referrer from public.referrers r where r.id = v_referrer;
  end if;

  -- Spec 042: «Ninguna de estas» tiene prioridad sobre la tarea y la inferencia.
  declare
    v_no_task boolean;
  begin
    begin
      v_no_task := coalesce((p ->> 'no_task')::boolean, false);
    exception when others then
      v_no_task := false;
    end;
    if v_no_task then
      v_task := null;
    else
      begin
        v_task := nullif(p ->> 'assignment_id', '')::uuid;
      exception when others then
        v_task := null;
      end;
      v_task := public._capture_task(v_uid, v_branch, v_client, nullif(p ->> 'channel_id', '')::smallint, v_task);
    end if;
  end;

  if exists(select 1 from public.referrers r join public.freelancers f on f.id=r.freelancer_id
    where r.id=v_referrer and f.blocked_at is not null) then
    raise exception 'invalid_input' using detail='referrer_blocked';
  end if;
  if exists(select 1 from public.referrers r where r.id=v_referrer and r.kind='freelance'
    and not r.active and (r.freelancer_id is not null or r.deactivated_at is not null)) then
    raise exception 'invalid_input' using detail='referrer_inactive';
  end if;
  v_norm := public.normalize_phone(v_phone);
  select id into v_dup from public.prospects where phone_norm = v_norm and status = 'active';
  v_status := case when v_dup is null then 'active' else 'duplicate_rejected' end;

  begin
    insert into public.prospects (
      id, full_name, phone_raw, phone_norm, product_id, channel_id, channel_detail, interest, occupation, address,
      branch_id, created_by, client_created_at, received_at, shift, status, duplicate_of,
      late_after_deactivation, updated_by, referrer_id, assignment_id
    ) values (
      v_id, v_name, v_phone, v_norm, v_product, nullif(p ->> 'channel_id', '')::smallint, left(nullif(trim(p ->> 'channel_detail'), ''), 120),
      nullif(p ->> 'interest', '')::public.interest_level, nullif(trim(p ->> 'occupation'), ''), nullif(trim(p ->> 'address'), ''),
      v_branch, v_uid, v_client, v_now, public.shift_for(v_client), v_status, v_dup, v_late, v_uid, v_referrer, v_task
    );
  exception when unique_violation then
    -- Carrera: otro llegó primero con el mismo teléfono entre el SELECT y el INSERT.
    select id into v_dup from public.prospects where phone_norm = v_norm and status = 'active';
    v_status := 'duplicate_rejected';
    insert into public.prospects (
      id, full_name, phone_raw, phone_norm, product_id, channel_id, channel_detail, interest, occupation, address,
      branch_id, created_by, client_created_at, received_at, shift, status, duplicate_of,
      late_after_deactivation, updated_by, referrer_id, assignment_id
    ) values (
      v_id, v_name, v_phone, v_norm, v_product, nullif(p ->> 'channel_id', '')::smallint, left(nullif(trim(p ->> 'channel_detail'), ''), 120),
      nullif(p ->> 'interest', '')::public.interest_level, nullif(trim(p ->> 'occupation'), ''), nullif(trim(p ->> 'address'), ''),
      v_branch, v_uid, v_client, v_now, public.shift_for(v_client), v_status, v_dup, v_late, v_uid, v_referrer, v_task
    );
  end;

  if v_status = 'active' then
    insert into public.stage_events (prospect_id, from_stage, to_stage, actor_id)
    values (v_id, null, 'capture', v_uid);

    if p ->> 'interest' = 'high' then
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
    end if;
  end if;

  -- Spec 033: conservar la etapa y el responsable anteriores en el historial.
  if v_sold and v_status = 'active' then
    insert into public.stage_events (prospect_id, from_stage, to_stage, note, actor_id)
    select v_id, stage, 'sale', 'Venta directa (freelancer)', v_uid
    from public.prospects where id = v_id;

    insert into public.assignment_events (prospect_id, from_user, to_user, actor_id)
    select v_id, assigned_to, v_uid, v_uid
    from public.prospects where id = v_id and assigned_to is distinct from v_uid;

    update public.prospects
    set stage = 'sale', stage_changed_at = v_now, sold_at = v_now, assigned_to = v_uid
    where id = v_id;
  end if;

  return jsonb_build_object('id', v_id, 'result', case when v_status = 'active' then 'accepted' else 'duplicate' end)
    || case when v_ref_skipped then jsonb_build_object('referrer', 'skipped') else '{}'::jsonb end;
end;
$function$

;
grant/revoke: postgres=X/postgres authenticated=X/postgres service_role=X/postgres

-- ===== public.get_prospect(uuid) · md5 aac66af1061c74b75acb4debef77f983
CREATE OR REPLACE FUNCTION public.get_prospect(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v public.prospects;
  v_manage boolean;
begin
  select * into v from public.prospects where id = p_id;
  if not found then raise exception 'not_found'; end if;
  v_manage := public.manages_branch(v.branch_id);
  if not public.can_work_prospect(v.branch_id, v.assigned_to) then raise exception 'forbidden'; end if;
  if v.status <> 'active' and not public.leads_branch(v.branch_id) then raise exception 'not_found'; end if;

  return jsonb_build_object(
    'prospect', (
      select jsonb_build_object(
        'id', p.id, 'full_name', p.full_name, 'phone_raw', p.phone_raw, 'phone_norm', p.phone_norm,
        'product_id', p.product_id, 'product_name', pr.name, 'product_group', pr.product_group,
        'channel_id', p.channel_id, 'channel_name', c.name, 'channel_detail', p.channel_detail, 'referrer_id', p.referrer_id, 'referrer', rf.name, 'interest', p.interest,
        'occupation', p.occupation, 'address', p.address, 'branch_id', p.branch_id, 'branch_name', b.name,
        'created_by_name', a.full_name, 'created_by_role', a.role, 'client_created_at', p.client_created_at, 'shift', p.shift,
        'stage', p.stage, 'stage_changed_at', p.stage_changed_at, 'lost_reason', lr.name, 'sold_at', p.sold_at,
        'assigned_to', p.assigned_to, 'assigned_to_name', s.full_name, 'contact_attempts', p.contact_attempts,
        'next_contact_at', p.next_contact_at, 'visit_at', p.visit_at, 'status', p.status,
        'void_reason', p.void_reason, 'voided_at', p.voided_at, 'late_after_deactivation', p.late_after_deactivation)
      from public.prospects p
      join public.branches b on b.id = p.branch_id
      join public.profiles a on a.id = p.created_by
      left join public.products pr on pr.id = p.product_id
      left join public.channels c on c.id = p.channel_id
      left join public.profiles s on s.id = p.assigned_to
      left join public.lost_reasons lr on lr.id = p.lost_reason_id
      left join public.referrers rf on rf.id = p.referrer_id
      where p.id = p_id
    ),
    'can_edit', v_manage and v.status = 'active',
    'can_assign', public.leads_branch(v.branch_id) and v.status = 'active',
    'can_void', public.app_is_active() and public.app_role() = 'admin' and v.status = 'active',
    'can_contact', v.status = 'active' and v.stage not in ('sale', 'lost') or public.can_recapture(v),
    'timeline', coalesce((
      select jsonb_agg(t order by t.at desc, t.ord desc) from (
        -- captación
        select 0 as ord, p.client_created_at as at, 'capture' as type, a.full_name as actor,
               jsonb_build_object('channel', c.name, 'detail', p.channel_detail) as data
        from public.prospects p join public.profiles a on a.id = p.created_by left join public.channels c on c.id = p.channel_id
        where p.id = p_id
        union all
        -- asignaciones
        select 1, e.created_at, 'assignment', x.full_name, jsonb_build_object('to', t.full_name, 'from', f.full_name)
        from public.assignment_events e join public.profiles x on x.id = e.actor_id
        left join public.profiles t on t.id = e.to_user left join public.profiles f on f.id = e.from_user
        where e.prospect_id = p_id
        union all
        -- contactos
        select 3, fu.contacted_at, 'contact', x.full_name,
               jsonb_build_object('result', fu.result, 'reject_reason', fu.reject_reason, 'method', fu.method, 'note', fu.note, 'visit_at', fu.visit_at, 'callback_at', fu.callback_at)
        from public.followups fu join public.profiles x on x.id = fu.actor_id
        where fu.prospect_id = p_id
        union all
        -- cambios de etapa (el inicial "captación" ya está arriba)
        select 2, e.created_at, 'stage', x.full_name, jsonb_build_object('from', e.from_stage, 'to', e.to_stage, 'reason', lr.name, 'note', e.note)
        from public.stage_events e join public.profiles x on x.id = e.actor_id left join public.lost_reasons lr on lr.id = e.lost_reason_id
        where e.prospect_id = p_id and e.from_stage is not null
        union all
        -- ediciones de datos
        select 4, l.at, 'edit', x.full_name, jsonb_build_object('old', e.old, 'new', e.new)
        from public.audit_log l left join public.profiles x on x.id = l.actor_id
        cross join lateral (
          select jsonb_object_agg(k, case when k = 'referrer_id'
                   then to_jsonb((select r.name from public.referrers r where r.id = (l.old ->> k)::smallint))
                   else l.old -> k end) as old,
                 jsonb_object_agg(k, case when k = 'referrer_id'
                   then to_jsonb((select r.name from public.referrers r where r.id = (l.new ->> k)::smallint))
                   else l.new -> k end) as new
          from jsonb_object_keys(l.new) k
          where k in ('full_name', 'phone_raw', 'product_id', 'channel_id', 'channel_detail', 'interest', 'occupation', 'address', 'referrer_id')
        ) e
        where l.table_name = 'prospects' and l.row_id = p_id and e.new is not null
        union all
        -- intentos de registrar el mismo teléfono (rechazados por duplicado)
        select 5, d.received_at, 'duplicate', x.full_name, jsonb_build_object('name', d.full_name, 'branch', b.name)
        from public.prospects d join public.profiles x on x.id = d.created_by join public.branches b on b.id = d.branch_id
        where d.duplicate_of = p_id
      ) t
    ), '[]'::jsonb)
  );
end;
$function$

;
grant/revoke: postgres=X/postgres authenticated=X/postgres service_role=X/postgres

-- ===== public.my_contacts() · md5 e53135daaf62a120928d9e982f827a69
CREATE OR REPLACE FUNCTION public.my_contacts()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.app_is_active() or not public.can_follow_up() then raise exception 'forbidden'; end if;
  return coalesce((
    select jsonb_agg(row_to_json(x) order by x.client_created_at)
    from (
      select p.id, p.full_name, p.phone_raw, p.phone_norm, p.stage, p.contact_attempts, p.next_contact_at, p.visit_at,
             p.client_created_at, p.interest, p.product_id, pr.name as product_name, c.name as channel_name, a.full_name as created_by_name, rf.name as referrer_name, asg.full_name as assigned_by_name, coalesce(ae.created_at, p.client_created_at) as assigned_at,
             fu.full_name as reassigned_from_name,
             case when not exists (select 1 from public.followups f0 where f0.prospect_id = p.id)
                  then coalesce(fa.first_at, p.client_created_at) end as waiting_since,
             (select count(*) from public.followups f where f.prospect_id = p.id) as contacts_count,
             lf.result as last_result, lf.method as last_method, lf.note as last_note, lf.contacted_at as last_contacted_at,
             exists (select 1 from public.contact_priorities cp
                     where cp.prospect_id = p.id and cp.agent_id = auth.uid()
                       and cp.day = (now() at time zone 'America/La_Paz')::date) as priority_today
      from public.prospects p
      join public.profiles a on a.id = p.created_by
      left join public.products pr on pr.id = p.product_id
      left join public.channels c on c.id = p.channel_id
      left join public.referrers rf on rf.id = p.referrer_id
      left join lateral (
        select ap.full_name from public.assignment_events e
        join public.profiles ap on ap.id = e.actor_id
        where e.prospect_id = p.id and e.to_user = auth.uid() and e.actor_id <> auth.uid()
          and not exists (select 1 from public.assignment_events e2
                          where e2.prospect_id = p.id and e2.created_at > e.created_at)
        order by e.created_at desc limit 1
      ) asg on true
      left join lateral (
        select e.created_at, e.from_user from public.assignment_events e
        where e.prospect_id = p.id and e.to_user = auth.uid()
        order by e.created_at desc limit 1
      ) ae on true
      left join public.profiles fu on fu.id = ae.from_user and ae.from_user <> auth.uid()
      left join lateral (
        select min(e.created_at) as first_at from public.assignment_events e where e.prospect_id = p.id
      ) fa on true
      left join lateral (
        select f.result, f.method, f.note, f.contacted_at from public.followups f
        where f.prospect_id = p.id order by f.contacted_at desc limit 1
      ) lf on true
      where p.assigned_to = auth.uid() and p.status = 'active' and p.stage not in ('sale', 'lost')
      limit 1000
    ) x
  ), '[]'::jsonb);
end;
$function$

;
grant/revoke: postgres=X/postgres authenticated=X/postgres service_role=X/postgres

-- ===== public.my_closed_contacts() · md5 bc196c8fe8b94c2437b2a14e36bec83a
CREATE OR REPLACE FUNCTION public.my_closed_contacts()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.app_is_active() or not public.can_follow_up() then raise exception 'forbidden'; end if;
  return coalesce((
    select jsonb_agg(row_to_json(x) order by x.stage_changed_at desc)
    from (
      select p.id, p.full_name, p.phone_raw, p.phone_norm, p.stage, 0 as contact_attempts, null::timestamptz as next_contact_at,
             null::timestamptz as visit_at, p.client_created_at, p.interest, p.product_id, pr.name as product_name,
             c.name as channel_name, a.full_name as created_by_name,
             (select count(*) from public.followups f where f.prospect_id = p.id) as contacts_count,
             lf.result as last_result, lf.method as last_method, lf.note as last_note, lf.contacted_at as last_contacted_at,
             p.stage_changed_at, p.sold_at, lr.name as lost_reason
      from public.prospects p
      join public.profiles a on a.id = p.created_by
      left join public.products pr on pr.id = p.product_id
      left join public.channels c on c.id = p.channel_id
      left join public.lost_reasons lr on lr.id = p.lost_reason_id
      left join lateral (
        select f.result, f.method, f.note, f.contacted_at from public.followups f
        where f.prospect_id = p.id order by f.contacted_at desc limit 1
      ) lf on true
      where p.assigned_to = auth.uid() and public.can_recapture(p)
      order by p.stage_changed_at desc
      limit 500
    ) x
  ), '[]'::jsonb);
end;
$function$

;
grant/revoke: postgres=X/postgres authenticated=X/postgres service_role=X/postgres

-- ===== public.list_followup_status(jsonb,integer,integer) · md5 d67d3eda01b67332aa4ed0b5d5aec186
CREATE OR REPLACE FUNCTION public.list_followup_status(f jsonb DEFAULT '{}'::jsonb, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  tz constant text := 'America/La_Paz';
  v_today date := (now() at time zone tz)::date;
  v_branch smallint;
  v_from date;
  v_to date;
  v_q text := nullif(trim(coalesce(f ->> 'q', '')), '');
  v_qdigits text;
  v_created_by uuid := nullif(f ->> 'created_by', '')::uuid;
  v_no_channel boolean := coalesce(f ->> 'channel_id', '') = 'none';
  v_channel smallint;
  v_assigned text := nullif(f ->> 'assigned', '');
  v_tab text := nullif(f ->> 'tab', '');
  v_stages public.prospect_stage[];
  v_interest text := nullif(f ->> 'interest', '');
  v_attempts text := nullif(f ->> 'attempts', '');
  v_overdue boolean := coalesce(nullif(f ->> 'overdue', '')::boolean, false);
  v_stale integer := nullif(f ->> 'stale_days', '')::integer;
  v_reason smallint := nullif(f ->> 'lost_reason_id', '')::smallint;
  v_referrer text := nullif(f ->> 'referrer', '');
  v_product integer := nullif(f ->> 'product_id', '')::integer;
  v_basis text := coalesce(nullif(f ->> 'date_basis', ''), 'registered');
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total bigint;
  v_by_tab jsonb;
  v_rows jsonb;
begin
  if not public.app_is_active() or not public.is_branch_lead() then raise exception 'forbidden'; end if;

  v_branch := public.scoped_branch(nullif(f ->> 'branch_id', '')::smallint);
  if not v_no_channel then v_channel := nullif(f ->> 'channel_id', '')::smallint; end if;

  v_from := coalesce(nullif(f ->> 'from', '')::date, v_today);
  v_to := coalesce(nullif(f ->> 'to', '')::date, v_from);
  if v_to < v_from or v_to - v_from > 366 then raise exception 'invalid_input' using detail = 'to'; end if;

  v_stages := case v_tab
    when 'sin_contactar' then array['capture']::public.prospect_stage[]
    when 'seguimiento' then array['followup', 'recapture']::public.prospect_stage[]
    when 'potencial' then array['interested']::public.prospect_stage[]
    when 'venta' then array['sale']::public.prospect_stage[]
    when 'sin_interes' then array['lost']::public.prospect_stage[]
  end;
  if v_tab is not null and v_stages is null then raise exception 'invalid_input' using detail = 'tab'; end if;
  if v_basis not in ('registered', 'assigned', 'last_contact', 'next_contact') then
    raise exception 'invalid_input' using detail = 'date_basis';
  end if;
  if v_interest is not null and v_interest not in ('high', 'medium', 'low', 'none') then
    raise exception 'invalid_input' using detail = 'interest';
  end if;
  if v_attempts is not null and v_attempts not in ('0', '1-2', '3+') then
    raise exception 'invalid_input' using detail = 'attempts';
  end if;
  if v_stale is not null and v_stale not in (3, 7, 15, 30) then
    raise exception 'invalid_input' using detail = 'stale_days';
  end if;

  if v_q is not null then
    v_q := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');
    v_qdigits := nullif(public.normalize_phone(v_q), '');
    if v_qdigits is not null and length(v_qdigits) < 3 then v_qdigits := null; end if;
  end if;

  with scope as (               -- todos los filtros menos la pestaña
    select p.*,
           lf.contacted_at as last_contacted_at, lf.method as last_method, lf.result as last_result,
           lf.note as last_note, lf.actor_id as last_actor_id,
           (select count(*) from public.followups c where c.prospect_id = p.id) as contacts_total,
           (p.stage not in ('sale', 'lost') and p.next_contact_at is not null and p.next_contact_at < now()) as overdue,
           v_today - (coalesce(lf.contacted_at, p.client_created_at) at time zone tz)::date as days_without_contact
    from public.prospects p
    left join lateral (
      select fu.contacted_at, fu.method, fu.result, fu.note, fu.actor_id
      from public.followups fu
      where fu.prospect_id = p.id
      order by fu.contacted_at desc, fu.created_at desc
      limit 1
    ) lf on true
    cross join lateral (
      select case v_basis
               when 'assigned' then (select max(e.created_at) from public.assignment_events e
                                       where e.prospect_id = p.id and e.to_user = p.assigned_to)
               when 'last_contact' then lf.contacted_at
               when 'next_contact' then p.next_contact_at
             end as basis_at
    ) bd
    where p.status = 'active'
      and (v_branch is null or p.branch_id = v_branch)
      and (v_basis <> 'registered' or (p.client_created_at >= (v_from::timestamp at time zone tz)
                                         and p.client_created_at < ((v_to + 1)::timestamp at time zone tz)))
      and (v_basis = 'registered' or (bd.basis_at >= (v_from::timestamp at time zone tz)
                                        and bd.basis_at < ((v_to + 1)::timestamp at time zone tz)))
      and (v_created_by is null or p.created_by = v_created_by)
      and ((v_channel is null and not v_no_channel) or (v_no_channel and p.channel_id is null) or p.channel_id = v_channel)
      and (v_assigned is null or (v_assigned = 'none' and p.assigned_to is null)
           or (v_assigned <> 'none' and p.assigned_to::text = v_assigned))
      and (v_interest is null or (v_interest = 'none' and p.interest is null) or p.interest::text = v_interest)
      and (v_attempts is null
           or (v_attempts = '0' and p.contact_attempts = 0)
           or (v_attempts = '1-2' and p.contact_attempts between 1 and 2)
           or (v_attempts = '3+' and p.contact_attempts >= 3))
      and (v_reason is null or p.lost_reason_id = v_reason)
      and (v_product is null or p.product_id = v_product)
      and (v_referrer is null or (v_referrer = 'any' and p.referrer_id is not null)
           or (v_referrer ~ '^[0-9]{1,5}$' and p.referrer_id = v_referrer::integer))
      and (v_q is null or p.full_name ilike '%' || v_q || '%'
           or (v_qdigits is not null and p.phone_norm like '%' || v_qdigits || '%'))
  ),
  filtered as (
    select * from scope s
    where (not v_overdue or s.overdue) and (v_stale is null or s.days_without_contact > v_stale)
  ),
  base as (
    select * from filtered s where (v_tab is null and s.stage <> 'lost') or s.stage = any (v_stages)
  ),
  page as (
    select b.id, b.full_name, b.phone_raw, br.name as branch_name,
           b.assigned_to, asg.full_name as assigned_to_name,
           b.stage, b.interest, b.contact_attempts as no_answer_streak, b.contacts_total,
           b.last_contacted_at, b.last_method, b.last_result, b.last_note, la.full_name as last_actor_name,
           b.next_contact_at, b.overdue, b.days_without_contact,
           lr.name as lost_reason, b.client_created_at, ch.name as channel_name, au.full_name as created_by_name,
           rf.name as referrer_name, b.channel_detail, pr.name as product_name, au.role as created_by_role
    from base b
    join public.branches br on br.id = b.branch_id
    join public.profiles au on au.id = b.created_by
    left join public.profiles asg on asg.id = b.assigned_to
    left join public.profiles la on la.id = b.last_actor_id
    left join public.channels ch on ch.id = b.channel_id
    left join public.lost_reasons lr on lr.id = b.lost_reason_id
    left join public.referrers rf on rf.id = b.referrer_id
    left join public.products pr on pr.id = b.product_id
    order by b.overdue desc, case when b.overdue then b.next_contact_at end, b.days_without_contact desc, b.client_created_at, b.id
    limit v_limit offset v_offset
  )
  select (select count(*) from base),
         (select jsonb_build_object(
            'sin_contactar', count(*) filter (where stage = 'capture'),
            'seguimiento', count(*) filter (where stage in ('followup', 'recapture')),
            'potencial', count(*) filter (where stage = 'interested'),
            'venta', count(*) filter (where stage = 'sale'),
            'sin_interes', count(*) filter (where stage = 'lost'),
            'todos', count(*) filter (where stage <> 'lost')) from filtered),
         coalesce((select jsonb_agg(row_to_json(pg)
                     order by pg.overdue desc, case when pg.overdue then pg.next_contact_at end,
                              pg.days_without_contact desc, pg.client_created_at, pg.id)
                   from page pg), '[]'::jsonb)
  into v_total, v_by_tab, v_rows;

  return jsonb_build_object('total', v_total, 'by_tab', v_by_tab, 'rows', v_rows);
end;
$function$

;
-- ACL: {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}
