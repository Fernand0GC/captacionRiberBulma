-- Cuerpos vigentes en PRODUCCIÓN (2026-12-14, solo lectura). Base para create or replace.

CREATE OR REPLACE FUNCTION public._alert_branches(p_profile uuid)
 RETURNS smallint[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(array_agg(b.id order by b.id), '{}'::smallint[])
  from public.profiles p join public.branches b on (
    (p.role in ('branch_manager', 'field_supervisor') and b.id = p.branch_id)
    or (p.role = 'sales_lead' and exists (select 1 from public.profile_branches pb
      where pb.profile_id = p.id and pb.branch_id = b.id))
    or (p.role in ('general_manager', 'admin') and b.active)
  ) where p.id = p_profile and p.active;
$function$
;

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
;

CREATE OR REPLACE FUNCTION public.org_calendar(p_from date, p_to date, p_branch smallint DEFAULT NULL::smallint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$
;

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
        'notes', a.notes, 'lead_id', a.lead_id, 'lead', public.branch_lead_names(a.branch_id),
        'can_replan', public.org_can_replan(a.branch_id, a.work_date),
        -- spec 032, criterio 15: mostrar Resultado con el mismo permiso y fecha de inicio.
        'can_set_result', (public.org_can_replan(a.branch_id, a.work_date)
          or (a.work_date < public.org_day_close_since() and public.manages_org(a.branch_id)))
          -- spec 039: el auxiliar registra sus tareas de hoy mientras otro no haya corregido.
          or (v_role in ('field_assistant', 'field_supervisor', 'branch_manager') and a.profile_id = auth.uid()
            and a.work_date = (now() at time zone 'America/La_Paz')::date
            and (a.result_by is null or a.result_by = auth.uid()))
      ) || jsonb_build_object('goal_na', a.goal_na, 'share_goal_na', a.share_goal_na, 'call_list', a.call_list, 'calls_made', a.calls_made,
        'uses_call_list', public.org_call_list_flag(a.channel_id, a.subchannel_id)) order by a.work_date, b.name, p.full_name, a.profile_id, a.shift, a.start_time nulls last)
      from public.org_assignments a
      join public.branches b on b.id = a.branch_id
      join public.profiles p on p.id = a.profile_id
      join public.org_strategies s on s.id = a.strategy_id
      join public.org_channels c on c.id = a.channel_id
      left join public.org_subchannels sc on sc.id = a.subchannel_id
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
;

CREATE OR REPLACE FUNCTION public.referral_branches(p_branch smallint)
 RETURNS smallint[]
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v smallint[];
begin
  if not public.app_is_active() then raise exception 'forbidden'; end if;
  if p_branch is not null then
    if not public.can_see_referrals(p_branch) then raise exception 'forbidden'; end if;
    return array[p_branch];
  end if;
  if public.is_global() then
    select array_agg(b.id order by b.id) into v from public.branches b;
  elsif public.app_role() = 'sales_lead' then
    select array_agg(pb.branch_id order by pb.branch_id) into v from public.profile_branches pb where pb.profile_id = auth.uid();
  elsif public.has_permission('referrals') then
    v := array[public.app_branch()];
  end if;
  if v is null then raise exception 'forbidden'; end if;
  return v;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.scoped_branches(p_requested smallint)
 RETURNS smallint[]
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v smallint[];
begin
  case public.app_role()
    when 'branch_manager', 'field_supervisor' then
      if p_requested is not null and p_requested <> public.app_branch() then raise exception 'forbidden'; end if;
      return array[public.app_branch()];
    when 'sales_lead' then
      if p_requested is null then
        select array_agg(pb.branch_id order by pb.branch_id) into v
        from public.profile_branches pb where pb.profile_id = auth.uid();
        if v is null then raise exception 'forbidden'; end if;
        return v;
      end if;
      if not public.manages_branch(p_requested) then raise exception 'forbidden'; end if;
      return array[p_requested];
    else
      return case when p_requested is null then null else array[p_requested] end;
  end case;
end;
$function$
;
