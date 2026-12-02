-- Spec 045: salidas de volanteras. Migración aditiva.
-- Deshacer:
-- drop function public.volunteer_outings(smallint, date, date);
-- drop function public.volunteer_outing_delete(uuid);
-- drop function public.volunteer_outing_save(jsonb);
-- drop function public._outing_can_edit(date);
-- drop table public.volunteer_outings;
-- alter table public.org_channels drop column volunteer_outings;

alter table public.org_channels add column volunteer_outings boolean not null default false;
update public.org_channels set volunteer_outings = true where lower(replace(name, ' ', '')) = 'volantes';

create table public.volunteer_outings (
  id uuid primary key default gen_random_uuid(),
  branch_id smallint not null references public.branches(id),
  volunteer_id uuid not null references public.profiles(id),
  work_date date not null,
  start_time time not null,
  end_time time not null check (end_time > start_time),
  paid numeric(8,2) not null check (paid between 0 and 9999.99),
  zone text not null,
  subchannel_id smallint not null references public.org_subchannels(id),
  created_by uuid not null references public.profiles(id),
  updated_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index volunteer_outings_branch_day on public.volunteer_outings(branch_id, work_date);
create index volunteer_outings_volunteer_day on public.volunteer_outings(volunteer_id, work_date);
alter table public.volunteer_outings enable row level security;
revoke all on public.volunteer_outings from anon, authenticated;

create function public._outing_can_edit(p_day date) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(p_day <= (now() at time zone 'America/La_Paz')::date
    and (p_day = (now() at time zone 'America/La_Paz')::date
      or public.app_role() in ('sales_lead', 'general_manager', 'admin')), false);
$$;
revoke execute on function public._outing_can_edit(date) from public, anon, authenticated;

create function public.volunteer_outing_save(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_volunteer uuid;
  v_branch smallint;
  v_day date;
  v_start time;
  v_end time;
  v_paid numeric;
  v_zone text;
  v_strategy smallint;
  v_old public.volunteer_outings%rowtype;
  v_new public.volunteer_outings%rowtype;
begin
  -- 1. Acceso antes de interpretar la entrada.
  if not public.is_manager() or not public.app_is_active() then raise exception 'forbidden'; end if;
  -- 2. Salida existente.
  begin
    v_id := (p ->> 'id')::uuid;
  exception when invalid_text_representation then raise exception 'not_found'; end;
  if v_id is not null then
    select * into v_old from public.volunteer_outings where id = v_id for update;
    if not found then raise exception 'not_found'; end if;
  end if;
  -- 3. Identidad inmutable de la volantera. El bloqueo serializa altas simultáneas.
  begin
    v_volunteer := (p ->> 'volunteer_id')::uuid;
  exception when invalid_text_representation then raise exception 'invalid_input' using detail = 'volunteer'; end;
  select branch_id into v_branch from public.profiles
  where id = v_volunteer and role = 'field_volunteer' for no key update;
  if not found or (v_id is not null and v_volunteer is distinct from v_old.volunteer_id) then
    raise exception 'invalid_input' using detail = 'volunteer';
  end if;
  -- 4. También comprobar la sucursal histórica si el perfil cambió de sucursal.
  if public.scoped_branch(v_branch) is distinct from v_branch then raise exception 'forbidden'; end if;
  if v_id is not null and public.scoped_branch(v_old.branch_id) is distinct from v_old.branch_id then
    raise exception 'forbidden';
  end if;
  -- 5. Fecha válida, nunca futura.
  begin
    v_day := (p ->> 'work_date')::date;
  exception when invalid_datetime_format or datetime_field_overflow then
    raise exception 'invalid_input' using detail = 'work_date';
  end;
  if v_day is null or not isfinite(v_day) or v_day > (now() at time zone 'America/La_Paz')::date then
    raise exception 'invalid_input' using detail = 'work_date';
  end if;
  -- 6. No mover un día cerrado a hoy para eludir el permiso.
  if not public._outing_can_edit(v_day) or (v_id is not null and not public._outing_can_edit(v_old.work_date)) then
    raise exception 'day_closed';
  end if;
  -- 7. Horario.
  begin
    v_start := (p ->> 'start_time')::time;
    v_end := (p ->> 'end_time')::time;
  exception when invalid_datetime_format or datetime_field_overflow then
    raise exception 'invalid_input' using detail = 'time';
  end;
  if v_start is null or v_end is null or v_end <= v_start then raise exception 'invalid_input' using detail = 'time'; end if;
  -- 8. Validar sin redondear por el tipo de la columna.
  begin
    v_paid := (p ->> 'paid')::numeric;
  exception when invalid_text_representation or numeric_value_out_of_range then
    raise exception 'invalid_input' using detail = 'paid';
  end;
  if v_paid is null or v_paid not between 0 and 9999.99 or round(v_paid, 2) <> v_paid then
    raise exception 'invalid_input' using detail = 'paid';
  end if;
  -- 9. Zona normalizada.
  v_zone := btrim(regexp_replace(btrim(p ->> 'zone'), '\s+', ' ', 'g'));
  if v_zone is null or length(v_zone) not between 2 and 80 then raise exception 'invalid_input' using detail = 'zone'; end if;
  -- 10. Conservar una estrategia histórica inactiva al editar.
  begin
    v_strategy := (p ->> 'subchannel_id')::smallint;
  exception when invalid_text_representation or numeric_value_out_of_range then
    raise exception 'invalid_input' using detail = 'strategy';
  end;
  if not exists (
    select 1 from public.org_subchannels s join public.org_channels c on c.id = s.channel_id
    where s.id = v_strategy and c.volunteer_outings
      and ((s.active and c.active) or (v_id is not null and s.id = v_old.subchannel_id))
  ) then raise exception 'invalid_input' using detail = 'strategy'; end if;
  -- 11. Intervalos adyacentes sí; superpuestos no.
  if exists (
    select 1 from public.volunteer_outings o where o.volunteer_id = v_volunteer and o.work_date = v_day
      and o.id is distinct from v_id and v_start < o.end_time and v_end > o.start_time
  ) then raise exception 'outing_overlap'; end if;

  if v_id is null then
    insert into public.volunteer_outings(branch_id, volunteer_id, work_date, start_time, end_time, paid, zone, subchannel_id, created_by, updated_by)
    values (v_branch, v_volunteer, v_day, v_start, v_end, v_paid, v_zone, v_strategy, auth.uid(), auth.uid()) returning * into v_new;
  else
    update public.volunteer_outings set branch_id = v_branch, work_date = v_day, start_time = v_start, end_time = v_end,
      paid = v_paid, zone = v_zone, subchannel_id = v_strategy, updated_by = auth.uid(), updated_at = now()
    where id = v_id returning * into v_new;
  end if;
  insert into public.audit_log(table_name, row_id, actor_id, old, new)
  values ('volunteer_outings', v_new.id, auth.uid(), case when v_id is null then null else to_jsonb(v_old) end, to_jsonb(v_new));
  return v_new.id;
end;
$$;

create function public.volunteer_outing_delete(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_old public.volunteer_outings%rowtype;
begin
  if not public.is_manager() or not public.app_is_active() then raise exception 'forbidden'; end if;
  select * into v_old from public.volunteer_outings where id = p_id for update;
  if not found then raise exception 'not_found'; end if;
  if public.scoped_branch(v_old.branch_id) is distinct from v_old.branch_id then raise exception 'forbidden'; end if;
  if not public._outing_can_edit(v_old.work_date) then raise exception 'day_closed'; end if;
  delete from public.volunteer_outings where id = p_id;
  insert into public.audit_log(table_name, row_id, actor_id, old, new)
  values ('volunteer_outings', p_id, auth.uid(), to_jsonb(v_old), null);
end;
$$;

create function public.volunteer_outings(p_branch smallint, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_branch smallint;
  v_today date := (now() at time zone 'America/La_Paz')::date;
begin
  if not public.is_manager() or not public.app_is_active() then raise exception 'forbidden'; end if;
  v_branch := public.scoped_branch(p_branch);
  if v_branch is null then raise exception 'invalid_input' using detail = 'branch_id'; end if;
  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to) then
    raise exception 'invalid_input' using detail = 'range';
  end if;
  if p_to < p_from or p_to - p_from + 1 > 366 then raise exception 'invalid_input' using detail = 'range'; end if;
  return jsonb_build_object(
    'outings', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id, 'volunteer_id', o.volunteer_id, 'volunteer_name', v.full_name, 'work_date', o.work_date,
        'start_time', to_char(o.start_time, 'HH24:MI'), 'end_time', to_char(o.end_time, 'HH24:MI'),
        'minutes', extract(epoch from (o.end_time - o.start_time)) / 60, 'paid', o.paid, 'zone', o.zone,
        'subchannel_id', o.subchannel_id, 'subchannel_name', s.name, 'updated_by_name', u.full_name,
        'can_edit', public._outing_can_edit(o.work_date),
        'captures', (select count(*) from public.prospects x where x.created_by = o.volunteer_id
          and x.status <> 'duplicate_rejected'
          and (x.client_created_at at time zone 'America/La_Paz')::date = o.work_date
          and (x.client_created_at at time zone 'America/La_Paz') >= o.work_date + o.start_time
          and (x.client_created_at at time zone 'America/La_Paz') < o.work_date + o.end_time + interval '1 minute')
      ) order by o.work_date desc, o.start_time desc, o.id)
      from public.volunteer_outings o join public.profiles v on v.id = o.volunteer_id
      join public.org_subchannels s on s.id = o.subchannel_id left join public.profiles u on u.id = o.updated_by
      where o.branch_id = v_branch and o.work_date between p_from and p_to
    ), '[]'::jsonb),
    'strategies', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) order by s.sort, s.name)
      from public.org_subchannels s join public.org_channels c on c.id = s.channel_id
      where s.active and c.active and c.volunteer_outings
    ), '[]'::jsonb),
    'zones', coalesce((
      select jsonb_agg(z.zone order by z.uses desc, z.zone) from (
        select zone, count(*) as uses from public.volunteer_outings
        where branch_id = v_branch and work_date between v_today - 179 and v_today
        group by zone order by count(*) desc, zone limit 30
      ) z
    ), '[]'::jsonb),
    'can_edit_past', public.app_role() in ('sales_lead', 'general_manager', 'admin')
  );
end;
$$;

revoke execute on function public.volunteer_outing_save(jsonb) from public, anon;
revoke execute on function public.volunteer_outing_delete(uuid) from public, anon;
revoke execute on function public.volunteer_outings(smallint, date, date) from public, anon;
grant execute on function public.volunteer_outing_save(jsonb) to authenticated;
grant execute on function public.volunteer_outing_delete(uuid) to authenticated;
grant execute on function public.volunteer_outings(smallint, date, date) to authenticated;
