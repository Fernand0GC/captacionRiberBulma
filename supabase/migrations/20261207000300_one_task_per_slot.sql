-- Spec 051: una tarea por horario; mover hermanas juntas y copiar tareas completas sin cruces nuevos.
-- Conserva validaciones, cierre, catálogo y candado de los cuerpos vigentes.
-- Deshacer: restaurar org_upsert y org_copy_day_v2 desde specs/051-una-tarea-por-horario/codex/vigentes.sql
-- y eliminar org_slot_clash. No modifica filas existentes. Idempotente.
create or replace function public.org_slot_clash(p_branch smallint, p_day date, p_profile uuid,
  p_shift public.shift, p_start time, p_end time, p_exclude uuid[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_start is not null and p_end is not null
    and not exists (
      select 1 from public.org_assignments a
      where a.branch_id = p_branch and a.work_date = p_day and a.profile_id = p_profile
        and not (a.id = any(coalesce(p_exclude, '{}'::uuid[])))
        and a.shift = p_shift and a.start_time = p_start and a.end_time = p_end)
    and exists (
      select 1 from public.org_assignments a
      where a.branch_id = p_branch and a.work_date = p_day and a.profile_id = p_profile
        and not (a.id = any(coalesce(p_exclude, '{}'::uuid[])))
        and a.start_time < p_end and a.end_time > p_start);
$$;
revoke execute on function public.org_slot_clash(smallint, date, uuid, public.shift, time, time, uuid[])
  from public, anon, authenticated;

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
  if not v_flags.uses_goal then v_goal := null;
  elsif v_goal is null then raise exception 'invalid_input' using detail = 'goal'; end if;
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
      channel_id, subchannel_id, place, goal, share_goal, notes, flyer_ids, freelancer_ids, batch_id, lead_id, created_by, updated_by)
    values (v_branch, v_day, v_shift, v_start, v_end, v_profile, v_strategy, v_channel, v_sub, v_place, v_goal,
      v_share, v_notes, v_flyers, v_freelancers, p_batch, public.branch_lead(v_branch), auth.uid(), auth.uid())
    returning id into v_id;
  else
    update public.org_assignments set
      shift = v_shift, start_time = v_start, end_time = v_end, profile_id = v_profile, strategy_id = v_strategy,
      channel_id = v_channel, subchannel_id = v_sub, place = v_place, goal = v_goal, share_goal = v_share,
      notes = v_notes, flyer_ids = v_flyers, freelancer_ids = v_freelancers, updated_by = auth.uid(), updated_at = now()
    where id = v_id;
  end if;
  return v_id;
end;
$function$;

revoke execute on function public.org_upsert(jsonb, uuid) from public, anon, authenticated;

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
      channel_id, subchannel_id, place, goal, share_goal, flyer_ids, freelancer_ids, batch_id, lead_id, created_by, updated_by)
    select a.branch_id, p_to, a.shift, a.start_time, a.end_time, a.profile_id, a.strategy_id, a.channel_id,
      a.subchannel_id,
      case when s.uses_place then a.place end,
      case when f.uses_goal then a.goal end,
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

-- org_save_many se conserva: no captura excepciones; un fallo de org_upsert revierte toda la transacción.
