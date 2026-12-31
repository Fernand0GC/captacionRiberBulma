-- 088, D21 · Pase: 20270108000100_kardex_held.sql en una transacción.
begin;
create or replace function public._kardex_previous(p_branch smallint,p_day date) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('day',p.day,'source',p.source,'items',coalesce((
    select jsonb_agg(jsonb_build_object('class',t.class,'name',t.name,'units',t.units,
      'warranty',t.warranty,'loaned',t.loaned) order by t.class,t.name)
    from (
      select i->>'class' class,min(i->>'name') name,
        sum(coalesce((i->>'final')::int,0)+coalesce((i->>'warranty')::int,0)+coalesce((i->>'loaned')::int,0)) units,
        sum(coalesce((i->>'warranty')::int,0)) warranty,sum(coalesce((i->>'loaned')::int,0)) loaned
      from jsonb_array_elements(p.items) i group by i->>'class',public.kardex_key(i->>'name')
    ) t where t.units<>0),'[]'))
  from public._kardex_pick(p_branch,p_day,'previous') p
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
      'warranty',i->'warranty','loaned',i->'loaned') order by n) from jsonb_array_elements(prev->'items') with ordinality a(i,n)),'[]'),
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
commit;
