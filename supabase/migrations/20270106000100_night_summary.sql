-- Spec 087, paso 5: resumen compacto del Reporte de la noche.
do $$
begin
  if to_regprocedure('public.night_report(date,smallint)') is null then
    raise exception 'Falta el reporte de la noche';
  end if;
end $$;

create function public.night_summary(p_day date, p_branch smallint default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  -- night_report valida el día y el alcance con _night_scope antes de devolver las sucursales.
  report jsonb := public.night_report(p_day, p_branch);
  m date := date_trunc('month', p_day)::date;
  prev date := (m - interval '1 month')::date;
  july_end date := date '2026-07-01' + (p_day - m);
  nov_end date := least(date '2026-11-30', date '2026-11-01' + (p_day - m));
begin
  return (
    with branches as (
      select (b->>'id')::smallint as id, b - 'manual' as info, ord
      from jsonb_array_elements(report->'branches') with ordinality as x(b,ord)
    ), by_class as (
      -- Las cinco clases existen incluso cuando la lectura no trajo ventas.
      select b.id, c.class, c.line,
        array[sum(case when day=p_day and payment='credit' then units else 0 end),
              sum(case when day=p_day and payment='cash' then units else 0 end)] as daily,
        array[sum(case when day between m and p_day and payment='credit' then units else 0 end),
              sum(case when day between m and p_day and payment='cash' then units else 0 end)] as monthly,
        sum(case when day between prev and m-1 then units else 0 end) as previous,
        sum(case when day between p_day-13 and p_day then units else 0 end) as last14,
        sum(case when day between date '2026-07-01' and july_end then units else 0 end) as july,
        sum(case when day between date '2026-11-01' and nov_end then units else 0 end) as november,
        sum(case when payment='credit' and day between m and least(m+5,p_day) then units else 0 end) as w1,
        sum(case when payment='credit' and day between m+6 and least(m+12,p_day) then units else 0 end) as w2,
        sum(case when payment='credit' and day between m+13 and least(m+19,p_day) then units else 0 end) as w3,
        sum(case when payment='credit' and day between m+20 and p_day then units else 0 end) as w4
      from branches b
      cross join (values ('phone','phones'),('phone_used','phones'),('major','appliances'),
                         ('appliance_used','appliances'),('minor','small')) c(class,line)
      left join public.riber_sales_daily s on s.branch_id=b.id and s.class=c.class
        and (day between prev and p_day or day between date '2026-07-01' and july_end
          or day between date '2026-11-01' and nov_end)
      where b.info->>'read_at' is not null
      group by b.id,c.class,c.line
    ), sales as (
      select id, jsonb_object_agg(class,daily) as daily, jsonb_object_agg(class,monthly) as monthly
      from by_class group by id
    ), by_line as (
      select id,line,sum(previous) as previous,sum(last14) as last14,sum(july) as july,sum(november) as november,
        sum(w1) as w1,sum(w2) as w2,sum(w3) as w3,sum(w4) as w4
      from by_class group by id,line
    ), totals as (
      select id, jsonb_object_agg(line,previous) as previous, jsonb_object_agg(line,last14) as last14,
        jsonb_object_agg(line,july) as july, jsonb_object_agg(line,november) as november,
        jsonb_build_array(
          jsonb_object_agg(line,w1) filter(where line<>'small'),
          jsonb_object_agg(line,w2) filter(where line<>'small'),
          jsonb_object_agg(line,w3) filter(where line<>'small'),
          jsonb_object_agg(line,w4) filter(where line<>'small')) as credit_weeks
      from by_line group by id
    )
    select jsonb_build_object('day',report->'day','today',report->'today','last_day',report->'last_day',
      'branches',coalesce(jsonb_agg(b.info || jsonb_build_object(
        'stock',case when s.id is not null then b.info->'stock' end,
        'warranty',case when s.id is not null then b.info->'warranty' end,
        'day',s.daily,'month',s.monthly,'previous',t.previous,'last14',t.last14,
        'july',t.july,'november',t.november,'credit_weeks',t.credit_weeks
      ) order by b.ord),'[]'))
    from branches b left join sales s using(id) left join totals t using(id)
  );
end $$;

comment on function public.night_summary(date,smallint) is
  'Resumen nocturno por sucursal. Ventas por clase en orden crédito y contado, y datos de Riber Bulma nulos sin lectura.';
revoke all on function public.night_summary(date,smallint) from public, anon, authenticated, service_role;
grant execute on function public.night_summary(date,smallint) to authenticated;

do $$
begin
  if has_function_privilege('anon','public.night_summary(date,smallint)','execute')
    or not has_function_privilege('authenticated','public.night_summary(date,smallint)','execute') then
    raise exception 'Permisos incorrectos en el resumen nocturno';
  end if;
  if to_regclass('public.mcp_catalog') is not null then
    insert into public.mcp_catalog(fn,kind,area,summary) values
      ('night_summary','read','noche','Resume ventas, comparativas, avance semanal y existencias por sucursal.')
    on conflict (fn) do nothing;
  end if;
end $$;
