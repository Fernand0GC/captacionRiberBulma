-- Spec 042: tarea de origen de cada captación y alertas de calidad.
-- Deshacer: ejecutar specs/042-captacion-tarea/deshacer.sql

alter table public.prospects add column if not exists assignment_id uuid
  references public.org_assignments(id) on delete set null;
create index if not exists prospects_assignment_idx on public.prospects(assignment_id)
  where assignment_id is not null;

create table if not exists public.channel_org_map (
  channel_id smallint references public.channels(id),
  org_channel_id smallint references public.org_channels(id),
  primary key (channel_id, org_channel_id)
);
alter table public.channel_org_map enable row level security;
drop policy if exists channel_org_map_read on public.channel_org_map;
create policy channel_org_map_read on public.channel_org_map for select to authenticated using (true);
grant select on public.channel_org_map to authenticated;

insert into public.channel_org_map (channel_id, org_channel_id)
select c.id, o.id from public.channels c join public.org_channels o on true
where c.active and (c.name, o.name) in (
  ('Volanteo', 'Volantes'),
  ('Activación', 'Activación'),
  ('Negociación', 'Negociación'),
  ('Convenio', 'Negociación'),
  ('Visita', 'Atención en tienda y venta'),
  ('Freelance', 'Freelancers'),
  ('Marketplace', 'RRSS-Mensajería'),
  ('Messenger', 'RRSS-Mensajería'),
  ('WhatsApp', 'RRSS-Mensajería'),
  ('WhatsApp', 'Compartidas y estados'),
  ('TikTok', 'Comentarios'),
  ('TikTok', 'RRSS-Mensajería'),
  ('Facebook', 'Comentarios'),
  ('Facebook', 'RRSS-Mensajería'),
  ('Clientes del sistema', 'Llamadas'),
  ('Tienda', 'Atención en tienda y venta'),
  ('Tienda', 'Captación de contactos')
) on conflict do nothing;

