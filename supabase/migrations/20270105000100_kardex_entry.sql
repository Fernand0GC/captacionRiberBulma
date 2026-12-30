-- 088 · Solo las funciones con sesión pueden consultar y modificar los conteos.
create table public.kardex_entries (
  day date, branch_id smallint references public.riber_branches(branch_id),
  status text not null check(status in ('draft','closed')),
  revision int not null check(revision > 0),
  items jsonb not null check(jsonb_typeof(items)='array'),
  note text not null check(length(note)<=500),
  updated_by uuid not null references public.profiles(id), updated_at timestamptz not null,
  acting_by uuid references public.profiles(id), closed_by uuid references public.profiles(id),
  closed_at timestamptz, reopens int not null default 0,
  primary key(branch_id,day)
);
create table public.kardex_entry_events (
  id bigint generated always as identity primary key,
  day date not null, branch_id smallint not null,
  action text not null check(action in ('close','reopen')),
  at timestamptz not null, actor uuid not null references public.profiles(id),
  acting_by uuid references public.profiles(id), reason text, items jsonb not null,
  foreign key(branch_id,day) references public.kardex_entries(branch_id,day)
);
alter table public.kardex_entries enable row level security;
alter table public.kardex_entry_events enable row level security;
revoke all on public.kardex_entries, public.kardex_entry_events from public, anon, authenticated, service_role;

-- D11 · Los bloques de cifras se mantienen separados, incluso sin unidades.
create function public.kardex_key(p_name text) returns text
language sql immutable security definer set search_path='' as $$
  select regexp_replace(coalesce(string_agg(token[1], ' ' order by n),''),'([a-z]) (?=[a-z])', '\1','g')
  from regexp_matches(regexp_replace(regexp_replace(translate(lower(p_name),'áéíóúüñ','aeiouun'),
    '([0-9])[[:space:]]*(gb|ram)(?![a-z])','\1 ','g'),
    '([a-z][a-z0-9]*)[+](?![a-z0-9])','\1 plus','g'),'[a-z]+|[0-9]+','g') with ordinality t(token,n)
$$;

create function public._kardex_text(v text) returns text
language sql immutable security definer set search_path='' as $$
  select trim(regexp_replace(v,'[[:space:]]+',' ','g'))
$$;

create function public._kardex_scope(p_branch smallint,p_day date,writing boolean) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare included boolean;
begin
  if public._daily_sales_access(p_branch) is not true then raise exception 'forbidden'; end if;
  select exists(select from public.riber_branches where branch_id=p_branch) into included;
  if not included and (writing or not exists(select from public.branches where id=p_branch)) then
    raise exception 'invalid_input' using detail='branch';
  end if;
  if p_day is null or p_day > (now() at time zone 'America/La_Paz')::date then
    raise exception 'invalid_input' using detail='day';
  end if;
  return included;
end $$;

create function public._kardex_term(p_day date,reopens int) returns boolean
language sql stable security definer set search_path='' as $$
  select public.app_role() in ('admin','general_manager','sales_lead') or reopens>0
    or p_day >= (now() at time zone 'America/La_Paz')::date-1
$$;

-- Forma del reporte de Riber Bulma, sin motivos ni destinos.
create function public._kardex_report_items(data jsonb) returns jsonb
language sql immutable security definer set search_path='' as $$
  select coalesce(jsonb_agg((i - array['initial_reason','adjusted_reason','from_branch','to_branch'])
    || jsonb_build_object('final',f,'balanced',f>=0) order by n),'[]')
  from jsonb_array_elements(data) with ordinality a(i,n)
  cross join lateral (select (i->>'initial')::int+(i->>'supplier')::int+(i->>'collections')::int
    +(i->>'other_branch')::int-(i->>'sold')::int-(i->>'sent')::int-(i->>'adjusted')::int
    -(i->>'warranty')::int-(i->>'loaned')::int f) calc
$$;

