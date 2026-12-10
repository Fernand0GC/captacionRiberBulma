-- Cuerpos vigentes en producción y local (idénticos, verificado 2026-12-10). Sirven para partir y para deshacer la 059.
CREATE OR REPLACE FUNCTION public._daily_sales_check_channels(p_branch smallint, p_day date, p_shift text, p_units jsonb, p_channels jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_key text;
  v_cell jsonb;
  v_id text;
  v_value jsonb;
  v_sum numeric;
begin
  if p_channels is null then
    if exists (
      select 1 from public.daily_sales_channels d
      where d.branch_id = p_branch and d.day = p_day and d.shift = p_shift
      group by d.line, d.payment
      having sum(d.units) > coalesce((p_units ->> (d.line || '_' || d.payment))::numeric, 0)
    ) then raise exception 'channel_split'; end if;
    return;
  end if;
  if jsonb_typeof(p_channels) <> 'object' then raise exception 'channel_split'; end if;
  for v_key, v_cell in select key, value from jsonb_each(p_channels) loop
    if v_key not in ('phones_credit', 'phones_cash', 'appliances_credit', 'appliances_cash',
                     'small_appliances_credit', 'small_appliances_cash') then
      raise exception 'channel_split';
    end if;
    if jsonb_typeof(v_cell) <> 'object' then raise exception 'channel_split'; end if;
    v_sum := 0;
    for v_id, v_value in select key, value from jsonb_each(v_cell) loop
      if jsonb_typeof(v_value) <> 'number' then raise exception 'channel_split'; end if;
      if v_value::numeric <> trunc(v_value::numeric) or v_value::numeric not between 0 and 9999 then
        raise exception 'channel_split';
      end if;
      if v_value::numeric = 0 then continue; end if;
      -- Comparar como texto evita casts de ids malformados o fuera de rango.
      if not exists (
        select 1 from public.channels c where c.id::text = v_id
          and (c.active or exists (
            select 1 from public.daily_sales_channels d
            where d.branch_id = p_branch and d.day = p_day and d.shift = p_shift
              and d.line || '_' || d.payment = v_key and d.channel_id = c.id
          ))
      ) then raise exception 'channel_split'; end if;
      v_sum := v_sum + v_value::numeric;
    end loop;
    if v_sum > coalesce((p_units ->> v_key)::numeric, 0) then raise exception 'channel_split'; end if;
  end loop;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.daily_sales_save(p_branch smallint, p_day date, p_shift text, p_units jsonb, p_channels jsonb DEFAULT NULL::jsonb)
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
  if p_units is not null then
    perform public._daily_sales_check_channels(p_branch, p_day, p_shift, p_units, p_channels);
  end if;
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
    if p_channels is not null then
      delete from public.daily_sales_channels
      where branch_id = p_branch and day = p_day and shift = p_shift;
      insert into public.daily_sales_channels (branch_id, day, shift, line, payment, channel_id, units)
      select p_branch, p_day, p_shift, d.line, d.payment, c.id, (v.value::numeric)::integer
      from public.daily_sales d
      cross join lateral jsonb_each(p_channels -> (d.line || '_' || d.payment)) v
      join public.channels c on c.id::text = v.key
      where d.branch_id = p_branch and d.day = p_day and d.shift = p_shift
        and v.value::numeric > 0;
    end if;
  end if;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.daily_sales_save_full_day(p_branch smallint, p_day date, p_units jsonb, p_channels jsonb DEFAULT NULL::jsonb)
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
  perform public._daily_sales_check_channels(p_branch, p_day, 'morning', p_units, p_channels);
  insert into public.daily_sales (branch_id, day, shift, line, payment, units, full_day, created_by, updated_by)
  select p_branch, p_day, s.shift, l.line::public.product_line, p.payment,
    case when s.shift = 'morning'
      then coalesce((p_units ->> (l.line || '_' || p.payment))::numeric, 0)::integer
      else 0 end, true, auth.uid(), auth.uid()
  from (values ('morning'), ('afternoon')) s(shift)
  cross join (values ('phones'), ('appliances'), ('small_appliances')) l(line)
  cross join (values ('credit'), ('cash')) p(payment);
  if p_channels is not null then
    delete from public.daily_sales_channels
    where branch_id = p_branch and day = p_day and shift = 'morning';
    insert into public.daily_sales_channels (branch_id, day, shift, line, payment, channel_id, units)
    select p_branch, p_day, 'morning', d.line, d.payment, c.id, (v.value::numeric)::integer
    from public.daily_sales d
    cross join lateral jsonb_each(p_channels -> (d.line || '_' || d.payment)) v
    join public.channels c on c.id::text = v.key
    where d.branch_id = p_branch and d.day = p_day and d.shift = 'morning'
      and v.value::numeric > 0;
  end if;
end;
$function$
;
