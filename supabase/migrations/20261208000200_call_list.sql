-- Spec 056: listas y resultados de llamadas.
-- Deshacer: restaurar desde codex/vigentes.sql las funciones anteriores (borrar primero
-- org_report_result(uuid, integer, integer, boolean, text, integer) y restaurar sus permisos);
-- después borrar org_call_list_flag y las columnas call_list, calls_made y uses_call_list
-- de sus tablas. Respaldar esas columnas antes: contienen datos nuevos de planificación y resultado.

alter table public.org_channels add column if not exists uses_call_list boolean not null default false;
alter table public.org_subchannels add column if not exists uses_call_list boolean not null default false;
alter table public.org_assignments
  add column if not exists call_list smallint check (call_list is null or call_list between 1 and 9999),
  add column if not exists calls_made smallint check (calls_made is null or calls_made between 0 and 9999);

update public.org_channels c set uses_call_list = true
from public.org_strategies s where c.strategy_id = s.id and s.name = 'Tienda' and c.name = 'Llamadas';
update public.org_subchannels sc set uses_call_list = true
from public.org_channels c join public.org_strategies s on s.id = c.strategy_id
where sc.channel_id = c.id and s.name = 'Tienda' and c.name = 'Llamadas';

create or replace function public.org_call_list_flag(p_channel smallint, p_sub smallint)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select sc.uses_call_list from public.org_subchannels sc where sc.id = p_sub),
    (select c.uses_call_list from public.org_channels c where c.id = p_channel), false)
$$;
revoke all on function public.org_call_list_flag(smallint, smallint) from public, anon, authenticated;

