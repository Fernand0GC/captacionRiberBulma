-- 087 · Conservar las guardas vigentes y excluir a Compras incluso si antes registró clientes.
do $$
declare
  sig text;
  guard text;
  f text;
begin
  perform 'purchasing'::public.app_role;
  for sig, guard in select * from (values
    ('public.phone_available(text)', 'if not public.app_is_active() then'),
    ('public.my_captures(date,date)', 'if auth.uid() is null or not public.app_is_active() then'),
    ('public.my_rejections(timestamptz)', 'if auth.uid() is null then'),
    ('public.my_capture_stats()', 'if not public.app_is_active() then'),
    ('public.agenda_day(smallint,date)', 'if not (public.manages_branch(p_branch)')
  ) guards(signature, original) loop
    f := pg_get_functiondef(sig::regprocedure);
    if strpos(f, guard) = 0 then raise exception '087: revisar la guarda de %', sig; end if;
    execute replace(f, guard, 'if public.app_role() = ''purchasing'' or ' || substr(guard, 4));
  end loop;
end $$;

alter table public.profiles drop constraint profiles_branch_required;
alter table public.profiles add constraint profiles_branch_required check (
  role in ('general_manager','admin','sales_lead','collections','purchasing') or branch_id is not null
);
alter policy referrers_read on public.referrers using (public.app_is_active() and public.app_role() <> 'purchasing');

create function public.prospects_block_purchasing() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.app_role() = 'purchasing' then raise exception 'forbidden'; end if;
  return new;
end $$;
comment on function public.prospects_block_purchasing() is 'Impide registrar clientes desde Compras.';
revoke all on function public.prospects_block_purchasing() from public, anon, authenticated;
create trigger prospects_block_purchasing before insert on public.prospects
for each row execute function public.prospects_block_purchasing();

create table public.riber_branches (
  branch_id smallint primary key references public.branches(id),
  riber_key text unique not null,
  sort smallint unique not null check (sort > 0)
);
insert into public.riber_branches
select b.id, m.key, m.ord from (values
  (2,'cobija',1),(7,'trinidad',2),(1,'rurrenabaque',3),(4,'guayara',4),
  (5,'riberalta',5),(6,'plazacentral',6),(9,'sanborja',7),(3,'reyes',8),
  (8,'sanignacio',9),(10,'santacruz',10),(12,'hipermaximutualista',11)
) m(id,key,ord) join public.branches b on b.id = m.id;

create table public.shipments (
  id uuid primary key,
  revision int not null default 1 check (revision > 0),
  branch_id smallint not null references public.riber_branches(branch_id),
  line text not null check (line in ('phones','appliances')),
  units int not null check (units between 1 and 5000),
  supplier text not null default '' check (length(supplier) <= 120),
  origin_city text not null default '' check (length(origin_city) <= 120),
  sent_on date,
  expected_on date check (expected_on >= sent_on),
  expected_time time,
  tracking text not null default '' check (length(tracking) <= 120),
  carrier text not null default '' check (length(carrier) <= 120),
  contact text not null default '' check (length(contact) <= 120),
  note text not null default '' check (length(note) <= 300),
  loaded_on date not null default (now() at time zone 'America/La_Paz')::date,
  arrived_on date check (arrived_on >= coalesce(sent_on, loaded_on)),
  voided_at timestamptz,
  void_reason text check (length(trim(void_reason)) between 1 and 120),
  updated_at timestamptz not null default clock_timestamp(),
  updated_by uuid not null references public.profiles(id),
  check ((voided_at is null) = (void_reason is null)),
  check (voided_at is null or arrived_on is null)
);
create index shipments_branch on public.shipments(branch_id, loaded_on);
create index shipments_loaded on public.shipments(loaded_on);
create index shipments_arrived on public.shipments(arrived_on);
create index shipments_voided on public.shipments(voided_at);
create index shipments_expected on public.shipments(expected_on, expected_time);

