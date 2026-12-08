-- Cuerpos VIGENTES en la base local (2026-12-08). Solo referencia para Codex: no se ejecuta.
CREATE OR REPLACE FUNCTION public._daily_sales_access(p_branch smallint)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.manages_branch(p_branch) or (public.app_is_active()
    and public.app_role() = 'field_supervisor' and public.app_branch() = p_branch);
$function$
;
CREATE OR REPLACE FUNCTION public._daily_sales_can_edit(p_branch smallint, p_day date)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(public._daily_sales_access(p_branch)
    and p_day <= (now() at time zone 'America/La_Paz')::date
    and (p_day = (now() at time zone 'America/La_Paz')::date
      or public.app_role() in ('sales_lead', 'general_manager', 'admin')), false);
$function$
;
CREATE OR REPLACE FUNCTION public._daily_sales_check_units(p_units jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.daily_sales_get(p_branch smallint, p_day date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    'day_goal', (select case when o.branch_id is not null then o.sales else g.sales end
                 from (select p_branch as branch_id) requested
                 left join public.daily_goal_base g on g.branch_id = requested.branch_id
                 left join public.daily_goal_overrides o on o.branch_id = requested.branch_id and o.day = p_day),
    'can_edit', public._daily_sales_can_edit(p_branch, p_day), 'shifts', v_shifts, 'month', v_month);
end;
$function$
;
CREATE OR REPLACE FUNCTION public.daily_sales_save(p_branch smallint, p_day date, p_shift text, p_units jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.daily_sales_save_full_day(p_branch smallint, p_day date, p_units jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$
;
-- grants vigentes:
daily_sales_overview: postgres=X/postgres authenticated=X/postgres service_role=X/postgres
_daily_sales_access: postgres=X/postgres service_role=X/postgres
_daily_sales_can_edit: postgres=X/postgres service_role=X/postgres
daily_sales_save: postgres=X/postgres authenticated=X/postgres service_role=X/postgres
_daily_sales_check_units: postgres=X/postgres service_role=X/postgres
daily_sales_save_full_day: postgres=X/postgres authenticated=X/postgres service_role=X/postgres
daily_sales_get: postgres=X/postgres authenticated=X/postgres service_role=X/postgres
