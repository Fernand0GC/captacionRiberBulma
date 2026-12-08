-- Spec 057: reparto de ventas por medio, en la misma transacción que las cantidades.
create table public.daily_sales_channels (
  branch_id smallint not null,
  day date not null,
  shift text not null,
  line public.product_line not null,
  payment text not null,
  channel_id smallint not null references public.channels(id),
  units integer not null check (units between 1 and 9999),
  primary key (branch_id, day, shift, line, payment, channel_id),
  foreign key (branch_id, day, shift, line, payment)
    references public.daily_sales (branch_id, day, shift, line, payment) on delete cascade
);
alter table public.daily_sales_channels enable row level security;
revoke all on table public.daily_sales_channels from anon, authenticated;

create or replace function public._daily_sales_check_channels(
  p_branch smallint, p_day date, p_shift text, p_units jsonb, p_channels jsonb
) returns void language plpgsql security definer set search_path = ''
as $function$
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
$function$;
revoke execute on function public._daily_sales_check_channels(smallint, date, text, jsonb, jsonb)
  from public, anon, authenticated;

drop function public.daily_sales_save(smallint, date, text, jsonb);
CREATE OR REPLACE FUNCTION public.daily_sales_save(p_branch smallint, p_day date, p_shift text, p_units jsonb, p_channels jsonb default null)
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
$function$;
revoke execute on function public.daily_sales_save(smallint, date, text, jsonb, jsonb) from public, anon;
grant execute on function public.daily_sales_save(smallint, date, text, jsonb, jsonb) to authenticated;

drop function public.daily_sales_save_full_day(smallint, date, jsonb);
CREATE OR REPLACE FUNCTION public.daily_sales_save_full_day(p_branch smallint, p_day date, p_units jsonb, p_channels jsonb default null)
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
$function$;
revoke execute on function public.daily_sales_save_full_day(smallint, date, jsonb, jsonb) from public, anon;
grant execute on function public.daily_sales_save_full_day(smallint, date, jsonb, jsonb) to authenticated;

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
  v_channels jsonb;
  v_options jsonb;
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
    select coalesce(jsonb_object_agg(c.cell, c.split), '{}'::jsonb) into v_channels
    from (
      select d.line || '_' || d.payment as cell, jsonb_object_agg(d.channel_id, d.units) as split
      from public.daily_sales_channels d
      where d.branch_id = p_branch and d.day = p_day and d.shift = v_shift
      group by d.line, d.payment
    ) c;
    v_shifts := v_shifts || jsonb_build_object(v_shift, jsonb_build_object(
      'channels', v_channels,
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
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'name', c.name, 'active', c.active, 'uses', u.units
  ) order by u.units desc, c.name), '[]'::jsonb) into v_options
  from public.channels c
  cross join lateral (
    select coalesce(sum(d.units), 0) as units from public.daily_sales_channels d
    where d.branch_id = p_branch and d.channel_id = c.id and d.day between p_day - 29 and p_day
  ) u
  where c.active or exists (
    select 1 from public.daily_sales_channels d
    where d.branch_id = p_branch and d.day = p_day and d.channel_id = c.id
  );
  return jsonb_build_object('day', p_day, 'branch_id', p_branch, 'channel_options', v_options,
    'day_goal', (select case when o.branch_id is not null then o.sales else g.sales end
                 from (select p_branch as branch_id) requested
                 left join public.daily_goal_base g on g.branch_id = requested.branch_id
                 left join public.daily_goal_overrides o on o.branch_id = requested.branch_id and o.day = p_day),
    'can_edit', public._daily_sales_can_edit(p_branch, p_day), 'shifts', v_shifts, 'month', v_month);
end;
$function$;
revoke execute on function public.daily_sales_get(smallint, date) from public, anon;
grant execute on function public.daily_sales_get(smallint, date) to authenticated;