create table public.shipment_events (
  shipment_id uuid not null references public.shipments(id),
  revision int not null check (revision > 0),
  action text not null check (action in ('create','edit','arrive','undo','void')),
  actor uuid not null references public.profiles(id),
  acting_by uuid references public.profiles(id),
  at timestamptz not null,
  data jsonb not null,
  primary key (shipment_id, revision)
);
create index shipment_events_at on public.shipment_events(at);

create table public.shipment_days (
  day date primary key,
  revision int not null check (revision > 0),
  ready_at timestamptz,
  ready_by uuid references public.profiles(id),
  ready_acting_by uuid references public.profiles(id),
  note_phones text not null check (length(note_phones) <= 300),
  note_appliances text not null check (length(note_appliances) <= 300),
  stock_phones smallint[] not null,
  stock_appliances smallint[] not null,
  check (ready_at is not null or ready_acting_by is null),
  check ((ready_at is null) = (ready_by is null))
);
alter table public.riber_branches enable row level security;
alter table public.shipments enable row level security;
alter table public.shipment_events enable row level security;
alter table public.shipment_days enable row level security;
revoke all on public.riber_branches, public.shipments, public.shipment_events, public.shipment_days from public, anon, authenticated;

create function public.shipment_access(p_write boolean) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.app_is_active() then
    if public.app_role() in ('purchasing','general_manager','admin') then return true; end if;
    if not p_write and public.app_role() in ('sales_lead','branch_manager') then return false; end if;
  end if;
  raise exception 'forbidden';
end $$;
comment on function public.shipment_access(boolean) is 'Exige acceso y devuelve si la persona puede cargar envíos.';
revoke all on function public.shipment_access(boolean) from public, anon, authenticated;

create function public.shipments_list(p_day date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  editable boolean := public.shipment_access(false);
  today date := (now() at time zone 'America/La_Paz')::date;
begin
  if p_day is null or not isfinite(p_day) or p_day > today then raise exception 'invalid_input' using detail = 'day'; end if;
  return (
    with allowed as (
      select b.id, b.name, r.sort from public.riber_branches r join public.branches b on b.id = r.branch_id
      where editable or public.manages_branch(b.id)
    ), visible as (
      select s, b.name, u.full_name, s.voided_at is null and (s.arrived_on is null or s.arrived_on > p_day) moving
      from public.shipments s join allowed b on b.id = s.branch_id join public.profiles u on u.id = s.updated_by
      where s.loaded_on <= p_day and (
        (s.arrived_on is null and s.voided_at is null) or s.arrived_on >= p_day - 61
        or (s.voided_at at time zone 'America/La_Paz')::date >= p_day - 61)
    )
    select jsonb_build_object('day',p_day,'today',today,'can_edit',editable,
      'branches',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by sort) from allowed),'[]'),
      'shipments',coalesce((select jsonb_agg(to_jsonb(s) || jsonb_build_object(
        'branch', name, 'in_transit', moving, 'late', moving and coalesce((s).expected_on < p_day,false),
        'updated_by_name', full_name, 'expected_time', to_char((s).expected_time,'HH24:MI')
      ) order by (s).expected_on, (s).expected_time, (s).id) from visible),'[]'),
      'sheet',case when editable then jsonb_build_object(
        'revision',coalesce(d.revision,0),'ready_at',d.ready_at,'ready_by_name',p.full_name,
        'ready_acting_by',a.full_name,
        'note_phones',coalesce(d.note_phones,''),'note_appliances',coalesce(d.note_appliances,''),
        'stock_phones',coalesce(d.stock_phones,'{}'),'stock_appliances',coalesce(d.stock_appliances,'{}')) end)
    from (values (p_day)) k(day) left join public.shipment_days d using(day) left join public.profiles p on p.id = d.ready_by
    left join public.profiles a on a.id = d.ready_acting_by
  );
end $$;
comment on function public.shipments_list(date) is 'Envíos del día según alcance y parte reservado a quienes cargan.';

