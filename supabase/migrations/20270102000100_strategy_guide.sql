-- Spec 086 · Guías y campos sugeridos. Reversión en specs/086-estrategias-guia/reversion-086.sql.
-- Precheck: las funciones que se reemplazan deben existir antes de tocar el catálogo.
do $$
begin
  perform 'public.org_copy_day_v2(smallint,date,date)'::regprocedure,
          'public.org_save_many(jsonb)'::regprocedure;
end;
$$;

alter table public.org_subchannels
  add column instructions text check (length(instructions) <= 300),
  add column result_example text check (length(result_example) <= 160),
  add column when_due text check (length(when_due) <= 80),
  add column list_per_hour numeric(6,2) check (list_per_hour > 0 and list_per_hour < 10000),
  add column goal_per_hour numeric(6,2) check (goal_per_hour > 0 and goal_per_hour < 10000),
  add column share_per_hour numeric(6,2) check (share_per_hour > 0 and share_per_hour < 10000),
  add column goal_fixed smallint check (goal_fixed between 1 and 9999),
  add column share_fixed smallint check (share_fixed between 1 and 9999),
  add column place_required boolean not null default false,
  add column revision integer not null default 1,
  add column updated_by uuid,
  add column updated_at timestamptz,
  add check (goal_fixed is null or goal_per_hour is null),
  add check (share_fixed is null or share_per_hour is null);

alter table public.org_assignments add column auto_fields text[] not null default '{}'
  check (auto_fields <@ array['call_list','goal','share_goal','notes']);

create table public.org_subchannel_history (
  id bigint generated always as identity primary key,
  subchannel_id smallint not null references public.org_subchannels(id),
  revision integer not null,
  actor_id uuid,
  at timestamptz not null,
  old jsonb,
  new jsonb not null,
  unique (subchannel_id, revision)
);
alter table public.org_subchannel_history enable row level security;
revoke all on public.org_subchannel_history from public, anon, authenticated, service_role;
revoke all on sequence public.org_subchannel_history_id_seq from public, anon, authenticated, service_role;

create function public.org_strategy_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.revision := old.revision;
    new.updated_by := old.updated_by;
    new.updated_at := old.updated_at;
    if new is not distinct from old then return new; end if;
    new.revision := old.revision + 1;
  else
    new.revision := 1;
  end if;
  new.updated_by := auth.uid();
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

create function public.org_strategy_log() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.revision <> old.revision then
    insert into public.org_subchannel_history(subchannel_id, revision, actor_id, at, old, new)
    values (new.id, new.revision, new.updated_by, new.updated_at, to_jsonb(old), to_jsonb(new));
  end if;
  return null;
end;
$$;
revoke execute on function public.org_strategy_stamp(), public.org_strategy_log() from public, anon, authenticated;
create trigger org_strategy_stamp before insert or update on public.org_subchannels
  for each row execute function public.org_strategy_stamp();
create trigger org_strategy_log after insert or update on public.org_subchannels
  for each row execute function public.org_strategy_log();

create function public.org_strategy_can() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.app_is_active() and public.app_role() in ('admin','general_manager','sales_lead'), false)
$$;

create function public.org_strategy_history(p_id smallint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.org_strategy_can() then raise exception 'forbidden'; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('revision', h.revision, 'at', h.at,
      'actor', p.full_name, 'old', h.old, 'new', h.new) order by h.revision desc), '[]')
    from (select * from public.org_subchannel_history where subchannel_id = p_id
          order by revision desc limit 50) h
    left join public.profiles p on p.id = h.actor_id
  );
end;
$$;

