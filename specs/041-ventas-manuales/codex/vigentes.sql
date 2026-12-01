-- Cuerpo VIGENTE en la base local (2026-12-01), fuente para la spec 041. No es una migración.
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
      'sales', s.n, 'remaining', greatest(coalesce(mg.units, 0) - s.n, 0), 'days_left', v_days_left,
      'daily_target', case when v_days_left > 0 and mg.units is not null then ceil(greatest(mg.units - s.n, 0)::numeric / v_days_left) end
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
    ) s
    where b.active and (v_branch is null or b.id = v_branch)
  ), '[]'::jsonb);
end;
$function$

