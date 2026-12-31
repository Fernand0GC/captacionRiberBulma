-- Spec 089, paso 1: último día del sistema actual.
create table public.night_source (
  source text primary key check (source='firestore'),
  cutover_day date not null,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz,
  acting_by uuid references public.profiles(id)
);
alter table public.night_source enable row level security;
revoke all on public.night_source from public,anon,authenticated,service_role;
insert into public.night_source(source,cutover_day) values ('firestore',date '2027-01-14');

create function public.night_cutover_set(p_cutover_day date) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  today date := (now() at time zone 'America/La_Paz')::date;
begin
  if (public.app_is_active() and public.app_role() in ('general_manager','admin')) is not true then
    raise exception 'forbidden';
  end if;
  if p_cutover_day is null or not isfinite(p_cutover_day)
    or p_cutover_day < date '2026-12-01' or p_cutover_day > today + interval '1 year' then
    raise exception 'invalid_input' using detail = 'cutover_day';
  end if;
  update public.night_source set cutover_day=p_cutover_day,updated_by=auth.uid(),
    updated_at=now(),acting_by=public.acting_actor() where source='firestore';
  return jsonb_build_object('cutover_day',p_cutover_day,'updated_at',now());
end $$;

revoke all on function public.night_cutover_set(date) from public,anon,authenticated,service_role;
grant execute on function public.night_cutover_set(date) to authenticated;

create or replace function public.riber_sync_plan() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('today', today, 'last_day', cutover_day, 'source', source,
    'branches', coalesce((select jsonb_agg(riber_key order by sort) from public.riber_branches), '[]'),
    'closed', coalesce((select jsonb_agg(b.riber_key || ':' || to_char(m.month,'YYYY-MM') order by b.sort,m.month)
      from public.riber_months m join public.riber_branches b using(branch_id)
      where m.month + interval '1 month' <= today
        and m.month + interval '1 month' <= (m.read_at at time zone 'America/La_Paz')), '[]'))
  from (select (now() at time zone 'America/La_Paz')::date today) d cross join public.night_source;
$$;

