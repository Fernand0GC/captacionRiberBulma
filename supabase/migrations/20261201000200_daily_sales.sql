-- Spec 041: ventas del día cargadas a mano (mañana y tarde).
-- Deshacer: recrear monthly_goals_progress con specs/041-ventas-manuales/codex/vigentes.sql; luego:
-- drop function public.daily_sales_save(smallint, date, text, jsonb);
-- drop function public.daily_sales_save_full_day(smallint, date, jsonb);
-- drop function public._daily_sales_check_units(jsonb);
-- drop function public.daily_sales_get(smallint, date);
-- drop function public._daily_sales_can_edit(smallint, date);
-- drop function public._daily_sales_access(smallint);
-- drop table public.daily_sales;
-- Se deja small_appliances en el enum: quitarlo requiere recrear el tipo.

-- spec 041: seis combinaciones por turno, con autor original y última corrección.
create table if not exists public.daily_sales (
  branch_id smallint not null references public.branches(id),
  day date not null,
  shift text not null check (shift in ('morning', 'afternoon')),
  line public.product_line not null,
  payment text not null check (payment in ('credit', 'cash')),
  units integer not null check (units between 0 and 9999),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_by uuid not null references public.profiles(id),
  updated_at timestamptz not null default now(),
  primary key (branch_id, day, shift, line, payment)
);
alter table public.daily_sales add column if not exists full_day boolean not null default false;
comment on column public.daily_sales.full_day is 'El reporte incluye el día completo en la mañana y la tarde en cero.';
comment on table public.daily_sales is 'Ventas cargadas a mano por sucursal, día, turno, línea y forma de pago.';
comment on column public.daily_sales.branch_id is 'Sucursal que realizó las ventas.';
comment on column public.daily_sales.day is 'Día de las ventas, según la fecha de La Paz.';
comment on column public.daily_sales.shift is 'Turno: mañana o tarde; cada uno contiene solo sus propias ventas.';
comment on column public.daily_sales.line is 'Línea de producto vendida.';
comment on column public.daily_sales.payment is 'Forma de pago: crédito o contado.';
comment on column public.daily_sales.units is 'Unidades vendidas, entre cero y 9999.';
comment on column public.daily_sales.created_by is 'Persona que cargó el turno originalmente.';
comment on column public.daily_sales.created_at is 'Fecha y hora de la carga original.';
comment on column public.daily_sales.updated_by is 'Última persona que guardó el turno.';
comment on column public.daily_sales.updated_at is 'Fecha y hora del último guardado.';
alter table public.daily_sales enable row level security;
revoke all on public.daily_sales from anon, authenticated;

-- spec 041: acceso de gestión y del supervisor activo de la sucursal.
create or replace function public._daily_sales_access(p_branch smallint) returns boolean
language sql stable security definer set search_path = ''
as $function$
  select public.manages_branch(p_branch) or (public.app_is_active()
    and public.app_role() = 'field_supervisor' and public.app_branch() = p_branch);
$function$;
revoke execute on function public._daily_sales_access(smallint) from public, anon, authenticated;

create or replace function public._daily_sales_can_edit(p_branch smallint, p_day date) returns boolean
language sql stable security definer set search_path = ''
as $function$
  select coalesce(public._daily_sales_access(p_branch)
    and p_day <= (now() at time zone 'America/La_Paz')::date
    and (p_day = (now() at time zone 'America/La_Paz')::date
      or public.app_role() in ('sales_lead', 'general_manager', 'admin')), false);
$function$;
revoke execute on function public._daily_sales_can_edit(smallint, date) from public, anon, authenticated;

-- spec 041: validación compartida de las seis cantidades.
create or replace function public._daily_sales_check_units(p_units jsonb) returns void
language plpgsql security definer set search_path = ''
as $function$
declare
  v_key text;
  v_value jsonb;
begin
  if p_units is null then raise exception 'invalid_input' using detail = 'units'; end if;
  if jsonb_typeof(p_units) <> 'object' then raise exception 'invalid_input' using detail = 'units'; end if;
  for v_key, v_value in select key, value from jsonb_each(p_units) loop
    if v_key not in ('phones_credit', 'phones_cash', 'appliances_credit', 'appliances_cash',
                    'small_appliances_credit', 'small_appliances_cash') then
      raise exception 'invalid_input' using detail = 'units';
    end if;
    if v_value <> 'null'::jsonb then
      -- Separado del cast para rechazar texto, booleanos y objetos sin error de conversión.
      if jsonb_typeof(v_value) <> 'number' then raise exception 'invalid_input' using detail = 'units'; end if;
      if v_value::numeric <> trunc(v_value::numeric) or v_value::numeric not between 0 and 9999 then
        raise exception 'invalid_input' using detail = 'units';
      end if;
    end if;
  end loop;
end;
$function$;
revoke execute on function public._daily_sales_check_units(jsonb) from public, anon, authenticated;

