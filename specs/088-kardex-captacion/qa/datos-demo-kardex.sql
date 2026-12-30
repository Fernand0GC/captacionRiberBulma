-- Solo base LOCAL. Datos inventados para probar el kárdex (088): Trinidad (7) con 60 equipos cerrados ayer en Riber Bulma.
-- Necesita antes specs/087-reporte-noche/qa/datos-demo-noche.sql. Se puede repetir.
begin;
delete from public.kardex_entry_events where branch_id in (5, 7);
delete from public.kardex_entries where branch_id in (5, 7);
create temp table h as select (now() at time zone 'America/La_Paz')::date d;
delete from public.kardex_daily k using h where k.branch_id in (5, 7) and k.day between h.d - 3 and h.d;
with e(class, name, n) as (
  select 'phone', x.marca || ' ' || x.modelo || ' ' || m, (row_number() over ())::int % 5 + 1
    from (values ('TECNO','SPARK 40'),('TECNO','CAMON 40'),('SAMSUNG','A06'),('SAMSUNG','A16'),('HONOR','X6'),('HONOR','X7'),('XIAOMI','REDMI 14')) x(marca, modelo), unnest(array['4-128','8-256','8-128']) m
  union all select 'phone_used', x || ' 4-128', 1 from unnest(array['TECNO SPARK 10','HONOR X5','SAMSUNG A05','INFINIX HOT 40','XIAOMI REDMI 12','HONOR 400 LITE']) x
  union all select 'major', x, 2 from unnest(array['MABE REFRIGERADOR 300 L NO FROST INOX','CONSUL LAVADORA 11 KG','DAEWOO TV 50 PULGADAS FRAMELESS GOOGLETV 50G3NUHD 4K','LG TV 43 PULGADAS','SAMSUNG AIRE 12000 BTU','MIDEA CONGELADOR 200 L','ELECTROLUX COCINA 6 HORNALLAS','CONSUL REFRIGERADOR 340 L']) x
  union all select 'minor', x, 3 from unnest(array['BLACK+DECKER SANDWICHERA 3EN1','OSTER LICUADORA BÁSICA','PHILCO BATIDORA','MONDIAL FREIDORA 5 L','OSTER ARROCERA','PHILCO PLANCHA','MONDIAL VENTILADOR 40 CM','OSTER HERVIDOR']) x
  union all select 'appliance_used', x, 1 from unnest(array['BRASLAR FOGAO 4 BC','LG LAVADORA 13 KG']) x)
insert into public.kardex_daily (day, branch_id, read_at, status, closed_by, closed_at, reopens, mismatches, classes, items)
select h.d - 1, 7, now(), 'closed', 'Encargada (demo)', now() - interval '20 hours', 0, 0, '{}'::jsonb,
  (select jsonb_agg(jsonb_build_object('class', class, 'name', name, 'balanced', true, 'initial', n + 1, 'supplier', 0, 'collections', 0, 'other_branch', 0, 'sold', 1, 'sent', 0, 'adjusted', 0,
    'warranty', case when name like 'HONOR X6 4%' then 1 else 0 end, 'loaned', 0, 'final', case when name like 'HONOR X6 4%' then n - 1 else n end)) from e) from h;
delete from public.riber_sales_daily s using h where s.day = h.d and s.branch_id = 7;
insert into public.riber_sales_daily (branch_id, day, class, payment, units) select 7, h.d, x.* from h, (values ('phone', 'credit', 2), ('phone', 'cash', 1), ('minor', 'cash', 1)) x;
-- Verdolago le envió hoy 2 equipos a Trinidad.
insert into public.kardex_entries (day, branch_id, status, revision, items, note, updated_by, updated_at, reopens)
select h.d, 5, 'draft', 1, jsonb_build_array(jsonb_build_object('class', 'phone', 'name', 'TECNO SPARK 40 4-128', 'initial', 6, 'initial_reason', '', 'supplier', 0, 'collections', 0, 'other_branch', 0,
  'from_branch', null, 'sold', 0, 'sent', 2, 'to_branch', 7, 'adjusted', 0, 'adjusted_reason', '', 'warranty', 0, 'loaned', 0)), '', '00000000-0000-4000-8000-000000000003', now(), 0 from h;
commit;
