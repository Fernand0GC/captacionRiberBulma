begin;
select plan(9);

-- Spec 058: el canal «Freelance» pasa a «Freelance o personal»; el personal (staff) también registra ventas directas.
-- Usuarios del seed: 4 aux.verdolago (sucursal 5).

-- RF-01: renombrado, mismo canal ------------------------------------------------------------------------------------
select is((select count(*)::int from public.channels where name = 'Freelance o personal' and active), 1,
  'RF-01: existe el canal activo «Freelance o personal»');
select is((select count(*)::int from public.channels where name = 'Freelance'), 0,
  'RF-01: ya no hay un canal llamado «Freelance»');
select is((select channel_group from public.channels where name = 'Freelance o personal'), 'street',
  'RF-01: sigue en Calle');
select ok(exists (select 1 from public.channel_org_map m
  join public.channels c on c.id = m.channel_id join public.org_channels o on o.id = m.org_channel_id
  where c.name = 'Freelance o personal' and o.name = 'Freelancers'),
  'RF-01: sigue enlazado a «Freelancers» de la Planificación');

-- H4.2: venta traída por personal --------------------------------------------------------------------------------
create temp table k as
select (select id from public.products where active order by id limit 1) as product,
       (select id from public.channels where name = 'Freelance o personal') as channel,
       '7' || lpad((floor(random() * 1e7))::int::text, 7, '0') as phone1,
       '6' || lpad((floor(random() * 1e7))::int::text, 7, '0') as phone2;
grant select on k to authenticated;

create function pg_temp.cap(p_phone text, extra jsonb) returns jsonb
language sql as $$
  select jsonb_build_object('id', gen_random_uuid(), 'full_name', 'Cliente Personal Prueba', 'phone', p_phone,
    'channel_id', (select channel from k), 'client_created_at', now()) || extra
$$;
grant execute on function pg_temp.cap(text, jsonb) to authenticated;

create function pg_temp.try(p jsonb) returns text
language plpgsql as $$
declare v_detail text;
begin
  perform public.submit_capture(p);
  return 'ok';
exception when others then
  get stacked diagnostics v_detail = pg_exception_detail;
  return sqlerrm || ':' || coalesce(v_detail, '');
end $$;
grant execute on function pg_temp.try(jsonb) to authenticated;

create function pg_temp.pr(p_phone text) returns public.prospects
language sql security definer as $$
  select * from public.prospects where phone_norm = public.normalize_phone(p_phone) and status = 'active'
$$;
grant execute on function pg_temp.pr(text) to authenticated;

select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(pg_temp.try(pg_temp.cap((select phone1 from k), jsonb_build_object('sold', true,
  'product_id', (select product from k),
  'referrer_new', jsonb_build_object('name', 'Personal Prueba 058', 'kind', 'staff')))),
  'ok', 'H4.2: venta con una persona nueva de Personal se guarda');
select is(pg_temp.try(pg_temp.cap((select phone2 from k), jsonb_build_object('sold', true,
  'product_id', (select product from k),
  'referrer_id', (select r.id from public.referrers r where r.branch_id = 5 and r.name = 'Personal Prueba 058')))),
  'ok', 'H4.2: venta con una persona de Personal de la lista se guarda');
select tests.logout();

select is((select r.kind from public.referrers r where r.id = (pg_temp.pr((select phone1 from k))).referrer_id),
  'staff', 'H3.6: la persona nueva queda con tipo staff');
select is((pg_temp.pr((select phone1 from k))).stage::text, 'sale', 'H4.2: entra como venta');
select is((pg_temp.pr((select phone2 from k))).referrer_id,
  (select r.id from public.referrers r where r.branch_id = 5 and r.name = 'Personal Prueba 058'),
  'H4.2: queda referida por la misma persona (sin duplicarla)');

select * from finish();
rollback;