-- spec 041: los controles se evalúan en el orden del contrato RF-03.
create or replace function public.daily_sales_save(p_branch smallint, p_day date, p_shift text, p_units jsonb)
returns void language plpgsql security definer set search_path = ''
as $function$
declare
  v_today date := (now() at time zone 'America/La_Paz')::date;
begin
  if public._daily_sales_access(p_branch) is not true then raise exception 'forbidden'; end if;
  if p_shift is null or p_shift not in ('morning', 'afternoon') then
    raise exception 'invalid_input' using detail = 'shift';
  end if;
  if p_day is null or p_day > v_today then raise exception 'invalid_input' using detail = 'day'; end if;
  if p_day < v_today and public.app_role() not in ('sales_lead', 'general_manager', 'admin') then
    raise exception 'day_closed';
  end if;
  if p_units is not null then perform public._daily_sales_check_units(p_units); end if;

  -- Serializa las ventas de la sucursal sin bloquear las claves foráneas de otros registros.
  perform 1 from public.branches where id = p_branch for no key update;
  if p_shift = 'afternoon' and not exists (
    select 1 from public.daily_sales where branch_id = p_branch and day = p_day and shift = 'morning'
  ) then raise exception 'shift_order'; end if;
  if p_shift = 'morning' and p_units is null and exists (
    select 1 from public.daily_sales where branch_id = p_branch and day = p_day and shift = 'afternoon'
  ) then raise exception 'shift_order'; end if;
  if p_shift = 'afternoon' then
    update public.daily_sales set full_day = false where branch_id = p_branch and day = p_day;
  end if;

  if p_units is null then
    delete from public.daily_sales where branch_id = p_branch and day = p_day and shift = p_shift;
  else
    insert into public.daily_sales (branch_id, day, shift, line, payment, units, created_by, updated_by)
    select p_branch, p_day, p_shift, l.line::public.product_line, p.payment,
      coalesce((p_units ->> (l.line || '_' || p.payment))::numeric, 0)::integer, auth.uid(), auth.uid()
    from (values ('phones'), ('appliances'), ('small_appliances')) l(line)
    cross join (values ('credit'), ('cash')) p(payment)
    where true
    on conflict (branch_id, day, shift, line, payment) do update
      set units = excluded.units, updated_by = auth.uid(), updated_at = now();
  end if;
end;
$function$;
revoke execute on function public.daily_sales_save(smallint, date, text, jsonb) from public, anon;
grant execute on function public.daily_sales_save(smallint, date, text, jsonb) to authenticated;

-- spec 041: día completo en una sola operación, únicamente sobre un día vacío.
create or replace function public.daily_sales_save_full_day(p_branch smallint, p_day date, p_units jsonb)
returns void language plpgsql security definer set search_path = ''
as $function$
declare
  v_today date := (now() at time zone 'America/La_Paz')::date;
begin
  if public._daily_sales_access(p_branch) is not true then raise exception 'forbidden'; end if;
  if p_day is null or p_day > v_today then raise exception 'invalid_input' using detail = 'day'; end if;
  if p_day < v_today and public.app_role() not in ('sales_lead', 'general_manager', 'admin') then
    raise exception 'day_closed';
  end if;
  perform public._daily_sales_check_units(p_units);
  -- Serializa las ventas de la sucursal sin bloquear las claves foráneas de otros registros.
  perform 1 from public.branches where id = p_branch for no key update;
  if exists (select 1 from public.daily_sales where branch_id = p_branch and day = p_day) then
    raise exception 'shift_order';
  end if;
  insert into public.daily_sales (branch_id, day, shift, line, payment, units, full_day, created_by, updated_by)
  select p_branch, p_day, s.shift, l.line::public.product_line, p.payment,
    case when s.shift = 'morning'
      then coalesce((p_units ->> (l.line || '_' || p.payment))::numeric, 0)::integer
      else 0 end, true, auth.uid(), auth.uid()
  from (values ('morning'), ('afternoon')) s(shift)
  cross join (values ('phones'), ('appliances'), ('small_appliances')) l(line)
  cross join (values ('credit'), ('cash')) p(payment);
end;
$function$;
revoke execute on function public.daily_sales_save_full_day(smallint, date, jsonb) from public, anon;
grant execute on function public.daily_sales_save_full_day(smallint, date, jsonb) to authenticated;

-- spec 041: turno sin filas = null; acumulado hasta el día elegido inclusive.
create or replace function public.daily_sales_get(p_branch smallint, p_day date) returns jsonb
language plpgsql stable security definer set search_path = ''
as $function$
declare
  v_shifts jsonb := '{}'::jsonb;
  v_shift text;
  v_units jsonb;
  v_total bigint;
  v_full_day boolean;
  v_created record;
  v_updated record;
  v_month jsonb;
