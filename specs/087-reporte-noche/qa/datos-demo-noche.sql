-- Solo base LOCAL: lectura inventada (números al azar fijo) para ver el reporte, las comparativas y el kárdex. Se borra con borrar-demo-noche.sql.
begin;
select setseed(0.87);
create temp table h as select (now() at time zone 'America/La_Paz')::date d;
create temp table v as
select b.branch_id, b.riber_key k, g.day::date as day, c.class, p.payment, floor(random() * c.f * (1 + b.sort % 4) * case when p.payment = 'credit' then 1 else 0.35 end)::int units
from public.riber_branches b, h, lateral (select generate_series(m.m, least(m.m + interval '1 month - 1 day', h.d), interval '1 day') as day
  from (select distinct unnest(array[timestamp '2026-07-01', timestamp '2026-11-01', date_trunc('month', h.d), date_trunc('month', h.d) - interval '1 month']) m) m) g,
  (values ('phone', 2.2), ('phone_used', 0.9), ('major', 1.5), ('minor', 0.8), ('appliance_used', 0.6)) c(class, f), (values ('credit'), ('cash')) p(payment);
select public.riber_sync_save(jsonb_build_object('branch', b.riber_key, 'day', h.d, 'read_at', now() - interval '4 minutes', 'ok', true,
  'months', (select jsonb_agg(distinct to_char(day, 'YYYY-MM')) from v),
  'sales', (select jsonb_agg(jsonb_build_object('day', day, 'class', class, 'payment', payment, 'units', units)) from v where v.k = b.riber_key and units > 0),
  'top', (select jsonb_agg(jsonb_build_object('month', to_char(h.d, 'YYYY-MM'), 'class', t.c, 'name', t.n, 'units', 1 + floor(random() * t.u)::int))
    from (values ('phone','TECNO SPARK 30',30),('phone','SAMSUNG A16',24),('phone','XIAOMI REDMI 14C',20),('phone','INFINIX HOT 50',14),('phone_used','SAMSUNG A15',8),
      ('major','LG REFRIGERADOR 300L',12),('major','SAMSUNG TV 50',15),('major','MABE COCINA 4H',9),('minor','OSTER LICUADORA',10),('appliance_used','LG LAVADORA',4)) t(c,n,u)),
  'stock', jsonb_build_object('phone', 15 + floor(random()*30)::int, 'phone_used', 3 + floor(random()*12)::int, 'major', 20 + floor(random()*50)::int, 'minor', 8 + floor(random()*20)::int, 'appliance_used', floor(random()*9)::int),
  'warranty', jsonb_build_object('phones', floor(random()*5)::int, 'appliances', floor(random()*4)::int)))
from public.riber_branches b, h order by b.sort;
insert into public.held_units (day, branch_id, phones, appliances, updated_by)
select h.d - case when b.branch_id = 3 then 3 else 0 end, b.branch_id, floor(random()*14)::int, floor(random()*8)::int, '00000000-0000-4000-8000-000000000002' from public.riber_branches b, h;
select public.kardex_sync_save(jsonb_build_object('day', h.d, 'read_at', now() - interval '4 minutes', 'rows', (select jsonb_agg(jsonb_build_object('branch', b.riber_key,
  'status', s.st, 'closed_by', case when s.st = 'closed' then 'Encargada de prueba' end, 'closed_at', case when s.st = 'closed' then now() - interval '30 minutes' end,
  'reopens', case when b.sort = 4 then 1 else 0 end, 'mismatches', case when s.st in ('missing','unreadable') then 0 else (b.sort % 3 = 0)::int end,
  'classes', case when s.st in ('missing','unreadable') then null else (select jsonb_object_agg(st.class, z.j || jsonb_build_object(
      'sold', x.sold, 'final', st.units - m.miss * (st.class = 'phone')::int, 'initial', st.units + x.sold)) from public.riber_stock_daily st,
      lateral (select coalesce(sum(units), 0)::int sold from public.riber_sales_daily r where r.branch_id = b.branch_id and r.day = h.d and r.class = st.class) x
      where st.branch_id = b.branch_id and st.day = h.d) end,
  'items', case when s.st in ('missing','unreadable') then '[]'::jsonb else jsonb_build_array(
    z.j || jsonb_build_object('class','phone','name','SAMSUNG A16 4-128','initial',12,'supplier',5,'sold',3,'final',14,'balanced',true),
    z.j || jsonb_build_object('class','phone','name','TECNO SPARK 30 4-128','initial',10,'sold',2,'warranty',1,'final',7 - m.miss,'balanced',m.miss = 0),
    z.j || jsonb_build_object('class','major','name','MABE COCINA 4H','initial',6,'sold',1,'loaned',1,'final',4,'balanced',true)) end)
  order by b.sort)
  from public.riber_branches b, lateral (select case b.sort when 3 then 'draft' when 5 then 'missing' when 7 then 'reopen_requested' when 9 then 'unreadable' else 'closed' end st) s,
  (select '{"initial":0,"supplier":0,"collections":0,"other_branch":0,"sent":0,"adjusted":0,"sold":0,"warranty":0,"loaned":0,"final":0}'::jsonb j) z, lateral (select (b.sort % 3 = 0)::int miss) m))) from h;
commit;