-- No mezclar vueltas concurrentes, incluso si se solapan al cambiar el mes.
create or replace function public.riber_sync_save(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  last_day date;
  b smallint;
  d date := (p->>'day')::date;
  t timestamptz := (p->>'read_at')::timestamptz;
  periods date[];
  kinds constant text[] := array['phone','phone_used','major','minor','appliance_used'];
  lines constant text[] := array['phones','appliances'];
  x jsonb;
begin
  select cutover_day into strict last_day from public.night_source for share;
  if d > last_day then raise exception 'after_cutover'; end if;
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

create or replace function public.kardex_sync_save(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  last_day date;
  d date := (p->>'day')::date;
  t timestamptz := (p->>'read_at')::timestamptz;
  r record;
begin
  select cutover_day into strict last_day from public.night_source for share;
  if d > last_day then raise exception 'after_cutover'; end if;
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

create or replace function public.night_report(p_day date,p_branch smallint default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  last_day date := (select cutover_day from public.night_source);
  ids smallint[] := public._night_scope(p_day,p_branch);
  first_day date := date_trunc('month',p_day)::date;
  result jsonb;
begin
  select jsonb_build_object(
    'day',p_day,'today',(now() at time zone 'America/La_Paz')::date,'last_day',last_day,
    'transit_ready',exists(select 1 from public.shipment_days where day=p_day and ready_at is not null),
    'sales',public._night_sales(ids,array[(first_day-interval '1 month')::date,first_day],least(p_day,last_day)),
    'branches',coalesce(jsonb_agg(jsonb_build_object(
      'id',b.id,'name',b.name,'read_at',r.read_at,'failed_at',r.failed_at,
      'stock',(select jsonb_object_agg(class,units) from public.riber_stock_daily where branch_id=b.id and day=p_day and p_day<=last_day),
      'warranty',(select jsonb_object_agg(line,units) from public.riber_warranty_daily where branch_id=b.id and day=p_day and p_day<=last_day),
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
    left join public.riber_reads r on r.branch_id=b.id and r.day=p_day and p_day<=last_day
    left join public.held_units h on h.branch_id=b.id and h.day=p_day
  where b.id=any(ids);
  return result;
end $$;

create or replace function public.night_comparison(p_day date,p_branch smallint default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  last_day date := (select cutover_day from public.night_source);
  ids smallint[] := public._night_scope(p_day,p_branch);
  first_day date := date_trunc('month',p_day)::date;
  periods date[] := array[date '2026-07-01',date '2026-11-01'];
begin
  if not first_day=any(periods) then periods := array_append(periods,first_day); end if;
  return jsonb_build_object(
    'day',p_day,'months',array(select to_char(m,'YYYY-MM') from unnest(periods) m),
    'branches',(select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,
      'ready',array(select to_char(m.month,'YYYY-MM') from public.riber_months m
        where m.branch_id=b.id and m.month=any(periods) and (m.month<>first_day or p_day<=last_day)
          and (m.read_at at time zone 'America/La_Paz')::date >=
            case when m.month=first_day then p_day else (m.month+interval '1 month')::date end
        order by array_position(periods,m.month))) order by rb.sort),'[]')
      from public.riber_branches rb join public.branches b on b.id=rb.branch_id where b.id=any(ids)),
    'sales',public._night_sales(ids,periods,last_day),
    'top',(select coalesce(jsonb_agg(jsonb_build_object('branch_id',branch_id,'month',to_char(month,'YYYY-MM'),
      'class',class,'name',name,'units',units) order by month,branch_id,class,name),'[]')
      from public.riber_top_monthly t join public.riber_months m using(branch_id,month)
      where branch_id=any(ids) and month=any(periods) and units>0
        -- El agregado mensual no permite separar ventas posteriores al corte.
        and (month + interval '1 month' <= last_day + 1 or (m.read_at at time zone 'America/La_Paz')::date<=last_day))
  );
end $$;

-- D2 y D8 · Para cada día gana el cerrado, en igualdad gana Captación.
-- Se filtra por estado después de resolver el empate, antes de elegir la última fecha.
create or replace function public._kardex_pick(p_branch smallint,p_day date,mode text)
returns table(day date,source text,items jsonb)
language sql stable security definer set search_path='' as $$
  with choices as (
    select e.day d,'captacion' origin,e.status='closed' done,e.items data
    from public.kardex_entries e where e.branch_id=p_branch and e.day<=p_day
    union all
    select k.day,'riber',k.status in ('closed','reopen_requested'),k.items
    from public.kardex_daily k where k.branch_id=p_branch and k.day<=p_day
      and k.day<=(select cutover_day from public.night_source)
      and k.status in ('closed','reopen_requested','draft')
  ), winners as (
    select distinct on (d) * from choices
    where case when mode='today' then d=p_day else d<p_day end
    order by d desc,done desc,(origin='captacion') desc
  )
  select d,origin,case when origin='captacion' then public._kardex_report_items(data) else data end
  from winners where mode='today' or done=(mode='previous') order by d desc limit 1
$$;

create or replace function public.kardex_get(p_branch smallint,p_day date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  last_day date := (select cutover_day from public.night_source);
  included boolean := public._kardex_scope(p_branch,p_day,false);
  prev jsonb := public._kardex_previous(p_branch,p_day);
  e public.kardex_entries;
  reading timestamptz;
begin
  select * into e from public.kardex_entries where day=p_day and branch_id=p_branch;
  select read_at into reading from public.riber_reads where p_day<=last_day and day=p_day and branch_id=p_branch;
  return jsonb_build_object('day',p_day,'today',(now() at time zone 'America/La_Paz')::date,
    'branch_id',p_branch,'in_report',included,'status',coalesce(e.status,'none'),'revision',coalesce(e.revision,0),
    'items',coalesce(e.items,(select jsonb_agg(jsonb_build_object(
      'class',i->'class','name',i->'name','initial',i->'units','initial_reason','','supplier',0,'collections',0,
      'other_branch',0,'from_branch',null,'sold',0,'sent',0,'to_branch',null,'adjusted',0,'adjusted_reason','',
      'warranty',0,'loaned',0) order by n) from jsonb_array_elements(prev->'items') with ordinality a(i,n)),'[]'),
    'note',coalesce(e.note,''),'updated_at',e.updated_at,'closed_at',e.closed_at,'reopens',coalesce(e.reopens,0),
    'updated_by_name',(select full_name from public.profiles where id=e.updated_by),
    'closed_by_name',(select full_name from public.profiles where id=e.closed_by),
    'can_edit',included and e.status is distinct from 'closed' and public._kardex_term(p_day,coalesce(e.reopens,0)),
    'can_reopen',coalesce(e.status='closed',false) and public.app_role() in ('admin','general_manager','sales_lead'),
    'balance_changed',case when e.status='closed' then public._kardex_balance_changed(e.items,prev) else false end,
    'previous',prev,'unclosed_day',(select day from public._kardex_pick(p_branch,p_day,'draft')
      where prev is null or day>(prev->>'day')::date),
    'sales_read_at',reading,'sales',case when reading is not null then (
      select jsonb_object_agg(c,coalesce((select sum(units) from public.riber_sales_daily
        where branch_id=p_branch and day=p_day and class=c),0))
      from unnest(array['phone','phone_used','major','minor','appliance_used']) c) end,
    'riber',(select jsonb_build_object('status',status,'closed_by',closed_by,'closed_at',closed_at)
      from public.kardex_daily where p_day<=last_day and branch_id=p_branch and day=p_day and status in ('draft','closed','reopen_requested')),
    'incoming',coalesce((select jsonb_agg(jsonb_build_object('branch',b.name,'class',i->'class','name',i->'name','units',i->'sent'))
      from public.kardex_entries k join public.branches b on b.id=k.branch_id cross join jsonb_array_elements(k.items) i
      where k.day=p_day and k.branch_id<>p_branch and (i->>'to_branch')::int=p_branch and (i->>'sent')::int>0),'[]'),
    'arrived',(select jsonb_build_object('phones',coalesce(sum(units) filter(where line='phones'),0),
      'appliances',coalesce(sum(units) filter(where line='appliances'),0))
      from public.shipments where branch_id=p_branch and arrived_on=p_day and voided_at is null));
end $$;

create or replace function public.night_kardex(p_day date,p_branch smallint default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare ids smallint[] := public._night_scope(p_day,p_branch);
begin
  return (select jsonb_build_object('day',p_day,'rows',coalesce(jsonb_agg(jsonb_build_object(
    'branch_id',b.id,'name',b.name,'source',w.source,
    'status',coalesce(e.status,k.status,'not_read'),
    'closed_by',case when e.day is not null then u.full_name else k.closed_by end,
    'closed_at',case when e.day is not null then e.closed_at else k.closed_at end,
    'reopens',coalesce(e.reopens,k.reopens),
    'mismatches',case when e.day is not null then (select count(*) from jsonb_array_elements(w.items) i
      where (i->>'final')::int<0) else k.mismatches end,
    'classes',case when e.day is not null then public._kardex_classes(w.items) else k.classes end,
    'read_at',coalesce(e.updated_at,k.read_at),'failed_at',case when e.day is null then k.failed_at end,
    'items',case when p_branch is not null then coalesce(w.items,k.items) end,
    'balance_changed',case when e.day is not null then e.status='closed'
      and public._kardex_balance_changed(e.items,public._kardex_previous(b.id,p_day)) end,
    'differs',case when e.status='closed' and k.status in ('closed','reopen_requested') then exists(
      select from public._kardex_totals(w.items) a full join public._kardex_totals(k.items) r using(class,key)
      where coalesce(a.units,0)<>coalesce(r.units,0) or coalesce(a.sold,0)<>coalesce(r.sold,0)) end
    ) order by rb.sort),'[]'))
    from public.riber_branches rb join public.branches b on b.id=rb.branch_id
    left join lateral public._kardex_pick(b.id,p_day,'today') w on true
    left join public.kardex_entries e on e.branch_id=b.id and e.day=p_day and w.source='captacion'
    left join public.profiles u on u.id=e.closed_by
    left join public.kardex_daily k on k.branch_id=b.id and k.day=p_day
      and k.day<=(select cutover_day from public.night_source) where b.id=any(ids));
end $$;