create function public.shipment_history(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  editable boolean := public.shipment_access(false);
  b smallint;
begin
  select branch_id into b from public.shipments where id = p_id;
  if not found then raise exception 'not_found'; end if;
  if not editable and public.manages_branch(b) is not true then raise exception 'forbidden'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('action',e.action,'actor',p.full_name,
    'acting_by',a.full_name,'at',e.at,'data',e.data)
    order by e.revision desc),'[]') from public.shipment_events e join public.profiles p on p.id = e.actor
    left join public.profiles a on a.id = e.acting_by
    where e.shipment_id = p_id and (editable or public.manages_branch((e.data->>'branch_id')::smallint)));
end $$;
comment on function public.shipment_history(uuid) is 'Cambios visibles del envío, desde el más reciente.';

-- El primer envío crea la revisión 1 para invalidar los partes abiertos con revisión 0.
create function public.shipment_record(s public.shipments, p_action text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'America/La_Paz')::date;
begin
  insert into public.shipment_events(shipment_id,revision,action,actor,acting_by,at,data)
  values (s.id,s.revision,p_action,s.updated_by,public.acting_actor(),s.updated_at,to_jsonb(s));
  perform pg_advisory_xact_lock(8704, today - date '2000-01-01');
  insert into public.shipment_days as d(day,revision,note_phones,note_appliances,stock_phones,stock_appliances)
  values (today,1,'','','{}','{}')
  on conflict (day) do update set revision = d.revision + 1,
    ready_at = null, ready_by = null, ready_acting_by = null;
  return jsonb_build_object('id',s.id,'revision',s.revision);
end $$;
comment on function public.shipment_record(public.shipments,text) is 'Agrega el evento e invalida el parte de hoy en la misma transacción.';
revoke all on function public.shipment_record(public.shipments,text) from public, anon, authenticated;

create function public.shipment_save(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'America/La_Paz')::date;
  previous public.shipments;
  s public.shipments;
  field text;
  editing boolean := p->>'revision' is not null;