-- D2 y D8 · Para cada día gana el cerrado, en igualdad gana Captación.
-- Se filtra por estado después de resolver el empate, antes de elegir la última fecha.
create function public._kardex_pick(p_branch smallint,p_day date,mode text)
returns table(day date,source text,items jsonb)
language sql stable security definer set search_path='' as $$
  with choices as (
    select e.day d,'captacion' origin,e.status='closed' done,e.items data
    from public.kardex_entries e where e.branch_id=p_branch and e.day<=p_day
    union all
    select k.day,'riber',k.status in ('closed','reopen_requested'),k.items
    from public.kardex_daily k where k.branch_id=p_branch and k.day<=p_day
      and k.status in ('closed','reopen_requested','draft')
  ), winners as (
    select distinct on (d) * from choices
    where case when mode='today' then d=p_day else d<p_day end
    order by d desc,done desc,(origin='captacion') desc
  )
  select d,origin,case when origin='captacion' then public._kardex_report_items(data) else data end
  from winners where mode='today' or done=(mode='previous') order by d desc limit 1
$$;

create function public._kardex_totals(data jsonb)
returns table(class text,key text,name text,units bigint,sold bigint)
language sql immutable security definer set search_path='' as $$
  select i->>'class',public.kardex_key(i->>'name'),min(i->>'name'),
    sum(coalesce((i->>'final')::int,0)+coalesce((i->>'warranty')::int,0)+coalesce((i->>'loaned')::int,0)),
    sum(coalesce((i->>'sold')::int,0))
  from jsonb_array_elements(data) i group by 1,2
$$;

create function public._kardex_previous(p_branch smallint,p_day date) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('day',p.day,'source',p.source,'items',coalesce((
    select jsonb_agg(jsonb_build_object('class',t.class,'name',t.name,'units',t.units) order by t.class,t.name)
    from public._kardex_totals(p.items) t where t.units<>0),'[]'))
  from public._kardex_pick(p_branch,p_day,'previous') p
$$;

-- D15 · El primer conteo es libre. Se respetan los iniciales justificados.
create function public._kardex_balance_changed(data jsonb,prev jsonb) returns boolean
language sql immutable security definer set search_path='' as $$
  select prev is not null and exists (
    select from jsonb_array_elements(data) i
    full join jsonb_array_elements(prev->'items') b
      on i->>'class'=b->>'class' and public.kardex_key(i->>'name')=public.kardex_key(b->>'name')
    where i is null or (i->>'initial_reason'='' and (i->>'initial')::bigint<>coalesce((b->>'units')::bigint,0))
  )
$$;

create function public.kardex_get(p_branch smallint,p_day date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  included boolean := public._kardex_scope(p_branch,p_day,false);
  prev jsonb := public._kardex_previous(p_branch,p_day);
  e public.kardex_entries;
  reading timestamptz;
begin
  select * into e from public.kardex_entries where day=p_day and branch_id=p_branch;
  select read_at into reading from public.riber_reads where day=p_day and branch_id=p_branch;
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
      from public.kardex_daily where branch_id=p_branch and day=p_day and status in ('draft','closed','reopen_requested')),
    'incoming',coalesce((select jsonb_agg(jsonb_build_object('branch',b.name,'class',i->'class','name',i->'name','units',i->'sent'))
      from public.kardex_entries k join public.branches b on b.id=k.branch_id cross join jsonb_array_elements(k.items) i
      where k.day=p_day and k.branch_id<>p_branch and (i->>'to_branch')::int=p_branch and (i->>'sent')::int>0),'[]'),
    'arrived',(select jsonb_build_object('phones',coalesce(sum(units) filter(where line='phones'),0),
      'appliances',coalesce(sum(units) filter(where line='appliances'),0))
      from public.shipments where branch_id=p_branch and arrived_on=p_day and voided_at is null));
end $$;

create function public.kardex_catalog(p_branch smallint) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare today date := (now() at time zone 'America/La_Paz')::date;
begin
  perform public._kardex_scope(p_branch,today,true);
  return (with history as (
    select day,items from public.kardex_entries where day between today-59 and today
    union all select day,items from public.kardex_daily where day between today-59 and today
  ), models as (
    select distinct on (i->>'class',public.kardex_key(i->>'name')) i->>'class' c,i->>'name' model
    from history cross join jsonb_array_elements(items) i
    order by i->>'class',public.kardex_key(i->>'name'),day desc,i->>'name'
  ) select coalesce(jsonb_agg(jsonb_build_object('class',c,'name',model) order by model),'[]') from models);