create function public.org_strategy_save(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v public.org_subchannels;
  v_channel smallint;
  v_error text;
begin
  if not public.org_strategy_can() then raise exception 'forbidden'; end if;
  if p ->> 'id' is not null then
    select * into v from public.org_subchannels where id::text = p ->> 'id' for update;
    if not found then raise exception 'not_found'; end if;
    if v.revision::text is distinct from p ->> 'revision' then raise exception 'stale_revision'; end if;
    if v.channel_id::text is distinct from p ->> 'channel_id' then
      raise exception 'invalid_input' using detail = 'channel_locked';
    end if;
  end if;
  -- Serializa altas y cambios de nombre en el canal antes de comprobar nombre y sort.
  select c.id into v_channel from public.org_channels c
  join public.org_strategies s on s.id = c.strategy_id
  where c.id::text = p ->> 'channel_id' and (v.id is not null or (c.active and s.active))
  for no key update of c;
  if not found then raise exception 'invalid_input' using detail = 'channel'; end if;
  v.name := trim(regexp_replace(coalesce(p ->> 'name', ''), '\s+', ' ', 'g'));
  if length(v.name) not between 2 and 80 then raise exception 'invalid_input' using detail = 'name'; end if;
  v.instructions := nullif(btrim(p ->> 'instructions', E' \t\n\r'), '');
  v.result_example := nullif(btrim(p ->> 'result_example', E' \t\n\r'), '');
  v.when_due := nullif(btrim(p ->> 'when_due', E' \t\n\r'), '');
  if v.instructions is null or length(v.instructions) > 300 then raise exception 'invalid_input' using detail = 'instructions'; end if;
  if length(v.result_example) > 160 then raise exception 'invalid_input' using detail = 'result_example'; end if;
  if length(v.when_due) > 80 then raise exception 'invalid_input' using detail = 'when_due'; end if;
  v.active := coalesce((p ->> 'active')::boolean, v.active, true);
  v.place_required := coalesce((p ->> 'place_required')::boolean, v.place_required, false);
  v.uses_call_list := coalesce((p ->> 'uses_call_list')::boolean, false);
  v.uses_goal := v.uses_call_list or coalesce((p ->> 'uses_goal')::boolean, false);
  v.uses_share_goal := coalesce((p ->> 'uses_share_goal')::boolean, false);
  begin
    v_error := 'goal';
    v.goal_per_hour := case when v.uses_goal then (p ->> 'goal_per_hour')::numeric end;
    v.goal_fixed := case when v.uses_goal then (p ->> 'goal_fixed')::smallint end;
    if v.uses_goal and (num_nonnulls(v.goal_per_hour, v.goal_fixed) <> 1
      or v.goal_per_hour <= 0 or v.goal_per_hour >= 10000 or v.goal_fixed not between 1 and 9999
      or (v.uses_call_list and v.goal_per_hour is null)) then
      raise exception 'invalid_input' using detail = v_error;
    end if;
    v_error := 'share_goal';
    v.share_per_hour := case when v.uses_share_goal then (p ->> 'share_per_hour')::numeric end;
    v.share_fixed := case when v.uses_share_goal then (p ->> 'share_fixed')::smallint end;
    if v.uses_share_goal and (num_nonnulls(v.share_per_hour, v.share_fixed) <> 1
      or v.share_per_hour <= 0 or v.share_per_hour >= 10000 or v.share_fixed not between 1 and 9999) then
      raise exception 'invalid_input' using detail = v_error;
    end if;
    v_error := 'list';
    v.list_per_hour := case when v.uses_call_list then (p ->> 'list_per_hour')::numeric end;
    if v.uses_call_list and (v.list_per_hour is null or v.list_per_hour <= 0 or v.list_per_hour >= 10000) then
      raise exception 'invalid_input' using detail = v_error;
    end if;
  exception when invalid_text_representation or numeric_value_out_of_range then
    raise exception 'invalid_input' using detail = v_error;
  end;
  if exists (select 1 from public.org_subchannels sc where sc.channel_id = v_channel
      and sc.id is distinct from v.id and public.org_norm(sc.name) = public.org_norm(v.name)) then
    raise exception 'invalid_input' using detail = 'name_taken';
  end if;

  if v.id is null then
    insert into public.org_subchannels(channel_id, name, sort, active, place_required, instructions, result_example,
      when_due, uses_goal, uses_share_goal, uses_call_list, list_per_hour, goal_per_hour, goal_fixed, share_per_hour, share_fixed)
    values (v_channel, v.name, (select coalesce(max(sort), 0) + 1 from public.org_subchannels where channel_id = v_channel),
      v.active, v.place_required, v.instructions, v.result_example, v.when_due, v.uses_goal, v.uses_share_goal,
      v.uses_call_list, v.list_per_hour, v.goal_per_hour, v.goal_fixed, v.share_per_hour, v.share_fixed)
    returning * into v;
  else
    update public.org_subchannels set name = v.name, active = v.active, place_required = v.place_required,
      instructions = v.instructions, result_example = v.result_example, when_due = v.when_due,
      uses_goal = v.uses_goal, uses_share_goal = v.uses_share_goal, uses_call_list = v.uses_call_list,
      list_per_hour = v.list_per_hour, goal_per_hour = v.goal_per_hour, goal_fixed = v.goal_fixed,
      share_per_hour = v.share_per_hour, share_fixed = v.share_fixed
    where id = v.id returning * into v;
  end if;
  return jsonb_build_object('id', v.id, 'revision', v.revision);
end;
$$;
revoke execute on function public.org_strategy_can(), public.org_strategy_save(jsonb),
  public.org_strategy_history(smallint) from public, anon;
grant execute on function public.org_strategy_can(), public.org_strategy_save(jsonb),
  public.org_strategy_history(smallint) to authenticated;

-- La copia puede fijar la lista antes de calcular el tope de efectivas y el texto.
create function public.org_guide_calc(p_sub smallint, p_minutes numeric, p_list integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  sc public.org_subchannels;
  v_list integer := p_list;
  v_goal integer;
  v_share integer;
  v_notes text;
begin
  select * into sc from public.org_subchannels where id = p_sub;
  if sc.uses_call_list and v_list is null and p_minutes > 0 and sc.list_per_hour is not null then
    v_list := least(9999, greatest(1, ceil(sc.list_per_hour * p_minutes / 60 - 1e-9)));
  end if;
  if sc.uses_goal then
    v_goal := sc.goal_fixed;
    if p_minutes > 0 and sc.goal_per_hour is not null then
      v_goal := least(9999, greatest(1, round(sc.goal_per_hour * p_minutes / 60 + 1e-9)));
    end if;
    if v_goal > v_list then v_goal := v_list; end if;
  end if;
  if sc.uses_share_goal then
    v_share := sc.share_fixed;
    if p_minutes > 0 and sc.share_per_hour is not null then
      v_share := least(9999, greatest(1, round(sc.share_per_hour * p_minutes / 60 + 1e-9)));
    end if;
  end if;
  v_notes := btrim(regexp_replace(replace(sc.instructions, '[lista]', coalesce(v_list::text, '')),
    ' {2,}', ' ', 'g'), E' \t\n\r');
  return jsonb_build_object('call_list', v_list, 'goal', v_goal, 'share_goal', v_share, 'notes', nullif(v_notes, ''));
end;
$$;
create function public.org_guide_values(p_sub smallint, p_minutes numeric) returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.org_guide_calc(p_sub, p_minutes, null)
$$;
revoke execute on function public.org_guide_calc(smallint,numeric,integer),
  public.org_guide_values(smallint,numeric) from public, anon, authenticated, service_role;

-- Parches reversibles, independientes de plan_item_id (077).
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

select pg_temp.patch_function('public.org_upsert(jsonb, uuid)',
  $old$  v_call_list integer;$old$,
  $new$  v_call_list integer;
  v_auto text[];$new$);

-- Una lista manual puede acortarse después de sugerir la meta. La meta manual sigue validándose.
select pg_temp.patch_function('public.org_upsert(jsonb, uuid)',
  $old$  if v_calls and v_goal > v_call_list then$old$,
  $new$  if p ? 'auto_fields' then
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
  if v_calls and v_goal > v_call_list then$new$);

select pg_temp.patch_function('public.org_upsert(jsonb, uuid)',
  $old$  if v_moving then
    update public.org_assignments$old$,
  $new$  -- 086: comparar con los valores efectivos, después de normalizar N/C y las marcas.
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
    update public.org_assignments$new$);

select pg_temp.patch_function('public.org_upsert(jsonb, uuid)',
  $old$share_goal_na, notes, flyer_ids$old$,
  $new$share_goal_na, auto_fields, notes, flyer_ids$new$);
select pg_temp.patch_function('public.org_upsert(jsonb, uuid)',
  $old$v_share_na, v_notes, v_flyers$old$,
  $new$v_share_na, v_auto, v_notes, v_flyers$new$);
select pg_temp.patch_function('public.org_upsert(jsonb, uuid)',
  $old$share_goal_na = v_share_na,$old$,
  $new$share_goal_na = v_share_na, auto_fields = v_auto,$new$);
select pg_temp.patch_function('public.org_list(date, date, smallint[])',
  $old$'calls_made', a.calls_made$old$,
  $new$'calls_made', a.calls_made, 'auto_fields', a.auto_fields$new$);

-- Solo propagar las claves presentes. Un null explícito no hereda las notas del lote.
select pg_temp.patch_function('public.org_save_many(jsonb)',
  $old$(p - 'items') || jsonb_build_object('subchannel_id',$old$,
  $new$(p - 'items' - 'auto_fields')
      || case when v_item ? 'notes' then jsonb_build_object('notes', v_item -> 'notes') else '{}'::jsonb end
      || case when v_item ? 'auto_fields' then jsonb_build_object('auto_fields', v_item -> 'auto_fields') else '{}'::jsonb end
      || jsonb_build_object('subchannel_id',$new$);

-- 086: calcular una sola vez los valores que se insertan o completan en destino.
create function public.org_copy_guide(a public.org_assignments, p_minutes numeric, p_notes text, p_auto boolean)
returns public.org_assignments language plpgsql stable security definer set search_path = '' as $$
declare
  g jsonb;
  f record;
  v_calls boolean := public.org_call_list_flag(a.channel_id, a.subchannel_id);
begin
  -- Aplicar el catálogo vigente antes de usar la lista como tope o en las indicaciones.
  select * into f from public.org_goal_flags(a.channel_id, a.subchannel_id);
  if not v_calls then
    a.call_list := null;
    a.auto_fields := array_remove(a.auto_fields, 'call_list');
  end if;
  if not (f.uses_goal or v_calls) then
    a.goal := null;
    a.auto_fields := array_remove(a.auto_fields, 'goal');
  end if;
  if not f.uses_share_goal then
    a.share_goal := null;
    a.auto_fields := array_remove(a.auto_fields, 'share_goal');
  end if;
  a.goal_na := a.goal_na and f.uses_goal and not v_calls;
  a.share_goal_na := a.share_goal_na and f.uses_share_goal;

  a.notes := case when nullif(btrim(p_notes), '') is not null then p_notes end;
  a.auto_fields := array_remove(a.auto_fields, 'notes');
  if p_auto then a.auto_fields := array_append(a.auto_fields, 'notes'); end if;
  if v_calls and (a.call_list is null or 'call_list' = any(a.auto_fields)) then
    g := public.org_guide_values(a.subchannel_id, p_minutes);
    a.call_list := coalesce((g ->> 'call_list')::integer, a.call_list);
    if a.call_list is not null then
      if not ('call_list' = any(a.auto_fields)) then
        a.auto_fields := array_append(a.auto_fields, 'call_list');
      end if;
      if not ('goal' = any(a.auto_fields)) and a.goal > a.call_list then
        a.call_list := a.goal;
      end if;
    end if;
  end if;
  -- La lista definitiva (manual, ajustada o conservada sin tasa) rige el tope y el texto.
  if g is null or a.call_list is distinct from (g ->> 'call_list')::integer then
    g := public.org_guide_calc(a.subchannel_id, p_minutes, a.call_list);
  end if;
  if (f.uses_goal or v_calls) and not a.goal_na and g ->> 'goal' is not null then
    if a.goal is null and not ('goal' = any(a.auto_fields)) then
      a.auto_fields := array_append(a.auto_fields, 'goal');
    end if;
    if 'goal' = any(a.auto_fields) then a.goal := (g ->> 'goal')::integer; end if;
  end if;
  if f.uses_share_goal and not a.share_goal_na and g ->> 'share_goal' is not null then
    if a.share_goal is null and not ('share_goal' = any(a.auto_fields)) then
      a.auto_fields := array_append(a.auto_fields, 'share_goal');
    end if;
    if 'share_goal' = any(a.auto_fields) then a.share_goal := (g ->> 'share_goal')::integer; end if;
  end if;
  if nullif(btrim(a.notes), '') is null and g ->> 'notes' is not null and not ('notes' = any(a.auto_fields)) then
    a.auto_fields := array_append(a.auto_fields, 'notes');
  end if;
  if 'notes' = any(a.auto_fields) then a.notes := coalesce(g ->> 'notes', a.notes); end if;
  return a;
end;
$$;
revoke execute on function public.org_copy_guide(public.org_assignments,numeric,text,boolean) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.org_copy_day_v2(p_branch smallint, p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_total integer := 0;
  v_paused integer := 0;
  v_names text[] := '{}';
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

  -- Un UUID por carga de origen, compartido aunque sus filas estén en tareas distintas.
  select coalesce(jsonb_object_agg(x.batch_id::text, gen_random_uuid()), '{}'::jsonb) into v_batches
  from (select distinct batch_id from public.org_assignments
    where branch_id = p_branch and work_date = p_from and batch_id is not null) x;
  for v_task in
    with candidates as (
      select a.*, coalesce(sc.name, c.name) as label,
        not (s.active and c.active and coalesce(sc.active, true)) as paused,
        (sc.uses_call_list and sc.list_per_hour is not null)
          or (sc.uses_goal and sc.goal_per_hour is not null)
          or (sc.uses_share_goal and sc.share_per_hour is not null) as hourly
      from public.org_assignments a
      join public.profiles p on p.id = a.profile_id and p.active and p.branch_id = p_branch
      join public.org_strategies s on s.id = a.strategy_id
      join public.org_channels c on c.id = a.channel_id
      left join public.org_subchannels sc on sc.id = a.subchannel_id
      where a.branch_id = p_branch and a.work_date = p_from
    ), timed as (
      select a.*, extract(epoch from (end_time - start_time)) / 60 /
        case when batch_id is null then 1 else greatest(1,
          count(*) filter (where hourly and not paused) over (partition by batch_id)) end as minutes
      from candidates a
    )
    select profile_id, shift, start_time, end_time,
      jsonb_object_agg(id, minutes) filter (where not paused) as times,
      count(*) filter (where not paused) as n,
      array_agg(label) filter (where paused) as paused_names
    from timed
    group by profile_id, shift, start_time, end_time
    order by min(start_time), min(created_at) filter (where not paused), profile_id, shift, end_time
  loop
    v_paused := v_paused + coalesce(cardinality(v_task.paused_names), 0);
    v_names := v_names || v_task.paused_names;
    if v_task.n = 0 then continue; end if;
    v_total := v_total + v_task.n;
    if public.org_slot_clash(p_branch, p_to, v_task.profile_id, v_task.shift,
      v_task.start_time, v_task.end_time, '{}') then
      v_overlap := v_overlap + v_task.n;
      continue;
    end if;

    -- Una fila por canal/subcanal del horario. Como en 064, tomar el primer texto no vacío.
    with originals as (
      select distinct on (a.channel_id, a.subchannel_id) a as task,
        first_value(a.notes) over w as notes, first_value('notes' = any(a.auto_fields)) over w as auto_notes
      from public.org_assignments a
      where a.id in (select jsonb_object_keys(v_task.times)::uuid)
      window w as (partition by a.channel_id, a.subchannel_id
        order by (nullif(btrim(a.notes), '') is null), a.created_at, a.id)
      order by a.channel_id, a.subchannel_id, a.created_at, a.id
    ), src as materialized (
      select g.*, d.id as dest
      from originals o
      cross join lateral public.org_copy_guide(o.task, (v_task.times ->> (o.task).id::text)::numeric,
        o.notes, o.auto_notes) g
      left join public.org_assignments d on d.branch_id = p_branch and d.work_date = p_to
        and d.profile_id = g.profile_id and d.shift = g.shift
        and d.start_time is not distinct from g.start_time and d.end_time is not distinct from g.end_time
        and d.channel_id = g.channel_id and d.subchannel_id is not distinct from g.subchannel_id
    ), filled as (
      update public.org_assignments d set notes = a.notes,
        auto_fields = array_remove(d.auto_fields, 'notes') ||
          case when 'notes' = any(a.auto_fields) then array['notes'] else '{}'::text[] end,
        updated_by = auth.uid(), updated_at = now()
      from src a where d.id = a.dest and nullif(btrim(d.notes), '') is null and nullif(btrim(a.notes), '') is not null
      returning d.id
    ), copied as (
      insert into public.org_assignments (branch_id, work_date, shift, start_time, end_time, profile_id, strategy_id,
        channel_id, subchannel_id, place, goal, call_list, share_goal, goal_na, share_goal_na, flyer_ids, freelancer_ids,
        batch_id, lead_id, created_by, updated_by, notes, auto_fields)
      select a.branch_id, p_to, a.shift, a.start_time, a.end_time, a.profile_id, a.strategy_id, a.channel_id,
        a.subchannel_id, case when s.uses_place then a.place end,
        a.goal, a.call_list, a.share_goal, a.goal_na, a.share_goal_na,
        case when c.uses_flyers then coalesce((
          select array_agg(x.id order by x.id) from public.profiles x
          where x.id = any (a.flyer_ids) and x.active and x.role = 'field_volunteer' and x.branch_id = p_branch), '{}')
        else '{}' end,
        case when c.uses_freelancers then coalesce((
          select array_agg(x.id order by x.id) from public.referrers x
          where x.id = any (a.freelancer_ids) and x.active and x.kind = 'freelance'
            and x.merged_into is null and x.branch_id = p_branch), '{}')
        else '{}' end,
        (v_batches ->> a.batch_id::text)::uuid, public.branch_lead(p_branch), auth.uid(), auth.uid(), a.notes, a.auto_fields
      from src a
      join public.org_strategies s on s.id = a.strategy_id
      join public.org_channels c on c.id = a.channel_id
      where a.dest is null
      returning id
    )
    select count(*), v_filled + (select count(*) from filled) into v_n, v_filled from copied;
    v_copied := v_copied + v_n;
  end loop;
  return jsonb_build_object('copied', v_copied, 'skipped', v_total - v_copied - v_overlap, 'overlap', v_overlap,
    'notes_filled', v_filled, 'paused', v_paused, 'paused_names', array(select distinct n from unnest(v_names) n order by n));
end;
$function$;

revoke execute on function public.org_upsert(jsonb,uuid) from public, anon, authenticated;
revoke execute on function public.org_copy_day_v2(smallint,date,date), public.org_save_many(jsonb),
  public.org_list(date,date,smallint[]) from public, anon;
grant execute on function public.org_copy_day_v2(smallint,date,date), public.org_save_many(jsonb),
  public.org_list(date,date,smallint[]) to authenticated;

do $$
begin
  if has_table_privilege('authenticated','public.org_subchannel_history','select')
    or has_function_privilege('authenticated','public.org_guide_values(smallint,numeric)','execute')
    or not has_function_privilege('authenticated','public.org_strategy_save(jsonb)','execute') then
    raise exception '086: permisos inesperados';
  end if;
end;
$$;
