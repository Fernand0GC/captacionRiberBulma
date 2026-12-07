-- Cuerpos vigentes en la base local (2026-12-07), solo como referencia para la spec 053. No es una migración.

-- ===== public.manages_org(smallint)
CREATE OR REPLACE FUNCTION public.manages_org(p_branch smallint)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.manages_branch(p_branch)
    or (public.app_is_active() and public.app_role() = 'field_supervisor' and public.app_branch() = p_branch)
$function$


-- ===== public.org_can_replan(smallint,date)
CREATE OR REPLACE FUNCTION public.org_can_replan(p_branch smallint, p_day date)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.manages_org(p_branch) and (
    public.app_role() in ('general_manager', 'admin', 'sales_lead')
    or p_day >= (now() at time zone 'America/La_Paz')::date
    or public.has_permission('replan_past')
  )
$function$


-- ===== public.permission_applies(text,text)
CREATE OR REPLACE FUNCTION public.permission_applies(p_permission text, p_role text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case p_permission
    when 'referrals' then p_role in ('branch_manager', 'field_supervisor')
    when 'replan_past' then p_role = 'branch_manager'
    else false
  end
$function$


-- ===== public.permission_set(uuid,text,boolean)
CREATE OR REPLACE FUNCTION public.permission_set(p_profile uuid, p_permission text, p_on boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_admin uuid := public.acting_admin();
  -- Sistemas y Gerente: cualquier persona. Sistemas actuando como otro, también.
  v_global boolean := v_admin is not null or (public.app_is_active() and public.app_role() in ('admin', 'general_manager'));
  v_t public.profiles;
  v_changed boolean;
begin
  -- El jefe de ventas tiene ambos permisos por su rol, así que puede darlos (solo en sus sucursales, abajo).
  if not v_global and not (public.app_is_active() and public.app_role() = 'sales_lead') then
    raise exception 'forbidden';
  end if;
  if p_permission is null or p_permission not in ('replan_past', 'referrals') or p_on is null then
    raise exception 'invalid_input' using detail = 'permission';
  end if;
  select * into v_t from public.profiles where id = p_profile;
  if not found then raise exception 'invalid_input' using detail = 'profile'; end if;
  -- Primero el alcance: a un jefe no se le dice nada de personas de sucursales ajenas.
  if not v_global and not public.manages_branch(v_t.branch_id) then raise exception 'forbidden'; end if;
  if p_on then
    if not public.permission_applies(p_permission, v_t.role::text) then
      raise exception 'invalid_input' using detail = 'role';
    end if;
    if not v_t.active then raise exception 'invalid_input' using detail = 'inactive'; end if;
    insert into public.profile_permissions (profile_id, permission, granted_by)
    values (p_profile, p_permission, coalesce(v_admin, auth.uid()))
    on conflict do nothing;
  else
    delete from public.profile_permissions where profile_id = p_profile and permission = p_permission;
  end if;
  v_changed := found;

  -- Solo lo que cambió. actor_id = quien aparece en la sesión; acting_by (por defecto) = el admin real si actúa.
  if v_changed then
    insert into public.audit_log (table_name, row_id, actor_id, old, new)
    values ('profile_permissions', p_profile, auth.uid(),
            case when p_on then null else jsonb_build_object('permission', p_permission) end,
            case when p_on then jsonb_build_object('permission', p_permission) else null end);
  end if;
  return jsonb_build_object('changed', v_changed);
end;
$function$


-- ===== public.org_report_result(uuid,integer,integer,boolean,text)
CREATE OR REPLACE FUNCTION public.org_report_result(p_id uuid, p_result integer, p_share_result integer, p_done boolean, p_notes text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_branch smallint;
  v_day date;
  v_profile uuid;
  v_result_by uuid;
  v_manager boolean;
  v_own boolean;
  v_notes text := nullif(trim(p_notes), '');
begin
  select branch_id, work_date, profile_id, result_by
    into v_branch, v_day, v_profile, v_result_by
  from public.org_assignments where id = p_id;
  if not found then raise exception 'not_found'; end if;
  v_manager := public.org_can_replan(v_branch, v_day)
    or (v_day < public.org_day_close_since() and public.manages_org(v_branch));
  v_own := public.app_is_active() and public.app_role() = 'field_assistant' and v_profile = auth.uid()
    and v_day = (now() at time zone 'America/La_Paz')::date;
  if not v_manager and not v_own then raise exception 'forbidden'; end if;
  if not v_manager and v_result_by is not null and v_result_by <> auth.uid() then
    raise exception 'result_locked';
  end if;
  if p_result is not null and p_result not between 0 and 9999 then raise exception 'invalid_input' using detail = 'result'; end if;
  if p_share_result is not null and p_share_result not between 0 and 9999 then
    raise exception 'invalid_input' using detail = 'share_result';
  end if;
  if v_notes is not null and length(v_notes) > 300 then raise exception 'invalid_input' using detail = 'notes'; end if;
  update public.org_assignments set result = p_result, share_result = p_share_result, done = p_done, result_notes = v_notes,
    result_notes_by = case when v_notes is null then null
      when result_notes is distinct from v_notes then auth.uid() else result_notes_by end,
    updated_by = auth.uid(), updated_at = now(),
    result_by = case when p_result is null and p_share_result is null and p_done is null then null else auth.uid() end,
    result_at = case when p_result is null and p_share_result is null and p_done is null then null else now() end
  where id = p_id;
end;
$function$


-- ===== public.org_review_sign(uuid,integer,uuid,text)
CREATE OR REPLACE FUNCTION public.org_review_sign(p_id uuid, p_version integer, p_request uuid, p_text text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_a public.org_assignments%rowtype;
  v_existing public.org_assignment_reviews%rowtype;
  v_id uuid;
  v_text text := nullif(btrim(p_text), '');
begin
  select * into v_a from public.org_assignments where id = p_id for update;
  if not found then raise exception 'not_found'; end if;
  if not public.app_is_active() or not public.manages_org(v_a.branch_id) or v_a.profile_id = auth.uid() then
    raise exception 'forbidden';
  end if;
  select * into v_existing from public.org_assignment_reviews where id = p_request;
  if found then
    if v_existing.author_id <> auth.uid() or v_existing.assignment_id <> p_id
      or v_existing.kind = 'reply' then raise exception 'forbidden'; end if;
    return v_existing.id;
  end if;
  if p_version is distinct from v_a.review_version then raise exception 'review_changed'; end if;
  if length(v_text) > 300 then raise exception 'invalid_input' using detail = 'text'; end if;
  if p_request is null then raise exception 'invalid_input' using detail = 'request'; end if;
  if v_text is null then
    select id into v_id from public.org_assignment_reviews
    where assignment_id = p_id and author_id = auth.uid() and kind in ('seen', 'observation')
      and version = v_a.review_version order by created_at desc, id limit 1;
    if found then return v_id; end if;
  end if;
  insert into public.org_assignment_reviews(id, assignment_id, kind, author_id, author_name, version, text)
  values (p_request, p_id, case when v_text is null then 'seen' else 'observation' end,
    auth.uid(), (select full_name from public.profiles where id = auth.uid()), v_a.review_version, v_text);
  return p_request;
end;
$function$


-- ===== public.org_review_sign_many(jsonb)
CREATE OR REPLACE FUNCTION public.org_review_sign_many(p_items jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_item record;
  v_count integer := 0;
  v_request uuid;
  v_id uuid;
begin
  if not public.app_is_active() then raise exception 'forbidden'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'invalid_input' using detail = 'items';
  end if;
  if jsonb_array_length(p_items) > 50 then raise exception 'invalid_input' using detail = 'items'; end if;
  -- Validar antes de convertir; orden estable de bloqueos para grupos concurrentes.
  if exists (select 1 from jsonb_array_elements(p_items) e
    where jsonb_typeof(e) <> 'object' or e ->> 'id' is null or e ->> 'version' is null
      or jsonb_typeof(e -> 'version') <> 'number' or (e ->> 'version') !~ '^-?[0-9]+$') then
    raise exception 'invalid_input' using detail = 'items';
  end if;
  for v_item in select (e ->> 'id')::uuid as id, (e ->> 'version')::integer as version
    from jsonb_array_elements(p_items) e order by (e ->> 'id')::uuid
  loop
    v_request := gen_random_uuid();
    v_id := public.org_review_sign(v_item.id, v_item.version, v_request);
    if v_id = v_request then v_count := v_count + 1; end if;
  end loop;
  return v_count;
exception when invalid_text_representation or numeric_value_out_of_range then
  raise exception 'invalid_input' using detail = 'items';
end;
$function$


-- ===== public.org_review_summary(uuid[])
CREATE OR REPLACE FUNCTION public.org_review_summary(p_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if cardinality(p_ids) > 1000 then raise exception 'invalid_input' using detail = 'ids'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id', a.id, 'version', a.review_version,
    'observations', (select count(*) from public.org_assignment_reviews r
      where r.assignment_id = a.id and r.kind = 'observation'),
    'signers', (select count(distinct r.author_id) from public.org_assignment_reviews r
      where r.assignment_id = a.id and r.kind in ('seen', 'observation')),
    'my_version', (select max(r.version) from public.org_assignment_reviews r
      where r.assignment_id = a.id and r.author_id = auth.uid() and r.kind in ('seen', 'observation')),
    'can_sign', public.manages_org(a.branch_id) and a.profile_id <> auth.uid(),
    'can_reply', a.profile_id = auth.uid() and exists (select 1 from public.org_assignment_reviews r
      where r.assignment_id = a.id and r.kind = 'observation')
  ) order by a.id) from public.org_assignments a
  where a.id = any(p_ids) and public.app_is_active()
    and (a.profile_id = auth.uid() or public.manages_org(a.branch_id))), '[]'::jsonb);
end;
$function$


-- ===== public.org_review_thread(uuid)
CREATE OR REPLACE FUNCTION public.org_review_thread(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_a public.org_assignments%rowtype;
begin
  select * into v_a from public.org_assignments where id = p_id;
  if not found then raise exception 'not_found'; end if;
  if not public.app_is_active() or not (v_a.profile_id = auth.uid() or public.manages_org(v_a.branch_id)) then
    raise exception 'forbidden';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id', r.id, 'kind', r.kind, 'author_id', r.author_id, 'author_name', r.author_name,
    'created_at', r.created_at, 'version', r.version, 'text', r.text, 'reply_to', r.reply_to
  ) order by r.created_at, r.id) from public.org_assignment_reviews r where r.assignment_id = p_id), '[]'::jsonb);