begin
  if public._daily_sales_access(p_branch) is not true then raise exception 'forbidden'; end if;
  foreach v_shift in array array['morning', 'afternoon'] loop
    select d.created_at, p.full_name into v_created
    from public.daily_sales d join public.profiles p on p.id = d.created_by
    where d.branch_id = p_branch and d.day = p_day and d.shift = v_shift
    order by d.created_at, d.line, d.payment limit 1;
    if not found then
      v_shifts := v_shifts || jsonb_build_object(v_shift, null);
      continue;
    end if;
    select d.updated_at, p.full_name into v_updated
    from public.daily_sales d join public.profiles p on p.id = d.updated_by
    where d.branch_id = p_branch and d.day = p_day and d.shift = v_shift
    order by d.updated_at desc, d.line, d.payment limit 1;

    select jsonb_object_agg(l.line || '_' || p.payment, coalesce(d.units, 0)), sum(coalesce(d.units, 0)), bool_or(d.full_day)
      into v_units, v_total, v_full_day
    from (values ('phones'), ('appliances'), ('small_appliances')) l(line)
    cross join (values ('credit'), ('cash')) p(payment)
    left join public.daily_sales d on d.branch_id = p_branch and d.day = p_day and d.shift = v_shift
      and d.line = l.line::public.product_line and d.payment = p.payment;
    v_shifts := v_shifts || jsonb_build_object(v_shift, jsonb_build_object(
      'units', v_units, 'total', v_total, 'full_day', v_full_day,
      'created_by_name', v_created.full_name, 'created_at', v_created.created_at,
      'updated_by_name', v_updated.full_name, 'updated_at', v_updated.updated_at
    ));
  end loop;

  select jsonb_object_agg(l.line, jsonb_build_object('credit', s.credit, 'cash', s.cash)) into v_month
  from (values ('phones'), ('appliances'), ('small_appliances')) l(line)
  cross join lateral (
    select coalesce(sum(d.units) filter (where d.payment = 'credit'), 0) as credit,
           coalesce(sum(d.units) filter (where d.payment = 'cash'), 0) as cash
    from public.daily_sales d
    where d.branch_id = p_branch and d.line = l.line::public.product_line
      and d.day between date_trunc('month', p_day)::date and p_day
  ) s;
  return jsonb_build_object('day', p_day, 'branch_id', p_branch,
    'can_edit', public._daily_sales_can_edit(p_branch, p_day), 'shifts', v_shifts, 'month', v_month);
end;
$function$;
revoke execute on function public.daily_sales_get(smallint, date) from public, anon;
grant execute on function public.daily_sales_get(smallint, date) to authenticated;

-- spec 041: cuerpo vigente; solo cambia el origen del avance y se conserva la referencia automática.
CREATE OR REPLACE FUNCTION public.monthly_goals_progress(p_month date, p_branch smallint DEFAULT NULL::smallint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  tz constant text := 'America/La_Paz';
  v_month date := date_trunc('month', p_month)::date;
  v_today date := (now() at time zone tz)::date;
  v_days_left integer;
  v_branch smallint := p_branch;
begin
  if not public.app_is_active() or not public.is_manager() then raise exception 'forbidden'; end if;
  v_branch := public.scoped_branch(p_branch);
  v_days_left := case
    when v_today < v_month then (v_month + interval '1 month')::date - v_month
    when v_today >= (v_month + interval '1 month')::date then 0
    else (v_month + interval '1 month')::date - v_today end;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'branch_id', b.id, 'branch_name', b.name, 'line', l.line, 'goal', mg.units,
      'sales', s.credit + s.cash, 'sales_credit', s.credit, 'sales_cash', s.cash,
      'system_sales', system_sales.n, 'remaining', greatest(coalesce(mg.units, 0) - (s.credit + s.cash), 0), 'days_left', v_days_left,
      'daily_target', case when v_days_left > 0 and mg.units is not null then ceil(greatest(mg.units - (s.credit + s.cash), 0)::numeric / v_days_left) end
    ) order by b.id, l.line)
    from public.branches b
    cross join (select unnest(enum_range(null::public.product_line)) as line) l
    left join public.monthly_goals mg on mg.branch_id = b.id and mg.line = l.line and mg.month = v_month
    cross join lateral (
      select count(distinct e.prospect_id) as n
      from public.stage_events e
      join public.prospects p on p.id = e.prospect_id
      join public.products pr on pr.id = p.product_id
      where e.to_stage = 'sale' and p.status = 'active' and p.branch_id = b.id and pr.line = l.line
        and e.created_at >= (v_month::timestamp at time zone tz)
        and e.created_at < ((v_month + interval '1 month')::timestamp at time zone tz)
    ) system_sales
    cross join lateral (
      select coalesce(sum(d.units) filter (where d.payment = 'credit'), 0) as credit,
             coalesce(sum(d.units) filter (where d.payment = 'cash'), 0) as cash
      from public.daily_sales d
      where d.branch_id = b.id and d.line = l.line
        and d.day >= v_month and d.day < (v_month + interval '1 month')::date
    ) s
    where b.active and (v_branch is null or b.id = v_branch)
  ), '[]'::jsonb);
end;
$function$;
