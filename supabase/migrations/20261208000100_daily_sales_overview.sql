-- Spec 055: Metas › Ventas del día con «Todas las sucursales» (daily_sales_overview). La escribe Codex.

-- Resumen de lectura para gerencia, Sistemas y jefes de ventas en sus sucursales.
create or replace function public.daily_sales_overview(p_day date) returns jsonb
language plpgsql stable security definer set search_path = ''
as $function$
declare
  v_today date := (now() at time zone 'America/La_Paz')::date;
  v_result jsonb;
begin
  if public.app_is_active() is not true
    or (public.app_role() in ('general_manager', 'admin', 'sales_lead')) is not true then
    raise exception 'forbidden';
  end if;
  p_day := coalesce(p_day, v_today);
  if p_day > v_today then
    raise exception 'invalid_input' using detail = 'day';
  end if;

  -- Las tres líneas existen aun sin ventas. Primero sumamos turnos por línea,
  -- luego sucursales; el ajuste sustituye la base incluso si su meta es nula.
  with scoped as (
    select b.id, b.name
    from public.branches b
    where b.active and public.manages_branch(b.id)
  ), by_line as (
    select b.id, b.name, l.line,
      coalesce(bool_or(d.shift = 'morning'), false) as morning,
      coalesce(bool_or(d.shift = 'afternoon'), false) as afternoon,
      coalesce(bool_or(d.full_day), false) as full_day,
      coalesce(sum(d.units) filter (where d.payment = 'credit'), 0) as credit,
      coalesce(sum(d.units) filter (where d.payment = 'cash'), 0) as cash
    from scoped b
    cross join (values ('phones'), ('appliances'), ('small_appliances')) l(line)
    left join public.daily_sales d on d.branch_id = b.id and d.day = p_day
      and d.line = l.line::public.product_line
    group by b.id, b.name, l.line
  ), by_branch as (
    select id, name, bool_or(morning) as morning, bool_or(afternoon) as afternoon,
      bool_or(full_day) as full_day,
      jsonb_object_agg(line, jsonb_build_object('credit', credit, 'cash', cash)) as lines,
      sum(credit + cash) as total
    from by_line
    group by id, name
  )
  select jsonb_build_object('day', p_day, 'branches', coalesce(jsonb_agg(
    jsonb_build_object(
      'branch_id', b.id, 'branch_name', b.name,
      'morning', b.morning, 'afternoon', b.afternoon, 'full_day', b.full_day,
      'lines', b.lines, 'total', b.total,
      'day_goal', case when o.branch_id is not null then o.sales else g.sales end
    ) order by b.id
  ), '[]'::jsonb)) into v_result
  from by_branch b
  left join public.daily_goal_base g on g.branch_id = b.id
  left join public.daily_goal_overrides o on o.branch_id = b.id and o.day = p_day;
  return v_result;
end;
$function$;
revoke execute on function public.daily_sales_overview(date) from public, anon;
grant execute on function public.daily_sales_overview(date) to authenticated;
