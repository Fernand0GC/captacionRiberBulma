begin;
select plan(20);

-- Spec 044: suscripciones a avisos del navegador (push_subscribe/push_unsubscribe), alcance sin sesión para el envío
-- (_alert_branches, push_targets) y funciones internas con el mismo resultado que las públicas de 042 y 043.
-- Usuarios del seed: 2 gerente, 3 enc.verdolago (5), 5 sup.verdolago (5), 6 vol.verdolago (5), 9 jefe.ventas (5 y 7).
delete from public.push_subscriptions;
create temp table k as select (now() at time zone 'America/La_Paz')::date as today;
grant select on k to authenticated;
create function pg_temp.sub(p_endpoint text) returns jsonb language sql as $$
  select jsonb_build_object('endpoint', p_endpoint, 'keys', jsonb_build_object('p256dh', 'BPK' || md5(p_endpoint), 'auth', 'AU' || md5(p_endpoint)),
                            'user_agent', 'QA 044') $$;
create function pg_temp.owner(p_endpoint text) returns uuid language sql security definer set search_path = ''
as $$ select profile_id from public.push_subscriptions where endpoint = p_endpoint $$;
grant execute on function pg_temp.owner(text) to authenticated;

select has_table('public', 'push_subscriptions', 'RF-01: tabla push_subscriptions');

-- RF-02
select tests.login_as('00000000-0000-4000-8000-000000000003');
select lives_ok($$ select public.push_subscribe(pg_temp.sub('https://push.example.test/a')) $$, 'RF-02: la encargada activa avisos');
select is(pg_temp.owner('https://push.example.test/a'), '00000000-0000-4000-8000-000000000003'::uuid, 'RF-02: queda a su nombre');
select lives_ok($$ select public.push_subscribe(pg_temp.sub('https://push.example.test/a')) $$, 'RF-02: activar dos veces no duplica');
select throws_ok($$ select public.push_subscribe(pg_temp.sub('http://inseguro.test/a')) $$, 'P0001', 'invalid_input', 'RF-02: solo https');
select throws_ok($$ select public.push_subscribe('{"endpoint":"https://push.example.test/b","keys":{"p256dh":"","auth":"x"}}') $$,
  'P0001', 'invalid_input', 'RF-02: claves vacías');
select tests.login_as('00000000-0000-4000-8000-000000000006');
select throws_ok($$ select public.push_subscribe(pg_temp.sub('https://push.example.test/v')) $$, 'P0001', 'forbidden', 'RF-02: la volantera no');
select tests.login_as('00000000-0000-4000-8000-000000000005');
select lives_ok($$ select public.push_subscribe(pg_temp.sub('https://push.example.test/a')) $$, 'RF-02: mismo navegador, otra persona');
select is(pg_temp.owner('https://push.example.test/a'), '00000000-0000-4000-8000-000000000005'::uuid, 'RF-02: la suscripción pasa a quien la activó último');
select tests.login_as('00000000-0000-4000-8000-000000000003');
select public.push_unsubscribe('https://push.example.test/a');
select isnt(pg_temp.owner('https://push.example.test/a'), null::uuid, 'RF-02: no se borra la de otra persona');
select public.push_subscribe(pg_temp.sub('https://push.example.test/enc'));

-- Lo interno no se puede llamar con sesión de usuario.
select throws_ok($$ select public._alert_branches('00000000-0000-4000-8000-000000000003') $$, '42501', null, 'RF-03: _alert_branches no es pública');
select throws_ok($$ select public.push_targets() $$, '42501', null, 'RF-04: push_targets no es pública');

-- Paridad: lo que ve la encargada = lo interno con su alcance.
create temp table pub as
select public.data_quality_alerts((select today - 7 from k), (select today from k)) as q,
       public.channel_performance((select today - 30 from k), (select today from k)) as p;
grant select on pub to authenticated;
select tests.login_as('00000000-0000-4000-8000-000000000005');
select public.push_unsubscribe('https://push.example.test/a');
select is(pg_temp.owner('https://push.example.test/a'), null::uuid, 'RF-02: cada uno borra la suya');
reset role;

select is(public._alert_branches('00000000-0000-4000-8000-000000000003'), array[5]::smallint[], 'RF-03: encargada → su sucursal');
select is((select array_agg(b order by b) from unnest(public._alert_branches('00000000-0000-4000-8000-000000000009')) b),
          array[5, 7]::smallint[], 'RF-03: jefe de ventas → sus sucursales');
select is(cardinality(public._alert_branches('00000000-0000-4000-8000-000000000002')),
          (select count(*)::int from public.branches where active), 'RF-03: gerente → todas las activas');
select is(cardinality(public._alert_branches('00000000-0000-4000-8000-000000000006')), 0, 'RF-03: volantera → ninguna');

select is(public._data_quality_rows((select today - 7 from k), (select today from k), array[5]::smallint[]), (select q from pub),
  'RF-03: _data_quality_rows = data_quality_alerts de la encargada');
select is(public._channel_performance_rows((select today - 30 from k), (select today from k), array[5]::smallint[]), (select p from pub),
  'RF-03: _channel_performance_rows = channel_performance de la encargada');

select is((select x -> 'branches' from jsonb_array_elements(public.push_targets()) x where x ->> 'endpoint' = 'https://push.example.test/enc'),
  '[5]'::jsonb, 'RF-04: push_targets trae la suscripción con su alcance');

select * from finish();
rollback;
