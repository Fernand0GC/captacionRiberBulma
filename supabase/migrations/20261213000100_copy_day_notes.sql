-- Spec 064: copiar Indicaciones y completar las vacías de tareas iguales en el destino.
-- Deshacer: volver a crear org_copy_day_v2 como en
-- 20261211000100_goal_not_applicable.sql.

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
  v_filled integer := 0;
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
      channel_id, subchannel_id, place, goal, call_list, share_goal, goal_na, share_goal_na, flyer_ids, freelancer_ids, batch_id, lead_id, created_by, updated_by, notes)
    select a.branch_id, p_to, a.shift, a.start_time, a.end_time, a.profile_id, a.strategy_id, a.channel_id,
      a.subchannel_id,
      case when s.uses_place then a.place end,
      case when f.uses_goal or public.org_call_list_flag(a.channel_id, a.subchannel_id) then a.goal end,
      case when public.org_call_list_flag(a.channel_id, a.subchannel_id) then a.call_list end,
      case when f.uses_share_goal then a.share_goal end,
      a.goal_na and f.uses_goal and not public.org_call_list_flag(a.channel_id, a.subchannel_id),
      a.share_goal_na and f.uses_share_goal,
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
      public.branch_lead(p_branch), auth.uid(), auth.uid(),
      (select n.notes from public.org_assignments n
        where n.id = any(v_task.ids)
          and n.profile_id = a.profile_id and n.shift = a.shift
          and n.start_time is not distinct from a.start_time and n.end_time is not distinct from a.end_time
          and n.channel_id = a.channel_id and n.subchannel_id is not distinct from a.subchannel_id
          and nullif(btrim(n.notes), '') is not null
        order by n.created_at limit 1)
    from src a
    join public.org_strategies s on s.id = a.strategy_id
    join public.org_channels c on c.id = a.channel_id
    cross join lateral public.org_goal_flags(a.channel_id, a.subchannel_id) f;
    get diagnostics v_n = row_count;
    v_copied := v_copied + v_n;

    -- Spec 064: completar solo las Indicaciones vacías de tareas iguales.
    -- Las recién insertadas ya tienen texto si el origen lo tiene, por lo que no se actualizan ni cuentan.
    with src_notes as (
      select distinct on (a.profile_id, a.shift, a.start_time, a.end_time, a.channel_id, a.subchannel_id)
        a.profile_id, a.shift, a.start_time, a.end_time, a.channel_id, a.subchannel_id, a.notes
      from public.org_assignments a
      where a.id = any(v_task.ids) and nullif(btrim(a.notes), '') is not null
      order by a.profile_id, a.shift, a.start_time, a.end_time, a.channel_id, a.subchannel_id, a.created_at
    )
    update public.org_assignments d
    set notes = a.notes, updated_by = auth.uid(), updated_at = now()
    from src_notes a
    where d.branch_id = p_branch and d.work_date = p_to
      and d.profile_id = a.profile_id and d.shift = a.shift
      and d.start_time is not distinct from a.start_time and d.end_time is not distinct from a.end_time
      and d.channel_id = a.channel_id and d.subchannel_id is not distinct from a.subchannel_id
      and nullif(btrim(d.notes), '') is null;
    get diagnostics v_n = row_count;
    v_filled := v_filled + v_n;
  end loop;
  return jsonb_build_object('copied', v_copied, 'skipped', v_total - v_copied - v_overlap, 'overlap', v_overlap,
    'notes_filled', v_filled);
end;
$function$;