end;
$function$


-- ===== public.org_review_inbox()
CREATE OR REPLACE FUNCTION public.org_review_inbox()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.app_is_active() then raise exception 'forbidden'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc, x.id) from (
    select r.id, r.kind, r.assignment_id, a.work_date, b.name as branch,
      coalesce(s.name, c.name) as activity, r.author_name, r.text, r.created_at
    from public.org_assignment_reviews r
    join public.org_assignments a on a.id = r.assignment_id
    join public.branches b on b.id = a.branch_id
    join public.org_channels c on c.id = a.channel_id
    left join public.org_subchannels s on s.id = a.subchannel_id
    left join public.org_assignment_reviews parent on parent.id = r.reply_to
    where r.created_at >= now() - interval '7 days' and r.author_id <> auth.uid()
      and (a.profile_id = auth.uid() or public.manages_org(a.branch_id))
      and ((r.kind = 'observation' and a.profile_id = auth.uid())
        or (r.kind = 'reply' and parent.author_id = auth.uid()))
    order by r.created_at desc, r.id limit 50
  ) x), '[]'::jsonb);
end;
$function$


-- ===== public.manages_branch(smallint)
CREATE OR REPLACE FUNCTION public.manages_branch(b smallint)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.app_is_active() and (
    public.is_global()
    or (public.app_role() = 'branch_manager' and public.app_branch() = b)
    or (public.app_role() = 'sales_lead'
        and exists (select 1 from public.profile_branches pb where pb.profile_id = auth.uid() and pb.branch_id = b))
  )
