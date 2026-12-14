-- Spec 072: alcance temporal, calendario y auditoría de turnos.
create table public.duty_shifts (
  id uuid primary key default gen_random_uuid(),
  work_date date not null unique,
  profile_id uuid not null references public.profiles(id),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id),
  updated_at timestamptz
);
alter table public.duty_shifts enable row level security;
revoke all on public.duty_shifts from public, anon, authenticated;

create function public._duty_today(p_profile uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.duty_shifts d join public.profiles p on p.id = d.profile_id
    where d.profile_id = p_profile and p.active and p.role = 'sales_lead'
      and d.work_date = (now() at time zone 'America/La_Paz')::date
  )
$$;

create function public.effective_branches(p_profile uuid) returns smallint[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(b.branch_id order by b.branch_id), '{}'::smallint[])
  from (
    select pb.branch_id from public.profile_branches pb where pb.profile_id = p_profile
    union
    select b.id from public.branches b where b.active and public._duty_today(p_profile)
  ) b
$$;

create function public.my_branches() returns smallint[]
language sql stable security definer set search_path = '' as $$
  select case when public.app_is_active() then public.effective_branches(auth.uid())
    else '{}'::smallint[] end
$$;

create function public.duty_today() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.app_is_active() then raise exception 'forbidden'; end if;
  return (
    select jsonb_build_object('work_date', d.work_date, 'profile_id', d.profile_id, 'full_name', p.full_name)
    from public.duty_shifts d join public.profiles p on p.id = d.profile_id
    where d.work_date = (now() at time zone 'America/La_Paz')::date
      and p.active and p.role = 'sales_lead'
  );
end;
$$;

create function public.duty_list(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'America/La_Paz')::date;
  v_edit boolean := public.is_global();
begin
  if not public.app_is_active() or public.app_role() is null
    or public.app_role() not in ('sales_lead', 'general_manager', 'admin') then
    raise exception 'forbidden';
  end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception 'invalid_input'; end if;
  if p_to - p_from > 400 then raise exception 'range_too_long'; end if;
  return jsonb_build_object(
    'today', v_today, 'can_edit', v_edit,
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', d.id, 'work_date', d.work_date, 'profile_id', d.profile_id, 'full_name', p.full_name,
        'created_by_name', c.full_name, 'updated_by_name', u.full_name, 'updated_at', d.updated_at,
        'editable', v_edit and d.work_date >= v_today
      ) order by d.work_date)
      from public.duty_shifts d
      join public.profiles p on p.id = d.profile_id
      join public.profiles c on c.id = d.created_by
      left join public.profiles u on u.id = d.updated_by
      where d.work_date between p_from and p_to
    ), '[]'::jsonb),
    'candidates', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'full_name', p.full_name) order by p.full_name, p.id)
      from public.profiles p where v_edit and p.active and p.role = 'sales_lead'
    ), '[]'::jsonb)
  );
end;
$$;

create function public.duty_set(p_date date, p_profile uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_old public.duty_shifts%rowtype;
  v_new public.duty_shifts%rowtype;
  v_replaced uuid;
  v_name text;
begin
  if not public.app_is_active() or not public.is_global() then raise exception 'forbidden'; end if;
  if p_date is null then raise exception 'invalid_input'; end if;
  if p_date < (now() at time zone 'America/La_Paz')::date then raise exception 'past_date'; end if;
  if not exists (select 1 from public.profiles where id = p_profile and active and role = 'sales_lead') then
    raise exception 'not_sales_lead';
  end if;
  -- Serializa también una fecha aún sin fila, para que old/new reflejen cada reemplazo concurrente.
  perform pg_advisory_xact_lock(72, p_date - date '2000-01-01');
  select * into v_old from public.duty_shifts where work_date = p_date for update;
  insert into public.duty_shifts (work_date, profile_id, created_by)
  values (p_date, p_profile, auth.uid())
  on conflict (work_date) do update
    set profile_id = excluded.profile_id, updated_by = auth.uid(), updated_at = now()
    where public.duty_shifts.profile_id is distinct from excluded.profile_id
  returning * into v_new;
  if not found then
    v_new := v_old;
  else
    if v_old.id is not null then
      v_replaced := v_old.profile_id;
      select full_name into v_name from public.profiles where id = v_replaced;
    end if;
    insert into public.audit_log (table_name, row_id, actor_id, acting_by, old, new)
    values ('duty_shifts', v_new.id, auth.uid(), public.acting_actor(),
      case when v_old.id is null then null else to_jsonb(v_old) end, to_jsonb(v_new));
  end if;
  return jsonb_build_object('id', v_new.id, 'work_date', v_new.work_date, 'profile_id', v_new.profile_id,
    'replaced_profile_id', v_replaced, 'replaced_name', v_name);
end;
$$;

create function public.duty_clear(p_date date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_old public.duty_shifts%rowtype;
begin
  if not public.app_is_active() or not public.is_global() then raise exception 'forbidden'; end if;
  if p_date is null then raise exception 'invalid_input'; end if;
  if p_date < (now() at time zone 'America/La_Paz')::date then raise exception 'past_date'; end if;
  perform pg_advisory_xact_lock(72, p_date - date '2000-01-01');
  delete from public.duty_shifts where work_date = p_date returning * into v_old;
  if not found then raise exception 'not_found'; end if;
  insert into public.audit_log (table_name, row_id, actor_id, acting_by, old, new)
  values ('duty_shifts', v_old.id, auth.uid(), public.acting_actor(), to_jsonb(v_old), null);
end;
$$;

revoke all on function public._duty_today(uuid), public.effective_branches(uuid) from public, anon, authenticated;
revoke all on function public.my_branches(), public.duty_today(), public.duty_list(date, date),
  public.duty_set(date, uuid), public.duty_clear(date) from public, anon;
grant execute on function public.my_branches(), public.duty_today(), public.duty_list(date, date),
  public.duty_set(date, uuid), public.duty_clear(date) to authenticated;

-- CREATE OR REPLACE conserva los grants vigentes de estas seis funciones.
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
    or (p.role = 'sales_lead' and b.id = any(public.effective_branches(p.id)))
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
        and b = any(public.effective_branches(auth.uid())))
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
      v_branches := public.effective_branches(auth.uid());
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
      v_branches := public.effective_branches(auth.uid());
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
    v := nullif(public.effective_branches(auth.uid()), '{}'::smallint[]);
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
        v := nullif(public.effective_branches(auth.uid()), '{}'::smallint[]);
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