-- ===== org_upsert(jsonb,uuid)
CREATE OR REPLACE FUNCTION public.org_upsert(p jsonb, p_batch uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_old public.org_assignments;
  v_branch smallint;
  v_day date;
  v_shift public.shift;
  v_start time;
  v_end time;
  v_profile uuid := nullif(p ->> 'profile_id', '')::uuid;
  v_strategy smallint := nullif(p ->> 'strategy_id', '')::smallint;
  v_channel smallint := nullif(p ->> 'channel_id', '')::smallint;
  v_sub smallint := nullif(p ->> 'subchannel_id', '')::smallint;
  v_goal integer := nullif(p ->> 'goal', '')::integer;
  v_share integer := nullif(p ->> 'share_goal', '')::integer;
  v_place text := nullif(trim(p ->> 'place'), '');
  v_notes text := nullif(trim(p ->> 'notes'), '');
  v_flyers uuid[] := public.org_flyer_ids(p -> 'flyer_ids');
  v_freelancers smallint[];
  v_flags record;
  v_call_list integer;
  v_calls boolean;
  v_siblings uuid[] := '{}';
  v_moving boolean := false;
begin
  if v_id is null then
    v_branch := nullif(p ->> 'branch_id', '')::smallint;
    v_day := nullif(p ->> 'work_date', '')::date;
    if v_branch is null or not public.manages_org(v_branch) then raise exception 'forbidden'; end if;
    if v_day is null then raise exception 'invalid_input' using detail = 'day'; end if;
  else
    select * into v_old from public.org_assignments where id = v_id;
    if not found then raise exception 'not_found'; end if;
    v_branch := v_old.branch_id;
    v_day := v_old.work_date;
    if not public.org_can_replan(v_branch, v_day) then raise exception 'forbidden'; end if;
    -- La app publicada no manda notes ni flyer_ids: al editar, ausente = se conserva.
    if not p ? 'notes' then v_notes := v_old.notes; end if;
    if v_flyers is null then v_flyers := v_old.flyer_ids; end if;
  end if;
  v_flyers := coalesce(v_flyers, '{}');
  -- spec 035: ausente al editar conserva los ids; validar y normalizar la lista recibida.
  if not p ? 'freelancer_ids' then
    v_freelancers := coalesce(v_old.freelancer_ids, '{}');
  else
    begin
      if jsonb_typeof(p -> 'freelancer_ids') is distinct from 'array' then
        raise exception 'invalid_input' using detail = 'freelancers';
      end if;
      if exists (select 1 from jsonb_array_elements(p -> 'freelancer_ids') x
                 where jsonb_typeof(x) <> 'number' or x::text !~ '^-?[0-9]+$') then
        raise exception 'invalid_input' using detail = 'freelancers';
      end if;
      select coalesce(array_agg(distinct x::smallint order by x::smallint), '{}')
        into v_freelancers from jsonb_array_elements_text(p -> 'freelancer_ids') x;
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'invalid_input' using detail = 'freelancers';
    end;
  end if;


  v_shift := nullif(p ->> 'shift', '')::public.shift;
  if v_shift is null then raise exception 'invalid_input' using detail = 'shift'; end if;
  v_start := nullif(p ->> 'start_time', '')::time;
  v_end := nullif(p ->> 'end_time', '')::time;
  -- 008 (FR-003): inicio y fin obligatorios; fin después de inicio (como antes).
  if v_start is null or v_end is null or v_end <= v_start then
    raise exception 'invalid_input' using detail = 'time';
  end if;
  if not public.org_shift_fits(v_shift, v_start) then raise exception 'shift_time'; end if;
  if v_goal is not null and v_goal not between 0 and 9999 then raise exception 'invalid_input' using detail = 'goal'; end if;
  if v_share is not null and v_share not between 0 and 9999 then raise exception 'invalid_input' using detail = 'share_goal'; end if;
  if v_place is not null and length(v_place) > 200 then raise exception 'invalid_input' using detail = 'place'; end if;
  if v_notes is not null and length(v_notes) > 300 then raise exception 'invalid_input' using detail = 'notes'; end if;

  perform public.org_check(v_branch, v_profile, v_id is null or v_profile is distinct from v_old.profile_id,
    v_strategy, v_channel, v_sub);
  -- 008 (FR-001): si el canal tiene algún subcanal activo, la asignación tiene que tener subcanal.
  if v_sub is null and exists (select 1 from public.org_subchannels sc where sc.channel_id = v_channel and sc.active) then
    raise exception 'invalid_input' using detail = 'subchannel';
  end if;

  if not (select s.uses_place from public.org_strategies s where s.id = v_strategy) then v_place := null; end if;
  -- Metas según la marca efectiva: la que no aplica se guarda vacía. Captación es obligatoria si aplica (004);
  -- compartidas es obligatoria si aplica (030); reemplaza la FR-011 de la 007.
  select * into v_flags from public.org_goal_flags(v_channel, v_sub);
  v_calls := public.org_call_list_flag(v_channel, v_sub);
  if v_calls then
    begin
      v_call_list := nullif(p ->> 'call_list', '')::integer;
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'invalid_input' using detail = 'call_list';
    end;
    if v_call_list is null or v_call_list not between 1 and 9999 then
      raise exception 'invalid_input' using detail = 'call_list';
    end if;
  end if;
  if not v_flags.uses_goal and not v_calls then v_goal := null;
  elsif v_goal is null then raise exception 'invalid_input' using detail = 'goal'; end if;
  if v_calls and v_goal > v_call_list then
    raise exception 'invalid_input' using detail = 'goal_over_list';
  end if;
  if not v_flags.uses_share_goal then v_share := null;
  elsif v_share is null then raise exception 'invalid_input' using detail = 'share_goal'; end if;

  -- Volanteras: solo si el canal las pide; volanteras activas de la sucursal (al editar, también las que ya tenía).
  if not (select c.uses_flyers from public.org_channels c where c.id = v_channel) then
    v_flyers := '{}';
  elsif exists (
    select 1 from unnest(v_flyers) f
    where not (v_id is not null and f = any (v_old.flyer_ids))
      and not exists (select 1 from public.profiles x
                      where x.id = f and x.active and x.role = 'field_volunteer' and x.branch_id = v_branch)) then
    raise exception 'invalid_input' using detail = 'flyers';
  end if;

  -- spec 035: freelancers activos de la sucursal, o los que ya tenía al editar.
  if not (select c.uses_freelancers from public.org_channels c where c.id = v_channel) then
    v_freelancers := '{}';
  elsif exists (
    select 1 from unnest(v_freelancers) f
    where not (v_id is not null and f = any (v_old.freelancer_ids))
      and not exists (select 1 from public.referrers x
                      where x.id = f and x.active and x.kind = 'freelance'
                        and x.merged_into is null and x.branch_id = v_branch)) then
    raise exception 'invalid_input' using detail = 'freelancers';
  end if;

  -- spec 032, obs. 8: exigir resultados solo al crear, después de validar los datos.
  if v_id is null then
    perform public.org_check_results(v_branch, v_day);
  end if;

  -- 011: no dos asignaciones iguales. El candado serializa con otros guardados y con la copia del mismo día.
  perform pg_advisory_xact_lock(hashtext('org_copy_day'), hashtext(v_branch::text || '|' || v_day::text));
  -- La clave vieja se vuelve a leer bajo el candado: otro guardado pudo mover la tarea.
  if v_id is not null then
    select * into v_old from public.org_assignments where id = v_id;
    if not found then raise exception 'not_found'; end if;
    v_moving := v_old.shift is distinct from v_shift or v_old.start_time is distinct from v_start
      or v_old.end_time is distinct from v_end or v_old.profile_id is distinct from v_profile;
    select array_agg(a.id) into v_siblings from public.org_assignments a
    where a.branch_id = v_branch and a.work_date = v_day and a.profile_id = v_old.profile_id
      and a.shift = v_old.shift and a.start_time is not distinct from v_old.start_time
      and a.end_time is not distinct from v_old.end_time;
  end if;
  if v_id is null or v_moving then
    if public.org_slot_clash(v_branch, v_day, v_profile, v_shift, v_start, v_end, v_siblings) then
      raise exception 'schedule_overlap';
    end if;
  end if;
  -- La fila editada usa su catálogo nuevo; las demás hermanas conservan el suyo.
  if exists (
    select 1 from public.org_assignments d
    where d.branch_id = v_branch and d.work_date = v_day and d.profile_id = v_profile and d.shift = v_shift
      and d.start_time = v_start and d.end_time = v_end and d.channel_id = v_channel
      and d.subchannel_id is not distinct from v_sub and (v_id is null or d.id <> v_id)
      and (not v_moving or not (d.id = any(v_siblings))))
    or (v_moving and exists (
      select 1 from public.org_assignments a join public.org_assignments d
        on d.branch_id = v_branch and d.work_date = v_day and d.profile_id = v_profile
        and d.shift = v_shift and d.start_time = v_start and d.end_time = v_end
        and d.channel_id = a.channel_id and d.subchannel_id is not distinct from a.subchannel_id
      where a.id = any(v_siblings) and a.id <> v_id and not (d.id = any(v_siblings))))
    or (v_moving and exists (
      select 1 from public.org_assignments a where a.id = any(v_siblings) and a.id <> v_id
        and a.channel_id = v_channel and a.subchannel_id is not distinct from v_sub)) then
    raise exception 'duplicate_assignment';
  end if;
  if v_moving then
    update public.org_assignments set shift = v_shift, start_time = v_start, end_time = v_end,
      profile_id = v_profile, updated_by = auth.uid(), updated_at = now()
    where id = any(v_siblings);
  end if;

  if v_id is null then
    insert into public.org_assignments (branch_id, work_date, shift, start_time, end_time, profile_id, strategy_id,
      channel_id, subchannel_id, place, goal, call_list, share_goal, notes, flyer_ids, freelancer_ids, batch_id, lead_id, created_by, updated_by)
    values (v_branch, v_day, v_shift, v_start, v_end, v_profile, v_strategy, v_channel, v_sub, v_place, v_goal, v_call_list,
      v_share, v_notes, v_flyers, v_freelancers, p_batch, public.branch_lead(v_branch), auth.uid(), auth.uid())
    returning id into v_id;
  else
    update public.org_assignments set
      shift = v_shift, start_time = v_start, end_time = v_end, profile_id = v_profile, strategy_id = v_strategy,
      channel_id = v_channel, subchannel_id = v_sub, place = v_place, goal = v_goal, call_list = v_call_list, share_goal = v_share,
      notes = v_notes, flyer_ids = v_flyers, freelancer_ids = v_freelancers, updated_by = auth.uid(), updated_at = now()
    where id = v_id;
  end if;
  return v_id;
end;
$function$;


-- ===== org_save_many(jsonb)
CREATE OR REPLACE FUNCTION public.org_save_many(p jsonb)
 RETURNS uuid[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_items jsonb := coalesce(p -> 'items', '[]'::jsonb);
  v_n integer;
  v_batch uuid;
  v_item jsonb;
  v_ids uuid[] := '{}';
begin
  if nullif(p ->> 'id', '') is not null then raise exception 'invalid_input' using detail = 'id'; end if;
  if jsonb_typeof(v_items) <> 'array' then raise exception 'invalid_input' using detail = 'catalog'; end if;
  v_n := jsonb_array_length(v_items);
  if v_n = 0 then
    return array[public.org_upsert(p - 'items' - 'subchannel_id', null)];
  end if;
  if v_n > 20 then raise exception 'invalid_input' using detail = 'catalog'; end if;
  -- Cada ítem lleva su subcanal; repetidos o vacíos no se aceptan.
  if (select count(distinct nullif(i ->> 'subchannel_id', '')) from jsonb_array_elements(v_items) i) <> v_n then
    raise exception 'invalid_input' using detail = 'catalog';
  end if;
  v_batch := case when v_n > 1 then gen_random_uuid() end;
  for v_item in select i from jsonb_array_elements(v_items) i loop
    v_ids := v_ids || public.org_upsert(
      (p - 'items') || jsonb_build_object('subchannel_id', v_item -> 'subchannel_id',
        'goal', v_item -> 'goal', 'call_list', v_item -> 'call_list', 'share_goal', v_item -> 'share_goal'),
      v_batch);
  end loop;
  return v_ids;
end;
$function$;


-- ===== org_copy_day_v2(smallint,date,date)
CREATE OR REPLACE FUNCTION public.org_copy_day_v2(p_branch smallint, p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_total integer;
  v_n integer;
  v_copied integer := 0;
  v_overlap integer := 0;
  v_task record;
  v_batches jsonb;

begin
  if not public.manages_org(p_branch) then raise exception 'forbidden'; end if;
  if p_from is null or p_to is null or p_from = p_to then raise exception 'invalid_input' using detail = 'day'; end if;
  -- spec 032, obs. 8: exigir resultados del último día trabajado antes de copiar.
  perform public.org_check_results(p_branch, p_to);
  perform pg_advisory_xact_lock(hashtext('org_copy_day'), hashtext(p_branch::text || '|' || p_to::text));

  -- Candidatas: asignaciones del origen de personas que siguen activas en la sucursal.
  select count(*) into v_total
  from public.org_assignments a
  join public.profiles p on p.id = a.profile_id and p.active and p.branch_id = p_branch
  where a.branch_id = p_branch and a.work_date = p_from;

  -- Un UUID por carga de origen, compartido aunque sus filas estén en tareas distintas.
  select coalesce(jsonb_object_agg(x.batch_id::text, gen_random_uuid()), '{}'::jsonb) into v_batches
  from (select distinct batch_id from public.org_assignments
    where branch_id = p_branch and work_date = p_from and batch_id is not null) x;
  for v_task in
    select a.profile_id, a.shift, a.start_time, a.end_time, array_agg(a.id) as ids, count(*) as n
    from public.org_assignments a
    join public.profiles p on p.id = a.profile_id and p.active and p.branch_id = p_branch
    where a.branch_id = p_branch and a.work_date = p_from
    group by a.profile_id, a.shift, a.start_time, a.end_time
    order by min(a.start_time), min(a.created_at), a.profile_id, a.shift, a.end_time
  loop
    if public.org_slot_clash(p_branch, p_to, v_task.profile_id, v_task.shift,
      v_task.start_time, v_task.end_time, '{}') then
      v_overlap := v_overlap + v_task.n;
      continue;
    end if;
    with src as (
      select distinct on (a.profile_id, a.shift, a.start_time, a.end_time, a.channel_id, a.subchannel_id) a.*
      from public.org_assignments a
      join public.profiles p on p.id = a.profile_id and p.active and p.branch_id = p_branch
      where a.id = any(v_task.ids)
        and not exists (
          select 1 from public.org_assignments d
          where d.branch_id = p_branch and d.work_date = p_to and d.profile_id = a.profile_id and d.shift = a.shift
            and d.start_time is not distinct from a.start_time and d.end_time is not distinct from a.end_time
            and d.channel_id = a.channel_id and d.subchannel_id is not distinct from a.subchannel_id)
      order by a.profile_id, a.shift, a.start_time, a.end_time, a.channel_id, a.subchannel_id, a.created_at
    )
    insert into public.org_assignments (branch_id, work_date, shift, start_time, end_time, profile_id, strategy_id,
      channel_id, subchannel_id, place, goal, call_list, share_goal, flyer_ids, freelancer_ids, batch_id, lead_id, created_by, updated_by)
    select a.branch_id, p_to, a.shift, a.start_time, a.end_time, a.profile_id, a.strategy_id, a.channel_id,
      a.subchannel_id,
      case when s.uses_place then a.place end,
      case when f.uses_goal or public.org_call_list_flag(a.channel_id, a.subchannel_id) then a.goal end,
      case when public.org_call_list_flag(a.channel_id, a.subchannel_id) then a.call_list end,
      case when f.uses_share_goal then a.share_goal end,
      case when c.uses_flyers then coalesce((
        select array_agg(x.id order by x.id) from public.profiles x
        where x.id = any (a.flyer_ids) and x.active and x.role = 'field_volunteer' and x.branch_id = p_branch), '{}')
      else '{}' end,
      -- spec 035: copiar solo freelancers que siguen disponibles en la sucursal.
      case when c.uses_freelancers then coalesce((
        select array_agg(x.id order by x.id) from public.referrers x
        where x.id = any (a.freelancer_ids) and x.active and x.kind = 'freelance'
          and x.merged_into is null and x.branch_id = p_branch), '{}')
      else '{}' end,
      (v_batches ->> a.batch_id::text)::uuid,
      public.branch_lead(p_branch), auth.uid(), auth.uid()
    from src a
    join public.org_strategies s on s.id = a.strategy_id
    join public.org_channels c on c.id = a.channel_id
    cross join lateral public.org_goal_flags(a.channel_id, a.subchannel_id) f;
    get diagnostics v_n = row_count;
    v_copied := v_copied + v_n;
  end loop;
  return jsonb_build_object('copied', v_copied, 'skipped', v_total - v_copied - v_overlap, 'overlap', v_overlap);
end;
$function$;


-- ===== org_list(date,date,smallint[])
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
          or (v_role in ('field_assistant', 'field_supervisor', 'branch_manager') and a.profile_id = auth.uid()
            and a.work_date = (now() at time zone 'America/La_Paz')::date
            and (a.result_by is null or a.result_by = auth.uid()))
      ) || jsonb_build_object('call_list', a.call_list, 'calls_made', a.calls_made,
        'uses_call_list', public.org_call_list_flag(a.channel_id, a.subchannel_id)) order by a.work_date, b.name, p.full_name, a.profile_id, a.shift, a.start_time nulls last)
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
$function$;


-- ===== org_report_result(uuid,integer,integer,boolean,text)
DROP FUNCTION IF EXISTS public.org_report_result(uuid, integer, integer, boolean, text);
CREATE OR REPLACE FUNCTION public.org_report_result(p_id uuid, p_result integer, p_share_result integer, p_done boolean, p_notes text, p_calls_made integer default null)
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
  v_call_list smallint;
  v_own boolean;
  v_notes text := nullif(trim(p_notes), '');
begin
  select branch_id, work_date, profile_id, result_by, call_list
    into v_branch, v_day, v_profile, v_result_by, v_call_list
  from public.org_assignments where id = p_id;
  if not found then raise exception 'not_found'; end if;
  v_manager := public.org_can_replan(v_branch, v_day)
    or (v_day < public.org_day_close_since() and public.manages_org(v_branch));
  v_own := public.app_is_active() and public.app_role() in ('field_assistant', 'field_supervisor', 'branch_manager') and v_profile = auth.uid()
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
  if v_call_list is not null then
    if (p_result is null) <> (p_calls_made is null)
      or (p_calls_made is not null and p_calls_made not between 0 and 9999) then
      raise exception 'invalid_input' using detail = 'calls_made';
    end if;
    if p_calls_made > v_call_list then raise exception 'invalid_input' using detail = 'calls_over_list'; end if;
    if p_result > p_calls_made then raise exception 'invalid_input' using detail = 'result_over_calls'; end if;
  else
    p_calls_made := null;
  end if;
  update public.org_assignments set calls_made = p_calls_made, result = p_result, share_result = p_share_result, done = p_done, result_notes = v_notes,
    result_notes_by = case when v_notes is null then null
      when result_notes is distinct from v_notes then auth.uid() else result_notes_by end,
    updated_by = auth.uid(), updated_at = now(),
    result_by = case when p_result is null and p_share_result is null and p_done is null and p_calls_made is null then null else auth.uid() end,
    result_at = case when p_result is null and p_share_result is null and p_done is null and p_calls_made is null then null else now() end
  where id = p_id;
end;
$function$;


-- ===== org_add_subchannel(smallint,smallint,text)
CREATE OR REPLACE FUNCTION public.org_add_subchannel(p_branch smallint, p_channel smallint, p_name text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_name text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_found public.org_subchannels;
  v_channel public.org_channels;
  v_id smallint;
begin
  if p_branch is null or not public.manages_org(p_branch) then raise exception 'forbidden'; end if;
  select c.* into v_channel from public.org_channels c join public.org_strategies s on s.id = c.strategy_id
  where c.id = p_channel and c.active and s.active;
  if p_channel is null or not found then raise exception 'invalid_input' using detail = 'catalog'; end if;
  if length(v_name) not between 2 and 80 then raise exception 'invalid_input' using detail = 'name'; end if;

  select * into v_found from public.org_subchannels sc
  where sc.channel_id = p_channel and public.org_norm(sc.name) = public.org_norm(v_name)
  order by sc.active desc, sc.id limit 1;
  if found then
    if not v_found.active then raise exception 'invalid_input' using detail = 'inactive_subchannel'; end if;
    return jsonb_build_object('id', v_found.id, 'existed', true);
  end if;

  insert into public.org_subchannels (channel_id, name, sort, uses_goal, uses_share_goal, uses_call_list, added_by, added_at)
  values (p_channel, v_name,
    coalesce((select max(sc.sort) from public.org_subchannels sc where sc.channel_id = p_channel), 0) + 1,
    v_channel.uses_goal, v_channel.uses_share_goal, v_channel.uses_call_list, auth.uid(), now())
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'existed', false);
end;
$function$;


-- ===== org_review_version()
CREATE OR REPLACE FUNCTION public.org_review_version()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  -- La auditoría existente es AFTER UPDATE; updated_at lo escriben las RPC.
  -- Solo estas columnas invalidan la revisión, independientemente de otros metadatos.
  new.review_version := old.review_version;
  if row(new.work_date, new.shift, new.start_time, new.end_time, new.profile_id,
    new.strategy_id, new.channel_id, new.subchannel_id, new.place, new.goal, new.share_goal,
    new.call_list, new.calls_made, new.result, new.share_result, new.done, new.notes, new.result_notes, new.flyer_ids, new.freelancer_ids)
    is distinct from row(old.work_date, old.shift, old.start_time, old.end_time, old.profile_id,
    old.strategy_id, old.channel_id, old.subchannel_id, old.place, old.goal, old.share_goal,
    old.call_list, old.calls_made, old.result, old.share_result, old.done, old.notes, old.result_notes, old.flyer_ids, old.freelancer_ids) then
    new.review_version := old.review_version + 1;
  end if;
  return new;
end;
$function$;


revoke all on function public.org_report_result(uuid, integer, integer, boolean, text, integer) from public, anon, authenticated;
grant execute on function public.org_report_result(uuid, integer, integer, boolean, text, integer) to authenticated, service_role;
