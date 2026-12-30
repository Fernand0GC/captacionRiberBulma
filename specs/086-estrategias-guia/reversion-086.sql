-- Revertir primero la app. Conservar tareas y catálogo, incluidas las altas de la 086.
-- Se eliminan las guías, el historial y las marcas de autollenado. Respaldarlos antes si se necesitan.
begin;

create or replace function pg_temp.patch_function(p_sig text, p_old text, p_new text)
returns void language plpgsql as $$
declare
  d text := pg_get_functiondef(p_sig::regprocedure);
begin
  if length(d) - length(replace(d, p_old, '')) <> length(p_old) then
    raise exception 'patch_function: se esperaba una coincidencia en %: %', p_sig, p_old;
  end if;
  execute replace(d, p_old, p_new);
end;
$$;

select pg_temp.patch_function('public.org_save_many(jsonb)',
  $old$(p - 'items' - 'auto_fields')
      || case when v_item ? 'notes' then jsonb_build_object('notes', v_item -> 'notes') else '{}'::jsonb end
      || case when v_item ? 'auto_fields' then jsonb_build_object('auto_fields', v_item -> 'auto_fields') else '{}'::jsonb end
      || jsonb_build_object('subchannel_id',$old$,
  $new$(p - 'items') || jsonb_build_object('subchannel_id',$new$);

select pg_temp.patch_function('public.org_list(date, date, smallint[])',
  $old$'calls_made', a.calls_made, 'auto_fields', a.auto_fields$old$,
  $new$'calls_made', a.calls_made$new$);

select pg_temp.patch_function('public.org_upsert(jsonb, uuid)',
  $old$share_goal_na = v_share_na, auto_fields = v_auto,$old$,
  $new$share_goal_na = v_share_na,$new$);

select pg_temp.patch_function('public.org_upsert(jsonb, uuid)',
  $old$v_share_na, v_auto, v_notes, v_flyers$old$,
  $new$v_share_na, v_notes, v_flyers$new$);

select pg_temp.patch_function('public.org_upsert(jsonb, uuid)',
  $old$share_goal_na, auto_fields, notes, flyer_ids$old$,
  $new$share_goal_na, notes, flyer_ids$new$);

select pg_temp.patch_function('public.org_upsert(jsonb, uuid)',
  $old$  -- 086: comparar con los valores efectivos, después de normalizar N/C y las marcas.
  v_auto := array_remove(array[
    case when 'call_list' = any(v_auto) and v_call_list is not null
      and (p ? 'auto_fields' or v_call_list = v_old.call_list) then 'call_list' end,
    case when 'goal' = any(v_auto) and v_goal is not null
      and (p ? 'auto_fields' or v_goal = v_old.goal) then 'goal' end,
    case when 'share_goal' = any(v_auto) and v_share is not null
      and (p ? 'auto_fields' or v_share = v_old.share_goal) then 'share_goal' end,
    case when 'notes' = any(v_auto) and v_notes is not null
      and (p ? 'auto_fields' or v_notes = v_old.notes) then 'notes' end
  ], null);
  if v_moving then
    update public.org_assignments$old$,
  $new$  if v_moving then
    update public.org_assignments$new$);

select pg_temp.patch_function('public.org_upsert(jsonb, uuid)',
  $old$  if p ? 'auto_fields' then
    if jsonb_typeof(p -> 'auto_fields') <> 'array' then
      raise exception 'invalid_input' using detail = 'auto_fields';
    end if;
    v_auto := array(select jsonb_array_elements_text(p -> 'auto_fields'));
    if not (v_auto <@ array['call_list','goal','share_goal','notes']) then
      raise exception 'invalid_input' using detail = 'auto_fields';
    end if;
  else
    v_auto := coalesce(v_old.auto_fields, '{}');
  end if;
  if v_calls and v_goal > v_call_list and p ? 'auto_fields' and 'goal' = any(v_auto) then
    v_goal := v_call_list;
  end if;
  if v_calls and v_goal > v_call_list then$old$,
  $new$  if v_calls and v_goal > v_call_list then$new$);

select pg_temp.patch_function('public.org_upsert(jsonb, uuid)',
  $old$  v_call_list integer;
  v_auto text[];$old$,
  $new$  v_call_list integer;$new$);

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

-- D19: restaurar la meta de compartidos antes de retirar los disparadores.
update public.org_subchannels sc
set uses_share_goal = true
from public.org_strategies st
join public.org_channels ch on ch.strategy_id = st.id
where sc.channel_id = ch.id and st.name = 'Tienda'
  and ch.name = 'Seguimiento de contactos de la app'
  and sc.name = 'SEGUIMIENTO A LA WEB'
  and sc.uses_share_goal is distinct from true;

drop function public.org_copy_guide(public.org_assignments,numeric,text,boolean);
drop function public.org_guide_values(smallint,numeric);
drop function public.org_guide_calc(smallint,numeric,integer);
drop function public.org_strategy_history(smallint);
drop function public.org_strategy_save(jsonb);
drop function public.org_strategy_can();
drop trigger org_strategy_log on public.org_subchannels;
drop trigger org_strategy_stamp on public.org_subchannels;
drop function public.org_strategy_log();
drop function public.org_strategy_stamp();
drop table public.org_subchannel_history;
alter table public.org_assignments drop column auto_fields;
alter table public.org_subchannels
  drop column instructions, drop column result_example, drop column when_due,
  drop column list_per_hour, drop column goal_per_hour, drop column share_per_hour,
  drop column goal_fixed, drop column share_fixed, drop column place_required,
  drop column revision, drop column updated_by, drop column updated_at;

commit;