end $$;

-- Se bloquea incluso si aún no existe la fila. La segunda escritura ve la revisión ya confirmada.
create function public._kardex_lock(p_branch smallint,p_day date,p_revision int,reopening boolean)
returns public.kardex_entries language plpgsql security definer set search_path='' as $$
declare e public.kardex_entries;
begin
  if reopening and public.app_role() not in ('admin','general_manager','sales_lead') then raise exception 'forbidden'; end if;
  perform public._kardex_scope(p_branch,p_day,true);
  perform pg_advisory_xact_lock(p_branch::int,p_day-date '2000-01-01');
  select * into e from public.kardex_entries where branch_id=p_branch and day=p_day for update;
  if reopening then
    if e.status is distinct from 'closed' then raise exception 'not_closed'; end if;
  elsif e.status='closed' then raise exception 'already_closed';
  elsif not public._kardex_term(p_day,coalesce(e.reopens,0)) then raise exception 'day_closed';
  end if;
  if reopening and p_revision is distinct from e.revision then raise exception 'stale_revision'; end if;
  return e;
end $$;

create function public._kardex_clean(p_branch smallint,data jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  i jsonb; result jsonb := '[]'; model text; ir text; ar text; field text;
  counts text[] := array['initial','supplier','collections','other_branch','sold','sent','adjusted','warranty','loaned'];
begin
  if jsonb_typeof(data) is distinct from 'array' then raise exception 'invalid_input' using detail='items'; end if;
  if jsonb_array_length(data)>500 then raise exception 'invalid_input' using detail='items'; end if;
  for i in select value from jsonb_array_elements(data) loop
    model := public._kardex_text(i->>'name');
    ir := public._kardex_text(i->>'initial_reason');
    ar := public._kardex_text(i->>'adjusted_reason');
    if (jsonb_typeof(i)='object' and i->>'class' in ('phone','phone_used','major','minor','appliance_used')
      and jsonb_typeof(i->'name')='string' and length(model) between 2 and 160
      and jsonb_typeof(i->'initial_reason')='string' and length(ir)<=200
      and jsonb_typeof(i->'adjusted_reason')='string' and length(ar)<=200
      and i ?& array['from_branch','to_branch']) is not true then
      raise exception 'invalid_input' using detail='items';
    end if;
    foreach field in array counts loop
      if (jsonb_typeof(i->field)='number' and i->>field ~ '^[0-9]{1,4}$') is not true then
        raise exception 'invalid_input' using detail='items';
      end if;
    end loop;
    foreach field in array array['from_branch','to_branch'] loop
      if i->field <> 'null'::jsonb and not exists(
        select from public.branches where id<>p_branch and jsonb_typeof(i->field)='number' and id::text=i->>field) then
        raise exception 'invalid_input' using detail='branch';
      end if;
    end loop;
    if (i->>'class' in ('phone_used','appliance_used') and (i->>'supplier')::int>0)
      or (i->>'class' not in ('phone_used','appliance_used') and (i->>'collections')::int>0) then
      raise exception 'invalid_input' using detail='income';
    end if;
    result := result || jsonb_build_object('class',i->'class','name',model,'initial_reason',ir,'adjusted_reason',ar,
      'from_branch',i->'from_branch','to_branch',i->'to_branch','initial',i->'initial','supplier',i->'supplier',
      'collections',i->'collections','other_branch',i->'other_branch','sold',i->'sold','sent',i->'sent',
      'adjusted',i->'adjusted','warranty',i->'warranty','loaned',i->'loaned');
  end loop;
  return result;
end $$;

create function public._kardex_check(data jsonb,prev jsonb) returns void
language plpgsql immutable security definer set search_path='' as $$
declare i jsonb; balances jsonb := '{}'; seen text[] := '{}'; k text; problem text;
begin
  for i in select value from jsonb_array_elements(prev->'items') loop
    k := (i->>'class') || ':' || public.kardex_key(i->>'name');
    balances := balances || jsonb_build_object(k,i->'units');
  end loop;
  for i in select value from jsonb_array_elements(data) loop
    k := (i->>'class') || ':' || public.kardex_key(i->>'name');
    problem := case
      when k=any(seen) then 'duplicate'
      when (public._kardex_report_items(jsonb_build_array(i))#>>'{0,final}')::int<0 then 'negative'
      when (i->>'other_branch')::int>0 and i->>'from_branch' is null then 'from_branch'
      when (i->>'sent')::int>0 and i->>'to_branch' is null then 'to_branch'
      when prev is not null and (i->>'initial')::int<>coalesce((balances->>k)::int,0)
        and length(i->>'initial_reason')<5 then 'reason'
      when (i->>'adjusted')::int>0 and length(i->>'adjusted_reason')<5 then 'adjusted_reason' end;
    if problem is not null then raise exception 'invalid_input' using detail=problem,hint=i->>'name'; end if;
    seen := array_append(seen,k);
  end loop;
  for i in select value from jsonb_array_elements(prev->'items') loop
    if not (((i->>'class') || ':' || public.kardex_key(i->>'name'))=any(seen)) then
      raise exception 'invalid_input' using detail='missing_item',hint=i->>'name';
    end if;
  end loop;
  if data='[]' then raise exception 'invalid_input' using detail='empty'; end if;
end $$;

create function public._kardex_write(p_branch smallint,p_day date,p_revision int,p_items jsonb,p_note text,closing boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare e public.kardex_entries; data jsonb; t timestamptz;
begin
  e := public._kardex_lock(p_branch,p_day,p_revision,false);
  if p_revision is distinct from coalesce(e.revision,0) then
    -- Si se perdió la respuesta, reconocer solo el mismo borrador bajo el bloqueo.
    if not closing and e.status='draft' and p_revision=e.revision-1
      and e.updated_by=auth.uid() and e.acting_by is not distinct from public.acting_actor()
      and e.note=p_note then
      begin
        data := public._kardex_clean(p_branch,p_items);
      exception when raise_exception then
        if sqlerrm <> 'invalid_input' then raise; end if;
        raise exception 'stale_revision';
      end;
      if data=e.items then
        return jsonb_build_object('revision',e.revision,'updated_at',e.updated_at);
      end if;
    end if;
    raise exception 'stale_revision';
  end if;
  data := public._kardex_clean(p_branch,p_items);
  if p_note is null or length(p_note)>500 then raise exception 'invalid_input' using detail='note'; end if;
  if closing then perform public._kardex_check(data,public._kardex_previous(p_branch,p_day)); end if;
  t := clock_timestamp();
  insert into public.kardex_entries(day,branch_id,status,revision,items,note,updated_by,updated_at,acting_by,closed_by,closed_at)
  values(p_day,p_branch,case when closing then 'closed' else 'draft' end,p_revision+1,data,p_note,
    auth.uid(),t,public.acting_actor(),case when closing then auth.uid() end,case when closing then t end)
  on conflict(branch_id,day) do update set status=excluded.status,revision=excluded.revision,items=excluded.items,
    note=excluded.note,updated_by=excluded.updated_by,updated_at=t,acting_by=excluded.acting_by,
    closed_by=excluded.closed_by,closed_at=excluded.closed_at
  returning * into e;
  if closing then
    insert into public.kardex_entry_events(day,branch_id,action,at,actor,acting_by,items)
    values(p_day,p_branch,'close',t,e.updated_by,e.acting_by,e.items);
  end if;
  return jsonb_build_object('revision',e.revision,case when closing then 'closed_at' else 'updated_at' end,t);
end $$;

create function public.kardex_save(p_branch smallint,p_day date,p_revision int,p_items jsonb,p_note text)
returns jsonb language sql security definer set search_path='' as $$
  select public._kardex_write(p_branch,p_day,p_revision,p_items,p_note,false)
$$;
create function public.kardex_close(p_branch smallint,p_day date,p_revision int,p_items jsonb,p_note text)
returns jsonb language sql security definer set search_path='' as $$
  select public._kardex_write(p_branch,p_day,p_revision,p_items,p_note,true)
$$;

create function public.kardex_reopen(p_branch smallint,p_day date,p_revision int,p_reason text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare e public.kardex_entries; reason_text text := public._kardex_text(p_reason);
begin
  e := public._kardex_lock(p_branch,p_day,p_revision,true);
  if (length(reason_text) between 5 and 200) is not true then raise exception 'invalid_input' using detail='reason'; end if;
  update public.kardex_entries set status='draft',revision=revision+1,reopens=reopens+1,
    closed_at=null,closed_by=null,updated_by=auth.uid(),updated_at=clock_timestamp(),acting_by=public.acting_actor()
    where branch_id=p_branch and day=p_day returning * into e;
  insert into public.kardex_entry_events(day,branch_id,action,at,actor,acting_by,reason,items)
    values(p_day,p_branch,'reopen',e.updated_at,e.updated_by,e.acting_by,reason_text,e.items);
  return jsonb_build_object('revision',e.revision);
end $$;

-- Para las clases sin movimiento se entregan también los diez ceros.
create function public._kardex_classes(data jsonb) returns jsonb
language sql immutable security definer set search_path='' as $$
  select jsonb_object_agg(c,counts) from (
    select c,jsonb_build_object(
      'initial',coalesce(sum((i->>'initial')::int),0),
      'supplier',coalesce(sum((i->>'supplier')::int),0),
      'collections',coalesce(sum((i->>'collections')::int),0),
      'other_branch',coalesce(sum((i->>'other_branch')::int),0),
      'sold',coalesce(sum((i->>'sold')::int),0),
      'sent',coalesce(sum((i->>'sent')::int),0),
      'adjusted',coalesce(sum((i->>'adjusted')::int),0),
      'warranty',coalesce(sum((i->>'warranty')::int),0),
      'loaned',coalesce(sum((i->>'loaned')::int),0),
      'final',coalesce(sum((i->>'final')::int),0)) counts
    from unnest(array['phone','phone_used','major','minor','appliance_used']) c
    left join jsonb_array_elements(data) i on i->>'class'=c group by c
  ) totals
$$;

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
    left join public.kardex_daily k on k.branch_id=b.id and k.day=p_day where b.id=any(ids));
end $$;

revoke all on function
  public.kardex_key(text),
  public._kardex_text(text),
  public._kardex_scope(smallint,date,boolean),
  public._kardex_term(date,int),
  public._kardex_report_items(jsonb),
  public._kardex_pick(smallint,date,text),
  public._kardex_totals(jsonb),
  public._kardex_previous(smallint,date),
  public._kardex_balance_changed(jsonb,jsonb),
  public.kardex_get(smallint,date),
  public.kardex_catalog(smallint),
  public._kardex_lock(smallint,date,int,boolean),
  public._kardex_clean(smallint,jsonb),
  public._kardex_check(jsonb,jsonb),
  public._kardex_write(smallint,date,int,jsonb,text,boolean),
  public.kardex_save(smallint,date,int,jsonb,text),
  public.kardex_close(smallint,date,int,jsonb,text),
  public.kardex_reopen(smallint,date,int,text),
  public._kardex_classes(jsonb),
  public.night_kardex(date,smallint)
  from public, anon, authenticated, service_role;
grant execute on function
  public.kardex_get(smallint,date),
  public.kardex_catalog(smallint),
  public.kardex_save(smallint,date,int,jsonb,text),
  public.kardex_close(smallint,date,int,jsonb,text),
  public.kardex_reopen(smallint,date,int,text),
  public.night_kardex(date,smallint)
  to authenticated;

do $$
begin
  if to_regclass('public.mcp_catalog') is not null then
    insert into public.mcp_catalog(fn,kind,area,summary)
      values('kardex_get','read','noche','Consulta el conteo diario, el saldo anterior y los avisos de una sucursal.')
      on conflict(fn) do nothing;
  end if;
end $$;
