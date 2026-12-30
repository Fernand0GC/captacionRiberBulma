-- Spec 087, pasos 2 a 4. Reversión en specs/087-reporte-noche/reversion-087-paso-2.sql.
-- El paso de tránsito ya debe estar instalado.
do $$
begin
  if not exists (select 1 from public.riber_branches) or
     to_regprocedure('public._daily_sales_can_edit(smallint,date)') is null then
    raise exception 'Faltan sucursales o permisos de ventas';
  end if;
end $$;

create table public.riber_sales_daily (
  day date not null,
  branch_id smallint references public.riber_branches(branch_id),
  class text check (class in ('phone','phone_used','major','minor','appliance_used')),
  payment text check (payment in ('credit','cash')),
  units int not null check (units >= 0),
  primary key (day, branch_id, class, payment)
);
create table public.riber_stock_daily (
  day date not null,
  branch_id smallint references public.riber_branches(branch_id),
  class text check (class in ('phone','phone_used','major','minor','appliance_used')),
  units int not null check (units >= 0),
  primary key (day, branch_id, class)
);
create table public.riber_warranty_daily (
  day date not null,
  branch_id smallint references public.riber_branches(branch_id),
  line text check (line in ('phones','appliances')),
  units int not null check (units >= 0),
  primary key (day, branch_id, line)
);
create table public.riber_top_monthly (
  branch_id smallint references public.riber_branches(branch_id),
  month date check (extract(day from month) = 1),
  class text check (class in ('phone','phone_used','major','minor','appliance_used')),
  name text check (btrim(name) <> ''),
  units int not null check (units >= 0),
  primary key (month, branch_id, class, name)
);
create table public.riber_reads (
  day date not null,
  branch_id smallint references public.riber_branches(branch_id),
  read_at timestamptz,
  failed_at timestamptz,
  check (read_at is not null or failed_at is not null),
  primary key (day, branch_id)
);
create table public.riber_months (
  branch_id smallint references public.riber_branches(branch_id),
  month date check (extract(day from month) = 1),
  read_at timestamptz not null,
  primary key (month, branch_id)
);
create table public.held_units (
  day date not null,
  branch_id smallint references public.riber_branches(branch_id),
  phones int not null check (phones between 0 and 9999),
  appliances int not null check (appliances between 0 and 9999),
  updated_by uuid not null references public.profiles(id),
  updated_at timestamptz not null default now(),
  acting_by uuid references public.profiles(id),
  primary key (day, branch_id)
);
create index held_units_branch_day on public.held_units(branch_id, day);
create table public.kardex_daily (
  day date not null,
  branch_id smallint references public.riber_branches(branch_id),
  read_at timestamptz,
  failed_at timestamptz,
  status text not null check (status in ('closed','draft','reopen_requested','missing','unreadable')),
  closed_by text,
  closed_at timestamptz,
  reopens int not null check (reopens >= 0),
  mismatches int not null check (mismatches >= 0),
  classes jsonb check (jsonb_typeof(classes) = 'object'),
  items jsonb check (jsonb_typeof(items) = 'array'),
  check (case when status='unreadable' then read_at is null and failed_at is not null
              else read_at is not null end),
  check (status <> 'closed' or (closed_by is not null and closed_at is not null)),
  primary key (day, branch_id)
);

-- Las claves primarias empiezan por día o mes para las consultas por fecha.
alter table public.riber_sales_daily enable row level security;
alter table public.riber_stock_daily enable row level security;
alter table public.riber_warranty_daily enable row level security;
alter table public.riber_top_monthly enable row level security;
alter table public.riber_reads enable row level security;
alter table public.riber_months enable row level security;
alter table public.held_units enable row level security;
alter table public.kardex_daily enable row level security;
revoke all on public.riber_sales_daily, public.riber_stock_daily, public.riber_warranty_daily,
  public.riber_top_monthly, public.riber_reads, public.riber_months, public.held_units, public.kardex_daily
  from public, anon, authenticated, service_role;