begin
  perform public.shipment_access(true);
  begin
    s.id := (p->>'id')::uuid;
  exception when invalid_text_representation then raise exception 'invalid_input' using detail = 'id';
  end;
  if s.id is null then raise exception 'invalid_input' using detail = 'id'; end if;
  -- Serializar incluso dos altas del mismo UUID antes de buscar la fila.
  perform pg_advisory_xact_lock(8703, hashtext(s.id::text));
  select * into previous from public.shipments where id = s.id for update;
  if editing then
    if not found then raise exception 'not_found'; end if;
    if previous.revision::text <> p->>'revision' then raise exception 'stale_revision'; end if;
    if previous.arrived_on is not null or previous.voided_at is not null then
      raise exception 'invalid_input' using detail = 'closed';
    end if;
  end if;

  select branch_id into s.branch_id from public.riber_branches where branch_id::text = p->>'branch_id';
  if not found then raise exception 'invalid_input' using detail = 'branch'; end if;
  s.line := p->>'line';
  if s.line is null or s.line not in ('phones','appliances') then raise exception 'invalid_input' using detail = 'line'; end if;
  if coalesce(p->>'units','') !~ '^[0-9]{1,4}$' then raise exception 'invalid_input' using detail = 'units'; end if;
  s.units := (p->>'units')::int;
  if s.units not between 1 and 5000 then raise exception 'invalid_input' using detail = 'units'; end if;

  foreach field in array array['supplier','origin_city','tracking','carrier','contact','note'] loop
    if jsonb_typeof(p->field) not in ('string','null')
      or length(p->>field) > (case when field = 'note' then 300 else 120 end) then
      raise exception 'invalid_input' using detail = field;
    end if;
  end loop;
  s.supplier := trim(coalesce(p->>'supplier',''));
  s.origin_city := trim(coalesce(p->>'origin_city',''));
  s.tracking := trim(coalesce(p->>'tracking',''));
  s.carrier := trim(coalesce(p->>'carrier',''));
  s.contact := trim(coalesce(p->>'contact',''));
  s.note := trim(coalesce(p->>'note',''));
  begin
    foreach field in array array['sent_on','expected_on'] loop
      if nullif(p->>field,'') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'invalid_input' using detail = 'dates'; end if;
    end loop;
    s.sent_on := nullif(p->>'sent_on','')::date;
    s.expected_on := nullif(p->>'expected_on','')::date;
  exception when data_exception then raise exception 'invalid_input' using detail = 'dates';
  end;
  if s.sent_on not between today - interval '1 year' and today + interval '1 year'
    or s.expected_on not between today - interval '1 year' and today + interval '1 year'
    or s.expected_on < s.sent_on then raise exception 'invalid_input' using detail = 'dates'; end if;
  if nullif(p->>'expected_time','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    raise exception 'invalid_input' using detail = 'expected_time';
  end if;
  s.expected_time := nullif(p->>'expected_time','')::time;

  if editing then
    update public.shipments set branch_id=s.branch_id, line=s.line, units=s.units, supplier=s.supplier,
      origin_city=s.origin_city, sent_on=s.sent_on, expected_on=s.expected_on, expected_time=s.expected_time,
      tracking=s.tracking, carrier=s.carrier, contact=s.contact, note=s.note,
      revision=revision+1, updated_at=clock_timestamp(), updated_by=auth.uid()
    where id=s.id returning * into s;
    return public.shipment_record(s,'edit');
  end if;
  if previous.id is not null then
    if (previous.branch_id,previous.line,previous.units,previous.supplier,previous.origin_city,previous.sent_on,
        previous.expected_on,previous.expected_time,previous.tracking,previous.carrier,previous.contact,previous.note)
      is distinct from (s.branch_id,s.line,s.units,s.supplier,s.origin_city,s.sent_on,
        s.expected_on,s.expected_time,s.tracking,s.carrier,s.contact,s.note) then raise exception 'stale_revision'; end if;
    return jsonb_build_object('id',s.id,'revision',previous.revision);
  end if;
  insert into public.shipments(id,branch_id,line,units,supplier,origin_city,sent_on,expected_on,expected_time,
    tracking,carrier,contact,note,updated_by)
  values (s.id,s.branch_id,s.line,s.units,s.supplier,s.origin_city,s.sent_on,s.expected_on,s.expected_time,
    s.tracking,s.carrier,s.contact,s.note,auth.uid()) returning * into s;
  return public.shipment_record(s,'create');
end $$;
comment on function public.shipment_save(jsonb) is 'Crea una sola vez por identificador o corrige la revisión indicada.';

create function public.shipment_arrive(p_id uuid, p_revision int, p_day date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  editable boolean := public.shipment_access(false);
  s public.shipments;
begin
  select * into s from public.shipments where id=p_id for update;
  if not found then raise exception 'not_found'; end if;
  if not editable and public.manages_branch(s.branch_id) is not true then raise exception 'forbidden'; end if;
  if s.revision is distinct from p_revision then raise exception 'stale_revision'; end if;
  if s.voided_at is not null or (s.arrived_on is null) = (p_day is null) then
    raise exception 'invalid_input' using detail = 'closed';
  end if;
  if p_day not between coalesce(s.sent_on,s.loaded_on) and (now() at time zone 'America/La_Paz')::date then
    raise exception 'invalid_input' using detail = 'arrived_on';
  end if;
  update public.shipments set arrived_on=p_day, revision=revision+1, updated_by=auth.uid(), updated_at=clock_timestamp()
    where id=p_id returning * into s;
  return public.shipment_record(s,case when p_day is null then 'undo' else 'arrive' end);
end $$;
comment on function public.shipment_arrive(uuid,int,date) is 'Marca la llegada real o la deshace con fecha nula.';

create function public.shipment_void(p_id uuid, p_revision int, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.shipments;
begin
  perform public.shipment_access(true);
  select * into s from public.shipments where id=p_id for update;
  if not found then raise exception 'not_found'; end if;
  if s.revision is distinct from p_revision then raise exception 'stale_revision'; end if;
  if s.voided_at is not null or s.arrived_on is not null then raise exception 'invalid_input' using detail = 'closed'; end if;
  if coalesce(p_reason,'') !~ '[^[:space:]]' or length(p_reason)>120 then raise exception 'invalid_input' using detail = 'reason'; end if;
  update public.shipments set voided_at=clock_timestamp(), void_reason=trim(p_reason),
    revision=revision+1, updated_by=auth.uid(), updated_at=clock_timestamp() where id=p_id returning * into s;
  return public.shipment_record(s,'void');
end $$;
comment on function public.shipment_void(uuid,int,text) is 'Anula un envío abierto y conserva el motivo.';

create function public.shipment_stock(items jsonb) returns smallint[]
language plpgsql stable security definer set search_path = '' as $$
declare ids smallint[];
begin
  if items is null then return '{}'; end if;
  if jsonb_typeof(items) <> 'array' then raise exception 'invalid_input' using detail = 'stock'; end if;
  select array_agg(distinct b.branch_id order by b.branch_id) into ids
    from jsonb_array_elements(items) x(value) left join public.riber_branches b on to_jsonb(b.branch_id) = x.value;
  if array_position(ids,null) is not null then raise exception 'invalid_input' using detail = 'stock'; end if;
  return coalesce(ids,'{}');
end $$;
comment on function public.shipment_stock(jsonb) is 'Valida las sucursales del parte y ordena sin duplicados.';
revoke all on function public.shipment_stock(jsonb) from public, anon, authenticated;

create function public.shipment_day_save(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'America/La_Paz')::date;
  rev int;
  ready boolean;
  field text;
begin
  perform public.shipment_access(true);
  if (p ? 'day' and p->>'day' is distinct from today::text) or jsonb_typeof(p->'ready') <> 'boolean' then
    raise exception 'invalid_input' using detail = 'day';
  end if;
  perform pg_advisory_xact_lock(8704, today - date '2000-01-01');
  select revision into rev from public.shipment_days where day=today for update;
  if coalesce(rev,0)::text is distinct from p->>'revision' then raise exception 'stale_revision'; end if;
  ready := coalesce(p->'ready' = 'true'::jsonb,false);
  foreach field in array array['note_phones','note_appliances'] loop
    if jsonb_typeof(p->field) not in ('string','null') or length(p->>field)>300 then
      raise exception 'invalid_input' using detail = 'note';
    end if;
  end loop;
  insert into public.shipment_days(day,revision,ready_at,ready_by,ready_acting_by,note_phones,note_appliances,stock_phones,stock_appliances)
  values (today,coalesce(rev,0)+1,case when ready then clock_timestamp() end,case when ready then auth.uid() end,
    case when ready then public.acting_actor() end,
    coalesce(p->>'note_phones',''),coalesce(p->>'note_appliances',''),
    public.shipment_stock(p->'stock_phones'),public.shipment_stock(p->'stock_appliances'))
  on conflict (day) do update set revision=excluded.revision, ready_at=excluded.ready_at, ready_by=excluded.ready_by,
    ready_acting_by=excluded.ready_acting_by, note_phones=excluded.note_phones, note_appliances=excluded.note_appliances,
    stock_phones=excluded.stock_phones, stock_appliances=excluded.stock_appliances
  returning revision into rev;
  return jsonb_build_object('revision',rev);
end $$;
comment on function public.shipment_day_save(jsonb) is 'Guarda únicamente el parte de hoy en La Paz y registra quién lo marcó listo.';

revoke all on function public.shipments_list(date), public.shipment_history(uuid), public.shipment_save(jsonb),
  public.shipment_arrive(uuid,int,date), public.shipment_void(uuid,int,text), public.shipment_day_save(jsonb)
  from public, anon, authenticated;
grant execute on function public.shipments_list(date), public.shipment_history(uuid), public.shipment_save(jsonb),
  public.shipment_arrive(uuid,int,date), public.shipment_void(uuid,int,text), public.shipment_day_save(jsonb)
  to authenticated;

-- Poscheck incluso en bases locales con catálogo parcial.
do $$
begin
  if (select count(*) from public.riber_branches) <>
     (select count(*) from public.branches where id in (2,7,1,4,5,6,9,3,8,10,12))
     or has_function_privilege('anon','public.shipments_list(date)','execute')
     or has_table_privilege('authenticated','public.shipments','select,insert,update,delete') then
    raise exception '087: revisar catálogo y permisos de tránsito';
  end if;
end $$;