-- La fecha queda fijada al aplicar por primera vez, incluso si se vuelve a ejecutar la migración.
do $$
begin
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'capture_task_since' and p.pronargs = 0
  ) then
    execute format('create function public.capture_task_since() returns date language sql immutable
      set search_path = '''' as $f$ select %L::date $f$', (now() at time zone 'America/La_Paz')::date);
  end if;
end;
$$;
revoke all on function public.capture_task_since() from public, anon, authenticated;

create or replace function public.my_tasks_today() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_day date := (now() at time zone 'America/La_Paz')::date;
begin
  if not public.app_is_active() then raise exception 'forbidden'; end if;
  return jsonb_build_object('day', v_day, 'tasks', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', a.id, 'shift', a.shift, 'start_time', a.start_time, 'end_time', a.end_time,
      'strategy', s.name, 'org_channel_id', a.channel_id, 'channel', c.name,
      'subchannel', sub.name, 'place', a.place
    ) order by case when a.shift = 'morning' then 0 else 1 end, a.start_time nulls last, s.sort, c.sort, a.id)
    from public.org_assignments a
    join public.org_strategies s on s.id = a.strategy_id
    join public.org_channels c on c.id = a.channel_id
    left join public.org_subchannels sub on sub.id = a.subchannel_id
    where a.work_date = v_day and (a.profile_id = auth.uid() or auth.uid() = any(a.flyer_ids))
  ), '[]'::jsonb));
end;
$$;
revoke all on function public.my_tasks_today() from public, anon;
grant execute on function public.my_tasks_today() to authenticated;

create or replace function public._capture_task(
  p_uid uuid, p_branch smallint, p_client timestamptz, p_channel smallint, p_wanted uuid
) returns uuid language sql stable security definer set search_path = '' as $$
  with candidates as (
    select a.id, a.shift, a.channel_id from public.org_assignments a
    where a.branch_id = p_branch and a.work_date = (p_client at time zone 'America/La_Paz')::date
      and (a.profile_id = p_uid or p_uid = any(a.flyer_ids))
  ), pool as (
    select c.* from candidates c
    where c.shift = public.shift_for(p_client)
      or not exists (select 1 from candidates t where t.shift = public.shift_for(p_client))
  ), matches as (
    select p.id from pool p where exists (
      select 1 from public.channel_org_map m where m.channel_id = p_channel and m.org_channel_id = p.channel_id
    )
  )
  select case
    when exists (select 1 from candidates where id = p_wanted) then p_wanted
    when (select count(*) from pool) = 1 then (select id from pool limit 1)
    when (select count(*) from matches) = 1 then (select id from matches limit 1)
    else null
  end;
$$;
revoke all on function public._capture_task(uuid, smallint, timestamptz, smallint, uuid)
  from public, anon, authenticated;

-- submit_capture: fragmentos comunes a local y producción, fuera del bloque «interés alto».
-- El ayudante tolera reaplicar exactamente este parche y falla si no encuentra ninguna versión.
create or replace function pg_temp.patch_function(p_sig text, p_old text, p_new text) returns void
language plpgsql as $$
declare
  d text := pg_get_functiondef(p_sig::regprocedure);
begin
  if position(p_new in d) > 0 and (length(p_new) > length(p_old) or position(p_old in d) = 0) then
    return;
  end if;
  if position(p_old in d) = 0 then
    raise exception 'patch_function: no se encontró el texto en %: %', p_sig, p_old;
  end if;
  execute replace(d, p_old, p_new);
end;
$$;

select pg_temp.patch_function('public.submit_capture(jsonb)',
$old$  v_branch smallint;$old$,
$new$  v_branch smallint;
  v_task uuid;$new$);

-- Compatibilidad con el paso 1 ya aplicado: retirar únicamente su cálculo anterior a C1.
do $compat$
declare
  v_previous text := $previous$  -- Spec 042: una tarea mal formada no impide registrar; el servidor intenta resolverla.
  begin
    v_task := nullif(p ->> 'assignment_id', '')::uuid;
  exception when others then
    v_task := null;
  end;
  v_task := public._capture_task(v_uid, v_branch, v_client, nullif(p ->> 'channel_id', '')::smallint, v_task);

  v_norm := public.normalize_phone(v_phone);$previous$;
begin
  if position(v_previous in pg_get_functiondef('public.submit_capture(jsonb)'::regprocedure)) > 0 then
    perform pg_temp.patch_function('public.submit_capture(jsonb)', v_previous,
      '  v_norm := public.normalize_phone(v_phone);');
  end if;
end;
$compat$;

select pg_temp.patch_function('public.submit_capture(jsonb)',
$old$  v_norm := public.normalize_phone(v_phone);$old$,
$new$  -- Spec 042: «Ninguna de estas» tiene prioridad sobre la tarea y la inferencia.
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

  v_norm := public.normalize_phone(v_phone);$new$);

-- Los dos INSERT (incluida la carrera de duplicados) reciben la tarea.
select pg_temp.patch_function('public.submit_capture(jsonb)',
$old$late_after_deactivation, updated_by, referrer_id$old$,
$new$late_after_deactivation, updated_by, referrer_id, assignment_id$new$);

select pg_temp.patch_function('public.submit_capture(jsonb)',
$old$v_dup, v_late, v_uid, v_referrer$old$,
$new$v_dup, v_late, v_uid, v_referrer, v_task$new$);

create or replace function public.data_quality_alerts(p_from date, p_to date, p_branch smallint default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_branch smallint;
  v_today date := (now() at time zone 'America/La_Paz')::date;
begin
  if not public.app_is_active() or not public.is_manager() then raise exception 'forbidden'; end if;
  v_branch := public.scoped_branch(p_branch);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'branch_id', b.id, 'branch_name', b.name,
      'manual_sales', (select coalesce(sum(d.units), 0) from public.daily_sales d
        where d.branch_id = b.id and d.day between p_from and p_to),
      'marked_sales', (select count(*) from public.prospects p
        where p.branch_id = b.id and p.status = 'active'
          and (p.sold_at at time zone 'America/La_Paz')::date between p_from and p_to),
      'tasks_with_goal', t.total, 'tasks_with_result', t.reported,
      'without_task', coalesce((
        select jsonb_agg(jsonb_build_object('profile_id', x.created_by, 'name', x.full_name, 'captures', x.captures)
          order by x.captures desc, x.full_name, x.created_by)
        from (
          select p.created_by, pr.full_name, count(*) as captures
          from public.prospects p join public.profiles pr on pr.id = p.created_by
          where p.branch_id = b.id and p.status = 'active' and p.assignment_id is null
            and (p.client_created_at at time zone 'America/La_Paz')::date between p_from and p_to
            and (p.client_created_at at time zone 'America/La_Paz')::date >= public.capture_task_since()
          group by p.created_by, pr.full_name
        ) x
      ), '[]'::jsonb)
    ) order by b.name, b.id)
    from public.branches b
    cross join lateral (
      select count(*) as total, count(*) filter (where a.result is not null) as reported
      from public.org_assignments a where a.branch_id = b.id and a.goal is not null
        and a.work_date between p_from and p_to and a.work_date < v_today
    ) t
    where b.active and (v_branch is null or b.id = v_branch)
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.data_quality_alerts(date, date, smallint) from public, anon;
grant execute on function public.data_quality_alerts(date, date, smallint) to authenticated;