create function public.riber_sync_plan() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('today', today, 'last_day', date '2027-01-14',
    'branches', coalesce((select jsonb_agg(riber_key order by sort) from public.riber_branches), '[]'),
    'closed', coalesce((select jsonb_agg(b.riber_key || ':' || to_char(m.month,'YYYY-MM') order by b.sort,m.month)
      from public.riber_months m join public.riber_branches b using(branch_id)
      where m.month + interval '1 month' <= today
        and m.month + interval '1 month' <= (m.read_at at time zone 'America/La_Paz')), '[]'))
  from (select (now() at time zone 'America/La_Paz')::date today) d;
$$;

-- No mezclar vueltas concurrentes, incluso si se solapan al cambiar el mes.
create function public.riber_sync_save(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b smallint;
  d date := (p->>'day')::date;
  t timestamptz := (p->>'read_at')::timestamptz;
  periods date[];
  kinds constant text[] := array['phone','phone_used','major','minor','appliance_used'];
  lines constant text[] := array['phones','appliances'];
  x jsonb;
begin
  select branch_id into b from public.riber_branches where riber_key = p->>'branch' for no key update;
  if b is null or d is null or not isfinite(d) or t is null or not isfinite(t)
     or jsonb_typeof(p->'ok') is distinct from 'boolean' then raise exception 'invalid_input'; end if;
  if exists (select 1 from public.riber_reads where day=d and branch_id=b and read_at > t) then return; end if;

  if p->'ok' = 'false'::jsonb then
    insert into public.riber_reads(day,branch_id,failed_at) values(d,b,t)
    on conflict(day,branch_id) do update set failed_at = greatest(riber_reads.failed_at,excluded.failed_at);
    return;
  end if;

  if jsonb_typeof(p->'months') is distinct from 'array' or jsonb_typeof(p->'sales') is distinct from 'array'
    or jsonb_typeof(p->'top') is distinct from 'array' or jsonb_typeof(p->'stock') is distinct from 'object'
    or jsonb_typeof(p->'warranty') is distinct from 'object' then raise exception 'invalid_input'; end if;
  if jsonb_array_length(p->'months') = 0 or exists (
    select 1 from jsonb_array_elements_text(p->'months') m where m is null or m !~ '^[0-9]{4}-(0[1-9]|1[012])$'
  ) then raise exception 'invalid_input'; end if;
  select array_agg(distinct (m || '-01')::date) into periods from jsonb_array_elements_text(p->'months') m;
  if cardinality(periods) <> jsonb_array_length(p->'months') or d < any(periods) then raise exception 'invalid_input'; end if;
  if exists (select 1 from public.riber_months where branch_id=b and month=any(periods) and read_at > t) then return; end if;

  if not ((p->'stock') ?& kinds and (p->'warranty') ?& lines)
    or (p->'stock') - kinds <> '{}'::jsonb or (p->'warranty') - lines <> '{}'::jsonb then raise exception 'invalid_input'; end if;
  for x in
    select value from jsonb_each(p->'stock') union all select value from jsonb_each(p->'warranty')
    union all select value->'units' from jsonb_array_elements(p->'sales')
    union all select value->'units' from jsonb_array_elements(p->'top')
  loop
    if jsonb_typeof(x) is distinct from 'number' or x::text !~ '^[0-9]+$' or x::numeric > 2147483647 then
      raise exception 'invalid_input';
    end if;
  end loop;
  if exists (
    select 1 from jsonb_array_elements(p->'sales') s
    where (s->>'class'=any(kinds) and s->>'payment' in ('credit','cash')
      and s->>'day' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' and (s->>'day')::date <= d
      and date_trunc('month',(s->>'day')::date)::date=any(periods)) is not true
  ) or exists (
    select 1 from jsonb_array_elements(p->'top') s
    where (s->>'class'=any(kinds) and jsonb_typeof(s->'name')='string' and btrim(s->>'name') <> ''
      and s->>'month' ~ '^[0-9]{4}-[0-9]{2}$' and (s->>'month'||'-01')::date=any(periods)) is not true
  ) or exists (
    select 1 from jsonb_array_elements(p->'sales') s group by s->>'day',s->>'class',s->>'payment' having count(*) > 1
  ) or exists (
    select 1 from jsonb_array_elements(p->'top') s group by s->>'month',s->>'class',s->>'name' having count(*) > 1
  ) then raise exception 'invalid_input'; end if;

  delete from public.riber_sales_daily where branch_id=b and date_trunc('month',day)::date=any(periods);
  insert into public.riber_sales_daily
    select s.day,b,s.class,s.payment,s.units from jsonb_to_recordset(p->'sales') s(day date,class text,payment text,units int);
  delete from public.riber_top_monthly where branch_id=b and month=any(periods);
  insert into public.riber_top_monthly
    select b,(s.month||'-01')::date,s.class,s.name,s.units from jsonb_to_recordset(p->'top') s(month text,class text,name text,units int);
  insert into public.riber_months select b,m,t from unnest(periods) m
    on conflict(month,branch_id) do update set read_at=excluded.read_at;
  insert into public.riber_stock_daily select d,b,key,value::int from jsonb_each_text(p->'stock')
    on conflict(day,branch_id,class) do update set units=excluded.units;
  insert into public.riber_warranty_daily select d,b,key,value::int from jsonb_each_text(p->'warranty')
    on conflict(day,branch_id,line) do update set units=excluded.units;
  -- Un éxito retrasado puede completar el mes, sin ocultar una falla posterior.
  insert into public.riber_reads(day,branch_id,read_at) values(d,b,t)
    on conflict(day,branch_id) do update set read_at=t,
      failed_at=case when riber_reads.failed_at > t then riber_reads.failed_at end;
end $$;

create function public.kardex_sync_save(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  d date := (p->>'day')::date;
  t timestamptz := (p->>'read_at')::timestamptz;
  r record;
begin
  if d is null or t is null or not isfinite(d) or not isfinite(t) or jsonb_typeof(p->'rows') is distinct from 'array'
    or exists (select 1 from jsonb_array_elements(p->'rows') entry left join public.riber_branches b on b.riber_key=entry->>'branch'
      where b.branch_id is null) then raise exception 'invalid_input'; end if;
  for r in
    select b.branch_id,x.* from jsonb_to_recordset(p->'rows') x(branch text,status text,closed_by text,
      closed_at timestamptz,reopens int,mismatches int,classes jsonb,items jsonb)
    join public.riber_branches b on b.riber_key=x.branch order by b.branch_id
  loop
    if r.status='unreadable' then
      insert into public.kardex_daily(day,branch_id,failed_at,status,reopens,mismatches)
        values(d,r.branch_id,t,r.status,0,0)
        on conflict(day,branch_id) do update set failed_at=greatest(kardex_daily.failed_at,t)
        where kardex_daily.read_at is null or kardex_daily.read_at < t;
    else
      insert into public.kardex_daily(day,branch_id,read_at,status,closed_by,closed_at,reopens,mismatches,classes,items)
        values(d,r.branch_id,t,r.status,r.closed_by,r.closed_at,r.reopens,r.mismatches,r.classes,r.items)
        on conflict(day,branch_id) do update set read_at=t,status=excluded.status,closed_by=excluded.closed_by,
          closed_at=excluded.closed_at,reopens=excluded.reopens,mismatches=excluded.mismatches,
          classes=excluded.classes,items=excluded.items,
          failed_at=case when kardex_daily.failed_at > t then kardex_daily.failed_at end
        where kardex_daily.read_at is null or t >= kardex_daily.read_at;
    end if;
  end loop;
end $$;

-- El alcance global de scoped_branches es null. Aquí siempre devolvemos una lista explícita.
create function public._night_scope(p_day date,p_branch smallint) returns smallint[]
language plpgsql stable security definer set search_path = '' as $$
declare
  allowed smallint[];
begin
  if (public.app_is_active() and public.app_role() in ('general_manager','admin','sales_lead')) is not true then
    raise exception 'forbidden';
  end if;
  if p_day is null or p_day > (now() at time zone 'America/La_Paz')::date then
    raise exception 'invalid_input' using detail='day';
  end if;
  allowed := public.scoped_branches(p_branch);
  return array(select branch_id from public.riber_branches where allowed is null or branch_id=any(allowed) order by sort);
end $$;

create function public._night_sales(ids smallint[],periods date[],until_day date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_array(branch_id,day,class,credit,cash) order by branch_id,day,class),'[]')
  from (
    select s.branch_id,s.day,s.class,
      sum(case when payment='credit' then units else 0 end) credit,
      sum(case when payment='cash' then units else 0 end) cash
    from unnest(periods) m join public.riber_sales_daily s on s.day >= m and s.day < m + interval '1 month'
    where s.branch_id=any(ids) and s.units>0 and (until_day is null or s.day<=until_day)
    group by s.branch_id,s.day,s.class
  ) compact;
$$;

create function public.night_report(p_day date,p_branch smallint default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  ids smallint[] := public._night_scope(p_day,p_branch);
  first_day date := date_trunc('month',p_day)::date;
  result jsonb;
begin
  select jsonb_build_object(
    'day',p_day,'today',(now() at time zone 'America/La_Paz')::date,'last_day',date '2027-01-14',
    'transit_ready',exists(select 1 from public.shipment_days where day=p_day and ready_at is not null),
    'sales',public._night_sales(ids,array[(first_day-interval '1 month')::date,first_day],p_day),
    'branches',coalesce(jsonb_agg(jsonb_build_object(
      'id',b.id,'name',b.name,'read_at',r.read_at,'failed_at',r.failed_at,
      'stock',(select jsonb_object_agg(class,units) from public.riber_stock_daily where branch_id=b.id and day=p_day),
      'warranty',(select jsonb_object_agg(line,units) from public.riber_warranty_daily where branch_id=b.id and day=p_day),
      'transit',(select jsonb_build_object('phones',coalesce(sum(units) filter(where line='phones'),0),
        'appliances',coalesce(sum(units) filter(where line='appliances'),0)) from public.shipments
        where branch_id=b.id and loaded_on<=p_day and voided_at is null and (arrived_on is null or arrived_on>p_day)),
      'held',case when h.day is not null then jsonb_build_object('phones',h.phones,'appliances',h.appliances) end,
      'held_last',(select max(day) from public.held_units where branch_id=b.id and day<=p_day),
      'goals',(select jsonb_build_object('phones',max(units) filter(where line='phones'),
        'appliances',max(units) filter(where line='appliances')) from public.monthly_goals
        where branch_id=b.id and month=first_day),
      'manual',(select jsonb_build_object('phones',coalesce(sum(units) filter(where line='phones'),0),
        'appliances',coalesce(sum(units) filter(where line='appliances'),0),
        'small',coalesce(sum(units) filter(where line='small_appliances'),0))
        from public.daily_sales where branch_id=b.id and day=p_day having count(*)>0)
    ) order by rb.sort),'[]'))
  into result from public.riber_branches rb join public.branches b on b.id=rb.branch_id
    left join public.riber_reads r on r.branch_id=b.id and r.day=p_day
    left join public.held_units h on h.branch_id=b.id and h.day=p_day
  where b.id=any(ids);
  return result;
end $$;

create function public.night_comparison(p_day date,p_branch smallint default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  ids smallint[] := public._night_scope(p_day,p_branch);
  first_day date := date_trunc('month',p_day)::date;
  periods date[] := array[date '2026-07-01',date '2026-11-01'];
begin
  if not first_day=any(periods) then periods := array_append(periods,first_day); end if;
  return jsonb_build_object(
    'day',p_day,'months',array(select to_char(m,'YYYY-MM') from unnest(periods) m),
    'branches',(select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,
      'ready',array(select to_char(m.month,'YYYY-MM') from public.riber_months m
        where m.branch_id=b.id and m.month=any(periods)
          and (m.read_at at time zone 'America/La_Paz')::date >=
            case when m.month=first_day then p_day else (m.month+interval '1 month')::date end
        order by array_position(periods,m.month))) order by rb.sort),'[]')
      from public.riber_branches rb join public.branches b on b.id=rb.branch_id where b.id=any(ids)),
    'sales',public._night_sales(ids,periods,null),
    'top',(select coalesce(jsonb_agg(jsonb_build_object('branch_id',branch_id,'month',to_char(month,'YYYY-MM'),
      'class',class,'name',name,'units',units) order by month,branch_id,class,name),'[]')
      from public.riber_top_monthly where branch_id=any(ids) and month=any(periods) and units>0)
  );