$function$

-- ===== constraint
profile_permissions_granted_by_fkey: FOREIGN KEY (granted_by) REFERENCES profiles(id)
profile_permissions_permission_check: CHECK ((permission = ANY (ARRAY['replan_past'::text, 'referrals'::text])))
profile_permissions_pkey: PRIMARY KEY (profile_id, permission)
profile_permissions_profile_id_fkey: FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE

-- ===== public.org_list(date,date,smallint[])
CREATE OR REPLACE FUNCTION public.org_list(p_from date, p_to date, p_branches smallint[] DEFAULT NULL::smallint[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_role public.app_role := public.app_role();
  v_branches smallint[];
  v_own_only boolean := false;
begin
  if not public.app_is_active() or v_role is null or v_role = 'field_volunteer' then raise exception 'forbidden'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 30 then
    raise exception 'invalid_input' using detail = 'range';
  end if;

  if v_role in ('general_manager', 'admin') then
    v_branches := case when coalesce(cardinality(p_branches), 0) = 0
                       then (select array_agg(b.id) from public.branches b) else p_branches end;
  elsif v_role = 'sales_lead' then
    if coalesce(cardinality(p_branches), 0) = 0 then
      select array_agg(pb.branch_id) into v_branches from public.profile_branches pb where pb.profile_id = auth.uid();
    else
      if exists (select 1 from unnest(p_branches) b where not public.manages_branch(b)) then raise exception 'forbidden'; end if;
      v_branches := p_branches;
    end if;
  else
    -- Encargado, supervisor y auxiliar: solo su sucursal. Cobros no tiene sucursal propia: prohibido.
    if public.app_branch() is null
      or (coalesce(cardinality(p_branches), 0) > 0 and p_branches <> array[public.app_branch()]) then
      raise exception 'forbidden';
    end if;
    v_branches := array[public.app_branch()];
    v_own_only := v_role = 'field_assistant';
  end if;

  return jsonb_build_object(
    'can_manage', exists (select 1 from unnest(coalesce(v_branches, '{}')) b where public.manages_org(b)),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'branch_id', a.branch_id, 'branch', b.name, 'work_date', a.work_date, 'shift', a.shift,
        'start_time', to_char(a.start_time, 'HH24:MI'), 'end_time', to_char(a.end_time, 'HH24:MI'),
        'profile_id', a.profile_id, 'person', p.full_name,
        'strategy_id', a.strategy_id, 'strategy', s.name, 'channel_id', a.channel_id, 'channel', c.name,
        'subchannel_id', a.subchannel_id, 'subchannel', sc.name,
        'place', a.place, 'goal', a.goal, 'result', a.result,
        -- spec 039: estado y autor del resultado.
        'done', a.done, 'result_by', a.result_by, 'result_by_name', rb.full_name, 'result_at', a.result_at,
        'share_goal', a.share_goal, 'share_result', a.share_result, 'batch_id', a.batch_id,
        'uses_goal', coalesce(sc.uses_goal, c.uses_goal), 'uses_share_goal', coalesce(sc.uses_share_goal, c.uses_share_goal),
        'uses_flyers', c.uses_flyers, 'flyer_ids', to_jsonb(a.flyer_ids),
        'flyers', coalesce((
          select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.full_name) order by f.full_name)
          from public.profiles f where f.id = any (a.flyer_ids)), '[]'::jsonb),
        -- spec 035: incluir también los nombres de freelancers históricos.
        'uses_freelancers', c.uses_freelancers, 'freelancer_ids', to_jsonb(a.freelancer_ids),
        'freelancers', coalesce((
          select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name) order by f.name)
          from public.referrers f where f.id = any (a.freelancer_ids)), '[]'::jsonb),
        'share_verified', a.share_verified, 'share_verified_note', a.share_verified_note,
        'share_verified_by_name', vb.full_name, 'share_verified_at', a.share_verified_at,
        'result_notes', a.result_notes, 'result_notes_by', a.result_notes_by, 'result_notes_by_name', rnb.full_name,
        'notes', a.notes, 'lead_id', a.lead_id, 'lead', l.full_name,
        'can_replan', public.org_can_replan(a.branch_id, a.work_date),
        -- spec 032, criterio 15: mostrar Resultado con el mismo permiso y fecha de inicio.
        'can_set_result', (public.org_can_replan(a.branch_id, a.work_date)
          or (a.work_date < public.org_day_close_since() and public.manages_org(a.branch_id)))
          -- spec 039: el auxiliar registra sus tareas de hoy mientras otro no haya corregido.
          or (v_role = 'field_assistant' and a.profile_id = auth.uid()
            and a.work_date = (now() at time zone 'America/La_Paz')::date
            and (a.result_by is null or a.result_by = auth.uid()))
      ) order by a.work_date, b.name, p.full_name, a.profile_id, a.shift, a.start_time nulls last)
      from public.org_assignments a
      join public.branches b on b.id = a.branch_id
      join public.profiles p on p.id = a.profile_id
      join public.org_strategies s on s.id = a.strategy_id
      join public.org_channels c on c.id = a.channel_id
      left join public.org_subchannels sc on sc.id = a.subchannel_id
      left join public.profiles l on l.id = a.lead_id
      -- spec 039: nombre de quien registró.
      left join public.profiles rb on rb.id = a.result_by
      left join public.profiles rnb on rnb.id = a.result_notes_by
      left join public.profiles vb on vb.id = a.share_verified_by
      where a.branch_id = any (v_branches) and a.work_date between p_from and p_to
        and (not v_own_only or a.profile_id = auth.uid())
    ), '[]'::jsonb)
  );
end;
$function$