end $$;

create function public.night_kardex(p_day date,p_branch smallint default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  ids smallint[] := public._night_scope(p_day,p_branch);
begin
  return (select jsonb_build_object('day',p_day,'rows',coalesce(jsonb_agg(jsonb_build_object(
    'branch_id',b.id,'name',b.name,'status',coalesce(k.status,'not_read'),'closed_by',k.closed_by,
    'closed_at',k.closed_at,'reopens',k.reopens,'mismatches',k.mismatches,'classes',k.classes,
    'read_at',k.read_at,'failed_at',k.failed_at,'items',case when p_branch is not null then k.items end) order by rb.sort),'[]'))
    from public.riber_branches rb join public.branches b on b.id=rb.branch_id
    left join public.kardex_daily k on k.branch_id=b.id and k.day=p_day where b.id=any(ids));
end $$;

-- En cobros sigue los permisos y el cierre de la carga manual.
create function public.held_units_get(p_branch smallint,p_day date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if public._daily_sales_access(p_branch) is not true then raise exception 'forbidden'; end if;
  return (select jsonb_build_object('phones',h.phones,'appliances',h.appliances,'updated_by_name',u.full_name,
    'in_report',exists(select 1 from public.riber_branches where branch_id=p_branch),
    'updated_at',h.updated_at,'can_edit',public._daily_sales_can_edit(p_branch,p_day))
    from (values (p_day)) d(day) left join public.held_units h on h.day=d.day and h.branch_id=p_branch
    left join public.profiles u on u.id=h.updated_by);
end $$;

create function public.held_units_save(p_branch smallint,p_day date,p_phones int,p_appliances int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public._daily_sales_access(p_branch) is not true then raise exception 'forbidden'; end if;
  if not exists(select 1 from public.riber_branches where branch_id=p_branch) then
    raise exception 'invalid_input' using detail='branch';
  end if;
  if p_day is null or p_day > (now() at time zone 'America/La_Paz')::date then
    raise exception 'invalid_input' using detail='day';
  end if;
  if public._daily_sales_can_edit(p_branch,p_day) is not true then raise exception 'day_closed'; end if;
  if (p_phones between 0 and 9999 and p_appliances between 0 and 9999) is not true then
    raise exception 'invalid_input' using detail='units';
  end if;
  insert into public.held_units(day,branch_id,phones,appliances,updated_by,acting_by)
    values(p_day,p_branch,p_phones,p_appliances,auth.uid(),public.acting_actor())
    on conflict(day,branch_id) do update set phones=excluded.phones,appliances=excluded.appliances,
      updated_by=excluded.updated_by,updated_at=now(),acting_by=excluded.acting_by;
end $$;

revoke all on function public._night_scope(date,smallint), public._night_sales(smallint[],date[],date),
  public.riber_sync_plan(), public.riber_sync_save(jsonb), public.kardex_sync_save(jsonb),
  public.night_report(date,smallint), public.night_comparison(date,smallint), public.night_kardex(date,smallint),
  public.held_units_get(smallint,date), public.held_units_save(smallint,date,int,int)
  from public, anon, authenticated, service_role;
grant execute on function public.riber_sync_plan(), public.riber_sync_save(jsonb), public.kardex_sync_save(jsonb)
  to service_role;
grant execute on function public.night_report(date,smallint), public.night_comparison(date,smallint),
  public.night_kardex(date,smallint), public.held_units_get(smallint,date), public.held_units_save(smallint,date,int,int)
  to authenticated;

do $$
begin
  if has_function_privilege('authenticated','public.riber_sync_save(jsonb)','execute')
    or has_function_privilege('anon','public.night_report(date,smallint)','execute')
    or not has_function_privilege('service_role','public.riber_sync_plan()','execute') then
    raise exception 'Permisos incorrectos en el reporte de la noche';
  end if;
end $$;
